# How Substrate can run a model provider other than one call at a time

*2026-12-25, round 3. Rounds 1 and 2 (`superseded/`) held the same facts but named the three ways only by letter and never showed one at work. This round names each way, walks one example through each, and then compares them. Every claim is backed by a run on this machine or a provider's own documentation, listed in section 7.*

## 1. The question

The Architect, 2026-12-25: "what does substrate look like if we run it not one call at a time? or we offer an option to use it as it is currently, and then as not one call."

Run as today, a provider keeps few of its own slash commands. Of Claude's 55 and Grok Build's 48, only `/context`, `/mcp`, `/session-info` and the skills work (`2026-12-25-model-lists-from-providers/PLAN-…-r3.md`, section 10). Commands such as `/compact`, `/goal` and `/rename` act on a session the provider holds, and today the provider holds none.

## 2. Two terms

- **Substrate's record** is the session's log on disk. Every message, every reply and every prompt Substrate sent to a model is an Event in it.
- **A provider's session** is the conversation the provider itself keeps, on its own disk, when it is allowed to: Claude's transcript file, Codex's thread, Grok Build's session. A provider's own commands act on this.

## 3. The example

A session in a workspace, on Claude. Two turns have happened:

> 1. The user: "Read `server.py` and list its routes." Claude lists eleven routes.
> 2. The user: "Which of them write to disk?" Claude names three.

Turn 3 reads: **"/compact, then summarise what we found."**

## 4. The three ways

### Way 1: Substrate sends the whole conversation each time (today)

**What it is.** Substrate keeps the conversation in its record. The provider keeps nothing between turns. Each turn, Substrate builds one prompt holding the whole conversation and starts the provider fresh with it.

**Turn 3, step by step.**
1. Substrate builds a prompt from its record: its standing instructions, turns 1 and 2, then turn 3's text. It records that prompt as an Event (`PromptComposed`).
2. Substrate starts `claude -p` and writes the prompt to it.
3. Claude has no session of its own, so it reads "/compact" as words in a message. Nothing is compacted.
4. Claude answers, the process ends, and Substrate records the answer.

Any model can take any turn: turn 4 could go to Codex, built from the same record, and the record holds exactly what the model saw. The price is that the provider's session commands do nothing.

### Way 2: The provider remembers the conversation

**What it is.** The provider keeps the conversation in its own session. Substrate sends only each new turn and tells the provider which session to continue.

**Turn 3, step by step.**
1. Substrate runs `claude -p "/compact, then summarise what we found." --resume <session id>`, with the id Claude gave back on turn 1.
2. Claude opens its own saved session, which holds turns 1 and 2, runs `/compact` on it (folding turns 1 and 2 into a summary), then answers.
3. Claude reports the compaction (a `compact_boundary` message) and its answer. Substrate records both, and the process ends.

One provider process can also stay open for the whole session and take each turn in place of a new process per turn.

Every provider command now works as in the provider's own terminal. Three things are lost:
- Turn 4 cannot go to Codex: Codex never saw turns 1 to 3.
- Substrate's record no longer holds what the model saw. After `/compact`, Claude works from its own summary, which Substrate never sees.
- Substrate's standing instructions reach Claude on turn 1 only: a resumed Claude session keeps the system prompt it started with.

### Way 3: Substrate rebuilds the provider's session each time

**What it is.** Substrate keeps the conversation in its record, as in way 1. Each turn, Substrate writes the conversation into a brand-new provider session, in the provider's own format, then sends the new turn into it. The provider has a real session to act on, for the length of that one call.

**Turn 3, step by step.**
1. Substrate writes turns 1 and 2 from its record into a new Claude transcript file.
2. Substrate runs `claude -p "/compact, then summarise what we found." --resume <that file> --system-prompt <its standing instructions>`.
3. Claude opens the file as its session, runs `/compact` on it, then answers.
4. Claude reports the compaction and the answer. Substrate records both, and the process ends. The file was made for this call; turn 4 gets a new one, written again from the record.

Every provider command works, as in way 2. Any model can take any turn, as in way 1: turn 4 could go to Codex, which gets the same record written into a Codex thread. The record holds what the model was given.

The work falls on Substrate, which must write each provider's session format. Claude's is a transcript file; Codex's is a thread filled through `thread/inject_items`. For Grok Build it is not yet shown (section 6).

## 5. The three ways side by side

| | Way 1: Substrate sends the whole conversation | Way 2: the provider remembers | Way 3: Substrate rebuilds the provider's session |
| --- | --- | --- | --- |
| Who keeps the conversation | Substrate | The provider | Substrate |
| Provider's own commands (`/compact`, `/goal`, …) | Do nothing | Work | Work |
| Change model mid-session | Yes | No | Yes |
| The record holds what the model saw | Yes | No | Yes |
| Substrate's instructions reach every turn | Yes | First turn only (Claude) | Yes |
| Processes | One per turn | One per turn, or one per session | One per turn |
| Claude | Yes | Yes | Yes, shown by a run |
| Codex | Yes | Yes | Yes, shown by a run |
| Grok Build | Yes | Yes | Not yet shown |
| Ollama | Yes | No: its server keeps no session | No |

**Offered as an option.** The picker asks once, as a session opens, which way to run it. Way 3 keeps everything way 1 promises and adds the provider's commands. Way 2 gives the same commands but gives up two of Substrate's promises. Ollama always runs way 1.

**What does not change.** Substrate's kernel. Each turn is still a Producer started by a Trigger. The provider process or file is a resource of substrate-ui's session topology, where the technical spec puts such things (draft 7, §8.3: "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories"). Replay levels 1, 2 and 3(b) read recorded Events and hold in all three ways (§12).

## 6. How each provider does each way

| Provider | Way 2, a new process per turn | Way 2, one process per session | Way 3 |
| --- | --- | --- | --- |
| Claude | `claude -p "<turn>" --resume <session id>` | `claude -p --input-format stream-json --output-format stream-json` | Write a transcript; `claude -p --resume <file> --system-prompt <…> "<turn>"` |
| Codex | `codex exec resume <session id> "<turn>"` | `codex app-server`: `thread/resume`, then `turn/start` per turn | One `codex app-server` per turn: `thread/start`, `thread/inject_items` with the turns, `turn/start` |
| Grok Build | `grok -p "<turn>" -r <session id>` | `grok agent stdio`: `session/load`, then `session/prompt` per turn | Write a Claude transcript; start Grok from it with `/resume-claude <id>`. Not yet run: the run stopped at "Weekly usage limit reached. It resets in 3 days." It is repeated when the Grok account allows |
| Ollama | none | none | none |

What each reports back for the record: Claude marks compaction with `compact_boundary` (`trigger`, `pre_tokens`); Codex sends `thread/compacted` and `thread/tokenUsage/updated`. Codex threads and Grok sessions reopen after Substrate restarts (`thread/resume`, `session/load`).

## 7. Evidence

Every run's input and output is saved in `evidence/` beside this file. All runs were on this machine on 2026-12-25 with Claude Code 2.1.358 (`claude-haiku-5-5`), codex-cli 0.177.4 and grok 2.0.25. Claude runs used the app's own flags, `--setting-sources "" --strict-mcp-config`.

### 7.1 Runs

| Claim | Command | What came back | Saved as |
| --- | --- | --- | --- |
| Way 1: a slash command inside a prompt is only words | `claude -p` given a prompt holding two earlier turns as text, then "/compact, then summarise what we found." | No `compact_boundary`. The reply began: "I can't run `/compact` myself. It's a client command, so you'll need to type it." | `way1-claude-compact-as-text.jsonl` |
| Way 1: Codex reads a slash command as text | `codex exec --json "/status"` | The model answered in words; 14,068 input tokens, 57 output | (output in this session's log; not saved) |
| Way 2: Claude compacts its own resumed session | `claude -p --resume f407d2b7-… "/compact"` on a session of three earlier turns | `{"type":"system","subtype":"compact_boundary","compact_metadata":{"trigger":"manual","pre_tokens":17447,"post_tokens":4016,…}}` | `way2-claude-compact.jsonl` |
| Way 2: Codex continues its own thread | `codex exec --json "My secret word is heron. Reply only: noted."`, then `codex exec resume 01a2b939-… "What is my secret word? …"` | First: "noted." Resume, same `thread_id`: "heron" | `way2-codex-first.jsonl`, `way2-codex-resume.jsonl` |
| Way 2: a resumed Claude session keeps its first system prompt | Session begun with `--system-prompt "Answer every message in French only."`; resumed with `--system-prompt "The project codename is ZEBRA-41. …"`, asked for the codename | "Je ne trouve pas de codename de projet dans le contexte disponible." | (output in this session's log; not saved) |
| Way 3: Claude takes history Substrate writes, and a new system prompt | Two-line transcript written outside Claude (`user`: "My secret word is pelican. Remember it."; `assistant`: "Noted."); `claude -p --resume <file> --system-prompt "The project codename is ZEBRA-41." "Give my secret word, then the project codename, nothing else."` | "pelican" / "ZEBRA-41" | `way3-claude-written-transcript.jsonl`, `way3-claude-recall-output.json` |
| Way 3: Claude's commands act on the written session | The section 3 example's two turns written as a four-line transcript; `claude -p --resume <file> "/compact"` | `compact_boundary`, `trigger` `manual`, `pre_tokens` 66, `post_tokens` 3821 | `way3-claude-example-transcript.jsonl`, `way3-claude-compact.jsonl` |
| Way 3: Codex takes history Substrate writes | One `codex app-server`: `initialize`, `thread/start`, `thread/inject_items` with the same two turns, `turn/start` "What is my secret word? Reply with the word only." | `inject: {"id": 2, "result": {}}`, then "pelican" | `way3-codex-inject.py`, `way3-codex-inject-output.txt` |
| Grok Build reopens a session from a new process | `grok agent stdio`: `initialize`, `session/load` of `b11fbb8b-…`, made by an earlier process | A result with its `modes` and `models` | (output in this session's log; not saved) |

### 7.2 Documentation, quoted

- **Substrate technical spec, draft 7, §8.3:** "Execution resources (connections, handles) belong in topology configuration, closed over by Producer factories."
- **Substrate technical spec, draft 7, §12:** Level 2 "requires *no re-execution* — the decisions were recorded when they happened"; Level 3(b) replays "recorded emissions in recorded order … byte-identical to the input".
- **code.claude.com/docs/en/headless.md, "Continue conversations":** "Use `--continue` to continue the most recent conversation, or `--resume` with a session ID to continue a specific conversation." And: "In place of the session ID, you can pass `--resume` the absolute path to a session's `.jsonl` transcript file, and Claude Code continues the conversation stored in that file."
- **code.claude.com/docs/en/agent-sdk/typescript.md, `SDKCompactBoundaryMessage`:** `type: "system"; subtype: "compact_boundary"; … compact_metadata: { trigger: "manual" | "auto"; pre_tokens: number; }`.
- **learn.chatgpt.com/docs/developer-commands.md, `codex exec`:** "The optional `resume` subcommand lets you continue non-interactive tasks."
- **learn.chatgpt.com/docs/app-server.md:** "`thread/resume` - reopen an existing thread by id so later `turn/start` calls append to it." And: "Use `thread/inject_items` to append prebuilt Responses API items to a loaded thread's prompt history without starting a user turn. These items are persisted to the rollout and included in subsequent model requests."
- **docs.grok.com/build/features/sessions.md:** "Grok saves every conversation to disk automatically: prompts, responses, and tool calls. Sessions work the same in the TUI, headless mode, and over ACP." And: "In headless mode, read the session ID back from JSON output and pass it to `-r`".
- **docs.grok.com/build/modes-and-commands.md:** "`/resume-claude [session]` | Continue from a Claude Code session: the newest one for this folder, or one you name by description or ID".

### 7.3 Not run

- **Grok Build, ways 2 and 3.** `grok -p … -r <id>` and `/resume-claude` both call the model, and the account stopped every such run with "Weekly usage limit reached. It resets in 3 days." Way 2 on Grok rests on its sessions page (7.2) and the `session/load` run (7.1).
- **The kept-running form of way 2, past its first message.** Claude's `initialize` and Grok's `session/new` were answered (15 models and 55 commands; 60 models and 48 commands), and Codex's app server ran one whole turn in the way 3 test. No run sent a second turn to a process kept open.
