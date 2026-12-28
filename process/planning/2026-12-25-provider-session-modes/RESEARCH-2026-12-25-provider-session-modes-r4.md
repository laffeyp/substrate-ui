# How Substrate can run a model provider other than one call at a time

*2026-12-28, round 4. Round 3 (`superseded/`) numbered the three ways and left out how the third handles the provider's commands. This round names the three ways, gives each section a header that says what it holds, and works out the third way's commands in full. Every claim is backed by a run saved in `evidence/` or by a provider's documentation quoted in the last section.*

## The question this paper answers

The Architect, 2026-12-25: "what does substrate look like if we run it not one call at a time? or we offer an option to use it as it is currently, and then as not one call."

Run as Substrate runs them today, the providers keep few of their own slash commands. Of Claude's 55 and Grok Build's 48, only `/context`, `/mcp`, `/session-info` and the skills work (`2026-12-25-model-lists-from-providers/PLAN-…-r3.md`, section 10). Commands such as `/compact`, `/goal` and `/rename` act on a session the provider holds, and today the provider holds none.

## Two terms the paper uses

**Substrate's record** is the session's log on disk. Every message, every reply and every prompt Substrate sent to a model is an Event in it.

**A provider's session** is the conversation the provider itself keeps on its own disk: Claude's transcript file, Codex's thread, Grok Build's session. The provider's own commands act on it.

## The three ways, in one table

| | Full prompt | Provider-held session | Rebuilt session |
| --- | --- | --- | --- |
| In one line | Substrate sends the whole conversation as one prompt each turn | The provider keeps the conversation; Substrate sends only the new turn | Substrate writes the conversation into a new provider session each turn, then sends the new turn into it |
| Who keeps the conversation | Substrate | The provider | Substrate |
| The provider's own commands | Do nothing | All work | Work within the turn; Substrate carries forward the ones that must last (below) |
| Change model mid-session | Yes | No | Yes |
| The record holds what the model was given | Yes | No | Yes |
| Substrate's instructions reach every turn | Yes | Claude: first turn only | Yes |
| Processes | One per turn | One per turn, or one per session | One per turn |
| Claude | Yes | Yes, run | Yes, run |
| Codex | Yes | Yes, run | Yes, run |
| Grok Build | Yes | From its docs; not run | Not yet shown |
| Ollama | Yes | No | No |

**Full prompt** is how Substrate runs today. **Rebuilt session** keeps everything Full prompt promises and gives the provider a real session for its commands. **Provider-held session** gives the provider's full command set and gives up two of Substrate's promises: that any model can take the next turn, and that the record holds what the model was given.

## The example used throughout

A session on Claude, in a workspace. Two turns have happened:

> 1. The user: "Read `server.py` and list its routes." Claude lists eleven routes.
> 2. The user: "Which of them write to disk?" Claude names three.

Turn 3 reads: **"/compact, then summarise what we found."**

## Full prompt: Substrate sends the whole conversation each turn

**How a turn runs.**
1. Substrate builds one prompt from its record: its standing instructions, turns 1 and 2, then turn 3's text. It records that prompt as an Event (`PromptComposed`).
2. Substrate starts `claude -p` and writes the prompt to it.
3. Claude holds no session, so "/compact" is only words in the message. Nothing is compacted. In the run, Claude answered: "I can't run `/compact` myself. It's a client command, so you'll need to type it."
4. Claude answers, the process ends, and Substrate records the answer.

**What it gives.** Any model can take any turn: turn 4 could go to Codex, built from the same record. The record holds exactly what the model saw. Substrate compacts the conversation itself (`history_window.py` decides which turns each prompt keeps).

**What it lacks.** The provider's session commands. Codex's are lost entirely: `codex exec` read "/status" as words and the model answered them.

## Provider-held session: the provider keeps the conversation

**How a turn runs.**
1. Substrate runs `claude -p "/compact, then summarise what we found." --resume <session id>`, with the id Claude gave back on turn 1.
2. Claude opens its saved session, which holds turns 1 and 2, compacts it and answers. In the run, `/compact` on a resumed session sent a `compact_boundary` with `trigger` `manual`, from 17,447 tokens to 4,016.
3. Substrate records the compaction notice and the answer, and the process ends.

One provider process can instead stay open for the whole session and take each turn: Claude's stream-json mode, Codex's app server (`thread/resume`, then `turn/start`), Grok Build's `grok agent stdio` (`session/load`, then `session/prompt`).

**What it gives.** Every provider command works as in the provider's own terminal.

**What it costs.**
- Turn 4 cannot go to Codex. Codex never saw turns 1 to 3.
- The record no longer holds what the model was given. After `/compact`, Claude works from a summary held in its own session.
- A resumed Claude session keeps the system prompt it began with. In the run, a session begun with "Answer every message in French only" was resumed with a system prompt naming a codename; it answered in French that it found no codename. Substrate's standing instructions reach Claude on turn 1 only.

## Rebuilt session: Substrate writes the conversation into the provider each turn

**How a turn runs.**
1. Substrate writes the turns its record keeps into a new session in the provider's own format: for Claude, a transcript file; for Codex, a new thread filled through `thread/inject_items`.
2. Substrate runs the new turn in that session, with its standing instructions: `claude -p --resume <file> --system-prompt <instructions> "<turn>"`.
3. The provider treats the written turns as its own history and runs the turn, commands included. In the run, `/compact` on a transcript Substrate wrote sent a `compact_boundary` with `trigger` `manual`.
4. Substrate records what the provider reports and its answer. The process ends. The written session served this turn only; turn 4 gets a new one, written again from the record.

**What it gives.** Everything Full prompt gives, plus a real session for the provider's commands. In the runs, Claude recalled "pelican" from a transcript Substrate wrote and "ZEBRA-41" from the new system prompt; Codex recalled "pelican" from injected history.

**What it costs.** Substrate writes each provider's session format, and it must carry forward any command whose effect has to outlast the turn. The next section sets those out.

## How the Rebuilt session handles the provider's commands

The written session lasts one turn. A provider command therefore falls into one of three groups.

**Commands whose effect ends within the turn run as they are.** They report on the session, or act on the workspace rather than the session.

| Command | Provider | What it does |
| --- | --- | --- |
| `/context` | Claude | Reports the window and token use of the session it was given |
| `/mcp` | Claude | Reports the MCP servers' status |
| `/session-info` | Grok Build | Reports the model and window |
| skills, `/<skill-name>` | Claude, Grok Build | Run the skill on the turn |
| `/init` | Claude | Writes `CLAUDE.md` into the workspace, which outlasts the turn by itself |
| `codex review` | Codex | Reviews the working tree; its own command, not a slash command |

**Commands that change the session are carried forward by Substrate.** Each changes the provider's session, which is discarded at the turn's end. Substrate records what the command did and writes it into every later turn's session, or runs its own command of the same name instead.

| Command | What it changes | What Substrate does |
| --- | --- | --- |
| `/compact` | Folds earlier turns into a summary | Records the summary the provider produces, with its `compact_boundary` (Claude) or `thread/compacted` (Codex), and writes the summary in place of the folded turns into every later turn's session. Substrate's own compaction is the alternative: the same name reaches `history_window.py`. |
| `/clear` | Empties the session | Substrate's own `/clear` |
| `/rename` | Names the provider's session | Substrate's own `/name`, which names the Substrate session |
| `/model`, `/effort` | Model and effort for the session | Substrate's own `/model` and `/think`, applied to every turn's call |

**Commands that run across many turns are not offered.** A multi-turn `/goal` (Claude, Codex, Grok Build) works toward an objective "across many rounds" (docs.grok.com/build/modes-and-commands.md). In a Rebuilt session each turn ends its provider process, so the goal stops with the turn. Offering it would mean a provider process that outlives a turn, which is the Provider-held session.

## How a session chooses its way

The picker asks once, as a session opens, which way to run it. Full prompt and Rebuilt session can switch model mid-session; Provider-held session cannot. Ollama runs only Full prompt: its server keeps no session, and every Ollama call already carries the messages Substrate sends.

## What changes in Substrate itself

**The kernel does not change.** Each turn stays a Producer started by a Trigger. The provider process, or the written session file, is a resource of substrate-ui's session topology, where the technical spec puts such things (draft 7, §8.3: "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories").

**Replay holds in all three ways.** Replay levels 1, 2 and 3(b) read recorded Events (§12). Level 3(a) re-runs real Producers and applies only to Producers flagged deterministic, which model Producers never were.

**substrate-ui gains, for the Rebuilt session:** a writer of each provider's session format (a Claude transcript; Codex `thread/inject_items` items); Producer bodies that run a turn in the written session; Events for what a provider reports (`compact_boundary`, `thread/compacted`, `thread/tokenUsage/updated`); and the carrying forward of a provider's compaction summary.

## Each provider, each way

| Provider | Full prompt | Provider-held, a process per turn | Provider-held, one process per session | Rebuilt session |
| --- | --- | --- | --- | --- |
| Claude | `claude -p` with the whole prompt | `claude -p "<turn>" --resume <session id>` | `claude -p --input-format stream-json --output-format stream-json` | Write a transcript; `claude -p --resume <file> --system-prompt <…> "<turn>"` |
| Codex | `codex exec` with the whole prompt | `codex exec resume <session id> "<turn>"` | `codex app-server`: `thread/resume`, `turn/start` | One `codex app-server` per turn: `thread/start`, `thread/inject_items`, `turn/start` |
| Grok Build | `grok -p` with the whole prompt | `grok -p "<turn>" -r <session id>` | `grok agent stdio`: `session/load`, `session/prompt` | Write a Claude transcript; start from it with `/resume-claude <id>` (not yet run) |
| Ollama | `/api/chat` with the messages | none | none | none |

What each reports back for the record: Claude marks compaction with `compact_boundary` (`trigger`, `pre_tokens`, `post_tokens`); Codex sends `thread/compacted` and `thread/tokenUsage/updated`. Codex threads and Grok sessions reopen after Substrate restarts (`thread/resume`, `session/load`).

## What is not yet shown

**Grok Build in the Provider-held and Rebuilt sessions.** `grok -p … -r <id>` and `/resume-claude` both call the model, and the Grok account stopped every such run with "Weekly usage limit reached. It resets in 3 days." The runs are repeated when the account allows.

**A second turn to a provider process kept open.** Claude's `initialize` and Grok's `session/new` were answered, and Codex's app server ran one whole turn, but no run sent a second turn to a process kept open.

## Evidence

Every run's input and output is in `evidence/` beside this file. All runs were on this machine on 2026-12-25 with Claude Code 2.1.358 (`claude-haiku-5-5`), codex-cli 0.177.4 and grok 2.0.25. Claude runs used the app's flags, `--setting-sources "" --strict-mcp-config`.

### Runs

| Claim | Command | What came back | Saved as |
| --- | --- | --- | --- |
| Full prompt: a slash command inside a prompt is only words | `claude -p` with two earlier turns as text, then "/compact, then summarise what we found." | No `compact_boundary`; "I can't run `/compact` myself. It's a client command, so you'll need to type it." | `way1-claude-compact-as-text.jsonl` |
| Full prompt: Codex reads a slash command as text | `codex exec --json "/status"` | The model answered in words; 14,068 input tokens, 57 output | not saved |
| Provider-held: Claude compacts its resumed session | `claude -p --resume f407d2b7-… "/compact"` | `compact_boundary`, `trigger` `manual`, `pre_tokens` 17447, `post_tokens` 4016 | `way2-claude-compact.jsonl` |
| Provider-held: Codex continues its thread | `codex exec --json "My secret word is heron. Reply only: noted."`, then `codex exec resume 01a2b939-… "What is my secret word? …"` | "noted."; then, same `thread_id`, "heron" | `way2-codex-first.jsonl`, `way2-codex-resume.jsonl` |
| Provider-held: a resumed Claude session keeps its first system prompt | Begun with "Answer every message in French only."; resumed with a system prompt naming codename ZEBRA-41 | "Je ne trouve pas de codename de projet dans le contexte disponible." | not saved |
| Rebuilt: Claude takes written history and a new system prompt | Two-line transcript written outside Claude; `claude -p --resume <file> --system-prompt "The project codename is ZEBRA-41." …` | "pelican" / "ZEBRA-41" | `way3-claude-written-transcript.jsonl`, `way3-claude-recall-output.json` |
| Rebuilt: Claude's command acts on the written session | The example's two turns as a written transcript; `claude -p --resume <file> "/compact"` | `compact_boundary`, `trigger` `manual` | `way3-claude-example-transcript.jsonl`, `way3-claude-compact.jsonl` |
| Rebuilt: Codex takes written history | `codex app-server`: `thread/start`, `thread/inject_items`, `turn/start` | `{"id": 2, "result": {}}`, then "pelican" | `way3-codex-inject.py`, `way3-codex-inject-output.txt` |
| Grok Build reopens a session in a new process | `grok agent stdio`: `session/load` of a session an earlier process made | Its `modes` and `models` | not saved |

(The saved files keep the names `way1`, `way2`, `way3` of rounds 2 and 3: Full prompt, Provider-held session and Rebuilt session, in that order.)

### Documentation, quoted

- **Substrate technical spec, draft 7, §8.3:** "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories."
- **Substrate technical spec, draft 7, §12:** Level 2 "requires *no re-execution* — the decisions were recorded when they happened"; Level 3(b) replays "recorded emissions in recorded order … byte-identical to the input".
- **code.claude.com/docs/en/headless.md, "Continue conversations":** "Use `--continue` to continue the most recent conversation, or `--resume` with a session ID to continue a specific conversation." And: "In place of the session ID, you can pass `--resume` the absolute path to a session's `.jsonl` transcript file, and Claude Code continues the conversation stored in that file."
- **code.claude.com/docs/en/agent-sdk/typescript.md, `SDKCompactBoundaryMessage`:** `type: "system"; subtype: "compact_boundary"; … compact_metadata: { trigger: "manual" | "auto"; pre_tokens: number; }`.
- **learn.chatgpt.com/docs/developer-commands.md, `codex exec`:** "The optional `resume` subcommand lets you continue non-interactive tasks."
- **learn.chatgpt.com/docs/app-server.md:** "`thread/resume` - reopen an existing thread by id so later `turn/start` calls append to it." And: "Use `thread/inject_items` to append prebuilt Responses API items to a loaded thread's prompt history without starting a user turn. These items are persisted to the rollout and included in subsequent model requests."
- **docs.grok.com/build/features/sessions.md:** "Grok saves every conversation to disk automatically: prompts, responses, and tool calls. Sessions work the same in the TUI, headless mode, and over ACP." And: "In headless mode, read the session ID back from JSON output and pass it to `-r`".
- **docs.grok.com/build/modes-and-commands.md:** "`/resume-claude [session]` | Continue from a Claude Code session: the newest one for this folder, or one you name by description or ID"; `/goal` lets Grok "work toward it across many rounds".
