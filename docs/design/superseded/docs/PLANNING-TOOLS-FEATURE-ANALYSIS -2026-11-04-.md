# PLANNING TOOLS — feature analysis and the process they encode (2026-11-04)

*Companion to EDITOR-INSPECTOR-PLAN-RATIONALE §5. Purpose: stop inventing. Planning tools all encode one well-documented process; this document names the process from its sources, inventories what the main tools implement, and maps each capability onto our planning surface: drawn, missing, or out of scope. Tool facts are from vendor documentation (cited inline by product); process facts are from the books listed at the end.*

---

## 1. The process (what the books define)

| Step | Artifact | What it is | Sources |
|---|---|---|---|
| 1 | **Roadmap** | Prose: the outcome, why, what will be done, what is out of scope, sequence and risks. Scrum's equivalent commitment is the Product Goal. | Scrum Guide 2020; Cagan, *Inspired* |
| 2 | **Requirements** | Elicited from stakeholders and from analysis of the existing system; numbered, typed (functional, non-functional, constraint), each traceable to its source. | Wiegers & Beatty, *Software Requirements* (3rd ed.) |
| 3 | **Breakdown** | A work breakdown structure: the deliverable decomposed until each element can be estimated and assigned. In agile practice this is Epic → Feature → Story → Task, or a user story map. | PMI, *PMBOK Guide* (WBS); Patton, *User Story Mapping*; Cohn, *User Stories Applied* |
| 4 | **Estimates** | Relative sizing (story points, Fibonacci-like scale), or ideal days; velocity turns size into a forecast. | Cohn, *Agile Estimating and Planning* |
| 5 | **Iteration / sprint planning** | Choose items for a time-box toward a sprint goal; the selection plus its plan is the sprint backlog. Flow teams skip time-boxes and pull continuously. | Scrum Guide 2020; Kanban Guide (ProKanban); Anderson, *Kanban* |
| 6 | **Execution** | A board visualising the workflow; work in progress limited; flow measured (cycle time, cumulative flow). | Kanban Guide; Anderson; Reinertsen, *Principles of Product Development Flow* |
| 7 | **Review** | The increment is inspected against the Definition of Done; the process is inspected in a retrospective. | Scrum Guide 2020 |

SDD (sdd-kit-2) is one variant of steps 5–7: the unit is one **sprint card** (≤2 files, one concept, with signal, artifact and observation contracts); the agent executes and returns a signal report; the Architect grades; the diary records the lesson. There is no time-box; a card's status is its progress.

---

## 2. How the main tools implement it

### 2.1 Jira (Atlassian)

- **Hierarchy:** Epic → Story/Task/Bug → Sub-task; Plans (formerly Advanced Roadmaps, Premium) adds levels above Epic (e.g. Initiative).
- **Container vs view:** the project (space) holds issues; a **board** is a view defined by a JQL filter, across one or many projects ("the space is the container; the board is the view").
- **Board types:** Scrum (backlog + active sprint, sprint planning, burndown) and Kanban (continuous flow, WIP limits, sub-filter, hiding completed work).
- **Backlog:** drag-to-rank; assign to sprints, epics, versions.
- **Roadmap:** Timeline — epics and children on dates within one project; Plans — cross-project timeline with dependencies, capacity, scenarios; sources are boards, projects or filters.
- **Estimation:** story points or time; velocity and sprint reports.
- **Other:** workflows with configurable statuses and transitions, custom fields and issue types, JQL search and saved filters, quick filters and swimlanes, versions/releases, components, dependencies ("blocks"), automation rules, dashboards, Confluence for documents (requirements, roadmap prose), Jira Product Discovery for ideas.

### 2.2 Azure Boards (Microsoft)

- **Hierarchy:** Epic → Feature → Requirement (User Story / PBI / Issue / Requirement by process) → Task; bugs as requirements or as tasks.
- **Backlogs:** product backlog (ranked, flat list) and portfolio backlogs (Features, Epics), each with its own board; one board per backlog level per team.
- **Sprints:** iterations with team capacity, sprint backlog and taskboard, burndown; velocity and forecasting from estimates.
- **Kanban:** WIP limits, cumulative flow diagram.
- **Cross-team:** Delivery Plans (calendar of team backlogs with dependencies); queries; dashboards; Power BI.
- **Estimates:** Story Points (Agile), Effort (Scrum).

### 2.3 Linear

- **Structure:** Initiatives → Projects (with milestones; the roadmap items) → Issues; Cycles are time-boxed sprints that roll unfinished work forward.
- **Intake:** Triage inbox for new issues (accept, merge, decline).
- **Planning docs:** project documents and PRDs live beside the work.
- **Other:** estimates, priorities, labels, views, Git integration (PR moves status), automations; agents as workspace members that can be assigned issues.

### 2.4 GitHub Projects

- **Structure:** issues with issue types and sub-issues (hierarchy), milestones, dependencies.
- **One dataset, three layouts:** table (spreadsheet: group, sort, filter, hide fields), board (columns from any single-select or iteration field), roadmap (timeline from date or iteration fields).
- **Fields:** custom text, number, date, iteration (with breaks), single select; sums per column or group.
- **Other:** saved views, charts/insights, templates, workflows (auto-add, status on close), linked pull requests.

### 2.5 Shape Up (Basecamp) — a method, for contrast

Six-week cycles; shaped **pitches** instead of a backlog; a betting table chooses pitches; scopes and hill charts replace estimates and burndown. Shows that time-boxing, estimating and backlogs are choices, not universals.

---

## 3. The capability inventory

| Capability | Jira | Azure | Linear | GitHub | Ours (sheet v8, turn 25) |
|---|---|---|---|---|---|
| Roadmap prose (goal, scope, risks) | Confluence / Product Discovery | wiki | project docs, PRDs | issue body | **drawn** — ROADMAP.md (25a) |
| Roadmap timeline (dates) | Timeline, Plans | Delivery Plans | Roadmap | roadmap layout | **missing** — no dates yet |
| Requirements with traceability | Confluence + links | Requirement type, links | docs | issues | **drawn** — REQUIREMENTS.md, source + existing code (25b) |
| Hierarchy / breakdown | Epic → Story → Sub-task | Epic → Feature → Story → Task | Initiative → Project → Issue | type + sub-issues | **drawn** — epic → work item (25c) |
| Estimates | points / time | points / effort | estimates | number field | **drawn** — points (25d) |
| Velocity / forecast | reports | velocity, forecast | cycle analytics | charts | **missing** |
| Backlog ranking | drag-rank | ranked backlog | priority + order | sort | **missing** — order is by dependency only |
| Time-box (sprint / cycle) | sprints | iterations + capacity | cycles | iteration field | **out** — the kit's sprint is one card (optional grouping later) |
| Execution unit | issue | work item | issue | issue | **drawn** — sprint card (25e) |
| Board | Scrum / Kanban | per backlog level | board view | board layout | **drawn** — status columns (25f) |
| Swimlanes / group-by | swimlanes | — | grouping | group by field | **missing** — group by epic |
| WIP limits | Kanban | Kanban | — | — | **missing** |
| Flow metrics (cycle time, CFD) | control chart, CFD | CFD | cycle time | charts | **missing** |
| Burndown | sprint burndown | burndown | cycle progress | charts | **missing** (points done shown only) |
| Dependencies | blocks links | predecessor links | relations | dependencies | **drawn** — "after" / depends_on |
| Releases / milestones | versions | — | milestones | milestones | **missing** |
| Search / saved filters | JQL, filters | queries | views, search | filters, views | **missing** |
| Table layout | list view | backlog grid | list | table | **partial** — steps 2–5 are tables |
| Intake / triage | — | — | Triage | — | **missing** |
| Assignment | assignee | assigned to | assignee (incl. agents) | assignees | **missing** — who builds: a session or a person |
| Comments / activity | comments, history | discussion | comments | timeline | **partial** — file history; no comments |
| Automation from code | rules, dev panel | rules, links | PR → status | workflows | **drawn differently** — build runs (K332) |
| Review / done | resolution, DoD | states | done | closed | **out of UI** — kit grading, signal report |
| Retrospective | — | — | — | — | **out of UI** — KIT_DIARY.md |
| External sync | — | — | importers | — | **drawn** — Jira mirror (25g) |

---

## 4. What this says for our design

1. **Our six steps are the standard sequence** (§1). They need no new vocabulary; use the standard words: roadmap, requirements, breakdown (work breakdown), estimates, sprint card, board.
2. **The board is a view over cards**, as in every tool (Jira's filter, GitHub's layouts). Its scope is a plan; group-by epic is the expected swimlane.
3. **One dataset, several layouts** (GitHub's model) fits files best: the breakdown can be shown as a table (25c/25d), as a board (25f) or as a timeline once items carry dates.
4. **Missing and expected by anyone who has used these tools,** in order of how universal they are:
   - backlog ranking (an explicit order beyond dependencies);
   - group-by epic on the board, and WIP limits;
   - search and saved filters across cards;
   - assignment (a session, a person);
   - flow and progress charts: burndown against the estimate, cycle time, cumulative flow;
   - releases or milestones;
   - a roadmap timeline (dates on epics);
   - intake / triage for incoming work.
5. **Deliberately different:** time-boxes are optional (the kit's unit is the card); review and retrospective stay in the kit's files, outside the UI.

---

## References

- Anderson, D. J. (2010). *Kanban: Successful Evolutionary Change for Your Technology Business.* Blue Hole Press.
- Cagan, M. (2017). *Inspired: How to Create Tech Products Customers Love* (2nd ed.). Wiley.
- Cohn, M. (2004). *User Stories Applied.* Addison-Wesley.
- Cohn, M. (2005). *Agile Estimating and Planning.* Prentice Hall.
- Patton, J. (2014). *User Story Mapping.* O'Reilly.
- Project Management Institute (2021). *A Guide to the Project Management Body of Knowledge (PMBOK Guide)*, 7th ed.
- ProKanban. *The Kanban Guide.*
- Reinertsen, D. G. (2009). *The Principles of Product Development Flow.* Celeritas.
- Schwaber, K., & Sutherland, J. (2020). *The Scrum Guide.*
- Singer, R. (2019). *Shape Up.* Basecamp.
- Wiegers, K., & Beatty, J. (2013). *Software Requirements* (3rd ed.). Microsoft Press.
- Vendor documentation: Atlassian (Jira boards, filters, Timeline, Plans); Microsoft Learn (Azure Boards backlogs, work item types, sprints, delivery plans); Linear; GitHub Docs (Projects layouts, fields, sub-issues).
