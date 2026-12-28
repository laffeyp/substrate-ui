# RESEARCH-2026-11-28-website-r3 — the field, the evidence, the gaps, and the site

*2026-11-28, round 3. A synthesis of round 1 (the ten sites fetched live; the selling patterns; the first site plan) and round 2 (adoption evidence; the gaps, verified in the code; the site element by element). Rounds 1 and 2 are in this folder's `superseded/`. The ask (chat, 2026-11-28): research the popular agent-orchestration tools' websites — the ten most popular that are not Claude Code or Codex — break through the hype, then plan the substrate-ui website with the professional structure those sites have, element by element, in a register that treats the model as a stateless statistical function whose error is measured and reduced, not a person. Every site quote below is verbatim from a page fetched 2026-11-28; every count is from the named API the same day; every gap was verified against the repos by search, not assumed. The copy drafts in §9 are drafts — the register is the commitment, the words will move.*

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

## 4. The selling patterns

Four selling patterns repeat across the fetched pages.

**Parallelism as the product.** Orca: "Ship 100x". Paradev: "an Army of Coding Agents", "100s of agents". Devin: "Parallel cloud agents". OpenHands: a fleet of automations. The claim is that count equals output. No fetched front page shows what any one of those agents actually did — the demos show task cards, PR lists and bot chatter, not a record of a run.

**Git workspaces resold as a feature.** Orca: "each in its own worktree". Paradev: "The open-source workspace... Run tasks in parallel on separate branches". A worktree is `git worktree add`; both sites sell it as platform magic.

**The model as a person.** Devin: "your team's autonomous software engineer", "teammate's favorite teammate", "while you sleep". CrewAI's repo: "role-playing, autonomous AI agents". MetaGPT: "Your Next-Gen Vibe Business Team", "First AI Software Company". This is the chatbot framing substrate-ui's README rejects in its first paragraph.

**Time compression and sovereignty.** AG2: "minutes, not months". Factory: "Sovereign, Model-Independent Intelligence". CrewAI: "infrastructure they control, not rented from a lab". Claims with no number behind them on the page.

Two translations sharpen the audit. The automation pitch is old machinery with one substitution: cron has run scheduled work since 1979, Jenkins has watched a repo and fired a job on every commit for two decades, a GitHub webhook that starts a task is a GitHub Action — and swapping the script for a model call has been a blog post since 2023. The infrastructure vocabulary — "Agent Control Plane", "Agent Runtime", "Fleet", "Mission Control" — is Kubernetes dress on a client process making API calls. A model is weights on disk or an endpoint across the wire; it holds no state between calls. The state is the conversation, and the conversation is text. No service to discover, no mesh, no health beyond a 429.

The register proof is Aider: the most popular site in the field with no metaphor in it. Stars, installs, tokens per week, a feature list, a demo video, an install command. Plain works; the plainness is the brand. Substrate's site holds Aider's register with a deeper fact base — Aider's numbers are about adoption; Substrate's are about the artifact: the record, the vocabulary, the measures, the gates.

What no front page in the set claims: the run itself as a first-class object. LangSmith's observability ("See exactly what your agents are doing") is the nearest, and it is a priced platform feature around a framework. The one thing substrate-ui has that none of these sites lead with — an append-only, replayable, diffable record of every event, local, on disk — is the thing the site leads with.

---

## 5. Are they used?

Three different things get counted as adoption in this field, and none of the three is production use.

**Stars measure launch week.** MetaGPT has 71,514 stars and no commit since 2026-01-21 — ten months. The company now sells "Atoms," a template gallery. AutoGen's 61,963 stars sit on a repo Microsoft archived; the successor, AG2, carries 5,093.

**Downloads measure imports.** Last month, PyPI: LangGraph 60.1M (plus 21.3M npm for `@langchain/langgraph`), CrewAI 2.48M, smolagents 734K, Aider 350K, AG2 241K, pyautogen 228K, OpenHands 219K. A library's downloads count every CI run and every notebook. They say people build with the library, not that agents run anything anywhere.

**Issues measure support load.** Filed in the last 30 days: CrewAI 397, OpenHands 358, goose 303, LangGraph 115, Aider 63 (against a repo quiet since 2026-05-22), MetaGPT 13.

**Chatter measures nothing the marketing admits.** Hacker News stories with the product's name in the title, last 90 days: OpenHands 0, MetaGPT 0, smolagents 0, CrewAI 1, SWE-agent 1, Aider 1, LangGraph 8. The apparent hits are noise: goose's twelve titled stories are the bird ("Goose Typing – Python Morsels"), Factory's forty-eight are factories generally ("The SciML Factory"), Cognition's thirty-one are mostly the word "cognition" and the SWE-2.1 model. Stack Overflow, all-time questions: langchain 1,972, langgraph 142, goose 54, crewai 38, aider 2, openhands 2, autogen 0, smolagents 0, devin 0. The tools practitioners actually discuss — Claude Code, Cursor, Codex — are the ones this research excludes.

**Money is the one production number, and it belongs to the closed products.** Cognition: $900M annualized run-rate as of 2026-09-08, up from $492M in May; $48B valuation; customers named on its own page — Gap Inc., Wayfair, Citi, GE Aerospace, Mercedes-Benz, Nubank, Itaú, Comarch, Modal, Gamma, AngelList, Rivian and VW's joint venture — plus NASA and Goldman Sachs via TechCrunch; burn that could reach $800M this year on a leased Nvidia cluster. LangChain: $3B valuation (2026-11-13), 7,000 LangSmith customers (Harvey, Rippling, Clay, Nvidia, Toyota, Salesforce). These are the field's two real adoption stories, and both are invisible inside: no record format, no trace a buyer can read, no way to see what a paid agent did.

The summary: one library with real usage (LangGraph), one business-process tool with real usage (CrewAI — its case studies are lead enrichment at Gelato and support tickets at Piracanjuba, not software), one enterprise spend line (Devin), one active general-purpose local agent (goose), and a set of quiet or dead repos wearing 2023–24 star counts. Two of the field's own moves confirm the deployment gap: Devin prices in usage tiers with "purchase extra usage at API pricing," and Factory sells "Agent Readiness" — a product for assessing whether a buyer is ready, which exists because buyers aren't.

---

## 6. The field's product is one of Substrate's topologies

The framing, stated in chat 2026-11-28, and correct: the kernel is a computational orchestrator, and the session topology — the chat-tool loop the window drives — is one instance of it. Everything the field sells as a whole product is one topology in the kernel's registry:

| The field sells | Their claim | Substrate's instance |
|---|---|---|
| The agent loop | Devin's harness, OpenHands' agent | `tool_loop`: a ToolCall fires a tool Producer, the ToolResult re-fires the model, bounded by a step budget |
| Parallelism | "Parallel cloud agents", "100s of agents" | the runtime's native concurrency — dozens of Producers per run, one lane per firing on the graph |
| Best-of-N | sold nowhere, honestly | `best_of_n`, `best_of_n_verified` |
| Reviewers | Devin's Security Reviewer bot | `code_review` (N reviewers → a quorum predicate → a judge), `fanout_review` |
| Subagents | Devin Bots, crews | the `delegate` tool: a child session opens as its own pane with its own controls |
| Worktrees | Orca: "each in its own worktree" | workspace kinds: repo, per-session sandbox, isolated git worktree |
| Model choice | "Model agnostic" | the driver roster: claude, codex, cursor-agent, every Ollama model, the deterministic stand-in |
| MCP | sold as integration | the session's tools register as MCP tools to a harness driver (kernel K284) |
| Tracing | LangSmith, a priced SaaS | the record: every event, local, replayable, diffable by seq |

The comparison the other way is shorter. It is §7.

---

## 7. The real gaps

Each gap was checked in the code on 2026-11-28.

**Gap 1 — ingress. Nothing starts a run from the world.** The kernel's Triggers fire on record events. A search for cron, scheduler, interval, webhook and HTTPServer across the kernel finds one hit: `has_wall_clock_cooldown` in `cli.py`. No schedule, no webhook receiver, no GitHub/Slack/Jira/Linear trigger. Devin: "Watches for issues and fixes them proactively." OpenHands: "Trigger workflows from GitHub, Slack, Jira, Linear, schedules." The machinery is old — cron (1979), webhooks, CI — and Substrate has none of it. What exists: the daemon (`substrate daemon`, UDS `~/.substrate/daemon.sock`, TCP 127.0.0.1:8765) with `chat` and `builder` verbs — a headless path with no event source wired to it.

**Gap 2 — unattended runs. The autonomous build topology is designed and not built.** `process/methodology/2026-09-24-autonomous-build-topology.md` specifies it: the session topology with an auto-reply where the user would return, a standing reviewer every n turns, drift correction against the roadmap and the kit. The kernel's topology registry (`substrate/src/substrate/topologies/`) has no such topology. Devin's entire pitch — "Build, test, and ship while you sleep" — is this gap.

**Gap 3 — topology authoring in the app.** The Studio is inert (OPEN-ITEMS item 35: its build and validate calls go to endpoints the server no longer has). The create-topology tool was zeroed out in both repos (item 25; postmortem in the kernel repo). LangGraph and CrewAI sell "build agents in code"; Substrate's honest answer is the same — topologies are Python on `substrate.api` — but the app today launches only bundled topologies (the one-shot launcher, sprint 225a), not a user's own.

**Gap 4 — no browser in the loop.** The session's tools: add, mul, read_file, list_dir, glob, grep, web_fetch, edit_file, write_file, bash, bash_output, bash_stop, bash_tasks, delegate, run, review, build, inspect_record, list_records, list_sessions, list_topologies, list_applications, run_topology, run_topology_poll. No browser tool. Devin: "tests in its own browser." Bash can drive Playwright; the gap is a first-class tool whose actions and screenshots land as events on the record.

**Gap 5 — no fleet view.** The runtime runs dozens of Producers concurrently and the graph draws one lane per firing, but the window organizes one operator's panes. Paradev sells "Scale to 100s of agents." Substrate has the concurrency primitive and not the fleet UI.

**Gap 6 — no direct frontier-API driver.** A driver is the kernel's `Responder` — the model seam, one method: `respond(request) -> ModelResponse`. Topologies are written against the Responder, never against a model, so any model that implements the seam swaps in. Three exist (`substrate/src/substrate/adapters/models.py`): `DeterministicResponder` (canned, seed-derived answers; the CI stand-in, no network), `OllamaResponder` (a real call to Ollama's native `/api/chat` over httpx; every local model and every `:cloud` tag), and `CliResponder` (any command-line model or agent — `claude -p`, `codex`, `cursor-agent`, `gemini -p`; the prompt goes in on stdin, the reply is captured from stdout, and since a plain CLI has no native tool-calling, Substrate's tool loop drives the tools by text convention: describe the tools, parse the model's JSON tool call). None of the three POSTs to Anthropic's or OpenAI's own API with an API key. The `openai-compat` optional extra only supplies httpx; no Responder speaks the OpenAI wire format, and Anthropic's Messages API is a different shape again. The frontier models are reached today only through their CLIs — the honest path: the CLIs are the products, they carry their own auth and context management, and their own tool calls land on the record (K283, the harness's event stream parsed onto it). A direct driver would buy no-CLI installs and raw control of the request — the system prompt exactly as written, no CLI preamble — at the cost of maintaining auth, retries and tool-call parsing against a vendor API that changes. The smallest gap.

**Not gaps — scope lines.** Cloud execution, team features, SSO, audit exports, a mobile companion: absent by recorded decision (single-operator, dozens-of-Producers scale; the backend binds 127.0.0.1). These are procurement packaging, not mechanism. Building them would not make the product better; it would make it a different product.

---

## 8. What belongs on top of Substrate

The wrappers (Orca, Paradev) are a window and a queue over the CLI loop — a UI plus ingress over exactly what the session topology already is. Built on Substrate they would be an ingress Producer, a fleet topology, and the window's panes, with the one part the wrappers lack: every fired trigger and every run on one record.

Ranked by what the site can then claim honestly:

1. **Ingress** (Gap 1). Cron plus a webhook receiver; an ingress Producer translates each external event into a record event, and a Trigger fires on it. The honest version of "watches for issues and fixes them proactively": the trigger, the run and the fix all on one record, diffable by seq.
2. **The autonomous build topology** (Gap 2). Already specified; the standing reviewer is the same shape. The differentiator against Devin: the demo rail shows bots chatting; the record shows every auto-reply, every review, every drift correction.
3. **A browser tool** (Gap 4). Playwright behind a tool; its actions and screenshots as events.
4. **Fleet view** (Gap 5). The graph already draws cohorts; a fleet is a topology over sessions.

---

## 9. The site, element by element

### 9.1 Position

One paragraph, the spine of every page:

> Substrate is a macOS desktop cockpit for driving LLMs through structured runs. The model is a stateless statistical function from prompt to text; used for code, it is a statistical compiler from natural language to code. It holds nothing between calls. Substrate is built for what that means: every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only record that replays, diffs, and reads at any point. The record is the source of truth; the window is a lens on it. The work is measuring and reducing the model's error, and the instrument is the record.

Scope, from the recorded decision: single operator, dozens of Producers; control is launch and resume; the runtime is the source of truth and the window is a lens, never a controller of run semantics. The site claims what the app does and names where each claim is checked.

### 9.2 Tone rules for the copy (binding, from the repo)

- The eight words name the primitives, and nothing else does: Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology. The site introduces them once, in a glossary strip, then uses them.
- "Agent" appears only where the repo itself uses it: in product names (`cursor-agent`) and in "CLI agents" for the three external tools (claude, codex, cursor-agent), matching the README's usage. A Producer is never an "agent", "worker" or "assistant".
- No marketing reframes for runtime concepts: no "workflow", "step", "task", "pipeline-stage".
- Sequence numbers where identification happens: "at seq 14".
- No emoji, no exclamation marks. A number or a file path in every claim; an adjective only where no number can exist.
- Every claim on the site is checkable in the repo or the app: the copy names the count, the path, or the command, or it does not ship.

### 9.3 The elements

The field's page anatomy, from the fetched pages: nav (Product, Solutions, Customers, Pricing, Blog, Get a demo), hero (person-metaphor claim, two CTAs, mockup), logo band, three abstract pillars, product tabs, use-case cards, a demo rail of bot chatter, testimonials, pricing table, enterprise band, FAQ, footer. Each element below keeps the shape and inverts the content.

**1. Nav.** The field: Product, Solutions, Resources, Customers, Pricing, Get a demo. Substrate: The record · The measures · The runtime · Install · Docs. Five words that name surfaces, not aspirations. No "Get a demo" — no demo exists to give; Install is the whole funnel.

**2. Hero.** The field: "Meet Devin, your team's autonomous software engineer." Substrate:

> **Substrate**
> A cockpit for driving LLMs through structured runs.
> The model is a stateless function from prompt to text. Substrate is built for what that means: every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only record that replays, diffs, and reads at any point.
> Install · Docs · GitHub

**3. The record.** The field: a mockup of bot chatter and task cards. Substrate: a real screenshot of the stream + graph tab, and beside it the actual record lines of the same turn. Caption: "The same turn, as drawn and as recorded." The copy:

> Every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only log at `~/.substrate/sessions/<id>/record/`. Replay a session from its log. Diff two records and the diff names the first divergence by seq. Inspect any Producer's inputs and outputs at any seq.
> The record is the source of truth. The window is a lens on it, never a controller of run semantics.

The visual is the proof that the record exists.

**4. Proof band.** The field: "60%+ of the Fortune 500 have teams exploring CrewAI," star badges. Substrate: the repo's own numbers — 157 vocabulary tags (156 live), 444 backend tests passed and 5 skipped (2026-11-21), 268 unit specs, a gate suite that launches the packaged app and drives the real window, a 20-step build runbook with every step exit 0. Line: "Proof is what the repo can show, not who it can name." No logos; there are none, and pretending otherwise is the thing the site is against.

**5. The three pillars.** The field: "Sovereign, Model-Independent Intelligence" / "Trusted, Governed Self-Improvement" / "Measurable Business Value." Substrate: Measure / Tune / Verify — the error-reduction loop, each pillar naming its mechanism:

> **Measure.** Thirteen language measures run turn by turn — words, hedges, boosters, contractions, exclamations, LLM-words, em-dashes, bold spans, list items, positive emotion, opening restatement, closing offers, sentence length — each on its own lane, with drift marks where a detector alarms. The model's output is data, not a person's reply. It shows when the model is being too agreeable, and when the shape of its sentences changed.
>
> **Tune.** Four guidance levels — harness (291 tokens), low (562), medium (1,218), high (2,995) — bundles of system-prompt text the model reads at session open. Length (terse, normal, full) and tone (blunt, neutral, formal, dry) sit beside the level; each writes one or two sentences, the same on every model. A change mid-session rewrites the next prompt, and the change is an event on the record.
>
> **Verify.** Replay a session from its log. Diff two records and the diff names the first divergence by seq. Inspect any Producer's inputs and outputs at any seq. The app holds itself to the same rule: its own window, main process and server emit a locked vocabulary through generated enums, and an invariant checker reads every launch's trace and breaks loudly on a violated rule.

**6. Product tour.** The field: tabs showing automations being assigned. Substrate: the five meta tabs, one real screenshot each, each captioned with its mechanism — stream + graph (one lane per Producer-instance firing, cohorts banded), i/o (the composed prompt beside the model's reply), structure (the authored shape of the running Topology), language (the thirteen lanes), scene (any 2-D payload field a topology emits).

**7. The session, concretely.** The field: use-case cards — Slack triage, Jira incidents, PR review. Substrate: what a session is, in the order it is set up: pick a driver (claude, codex, cursor-agent, every Ollama model on the machine, or the deterministic stand-in; the CLI agents sign in from the input bar); pick a workspace (the repo, a per-session sandbox, or an isolated git worktree — a worktree is a git feature; the pane wires it, and a resumed session reattaches to the workspace it opened in); set guidance, length and tone; work. Slash commands steer from the input bar; Shift-ESC interrupts a running tool without ending the session. Cmd-D splits a pane; the delegate tool opens a child session as its own pane with its own controls. The use case is the work the operator already does, instrumented.

**8. The demo.** The field: a rail of bots discussing SSO. Substrate: a replay. The event list of a real session's first turns with its seq numbers, then the same run's graph. Line: "Every one of these lines is on disk at `~/.substrate/sessions/<id>/record/`."

**9. Testimonials.** The field: "The teams are truly flying and it's crazy how much we're getting done." Substrate: none. In their place, the app vouches for itself with its own trace — an excerpt of a gate's output, or a Rubber Duck Pass from a real sprint close. Absence as statement: a tool that needs a quote is a tool without a record.

**10. Pricing.** The field: Free / Pro $20 / Max $200 / Teams $80 / Enterprise. Substrate: the license. PolyForm Noncommercial 1.0.0 — source-available, noncommercial use. The repo is not training data: robots.txt and ai.txt refuse the crawlers, and the license states that a reimplementation produced by exposing the code to an AI system inherits the same terms. Line: "No tiers. No seats. No telemetry."

**11. Enterprise band.** The field: SSO, audit logs, compliance badges. Substrate: the boundary. The backend binds 127.0.0.1. Sessions run on the machine; the record stays on the disk. Single operator, by design. The security story is that there is no surface: no cloud, no accounts, no data leaves the machine.

**12. FAQ.** The field: softballs. Substrate: the real questions, including the gaps:

> **Is the model an agent?** No. It is a stateless function from prompt to text. It holds nothing between calls. The session holds the state; the record holds the session.
>
> **Where does the data go?** `~/.substrate/sessions/<id>/record/`. Nowhere else. The backend binds loopback.
>
> **Can it run while I sleep?** Not yet. The autonomous build topology is designed (`process/methodology/2026-09-24-autonomous-build-topology.md`) and not built. When it is, every auto-reply and every review will land on the record.
>
> **What about parallel fleets?** The runtime is concurrent — dozens of Producers per run, every lane on the record. The fleet UI is not built; the fleet machinery is.
>
> **What won't it do?** No cloud. No team features. No browser tool yet. macOS, Apple silicon. The gaps are named, not hidden.

**13. Footer.** The field: Company, Legal, Connect, newsletter. Substrate: the app repo, the kernel repo (a separate repo, used as a library), the runbook, the license, the kit. No newsletter — nothing to subscribe to.

### 9.4 Design language and build notes

Monospace for anything that is a record. The eight words — Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology — taught once in a glossary strip, one line each, then used. Sequence numbers wherever identification happens. No stock photography, no robot illustrations, no glow. The aesthetic is the terminal's: dark, plain, dense with real text.

A static page: HTML and CSS, no framework, no analytics, no tracking. The site practices the license's stance — robots.txt and ai.txt refuse training crawlers on it too. Screenshots come from the app at the widths the repo's own observation contract names: 1512 points (a 14-inch MacBook at full screen) and 504 (the window's minimum, a third of the screen). The docs are the repo's README and runbook; the site links rather than duplicates, so the claims stay checkable where they live.

### 9.5 The practitioner's test

A practitioner reads the hero and finds a checkable claim; reads the pillars and finds the experimental loop; reads the FAQ and finds the gaps named; opens the record excerpt and finds it real. The tell that the site is honest is the one no competitor's site has: it says what it does not do.

---

## 10. Sources

Fetched 2026-11-28: devin.ai (+ /pricing, /customers), all-hands.dev, crewai.com, langchain.com (+ /langgraph), aider.chat, docs.ag2.ai, deepwisdom.ai, swe-agent.com/latest, factory.ai (+ /pricing), huggingface.co/docs/smolagents/index, goose-docs.ai, onorca.dev, paradev.com, openai.github.io/openai-agents-python, raw.githubusercontent.com/openai/swarm/main/README.md.

APIs, 2026-11-28: GitHub (stars, forks, issues filed in the last 30 days, last push); pypistats.org (recent downloads); the npm registry (`@langchain/langgraph`, last month); HN Algolia (stories by title and full-text, 90 days); Stack Exchange (tag question counts); TechCrunch (2026-09-08, "Cognition hits $48B valuation, signaling investors believe AI coding is far from a winner-take-all market"; 2026-11-13, "AI agent startup LangChain hits $3B valuation").

GitHub counts: OpenHands/OpenHands 94,519; FoundationAgents/MetaGPT 71,514 (last push 2026-01-21); microsoft/autogen 61,963 (archived); crewAIInc/crewAI 61,343; aaif-goose/goose 57,110; Aider-AI/aider 50,298 (last push 2026-05-22); langchain-ai/langgraph 45,550; huggingface/smolagents 30,579; openai/swarm 22,185; SWE-agent/SWE-agent 20,889; ag2ai/ag2 5,093.

Gap evidence, by path: `substrate/src/substrate/topologies/tool_loop/tools.py` (the tool list); `substrate/src/substrate/adapters/models.py` (the driver roster, the openai-compat extra); `substrate/src/substrate/_daemon.py` (the daemon, substrate-ui-side); `substrate/src/substrate/topologies/` (the registry — no autonomous build); `substrate-ui/process/methodology/2026-09-24-autonomous-build-topology.md` (the design); `substrate-ui/process/planning/OPEN-ITEMS-2026-10-10.md` items 25 and 35 (the create-topology zeroing, the inert Studio); `substrate-ui/server.py` (the one-shot topology launcher); `substrate-ui/WORKING_AGREEMENT.md` (the scope decision, the boundary, the tone canon).

Product facts: `README.md` (position, drivers, workspaces, tabs, measures, license); `WORKING_AGREEMENT.md` (vocabulary v0.65, 157 tags; tone canon; boundary); `BLACKBOARD.md` tail (2026-11-21: `test:py` 444 passed / 5 skipped; `test:unit` 268 pass; the packaged build, every step exit 0).
