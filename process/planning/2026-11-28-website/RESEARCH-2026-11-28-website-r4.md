# RESEARCH: the substrate-ui website

*2026-12-28, round 4. Round 3 (`superseded/`, 2026-11-28) surveyed ten competing sites with their adoption numbers and planned the site element by element; its code facts predate the refactor of December 2026 (passes 1 to 6). This round keeps round 3's position, tone and page plan, drops the numbers, which the Architect ruled not relevant to the site (2026-12-28), and checks every product fact and gap against the code of `main` on 2026-12-28.*

## The site's job

The site says what substrate-ui is, shows the record that sets it apart, names what it does not do, and gets a reader to the install. It claims only what the app does, and every claim names where a reader can check it: a file path, a command, a screen.

## What the other sites sell, and what this one does instead

Round 3 read the sites of the field's agent tools (OpenHands, CrewAI, Devin, Factory, Aider, LangGraph and others) and found four selling patterns:

- **Parallelism as the product:** "an Army of Coding Agents", "100s of agents". No front page shows what any one agent did.
- **Git worktrees resold as a feature:** "each in its own worktree". A worktree is `git worktree add`.
- **The model as a person:** "your team's autonomous software engineer", "while you sleep".
- **Time compression and sovereignty:** "minutes, not months", "Sovereign, Model-Independent Intelligence", with nothing on the page behind them.

Aider's site was the exception: no metaphor, a feature list, an install command. This site keeps that plainness, and leads with the one thing no front page in the field leads with: the run itself, as a record a reader can open.

## The position

The Architect's direction, 2026-12-28: the copy is plain and direct, not formal. "substrate-ui is the anti-hype llm development tool"; mix and match models from different providers; no anthropomorphism; worktrees are not a feature; "LLM's aren't 'agents', they are stochastic autoregressive text generators"; use it to "compile from natural language to code while controlling the error"; use something else for "agentic swarms" or "hype over substance". The draft below follows that.

> **substrate-ui is the anti-hype LLM development tool.**
>
> An LLM is not an agent. It is a stochastic, autoregressive text generator: it predicts the next token, then the next, and remembers nothing between calls. substrate-ui treats it as exactly that.
>
> Mix and match models from different providers — Claude, Codex, any Ollama model, local or cloud — in one session. Switch mid-conversation; the next model picks up from the same record.
>
> Every prompt, reply, tool call and setting change lands on a record you can replay, diff and measure. That is how you compile from natural language to code while controlling the error.
>
> Want "agentic swarms" that fail every statistical test of correctness? Prefer hype to substance? Plenty of other tools will sell you that.

"The record is the conversation" is the Architect's ruling of 2026-12-25 (`BLACKBOARD.md`); "switch mid-conversation" holds because each call is built from the record.

## The product, as of 2026-12-28

Each line is checked against `README.md` and the code on `main`.

- **Models.** The driver list holds the command-line agents (`claude`, `codex`, and `cursor-agent`, which the plan `2026-12-25-model-lists-from-providers/` replaces with Grok Build), every Ollama cloud and local model on the machine, and a deterministic stand-in for scripted runs. The command-line agents sign in from the app's input bar.
- **Opening a pane.** Three screens, one after the other: where to work, then the model, then the guidance (design sheet v13, turn 28).
- **Workspaces.** A repository, a per-session sandbox, or an isolated git worktree. A resumed session reattaches to the workspace it opened in.
- **Guidance, length and tone.** Four guidance levels (harness, low, medium, high), bundles of system-prompt text the model reads at session open; length (terse, normal, full) and tone (blunt, neutral, formal, dry) beside them. A change mid-session rewrites the next prompt and is recorded.
- **The five meta tabs.** stream + graph (one lane per Producer-instance firing); i/o (the composed prompt beside the model's reply); structure (the running Topology's authored shape); language (one lane per measure: hedges, boosters, LLM-words, em-dashes, sentence length and the rest, turn by turn, with drift marks); scene (any 2-D field a Topology emits).
- **The record.** `~/.substrate/sessions/<id>/record/`. Replay a session, diff two records, inspect a Producer's inputs and outputs at any seq.
- **Panes.** Cmd-D splits a pane; the `delegate` tool opens a child session as its own pane with its own controls.
- **Session tools** (`substrate/src/substrate_tools/`): files, shell and background commands, web fetch, images, records, a calculator.
- **Topologies beside the session** (`substrate/example_topologies/`): best-of-N, verified best-of-N, code review, fan-out review, debate, pair coding, research sweep, recursive decomposition, game of life and others.
- **The boundary.** The backend binds `127.0.0.1`. Sessions run on the machine; the record stays on its disk.
- **The license.** PolyForm Noncommercial 1.0.0: source-available, noncommercial use. The licensor refuses use as training data; `robots.txt` and `ai.txt` say so.

## What it does not do, checked 2026-12-28

| Gap | Checked how | Still a gap |
| --- | --- | --- |
| Nothing starts a run from the world: no schedule, no webhook | `grep -iE "webhook\|crontab\|apscheduler\|schedule\("` over `substrate/src`, `substrate-ui/backend`, `substrate-ui/topologies` finds nothing | Yes |
| No unattended build topology (designed in `process/methodology/2026-09-24-autonomous-build-topology.md`) | No file in `substrate/src`, `substrate/example_topologies`, `substrate-ui/topologies` or `substrate-ui/backend` names it | Yes |
| No browser tool | `substrate/src/substrate_tools/` holds calculator, file, image, record, shell, background-task and web-fetch tools; none drives a browser | Yes |
| No direct call to a vendor's API with a key | `substrate/src/substrate_language_models/` holds command-line, Ollama, deterministic and ensemble responders | Yes |
| No fleet view | The window organizes one operator's panes | Yes |
| Few provider slash commands | Run one call at a time, a provider keeps `/context`, `/mcp`, `/session-info` and its skills (`2026-12-25-model-lists-from-providers/PLAN-…-r3.md`, section 10); `2026-12-25-provider-session-modes/` researches the rest | Yes |

Not gaps but scope: no cloud, no accounts, no team features. Single operator, on one machine, by decision.

## Tone rules for the copy

From the repository, binding:

- Plain and direct, with an edge; never formal. Short sentences. The website may speak to the reader ("you").
- An LLM is a stochastic, autoregressive text generator. Never an agent, a teammate, an engineer, or anything that "thinks", "wants" or "decides".
- Nothing ordinary is sold as a feature: a worktree is `git worktree add`, and the site says so if it mentions one.
- The eight words name the primitives and nothing else does: Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology. A glossary strip teaches them once.
- "Agent" only where the repository uses it: product names and "the command-line agents". A Producer is never an agent, worker or assistant.
- No "workflow", "step", "task" or "pipeline" for Substrate's own concepts.
- Sequence numbers where identification happens: "at seq 14".
- No emoji, no exclamation marks. A file path, a command or a screen behind every claim.

## The pages, element by element

The field's page has a nav, a hero, a logo band, three pillars, product tabs, use-case cards, a demo, testimonials, pricing, an enterprise band, an FAQ and a footer. Each element below keeps the shape and changes the content.

1. **Nav.** The record · The window · The runtime · Install · Docs. No "Get a demo": Install is the way in.
2. **Hero.** "The anti-hype LLM development tool." Under it: "An LLM is a stochastic text generator, not an agent. substrate-ui records every token it's given and every token it gives back, so you can measure the error and drive it down." Install · Docs · GitHub.
3. **The record.** A screenshot of the stream + graph tab beside the record lines of the same turn. Caption: "The same turn, as drawn and as recorded." The copy names the path, `~/.substrate/sessions/<id>/record/`, and the three things a reader can do with it: replay, diff, inspect.
4. **In place of a proof band.** No logos and no counts. The proof is the record itself, and the gates that launch the packaged app and drive its real window.
5. **Three pillars: Measure, Tune, Verify.** Measure: the language lanes, turn by turn. Tune: guidance, length and tone, each change recorded. Verify: replay, diff, inspect; and the app's own window, main process and server emit a locked vocabulary that a checker reads on every launch.
6. **The window, tab by tab.** One real screenshot of each of the five tabs, each captioned with what it shows.
7. **A session, as it opens.** The three screens of the picker: where to work, the model, the guidance. Then the input bar, the slash commands, Cmd-D, the `delegate` tool.
8. **A replay.** The event list of a real session's first turns with their seq numbers, then the same run's graph: "Every one of these lines is on disk."
9. **In place of testimonials.** None. An excerpt of a gate's output, or of a sprint's close, in their place.
10. **In place of pricing.** The license, PolyForm Noncommercial 1.0.0, and the stance on training data. "No tiers. No seats. No telemetry."
11. **In place of an enterprise band.** The boundary: loopback only, the record on the machine's disk, one operator.
12. **FAQ.**
    - *Is the model an agent?* No. It's a stochastic text generator. It holds nothing between calls; the record holds the conversation.
    - *Can I use models from different providers?* Yes. Claude, Codex and any Ollama model, in the same session, switched whenever you like.
    - *Do I get worktrees?* Git gives you worktrees. substrate-ui will put a session in one if you ask.
    - *Where does my data go?* `~/.substrate/sessions/<id>/record/` on your machine. Nowhere else.
    - *Can it run unattended overnight?* No. That's designed, not built, and we won't pretend otherwise.
    - *What won't it do?* The gaps table, in plain words.
13. **Footer.** The app's repository, the kernel's repository, the runbook, the license. No newsletter.

## Design and build

- **Look.** Monospace for anything that is a record. Dark, plain, dense with real text. No stock photography, no robot drawings.
- **Build.** Static HTML and CSS, no framework, no analytics, no tracking, as `greenrosesystems.com` is built (`/Users/peterlaffey/Documents/websites/aws_static_site/`: plain HTML in `dist/`, served by Caddy). `robots.txt` and `ai.txt` refuse training crawlers.
- **Screenshots.** From the installed app at the widths the repository's observation contracts name: 1512 points (a 14-inch MacBook at full screen) and 504 (the window's minimum).
- **Docs.** The site links to the repository's README and runbook rather than copying them, so each claim stays checkable where it lives.
- **Hosting.** The shared server in `/Users/peterlaffey/Documents/websites/hosting/`. Its runbook's "Add a site": a Cloudflare A record and `www` CNAME (DNS only); a `caddy/sites/<domain>.caddy` file copied from the nearest one; the files in `/srv/<name>` on the server and that folder in the Caddy volumes; the address in `scripts/deploy.sh`'s checks and a row in its `README.md`; then the deploy. The site gets its own repository in `/Users/peterlaffey/Documents/websites/`, like the others.

## Sources

- `substrate-ui/README.md` and `BLACKBOARD.md` on `main`, 2026-12-28.
- `substrate/src/substrate_tools/`, `substrate/src/substrate_language_models/`, `substrate/example_topologies/` on `main`, 2026-12-28.
- `/Users/peterlaffey/Documents/websites/README.md`, `aws_static_site/README.md`, `hosting/RUNBOOK-2026-12-25-hosting-r1.md`, "Add a site".
- Round 3 (`superseded/RESEARCH-2026-11-28-website-r3.md`) for the field's pages, quoted there as fetched on 2026-11-28.
