# How Substrate can run a model provider other than one call at a time

*2026-12-25, round 2. Round 1 (`superseded/`) held the same facts in a harder order; this round leads with the answer and puts the evidence last. Every claim is backed by a run on this machine or a provider's own documentation, listed in section 6.*

## 1. The question

The Architect, 2026-12-25: "what does substrate look like if we run it not one call at a time? or we offer an option to use it as it is currently, and then as not one call."

The question arose because, run one call at a time, a provider keeps few of its own slash commands: of Claude's 55 and Grok Build's 48, only `/context`, `/mcp`, `/session-info` and the skills work (`2026-12-25-model-lists-from-providers/PLAN-…-r3.md`, section 10). Commands such as `/compact`, `/goal` and `/rename` need the provider to hold a session.

## 2. The answer

There are three ways to run a provider. All three keep Substrate's kernel as it is, because the kernel already puts a live connection in the topology rather than in a Producer's input (technical spec draft 7, §8.3: "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories"). Each turn stays a Producer started by a Trigger. Only that Producer's body, in substrate-ui's session topology, differs.

| | A. Today | B. The provider keeps the conversation | C. Substrate writes the conversation into the provider's session |
| --- | --- | --- | --- |
| **Each call** | Starts the provider with the whole prompt Substrate built from its record, then ends | Starts the provider on its own saved session (or talks to one kept running) and sends only the new turn | Writes the turns Substrate's record keeps into a fresh provider session, then sends the new turn, then ends |
| **Who holds the conversation** | Substrate's record | The provider | Substrate's record |
| **Provider's own commands** | Few (section 1) | All of them | All of them, acting on a session that lasts the call |
| **Change model mid-session** | Any model | No: another provider never saw the conversation | Any model |
| **The record shows what the model saw** | Yes (`PromptComposed`) | No: the provider adds its own history and its own compaction | Yes |
| **Processes** | One per call | One per call (resumed), or one per session (kept running) | One per call |
| **Works for** | Claude, Codex, Grok Build, Ollama | Claude, Codex, Grok Build | Claude and Codex, shown by runs; Grok Build not yet shown (section 5) |

**C keeps everything A promises and adds the providers' commands.** B gives the same commands but gives up two of Substrate's promises: that any model can take the next turn, and that the record holds what the model saw.

**As an option.** A session can open in A or C (or B), chosen once in the picker. Ollama runs only as A: its server keeps no session, and every Ollama call already carries the messages Substrate sends.

## 3. Today, in brief

substrate-ui builds each call's prompt from the record: "the seed and the fragments by their precedence, the turns that are kept, the current one last, then the notices of work that ended", and records it as `PromptComposed` before sending it (`topologies/session/prompt_assembly/model_prompt.py`). `history_window.py` decides which turns are kept, so Substrate does its own compaction. `CommandLineResponder.astream` (`substrate/src/substrate_language_models/command_line/responder.py`) starts the provider's program, writes the prompt to it, reads the reply, and lets it end.

## 4. Each provider, for each way

| Provider | B, resumed per call | B, kept running | C, history written in |
| --- | --- | --- | --- |
| **Claude** | `claude -p "<turn>" --resume <session_id>` | `claude -p --input-format stream-json --output-format stream-json`, one process for the session | Substrate writes a transcript file of the kept turns; `claude -p --resume <that file> --system-prompt <seed and fragments> "<turn>"` |
| **Codex** | `codex exec resume <session_id> "<turn>"` | `codex app-server`: `thread/resume`, then `turn/start` per turn | One `codex app-server` per call: `thread/start`, `thread/inject_items` with the kept turns, `turn/start`, end |
| **Grok Build** | `grok -p "<turn>" -r <session_id>` | `grok agent stdio`: `session/new` or `session/load`, then `session/prompt` per turn | Substrate writes a Claude transcript; Grok starts from it with `/resume-claude <id>` (not yet run, section 5) |
| **Ollama** | none | none | none; A only |

**What a provider reports back, for the record.** Claude marks its own compaction with a `system` message of subtype `compact_boundary`, carrying `trigger` (`manual` or `auto`) and `pre_tokens`. Codex sends `thread/compacted` and `thread/tokenUsage/updated`. The session's Producer emits these as Events, so the record shows when the provider compacted.

**Two behaviors that shape B and C.**
- A resumed Claude session keeps the system prompt it began with; `--system-prompt` on a resume is ignored. In B, Substrate's seed and fragments go in the first call only. In C, every call starts from a file that holds no system prompt, so the call's `--system-prompt` applies.
- Codex threads and Grok Build sessions are stored by the provider and reopen after Substrate restarts: Codex by `thread/resume`, Grok by `session/load`.

## 5. The one result not yet in hand

Whether Grok Build takes history Substrate writes. Its documentation names one route: its agent's `/resume-claude` continues "from a Claude Code session … one you name by description or ID". The run, `grok -p "/resume-claude e90dadf7-…"`, stopped at "Weekly usage limit reached. It resets in 3 days.", because the command calls the model. The run is repeated when the Grok account allows it.

## 6. Evidence

**Runs on this machine, 2026-12-25.**

| What | Command | Result |
| --- | --- | --- |
| Claude resumes from a transcript written outside it | A two-line file (`user`: "My secret word is pelican. Remember it."; `assistant`: "Noted.") passed as `claude -p --resume <path> --system-prompt "The project codename is ZEBRA-41."`, asking for both | "pelican", "ZEBRA-41" |
| A resumed Claude session keeps its first system prompt | Session begun with "Answer every message in French only", resumed with a system prompt naming codename ZEBRA-41, asked for it | It answered in French that it found no codename |
| Codex takes written history | One `codex app-server`: `thread/start`, `thread/inject_items` (the same two turns), `turn/start` asking for the word | "pelican" |
| Codex runs no slash command in `exec` | `codex exec --json "/status"` | The model answered the text (14,068 input tokens) |
| Grok Build reloads a session from a new process | `grok agent stdio`, `session/load` of a session an earlier process made | Returned its modes and models |
| Claude and Grok Build list models and commands at startup | Claude `initialize` control request; Grok `session/new` | Claude: 15 models, 55 commands with the app's flags. Grok: 60 models with windows and efforts, 48 commands |

**Documentation, read whole on 2026-12-25.**

- Substrate technical spec draft 7: §1.1 (Triggers create Producers from sealed inputs), §8.3 (execution resources in topology configuration), §12 (replay levels).
- code.claude.com/docs/en/headless.md: "Continue conversations" (`--continue`, `--resume`, resuming from a transcript's path).
- code.claude.com/docs/en/agent-sdk/typescript.md: `SDKCompactBoundaryMessage`.
- learn.chatgpt.com/docs/developer-commands.md: `codex exec resume`, `codex exec fork`.
- learn.chatgpt.com/docs/app-server.md: `thread/start`, `thread/resume`, `thread/inject_items` ("These items are persisted to the rollout and included in subsequent model requests"), `thread/compact/start`.
- docs.grok.com/build/cli/headless-scripting.md and docs.grok.com/build/features/sessions.md: `-p`, `-r`, `-s`, sessions saved to disk.
- docs.grok.com/build/modes-and-commands.md: `/resume-claude`, `/resume-codex`.

**What changes in Substrate's replay (spec §12).** Levels 1, 2 and 3(b) read recorded Events, so they hold in A, B and C. Level 3(a) re-runs real Producers and applies only to Producers flagged deterministic, which model Producers never were.
