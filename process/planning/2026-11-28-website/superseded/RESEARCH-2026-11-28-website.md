# RESEARCH-2026-11-28-website — the comparable tools' sites, and substrate-ui's

*2026-11-28, round 1. The ask (chat, 2026-11-28): research the popular agent-orchestration tools' websites — the ten most popular that are not Claude Code or Codex — then plan the substrate-ui website with the professional structure those sites have, in an anti-hype register: the LLM as a statistical compiler from natural language to code, not a chatbot. Every site quote below is verbatim from a page fetched 2026-11-28; star counts are from the GitHub API the same day. The copy drafts in §5 are round-1 drafts — the register is the commitment, the words will move.*

---

## 1. Method and the ten

Each site's front page (and its pricing page, where one exists) was fetched on 2026-11-28 with a browser user-agent. Star counts come from the GitHub API the same day; where a project moved repos (OpenHands moved from `All-Hands-AI/OpenHands` to `OpenHands/OpenHands`; goose from `block/goose` to `aaif-goose/goose`), the count is from the current repo.

The ten, ranked by adoption where a public number exists: OpenHands, MetaGPT, AutoGen/AG2, CrewAI, goose, Aider, LangGraph, smolagents, Devin, Factory. Devin and Factory are commercial and publish no adoption number; they hold their places on presence — both sell parallel coding agents to engineering teams, which is the category in question. A second tier follows in §3: SWE-agent, OpenAI Swarm/Agents SDK, and the two runners substrate-ui's own README names, Orca and Paradev.

---

## 2. The ten, one by one

### OpenHands — all-hands.dev — 94,519 stars (OpenHands/OpenHands)

Claim: "The open platform for agentic software development." Subhead: "Build it once. Let agents keep it running."

Sells delegated engineering chores. The feature cards name Slack requests, Linear triage, Jira incidents, PR review, incident retrospectives, security remediation, CI fixes. Enterprise band: "Self-service simplicity. | Try OpenHands Teams, free for 30 days". Site badge: 94.5K.

Site shape: hero with product tabs (Customize / Automate / Conversations), automation cards, enterprise band, docs, manifesto, trust center.

Pattern: the model as an always-on staff. The front page shows what the agents are assigned; it never shows what any one of them did.

### MetaGPT, now Atoms — deepwisdom.ai — 71,514 stars (FoundationAgents/MetaGPT)

Claim: "From MetaGPT to MetaGPT X(MGX) and now — Atoms." Tagline: "Your Next-Gen Vibe Business Team."

Sells output templates: a browser game, slides, a website, a video, each from a brief. The page calls the product "a complete commercialization engine."

Site shape: product gallery, use-case cards, pricing link.

Pattern: the far end of the field. "Vibe business team" and "commercialization engine" are the chatbot framing with a business card. The repo description claims more: "The Multi-Agent Framework: First AI Software Company, Towards Natural Language Programming" — the model as a company.

### AutoGen → AG2 — docs.ag2.ai — microsoft/autogen 61,963 stars (archived); ag2ai/ag2 5,093

Claim: "The Open-Source AgentOS." Subhead: "Build production-ready AI agents in minutes, not months."

Sells the framework: conversation patterns, multi-agent networks, middleware, evaluation.

Site shape: a docs site; the product is the library.

Pattern: time compression ("minutes, not months"). Microsoft archived the original repo; the 61,963 stars belong to the archived one and the successor carries 5,093.

### CrewAI — crewai.com — 61,343 stars

Claim: "Agents that get better in production. Inside your own environment." Sub: "Build it. Own it. Run it."

Sells enterprise control: "infrastructure they control, not rented from a lab", "CrewAI Factory Runtime", "Your Database", "Your Storage". Proof band: "60%+ of the Fortune 500 have teams exploring CrewAI", "1 in 3 agent tasks run on one [open-weight model], across 23+ vendors", "Millions of builds a week".

Site shape: hero, proof band, feature triads, demo, enterprise CTA, open-source (MIT) docs.

Pattern: sovereignty as enterprise flattery. The repo description still reads "Framework for orchestrating role-playing, autonomous AI agents" — the model as a role-player.

### goose — goose-docs.ai — 57,110 stars (aaif-goose/goose)

Claim: "Your open source AI agent."

Sells generality: "Not just for code — use it for research, writing, automation, data analysis". Numbers on the page: 55k+ stars, 600+ contributors, 70+ MCP extensions, local models and 85+ providers. Apache 2.0, Agentic AI Foundation.

Site shape: docs-shaped landing, quickstart first.

Pattern: the honest open-source register — counts and facts, no metaphor. Closest to Aider's register, with a broader product claim.

### Aider — aider.chat — 50,298 stars

Claim: "AI pair programming in your terminal."

Sells the tool's mechanics: "Maps your codebase", "100+ code languages", "Git integration", linting and testing hooks, voice-to-code. Stats bar: 44K stars, 6.8M installs, 15B tokens/week.

Site shape: hero with demo video, stats bar, feature list, docs. No pricing page; the install is the CTA.

Pattern: none. This is the register proof (§4).

### LangChain / LangGraph — langchain.com — 45,550 stars (langchain-ai/langgraph)

Claim: "Own your intelligence." LangGraph page: "Balance agent control with agency" — durable execution, memory, streaming, human-in-the-loop.

Sells the platform matrix: LangSmith Observability ("See exactly what your agents are doing"), an "Agent Improvement Engine" ("Improve agents autonomously"), Evaluation, Agent Runtime, Sandboxes, Fleet, LLM Gateway. Survey banner: "Would you notice if your agent got worse in production?"

Site shape: product nav, hero, lifecycle band (Build / Test / Deploy / Monitor / Iterate / Govern), certification academy.

Pattern: the nearest neighbor to Substrate's record — observability — sold as a priced SaaS platform around an open-source framework. The question in their banner is the question Substrate's local record answers without the platform.

### smolagents — huggingface.co/docs/smolagents — 30,579 stars

Claim: "a barebones library for agents that think in code."

Sells the library, in its docs. No marketing site. Pattern: docs-as-site, minimal; "think in code" is the one metaphor on the page.

### Devin — devin.ai — commercial, no public adoption number

Claim: "Meet Devin, your team's autonomous software engineer." Sub: "Devin runs in the cloud or on your machine, tests in its own browser, and won't stop until the PR is ready to merge."

Sells "Parallel cloud agents for serious engineering teams" (meta description) and Devin Bots: "Build, test, and ship while you sleep", "Watches for issues and fixes them proactively". The demo rail shows bots chatting about SSO and billing. Pricing page: Free $0, Pro $20/mo, Max $200/mo, Teams $80/mo, Enterprise; paid tiers take "Use your ChatGPT plan"; SWE-2 is their own model.

Site shape: hero with demo, feature grid, bot showcase, pricing with plan comparison and FAQ.

Pattern: full anthropomorphism as the product — "your teammate's favorite teammate", the engineer who works while the user sleeps. The most professional site execution in the field, in service of its least checkable claim.

### Factory — factory.ai — commercial

Claim: "AI Coding Agents for the Enterprise." Sub: "Model agnostic. Deployed anywhere."

Sells "The foundation for your software factory" — "Plan, build, review, and ship software with autonomous agents across desktop, terminal, web, and CLI." Pillars: "Sovereign, Model-Independent Intelligence", "Trusted, Governed Self-Improvement", "Measurable Business Value". Products: Droids, Droid Computers, Mission Control, Analytics. Pricing: Free $0 (bring your own inference), Pro $20/mo, Pro Plus $100/mo, Teams, Business, Enterprise.

Site shape: hero, numbered pillars, product sections, pricing, docs.

Pattern: enterprise-sovereignty flattery over a coding-agent fleet.

---

## 3. The second tier, noted

- **SWE-agent** — swe-agent.com — 20,889 stars. Docs site: "SWE-agent takes a GitHub issue and tries to automatically fix it, using your LM of choice." The project now recommends its own smaller successor: "We now recommend mini-swe-agent instead of SWE-agent: Same performance, much more simple & flexible." The SWE-bench lineage is the field's one honest benchmark thread.
- **OpenAI Swarm → Agents SDK** — Swarm 22,185 stars; README banner: "Swarm is now replaced by the OpenAI Agents SDK... We recommend migrating to the Agents SDK for all production use cases." The SDK's docs sell handoffs, guardrails, sessions, tracing.
- **Orca** — onorca.dev — a 143.7k badge in the nav. The closest product shape to Substrate: a desktop IDE for running the CLI agents. Claim: "Ship 100x with the agent IDE" — "Run Claude Code, Codex, and any other coding agent in parallel, each in its own worktree." Sells parallelism, bots handed jobs from Slack/Linear/GitHub, a mobile companion. substrate-ui's README names it as a comparable runner.
- **Paradev** — paradev.com — 16.9k, an "$11.5M seed" announced on the page. Claim: "Run an Army of Coding Agents" — "The open-source workspace for Claude Code, Codex, and any agent. Locally or in the cloud." Sells "Scale to 100s of agents, maintain quality bar" and workspaces on parallel branches. Also named in substrate-ui's README.

---

## 4. The patterns, and the register proof

Four selling patterns repeat across the fetched pages.

**Parallelism as the product.** Orca: "Ship 100x". Paradev: "an Army of Coding Agents", "100s of agents". Devin: "Parallel cloud agents". OpenHands: a fleet of automations. The claim is that count equals output. No fetched front page shows what any one of those agents actually did — the demos show task cards, PR lists and bot chatter, not a record of a run.

**Git workspaces resold as a feature.** Orca: "each in its own worktree". Paradev: "The open-source workspace... Run tasks in parallel on separate branches". A worktree is `git worktree add`; both sites sell it as platform magic.

**The model as a person.** Devin: "your team's autonomous software engineer", "teammate's favorite teammate", "while you sleep". CrewAI's repo: "role-playing, autonomous AI agents". MetaGPT: "Your Next-Gen Vibe Business Team", "First AI Software Company". This is the chatbot framing substrate-ui's README rejects in its first paragraph.

**Time compression and sovereignty.** AG2: "minutes, not months". Factory: "Sovereign, Model-Independent Intelligence". CrewAI: "infrastructure they control, not rented from a lab". Claims with no number behind them on the page.

The register proof is Aider: the most popular site in the field with no metaphor in it. Stars, installs, tokens per week, a feature list, a demo video, an install command. Plain works; the plainness is the brand. Substrate's site holds Aider's register with a deeper fact base — Aider's numbers are about adoption; Substrate's are about the artifact: the record, the vocabulary, the measures, the gates.

What no front page in the set claims: the run itself as a first-class object. LangSmith's observability ("See exactly what your agents are doing") is the nearest, and it is a priced platform feature around a framework. The one thing substrate-ui has that none of these sites lead with — an append-only, replayable, diffable record of every event, local, on disk — is the thing the site leads with.

---

## 5. The substrate-ui website

### 5.1 Position

One paragraph, the spine of every page:

> Substrate is a macOS desktop cockpit for driving LLMs through structured runs. The model is a statistical compiler from natural language to code: it turns a prompt into text one token at a time, by probability. Substrate treats that process as the thing itself. Every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only record that replays, diffs, and reads at any point. The record is the source of truth; the window is a lens on it.

### 5.2 Tone rules for the copy (binding, from the repo)

- The eight words name the primitives, and nothing else does: Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology. The site introduces them once, in a glossary strip, then uses them.
- "Agent" appears only where the repo itself uses it: in product names (`cursor-agent`) and in "CLI agents" for the three external tools (claude, codex, cursor-agent), matching the README's usage. A Producer is never an "agent", "worker" or "assistant".
- No marketing reframes for runtime concepts: no "workflow", "step", "task", "pipeline-stage".
- Sequence numbers where identification happens: "at seq 14".
- No emoji, no exclamation marks. A number or a file path in every claim; an adjective only where no number can exist.
- Every claim on the site is checkable in the repo or the app: the copy names the count, the path, or the command, or it does not ship.

### 5.3 Page structure

The field's professional shape, kept: one landing page; hero (claim, one line, two CTAs, one product visual); feature sections with real screenshots; a proof band; install; docs and GitHub links; footer with license. No pricing page — the product is PolyForm Noncommercial and is not sold; the install section does that work, as Aider's does.

The sections, in order, with round-1 copy drafts.

**1. Hero.**

> **Substrate**
> A cockpit for driving LLMs through structured runs.
> The model is a statistical compiler from natural language to code. Substrate treats it as one: every event in a session lands on an append-only record, and the record — not the chat — is the product. Replay it, diff it, read any point.
> [Download for macOS] [Docs] [GitHub]

Visual: the window on the stream + graph tab, one real session.

**2. The record.**

> Every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only log at `~/.substrate/sessions/<id>/record/`. Replay a session from its log. Diff two records and the diff names the first divergence by seq. Inspect any Producer's inputs and outputs at any seq.
> The record is the source of truth. The window is a lens on it, never a controller of run semantics.

**3. The run, as a graph.**

> The stream + graph tab shows the event stream beside the run as a graph: one lane per Producer-instance firing, cohorts banded. The structure tab shows the authored shape of the running Topology. The i/o tab shows the composed prompt and the model's reply, side by side.

**4. The language, measured.**

> The language tab runs 13 measures turn by turn — words, hedges, boosters, contractions, exclamations, LLM-words, em-dashes, bold spans, list items, positive emotion, opening restatement, closing offers, sentence length — each on its own lane, with drift marks where a detector alarms. It shows when the model is being too agreeable, and when the shape of its sentences changed.

Visual: the language lanes on a real session, drift marks visible.

**5. The controls.**

> Guidance comes in four levels — harness, low, medium, high — bundles of system-prompt text the model reads at session open. Length (terse, normal, full) and tone (blunt, neutral, formal, dry) sit beside the level; each writes one or two sentences, the same on every model. A change mid-session rewrites the next prompt. Slash commands steer from the input bar; Shift-ESC interrupts a running tool without ending the session.

**6. The drivers.**

> The roster: the three CLI agents (claude, codex, cursor-agent), every Ollama Cloud and local model on the machine, and a deterministic stand-in for scripted runs. The CLI agents sign in from the input bar. Pick per pane.

**7. The workspaces.**

> Each pane runs in a workspace: the repo the model works on, a per-session sandbox, or an isolated git worktree. A worktree is a git feature; the pane wires it, and a resumed session reattaches to the workspace it opened in. Cmd-D splits a pane; a session's delegate tool opens a child session as its own pane with its own controls.

**8. Held to its own discipline.**

> The app is Signal-Driven Development applied to itself. Its window, main process, and server emit a locked vocabulary — v0.65, 157 tags — through generated enums: a raw string fails the compiler, and a parity check runs on every commit. Every launch writes its trace to disk; an invariant checker reads the trace and breaks loudly on a violated rule. The record discipline the app gives a session, it keeps itself.

**9. The numbers.**

> 157 vocabulary tags (156 live), each held to its emit site by the parity check. 444 Python tests passed, 5 skipped (2026-11-21). 268 unit tests pass. A gate suite that launches the packaged app and drives the real window; a behaviour closes when its tags fire in the trace. A 20-step build runbook, every step exit 0.
> Proof here is what the repo can show, not who it can name.

**10. The boundary.**

> The backend binds 127.0.0.1. Sessions run on the machine; the record stays on the disk. License: PolyForm Noncommercial 1.0.0 — source-available, noncommercial use. The repo is not training data: robots.txt and ai.txt refuse the crawlers, and the license states that a reimplementation produced by exposing the code to an AI system inherits the same terms.

**11. Install.**

> macOS, Apple silicon.
> `npm install` · `npm run pack:dev` · `ditto dist-electron/mac-arm64/Substrate.app /Applications/Substrate.app` · `xattr -dr com.apple.quarantine /Applications/Substrate.app` · `open /Applications/Substrate.app`
> The signed, notarized path is `scripts/release.sh --notarize --install`.

**Footer.** GitHub · the kernel repo (a separate repo, used as a library) · docs · license · runbook.

### 5.4 Scope (stated positively, from the recorded decision)

Single operator, dozens of Producers. Control is launch and resume. The runtime is the source of truth; the window is a lens, never a controller of run semantics. The site claims what the app does and names where each claim is checked.

### 5.5 Build notes

- A static page: HTML and CSS, no framework, no analytics, no tracking. The site practices the license's stance — robots.txt and ai.txt refuse training crawlers on it too.
- Screenshots come from the app at the widths the repo's own observation contract names: 1512 points (a 14-inch MacBook at full screen) and 504 (the window's minimum, a third of the screen).
- The glossary strip teaches the eight words once, one line each, and links each to the docs.
- The docs are the repo's README and runbook; the site links rather than duplicates, so the claims stay checkable where they live.

---

## 6. Sources

Fetched 2026-11-28: devin.ai (+ /pricing), all-hands.dev, crewai.com, langchain.com (+ /langgraph), aider.chat, docs.ag2.ai, deepwisdom.ai, swe-agent.com/latest, factory.ai (+ /pricing), huggingface.co/docs/smolagents/index, goose-docs.ai, onorca.dev, paradev.com, openai.github.io/openai-agents-python, raw.githubusercontent.com/openai/swarm/main/README.md.

GitHub API, 2026-11-28: OpenHands/OpenHands 94,519; FoundationAgents/MetaGPT 71,514; microsoft/autogen 61,963 (archived); crewAIInc/crewAI 61,343; aaif-goose/goose 57,110; Aider-AI/aider 50,298; langchain-ai/langgraph 45,550; huggingface/smolagents 30,579; openai/swarm 22,185; SWE-agent/SWE-agent 20,889; ag2ai/ag2 5,093.

Product facts: `README.md` (position, drivers, workspaces, tabs, measures, license); `WORKING_AGREEMENT.md` (vocabulary v0.65, 157 tags; tone canon; boundary); `BLACKBOARD.md` tail (2026-11-21: `test:py` 444 passed / 5 skipped; `test:unit` 268 pass; the packaged build, every step exit 0).
