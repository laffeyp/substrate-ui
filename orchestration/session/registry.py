# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session registry: the daemon's facade over the catalog, the name index, the end callbacks and
the turns.

`SessionRegistry` keeps its public methods and calls the owners: `SessionCatalog` holds the
manifests, `NameIndex` the names and `by-name.json`, `EndCallbacks` what stops when a session ends,
`RunningTurns` the running handles, `TurnQueue` the turn locks, depths and turn indices, and
`TurnDispatcher` runs a turn. What stays here is the manifest edits, the inputs, and the interrupt
and lock half of `delete`.
"""

from __future__ import annotations

import concurrent.futures
import asyncio
import re
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

from substrate import (
    RecordNotAtRestError,
    append_at_rest,
    read_last_envelope,
)
from substrate.models import DriverParamKey
from orchestration.registry.catalog import SessionCatalog
from orchestration.registry.end_callbacks import EndCallbacks
from orchestration.registry.manifest import (
    SessionManifest,
    SessionStatus,
    check_controls,
)
from orchestration.registry.name_index import NameIndex
from orchestration.runs import parent_links
from orchestration.runs.run_sequence import last_run_finalised
from orchestration.state_folders import sessions_base
from orchestration.mcp_channel import McpChannels
from orchestration.turns.dispatcher import SessionTopologyFactory, TurnDispatcher
from orchestration.turns.handles import RunningTurns, TurnHandle
from orchestration.turns.queue import TurnQueue

PENDING_INTERRUPT: dict[str, Any] = {"kind": "pending", "instance": "", "parent": None}


class _SessionManifestStore:
    def __init__(self, reg: "SessionRegistry") -> None:
        self._reg = reg

    def set_tools(self, session_id: str, tools: tuple[str, ...] | None) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return reg._catalog.update(session_id, tools=tools)

    def set_per_turn(self, session_id: str, per_turn: str) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return reg._catalog.update(session_id, per_turn=per_turn)

    def set_driver_params(self, session_id: str, params: dict[str, Any] | None) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        if params is not None:
            allowed: dict[DriverParamKey, type | tuple[type, ...]] = {
                DriverParamKey.THINK: bool,
                DriverParamKey.MAX_TOKENS: int,
                DriverParamKey.TIMEOUT: (int, float),
                DriverParamKey.NUM_CTX: int,
                DriverParamKey.DRIVER_VERSION: str,
                DriverParamKey.CACHE_LAYOUT: bool,
                DriverParamKey.SCRIPT: list,
                DriverParamKey.REASONING_EFFORT: str,
            }
            allowed_names = {k.value for k in allowed}
            unknown = set(params.keys()) - allowed_names
            if unknown:
                raise ValueError(
                    f"driver_params: unknown keys {sorted(unknown)}; "
                    f"allowed: {sorted(allowed_names)}"
                )
            for key_enum, expected in allowed.items():
                key = key_enum.value
                if key not in params:
                    continue
                value = params[key]
                if key_enum is DriverParamKey.CACHE_LAYOUT and not isinstance(value, bool):
                    raise ValueError(
                        f"driver_params.cache_layout must be a bool; got {type(value).__name__}"
                    )
                if key_enum is DriverParamKey.THINK and not isinstance(value, bool):
                    raise ValueError(
                        f"driver_params.think must be a bool; got {type(value).__name__}"
                    )
                if (
                    expected is not str
                    and key_enum not in (DriverParamKey.THINK, DriverParamKey.CACHE_LAYOUT)
                    and isinstance(value, bool)
                ):
                    raise ValueError(f"driver_params.{key} must be numeric, not bool")
                if not isinstance(value, expected):
                    exp_name = (
                        expected.__name__
                        if isinstance(expected, type)
                        else "|".join(t.__name__ for t in expected)
                    )
                    raise ValueError(
                        f"driver_params.{key} must be {exp_name}; got {type(value).__name__}"
                    )
                if key_enum is DriverParamKey.SCRIPT and not all(
                    isinstance(step, list)
                    and len(step) == 2
                    and isinstance(step[0], str)
                    and isinstance(step[1], list)
                    for step in cast(list[Any], value)
                ):
                    raise ValueError("driver_params.script must be a list of [tool, args] pairs")
                if key_enum is DriverParamKey.REASONING_EFFORT and not (
                    isinstance(value, str) and re.fullmatch(r"[a-z][a-z0-9-]{0,15}", value)
                ):
                    raise ValueError(
                        f"driver_params.reasoning_effort must match [a-z][a-z0-9-]{{0,15}}; "
                        f"got {value!r}"
                    )
                if key_enum is DriverParamKey.MAX_TOKENS:
                    v_int = cast(int, value)
                    if v_int < 0:
                        raise ValueError(f"driver_params.max_tokens must be ≥ 0; got {v_int}")
                if key_enum is DriverParamKey.NUM_CTX:
                    v_int = cast(int, value)
                    if v_int < 1:
                        raise ValueError(f"driver_params.num_ctx must be ≥ 1; got {v_int}")
                if key_enum is DriverParamKey.TIMEOUT:
                    v_num = cast(float, value)
                    if v_num <= 0:
                        raise ValueError(f"driver_params.timeout must be > 0; got {v_num}")
        return reg._catalog.update(session_id, driver_params=params)

    def set_bundle(self, session_id: str, bundle: str | None) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        if bundle is not None:
            from orchestration.bundles.bundles import load_bundle

            load_bundle(bundle)
        return reg._catalog.update(session_id, bundle=bundle)

    def set_controls(
        self,
        session_id: str,
        *,
        length: str | None,
        tone: str | None,
        handoff: str | None = None,
    ) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        check_controls(length, tone, handoff)
        return reg._catalog.update(session_id, length=length, tone=tone, handoff=handoff)

    def set_language(self, session_id: str, language: bool) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return reg._catalog.update(session_id, language=language)

    def set_driver(self, session_id: str, driver: str) -> SessionManifest:
        reg = self._reg
        if reg._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return reg._catalog.update(session_id, driver=driver)

    def append_event(
        self, session_id: str, event: Any, *, timeout_seconds: float = 30.0
    ) -> dict[str, Any]:
        import concurrent.futures

        reg = self._reg
        manifest = reg._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        record_root = Path(manifest.record_root)
        threading_lock = reg.turn_queue.lock_for(session_id)
        deadline = time.monotonic() + timeout_seconds
        while True:
            if threading_lock.acquire(blocking=False):
                try:
                    last = read_last_envelope(record_root)
                    if last_run_finalised(last):
                        raise RecordNotAtRestError(
                            f"the session's record at {record_root} ended with RunFinalised; "
                            f"an edit does not start a new run"
                        )
                    return {"written": "at_rest", "seq": append_at_rest(record_root, event)}
                finally:
                    threading_lock.release()
            handle = reg.running_turns.get(session_id)
            runtime = handle.runtime if handle is not None else None
            loop = handle.loop if handle is not None else None
            if runtime is not None and loop is not None:
                fut: concurrent.futures.Future[bool] = concurrent.futures.Future()
                live_runtime = runtime

                def _inject() -> None:
                    try:
                        if not live_runtime.is_running():
                            fut.set_result(False)
                            return
                        live_runtime.inject_event(event)
                        fut.set_result(True)
                    except Exception as exc:  # noqa: BLE001 — carry to the caller thread
                        fut.set_exception(exc)

                try:
                    loop.call_soon_threadsafe(_inject)
                    if fut.result(timeout=1.0):
                        return {"written": "live", "seq": None}
                except (RuntimeError, concurrent.futures.TimeoutError):
                    pass
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(
                    f"append_event({session_id!r}): no running turn and the per-session lock "
                    f"not acquired within {timeout_seconds}s"
                )
            if threading_lock.acquire(timeout=min(0.05, remaining)):
                threading_lock.release()

    def update_status(self, session_id: str, status: SessionStatus) -> SessionManifest:
        return self._reg._catalog.update(session_id, status=status)


class SessionRegistry:
    def __init__(
        self,
        base: Path | None = None,
        *,
        session_topology_factory: SessionTopologyFactory | None = None,
        turn_queue_cap: int = 4,
        auto_boot: bool = True,
    ) -> None:
        self._base = Path(base) if base is not None else sessions_base()
        self._name_index = NameIndex(self._base)
        self.channels = McpChannels()
        self._end_callbacks = EndCallbacks()
        self._catalog = SessionCatalog(self._base, self._name_index)
        self._store = _SessionManifestStore(self)
        self.running_turns = RunningTurns()
        self.turn_queue = TurnQueue(turn_queue_cap, self._record_root_of)
        self._turns = TurnDispatcher(
            catalog=self._catalog,
            end_callbacks=self._end_callbacks,
            running_turns=self.running_turns,
            turn_queue=self.turn_queue,
            session_topology_factory=session_topology_factory,
            on_pending_interrupt=_schedule_cancel,
        )
        self._base.mkdir(parents=True, exist_ok=True)
        if auto_boot:
            try:
                self.boot_scan()
            except OSError as exc:
                import warnings

                warnings.warn(
                    f"SessionRegistry(base={self._base!r}): auto-boot scan failed "
                    f"({type(exc).__name__}: {exc}). The in-memory catalog is "
                    "empty; call `.boot_scan()` explicitly once the underlying "
                    "issue is resolved. Pass `auto_boot=False` to suppress this "
                    "path and take manual control of hydration timing.",
                    stacklevel=2,
                )

    def _record_root_of(self, session_id: str) -> Path | None:
        manifest = self._catalog.get(session_id)
        return Path(manifest.record_root) if manifest else None

    def boot_scan(self) -> list[str]:
        return self._catalog.boot_scan()

    def create(
        self,
        *,
        session_id: str,
        name: str | None,
        driver: str,
        workspace: str,
        workspace_shape: str,
        bundle: str | None,
        seed: str,
        role: str = "default",
        tools: tuple[str, ...] | None = None,
        composite_of: str | None = None,
        created_at: float | None = None,
        driver_params: dict[str, Any] | None = None,
        length: str | None = None,
        tone: str | None = None,
        branch: str | None = None,
        handoff: str | None = None,
        continued_session: str | None = None,
        make_repository: bool = True,
    ) -> SessionManifest:
        return self._catalog.create(
            session_id=session_id,
            name=name,
            driver=driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            bundle=bundle,
            seed=seed,
            role=role,
            tools=tools,
            composite_of=composite_of,
            created_at=created_at,
            driver_params=driver_params,
            length=length,
            tone=tone,
            branch=branch,
            handoff=handoff,
            continued_session=continued_session,
            make_repository=make_repository,
        )

    def set_name(self, session_id: str, name: str) -> SessionManifest:
        return self._catalog.set_name(session_id, name)

    def by_name(self, name: str) -> str | None:
        return self._name_index.by_name(name)

    def get(self, session_id: str) -> SessionManifest | None:
        return self._catalog.get(session_id)

    def list_all(self) -> list[SessionManifest]:
        return self._catalog.list_all()

    def list_children(self, parent_id: str) -> list[SessionManifest]:
        return parent_links.list_children(self.list_all(), parent_id)

    def descendants(self, parent_id: str) -> list[SessionManifest]:
        return parent_links.descendants(self.list_all(), parent_id)

    def has_session_dir(self, session_id: str) -> bool:
        return self._catalog.has_session_dir(session_id)

    def delete(self, session_id: str) -> SessionManifest:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        if manifest.status == SessionStatus.RUNNING:
            self.interrupt(session_id, tier="hard")
        threading_lock = self.turn_queue.lock_for(session_id)
        if not threading_lock.acquire(timeout=30.0):
            raise TimeoutError(
                f"delete({session_id!r}): per-session lock not acquired within "
                f"30s (an in-flight turn is still running)"
            )
        try:
            manifest = self._catalog.remove(session_id)
            self.turn_queue.discard_lock(session_id)
        finally:
            threading_lock.release()
        self._end_callbacks.run(session_id, "its session was deleted")
        return manifest

    def set_tools(self, session_id: str, tools: tuple[str, ...] | None) -> SessionManifest:
        return self._store.set_tools(session_id, tools)

    def set_per_turn(self, session_id: str, per_turn: str) -> SessionManifest:
        return self._store.set_per_turn(session_id, per_turn)

    def set_driver_params(self, session_id: str, params: dict[str, Any] | None) -> SessionManifest:
        return self._store.set_driver_params(session_id, params)

    def set_bundle(self, session_id: str, bundle: str | None) -> SessionManifest:
        return self._store.set_bundle(session_id, bundle)

    def set_controls(
        self,
        session_id: str,
        *,
        length: str | None,
        tone: str | None,
        handoff: str | None = None,
    ) -> SessionManifest:
        return self._store.set_controls(session_id, length=length, tone=tone, handoff=handoff)

    def set_language(self, session_id: str, language: bool) -> SessionManifest:
        return self._store.set_language(session_id, language)

    def set_driver(self, session_id: str, driver: str) -> SessionManifest:
        return self._store.set_driver(session_id, driver)

    def append_event(
        self, session_id: str, event: Any, *, timeout_seconds: float = 30.0
    ) -> dict[str, Any]:
        return self._store.append_event(session_id, event, timeout_seconds=timeout_seconds)

    def update_status(self, session_id: str, status: SessionStatus) -> SessionManifest:
        return self._store.update_status(session_id, status)

    def turn_sync(
        self,
        session_id: str,
        resume_event: Any = None,
        *,
        timeout_seconds: float | None = None,
        resume_event_builder: Callable[[SessionManifest, Path], Any] | None = None,
        lock_timeout_seconds: float | None = None,
    ) -> tuple[SessionManifest, Path]:
        return self._turns.turn_sync(
            session_id,
            resume_event,
            timeout_seconds=timeout_seconds,
            resume_event_builder=resume_event_builder,
            lock_timeout_seconds=lock_timeout_seconds,
        )

    def try_enqueue_turn(self, session_id: str) -> tuple[bool, int]:
        return self.turn_queue.try_enqueue_turn(session_id)

    def dequeue_turn(self, session_id: str) -> None:
        self.turn_queue.dequeue_turn(session_id)

    def turn_queue_cap(self) -> int:
        return self.turn_queue.turn_queue_cap()

    def next_turn_index(self, session_id: str) -> int:
        return self.turn_queue.next_turn_index(session_id)

    def running_handle_at(self, record_root: str | Path) -> TurnHandle | None:
        return self.running_turns.running_handle_at(record_root)

    def advance_turn_index(self, session_id: str) -> None:
        self.turn_queue.advance_turn_index(session_id)

    def interrupt(
        self,
        session_id: str,
        *,
        tier: str = "hard",
        record_root: str | None = None,
    ) -> dict[str, Any] | None:
        if tier not in ("soft", "hard"):
            raise ValueError(f"tier must be 'soft' or 'hard', got {tier!r}")
        handle = self.running_turns.get(session_id)
        if handle is None:
            return None
        loop = handle.loop
        parent_runtime = handle.runtime
        if loop is None or parent_runtime is None:
            if record_root is None:
                handle.pending = (session_id, tier)
                if handle.loop is not None and handle.runtime is not None:
                    _schedule_cancel(session_id, handle.runtime, handle.loop, tier)
                return dict(PENDING_INTERRUPT)
            return None
        if record_root is not None:
            child_handle = self.running_handle_at(record_root)
            if child_handle is None:
                return None
            child_runtime = child_handle.runtime
            if child_runtime is None:
                return None
            runtime = child_runtime
            loop = child_runtime.loop
            if loop is None:
                return None
        else:
            runtime = parent_runtime

        fut = _schedule_cancel(session_id, runtime, loop, tier, record_root)
        if fut is None:
            return None
        try:
            return fut.result(timeout=1.0)
        except concurrent.futures.TimeoutError:
            return dict(PENDING_INTERRUPT)

    def register_on_session_end(self, callback: Callable[[str, str], None]) -> None:
        self._end_callbacks.register(callback)


def _cancel_step(
    session_id: str,
    runtime: Any,
    tier: str,
    record_root: str | None,
    fut: "concurrent.futures.Future[dict[str, Any] | None]",
) -> Callable[[], None]:

    def _do_cancel() -> None:
        try:
            live_model = None
            live_tool = None
            for inst, kind in list(runtime.live_instances().items()):
                if kind == "model" and live_model is None:
                    live_model = inst
                elif kind == "tool" and live_tool is None:
                    live_tool = inst
            caller = (
                f"daemon:interrupt-{tier}@{record_root}"
                if record_root
                else f"daemon:interrupt-{tier}"
            )
            if live_model is not None:
                ref = runtime.cancel_producer(live_model, cause="external", caller=caller)
                fut.set_result(ref)
                return
            if live_tool is not None:
                if tier == "hard":
                    ref = runtime.cancel_producer(live_tool, cause="external", caller=caller)
                    fut.set_result(ref)
                    return
                from orchestration.vocabulary.events import InterruptRequested

                runtime.inject_event(
                    InterruptRequested(
                        session_id=session_id,
                        tier="soft",
                        source=caller,
                    )
                )
                fut.set_result({"kind": "signal", "instance": "soft", "parent": None})
                return
            fut.set_result(None)
        except Exception as exc:  # noqa: BLE001 — carry to the caller thread
            fut.set_exception(exc)

    return _do_cancel


def _schedule_cancel(
    session_id: str,
    runtime: Any,
    loop: asyncio.AbstractEventLoop,
    tier: str,
    record_root: str | None = None,
) -> "concurrent.futures.Future[dict[str, Any] | None] | None":
    fut: concurrent.futures.Future[dict[str, Any] | None] = concurrent.futures.Future()
    try:
        loop.call_soon_threadsafe(_cancel_step(session_id, runtime, tier, record_root, fut))
    except RuntimeError:
        return None
    return fut


__all__ = [
    "SessionRegistry",
]
