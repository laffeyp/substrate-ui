# RESEARCH-2026-11-28-website-r2 — adoption, the gaps, and the site element by element

*2026-11-28, round 2. Extends `RESEARCH-2026-11-28-website.md` (round 1, same folder); nothing there is superseded. Round 2 answers the Architect's questions of 2026-11-28: are the top ten actually used; what does Substrate not do that they do; which of those things belong on top of Substrate; and the site itself, design element by design element — a site a practitioner reads and sees the model treated as a stateless statistical function whose error is measured and reduced, not a person. Every number below was gathered 2026-11-28 from the named API or page; every gap was verified against the repos by search, not assumed.*

---

## 1. Are they used?

Three different things get counted as adoption in this field, and none of the three is production use.

**Stars measure launch week.** MetaGPT has 71,514 stars and no commit since 2026-01-21 — ten months. The company now sells "Atoms," a template gallery ("Your Next-Gen Vibe Business Team"). AutoGen's 61,963 stars sit on a repo Microsoft archived; the successor, AG2, carries 5,093.

**Downloads measure imports.** Last month, PyPI: LangGraph 60.1M (plus 21.3M npm for `@langchain/langgraph`), CrewAI 2.48M, smolagents 734K, Aider 350K, AG2 241K, pyautogen 228K, OpenHands 219K. A library's downloads count every CI run and every notebook. They say people build with the library, not that agents run anything anywhere.

**Issues measure support load.** Filed in the last 30 days: CrewAI 397, OpenHands 358, goose 303, LangGraph 115, Aider 63 (against a repo quiet since 2026-05-22), MetaGPT 13.

**Chatter measures nothing the marketing admits.** Hacker News stories with the product's name in the title, last 90 days: OpenHands 0, MetaGPT 0, smolagents 0, CrewAI 1, SWE-agent 1, Aider 1, LangGraph 8. The apparent hits are noise: goose's twelve titled stories are the bird ("Goose Typing – Python Morsels"), Factory's forty-eight are factories generally ("The SciML Factory"), Cognition's thirty-one are mostly the word "cognition" and the SWE-2.1 model. Stack Overflow, all-time questions: langchain 1,972, langgraph 142, goose 54, crewai 38, aider 2, openhands 2, autogen 0, smolagents 0, devin 0. The tools practitioners actually discuss — Claude Code, Cursor, Codex — are the ones this research excludes.

**Money is the one production number, and it belongs to the closed products.** Cognition: $900M annualized run-rate as of 2026-09-08, up from $492M in May; $48B valuation; customers named on its own page — Gap Inc., Wayfair, Citi, GE Aerospace, Mercedes-Benz, Nubank, Itaú, Comarch, Modal, Gamma, AngelList, Rivian and VW's joint venture — plus NASA and Goldman Sachs via TechCrunch; burn that could reach $800M this year on a leased Nvidia cluster. LangChain: $3B valuation (2026-11-13), 7,000 LangSmith customers (Harvey, Rippling, Clay, Nvidia, Toyota, Salesforce). These are the field's two real adoption stories, and both are invisible inside: no record format, no trace a buyer can read, no way to see what a paid agent did.

The summary: one library with real usage (LangGraph), one business-process tool with real usage (CrewAI — its case studies are lead enrichment at Gelato and support tickets at Piracanjuba, not software), one enterprise spend line (Devin), one active general-purpose local agent (goose), and a set of quiet or dead repos wearing 2023–24 star counts. Two of the field's own moves confirm the deployment gap: Devin prices in usage tiers with "purchase extra usage at API pricing," and Factory sells "Agent Readiness" — a product for assessing whether a buyer is ready, which exists because buyers aren't.

---

## 2. What the field sells as the product, Substrate has as a topology

The Architect's framing, stated in chat 2026-11-28, and correct: the kernel is a computational orchestrator, and the session topology — the chat-tool loop the window drives — is one instance of it. Everything the field sells as a whole product is one topology in the kernel's registry:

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

The comparison the other way is shorter. It is §3.

---

## 3. The real gaps

Each gap was checked in the code on 2026-11-28.

**Gap 1 — ingress. Nothing starts a run from the world.** The kernel's Triggers fire on record events. A search for cron, scheduler, interval, webhook and HTTPServer across the kernel finds one hit: `has_wall_clock_cooldown` in `cli.py`. No schedule, no webhook receiver, no GitHub/Slack/Jira/Linear trigger. Devin: "Watches for issues and fixes them proactively." OpenHands: "Trigger workflows from GitHub, Slack, Jira, Linear, schedules." The machinery is old — cron (1979), webhooks, CI — and Substrate has none of it. What exists: the daemon (`substrate daemon`, UDS `~/.substrate/daemon.sock`, TCP 127.0.0.1:8765) with `chat` and `builder` verbs — a headless path with no event source wired to it.

**Gap 2 — unattended runs. The autonomous build topology is designed and not built.** `process/methodology/2026-09-24-autonomous-build-topology.md` specifies it: the session topology with an auto-reply where the user would return, a standing reviewer every n turns, drift correction against the roadmap and the kit. The kernel's topology registry (`substrate/src/substrate/topologies/`) has no such topology. Devin's entire pitch — "Build, test, and ship while you sleep" — is this gap.

**Gap 3 — topology authoring in the app.** The Studio is inert (OPEN-ITEMS item 35: its build and validate calls go to endpoints the server no longer has). The create-topology tool was zeroed out in both repos (item 25; postmortem in the kernel repo). LangGraph and CrewAI sell "build agents in code"; Substrate's honest answer is the same — topologies are Python on `substrate.api` — but the app today launches only bundled topologies (the one-shot launcher, sprint 225a), not a user's own.

**Gap 4 — no browser in the loop.** The session's tools: add, mul, read_file, list_dir, glob, grep, web_fetch, edit_file, write_file, bash, bash_output, bash_stop, bash_tasks, delegate, run, review, build, inspect_record, list_records, list_sessions, list_topologies, list_applications, run_topology, run_topology_poll. No browser tool. Devin: "tests in its own browser." Bash can drive Playwright; the gap is a first-class tool whose actions and screenshots land as events on the record.

**Gap 5 — no fleet view.** The runtime runs dozens of Producers concurrently and the graph draws one lane per firing, but the window organizes one operator's panes. Paradev sells "Scale to 100s of agents." Substrate has the concurrency primitive and not the fleet UI.

**Gap 6 — no direct frontier-API driver.** The drivers: Ollama (local and cloud), the deterministic stand-in, the openai-compat extra (httpx, imported lazily), and the CLI agents. No first-party Anthropic or OpenAI SDK driver. The CLI agents are the honest path — the CLIs are the products — but a driver is a small, known shape.

**Not gaps — scope lines.** Cloud execution, team features, SSO, audit exports, a mobile companion: absent by recorded decision (single-operator, dozens-of-Producers scale; the backend binds 127.0.0.1). These are procurement packaging, not mechanism. Building them would not make the product better; it would make it a different product.

---

## 4. What belongs on top of Substrate

The wrappers (Orca, Paradev) are a window and a queue over the CLI loop — a UI plus ingress over exactly what the session topology already is. Built on Substrate they would be an ingress Producer, a fleet topology, and the window's panes, with the one part the wrappers lack: every fired trigger and every run on one record.

Ranked by what the site can then claim honestly:

1. **Ingress** (Gap 1). Cron plus a webhook receiver; an ingress Producer translates each external event into a record event, and a Trigger fires on it. The honest version of "watches for issues and fixes them proactively": the trigger, the run and the fix all on one record, diffable by seq.
2. **The autonomous build topology** (Gap 2). Already specified; the standing reviewer is the same shape. The differentiator against Devin: the demo rail shows bots chatting; the record shows every auto-reply, every review, every drift correction.
3. **A browser tool** (Gap 4). Playwright behind a tool; its actions and screenshots as events.
4. **Fleet view** (Gap 5). The graph already draws cohorts; a fleet is a topology over sessions.

---

## 5. The site, element by element

The field's page anatomy, from the fetched pages: nav (Product, Solutions, Customers, Pricing, Blog, Get a demo), hero (person-metaphor claim, two CTAs, mockup), logo band, three abstract pillars, product tabs, use-case cards, a demo rail of bot chatter, testimonials, pricing table, enterprise band, FAQ, footer. Each element below keeps the shape and inverts the content.

The spine, stated once and never repeated: **the model is a stateless function from prompt to text. The work is measuring and reducing its error. The instrument is the record.**

**1. Nav.** The field: Product, Solutions, Resources, Customers, Pricing, Get a demo. Substrate: The record · The measures · The runtime · Install · Docs. Five words that name surfaces, not aspirations. No "Get a demo" — no demo exists to give; Install is the whole funnel.

**2. Hero.** The field: "Meet Devin, your team's autonomous software engineer." Substrate:

> **Substrate**
> A cockpit for driving LLMs through structured runs.
> The model is a stateless function from prompt to text. Substrate is built for what that means: every event in a session — tool calls, replies, prompts, setting changes — lands on an append-only record that replays, diffs, and reads at any point.
> Install · Docs · GitHub

**3. Hero visual.** The field: a mockup of bot chatter and task cards. Substrate: a real screenshot of the stream + graph tab, and beside it the actual record lines of the same turn. Caption: "The same turn, as drawn and as recorded." The visual is the proof that the record exists.

**4. Proof band.** The field: "60%+ of the Fortune 500 have teams exploring CrewAI," star badges. Substrate: the repo's own numbers — 157 vocabulary tags (156 live), 444 backend tests, 268 unit specs, a gate suite that launches the packaged app and drives the real window, a 20-step build runbook with every step exit 0. Line: "Proof is what the repo can show, not who it can name." No logos; there are none, and pretending otherwise is the thing the site is against.

**5. The three pillars.** The field: "Sovereign, Model-Independent Intelligence" / "Trusted, Governed Self-Improvement" / "Measurable Business Value." Substrate: Measure / Tune / Verify — the error-reduction loop, each pillar naming its mechanism:

> **Measure.** Thirteen language measures run turn by turn — words, hedges, boosters, contractions, exclamations, LLM-words, em-dashes, bold spans, list items, positive emotion, opening restatement, closing offers, sentence length — each on its own lane, with drift marks where a detector alarms. The model's output is data, not a person's reply.
>
> **Tune.** Four guidance levels — harness (291 tokens), low (562), medium (1,218), high (2,995) — bundles of system-prompt text the model reads at session open. Length (terse, normal, full) and tone (blunt, neutral, formal, dry) sit beside the level. A change mid-session rewrites the next prompt, and the change is an event on the record.
>
> **Verify.** Replay a session from its log. Diff two records and the diff names the first divergence by seq. Inspect any Producer's inputs and outputs at any seq. The app holds itself to the same rule: its own window, main process and server emit a locked vocabulary through generated enums, and an invariant checker reads every launch's trace and breaks loudly on a violated rule.

**6. Product tour.** The field: tabs showing automations being assigned. Substrate: the five meta tabs, one real screenshot each, each captioned with its mechanism — stream + graph (one lane per Producer-instance firing, cohorts banded), i/o (the composed prompt beside the model's reply), structure (the authored shape of the running Topology), language (the thirteen lanes), scene (any 2-D payload field a topology emits).

**7. The session, concretely.** The field: use-case cards — Slack triage, Jira incidents, PR review. Substrate: what a session is, in the order it is set up: pick a driver (claude, codex, cursor-agent, every Ollama model on the machine, or the deterministic stand-in); pick a workspace (the repo, a per-session sandbox, or an isolated git worktree — a worktree is a git feature; the pane wires it); set guidance, length and tone; work. Cmd-D splits a pane; the delegate tool opens a child session as its own pane. The use case is the work the operator already does, instrumented.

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

**Design language.** Monospace for anything that is a record. The eight words — Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology — taught once in a glossary strip, one line each, then used. Sequence numbers wherever identification happens. No stock photography, no robot illustrations, no glow. The aesthetic is the terminal's: dark, plain, dense with real text. Screenshots at the widths the repo's own observation contract names: 1512 points and 504.

**The practitioner's test.** A practitioner reads the hero and finds a checkable claim; reads the pillars and finds the experimental loop; reads the FAQ and finds the gaps named; opens the record excerpt and finds it real. The tell that the site is honest is the one no competitor's site has: it says what it does not do.

---

## 6. Sources

Gathered 2026-11-28. APIs: HN Algolia (stories by title, 90 days), Stack Exchange (tag counts), pypistats.org (recent downloads), npm registry (last-month downloads), GitHub (stars, issues, last push). Pages: devin.ai/customers; TechCrunch 2026-09-08 "Cognition hits $48B valuation"; TechCrunch 2026-11-13 "AI agent startup LangChain hits $3B valuation". Round 1 (same folder) holds the ten front pages and their quotes.

Gap evidence, by path: `substrate/src/substrate/topologies/tool_loop/tools.py` (the tool list); `substrate/src/substrate/adapters/models.py` (the driver roster, the openai-compat extra); `substrate/src/substrate/_daemon.py` (the daemon, substrate-ui-side); `substrate/src/substrate/topologies/` (the registry — no autonomous build); `substrate-ui/process/methodology/2026-09-24-autonomous-build-topology.md` (the design); `substrate-ui/process/planning/OPEN-ITEMS-2026-10-10.md` items 25 and 35 (the create-topology zeroing, the inert Studio); `substrate-ui/server.py` (the one-shot topology launcher); `substrate-ui/WORKING_AGREEMENT.md` (the scope decision, the boundary, the tone canon).
