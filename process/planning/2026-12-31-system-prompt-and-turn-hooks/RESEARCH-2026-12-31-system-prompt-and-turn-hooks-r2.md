# RESEARCH: the system prompt and the turn hook

*2026-12-31, round 2. Supersedes round 1 (`superseded/`), which described the providers through Substrate's own guidance bundles. Three parts: how these systems work, what Substrate has now, and the work.*

## 1. How these systems work

A model call carries two kinds of standing text beside the conversation:

- **The system prompt**: text sent once, before the conversation, that holds for the whole session.
- **The turn hook**: text added with each message the user sends, every turn. Claude Code, Codex and Grok Build call the moment `UserPromptSubmit`.

Each provider keeps both as plain text on the machine, and lets a caller add to or replace its own system prompt.

### Claude Code

- **Its own system prompt** is built in and not published (code.claude.com/docs/en/settings.md line 122). `--system-prompt "<text>"` replaces it; `--append-system-prompt "<text>"` and `--append-system-prompt-file <file>` add to its end (cli-reference.md).
- **System prompt text kept on the machine**: `~/.claude/CLAUDE.md` and every file in `~/.claude/rules/`, the user's instructions, all loaded and joined in every session (memory.md lines 61-72, 150, 297); and, separately, each output style in `~/.claude/output-styles/*.md`, "a set of instructions that sets Claude's role, tone, and response format for every response in a session", its body below the front matter (output-styles.md lines 13-16, 134-150). Output styles are alternatives: `outputStyle` names one, and only that one is used (lines 110-120).
- **Turn hook**: `UserPromptSubmit` hooks in `~/.claude/settings.json`. A hook is a command; the text it prints (`additionalContext`, or plain stdout) is added to the turn as a system reminder, up to 10,000 characters (hooks.md lines 32, 43, 1189, 1277). Several hooks are joined: "When several hooks return `additionalContext` for the same event, Claude receives all of the values" (line 1298).

### Codex

- **Its own system prompt** is built in. `model_instructions_file` in `~/.codex/config.toml` replaces it; `developer_instructions` adds to it (learn.chatgpt.com/docs/config-file/config-reference.md lines 334-360).
- **System prompt text kept on the machine**: `~/.codex/AGENTS.override.md`, else `~/.codex/AGENTS.md`: "Codex uses only the first non-empty file at this level" (learn.chatgpt.com/docs/guides/agents-md line 11); the file `model_instructions_file` names; the `developer_instructions` text.
- **Turn hook**: `UserPromptSubmit` hooks in `~/.codex/hooks.json` (`$CODEX_HOME/hooks.json`) or `[hooks]` in `~/.codex/config.toml`; "plain text on stdout is added as extra developer context", as is `additionalContext` (learn.chatgpt.com/docs/hooks.md lines 33-40, 1025-1050). Several hooks are joined: all matching hooks run and each one's text is added (lines 17, 550).

### Grok Build

- **Its own system prompt** is built in. `--system-prompt-override` replaces it; `--rules "<text>"` adds to it (docs.grok.com/build/features/project-rules.md, Session rules).
- **System prompt text kept on the machine**: the instruction files in `~/.grok/` (`Agents.md`, `Claude.md`, `CLAUDE.md`, `CLAUDE.local.md`, `AGENT.md`, `AGENTS.md`: "Grok loads every matching file in a directory", in that order), then every `*.md` in `~/.grok/rules/`, alphabetically, then `~/.claude/rules/` and `~/.cursor/rules/` (on by default) and any `[paths] extra_rule_dirs` folder; "Home rules load first, in the table order." All are loaded in full and joined; none is an alternative to another. Source: Grok Build's own documentation shipped with the program, `~/.grok/docs/user-guide/12-project-rules.md` lines 17-33 and 50-59 (docs.grok.com names only the folder).
- **Turn hook**: none that adds text. Its `UserPromptSubmit` hooks (`~/.grok/hooks/*.json`) can block a prompt; their output "is not added to the model's context" (docs.grok.com/build/features/hooks.md lines 11, 69).

### Ollama

- **System prompt**: the `system` message of the request; a model may carry its own in its Modelfile's `SYSTEM` line (`ollama show <model> --modelfile`).
- **Turn hook**: none; the caller writes every user message.

## 2. What Substrate has now

Substrate sends both kinds of text, assembled from several pieces:

- **System prompt**: a role text (`topologies/session/prompt_assembly/role_prompts/default.md`); a "guidance bundle" chosen by model size (`prompt_assembly/guidance_bundles/shipped/`: `harness`, `standard-low`, `standard-medium`, `standard`), each contributing a `style.md` and a `methodology.md`, `standard` about 17 KB and begun "as a copy of one operator's Claude Code setup"; one fixed sentence each for length, tone and handoff (`session_vocabulary/controls.py`); and the environment, memory index, tool list and skills.
- **Turn hook**: the same bundle's `per-turn.md`, one line, placed beside each user message (`prompt_assembly/model_prompt.py` `head_block`).
- The person picks guidance, length, tone and handoff on the picker's third page; none of it can be empty, and none of it can be written or imported there.
- For Claude Code, Codex and Grok Build, all of it reaches the model inside the prompt Substrate writes to the program, on top of the program's own system prompt.

## 3. The work

1. **Enter a system prompt and a turn hook.** The picker's third page has two text areas, the system prompt and the turn hook. A person writes or pastes text into either and saves it under a name; a session uses the saved system prompt and the saved turn hook picked for it, none by default. Sent as section 1 shows: the system prompt through each program's add-to flag (`--append-system-prompt`, `developer_instructions`, `--rules`) or Ollama's `system` message; the turn hook beside each message Substrate sends.
2. **Import them from the providers.** Substrate lists the text section 1 names on this machine — `~/.claude/CLAUDE.md` with `~/.claude/rules/`, `~/.claude/output-styles/*.md`, the fixed text of `UserPromptSubmit` hooks in `~/.claude/settings.json` and `~/.codex/hooks.json`, `~/.codex/AGENTS.md`, `~/.grok/` instruction files and `~/.grok/rules/*.md`, a model's Modelfile `SYSTEM` — and puts the chosen one into the matching text area to be saved. An import copies what the provider sends: files the provider joins become one saved text, joined in the provider's order (Claude Code's `~/.claude/CLAUDE.md` with `~/.claude/rules/*`; all of Claude Code's `UserPromptSubmit` hooks; all of Codex's; Grok Build's `~/.grok/` instruction files and rules, in Grok's order); files the provider picks between become separate saved texts (each Claude Code output style; Codex's `AGENTS.override.md` or `AGENTS.md`, whichever it uses; each Ollama model's `SYSTEM`). An imported text is saved like any other, named for where it came from (for example "Claude Code — ~/.claude/output-styles/concise.md"), and can be picked for a session on any model. Nothing is applied by provider: a session on a Claude model does not get an imported Claude system prompt or turn hook unless it is picked for that session.
3. **Refactor Substrate's prompt code into these two.** The guidance bundles, guidance levels and the length, tone and handoff sentences are replaced by the saved system prompt and turn hook; their existing texts can be kept as saved prompts.

## Sources

Read 2026-12-31: code.claude.com/docs/en `memory.md`, `output-styles.md`, `hooks.md`, `cli-reference.md`, `settings.md`; learn.chatgpt.com/docs `guides/agents-md`, `config-file/config-reference.md`, `hooks.md`; docs.grok.com/build `features/project-rules.md`, `features/hooks.md`.
