# PLANNING THROUGH JIRA — research (2026-11-05)

*Research for sheet turn 27. A second planning option beside turn 25's file-based planning: Jira is the system of record. The session creates and arranges the Jira work (epics, stories, sprints, links, attachments) with tools; substrate mirrors the parts of Jira state that are useful while directing it; anything detailed is done in Jira itself. Facts about Jira and its servers are from Atlassian's documentation and the server projects named; facts about substrate are from its source as of today.*

---

## 1. The model

- **Jira holds the plan.** Projects (Jira now calls them "spaces"), work items, epics, sprints, boards and versions live in Jira. substrate keeps no copy of record.
- **The session does the Jira work.** It creates epics and stories, sets parents, story points and assignees, creates and fills sprints, links items, attaches sprint cards and links branches. This is the cockpit principle (D90–D93): you ask, the model's Jira tools run, and the planning view shows the result.
- **substrate mirrors a useful subset** of that state, read through the same tools, and refreshes after every write.
- **Detail goes to Jira.** Comment threads, workflow and screen configuration, permissions, dashboards and bulk edits are opened in Jira ("open in Jira ↗"). substrate does not rebuild Jira's editor.
- **It is an option, not a replacement.** Turn 25 (planning in files) stays. A project picks files, Jira, or both (D99: options are added, never forced).

---

## 2. How the session reaches Jira

### 2.1 Servers

| Route | What it is | Covers | Auth |
|---|---|---|---|
| **Atlassian MCP server** (official; also called the Rovo MCP Server) | Atlassian-hosted remote MCP server, v2 | Jira Cloud (also Confluence, Bitbucket and others) | OAuth 2.1 or API token |
| **mcp-atlassian** (community, sooperset) | MIT-licensed local MCP server, on PyPI | Jira Cloud and Server/Data Center 8.14+ | API token, PAT, OAuth 2.0 |
| **Jira REST API directly** | platform API v3 + Jira Software agile API 1.0 | everything | API token or OAuth 2.0 |

The official server is preferred for Cloud. The community server covers Data Center. Direct REST is the fallback.

### 2.2 The official server's Jira tools (v2)

Tools sit in permission groups that an organisation admin grants or revokes. A small "Primary" set is visible at connection time, and the rest are found on demand through `discover` and run through `executeRead`, `executeWrite` or `executeDestructive`.

- **read_jira:** `getJiraIssue`, `listJiraProjects`, `listJiraProjectIssueTypesMetadata`, `getJiraIssueTypeMetaWithFields`, `listJiraIssueTransitions`, `listJiraIssueLinkTypes`, `listJiraIssueRemoteIssueLinks`, `listJiraIssueComments`, `listJiraIssueChangelogs`, `listJiraStatuses`, `getJiraProjectVersions`, `listJiraBoards`, `getJiraBoardConfig` (filter, columns, each column's statuses), `getJiraBoardIssueData` (board, backlog or both), `getJiraBoardSprintData` (board plus its sprints, active by default), `listJiraBoardSprints`, `listJiraFilters`, `lookupJiraAccountId`, `listJiraIssueAssignableUsers`, `downloadJiraIssueAttachment`, and others.
- **write_jira:**
  - `createJiraIssue`, `editJiraIssue`, `addOrEditJiraIssueComment`;
  - `transitionJiraIssue` (a new status, and/or assign to a sprint or the backlog);
  - `manageJiraSprint` (create, populate, start, update or close a sprint);
  - `createJiraIssueLink`, `createJiraIssueRemoteIssueLink` (a web link to a Confluence page or external URL);
  - `uploadAttachmentToJiraIssue`;
  - `manageJiraProjectVersion`, `createJiraBoard`, `editJiraEntityProperty`, `convertJiraIssueHierarchy`.
- **search_jira:** `searchJiraIssuesUsingJql`.
- **delete_jira** and **manage_jira** (create project, workflows, screens) are off by default and need an admin to enable them.

### 2.3 The same operations over REST

- **Sprints:** `POST /rest/agile/1.0/sprint` creates a future sprint; name and origin board are required, start and end dates optional.
- **Sprint contents:** `POST /rest/agile/1.0/sprint/{id}/issue` moves work items into a sprint. Use this rather than setting the Sprint custom field.
- **Rank:** `PUT /rest/agile/1.0/issue/rank` ranks at most 50 items per call.
- **Attachments:** `POST /rest/api/3/issue/{key}/attachments` takes multipart form data and needs the header `X-Atlassian-Token: no-check`.

---

## 3. What substrate can do today (from its source)

- **substrate is an MCP *server*, not yet an MCP *client*.**
  - `topologies/session/mcp_channel.py` (K284, K286) exposes the session's own tools to harness drivers over MCP.
  - Calls arriving that way are recorded as substrate's own `ToolCall` with `origin = mcp`.
- **Harness drivers already call third-party MCP servers, and substrate records those calls.**
  - `adapters/harness_streams.py` parses Codex's `mcp_tool_call` items into a tool named `server.tool` with its arguments and result.
  - It parses Cursor's `mcpToolCall` items into `server-tool`.
  - So a session driven by Claude Code, Codex or cursor-agent with the Atlassian server in its own MCP config already shows every Jira call as a tool row in the stream. Claude Code's equivalent naming is `mcp__<server>__<tool>`.
- **Native drivers have no route yet.** A session on a model called directly (for example kimi-k2 over its API, or Ollama) cannot reach an external MCP server.
  - `adapters/__init__.py` names "an MCP tool bridge" as a planned adapter; it is not built.
  - This is the one kernel card this design implies: **an MCP client bridge** that registers an external server's tools as session tools, so their calls and results are ordinary `ToolCall` / `ToolResult` events.

---

## 4. What substrate mirrors, and what it leaves to Jira

| Mirrored (shown in substrate) | Read with | Why |
|---|---|---|
| project, board, board columns and their statuses | `listJiraBoards`, `getJiraBoardConfig` | to draw the board as Jira draws it |
| sprints: name, goal, state, dates | `listJiraBoardSprints`, `getJiraBoardSprintData` | the frame of the plan |
| work items on the board and backlog: key, type, summary, status, assignee, story points, parent epic, sprint, rank | `getJiraBoardIssueData`, `searchJiraIssuesUsingJql` | what the session is arranging |
| epics and their children | JQL `parent = …` | rollup |
| links and remote links (branches, sprint cards) | `listJiraIssueRemoteIssueLinks` | the tie to code and cards |
| attachments: name only | issue fields | to show a card is attached |
| recent changes by people in Jira | `listJiraIssueChangelogs` | to tell the session what moved without it |

| Left to Jira (open in Jira ↗) | Why |
|---|---|
| description and comment editing, comment threads | Jira's editor exists; rebuilding it adds nothing |
| workflow, screens, fields, permissions, automation rules | admin work; `manage_jira` is off by default |
| dashboards, reports, Plans/timeline | Jira's own views |
| bulk edit, imports | Jira's own tools |

**Freshness.**
- Jira webhooks exist: issue and sprint events, a JQL filter, and dynamic registration by OAuth 2.0 or Connect apps. They need a public URL, and dynamic webhooks expire after 30 days unless refreshed, so a desktop app cannot receive them without a relay.
- **The mirror therefore refreshes on open, after every Jira write the session makes, and on a short poll while the planning view is visible.** It shows the time of the last refresh.
- Changes made by people in Jira since the session last looked are listed from the changelog.

---

## 5. Sprint cards and Jira

- **A sprint card stays a file** (sdd-kit-2): scope, context files, contracts.
- **The session attaches it** to its Jira story with `uploadAttachmentToJiraIssue`, and writes the story key into the card's frontmatter (`jira: CRUMB-145`), so each side points at the other.
- **Building from a story** uses the card: the build tool (K332) runs `build(card_file=…)` on its own branch. The session then links the branch to the story (`createJiraIssueRemoteIssueLink`) and moves the story (`transitionJiraIssue`).
- **The kit's sprint and Jira's sprint are different things.** A kit "sprint" is one card, i.e. one Jira story; a Jira sprint is a time-box that groups several stories. Here they coexist: the session plans Jira sprints, and each story in one may carry a card.

---

## 6. Safety

- **Permissions are Jira's.** The tools run with the signed-in user's Jira permissions; admins decide which permission groups exist.
- **Writes are visible.** Every write appears in the stream as a tool row with its arguments and result.
- **Destructive operations are off** unless an admin enables `delete_jira`; the design never assumes them.
- **Atlassian's guidance:** use least privilege and review high-impact changes before confirming. Closing a sprint and moving many items are shown in the session's reply before they run, when the session is set to ask first.

---

## 7. Kernel and app work implied

1. **Kernel — MCP client bridge** (adapters): external MCP servers as session tools for native drivers; per-server allow-list; calls recorded as ordinary tool events.
2. **App — integrations setting:** choose a server, sign in, choose project and board; show which permission groups are granted.
3. **App — planning source switch:** files · Jira · both.
4. **App — the mirror:** read tools on open, after each write, and on a poll while visible; the changelog list.
5. **Card frontmatter:** a `jira:` field (with the PLANNING-TOOLS §5 fields).

---

## Sources

- Atlassian Support, *Supported tools* (Atlassian MCP server, v2): permission groups, tool lists, Primary tools, discovery and execute pathways, defaults for delete and manage groups.
- Atlassian Developer, *Jira Software Cloud REST API — Sprint* (create sprint; move issues to sprint and rank).
- Jira Software REST reference (rank issues: at most 50 per call; create sprint: name and origin board required).
- Atlassian Developer, *Jira Cloud platform REST API — Issue attachments*; Atlassian Support KB, adding attachments via REST (`X-Atlassian-Token: no-check`).
- Atlassian Developer, *Webhooks* (issue and sprint events; dynamic registration by Connect and OAuth 2.0 apps); guides on dynamic webhook expiry (30 days) and signing.
- sooperset/mcp-atlassian (GitHub, PyPI): Cloud and Server/Data Center 8.14+, tool reference.
- substrate source: `topologies/session/mcp_channel.py`, `topologies/session/__init__.py` (K284, K286), `adapters/harness_streams.py`, `adapters/__init__.py`, `topologies/tool_loop/kinds.py`.
