# What substrate-ui is: the glossary

*2026-12-10. The kernel's nouns, taken from `../substrate/README.md` and the kernel source at `../substrate/src/substrate/`. Each section of this research uses these words with these meanings. Where the UI's code uses another word for the same thing, a section reports it as a finding. It does not adopt the UI's word.*

| Noun | Meaning | Where the kernel defines it |
|---|---|---|
| **Topology** | A declaration of which Producers run and what connects them (Triggers, Routes, Views, initials, termination). It is lowered to a `Registration` that the runtime reads. | `kernel/topology.py` (`Topology`, `Registration`, `register_topology`) |
| **Run** | One execution of a topology by one `Runtime`, at one record root. | `kernel/runtime.py` (`Runtime`, `RunResult`) |
| **Producer** | Takes typed input and yields typed Events. The runtime sees the input and the output, nothing between. | `kernel/producer.py`; supervised by `kernel/supervisor.py` |
| **Event** | One typed, immutable record. On the wire it is an *envelope* (`build_envelope`, `kernel/bus.py`). The kernel's own lifecycle events (`RunStarted`, `ProducerStarted`, `ProducerCompleted`, …) are in `kernel/event.py`. | `kernel/event.py` |
| **Bus** | The ordered, single-writer log of Events for one run. Only Producers write to it, through admission. | `kernel/bus.py` |
| **Run record** | The Bus written to disk: checksummed, replayable JSONL at a record root. `append_at_rest` adds an Event to a record that has no live run. | `kernel/runtime.py`, `kernel/log/` |
| **Record** (read model) | The typed read handle on an open or closed run, with projections as methods: `topology_graph`, `run_graph`, `narrate`, `explain_producer`, `trace_ancestry`, `view_at`. `SessionRecord` adds `turns()`. | `record.py`, `session/record.py` |
| **View** | Any projection of the Bus: a count, a buffer, the latest value. Kernel Views update incrementally on matching events. | `kernel/view.py`, `views.py` |
| **Predicate** | Reads Views and answers yes or no. | `kernel/trigger.py` (the type), `predicates.py` |
| **Trigger** | Starts a Producer when its Predicate passes, under a firing policy. | `kernel/trigger.py` |
| **Route** | Takes values off the Bus and stages them into a Slot as input for a later Producer. | `kernel/route.py` |
| **TerminationPolicy** | Decides how a run ends: `CONTINUE`, `FINALISE_RUN`, `CANCEL_OTHERS` or `PAUSE_AWAIT_INPUT` (the run halts and can resume). | `kernel/termination.py` |
| **Composition** | "The kernel composes with itself." An embedded substrate is a Producer that runs an inner Runtime at its own record root. It exports chosen inner Events onto the outer Bus. | `composition.py` |
| **Session** | A topology the session package builds, with a record under `~/.substrate/sessions/<id>/`. It works turn by turn, and between turns it pauses for input. The registry indexes sessions by name and id and holds each one's manifest. | `session/registry.py`, `session/record.py` |
| **Turn** | A user message and the replies that answer it, rebuilt from a session's Events (`SessionRecord.turns()`). | `session/record.py` |
| **Delegate child** | A session that another session starts. It has its own record and a pane, and its caller is its parent (`composite_of`). Ending the caller ends the child. | `session/delegate.py` |
| **Run session** | A session started by a topology, which works one turn in its own worktree and ends with `ReportWritten`. | `session/run.py` |

## Open questions for the sections

These are facts the glossary could not settle from module headers. A section answers each one that falls in its area.

1. A delegate child is a registry session that has a parent. An embedded substrate is a Producer that has an inner Runtime. Are these two kinds of nesting, or one kind with two implementations?
2. Is a session one long run that pauses between turns, or one run per turn on one record?
3. The UI calls the same thing a "session", a "record", a "run", a "topology run", an "application" and a "child". Which of these are one noun?
4. Which UI projections duplicate a kernel `Record` projection, and which have no kernel counterpart?
5. Is a person's save an Event on the record (a Producer's output), or something else?
