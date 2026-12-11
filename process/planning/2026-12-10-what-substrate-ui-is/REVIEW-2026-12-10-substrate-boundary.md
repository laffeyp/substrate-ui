# 14. Review of the boundary synthesis (13)

*Adversarial review, 2026-12-10, worktree `modular-refactor`. Read in full: sections 10–13, `substrate/pyproject.toml`. Read in part: `substrate_boundary.py` (grep of named lines), `cli/daemon.py` 22–35, `cli/_daemon.py` 10–20, `session/topology.py` 51–53, `topologies/__init__.py` 165–222, `daemon/runs/applications.py` 100–125. Counts are mine, by `wc -l` and grep. Not read: the bodies of `session/registry.py`, `session/topology.py`, `tool_loop/`, any test body, `docs/` beyond the README's table.*

## Verdict

The six crossings hold in substance; one is misdescribed. The three-layer shape is directionally right but under-specified in four places that would break a move: the examples depend on `models/`, which the synthesis assigns to the harness; `tools/` and parts of `session/` are generic; 68 kernel test files depend on topologies; and the "public API" the fix for crossing 4 leans on does not exist. Two package facts are wrong: the version is 2.0.0 in `pyproject.toml`, and `docs/api.md` is missing.

## Claims

| Claim | Status | Evidence |
|---|---|---|
| 1. `tool_loop` holds the session's Event kinds; 7 session modules import them; `topology.py:51` takes `_tool_factory`; `tool_loop` imports `session.registry` back | CONFIRMED, count WRONG | 9 session files import `tool_loop`: section 12's seven plus `runs/hold.py` and `vocabulary.py`. Section 10 says 11. The back-import is function-local at `substrate_tools.py:835`, and it is listed in `pyproject.toml`'s ignore list. |
| 2. CLI launches `substrate-ui/server.py` by path; `run_topology` calls the daemon | CONFIRMED | `cli/daemon.py:23`; `cli/_daemon.py:16` |
| 3. `FileWritten` at `structs.py:157`, `Attachment` at `vocabulary.py:141`; 21 mentions | CONFIRMED, count off | 20 lines in 14 `.py` files name "substrate-ui" |
| 4. Seam is one file, 342 lines, 99 importers, no pin; imports `testing`, `assay.cells`, `cli._daemon`, `DEFAULT_ROLES`, `INJECTED_EVENT_KINDS`, private registry names; rebuilds `api` | CONFIRMED | lines 47, 56, 65, 112–113, 115, 192. Exception: `_deprecated/` holds 4 files with direct `substrate` imports. |
| 5. The daemon builds `pair_coding` itself | WRONG | `daemon/runs/applications.py:106–118` calls `pair_coding_application` from substrate's `session/pair_coding_composite.py`. The daemon holds the dispatch table; substrate builds it. That table also has four entries, `code_review` among them, not three. |
| 6. `workspace.py` "moved here from substrate-ui/server.py" | CONFIRMED | `session/workspace.py:12` |
| Building blocks 7,697 lines; harness about 14,900; CLI 2,640 | CONFIRMED | 5,598 + 2,099; 11,449 + 1,626 + 1,798 = 14,873 |
| Package total about 42,800 | WRONG | 44,144 lines of `.py` under `src/substrate/` |
| `session/` is 10,456 lines across 33 modules (section 12) | WRONG | 11,449 lines, 37 files; 13 copies the right one |
| 19 bundled topologies: 11 demos, 5 research, 5 spec references | WRONG | `BUNDLED` holds 18 names. 11 + 5 + 5 = 21. `r1`–`r3` and `walkthrough` are not in `BUNDLED`; `session`, `daily` and three applications are. |
| Kernel imports nothing of the other kinds | CONFIRMED with a gap | No `importlib` or entry point in `kernel/`. Three lazy imports reach up out of `kernel/`, not two: `producer.py:89` to `composition`, `view.py:36` to `views`, `topology.py:256` to `termination`. All stay in layer 1. |
| 137 test files import `session` | CONFIRMED | grep of `tests/` |
| `language/` imported by 7 session files | CONFIRMED | 7 |
| PyPI `substrate-kernel` 1.1.2 | STALE | `pyproject.toml` says `version = "2.0.0"`. The last tag and CHANGELOG entry are 1.1.2. Whether 2.0.0 is on PyPI was not checked. |
| `docs/api.md` names the public API | WRONG | the README links it (line 115); the file does not exist |
| `conformance/` is research (table, row 3) | CONTRADICTED by 13 itself | Layer 1 lists conformance. Code agrees with layer 1: `conformance/` imports only `composition`, `termination`, `views`, `record`, `replay`. |

## Attacks on the three layers

**The examples cannot sit in substrate if `models/` leaves.** Layer 2 takes "model adapters". 26 topology files import `models/` (section 10). Demos kept "in a folder the package never imports" would then import the harness, which breaks the rule that each layer imports only the one below it. Either `models/` (Ollama, CLI responders, ensembles) stays in substrate, or the examples move above the harness. `harness_streams.py`'s `SUBSTRATE_MCP_SERVER` is the one harness-specific piece in `models/`; split that out, keep the rest low.

**`ModelRequest` and `Responder` already live in the kernel.** `kernel/event.py:427–464` and `kernel/protocols.py:50`. `models/` re-exports them (`event.py:424`). That makes the split above cheap. The harness needs no new kernel type, but the claim "no sessions, no knowledge of models" would be false unless these types leave the kernel. The synthesis does not say which.

**Generic code is filed as harness.** `tools/` imports only `kernel/` (`tools.py:360`, `background.py:158`); file tools, shell tools and the task table are useful to any topology. In `session/`, `workspace.py`, `context_windows.py`, `naming.py`, `environment.py`, `model_class.py` and `templates/interpolate.py` import no other session module. `workspace.py` is git worktree handling with no session type in it.

**`substrate run` loses names.** `BUNDLED` registers `session` (lazy `from substrate.session.ci import`, `topologies/__init__.py:55`) and `daily`. A substrate CLI that "runs and replays a topology" without the harness drops them, along with every demo record the UI's rail lists through `bundled.names()`.

**String imports escape grep and import-linter.** `session/application_registry.py:208` loads `files("substrate.topologies.applications")`. `cli/_common.py:67` executes a user module by path. `cli/chat.py:318` imports a bundle by path. None appears in an import graph. A move that relies on import-linter to prove direction will miss the first.

**The existing contract disagrees with the synthesis's order.** `pyproject.toml`'s layers contract puts `session` above `topologies`, and `language` below `kernel`. The synthesis puts the harness above the examples but has `tool_loop` (an example today) under the harness. The contract permits `session -> topologies` imports today, so the cycle is legal now and has to be broken by moving `tool_loop`'s kinds, not by a lint rule.

**Kernel tests depend on topologies.** 68 test files import `substrate.topologies` without importing `session`. Those test the kernel against demos. Moving examples out of the package moves the fixtures of the kernel's own suite. Conformance is safe: `tests/conformance/` imports neither package.

**Crossing 4's fix has nothing to stand on.** "It becomes the kernel's public API, which `docs/api.md` names." The file is missing, `substrate.api` is retired, and `topologies/README.md` still cites it. The seam's session imports (26 registry methods, 12 structs) would move to the harness, but the synthesis does not say what the kernel's public surface is, and the seam's `testing` import (line 56) is product code calling test assertions under any layering.

**Crossing 6 "stops, because the direction is fixed".** That is a hope. `workspace.py` moved downward once; nothing in the proposal enforces it beyond a contract the project already has and already exempts.

**The harness runs the surface's daemon.** `run_topology` calls the daemon over HTTP. If the daemon is the surface (layer 3) and the tool is the harness (layer 2), the harness calls up at run time. The synthesis assigns the tool to "the harness's program" and leaves the HTTP loop in place.

## Package facts

- Distribution `substrate-kernel`, import name `substrate`, version 2.0.0 in `pyproject.toml`; last tag v1.1.2.
- One console script: `substrate = "substrate.cli:main"`. No plugin entry points.
- The wheel ships all of `src/substrate`: session, topologies, assay, `swebench_solver`, records. The sdist adds `tests/`.
- `pyproject.toml` describes the package as one that "coordinates models", and its `swebench` extra serves `assay/`, so the research rig is a published feature, not an internal folder.
