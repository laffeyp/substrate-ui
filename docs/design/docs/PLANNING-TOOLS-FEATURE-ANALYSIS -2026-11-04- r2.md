# PLANNING TOOLS — full feature analysis and the process they encode (r2, 2026-11-04)

*Research only; no design changes. Supersedes r1 of the same day (kept on disk). Purpose: name the planning process from its sources, inventory what the established tools implement, and distil the concept set they share. Tool facts are from vendor documentation and are attributed per product; process facts are from the books in §6.*

---

## 1. The process the tools encode

Every tool below implements the same sequence, with different names and different emphasis. The books define it; the tools codify it.

| # | Step | Artifact | What the sources say it is | Sources |
|---|---|---|---|---|
| 1 | Vision / roadmap | roadmap document (prose) | the outcome, why it matters, what will be done, what is out of scope, the order and the risks. Scrum calls the long-term target the **Product Goal**, which lives in the Product Backlog. | Scrum Guide 2020; Cagan, *Inspired* |
| 2 | Requirements | requirements specification | elicited from stakeholders and from analysis of the existing system; numbered; typed as functional, non-functional (quality attributes) or constraint; each traceable to its source and to the work that implements it. | Wiegers & Beatty, *Software Requirements* |
| 3 | Decomposition | work breakdown structure / story map | the deliverable broken down until each element can be estimated and assigned: Initiative → Epic → Feature → Story → Task; or a story map (backbone of activities, slices by release). | PMBOK (WBS); Patton, *User Story Mapping*; Cohn, *User Stories Applied* |
| 4 | Estimation | sizes on each item | relative sizing in story points (a Fibonacci-like scale) or ideal days; planning poker; velocity converts size to forecast; large items are split. | Cohn, *Agile Estimating and Planning* |
| 5 | Iteration planning | sprint backlog | pick items for a time-box toward a **Sprint Goal**; the selection plus the plan to deliver it is the Sprint Backlog. Flow teams do not time-box; they pull from a ranked list. | Scrum Guide 2020; Kanban Guide |
| 6 | Execution | board, flow metrics | the board visualises the **Definition of Workflow** (columns = workflow states); WIP is limited; flow is measured by cycle time, throughput, work-item age and cumulative flow. | Kanban Guide (ProKanban); Anderson, *Kanban*; Reinertsen, *Principles of Product Development Flow* |
| 7 | Review and improvement | increment, retrospective | the increment is inspected against the Definition of Done; the way of working is inspected and adjusted. | Scrum Guide 2020 |

**Alternative orderings that the same tools support.** Shape Up replaces the backlog and estimates with shaped *pitches*, a *betting table* and fixed six-week cycles; progress is shown by *hill charts* (Singer, *Shape Up*). Kanban replaces time-boxes with continuous pull and WIP limits. Both are configurations of steps 3–6, not a different process.

**SDD (sdd-kit-2) as a variant.** Steps 5–7 become: one **sprint card** per unit of work (≤2 files, one concept; signal, artifact and observation contracts); the agent executes and returns a signal report; the Architect grades; the diary records what worked. No time-box; a card's frontmatter status is its progress.

---

## 2. Tool-by-tool inventory

### 2.1 Jira Software (Atlassian)

**Structure**
- Work items (issues) of configurable types; default hierarchy Epic → Story / Task / Bug → Sub-task. Plans (formerly Advanced Roadmaps, Premium) adds custom levels above Epic, e.g. Initiative.
- The project ("space") is the container; a board is a view: "The space is the container; the board is the view."
- A board's filter is a JQL query and can include one project, several, or part of one.

**Planning**
- Scrum boards: ranked backlog with drag-to-rank; assign to sprints, epics, versions; sprint planning; active sprint board.
- Kanban boards: continuous flow; Kanban backlog (optional); sub-filter; completed items hidden after a period.
- Timeline: epics and children on dates within one project. Plans: cross-project timeline, dependencies, team capacity, scenarios; issue sources are boards, projects or filters.
- Estimation in story points or time; versions (releases); components.

**Execution**
- Columns mapped to statuses; configurable workflows (statuses, transitions, conditions); swimlanes; quick filters.
- WIP limits as per-column constraints (soft: the column turns red, adding is not blocked).

**Reports**
- Scrum: burndown, burnup, sprint report, velocity, epic report. Kanban: control chart (cycle time) and cumulative flow diagram. Dashboards with gadgets (e.g. WIP aging, WIP run charts).

**Other**
- Custom fields, issue links (blocks, relates), JQL search and saved filters, automation rules, development panel (branches, commits, PRs), notifications, permissions. Documents in Confluence; idea intake in Jira Product Discovery.

### 2.2 Azure Boards (Microsoft)

**Structure**
- Process templates (Basic, Agile, Scrum, CMMI). Hierarchy: Epics group Features, Features group requirements (User Story / PBI / Issue / Requirement), requirements group Tasks. Bugs can be tracked as requirements or as tasks.
- Backlogs: the product backlog is a ranked, flat list; portfolio backlogs (Features, Epics) group it; each team gets one board per backlog level.

**Planning**
- Sprints (iterations) with team capacity, planned effort, sprint backlog and taskboard; velocity and forecasting from estimates (Story Points in Agile, Effort in Scrum).
- Delivery Plans: a calendar of up to 20 team backlogs with dependencies.

**Execution and reports**
- Kanban board with WIP limits and cumulative flow; sprint burndown; queries; dashboards; Power BI feeds; rollup progress columns on portfolio backlogs.

### 2.3 Linear

**Structure**
- Issues; Projects (larger initiatives with milestones and progress updates; the roadmap items); Initiatives group projects; teams own backlogs and cycles.

**Planning**
- Cycles: time-boxed sprints on a set cadence; unfinished work rolls into the next cycle automatically.
- Roadmap view of projects on a timeline; project documents and PRDs beside the work.
- Triage inbox for incoming issues (accept, merge, decline).

**Other**
- Estimates, priorities, labels, custom views, search; Git integrations move issues on PR activity; automations; agents as workspace members that can be assigned issues.

### 2.4 GitHub Projects

**Structure**
- Issues with issue types and sub-issues (hierarchy), milestones, dependencies; pull requests and draft items in the same project.

**One dataset, three layouts**
- Table: spreadsheet of items and fields; group, sort, filter, show and hide fields.
- Board: columns from a Status field or any single-select or iteration field.
- Roadmap: timeline positioned by date or iteration fields; markers for iterations and milestones.

**Fields and planning**
- Custom fields: text, number, date, iteration (with breaks), single select; up to 50 fields; sums per column or group.
- Iterations for sprints or cycles; saved views; charts (insights); templates; workflows (auto-add, status on close).

### 2.5 YouTrack (JetBrains)

- Agile boards for Scrum and Kanban "and any mixed methodology"; saved backlogs with drag-and-drop prioritisation; swimlanes by field values or by issues (epics as swimlanes, stories inside).
- Burndown configurable by issue count, estimates or time tracking; cumulative flow report.
- Gantt charts predicting milestone dates from start dates, cross-project dependencies and estimates.
- Built-in time tracking (estimate vs spent, timesheets, time reports).
- A Knowledge Base "for gathering and refining requirements … and creating long-term roadmaps"; also Helpdesk projects.

### 2.6 Shortcut

- Stories (the unit; custom fields, sub-tasks, dependencies, comments); Epics (collections of stories, with their own workflow); Objectives (epics rolled up to company goals with key results); Milestones in earlier versions.
- Iterations: time-boxed periods of stories that can span epics and workflows.
- Workflows of states per team; kanban boards with story limits per state; reports; docs; Git integration moves stories on commits and PRs.

---

## 3. Feature matrix

✓ native · ◐ partial or via a companion product · — absent

| Capability | Jira | Azure | Linear | GitHub | YouTrack | Shortcut |
|---|---|---|---|---|---|---|
| Roadmap prose / docs | ◐ Confluence | ◐ wiki | ✓ docs, PRDs | ◐ issue body | ✓ Knowledge Base | ✓ docs |
| Roadmap timeline | ✓ Timeline, Plans | ✓ Delivery Plans | ✓ | ✓ roadmap layout | ✓ Gantt | ✓ |
| Requirements as items | ◐ issue type + links | ✓ Requirement type (CMMI) | ◐ | ◐ | ◐ | ◐ |
| Hierarchy ≥ 3 levels | ✓ (+Plans) | ✓ 4 levels | ✓ initiative/project/issue | ✓ sub-issues | ✓ | ✓ objective/epic/story |
| Ranked backlog | ✓ | ✓ | ✓ | ✓ sort | ✓ | ✓ |
| Estimates | ✓ points / time | ✓ points / effort | ✓ | ✓ number field | ✓ + time tracking | ✓ points |
| Time-boxes | ✓ sprints | ✓ iterations | ✓ cycles | ✓ iteration field | ✓ | ✓ iterations |
| Capacity | ◐ Plans | ✓ | — | — | ◐ | — |
| Board (status columns) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Swimlanes / group-by | ✓ | ◐ | ✓ grouping | ✓ group by | ✓ | ◐ |
| WIP limits | ✓ soft | ✓ | — | — | ✓ | ✓ story limits |
| Burndown / burnup | ✓ | ✓ | ◐ | ◐ charts | ✓ | ✓ |
| Velocity | ✓ | ✓ | ◐ | ◐ | ✓ | ✓ |
| Cycle time / control chart | ✓ | ◐ | ✓ | — | ◐ | ✓ |
| Cumulative flow | ✓ | ✓ | — | — | ✓ | ◐ |
| Dependencies | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Releases / milestones | ✓ versions | ◐ | ✓ milestones | ✓ milestones | ✓ | ◐ |
| Query language / saved filters | ✓ JQL | ✓ queries | ✓ views | ✓ filters | ✓ | ✓ |
| Custom fields / types | ✓ | ✓ | ◐ | ✓ | ✓ | ✓ |
| Configurable workflow | ✓ | ✓ | ✓ | ◐ | ✓ | ✓ |
| Intake / triage | ◐ Product Discovery | — | ✓ Triage | — | ✓ Helpdesk | — |
| Code integration (status from PRs) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Automation rules | ✓ | ✓ | ✓ | ✓ workflows | ✓ | ✓ |
| Agents as assignees | — | — | ✓ | ◐ | — | ✓ |

---

## 4. The distilled concept set

Removing names, every tool converges on the same nouns and relations:

1. **Goal** — a statement of the outcome (roadmap, Product Goal, Objective, Initiative).
2. **Specification** — what must be true (requirements, acceptance criteria), traceable to the goal.
3. **Work item** — the unit of work, typed, sized, ranked, with status (issue, story, PBI, card).
4. **Hierarchy** — work items grouped under larger items (epic, feature, project), for rollup of progress.
5. **Order** — an explicit rank (backlog) plus dependencies.
6. **Time-box** (optional) — sprint, iteration, cycle, with a goal and capacity.
7. **Workflow** — the states a work item moves through, with WIP policies.
8. **Views** — the same items as list/table (backlog), board (workflow), timeline (roadmap), chart (reports). The container holds the items; views filter and arrange them.
9. **Measures** — velocity and burndown for time-boxed teams; cycle time, throughput, WIP age and cumulative flow for flow teams.
10. **Links** — to code (branches, commits, pull requests), to documents, to other items.

The differences between tools are configuration (how many hierarchy levels, whether time-boxes exist, how rigid the workflow is) and where documents live (inside the tool or beside it).

---

## 5. Where the existing practice sits (for later design, not changed here)

Substrate's own practice (process/planning, process/sprints) already covers: goal and specification as documents (ROADMAP, RESEARCH, DESIGN files), work items (sprint cards with status, phase, pass_kind, depends_on, roadmap), order (card numbering and depends_on), review (signal reports, grading), and a link to code through the build tool (one run per card on its own branch). Not yet present as first-class: estimates, an explicit rank, a time-box, WIP policies and flow measures, releases, saved views and queries.

---

## 6. Sources

**Books and guides**
- Anderson, D. J. (2010). *Kanban: Successful Evolutionary Change for Your Technology Business.* Blue Hole Press.
- Cagan, M. (2017). *Inspired: How to Create Tech Products Customers Love* (2nd ed.). Wiley.
- Cohn, M. (2004). *User Stories Applied.* Addison-Wesley.
- Cohn, M. (2005). *Agile Estimating and Planning.* Prentice Hall.
- Patton, J. (2014). *User Story Mapping.* O'Reilly.
- Project Management Institute (2021). *PMBOK Guide*, 7th ed.
- ProKanban. *The Kanban Guide.* Kanban University. *The Official Guide to the Kanban Method.*
- Reinertsen, D. G. (2009). *The Principles of Product Development Flow.* Celeritas.
- Schwaber, K., & Sutherland, J. (2020). *The Scrum Guide.*
- Singer, R. (2019). *Shape Up.* Basecamp.
- Wiegers, K., & Beatty, J. (2013). *Software Requirements* (3rd ed.). Microsoft Press.

**Vendor documentation consulted**
- Atlassian: "What is a board?", "Configuring filters", "What is a Jira board?", cumulative flow diagram, agile reports; Plans / Advanced Roadmaps guides.
- Microsoft Learn: Azure Boards backlogs overview, work item types, assign work to a sprint, best practices for Agile product management.
- Linear: product site and method guides.
- GitHub Docs: About Projects, changing the layout of a view, roadmap layout, best practices; changelog for sub-issues and issue types.
- JetBrains: YouTrack planning, agile board settings, time tracking, agile boards for epics.
- Shortcut: Help Center quick start, Stories, Iterations best practices, Milestones and Epics.
