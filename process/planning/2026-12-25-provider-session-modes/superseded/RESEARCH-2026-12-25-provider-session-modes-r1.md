# RESEARCH: running a provider other than one call at a time, as a choice beside today's way

*2026-12-25. Round 1. Every fact below names its source: a file and line in substrate or substrate-ui, a provider's documentation page read whole on 2026-12-25, or a command run on this machine on 2026-12-25. This research follows `2026-12-25-model-lists-from-providers/`, whose section 10 found that, run one call at a time, the providers keep few of their own slash commands.*

**Input.** The Architect, 2026-12-25: "the scope increases. what does substrate look like if we run it not one call at a time? or we offer an option to use it as it is currently, and then as not one call."

## 1. Substrate today

**The kernel.** Substrate is "a concurrent streaming dataflow runtime" in which "Triggers are the only mechanism that creates Producers: predicate fires → input is built and sealed → Producer starts, and the decision, including the exact resolved input, is recorded on the bus as an event" (`substrate/docs/specs/technical_spec/draft7.md`, §1.1). A Producer's input is sealed, and "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories" (§8.3). Replay has four levels (§12): Level 1 rebuilds every View from the record; Level 2 adds every decision, with "no re-execution"; Level 3(a) re-runs real Producers and only when "every Producer kind [is] flagged deterministic by its author"; Level 3(b) replays recorded emissions in recorded order, "byte-identical to the input".

**A session's model call.** substrate-ui's session topology builds each call's prompt from the record: "the seed and the fragments by their precedence, the turns that are kept, the current one last, then the notices of work that ended", recorded as `PromptComposed` before it is sent (`topologies/session/prompt_assembly/model_prompt.py`, lines 3-8). `history_window.py` beside it decides which turns are kept, so Substrate does its own compaction. `CommandLineResponder.astream` (`substrate/src/substrate_language_models/command_line/responder.py`) starts the provider's program for that call, writes the prompt to its standard input, reads the reply, and lets the process end. Ollama's calls go over HTTP with the message list Substrate builds (`topologies/session/model_drivers/responders.py`, `_ollama_responder`).

**What this buys.** The record holds every prompt the model saw (`PromptComposed`). Any model can take the next turn, since each call is built from the record. The provider keeps nothing Substrate does not see.

**What it costs.** The provider has no session of its own, so its commands that act on a session have nothing to act on. Of Claude's 55 commands and Grok Build's 48, one-call runs keep `/context`, `/mcp`, `/session-info` and the skills (`2026-12-25-model-lists-from-providers/PLAN-…-r3.md`, section 10).

## 2. What each provider offers for keeping a session

### 2.1 Resumed per call: one process per call, the provider's session kept on its own disk

| Provider | How | Source |
| --- | --- | --- |
| Claude | `claude -p "<prompt>" --resume <session_id>`; the first call's `session_id` comes from its JSON output. `--session-id <uuid>` names a new session; `--fork-session` resumes into a new id; `--resume` also takes "the absolute path to a session's `.jsonl` transcript file" | code.claude.com/docs/en/headless.md, "Continue conversations"; `claude --help` |
| Codex | `codex exec resume <SESSION_ID>`, or `--last`; `codex exec fork <SESSION_ID> [PROMPT]` | learn.chatgpt.com/docs/developer-commands.md, `codex exec` |
| Grok Build | `grok -p "<prompt>" -r <ID>` (`--resume`), `-s <ID>` (`--session-id`), `-c` (`--continue`); "Headless runs are saved as sessions" | docs.grok.com/build/cli/headless-scripting.md |
| Ollama | none: the server keeps no conversation; a call carries its messages | Ollama's `/api/chat` |

### 2.2 Kept alive: one process for the whole session

| Provider | Channel | What it carries | Source |
| --- | --- | --- | --- |
| Claude | `claude -p --input-format stream-json --output-format stream-json`: messages and `control_request`s on standard input, events and `control_response`s on standard output | `initialize` answered with `models` (15) and `commands` (55, with the app's flags), run 2026-12-25; the docs warn that closing both pipes stops background commands ("Nothing reads the output any more") | `claude --help`; code.claude.com/docs/en/headless.md; the run |
| Codex | `codex app-server`, JSON-RPC over standard input and output | `thread/start`, `thread/resume`, `thread/fork`, `turn/start`, `turn/steer`, `turn/interrupt`, `thread/compact/start` and the notice `thread/compacted`, `thread/tokenUsage/updated`, `thread/goal/set`, `thread/name/set`, `config/read`, `model/list`; the reference says it "may change without notice" | schema from `codex app-server generate-json-schema`; learn.chatgpt.com/docs/developer-commands.md |
| Grok Build | `grok agent stdio`, the Agent Client Protocol | `initialize`, `authenticate`, `session/new` (returns 60 models with windows and efforts, three modes), `session/prompt`, `session/update` chunks, `available_commands_update` (48); capabilities `loadSession`, `list`, `resume`, `close` | docs.grok.com/build/cli/headless-scripting.md; run 2026-12-25 |
| Ollama | none | | |

## 3. What Substrate looks like with either

**The kernel does not change.** The provider's session is an execution resource, which §8.3 places in topology configuration, closed over by the Producer factory. Each turn stays a Producer started by a Trigger from a sealed input built from the Bus. What changes is that Producer's body, in substrate-ui's session topology:

- **Resumed per call (2.1):** the Producer runs the program with the provider's session id, sends only the new turn, and emits what comes back as Events. The session id is recorded when the first call returns it, so every later call is resumed from the record. `CommandLineResponder` keeps its one process per call.
- **Kept alive (2.2):** the topology starts the provider's process when the session opens and holds it; each turn's Producer writes the turn to it and emits the replies; the session's end closes it.

**The provider's own commands then work as in its terminal**, because there is a session to act on: Claude's `/compact`, `/context`, `/goal`, `/rename`; Codex's `thread/compact/start`, `thread/goal/set`, `codex review`; Grok Build's `/compact`, `/goal`, `/memory`.

## 4. What changes in Substrate's promises

| Promise | Today | With the provider keeping the session |
| --- | --- | --- |
| The record holds what the model saw | Yes: `PromptComposed` per call | No: the provider adds its own history and, after its own compaction, its own summary. The Producer emits what the provider reports as Events (Codex `thread/compacted`, `thread/tokenUsage/updated`), so the record says that it happened; it does not hold the provider's context |
| Replay levels 1, 2 and 3(b) (§12) | Hold | Hold: they read recorded Events |
| Replay level 3(a) | Not for model Producers (not deterministic) | Unchanged |
| Any model takes the next turn | Yes | Within one provider only: another provider never saw the conversation |
| Substrate's own compaction (`history_window.py`) | Decides what each call sees | Does not apply: the provider compacts its own session, at the window Substrate sets (Claude `--autocompact`, Codex `model_auto_compact_token_limit`) |
| Ollama | One way | Unchanged: Ollama has no session |

## 5. The choice, per session

A session opens in one of two modes, picked once in the picker:

- **Substrate keeps the conversation.** Today's way: any model, switchable mid-session; the record is the whole context; the provider commands of plan r3's section 10.
- **The provider keeps the conversation.** One provider for the session; its full command set; the record logs every turn and every provider event, and the provider holds the context.

Both are the same kernel; the mode selects the Producer factory in the session topology.

## 6. Settled, 2026-12-25

1. **A resumed Claude session keeps the system prompt it started with.** A session begun with "Answer every message in French only" was resumed with `--system-prompt "The project codename is ZEBRA-41…"` and asked for the codename; it answered in French that it found no codename. Substrate's seed and fragments go in a resumed Claude session's first call only, or as turn text after.
2. **Codex threads and Grok Build sessions survive a restart of Substrate.** Codex's app-server page: "`thread/resume` - reopen an existing thread by id so later `turn/start` calls append to it"; `thread/read` and `thread/items/list` read "stored" and "persisted" threads (learn.chatgpt.com/docs/app-server.md). Grok Build: a fresh `grok agent stdio` answered `session/load` for a session made by an earlier process (`b11fbb8b-…`) with its modes and models.
3. **Claude reports its own compaction.** The Agent SDK reference defines `SDKCompactBoundaryMessage`: `type: "system"`, `subtype: "compact_boundary"`, `compact_metadata: { trigger: "manual" | "auto", pre_tokens }` (code.claude.com/docs/en/agent-sdk/typescript.md). The Producer emits it as an Event, so the record says when Claude compacted and from how many tokens.
4. **Claude resumes from a transcript Substrate writes.** A file of two lines, a `user` entry ("My secret word is pelican. Remember it.") and an `assistant` entry ("Noted."), each with `type`, `uuid`, `parentUuid`, `sessionId`, `cwd`, `timestamp`, `isSidechain`, `userType`, `version` and `message`, written outside Claude, was passed as `claude -p --resume <absolute path> --system-prompt "The project codename is ZEBRA-41."` with "Give my secret word, then the project codename". Claude answered "pelican" and "ZEBRA-41": it took the written history and, since the file holds no system prompt, the new one.

## 7. A third shape, from 6.4

**The record stays the conversation, and Claude holds a session.** Each call, the Producer writes the turns the record keeps (what `history_window.py` keeps today) as a Claude transcript and runs `claude -p --resume <that file> --system-prompt <the seed and fragments>`. Claude then has a session for its commands (`/compact`, `/context`, `/goal`, `/rename` act on it), while every call is still built from the record, so the model can change mid-session and `PromptComposed` still holds what Claude was given. What Claude does to its session during the call (a `compact_boundary`, a rename) is emitted as Events. **Codex takes the same shape.** Its app server's `thread/inject_items` appends "prebuilt Responses API items to a loaded thread's prompt history without starting a user turn" (learn.chatgpt.com/docs/app-server.md). Run 2026-12-25 in one `codex app-server` process that then ended: `thread/start`, `thread/inject_items` with a `user` item ("My secret word is pelican. Remember it.") and an `assistant` item ("Noted."), then `turn/start` asking for the word; Codex answered "pelican". Each call starts the app server, starts a thread, injects the turns the record keeps, runs the turn, and ends: one process per call.

**Grok Build's only documented route is `/resume-claude`.** Its sessions page documents resuming its own sessions and nothing that loads given history (docs.grok.com/build/features/sessions.md); its agent's commands include `resume-claude` and `resume-codex`, which continue "from a Claude Code session … one you name by description or ID" (docs.grok.com/build/modes-and-commands.md). Substrate would write the Claude transcript of 6.4 and start Grok from it. Run 2026-12-25: `grok -p "/resume-claude e90dadf7-…"` stopped at "Weekly usage limit reached. It resets in 3 days.", because the command calls the model. Whether Grok takes the history is the one result this research lacks, and the Grok account's limit is what holds it.
