# RESEARCH: the system prompt and turn hooks, as Substrate sends them today and as other programs keep them

*2026-12-31, round 1. The Architect, 2026-12-30: guidance, length and tone "is just session context and like turn hooks"; the picker's third page picks two things, "your system context prompt and … your hook injection prompts"; both come from templates a person fills in or imports from where Claude, Codex or Grok keep their prompts ("it's just text on this machine"); the default is nothing at all, because the current guidance "can be too much for some of these smaller models"; today's default "is my custom stuff for claude translated into generic stuff … good for a prototype, … not good for production"; a design phase comes first. Facts only; the plan is written from this.*

## 1. What Substrate sends today

A session's prompt is assembled from prompt sources (`topologies/session/session_vocabulary/prompt_sources.py`). `head_block` (`prompt_assembly/model_prompt.py:260-285`) puts each source in one of three places:

| Place | Sources | When |
| --- | --- | --- |
| the system channel (where the program has one; only with `cache_layout`, else the head) | `bundle_style`, `control`, `baseline` | once, at the session's start |
| the head of the prompt | the seed, `role`, `bundle_methodology`, `memory`, `skill`, `tools_suite`, `parent_context`, `continued_session` | once, at the session's start |
| beside each user message | `per_turn`, the newest one only | every turn |

So, in the standard terms: everything but `per_turn` is the **system prompt**; `per_turn` is the one **turn hook**.

What the picker's third page chooses (`prompt_assembly/fragments.py`, `session_vocabulary/controls.py`, `guidance_bundles/guidance_level.py`):

- **Guidance** picks a bundle, a folder under `prompt_assembly/guidance_bundles/shipped/`. A bundle holds up to three texts: `style.md` (system channel), `methodology.md` (head) and `per-turn.md` (the turn hook), and `extends` other bundles, whose texts come first.
  | Level | Bundle | style | methodology | per-turn | Default for |
  | --- | --- | --- | --- | --- | --- |
  | harness | `harness` | — | 317 B | — | none |
  | low | `standard-low` | 326 B | 1,864 B | 277 B | small models |
  | medium | `standard-medium` | 857 B | 5,460 B | 319 B | medium models |
  | high | `standard` | 2,521 B | 14,852 B | 319 B | large models and the command-line agents |
  Every level but `harness` extends `harness`. `standard/bundle.toml` says it "started as a copy of one operator's Claude Code setup". Its per-turn line begins "STYLE: Write like E. B. White and George Orwell."
- **Length** (terse, normal, full), **tone** (blunt, neutral, formal, dry) and **handoff** (rare, normal, eager) each add one fixed sentence (`LENGTH_TEXTS`, `TONE_TEXTS`, `HANDOFF_TEXTS`) as a `control` source, or nothing at their defaults (normal, neutral, normal).
- Also sent, not chosen on that page: the role (`prompt_assembly/role_prompts/default.md`, 848 B; `default-small.md`, 305 B), the environment baseline, the memory index (`~/.substrate/memory/MEMORY.md` and the repository's `.substrate/memory/MEMORY.md`, up to 200 lines or 25 KB), the tool list, skills.
- Templates for one-shot runs also exist (`guidance_bundles/templates/*.tmpl.md`, with `config.toml` and `template.py`).

A command-line agent (Claude Code, Codex, Grok Build) adds its own system prompt and its own instruction files under everything Substrate sends; an Ollama model has only what Substrate sends.

## 2. Where the other programs keep theirs

### Claude Code (code.claude.com/docs/en: `memory.md`, `output-styles.md`, `hooks.md`, `cli-reference.md`, `settings.md`)

- **Instruction files**, all loaded into every session and concatenated (memory.md lines 61-72, 152-158): `~/.claude/CLAUDE.md` (the user's), `./CLAUDE.md` or `./.claude/CLAUDE.md` (the project's), `./CLAUDE.local.md` (personal, per project), the managed `/Library/Application Support/ClaudeCode/CLAUDE.md`, and every `.md` under `.claude/rules/` (lines 187-211). `AGENTS.md` loads instead of or beside them.
- **Output styles**: markdown files in `~/.claude/output-styles/` or `.claude/output-styles/` that set "Claude's role, tone, and response format for every response in a session"; `keep-coding-instructions: true` keeps the built-in coding section (output-styles.md lines 13-16, 134-150, 174).
- **The system prompt itself** "isn't published" (settings.md line 122). Flags: `--system-prompt` replaces it; `--append-system-prompt` and `--append-system-prompt-file` add to it (cli-reference.md).
- **Turn hook**: `UserPromptSubmit` runs on every prompt (hooks.md lines 32, 43); its `additionalContext` is inserted "at the point where the hook fired" as a system reminder, at most 10,000 characters (lines 1189, 1277). Hooks live in `settings.json` (`~/.claude/settings.json`, `.claude/settings.json`).

### Codex (learn.chatgpt.com/docs: `agents-md`, `config-file/config-reference.md`)

- **Instruction files**: `~/.codex/AGENTS.override.md`, else `~/.codex/AGENTS.md`, then each `AGENTS.md` from the project root down to the working directory, concatenated, up to `project_doc_max_bytes` (32 KiB) (agents-md).
- **The system prompt**: `model_instructions_file` in `~/.codex/config.toml` is a "Replacement for built-in instructions instead of `AGENTS.md`"; `developer_instructions` adds "Additional developer instructions injected into the session" (config-reference lines 334-360).
- **Turn hook**: `[hooks]` in `config.toml` or `hooks.json`, events including `UserPromptSubmit` and `PreModelRequest` (config-reference lines 528-600). What a Codex `UserPromptSubmit` hook may add to the prompt is in Codex's hooks guide, not read for this round.

### Grok Build (docs.grok.com/build: `features/project-rules.md`, `features/hooks.md`, `settings/reference.md`)

- **Instruction files**: global in `~/.grok/`; then each directory from the repo root down: `AGENTS.md`, `Agents.md`, `AGENT.md`, `CLAUDE.md`, `Claude.md`, `CLAUDE.local.md`, every `*.md` in `.grok/rules/`, and for compatibility `.claude/rules/*.md` and `.cursor/rules/` (project-rules.md, Discovery). No size cap.
- **The system prompt**: `--rules "<text>"` appends to it; `--system-prompt-override` replaces it (project-rules.md, Session rules).
- **Turn hook**: hooks in `~/.grok/hooks/*.json` and `<project>/.grok/hooks/*.json`, and it reads Claude Code's `.claude/settings.json` hooks (hooks.md line 11). Its `UserPromptSubmit` "gates the prompt": it can block it, and its output "is not added to the model's context" (line 69). So Grok Build has no hook that adds text to each turn.

### Ollama

Ollama keeps a model's own `SYSTEM` text in its Modelfile (`ollama show <model> --modelfile`) and has no instruction files or hooks; a caller sends the system message and every user message.

## 3. The standard words

- **System prompt**: the text sent once, before the conversation (Claude Code, Codex, Grok Build all use the term and all let a caller replace or append to it).
- **Turn hook**: text run or added on every user turn; Claude Code and Codex call the event `UserPromptSubmit`.
- **Instruction files**: `CLAUDE.md` and `AGENTS.md` and their rule folders, which each program folds into its own system prompt.
