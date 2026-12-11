# 3. Producer and its inputs

*Section 3 of "What substrate-ui is". This section covers what writes to a record and how input from outside reaches one. Paths are relative to `substrate-ui/`; `kernel:` means `../substrate/src/substrate/`.*

*Read in full:*
- *the daemon's `routes_turn.py`, `routes_end.py` and `routes_write.py`;*
- *`web/vm/controller/turns.ts`;*
- *the kernel's `Runtime.resume`, `Runtime.inject_event` and `append_at_rest`, and the registry's `turn_sync`, `append_event` and `interrupt`.*

*Read in part: `daemon/drivers/resolver.py` (the resolver), `daemon/sessions/lifecycle.py`, `routes_edit.py`, `routes_agent.py`, `rows_turn.ts`, and the MCP channel's classes.*

*Not read: the CLI adapters' argv, `drivers/login.py`, `slash.ts` beyond what `host.ts` shows, the session topology's producer list (`kernel: session/topology.py`, 1,400+ lines).*

## The finding in one paragraph

The person is not a Producer. In kernel terms the person is a source of **external events**. These events go onto a record from outside the topology, and their frame has `producer=null` (`kernel: kernel/runtime.py:752–770`, the `inject_event` docstring). The kernel has three entry points for an external event and no single noun for what they share. The daemon has five routes that use them. The UI has an optimistic stand-in for each event (the "echo") and a guard on its arrival (the "ack"). So every user action is an input to a topology, but the code never names that idea at any level.

## Kernel

A Producer is code the runtime starts, through a Trigger or an initial, and supervises (`kernel: kernel/supervisor.py`). Only Producers write to the Bus through admission. Events from outside enter in three ways:

| Entry point | When it applies | Where |
|---|---|---|
| `Runtime.resume(topology, resume_event=…)` | The run is paused at `PAUSE_AWAIT_INPUT`. A fresh Runtime reopens the record, appends the external event, and a resume Trigger starts the next Producer. | `kernel: kernel/runtime.py:187` |
| `Runtime.inject_event(event)` | The run is live. The event goes onto the inbox with `producer=null`, so Triggers subscribed to its kind fire. | `kernel/runtime.py:752` |
| `append_at_rest(record_root, event)` | No run is live and the record ends in a pause. The event is appended without starting anything. | `kernel/runtime.py:808` |

The registry stacks session meaning on top:

- `turn_sync` (`kernel: session/registry.py:1061`) takes the per-session lock and drives one `Runtime.resume` in a fresh event loop.
- `append_event` (`:940–990`) picks `append_at_rest` between turns and `inject_event` during a turn. Its docstring names the use case: "the person saved a file, and the record says so beside the session's own edits".
- `interrupt` (`:1281`) is not an event at all. It calls `Runtime.cancel_producer` on the live `model` or `tool` instance.

**Glossary question 2 (is a session one run or one run per turn?)** A session is one record that pauses at `PAUSE_AWAIT_INPUT` after each turn. Each turn is a new `Runtime` that calls `resume` on that record (`turn_sync`, "drives one `Runtime.resume` call in a fresh event loop"). Seq continues, and the manifest updates. So in kernel terms a session is one persistent run that is resumed once per turn, and each resume is a separate Runtime object. The UI's word "run" usually means something else: a topology the session starts (section 4).

**Glossary question 5 (is a save an Event?)** Yes. A save is an application Event, `FileWritten`, with no producer. It comes in through `append_event`, which uses `append_at_rest` or `inject_event` depending on whether a turn is running. It is external input, not Producer output.

## Daemon

| Input | Route | Kernel entry point it uses |
|---|---|---|
| Turn | `POST /api/session/<id>/turn` → `session_turn` (`daemon/sessions/routes_turn.py:45`) | `turn_sync` with a `UserMessage` built inside the lock (`:166–206`) |
| Turn by name | `POST /api/agent` → `agent_turn` (`daemon/sessions/routes_agent.py:21`) | `turn_sync`, which builds a second `UserMessage` of its own (`:99–120`) |
| End | `POST …/end` → `session_end` (`routes_end.py:26`) → `interrupt_then_end` (`daemon/sessions/lifecycle.py:48`) | `turn_sync` with `resume_event=SessionEndRequested` (`lifecycle.py:71`); the topology's `end-on-user-end` Trigger starts the `session_end` Producer |
| Interrupt | `POST …/interrupt` → `session_interrupt` (`routes_end.py:103`) | `registry.interrupt` → `cancel_producer`; no event |
| Save | `PUT …/file` (`routes_write.py:24`) and `POST …/file/written` (`:147`) → `_append_file_written` (`:124`) | `append_event` |
| MCP call | `POST …/mcp` → `session_mcp` (`routes_turn.py:239`) | `registry.channels.handle_jsonrpc`: a CLI model's tool call reaches the running step's `McpChannel` queue (`kernel: session/mcp_channel.py:56`) |
| Controls | `PATCH /api/session/<id>` (`routes_edit.py:62–229`) | no event. The `registry.set_*` calls change the manifest, and `SessionChanged` reaches the record only at the next turn (`routes_edit.py:161`, `:188`) |

Under these names:

- The daemon's word "turn" means "resume with a `UserMessage`", and "end" means "resume with `SessionEndRequested`". These are the same act with two event kinds. They sit in two modules (`routes_turn.py` and `lifecycle.py`) and are named differently.
- Two builders make a turn's `UserMessage`: `routes_turn.py:195` and `routes_agent.py:111`.
- Controls are a second channel of input that skips the record until the next turn. Between a `PATCH` and the next turn, the record and the manifest disagree.
- **The model is not one of the daemon's Producers.** `daemon_driver_resolver` (`daemon/drivers/resolver.py:87`) returns a *responder*: a `CliResponder`, an `OllamaResponder` or a seeded stub. The session topology's `model` Producer calls it (the producer kinds `model` and `tool` are named in `registry.interrupt`). The daemon builds the body of a Producer, and the word "driver" in `daemon/drivers/` names that body. "Driver", "responder" and "model" are three words for one thing at three levels.

## Hosts

- The service host's save posts `FileWritten` through `POST …/file/written` (`electron/service_host/write.ts:21`, `:93`), so a save made in the service host still enters through the daemon's `append_event`. There is one path for this input.
- The window host carries `/turn`, `/end` and `/interrupt` as ordinary requests. Its only rule specific to input is that `/end` must reach the daemon after its pane is dropped (`electron/window_host/main.ts:33–40`).
- No host has a type or name for "an input to a session".

## Controller

`Turns` (`web/vm/controller/turns.ts`) is the UI end of the turn input.

- `sendTurn` (`:35`) does four things:
  1. It puts up an **echo**: a local row with a negative seq (`:57–66`), standing in for the `UserMessage` the record will carry.
  2. It runs the editor's save first through a module-global hook (`beforeTurn`, `:18–19`, `:73`).
  3. It posts the turn.
  4. It holds `ackPending` (`:31`, `:82`) until the `UserMessage` returns on the stream and `TURN_ACK` is written.
- The echo's replacement happens in a second module. `foldUserMessage` in `rows_turn.ts:39–51` finds the oldest waiting echo with the same text and splices `Turns`' `waitingEchoes` array (`:45–46`). So the input's life, which is to stand in, then be confirmed or refused, is split over two files that share one mutable array.
- The save before a turn is a second input sent ahead of the first. It sits behind a module-global setter that every controller in the process shares (`turns.ts:18`).
- Slash commands (`SlashHost`, `web/vm/controller/host.ts:93–124`) send three kinds of input under one interface: turns (`sendTurn` with `skill` or `driverCommand`), controls (`setControl`, `setThink`, `renameSession`, which are manifest edits), and cancels (`interruptTurn`, `stopRun`). The interface doesn't separate inputs that go onto the record from inputs that don't.

## Window and panes

Not traced in full. `web/app/` reaches input only through the controller's public actions and the editor's save (section 5). Under the plan's E chain, `App.tsx`'s key and menu dispatch (`onKey`, the menu commands) would be the place where a person's gesture becomes an input. That code was not read for this section.

## How faithfully the code states it

The kernel states it well: three entry points for external events, each documented as putting the event on the record with `producer=null`. It lacks only a shared noun for the three. Each level above names a different slice:

- the registry says "turn", "append_event" and "interrupt";
- the daemon says "turn", "end", "file written", "mcp" and "patch";
- the controller says "send", "echo", "ack" and "before turn".

Nowhere does the code say: a person's action is an external event on one session's record, or a cancel, or a manifest edit. Those three classes are the real input model.

## Facts the synthesis needs

1. The person is not a Producer. Their actions are external events (`producer=null`) entered by `resume`, `inject_event` or `append_at_rest`; cancels (`cancel_producer`); or manifest edits (`PATCH`). The kernel has no single noun for "external event".
2. A session is one persistent record, paused between turns. Each turn and each end is a `Runtime.resume` with a different resume event (`UserMessage` or `SessionEndRequested`).
3. The daemon builds a Producer's body (the responder) and calls it "driver". The Producers themselves (`model`, `tool`, `session_end`) live in the kernel's session topology.
4. The input lifecycle is written twice: the `UserMessage` builder (`routes_turn.py`, `routes_agent.py`), and the echo's confirm-or-refuse (`turns.ts`, `rows_turn.ts`, sharing `waitingEchoes`).
5. Controls skip the record until the next turn (`routes_edit.py:161`, `:188`). That is the one input whose effect the record doesn't show at once.
