# RESEARCH: what sets substrate-ui apart, from first principles

*2026-12-28, round 1. A companion to `RESEARCH-2026-11-28-website-r4.md`. The Architect, 2026-12-28: other runners may have subagents or workflows, "but its not all built of the same pieces... its code you don't get to see"; "a tool loop != a topology"; "stop focusing on claude"; "there are many other open source model runners". So the difference is derived here from what Substrate is built from — its technical spec (draft 7), its README and the research note "Substrate: an elementary model of computation" (v0.7, 2026-12-20) — and not from any product's feature list.*

## The general shape of a model runner

A model runner, open source or not, is a program whose own code holds a loop: send the conversation to a model, read the reply, run any tool it asked for, send the result back, repeat until the model stops. Delegation, retries, compaction, parallel workers and review passes are further branches of that program's code. What a user sees is that program's output: a transcript, a log, a list of subagents. Where a runner lets a user extend it — a subagent definition, a workflow script — the extension plugs into the runner's code, and the runner's own control flow stays code.

That is the shape this paper sets Substrate against. It holds for any runner whose orchestration lives in its own code.

## What Substrate is built from instead

From the README and the spec, §1.1: "An abstract computational orchestrator: a Python runtime that coordinates concurrent computations through a single append-only log. A topology declares the computations and the conditions that connect them. The log records all output, every lifecycle transition, each decision the runtime made."

Eight parts, and only these: a **Producer** takes typed input and yields typed output; an **Event** is the envelope; the **Bus** is the single ordered log; a **View** projects it; a **Predicate** asks a yes-or-no question of a View; a **Trigger** starts a Producer when its Predicate passes; a **Route** carries values from past Events into future inputs; a **TerminationPolicy** decides when the run ends. "Triggers are the only mechanism that creates Producers" (spec §1.1).

## The six differences

### 1. The loop is a declaration, not code

In a runner, the tool loop is a function. In substrate-ui, the conversation is a topology: a typed declaration of its Producers and the Triggers between them (`model-on-user-message`, `tool-on-tool-call`, `model-on-tool-result`, `language-on-reply`, `return-on-language` and nine more, in `topologies/session/triggers/`). The declaration is data, so it can be read, drawn, compared and changed like data. The app's structure tab draws it. A tool loop is one fixed topology; a topology can be any shape.

### 2. The program is on the record, not only its output

Frame 0 of every record is `RunStarted`, which carries the topology itself — every Producer kind with its schemas and a fingerprint of its source, every Trigger with its subscription and firing policy — so that "the record plus the topology code suffices to interpret every subsequent frame" (spec §7). A runner's log records what its program did; a Substrate record also records what the program was. Checked 2026-12-28 on a session record of the installed app (`~/.substrate/sessions/s_5fdc2f65…/record`): `RunStarted` holds 11 Producer kinds and 20 Triggers; each Producer's fingerprint holds `qualname` and `author_version` only, with no `source_sha256`.

### 3. Every decision is an Event, with its cause

"Triggers are the only mechanism that creates Producers: predicate fires → input is built and sealed → Producer starts, and the decision, including the exact resolved input, is recorded on the bus as an event" (spec §1.1). And "nothing consequential may be silent: validation failures, budget violations, quarantines, terminations, and input-builder failures are events on the log" (§1.1). So for any step, the record answers why it happened: `record.explain(id)` gives "typed cause with resolved-input hash"; `record.trace_ancestry(id)` follows what started what (§14). A transcript says what was said; this says why each thing ran. Checked on the same record: its second frame is a `substrate.TriggerFired` carrying `trigger_id`, `resolved_input` and `input_sha256`.

### 4. One model at every scale

The same eight parts describe a single tool call, a session, a delegation tree, a best-of-N with a judge, and a review fan-out. The v0.7 note shows the same pattern for a fish finding a worm, five musicians keeping time and a river cutting its channel, and states: "A topology can be a Producer. A Producer can contain a topology." In a runner, a subagent, a workflow and the main loop are three different mechanisms with three different views. In Substrate they are one: a delegation is a Producer whose inside is a topology, read the same way. `topology_producer`, a public name of `substrate`, is "a Producer that runs a Topology and yields the events it exports".

### 5. A model is one kind of Producer among others

"The runtime treats it as opaque — it sees the input, the output, and nothing between" (README). A commercial model, an open model, a tool, a checker and the person at the keyboard are all Producers on the same Bus. So mixing providers is not a feature bolted on; it follows from the model. The next call is built from the record, so any model can take any turn.

### 6. The record can be replayed, compared and read by anyone

Replay has levels: rebuild every View at any seq; rebuild every decision "with no re-execution"; re-run with recorded emissions "byte-identical to the input" (§12). `record.first_divergence(other)` names the first point two runs differ, by kind, decision and payload hash (§14). "Readers are strangers: every read path — live tail, replay, inspection, a UI — works on files alone" (§2). The window is one reader of the record, not the owner of the run. Checked on the same record with `substrate replay` and `substrate inspect`: Level 1 replayed 462 frames; Level 2 verified 25 decisions, "all inputs verified by hash"; Level 3(b) answered "deferred", so byte-identical replay is not offered; `inspect --diff` against another session printed "first divergence at index 4 (seq=4)".

## What follows: the model can change its own program

Because the program is a declaration made of the same parts as everything else, a Producer can propose a new topology, a checker can test it against earlier results, and a Trigger can start the next run on the accepted one. The v0.7 note ends on this: "A computational system becomes self-organizing when its computations participate in determining the relationships through which subsequent computation proceeds." This is the ground for the site's "next, the model declares its own topologies": not a new feature, but what the model already permits.

## For the site

The site's distinction is not "a record" — every runner keeps a log. It is:

- the conversation is a program you can read, made of eight parts;
- the program itself, and why each step ran, are on the record;
- the same parts at every scale, from one tool call to a fleet;
- any model is just a Producer;
- and so, next, the model can write the program.

## Sources

- `substrate/README.md`, "All the parts".
- `substrate/docs/specs/technical_spec/draft7.md`: §1.1, §2, §7, §12, §14.
- "Substrate: an elementary model of computation", v0.7, 2026-12-20 (`substrate-v0.7.tex`), the opening topology and "A computation can change its own organization".
- `substrate-ui/topologies/session/triggers/`, the session's fourteen Trigger names.
