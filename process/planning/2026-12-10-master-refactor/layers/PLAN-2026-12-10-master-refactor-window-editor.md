# PLAN — master refactor, layer 5b: the window and the editor

*2026-12-10. One of the layer plans under `PLAN-2026-12-10-master-refactor.md`, bound by its goal,
principles, layers, nouns and section 6 rulings. Scope: `../coverage/reading/part-window-editor-1.txt`, 211 files.
This plan replaces the earlier draft of the same name, which rested on signature reads.*

**Read in full: 211 of 211 files.** Every file was read with Read, end to end. `web/app/App.tsx`
(1,383 lines) exceeded the tool's single-call cap even with `allow_large`, so it was read in two
calls, lines 1–740 and 741–1384; both halves were read whole. Beside the part, the master plan and
the earlier draft were read in full. Two greps added evidence for section 4: product callers of the
whole-record View functions, and every `method: "PUT"` site.

Line numbers below cite the files as they stand on branch `modular-refactor` at this date. Paths
in sections 1, 4 and 5 are under `substrate-ui/web/`; paths in section 3 are as listed.

## 0. What the full read changed

The draft's shape (window, editor, views) holds, with six changes, each forced by an import the
draft did not read:

1. **A fourth folder, `surface/`, below `views/`.** The editor draws the pane's input bar, find bar,
   bar line, task rows and transcript (`editor/EditorView.tsx:13-16, 208, 219-228`). The transcript
   reads viewer settings (`reveal/transcript/reveal_text.ts:5`, `ThinkingCard.tsx:11`). The editor
   opens the context menu (`editor/FileTree.tsx:34`, `Tab.tsx:9`, `Search.tsx:29`) and splits groups
   with the pane grid's geometry (`derive/editor_groups.ts:9`). The stream View reads find
   (`StreamLens.tsx:23, 173`). The draft put these in `window/` and then allowed `views/` and
   `editor/` to import `window/` by exception. Under the master's chain (window → editor → views),
   they belong to none of the three. They are the surface's shared state and primitives.
2. **The sign-in terminal is drawn inside the transcript.** `Row.tsx:21, 131-132` renders
   `AuthPromptCard` for an `AuthPrompt` row, and `ToolText.tsx:14, 70-78` draws tool output through
   the same `AnsiTerminal`. Both go to `views/`, not `window/sign_in/` as the draft had it.
3. **Five PUT sites, not three.** `editor/centre/use_save.ts:31`, `editor/buffers.ts:124`,
   `editor/save_for_send.ts:38`, `editor/Search.tsx:157` and `editor/Search.tsx:173`. The two in
   `Search.tsx` send no `encoding`, do not bump `WRITES`, and leave `DISK` and `SHAS` stale.
4. **19 specs in this part test other layers.** `build_commits.spec.ts` tests
   `electron/build_commits.ts` (line 13). `invariants.spec.ts` tests `electron/invariants.ts`
   (line 18). `sdd_send_loss.spec.ts` tests `vm/instrumentation/sdd.ts` (line 32). `before_turn.spec.ts`
   tests `vm/controller/turns.ts` `setBeforeTurn` and `SessionController.sendTurn` (lines 11-12), not
   the editor's save. In all, 16 of the 32 `reveal/__tests__` specs test `web/vm/` code alone,
   and `turn_state.spec.ts` tests both layers (section 2).
5. **`widgets.ts` has no product caller.** Only its spec imports it (grep, section 4 card W10).
6. **The whole-record View functions are test oracles.** `activityFiles`, `followItems`,
   `fileActivity`, `fileHistory`, `fileAuthors`, `fileHistoryState`, `streamRows`, `streamSpans`,
   `lensRows`, `sideAxis`, `segBox`, `laneCells` and `eventTimes` have no product caller; the folds
   (`*_fold.ts`, `stream_index.ts`) name them in comments only. They stay with their View as its
   specification, and the specs keep calling them.

## 1. The target

Layers, top to bottom; each imports only those below it:

| Folder | What it is | May import |
|---|---|---|
| `window/` | the window: its one state, the pane tree, Bindings, the chrome, the pages, boot | `editor/`, `views/`, `surface/`, `controller` |
| `editor/` | the editor: Documents, groups, tabs, CodeMirror, the editor's areas | `views/`, `surface/`, `controller`, `codemirror` |
| `views/` | the Views a pane draws of a RunRecord: transcript, stream, language, structure, scene, input and output, activity, follow, file history, bar line | `surface/`, `controller`, `codemirror` (highlight only) |
| `surface/` | state and primitives every surface folder reads: the store, viewer settings, appearance, tiling, the reader of a pane's `PaneView`, find, the context menu, the Input draft, the menu command channel | `controller` |

`controller` means `web/controller/index.ts` and nothing else under `web/controller/`: the
controller plan's check 1 (`window-reads-controller-through-index`) forbids every other path, and
`index.ts` exports `RunController`, `PaneRegistry`, `PaneView`, `SlashCommands` (the slash menu's
table) and `Input.setBeforeSend` (the save before a send) among the types a pane reads (controller
plan, section 2, `index.ts` row). The modules below the controller are named by their folder under
`web/`: `vocabulary/` (`signals.gen`, `envelope_kinds.gen`, `controls.gen`,
`language_measures.gen`), `instrumentation/signal_emitter`, `transport/daemon_requests`,
`display_settings/` (`tool_view`, `tool_output_mode`) and `workspace/file_changes`; a cell that
says `controller` may also import these. `Surface` (the three pages) goes to `window/open_view.ts`
and `GraphMode`, `RevealLevel` and `GraphDirection` to `views/meta_state.ts`, the modules that read
them today (`derive/open_view.ts`, `state/meta.ts`; controller plan, `kinds.ts` row).
`codemirror` means `@codemirror/*`, `@lezer/*`, `@replit/codemirror-vim`.

"Writes" names the state the module alone writes; "none" means a pure function of its arguments.
Estimated lines are at 100 columns after Prettier, from today's source: roughly 1.3 times today's
count for files whose lines run past 150 characters, the same count otherwise. The factor is
unchecked: `editor/Search.tsx` has 87 of 279 lines over 100 columns, `Dialogs.tsx` 63 of 250 and
`editor/EditorView.tsx` 83 of 283, and Prettier breaks one long JSX line into several. Their
estimates (380, 400, 370) are replaced by the line counts the stage-1 Prettier commit produces;
a file that comes out over 450 is split in its move card, by noun.

### 1.1 surface/

| Path | Noun | Decision hidden | Writes | Imports | Est. lines |
|---|---|---|---|---|---|
| `surface/store.ts` | Store | how a piece of state notifies React (`useSyncExternalStore`) | none | nothing | 40 |
| `surface/viewer_settings.ts` | ViewerSettings | the viewer's preferences, their checks and their `localStorage` form | settings store; key `substrate-ui.settings` | `store`, `appearance/*`, `display_settings/tool_view` | 230 |
| `surface/appearance/look.ts` | Look | the two looks and their CSS variables | none | `appearance/terminal_typography` | 90 |
| `surface/appearance/terminal_typography.ts` | TerminalTypography | the nine typography parameters as CSS variables | none | nothing | 135 |
| `surface/tiling.ts` | Tiling | grid geometry: split, close, drag a gutter, track lists (shared by panes and editor groups) | none | nothing | 95 |
| `surface/use_pane_view.ts` | PaneView reader | reading one pane's `PaneView`, tear-free, from the registry (`usePaneView(paneId)`) | none | `controller` | 105 |
| `surface/menu_commands.ts` | MenuCommand | the menu's commands, held until a listener exists | the channel | nothing | 35 |
| `surface/control_notes.ts` | ControlNotes | the one-line notes beside each control's choices | none | `vocabulary/controls.gen` | 45 |
| `surface/find.ts` | Find | find's open flag, query, scope and stream match count | find store | `store`, `controller` | 65 |
| `surface/FindBar.tsx` | — | find's bar markup | none | `find`, `use_pane_view` | 45 |
| `surface/context_menu.ts` | ContextMenu | the in-page menu, its focus return and keys | menu store | `store`, `controller` | 90 |
| `surface/input/input_draft.ts` | InputDraft | a pane's unsent Input: text, chips, history, slash selection, and its keys | input store | `store`, `input/slash_menu`, `control_notes`, `controller` | 200 |
| `surface/input/slash_menu.ts` | SlashMenu | slash rows, hint and Tab completion | none | `controller` | 85 |
| `surface/input/attachment_chips.ts` | AttachmentChip | a file, folder or line as a chip; the drag type | none (calls `input_draft`) | `input/input_draft`, `context_menu`, `controller` | 55 |
| `surface/input/InputBar.tsx` | — | the input bar's markup | none | `input/*`, `control_notes`, `use_pane_view` | 95 |

### 1.2 views/

| Path | Noun | Decision hidden | Writes | Imports | Est. lines |
|---|---|---|---|---|---|
| `views/event_time.ts` | EventTime View | when each Event happened, from the record's clock | its fold's map | `vocabulary/envelope_kinds.gen` | 115 |
| `views/markdown.ts` | Markdown | the chat-Markdown block and inline grammar | none | nothing | 270 |
| `views/scroll_follow.ts` | ScrollFollow | "at the bottom" (24 px) and follow-the-bottom for a scroller | per-scroller follow flags | nothing | 55 |
| `views/ansi_terminal.ts` | AnsiTerminal | the CSI subset login flows and tool output emit, as a grid | its grid | nothing | 275 |
| `views/workspace_calls.ts` | WorkspaceCalls | what a recorded call says about workspace files: path relative to the Workspace, file tools, a read's text, FileWritten view names | none | `workspace/file_changes`, `controller` | 75 |
| `views/line_diff.ts` | LineDiff | the line diff of two texts, as counts and as git -U0 hunks; the `Hunk` type | none | nothing | 80 |
| `views/record_index_view.ts` | RecordIndex View | turn of a seq, result of a call, kept as the record grows | its index (WeakMap by array) | `controller` | 120 |
| `views/activity_view.ts` | Activity View | every Workspace file a RunRecord's calls touched, newest first | its fold | `workspace_calls`, `record_index_view`, `controller` | 175 |
| `views/follow_view.ts` | Follow View | file-editing calls after a seq and their results | its fold | `workspace_calls`, `record_index_view`, `controller` | 150 |
| `views/file_activity_view.ts` | FileActivity View | one file's ACTIVITY rows | none | `workspace_calls`, `line_diff`, `controller` | 110 |
| `views/file_history_view.ts` | FileHistory View | one file's HISTORY, authors and steps, kept as the record grows | its fold | `workspace_calls`, `line_diff`, `file_activity_view`, `record_index_view`, `controller` | 360 |
| `views/stream_rows.ts` | StreamRow View | an Event as a stream row: kind, producer label, gist, colour, plumbing | none | `vocabulary/envelope_kinds.gen` | 170 |
| `views/stream_lanes.ts` | StreamLanes View | the three lifelines' spans, lanes, connectors, side lanes, lens rows | none | `stream_rows`, `event_time`, `vocabulary/envelope_kinds.gen` | 260 |
| `views/stream_index_view.ts` | StreamIndex View | stream rows and spans kept as the record grows | its index (WeakMap by array) | `stream_rows`, `stream_lanes`, `event_time` | 345 |
| `views/language_series.ts` | LanguageSeries | the kernel's language view read as series by turn, and the language View's number formats | none | `controller` | 200 |
| `views/language_view.ts` | Language View | the series laid out as lanes, rows, curves and readout (`LanguageCell`, `LanguageRow`, `LanguageLane`, `LanguageLayout`) | none | `language_series`, `controller` | 330 |
| `views/language_keys.ts` | LanguageKeys | the selected turn of a seq, and the language View's arrow keys | none | `vocabulary/envelope_kinds.gen` | 40 |
| `views/language_view_state.ts` | LanguageViewState | the language View's stream, view and lane | language store | `surface/store`, `language_series`, `controller` | 60 |
| `views/structure_view.ts` | Structure View | the topology graph as sections | none | `controller` | 90 |
| `views/scene_view.ts` | Scene View | the latest 2-D grid on the record | none | `stream_rows` (type) | 45 |
| `views/input_output_view.ts` | InputOutput View | input and output documents in seq order | none | `vocabulary/envelope_kinds.gen` | 35 |
| `views/meta_state.ts` | MetaState | meta's open View, direction, level, selected seq, split | meta store | `surface/store`, `controller` | 110 |
| `views/session_bar_line.ts` | SessionBarLine View | the live turn line and the settings tail | its scan cache (WeakMap) | `event_time`, `language_view`, `controller` | 195 |
| `views/MetaView.tsx` | — | meta's column markup and its two scrollers' sync | component state | `views/*`, `surface/find` | 125 |
| `views/StreamView.tsx` | — | the windowed stream rows and the inspector | component state | `stream_*`, `meta_state`, `scroll_follow`, `surface/find` | 300 |
| `views/StreamSideGraph.tsx` | — | the side graph's lanes | none | `stream_index_view`, `meta_state`, `scroll_follow` | 95 |
| `views/LanguageView.tsx` | — | the language View's markup and its switch | none | `language_*`, `meta_state`, `surface/use_pane_view` | 150 |
| `views/StructureView.tsx`, `views/SceneView.tsx`, `views/InputOutputView.tsx` | — | each View's markup | none | its View, `surface/use_pane_view` | 115, 30, 30 |
| `views/SessionBarLine.tsx` | — | the bar line's markup and its clock | component state | `session_bar_line`, `surface/use_pane_view` | 95 |
| `views/BackgroundTaskRows.tsx` | — | a RunRecord's running background tasks and their stop link | none | `event_time`, `surface/use_pane_view`, `controller` | 30 |
| `views/transcript/TranscriptView.tsx` | Transcript View | windowing one pane's transcript rows | component refs; height cache by pane | `transcript/*`, `surface/use_pane_view`, `scroll_follow` | 285 |
| `views/transcript/transcript_row_index.ts` | TranscriptRowIndex | drawn rows and their heights as a Fenwick tree | its index | `controller` | 195 |
| `views/transcript/text_reveal.ts` | TextReveal | the reveal cursor under each policy, per pane | per-pane cursor and flow maps | `surface/viewer_settings`, `controller` | 255 |
| `views/transcript/use_scroll_anchor.ts` | ScrollAnchor | the transcript's one scroll owner | saved place by pane and view | `scroll_follow`, `controller` | 360 |
| `views/transcript/tool_text_format.ts` | ToolTextFormat | which format a call's arguments and output are in | none | nothing | 270 |
| `views/transcript/ToolCard.tsx` | — | a tool card's header, its open state and summary; the tool view and output-mode settings as hooks (from `useToolView.ts`, `useToolOutputMode.ts`) | open flags by call | `transcript/*`, `controller` | 230 |
| `views/transcript/ToolCardBody.tsx` | — | a tool card's body in its three presentations | none | `transcript/*` | 240 |
| `views/transcript/TranscriptRow.tsx`, `ModelReply.tsx`, `ThinkingCard.tsx`, `ToolText.tsx`, `ProgressStream.tsx` | — | one row kind's markup each; `ThinkingCard` holds a thinking row's override (from `thinking_open.ts`) | component state; `ToolText` its parse cache | `transcript/*`, `markdown`, `ansi_terminal`, `codemirror` | 185, 165, 75, 300, 45 |
| `views/transcript/SignInTerminal.tsx` | SignInTerminal | a CLI's login command drawn live in its row | component state | `ansi_terminal`, `controller` | 255 |
| `views/transcript/sent_attachments.ts` | SentAttachment | an attachment sent by reference | none | `controller` | 25 |

### 1.3 editor/

| Path | Noun | Decision hidden | Writes | Imports | Est. lines |
|---|---|---|---|---|---|
| `editor/document.ts` | Document | one open file: disk text, sha, encoding, line end, base, diff, writes in flight, kept state; and the one save (PUT with base sha, codec, line end; 409 as conflict) | the Document's fields | `views/line_diff`, `transport/daemon_requests`, `codemirror` (types) | 230 |
| `editor/document_registry.ts` | DocumentRegistry | Documents by Workspace and path; mounted buffer handles; the unsaved set | the registry map | `document`, `editor_pane_state` | 130 |
| `editor/save_before_turn.ts` | SaveBeforeTurn | saving a RunRecord's unsaved Documents before an Input is sent | none (calls `Document.save`) | `document_registry`, `controller` | 60 |
| `editor/editor_pane_state.ts` | EditorPaneState | one pane's editor fields: columns, dock, swap, focus, left tab, right column, search and find specs, recent, counters | per-pane store; `globalThis.__substrateEditor` (gates) | `surface/store`, `views/line_diff` (type) | 200 |
| `editor/editor_groups.ts` | EditorGroups | a pane's groups on the shared tiling, at most three across and three down, and each group's own fields | per-pane group layout and group stores | `surface/store`, `surface/tiling`, `editor_pane_state` | 200 |
| `editor/editor_drawn.ts` | EditorDrawn | what the editor's areas report for EDITOR_DRAWN and the pixel anchor | drawn-counts store | `surface/store`, `instrumentation/pixel_anchor` | 50 |
| `editor/focused_group.ts` | FocusedGroup | which group takes save, undo, find and the menu's commands | the focused hooks | `editor_pane_state`, `surface/menu_commands`, `controller` | 70 |
| `editor/tabs.ts` | Tabs | open, close, split, move a tab; Markdown rendered | via `editor_groups` | `editor_groups`, `document_registry`, `controller` | 90 |
| `editor/editor_layout.ts` | EditorLayout | fold, dock, swap, the meta pane, focus | via `editor_pane_state` | `editor_pane_state`, `views/meta_state`, `views/scroll_follow`, `controller` | 90 |
| `editor/column_sizes.ts` | ColumnSizes | column widths in `localStorage`, clamped | key `substrate.editor.sizes.code` | nothing | 50 |
| `editor/link_follow.ts` | LinkFollow | following a link: external, file, heading | none | `markdown_links`, `tabs`, `controller` | 65 |
| `editor/markdown_links.ts` | MarkdownLinks | link at a column, kind, heading slug, resolution | none | nothing | 85 |
| `editor/selection_chip.ts` | — | the code's selection as a chip | none | `focused_group`, `surface/input/attachment_chips` | 40 |
| `editor/bytes_rows.ts` | BytesRows | a file's bytes as hex, binary, octal or text rows; typing a digit | none | nothing | 70 |
| `editor/search_rows.ts` | SearchRows | workspace search results as rows | none | nothing | 45 |
| `editor/quick_open_match.ts` | QuickOpenMatch | quick open's ranking | none | nothing | 45 |
| `editor/tree_find.ts` | TreeFind | the tree's find by name | none | nothing | 65 |
| `editor/status_line_text.ts` | StatusLineText | the mode label, base text and `vs base` counts | none | `views/line_diff` | 35 |
| `editor/instrumentation/pixel_anchor.ts` | PixelAnchor | EDITOR_DRAWN painted as three rows of cells | none | nothing | 230 |
| `editor/codemirror/change_marks.ts`, `find.ts`, `follow_marks.ts`, `outline.ts`, `preserve_case.ts` | — | one CodeMirror extension or helper each | CodeMirror state fields | `codemirror`, `views/line_diff` | 60, 75, 45, 45, 30 |
| `editor/codemirror/code_look.ts` | CodeLook | colours, languages, theme, compartments | none | `codemirror`, `surface/appearance/look` | 100 |
| `editor/codemirror/key_bindings.ts` | KeyBindings | standard, vim or nano over a buffer | the vim `:w` and nano cut buffers | `codemirror`, `surface/viewer_settings` (type) | 115 |
| `editor/centre/centre_context.ts`, `centre_extensions.ts`, `use_find.ts`, `use_shown_document.ts`, `use_undo_routing.ts` | — | the centre's shared refs, extensions, find, placing a Document, undo routing | component state | `editor/*`, `codemirror` | 25, 90, 90, 210, 40 |
| `editor/EditorArea.tsx`, `EditorCentre.tsx`, `Tab.tsx`, `FileTree.tsx`, `WorkspaceSearch.tsx`, `QuickOpen.tsx`, `OpenAndActivityTabs.tsx`, `Inspector.tsx`, `InspectorFind.tsx`, `StatusLine.tsx`, `EditFollow.tsx`, `BytesView.tsx`, `LinesView.tsx`, `MarkdownView.tsx` | — | each area's markup | component state | `editor/*`, `views/*`, `surface/*` | 370, 190, 55, 330, 380, 145, 75, 230, 80, 70, 65, 300, 270, 100 |

### 1.4 window/

| Path | Noun | Decision hidden | Writes | Imports | Est. lines |
|---|---|---|---|---|---|
| `window/window_state.ts` | WindowState | the one window store's shape: open view, pane tree, focus, cards, window width, meta split | the window store, through the slice modules only | `surface/store` | 120 |
| `window/pane_tree.ts` | PaneTree | how panes are kept, split, closed and laid out on tiles; the cap on visible tiles | `.panes`, `.focused`, grid weights | `window_state`, `surface/tiling`, `controller` | 200 |
| `window/binding.ts` | Binding | pointing a pane at a RunRecord: one act for picker, records, child, run, menu, deep link; one pane per RunRecord | `.panes[i].binding` | `window_state`, `pane_tree`, `controller` | 180 |
| `window/run_initials/run_initials_form.ts` | RunInitialsForm | an unbound pane's form state and its keys: folder, model, guidance, length, tone, typed path | `.panes[i].initials`, the catalog's open rows | `window_state`, `tree_keys`, `run_initials/*`, `controller` | 330 |
| `window/run_initials/run_initials_view.ts` | — | the form's drawn rows, lines and placeholder | none | `run_initials/*`, `surface/control_notes` | 150 |
| `window/run_initials/workspace_rows.ts` | WorkspaceRows | the workspace column's rows and a pane's shape | none | `tree_keys`, `session_status_look`, `controller` | 155 |
| `window/run_initials/model_rows.ts` | ModelRows | driver labels and the model column | none | `controller` | 95 |
| `window/open_view.ts` | OpenView | which of panes, meta, editor or a page shows, where a page returns, and `/language`'s open tick | `.view`, last tick per pane | `window_state`, `views/meta_state`, `controller` | 100 |
| `window/window_keys.ts` | WindowKeys | which action a key takes, and running it | none | `window_state`, `editor/*`, `views/*`, `surface/*`, `controller` | 290 |
| `window/window_signals.ts` | WindowSignals | when PANE_*, VIEW_CHANGED, EDITOR_* and PAGE_* are written | last-written memos | `window_state`, `editor/editor_drawn`, `views/session_bar_line`, `controller` | 230 |
| `window/session_address.ts` | SessionAddress | the focused RunRecord in the URL, so a reload reopens it | `history` entry, last per pane | `controller` | 30 |
| `window/top_bar.ts` | TopBar | the top bar's fields, cards and rename; the workspace card, a pane's title and driver (from `derive/workspace_card.ts`, App's `paneTitle`) | `.cards`, `.panes[i].rename` | `window_state`, `surface/use_pane_view`, `controller` | 230 |
| `window/dialog_state.ts` | Dialog | one dialog at a time, and which RunRecord an end-session ends | dialog store | `surface/store`, `surface/viewer_settings`, `controller` | 65 |
| `window/first_run.ts` | FirstRun | the first-run rows and the pick | first-run store | `surface/store`, `controller` | 70 |
| `window/tree_keys.ts` | TreeKeys | arrow, Enter and Alt keys over a flat tree | none | nothing | 35 |
| `window/session_status_look.ts` | SessionStatusLook | a session status as label and dot | none | nothing | 20 |
| `window/design_tool_props.ts` | DesignToolProps | the dc-runtime template's tweak props, kept by the 2026-11-05 ruling | none | nothing | 30 |
| `window/boot.ts` | Boot | building the registry, `window.__vm`, the tape, the native bridge, mounting the window | `window.__vm`, `window.__vmTape` | `window/*`, `editor/save_before_turn`, `surface/menu_commands`, `controller` | 165 |
| `window/pages/records_page.ts` | RecordsPage | open workspaces, pages of sessions, lit row, the rows drawn, its keys | records store | `surface/store`, `tree_keys`, `session_status_look`, `binding`, `controller` | 275 |
| `window/pages/studio_page.ts` | StudioPage | the inert topology form and its spec | studio store | `surface/store`, `controller` | 160 |
| `window/Window.tsx` | Window | drawing the window from window state | none | `window/*`, `editor/EditorArea`, `views/*`, `surface/*` | 220 |
| `window/PanesView.tsx`, `RunInitialsForm.tsx`, `TopBar.tsx`, `Footer.tsx` (with the footer's text from `derive/footer.ts`), `Dialogs.tsx`, `ContextMenu.tsx`, `FirstRun.tsx`, `ErrorBoundary.tsx` | — | one area's markup each | component state | their state module, `views/*`, `surface/*` | 90, 110, 95, 80, 400, 60, 75, 50 |
| `window/pages/RecordsPage.tsx`, `AssayPage.tsx`, `StudioPage.tsx` | — | each page's markup | none | its page module, `controller` | 95, 50, 250 (719 today; W13 splits the file) |

**Module count: 138** (surface 15, views 46, editor 45, window 32; each file in a multi-file row
counts once). Today the part holds 139 non-test source files and 72 specs. The count rises because
files that held two owners split (App.tsx into 12 modules, `state/editor.ts` into 3, `buffers.ts`
into 2, `derive/inspector.ts` into 3, `derive/stream.ts` into 2, `language_lens.ts` into 2,
`ToolCard.tsx` into 2), and falls where pairs merge (folds with their walks, `activity` with
`settings_tail`, `follow_bottom` with `scroll_stick`, the two tool-setting hooks) or go (five copy
stores, `app_inputs.ts`, `reveal/transcript/index.ts`, `widgets.ts`).

## 2. The mapping

Kind: **move** (contents moved; rename and import edits only), **merge** (moved into a module that
takes other files too; checked as a move), **split** (moved into several modules by definition;
checked as a move), **rewrite** (a move cannot give the data one owner; its card names specs and
gates), **delete** (reason given), **other layer** (the file is another layer's; it leaves this
plan's scope and that layer's plan maps it).

| Path | Goes to | Kind and reason |
|---|---|---|
| `substrate-ui/web/app/ActivityLine.tsx` | `ActivityLine`, `useClock`, `settingItems` (1-92) → `views/SessionBarLine.tsx`; `TaskRows` (94-108) → `views/BackgroundTaskRows.tsx` | split: both are drawn by `EditorView.tsx:226-227` as well as the panes, so neither can sit in `window/` |
| `substrate-ui/web/app/App.tsx` | `AppPane`, `AppState` (104-178), `newPaneFields` (183-186) → `window/window_state.ts`; `newPane`, `split`, `closePaneNow`, gutters (281-292, 393-405, 639-661, 790-797, 1256-1266) → `window/pane_tree.ts`; `bindPane`, `commitPane`, picker attach, records open, `openRunPanes`, `openSessionPane`, the `onEvent` wiring, `openKey` (297-303, 379-391, 473-479, 604-638, 727-737, 768-778, 331-344) → `window/binding.ts`; guidance, length and tone options and the form's actions and keys (81-102, 219-225, 305-378, 419-602) → `window/run_initials/run_initials_form.ts`; `pickerView` (1143-1232) → `window/run_initials/run_initials_view.ts`; `onKey`, `KEY_TARGET`, `MODIFIER_KEYS`, `REVEAL_RATE_STEP` (193-218, 808-916) → `window/window_keys.ts`; `notePanes`, `notePaneDrawn`, `noteEditor`, `drawnMode`, `TURN_OF_ACTIVITY`, `showsBinding`, `onBoundaryError`, VIEW_CHANGED (188-201, 226-229, 804-806, 962-1112) → `window/window_signals.ts`; the URL update (708-715) → `window/session_address.ts`; the `/language` tick (696-705), `toggleMeta`, `toggleEditor`, `toggleSurface` (1054-1065, 1114-1141) → `window/open_view.ts`; `topBarView`, `noteCards`, card actions, `finishEdit`, `paneTitle` (918-955, 1128-1131, 1268-1291, 1339-1382) → `window/top_bar.ts`; `TWEAK_PROPS`, `AppProps` (135-154) → `window/design_tool_props.ts`; `render` and the mount wiring (663-799, 1294-1337) → `window/Window.tsx`; `publish`, `computeViews`, the snapshot copy, `lastAppInputs` (272-276, 678-707, 933-949, 1234-1255) | rewrite (W1-W8): one class holding eleven owners, a copy of every snapshot (706-707), and five copy stores written after each render (936-948) |
| `substrate-ui/web/app/AssayPage.tsx` | `window/pages/AssayPage.tsx` | move: a page of the window |
| `substrate-ui/web/app/ContextMenu.tsx` | `window/ContextMenu.tsx` | move: drawn once by the window; its state is `surface/context_menu.ts` |
| `substrate-ui/web/app/Dialogs.tsx` | `window/Dialogs.tsx` | move; `endSession` (216-227) takes its RunRecord from the dialog state after window-editor D6; 686 lines, split by W13 |
| `substrate-ui/web/app/ErrorBoundary.tsx` | `window/ErrorBoundary.tsx` | move |
| `substrate-ui/web/app/FindBar.tsx` | `surface/FindBar.tsx` | move: drawn by the panes, meta and the editor's terminal (`EditorView.tsx:219`); reads `surface/use_pane_view` in place of `chrome` and `shell` (23-26) after W2 |
| `substrate-ui/web/app/FirstRun.tsx` | `window/FirstRun.tsx` | move; reads the focused pane's `PaneView` through `surface/use_pane_view` after W2 |
| `substrate-ui/web/app/Footer.tsx` | `window/Footer.tsx` | move; takes the footer's text from `derive/footer.ts` and reads `window_state` after W1 |
| `substrate-ui/web/app/InputBar.tsx` | `surface/input/InputBar.tsx` | move: drawn by the editor's sill and terminal (`EditorView.tsx:208, 228`) |
| `substrate-ui/web/app/IoLens.tsx` | `views/InputOutputView.tsx` | move: a View; "lens" retired; reads the pane's `PaneView` after W2 |
| `substrate-ui/web/app/LanguageLens.tsx` | `views/LanguageView.tsx` | move; reads the pane's `PaneView` in place of `state/stream` after W2 |
| `substrate-ui/web/app/MetaView.tsx` | `views/MetaView.tsx` | move: drawn by the window and the editor's right column (`EditorView.tsx:190`) |
| `substrate-ui/web/app/PanePicker.tsx` | `window/RunInitialsForm.tsx` | move: the form for a RunRecord's initials; reads `run_initials_view` in place of `state/picker` after W3 |
| `substrate-ui/web/app/PanesView.tsx` | `window/PanesView.tsx` | move; reads `window_state` in place of `state/panes` after W1 |
| `substrate-ui/web/app/RecordsPage.tsx` | `window/pages/RecordsPage.tsx` | move |
| `substrate-ui/web/app/SceneLens.tsx` | `views/SceneView.tsx` | move |
| `substrate-ui/web/app/SideGraph.tsx` | `views/StreamSideGraph.tsx` | move |
| `substrate-ui/web/app/StreamLens.tsx` | `views/StreamView.tsx` | move |
| `substrate-ui/web/app/StructureLens.tsx` | `views/StructureView.tsx` | move |
| `substrate-ui/web/app/StudioPage.tsx` | `window/pages/StudioPage.tsx` | move: inert page, kept (its header, 3-8, records that removing it was ruled a fault); 719 lines, split by W13 |
| `substrate-ui/web/app/TopBar.tsx` | `window/TopBar.tsx` | move |
| `substrate-ui/web/app/__tests__/activity_files.spec.ts` | `views/__tests__/activity_view.spec.ts` | merge with its module's target |
| `substrate-ui/web/app/__tests__/anchor.spec.ts` | `editor/instrumentation/__tests__/pixel_anchor.spec.ts` | move |
| `substrate-ui/web/app/__tests__/app_inputs.spec.ts` | none | delete with W2: it tests `appInputs`, a memo over the snapshot copy W2 removes; W2's own spec (one render per focused-pane batch, none per other-pane batch) replaces it |
| `substrate-ui/web/app/__tests__/build_commits.spec.ts` | `electron/main/__tests__/build_commits.spec.ts` (Electron main plan, rows 6 and 16; its M10 writes it) | other layer: it tests `electron/build_commits.ts` (13), which moves to `electron/main/build_commits.ts` |
| `substrate-ui/web/app/__tests__/bytes.spec.ts` | `editor/__tests__/bytes_rows.spec.ts` | move |
| `substrate-ui/web/app/__tests__/driver_label.spec.ts` | `window/run_initials/__tests__/model_rows.spec.ts` | move |
| `substrate-ui/web/app/__tests__/editor_groups.spec.ts` | `editor/__tests__/editor_groups.spec.ts` | move |
| `substrate-ui/web/app/__tests__/editor_sizes.spec.ts` | `editor/__tests__/column_sizes.spec.ts` | move |
| `substrate-ui/web/app/__tests__/first_run.spec.ts` | `window/__tests__/first_run.spec.ts` | move |
| `substrate-ui/web/app/__tests__/follow.spec.ts` | `views/__tests__/follow_view.spec.ts` | move |
| `substrate-ui/web/app/__tests__/footer.spec.ts` | `window/__tests__/footer.spec.ts` | move |
| `substrate-ui/web/app/__tests__/input_chips.spec.ts` | `surface/input/__tests__/input_draft.spec.ts` | move |
| `substrate-ui/web/app/__tests__/inspector.spec.ts` | `views/__tests__/file_history_view.spec.ts` | move; its `lineDelta` case imports `views/line_diff` |
| `substrate-ui/web/app/__tests__/invariants.spec.ts` | `electron/main/__tests__/invariants.spec.ts` (Electron main M10) | other layer: it tests `electron/invariants.ts` (18), which moves to `electron/main/invariants/` |
| `substrate-ui/web/app/__tests__/io_scene.spec.ts` | `views/__tests__/input_output_and_scene_view.spec.ts` | move |
| `substrate-ui/web/app/__tests__/keymap.spec.ts` | `window/__tests__/window_keys.spec.ts` | move |
| `substrate-ui/web/app/__tests__/language_keys.spec.ts` | `views/__tests__/language_keys.spec.ts` | move |
| `substrate-ui/web/app/__tests__/language_lens_switch.spec.ts` | `views/__tests__/language_view_switch.spec.ts` | move |
| `substrate-ui/web/app/__tests__/md_links.spec.ts` | `editor/__tests__/markdown_links.spec.ts` | move |
| `substrate-ui/web/app/__tests__/meta.spec.ts` | `views/__tests__/meta_state.spec.ts` | move |
| `substrate-ui/web/app/__tests__/open_view.spec.ts` | `window/__tests__/open_view.spec.ts` | move |
| `substrate-ui/web/app/__tests__/panes.spec.ts` | `surface/__tests__/tiling.spec.ts` | move; the `MAX_PANES` case (28-33) moves to `window/__tests__/pane_tree.spec.ts` |
| `substrate-ui/web/app/__tests__/picker.spec.ts` | `window/run_initials/__tests__/workspace_rows.spec.ts` | move |
| `substrate-ui/web/app/__tests__/preserve_case.spec.ts` | `editor/codemirror/__tests__/preserve_case.spec.ts` | move |
| `substrate-ui/web/app/__tests__/quick_open.spec.ts` | `editor/__tests__/quick_open_match.spec.ts` | move |
| `substrate-ui/web/app/__tests__/record_folds.spec.ts` | `views/__tests__/record_folds.spec.ts` | move: it checks three folds and the record index against their oracles (imports 15-21: `activity_fold`, `follow_fold`, `inspector_fold`, `record_index`, all Views), and takes only `RecordEnvelope` from the controller as a type; a Views spec, so it sits with the Views. Controller cards 9, 11, 14 and 18 run it as a downstream check |
| `substrate-ui/web/app/__tests__/records.spec.ts` | `window/pages/__tests__/records_page.spec.ts` | move |
| `substrate-ui/web/app/__tests__/reveal_settings.spec.ts` | `surface/__tests__/viewer_settings.spec.ts` | move; its `revealRateFor` cases (43-53) move to `views/transcript/__tests__/text_reveal.spec.ts` |
| `substrate-ui/web/app/__tests__/sdd_send_loss.spec.ts` | the controller layer's tests (`web/controller/__tests__/`) | other layer: it tests `vm/instrumentation/sdd.ts` (32) |
| `substrate-ui/web/app/__tests__/search.spec.ts` | `editor/__tests__/search_rows.spec.ts` | move |
| `substrate-ui/web/app/__tests__/slash.spec.ts` | `surface/input/__tests__/slash_menu.spec.ts` | move |
| `substrate-ui/web/app/__tests__/status_line.spec.ts` | `editor/__tests__/status_line_text.spec.ts` | move; `lineHunks` from `views/line_diff` |
| `substrate-ui/web/app/__tests__/store.spec.ts` | `surface/__tests__/store.spec.ts` | move |
| `substrate-ui/web/app/__tests__/stream.spec.ts` | `views/__tests__/stream_lanes.spec.ts` | move |
| `substrate-ui/web/app/__tests__/stream_index.spec.ts` | `views/__tests__/stream_index_view.spec.ts` | move |
| `substrate-ui/web/app/__tests__/structure.spec.ts` | `views/__tests__/structure_view.spec.ts` | move |
| `substrate-ui/web/app/__tests__/tree_find.spec.ts` | `editor/__tests__/tree_find.spec.ts` | move |
| `substrate-ui/web/app/__tests__/tree_key.spec.ts` | `window/__tests__/tree_keys.spec.ts` | move |
| `substrate-ui/web/app/__tests__/widgets.spec.ts` | none | delete with W10: its module has no product caller |
| `substrate-ui/web/app/__tests__/workspace_card.spec.ts` | `window/__tests__/top_bar.spec.ts` | move |
| `substrate-ui/web/app/derive/activity_files.ts` | `views/activity_view.ts` | merge: the walk is the fold's oracle (`record_folds.spec.ts:110`) |
| `substrate-ui/web/app/derive/activity_fold.ts` | `views/activity_view.ts` | merge |
| `substrate-ui/web/app/derive/anchor.ts` | `editor/instrumentation/pixel_anchor.ts` | move: `EditorView.tsx:28, 69-81` paints it; the editor's instrumentation, not the window's |
| `substrate-ui/web/app/derive/app_inputs.ts` | none | delete with W2: it exists to stop App re-rendering on another pane's snapshot (3-15); with no snapshot copy in window state that cause is gone |
| `substrate-ui/web/app/derive/bytes.ts` | `editor/bytes_rows.ts` | move |
| `substrate-ui/web/app/derive/control_notes.ts` | `surface/control_notes.ts` | move: read by the input draft (`state/input_bar.ts:18`), the form (`App.tsx:35`) and the editor's terminal head (`EditorView.tsx:31`) |
| `substrate-ui/web/app/derive/driver_label.ts` | `window/run_initials/model_rows.ts` | move |
| `substrate-ui/web/app/derive/editor_groups.ts` | `editor/editor_groups.ts` | merge with the group stores from `state/editor.ts` (148-266) |
| `substrate-ui/web/app/derive/first_run.ts` | `window/first_run.ts` | merge with `state/first_run.ts` |
| `substrate-ui/web/app/derive/follow.ts` | `EDIT_TOOLS`, `insideWorkspace`, `harnessFiles` (23-56) → `web/workspace/file_changes.ts` (the hosts-workspace plan's module; M2 creates it by this move); the rest → `views/follow_view.ts` | split: the harness edit shapes are read by three Views (activity, follow, file history) and, after controller card 16, by the controller's change count, which may not import `views/`; so they sit below the controller |
| `substrate-ui/web/app/derive/follow_fold.ts` | `views/follow_view.ts` | merge |
| `substrate-ui/web/app/derive/footer.ts` | `window/Footer.tsx` | merge: the footer's text has one reader |
| `substrate-ui/web/app/derive/inspector.ts` | `HISTORY_VIEW`, `SEND_VIEW`, `FILE_TOOLS`, `readResult`, `relPath`, `turnOf`, `resultOf` (34-37, 43, 48-83) → `views/workspace_calls.ts`; `Hunk`, `lines`, `linesText`, `diffOps`, `lineDelta`, `lineHunks` (41, 44-46, 125-176) → `views/line_diff.ts`; `ActivityRow`, `activityRow`, `fileActivity`, `fileType` (22, 85-123, 316-322) → `views/file_activity_view.ts`; the rest (23-33, 38-40, 178-314) → `views/file_history_view.ts` | split: four nouns in one file; `Hunk` is declared again at `cm/change_marks.ts:9`, and one declaration in `views/line_diff.ts` serves both since `views/` sits below `editor/` |
| `substrate-ui/web/app/derive/inspector_fold.ts` | `views/file_history_view.ts` | merge |
| `substrate-ui/web/app/derive/io.ts` | `views/input_output_view.ts` | move |
| `substrate-ui/web/app/derive/language_keys.ts` | `views/language_keys.ts` | move |
| `substrate-ui/web/app/derive/look.ts` | `surface/appearance/look.ts` | move: read by the transcript containers in `window/`, `editor/` and `views/` and by `code_look` |
| `substrate-ui/web/app/derive/md_links.ts` | `editor/markdown_links.ts` | move |
| `substrate-ui/web/app/derive/open_view.ts` | `window/open_view.ts` | merge with App's view actions |
| `substrate-ui/web/app/derive/panes.ts` | `surface/tiling.ts`; `MAX_PANES` (17-18) → `window/pane_tree.ts` | split: the geometry is shared with editor groups (`derive/editor_groups.ts:9`); the cap is the window's |
| `substrate-ui/web/app/derive/picker.ts` | `window/run_initials/workspace_rows.ts` | move |
| `substrate-ui/web/app/derive/preserve_case.ts` | `editor/codemirror/preserve_case.ts` | move |
| `substrate-ui/web/app/derive/quick_open.ts` | `editor/quick_open_match.ts` | move |
| `substrate-ui/web/app/derive/record_index.ts` | `views/record_index_view.ts` | move |
| `substrate-ui/web/app/derive/records.ts` | `window/pages/records_page.ts` | merge with `state/records.ts` |
| `substrate-ui/web/app/derive/scene.ts` | `views/scene_view.ts` | move |
| `substrate-ui/web/app/derive/search.ts` | `editor/search_rows.ts` | move |
| `substrate-ui/web/app/derive/slash.ts` | `surface/input/slash_menu.ts` | move |
| `substrate-ui/web/app/derive/status_line.ts` | `editor/status_line_text.ts` | move |
| `substrate-ui/web/app/derive/stream.ts` | `RawEnvelope`, `StreamRow`, `str`, `bareKind`, `isTurnEnd`, `isReturnProducer`, `KIND_COLOR`, `PLUMBING`, `producerLabel`, `envelopeGist`, `streamRow`, `streamRows`, `findText` (20-148, 298-301) → `views/stream_rows.ts`; spans, lanes, connectors, side lanes, axis, `segBox`, lens rows, inspector view (150-296, 303-364) → `views/stream_lanes.ts` | split: 364 lines at up to 200 columns exceed 500 at 100 columns |
| `substrate-ui/web/app/derive/stream_index.ts` | `views/stream_index_view.ts` | move |
| `substrate-ui/web/app/derive/structure.ts` | `views/structure_view.ts` | move |
| `substrate-ui/web/app/derive/terminal_type.ts` | `surface/appearance/terminal_typography.ts` | move |
| `substrate-ui/web/app/derive/tree_find.ts` | `editor/tree_find.ts` | move |
| `substrate-ui/web/app/derive/tree_key.ts` | `window/tree_keys.ts` | move: used by the form (`App.tsx:40`) and the records page (`state/records.ts:13`) only |
| `substrate-ui/web/app/derive/workspace_card.ts` | `window/top_bar.ts` | merge: the card is the top bar's |
| `substrate-ui/web/app/editor/BytesView.tsx` | `editor/BytesView.tsx` | move |
| `substrate-ui/web/app/editor/Centre.tsx` | `editor/EditorCentre.tsx` | move; its re-read trigger (72) changes in window-editor D2 |
| `substrate-ui/web/app/editor/EditorView.tsx` | `editor/EditorArea.tsx` | move: renamed off CodeMirror's `EditorView`; `AnchorStrip` (67-81) stays and reads `editor_drawn` |
| `substrate-ui/web/app/editor/FileTree.tsx` | `editor/FileTree.tsx` | move |
| `substrate-ui/web/app/editor/Follow.tsx` | `editor/EditFollow.tsx` | move: it follows a RunRecord's edits (23-27); it draws no marks itself |
| `substrate-ui/web/app/editor/Inspector.tsx` | `Inspector`, `Plain`, `Folding`, `when`, encoding names (1-73, 117-264) → `editor/Inspector.tsx`; `FindSection` (75-115) → `editor/InspectorFind.tsx` | split: 264 lines at up to 260 columns |
| `substrate-ui/web/app/editor/LeftTabs.tsx` | `editor/OpenAndActivityTabs.tsx` | move |
| `substrate-ui/web/app/editor/LinesView.tsx` | `editor/LinesView.tsx` | move |
| `substrate-ui/web/app/editor/MarkdownView.tsx` | `editor/MarkdownView.tsx` | move |
| `substrate-ui/web/app/editor/QuickOpen.tsx` | `editor/QuickOpen.tsx` | move |
| `substrate-ui/web/app/editor/Search.tsx` | `editor/WorkspaceSearch.tsx` | move; its two PUTs (157, 173) become `Document.save` calls in E2 |
| `substrate-ui/web/app/editor/StatusLine.tsx` | `editor/StatusLine.tsx` | move |
| `substrate-ui/web/app/editor/Tab.tsx` | `editor/Tab.tsx` | move |
| `substrate-ui/web/app/editor/active_group.ts` | `editor/focused_group.ts` | move; `HOOKS.leave` (25) sends through `surface/menu_commands` |
| `substrate-ui/web/app/editor/bindings.ts` | `editor/codemirror/key_bindings.ts` | move |
| `substrate-ui/web/app/editor/buffers.ts` | `FileFacts`, `normal`, `lineEnd`, `WRITE_CODEC`, `codecOf`, `changeTo`, `writeBuffer` (10-14, 38-49, 74-82, 115-136) → `editor/document.ts`; the maps, `MOUNTED`, `mountedBuffer`, `storeSession`, `bufferKey`, `setUnsaved`, `unsavedBuffers`, `putBuffer`, edit listeners (16-37, 51-73, 83-113) → `editor/document_registry.ts` | rewrite (E1, E2): nine module-level maps keyed by `session\npath` (18-49) become one Document per file |
| `substrate-ui/web/app/editor/centre/context.ts` | `editor/centre/centre_context.ts` | move |
| `substrate-ui/web/app/editor/centre/extensions.ts` | `editor/centre/centre_extensions.ts` | move; reads the Document in E1 |
| `substrate-ui/web/app/editor/centre/use_find.ts` | `editor/centre/use_find.ts` | move |
| `substrate-ui/web/app/editor/centre/use_save.ts` | `save`, `resolve` (18-60) → `editor/document.ts` (`Document.save`, conflict); `undoRedo` (61-77) → `editor/centre/use_undo_routing.ts` | rewrite (E2): one of five saves |
| `substrate-ui/web/app/editor/centre/use_shown_file.ts` | `editor/centre/use_shown_document.ts` | rewrite (E3): reads into the Document in place of seven maps (19, 92-134) |
| `substrate-ui/web/app/editor/chips.ts` | `surface/input/attachment_chips.ts` | move: a chip is part of an Input draft; the editor and the input bar both make one |
| `substrate-ui/web/app/editor/cm/change_marks.ts` | `editor/codemirror/change_marks.ts` | move; its `Hunk` (9) becomes an import of `views/line_diff` |
| `substrate-ui/web/app/editor/cm/find.ts` | `editor/codemirror/find.ts` | move |
| `substrate-ui/web/app/editor/cm/follow_marks.ts` | `editor/codemirror/follow_marks.ts` | move |
| `substrate-ui/web/app/editor/cm/look.ts` | `editor/codemirror/code_look.ts` | move |
| `substrate-ui/web/app/editor/cm/outline.ts` | `editor/codemirror/outline.ts` | move |
| `substrate-ui/web/app/editor/layout.ts` | `editor/editor_layout.ts` | move |
| `substrate-ui/web/app/editor/links.ts` | `editor/link_follow.ts` | move |
| `substrate-ui/web/app/editor/save_for_send.ts` | `editor/save_before_turn.ts` | rewrite (E2): the third save becomes a loop over `Document.save` |
| `substrate-ui/web/app/editor/selection_chip.ts` | `editor/selection_chip.ts` | move |
| `substrate-ui/web/app/editor/sizes.ts` | `editor/column_sizes.ts` | move |
| `substrate-ui/web/app/editor/tabs.ts` | `editor/tabs.ts` | move |
| `substrate-ui/web/app/keymap.ts` | `window/window_keys.ts` | merge with App's `onKey` (W6) |
| `substrate-ui/web/app/state/chrome.ts` | fields → `window/window_state.ts`; reads → `window/top_bar.ts` and `window/Footer.tsx` | delete as a store (W1): App writes it after each render as a copy of its own state (`App.tsx:942`) |
| `substrate-ui/web/app/state/context_menu.ts` | `surface/context_menu.ts` | move: opened by the editor (`FileTree.tsx:34`, `Tab.tsx:9`, `Centre.tsx:28`, `Search.tsx:29`) |
| `substrate-ui/web/app/state/dialogs.ts` | `window/dialog_state.ts` | move (`dialogs.ts` beside `Dialogs.tsx` differs only in case, which `tsc` refuses); the end-session dialog gains its pane (window-editor D6) |
| `substrate-ui/web/app/state/editor.ts` | `EditorState` pane fields, `initial`, `editorFor`, `showEditorFor`, `dropEditor`, `editor`, the gate global (13-146) → `editor/editor_pane_state.ts`; `GROUP_FIELDS` and the group stores (148-266) → `editor/editor_groups.ts`; `anchor`, `anchor2`, `anchor3`, `treeRows`, `modifiedDots`, `inspector` fields → `editor/editor_drawn.ts`; `unsaved`, `conflict` → `editor/document_registry.ts` (E1) | split: four owners in one store; checked as a move except the two fields E1 moves |
| `substrate-ui/web/app/state/find.ts` | `surface/find.ts` | move: the stream View reads it (`StreamLens.tsx:23, 173`); `streamMatches` (18-19) is computed by the find bar from the focused RunRecord after W2 in place of App (`App.tsx:1253`) |
| `substrate-ui/web/app/state/first_run.ts` | `window/first_run.ts` | merge |
| `substrate-ui/web/app/state/input_bar.ts` | `surface/input/input_draft.ts` | move; `openEndSession` (20, 132) becomes a hook the window sets, as `setTitleOf` (66-69) already is |
| `substrate-ui/web/app/state/language.ts` | `views/language_view_state.ts` | move |
| `substrate-ui/web/app/state/meta.ts` | `views/meta_state.ts` | move |
| `substrate-ui/web/app/state/panes.ts` | `window/window_state.ts` (fields), `window/PanesView.tsx` (reads) | delete as a store (W1): App writes it after each render (`App.tsx:939, 1256-1267`) |
| `substrate-ui/web/app/state/picker.ts` | view types → `window/run_initials/run_initials_view.ts` | delete as a store (W3): App writes it after each render (`App.tsx:936, 1248`) |
| `substrate-ui/web/app/state/records.ts` | `window/pages/records_page.ts` | merge; `setOpenSession` (45-52) becomes `binding.bindPane` (W5) |
| `substrate-ui/web/app/state/settings.ts` | `surface/viewer_settings.ts` | move: read by the transcript (`reveal_text.ts:5`, `ThinkingCard.tsx:11`) and the editor (`Centre.tsx:24`) |
| `substrate-ui/web/app/state/shell.ts` | `mirrorSnapshot`, `ShellState`, the store (15-36) → none; the channel (38-53) → `surface/menu_commands.ts` | rewrite (W2): the snapshot half is a second copy of what `useController` already reads from the registry |
| `substrate-ui/web/app/state/stream.ts` | none | delete as a store (W2): App writes the focused pane's arrays here after each render (`App.tsx:938, 1254`); the Views read the pane's `PaneView` |
| `substrate-ui/web/app/state/studio.ts` | `window/pages/studio_page.ts` | move |
| `substrate-ui/web/app/state/top_bar.ts` | `window/top_bar.ts` | rewrite (W1): the fields become selectors over window state; the actions stay |
| `substrate-ui/web/app/store.ts` | `surface/store.ts` | move |
| `substrate-ui/web/app/widgets.ts` | none | delete (W10): no product caller; the editor keeps buffers in `SHOWN` and `BUFFERS` instead |
| `substrate-ui/web/reveal.ts` | `window/boot.ts` | move; `mirrorSnapshot` (87) goes with W2; the record attaches (114, 148) bind through `binding` with window-editor D3 |
| `substrate-ui/web/reveal/__tests__/activity_harness_tools.spec.ts` | `views/__tests__/session_bar_line.spec.ts` | merge |
| `substrate-ui/web/reveal/__tests__/ansi_color.spec.ts` | `views/__tests__/ansi_terminal.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/assay_loads.spec.ts` | the controller layer's tests | other layer: `SessionController.loadAssays`, `loadAssayReport` (10, 46-74) |
| `substrate-ui/web/reveal/__tests__/attach_clears_tasks.spec.ts` | the controller layer's tests | other layer: `SessionController.attachExisting` (10, 26) |
| `substrate-ui/web/reveal/__tests__/attachments.spec.ts` | `views/transcript/__tests__/sent_attachments.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/batch_fold.spec.ts` | the controller layer's tests | other layer: `SessionController.handleEnvelope`, `drainBatch` (11, 27-30) |
| `substrate-ui/web/reveal/__tests__/before_turn.spec.ts` | the controller layer's tests | other layer: `setBeforeTurn` and `sendTurn` (11-12, 37-44); the editor's side is `save_before_turn.spec.ts`, new in E2 |
| `substrate-ui/web/reveal/__tests__/client_error.spec.ts` | the controller layer's tests, against `pane_port_client.ts` | other layer: it tested `BrowserSubstrateClient` (9), which controller card 10 deletes; its cases test the one client |
| `substrate-ui/web/reveal/__tests__/echo_identity.spec.ts` | the controller layer's tests | other layer: the Input echo in `SessionController` (11, 34-72) |
| `substrate-ui/web/reveal/__tests__/envelope_append.spec.ts` | the controller layer's tests | other layer (11, 17-25) |
| `substrate-ui/web/reveal/__tests__/fold_cost_flat.spec.ts` | the controller layer's tests | other layer: the controller's fold versions (12, 55-151) |
| `substrate-ui/web/reveal/__tests__/follow_bottom_jump.spec.ts` | `views/__tests__/scroll_follow.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/harness_tool_rows.spec.ts` | the controller layer's tests | other layer: the controller's row table (13-15, 31-77) |
| `substrate-ui/web/reveal/__tests__/language_fetch_order.spec.ts` | the controller layer's tests | other layer: `language.loadLanguage` (29-37) |
| `substrate-ui/web/reveal/__tests__/language_lens.spec.ts` | `views/__tests__/language_view.spec.ts` | move; imports split across `language_series` and `language_view` |
| `substrate-ui/web/reveal/__tests__/markdown.spec.ts` | `views/__tests__/markdown.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/model_error.spec.ts` | the controller layer's tests | other layer: `vm/controller/model_error` (9) |
| `substrate-ui/web/reveal/__tests__/reply_fragments.spec.ts` | the controller layer's tests | other layer (7, 13-50) |
| `substrate-ui/web/reveal/__tests__/reply_interleave.spec.ts` | the controller layer's tests | other layer (7, 13-37) |
| `substrate-ui/web/reveal/__tests__/reveal_cursor.spec.ts` | `views/transcript/__tests__/text_reveal.spec.ts` | merge |
| `substrate-ui/web/reveal/__tests__/reveal_flow.spec.ts` | `views/transcript/__tests__/text_reveal.spec.ts` | merge |
| `substrate-ui/web/reveal/__tests__/reveal_tail.spec.ts` | `views/transcript/__tests__/text_reveal.spec.ts` | merge; its `Row` render case (143-152) imports `TranscriptRow.tsx` |
| `substrate-ui/web/reveal/__tests__/scroll_follow_input.spec.ts` | `views/transcript/__tests__/use_scroll_anchor.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/settings_tail.spec.ts` | `views/__tests__/session_bar_line.spec.ts` | merge |
| `substrate-ui/web/reveal/__tests__/signal_cap.spec.ts` | the controller layer's tests | other layer: `vm/instrumentation/sdd` (9) |
| `substrate-ui/web/reveal/__tests__/think_switch.spec.ts` | the controller layer's tests | other layer: `setThink`, `setReasoningEffort`, `slashCatalog` (13, 41-240) |
| `substrate-ui/web/reveal/__tests__/thinking_open.spec.ts` | `views/transcript/__tests__/thinking_card.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/timeline.spec.ts` | `views/__tests__/event_time.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/tool_format.spec.ts` | `views/transcript/__tests__/tool_text_format.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/tool_output_mode.spec.ts` | the controller layer's tests | other layer: `vm/tool_output_mode` (6) |
| `substrate-ui/web/reveal/__tests__/transcript_row_index.spec.ts` | `views/transcript/__tests__/transcript_row_index.spec.ts` | move |
| `substrate-ui/web/reveal/__tests__/turn_state.spec.ts` | `liveActivity` cases (20-90, 167-180) → `views/__tests__/session_bar_line.spec.ts`; controller cases (92-165, 182-201) → the controller layer's tests | split: two layers in one spec; the last case (182-201) asserts both and goes whole to the controller layer |
| `substrate-ui/web/reveal/activity.ts` | `views/session_bar_line.ts` | merge |
| `substrate-ui/web/reveal/follow_bottom.ts` | `views/scroll_follow.ts` | merge |
| `substrate-ui/web/reveal/language_lens.ts` | `LanguageStreamId`, `LanguageViewMode`, tabs, `languageViewTabs`, `languageView`, colours, groups, `fmt`, `fmtSigned`, `niceCeil`, `shiftNote`, series builders, `settingAt`, `windowWords` (21-264) → `views/language_series.ts`; `LensCell`, `LensRow`, `LensLane`, `Lens` types (92-151) as `LanguageCell`, `LanguageRow`, `LanguageLane`, `LanguageLayout`, and `buildLanguageLens` (266-464) as `buildLanguageLayout` → `views/language_view.ts` | split: 464 lines; with `language_keys` the draft's merge reached 501 |
| `substrate-ui/web/reveal/markdown.ts` | `views/markdown.ts` | move |
| `substrate-ui/web/reveal/scroll_stick.ts` | `views/scroll_follow.ts` | merge: one 5-line constant, read only by follow and the transcript |
| `substrate-ui/web/reveal/session_status.ts` | `window/session_status_look.ts` | move |
| `substrate-ui/web/reveal/settings_tail.ts` | `views/session_bar_line.ts` | merge |
| `substrate-ui/web/reveal/timeline.ts` | `views/event_time.ts` | move |
| `substrate-ui/web/reveal/tool_format.ts` | `views/transcript/tool_text_format.ts` | move |
| `substrate-ui/web/reveal/transcript/AuthPromptCard.tsx` | `views/transcript/SignInTerminal.tsx` | move: drawn as a transcript row (`Row.tsx:131-132`) |
| `substrate-ui/web/reveal/transcript/ModelReply.tsx` | `views/transcript/ModelReply.tsx` | move |
| `substrate-ui/web/reveal/transcript/ProgressStream.tsx` | `views/transcript/ProgressStream.tsx` | move |
| `substrate-ui/web/reveal/transcript/Row.tsx` | `views/transcript/TranscriptRow.tsx` | move |
| `substrate-ui/web/reveal/transcript/ThinkingCard.tsx` | `views/transcript/ThinkingCard.tsx` | move |
| `substrate-ui/web/reveal/transcript/ToolCard.tsx` | header, open state, summary (1-110, 151-246, 360-364) → `views/transcript/ToolCard.tsx`; plain output and the three bodies (112-149, 247-359) → `views/transcript/ToolCardBody.tsx` | split: 364 lines at up to 300 columns |
| `substrate-ui/web/reveal/transcript/ToolText.tsx` | `views/transcript/ToolText.tsx` | move |
| `substrate-ui/web/reveal/transcript/Transcript.tsx` | `views/transcript/TranscriptView.tsx` | move |
| `substrate-ui/web/reveal/transcript/ansi.ts` | `views/ansi_terminal.ts` | move: read by the sign-in terminal and by tool output (`ToolText.tsx:14`) |
| `substrate-ui/web/reveal/transcript/attachments.ts` | `views/transcript/sent_attachments.ts` | move |
| `substrate-ui/web/reveal/transcript/index.ts` | none | delete: a two-line barrel (3-4); callers import `TranscriptView.tsx` |
| `substrate-ui/web/reveal/transcript/reveal_text.ts` | `views/transcript/text_reveal.ts` | move |
| `substrate-ui/web/reveal/transcript/row_index.ts` | `views/transcript/transcript_row_index.ts` | move |
| `substrate-ui/web/reveal/transcript/thinking_open.ts` | `views/transcript/ThinkingCard.tsx` | merge: 15 lines, one caller, no state of its own |
| `substrate-ui/web/reveal/transcript/useController.ts` | `surface/use_pane_view.ts` | move: the one reader of a pane's controller; W2 makes every reader of a pane's `PaneView` use it |
| `substrate-ui/web/reveal/transcript/useScrollAnchor.ts` | `views/transcript/use_scroll_anchor.ts` | move |
| `substrate-ui/web/reveal/transcript/useToolOutputMode.ts` | `views/transcript/ToolCard.tsx` | merge: one caller |
| `substrate-ui/web/reveal/transcript/useToolView.ts` | `views/transcript/ToolCard.tsx` | merge: one caller |

**Rows: 211 of 211.** 140 move, 26 merge, 10 split, 7 rewrite, 9 delete, 19 other layer.

## 3. The checks that hold the target

All run from `substrate-ui/`. Each prints nothing when the target holds.

1. **Layers (dependency-cruiser).** Add to `.dependency-cruiser.cjs` `forbidden`:
   ```js
   { name: "surface-only-controller", severity: "error",
     from: { path: "^web/surface/" }, to: { path: "^web/(window|editor|views)/" } },
   { name: "views-not-up", severity: "error",
     from: { path: "^web/views/" }, to: { path: "^web/(window|editor)/" } },
   { name: "editor-not-window", severity: "error",
     from: { path: "^web/editor/" }, to: { path: "^web/window/" } },
   { name: "controller-not-surface", severity: "error",
     from: { path: "^web/controller/" }, to: { path: "^web/(window|editor|views|surface)/" } },
   { name: "window-only-from-entry", severity: "error",
     from: { path: "^web/(?!window/)", pathNot: "^web/reveal\\.html$" }, to: { path: "^web/window/" } },
   { name: "no-old-folders", severity: "error",
     from: {}, to: { path: "^web/(app|reveal)(/|\\.ts$)" } },
   ```
   RunRecord: `npx depcruise web --config .dependency-cruiser.cjs --output-type err`.
2. **One save.** `grep -rn 'method: "PUT"' web/window web/editor web/views web/surface | grep -v
   '^web/editor/document.ts:'` prints nothing.
3. **One copy of a snapshot.** `grep -rnE 'mirrorSnapshot|controllerSnapshots|snapshots\[' web/window
   web/editor web/views web/surface` prints nothing.
4. **No module-level maps in the editor but the registry's.** `grep -rnE '^export const [A-Z_]+ = new
   (Map|Set)' web/editor | grep -v '^web/editor/document_registry.ts:'` prints nothing.
5. **A `globalThis` singleton only where a store or a gate global lives.** Every store keeps its
   one instance per window on `globalThis` (`app/state/find.ts:22-25`; all 16 files under
   `app/state/` do), so the page holds one copy even if a module loads twice
   (`state/settings.ts:62-65`). That is a constraint the moves keep, not a violation. The check is
   `grep -rln globalThis web/window web/editor web/views web/surface | grep -vxFf
   tools/globalthis_allowed.txt` prints nothing, where the list holds the modules whose "Writes"
   column names a store, plus `web/views/transcript/ToolText.tsx` (`__substrateCodeParses`). The
   list shrinks when a rewrite card (W1-W3) deletes a store.
6. **No pane hard-coded.** `grep -rnE '\.get\(1\)|spawn\(1\)' web/window web/editor | grep -v
   '^web/window/boot.ts:.*spawn\(1\)'` prints nothing.
7. **Views named as Views.** `git ls-files web/app web/reveal` prints nothing, and
   `python3 scripts/check_names.py --retired lens,fold web/window web/editor web/views web/surface`
   prints nothing: no identifier contains the word "lens" or "fold" in any case (the class names
   `ActivityFold`, `FollowFold`, `InspectorFold`, `StreamLens` become `ActivityView`, `FollowView`,
   `FileHistoryView`, `StreamView`; the types `LensCell`, `LensRow`, `LensLane`, `Lens` become
   `LanguageCell`, `LanguageRow`, `LanguageLane`, `LanguageLayout`). The editor's column "fold"
   (`editor_layout.ts`) is renamed `collapse` with it. Comments are read by the comment check.
8. **Size and width.** `python3 scripts/check_file_size.py web/window web/editor web/views
   web/surface` (test harness part 1 T22, stage 1; it reads `git ls-files` and skips generated
   files under the master's ruling) exits 0 after Prettier. W0 needs T22, so no second copy of
   the checker and no fallback loop over the working tree exist.
9. **Full-word names.** `python3 scripts/check_names.py web/window web/editor web/views web/surface`
   (master section 7) prints nothing. It reads identifiers only, so text the product shows ("vs
   main", `derive/status_line.ts:4, 7`) passes. Its list includes the identifiers today's
   `App.tsx`, `Centre.tsx` and `Search.tsx` use: `ws`, `wsQ`, `ctl`, `snap`, `fsnap`, `vs`, `dd`,
   `ddFor`, `wsFor`, `cw`, `rh`, `colW`, `rowW`, `winW`, `gut`, `offs`, `sid`, `st`, `mt`, `lg`,
   `fp`.
10. **Tests run.** `package.json` `test:unit` globs become
    `web/{window,editor,views,surface,controller}/**/__tests__/*.spec.ts` and
    `electron/main/**/__tests__/*.spec.ts`, so the specs this part hands to the controller and
    Electron main still run. After every card: `npm run typecheck`, `npm run test:unit`, the pixel
    captures (`npm run pixel:capture && npm run pixel:diff`) and the smallest gate set that covers
    the files the card touched (test harness part 1 T24, master section 10). `npm run shakeout`
    runs whole at each stage end, not per card.

## 4. The cards

Order: checks, then moves (fields before functions, bottom folder first), then rewrites, then
defects. Stages (master section 8): W0's checks run in stage 1; M1-M7 and W10 need no other layer
and run in stage 2; W0's spec moves run with the controller and Electron main cards that take
those specs; W1-W9, E1-E3 and window-editor D1-D7 run in stage 9. A defect's failing spec lands before its fix. Every move card is checked by `npm run
typecheck`, `npm run test:unit`, the moved-lines diff, the pixel diff and the dependency-cruiser
rules its folder brings in, with no behaviour change.

**W0. The checks.** Add checks 1-10 with baselines listing today's violations, which only shrink.
The size and name checkers are test harness part 1 T22's `scripts/check_file_size.py` and
`scripts/check_names.py`, with their baselines in `scripts/baselines/`; W0 needs T22 and adds this
plan's paths to them through its per-card entry `scripts/baselines/entries/window-editor-W0.json`
(T26), not a copy under `tools/`.
Move the 19 "other layer" specs to the layers their rows name, in the same commit as those layers'
plans take them. Amend section 6 of this plan against the master's rulings, as master section 6
requires. Owner: none.

**M1. surface/, fields first.** Needs controller card 2 (stage 2), so `use_pane_view.ts` and
every moved module import `web/controller/index.ts` from the start and never `web/vm/`. Move `store.ts`, `derive/look.ts`, `derive/terminal_type.ts`,
`state/settings.ts`, `derive/control_notes.ts`, the tiling half of `derive/panes.ts`,
`useController.ts` (as `use_pane_view.ts`), the channel half of `state/shell.ts`, `state/find.ts`,
`FindBar.tsx`, `state/context_menu.ts`, `state/input_bar.ts`, `derive/slash.ts`, `editor/chips.ts`,
`InputBar.tsx`. `input_draft` takes the end-session opener as a hook (`setEndSessionOpener`, beside
`setTitleOf`), set by the window, so `surface/` imports no dialog. Gates: input-bar and find pixel
captures; `input_chips.spec`, `slash.spec`, `store.spec`, `reveal_settings.spec`.

**M2. views/, the pure Views.** Move types first (`RawEnvelope`, `StreamRow`, `IoDoc`, `Scene`,
`StructureView`, `EventTime`, `FollowItem`, `ActivityFile`, `HistoryRow`, `Hunk`), then
`workspace_calls.ts` and `line_diff.ts` cut from `derive/inspector.ts`, and `derive/follow.ts:23-56`
moved to `web/workspace/file_changes.ts`, then
the Views and their folds as merged pairs, then `language_lens.ts` split into series and layout. One
`Hunk` survives, in `views/line_diff.ts`; `cm/change_marks.ts:9` imports it. Rename the fold
classes as check 7 lists. Gates: `record_folds.spec`, `stream_index.spec`, `fold_cost_flat.spec`;
the sprint 724 flat-cost runs (`runs/packaged/sprint-724/`).

**M3. views/, state and markup.** `state/meta.ts`, `state/language.ts`, `MetaView.tsx`, the four
lens components as `*View.tsx`, `SideGraph.tsx`, `ActivityLine.tsx` split into `SessionBarLine.tsx`
and `BackgroundTaskRows.tsx`, `reveal/activity.ts` with `settings_tail.ts`, `follow_bottom.ts` with
`scroll_stick.ts`, `timeline.ts`, `markdown.ts`. Gates: meta pixel captures; `meta.spec`,
`language_lens_switch.spec`.

**M4. views/transcript/.** Move `reveal/transcript/` (less `index.ts`), `tool_format.ts`,
`ansi.ts` to `views/ansi_terminal.ts`, `AuthPromptCard.tsx` as `SignInTerminal.tsx`; split
`ToolCard.tsx`; delete `index.ts`. Gates: transcript pixel captures; the sprint 723 row-index runs;
`scroll_follow_input.spec`, `reveal_tail.spec`.

**M5. editor/, pure modules.** `cm/*` to `editor/codemirror/`, `bindings.ts`, `derive/bytes.ts`,
`md_links.ts`, `preserve_case.ts`, `quick_open.ts`, `search.ts`, `status_line.ts`, `tree_find.ts`,
`editor/sizes.ts`, `derive/anchor.ts` to `editor/instrumentation/`. Gates: the EDITOR_DRAWN anchor
decode; `bytes.spec`, `anchor.spec`.

**M6. editor/, state split, fields first.** `state/editor.ts` into `editor_pane_state.ts`,
`editor_groups.ts` (with `derive/editor_groups.ts`) and `editor_drawn.ts`, every field kept, the
`__substrateEditor` global kept. Then `tabs`, `layout`, `links`, `active_group`, `selection_chip`,
the centre's hooks other than save, and the components with their renames; `Inspector.tsx` split.
`focused_group`'s `leave` hook sends `leave-editor` through `surface/menu_commands`. Gates: editor
pixel captures; `editor_groups.spec`; the EDITOR_DRAWN and EDITOR_GROUP_* traces.

**M7. window/, area modules.** `state/context_menu` is already in M1; move `state/dialogs`,
`first_run` (with derive), `records` (with derive), `studio`, `derive/tree_key`,
`reveal/session_status`, `derive/picker`, `derive/driver_label`, `derive/open_view`, `keymap.ts`,
the area components (`PanePicker` as `RunInitialsForm`), `reveal.ts` as `window/boot.ts`. After M7
`web/app/` holds `App.tsx` and the five copy stores; `web/reveal/` is empty. Gates: every pixel
capture; `npm run shakeout`.

**W1. One store of window state (rewrite).** Fields first: `WindowState` declares once what
`AppState` (`App.tsx:156-178`), `AppPane` (104-131), `state/chrome`, `state/panes` and
`state/top_bar` hold, in full words: `openView`, `panes`, `focusedPane`, `columnCount`, `rowCount`,
`columnWeights`, `rowWeights`, `modelCardFor`, `workspaceCardFor`, `windowWidth`, `metaSplit`; a
pane's `workspaceQuery`, `armedFolder`, `formLine`, `workspaceRowLit`, `modelRowLit`, `rename`.
Then App's `setState` calls become slice writes; `chrome`, `panes` and `top_bar`'s fields become
selectors in `top_bar.ts` and `Footer.tsx`; `publish` (933-949) and the post-render writes go.
Specs: `footer.spec`, `workspace_card.spec`, `open_view.spec`; a new `window_state.spec.ts` (a
split, a close, a gutter drag, a card toggle each write one slice). Gates: every pixel capture;
shakeout; the PANE_* and VIEW_CHANGED traces.

**W2. One copy of each pane's View (rewrite).** `shell.snapshots`, `mirrorSnapshot` (`shell.ts:34-36`,
`reveal.ts:87`), `AppState.controllerSnapshots` and its copy (`App.tsx:174, 706-707`),
`state/stream.ts` and `derive/app_inputs.ts` go. Every reader takes a pane's `PaneView` through
`surface/use_pane_view.ts` (`usePaneView(paneId)`), which subscribes per pane
(`useController.ts:81-90`). The window reads each pane's `PaneView` for its signals, the language tick and the
address from the registry's subscription, not from React state. The meta Views take the focused
pane's id and read its `PaneView` in place of `state/stream`. The find bar counts stream matches from
the pane's `StreamIndex` (`App.tsx:1253` today). The editor centre's re-read trigger
(`Centre.tsx:72`, `shell…snapshots[paneId].writeCount`) reads
`usePaneView(paneId).workspaceChangeCount`, the name controller card 16 gives the field in stage 8;
window-editor D2 replaces the trigger with a per-Document one. Specs: a new `use_pane_view.spec.ts` (one pane's
batch renders that pane's readers and no other's); `app_inputs.spec` deleted. Gates: `gate:budget`
(one render per `PaneView` change per reader); transcript and meta pixel captures; the sprint 531 W9 run.

**W3. The form for a RunRecord's initials (rewrite).** The form's fields move off `AppPane` into
`initials: { workspaceQuery, armedFolder, line, workspaceRowLit, modelRowLit, guidanceAt,
lengthAt, toneAt, guidance, length, tone, driver }` on an unbound pane; the open workspace rows and
paged sessions (`App.tsx:171-173`) and the model column's open groups (168-170) become a
`catalog` slice. `App.tsx:297-602` moves to `run_initials_form.ts`, `pickerView` (1143-1232) to
`run_initials_view.ts`; `state/picker.ts` goes. Field names follow the kernel's `SessionManifest`
(section 5). Specs: `picker.spec`, `driver_label.spec`; a new `run_initials_form.spec.ts` (arm,
disarm by Escape, ←, typing and list click; the three lines' keys; commit). Gates: picker pixel
captures; the PICKER_* traces; `invariants.spec`'s S3 and S4 rules over a shakeout trace.

**W4. The pane tree (rewrite; the ParentLink part waits for delegation's next design, master
section 8).** `pane_tree.ts` owns `newPane`, `split`, `closePaneNow` and the gutters
(`App.tsx:281-292, 393-405, 639-661, 790-797`). `openRunPanes` and `openSessionPane` (606-638,
the same five steps twice) become one `openChildPane(callerPane, runRecord)`. The eight-pane cap
(`MAX_PANES`, 613, 630, 644, 651) stays a cap until delegation's design lands; then a child past it
is held in the tree, not dropped with a transcript note (614, 631). Specs: a new
`pane_tree.spec.ts` (split, close, ninth pane refused, child opens beside its caller). Gate:
shakeout's delegation scenario.

**W5. Binding, one act (rewrite).** `bindPane(pane, runRecord, how)` replaces the six paths that bind a
pane today: the form's commit (`App.tsx:379-391`), a session picked under a workspace row
(473-479), the records page (727-737), a run's or child's pane (606-638), the menu and deep
link (`App.tsx:331-344`, `reveal.ts:108-149`), and the `?session=<id>` reload attach
(`reveal.ts:72-74`), which attaches pane 1's controller before the window mounts and sets no pane
field. Boot passes that id to the window, which binds pane 1 through `bindPane` with its own `how`,
so `showsBinding` has no case left to cover. W9's reload-restore gate runs this path. A pane's `unbound`, `runRoot` and `childSid`
(109, 129-130) become `binding: { runRecord, kind: "session" | "record" } | { initials }`;
`showsBinding` (192), which ORs the flag with the snapshot's session, goes. `bindHow`
(265, 381, 476, 730, 1004-1006) becomes the act's own argument. PANE_BOUND keeps its enum values.
Specs: `open_view.spec`; a new `binding.spec.ts`. Gates: the PANE_BOUND trace; deep-link and
open-record shakeout runs. Waits for the controller's `RunRecord` and `attach` (section 5).

**W6. Window keys (rewrite).** `onKey` (`App.tsx:808-916`) merges with `keymap.ts` into
`window_keys.ts`: one function names the action, one runs it; the language lens is built only for
its turns (817-822) from the focused pane's `PaneView` after W2. Specs: `keymap.spec`; a new case per
action that runs a store write. Gates: the KEY_ROUTED trace; `npm run signals`.

**W7. Window signals (rewrite).** `notePanes`, `notePaneDrawn`, `noteEditor`, `didUpdate`
(`App.tsx:958-1112`) move to `window_signals.ts`, driven by window-state changes, not by React's
`componentDidUpdate`. `noteEditor`'s anchor writes (1101-1111) go to `editor/editor_drawn.ts`.
`flushSync` around the editor store (677) is kept until a spec shows EDITOR_DRAWN keeps the status
line's mode without it (sprint 424's reason, 673-676). Gates: every trace the harness asserts;
`invariants.spec` S10 and S11 over a shakeout trace.

**W8. `Window.tsx`.** What remains of `App.tsx` is the render (1294-1337) and the mount wiring
(663-799) as effects: `Window.tsx` under 500 lines. `TWEAK_PROPS` and `AppProps` move to
`design_tool_props.ts` and are kept (see section 6, item 6). Gate: `App.tsx` absent; every pixel
capture.

**W9. The address and the `/language` tick.** The URL write (`App.tsx:708-715`) moves to
`session_address.ts`; the tick (696-705) to `open_view.ts`. Move with one behaviour kept: both act
for the focused pane only. Gates: reload-restore shakeout; `language_open` trace.

**W10. Delete the widget registry.** `widgets.ts` and `widgets.spec.ts` go: no product module
imports `useWidget`, `widgetFor`, `dropWidget` or `hasWidget` (grep, 2026-12-10). The editor keeps
a tab's CodeMirror state in `SHOWN` (`buffers.ts:29`, `use_shown_file.ts:76-85`) instead. Gate:
typecheck.

**E1. The Document's fields (rewrite, fields only).** `Document { path, diskText, sha, lineEnd,
codec, base, diff, writesInFlight, shown, kept, facts }` and `DocumentRegistry` replace `BUFFERS`,
`DISK`, `BASES`, `DIFFS`, `SHOWN`, `SHAS`, `WRITES`, `ENDS`, `CODECS` (`buffers.ts:18-49`). The
editor store's `unsaved` and `conflict` (`state/editor.ts:42, 51`) move onto the registry and the
Document; the store keeps a derived list for drawing. Keyed by Workspace and path from the start
(ruling 7): the Workspace id is on the wire from stage 7, and E1 runs in stage 9. Readers change from map lookups to fields; no save
changes. Specs: a new `document.spec.ts` (a read records its facts; a read that lands after a
write began is dropped, `use_shown_file.ts:100`). Gates: editor pixel captures; FILE_READ trace.

**E2. One save (rewrite).** `Document.save({ view, overwrite })` is the one PUT. Today five sites
build the body: `use_save.ts:24-49` (applies the 409 offer), `buffers.ts:118-136` (`writeBuffer`,
search replace of an unsaved buffer), `save_for_send.ts:20-64`, `Search.tsx:157` (replace in a file
with no buffer) and `Search.tsx:173` (undo replace). After E2 the centre's save, the history step,
the search replace, its undo and the save before a turn all call it; the conflict, the unsaved mark
and EDITOR_SAVE_CONFLICTED are set in one place. Specs: `document.spec.ts` (stale 409, a read during
a save ignored, line ends and codec round-trip); a new `save_before_turn.spec.ts` (only that
session's Documents; refused ones return their reasons). Gates: EDITOR_FILE_SAVED,
EDITOR_SAVED_FOR_SEND, EDITOR_SAVE_CONFLICTED, EDITOR_SEARCH_REPLACED traces.

**E3. The shown Document (rewrite).** `use_shown_file.ts` reads into the Document and places its
state; the read-applies-only-if-no-write-began rule (`buffers.ts:33-37`, `use_shown_file.ts:92,
100`) becomes `Document.writesInFlight`. Spec: `document.spec.ts`. Gate: editor pixel captures.

**D1. Search's two PUTs send no codec and skip the write bookkeeping.** `WorkspaceSearch.tsx:287` and `:326` (the replace and its undo) PUT without `encoding`, where every other save sends `codecOf(k)` (`use_save.ts:46`, `buffers.ts:141`, `save_for_send.ts:62`); they do not bump `WRITES` and do not update `DISK` or `SHAS`. Both servers default a missing `encoding` to `utf-8` and refuse a file that does not read as it (`daemon/workspace/routes_write.py:40, 56-58`; `electron/service_host/write.ts:180`, header lines 20-21: 409). So a Latin-1 or UTF-16 file replaced from the search is not written in the wrong codec: the PUT is refused and counted in `refused` (`WorkspaceSearch.tsx:301, 332`), and the replacement the person saw is never saved. For a UTF-8 file the write lands, and a clean open tab of it keeps the sha it read, so its next save is refused as stale until the file is read again. First a failing spec: replace in a Latin-1 file through the search, then save its open tab; it fails on the 409 and, for a UTF-8 file, on the stale hash. Fixed by E2. Runs after hosts-workspace H-7, so the refusal the spec reads is the service host's, which answers it once daemon DM20 has removed the daemon's route.

**D2. Defect 3: the editor does not re-read after a CLI driver's own edit.** `Centre.tsx:72` re-reads
on `snapshot.writeCount`, which the controller raises for `ToolResult`. Master section 8 assigns
the fix to controller card 16, the file-changed rule (`web/workspace/file_changes.ts`, from the
hosts-workspace plan). This card follows it: the editor re-reads a
Document when that View counts a change to its file, read through `usePaneView` (W2). Waits
for controller card 16 and W2. Specs: a
`HarnessToolResult` edit of the open file re-reads; a `read_file` result does not. Gate: a shakeout
run with a CLI driver editing the open file.

**D3. Open Record and record deep links bind pane 1.** `App.tsx:342` attaches a picked record to
`vmOf()?.get(1)`; `reveal.ts:114` and `:148` attach to `controller`, pane 1's (47). The focused
pane is ignored, pane 1's session is replaced, its pane fields stay as they were, and PANE_BOUND
carries no `how` of its own. Fix: the three go through `bindPane(focusedPane, runRecord, how)` (W5).
Spec: `binding.spec.ts`, with pane 2 focused. Gate: deep-link and open-record shakeout runs.
Amended 2026-12-13 (sprint 234): the first half needs no window store. `App.tsx:527` attaches a picked record to `vmOf()?.get(1)` where `this.state.focused` (line 512, `openKey`) names the focused pane, and `App` already holds it. That half is the card **D3a** (stage 6, first wave): `get(1)` becomes `get(s.focused)`, with the gate `harness/shakeout/open_record_focused_pane.ts` (two panes, pane 2 focused, the native dialog answers a record root, pane 2 is bound; it fails before, binding pane 1) and `record_open_signals.ts`. The deep-link half (`reveal.ts:114` and `:148`) needs `bindPane` and stays with W5 here.

**D4. A session already in a pane opens in a second.** `openRunPanes` and `openSessionPane` look for
a pane already showing the record (`App.tsx:611, 628`); the workspace row's attach (473-479), the
records page (727-737) and the session deep link (`reveal.ts:130-143`) do not. Master section 8
names the picker's case. Fix: `bindPane` focuses a pane already bound to the RunRecord. Spec:
`binding.spec.ts`. Gate: `gate:budget` stream count. Lands with W5.

~~**D5. Defect 1, the window's part.** After window-editor D3 and window-editor D4 every open goes through `bindPane` with a RunRecord resolved from its record root, so it gets the cursor and reconnect the controller's Follower gives. Specs: the controller's Follower specs. Gate: deep-link shakeout with a daemon restart.~~ **Merged into W5.** D5 names no field or function of its own: D3 and D4 send every open through `bindPane`, and the cursor and reconnect come from controller card 15. The one check it adds, a deep-link shakeout with a daemon restart, is W5's, and W5 needs card 15.

**D6. The end-session dialog ends the active pane's session, not its own.** `openEndSession(title)`
(`web/surface/input/input_draft.ts:177`, `web/window/dialog_state.ts:43`) keeps the title only; `endSession`
(`Dialogs.tsx:217-227`) acts through the registry's back-compat calls, which go to whichever pane
`computeViews` last made active (`App.tsx:1243-1244`). Fix: the dialog state carries the pane;
`endSession` acts on that pane's controller. Spec: open the dialog from pane 2's bar, move focus,
confirm; pane 2's session ends. Gate: the DIALOG_CLOSED and SESSION_ENDED_LOCAL trace.
Amended 2026-12-13: stage 6, with no need. The dialog state carries the pane without the window store of W1, and a
person can lose a running turn in the wrong pane until it does. The same card corrects the dialog's text
(`web/window/Dialogs.tsx:648`): it says the session "cannot be resumed", and since ruling 6 a message to an ended
session starts its next run. The spec is
`web/window/__tests__/end_session_dialog.spec.ts`. W1 and W5 then move correct code. The card writes `web/window/dialog_state.ts`, the file as the tree holds it (`dialogs.ts` beside `Dialogs.tsx` is refused by `tsc`).

**D8. Defect: unsaved edits are lost on quit, on closing a window and on reload (test, then fix; stage 6, first wave; added 2026-12-13).** The editor's unsaved text lives in the page's memory (`BUFFERS`, `web/app/editor/buffers.ts`), and `git grep -nE 'beforeunload|will-prevent-unload' -- web electron harness tests` prints nothing: no step asks before the page goes. On quit, `before-quit` (`electron/main/quit.ts:59-76`) stops the daemon before any window closes, so a guard in the page alone would ask when a save can no longer reach the record. Fix: Electron main asks each window for its unsaved paths before it notes the quit or stops the daemon, and before a window closes or reloads; with none it goes on at once; with some it names the files and offers Save, Discard and Cancel. A save that fails keeps the window open and says why. A window that does not answer within a bound does not hold the quit: main says that its edits could not be read and asks. A daemon that died has its own dialog (`onBackendDied`), which destroys the windows: it names the unsaved files first. Gate that fails before: `harness/shakeout/unsaved_on_quit.ts` types in a file and quits, closes the window, and reloads, each with Cancel (text still there), Save (bytes on disk) and Discard. Any new tag goes through the vocabulary card's rule. Found by reading, not yet reproduced: the gate does that first.

D8 scope refinement (supervisor, sprint254): sprint252 reproduced all three Cancel
losses; the guard follows controller16 because both touch EditorCentre. Main owns
bounded document-bound requests and lifecycle coordination in windows/window_lifecycle
and lifecycle_requests; the renderer owns enumeration and persistence through
web/window/window_lifecycle and the editor buffer helpers. All mounted and parked
copies count; late edits invalidate approval, failed saves preserve text, and Cancel
releases earlier approvals. Native choices extend NATIVE_DIALOG_CLOSED in vocabulary
0.88 (P-0.88-NATIVE-LIFECYCLE), without new tags or file content in traces. The exact
planned write set is in CHANGES-surface; focused spec/helper additions must be listed
before implementation. A type-only shared protocol may extend the preload import rule,
with no runtime require in its sandboxed output. Red gate assertions remain intact.

**D9. Defect: closing a pane ends a session that another pane or window still shows (test, then fix; stage 6, first wave; added 2026-12-13).** `closePaneNow` (`web/app/App.tsx:612-617`) calls `endSession("user_close")` for whatever session the pane holds and does not look for another holder, though the workspace row's attach opens a session a second time (D4). Fix: a pane whose session another pane of this window or another window shows is dropped and the session goes on; the last holder ends it, as today. Electron main answers for the other windows. The card reads what a delegate child's pane does on close and states the rule for it. D4, in stage 9, stops the second pane from opening and does not cover a second window. Gate that fails before: `harness/shakeout/close_shared_session.ts`, two panes and then two windows on one session with a turn running: closing one leaves the turn running, closing the last ends it. Found by reading, not yet reproduced.

**D7. Defect 7: a save into an ended session.** The editor draws the daemon's answer from `Document.save`'s result; nothing is invented here before the daemon decides (ruling 6, O-18). Depends on that card.

**W12. `EditorArea.tsx` and `FileTree.tsx` under 500 lines (move; stage 9, after M6; added 2026-12-13).** `scripts/baselines/file_size.json` allows `web/editor/EditorArea.tsx` 809 lines and `web/editor/FileTree.tsx` 559 (`wc -l`: 809 and 557), and no card before this one splits either: the mapping rows move both whole. Each splits along the areas it draws into modules of its own, each under 500 lines at 100 columns, fields first. Gate: `check_file_size.py` names neither file; `npx tsx harness/golden_master.ts --compare`; `editor_tree.ts`, `editor_two_panes.ts`; the baseline entries in `scripts/baselines/entries/window-editor-W12.json`.

**W13. `StudioPage.tsx` and `Dialogs.tsx` under 500 lines (move; stage 9, after M7; added 2026-12-13).** `web/window/pages/StudioPage.tsx` is 719 lines and `web/window/Dialogs.tsx` 686, against the target table's 250 (with `studio_page.ts` 160) and 400, and the mapping moves each whole. Each splits by what it draws until each module is under 500 lines at 100 columns. Gate: `check_file_size.py` names neither file; `studio_page.ts` and the dialogs' shakeout runs; `scripts/baselines/entries/window-editor-W13.json`.

**W14. `WorkspaceSearch.tsx` under 500 lines (move; stage 9, after E2; added 2026-12-13).** The file is 756 lines (baseline 758) and E2 rewrites only its two PUTs. It splits into the search's form, its result rows and its replace and undo, each under 500 lines at 100 columns. Gate: `check_file_size.py` names no file under `web/`; `editor_search.ts`; the `EDITOR_SEARCH_REPLACED` trace; `scripts/baselines/entries/window-editor-W14.json`.

**W15. Every name in `web/views/`, `web/editor/`, `web/window/`, `web/surface/`, `web/workspace/` and `web/app/`, with their specs, is a full word (rename; stage 9, after W8, W12, W13 and W14; added 2026-12-13).** `names.json` allows 104 names under `web/views/`, 36 under `web/editor/`, 35 under `web/app/`, 24 under `web/window/`, 11 under `web/surface/` and 2 under `web/workspace/`. Each becomes a full word with its callers in the same commit; the entries leave `scripts/baselines/entries/window-editor-W15.json`. Gate: `check_names.py` names no file under those folders; `npx tsx harness/golden_master.ts --compare` identical.

## 5. What this layer needs from other layers

- **Controller.** A `RunRecord` type on the surface (record root, starter, writable, ParentLink) and one
  `attach(runRecord)` for `attachExisting`, `attachRun` and `attachRecordRoot`; the registry's
  subscription per pane kept (`useController.ts:85`) as the one `PaneView` source; a file-changed
  count that counts `HarnessToolResult` edits and not reads (controller card 16, for window-editor D2); `Input.setBeforeSend` (today `setBeforeTurn`, controller card 3) as the Input's pre-send step, exported from `web/controller/index.ts`; the back-compat
  calls on `window.__vm` (`pickDriver`, `pickWorkspace`, `pickBundle`, `pickControls`,
  `endSession`, `interruptTurn`, `setActive`) replaced by calls on a named pane's controller (window-editor D6,
  W1). It also takes the 17 specs in section 2 marked "the controller layer's tests". W5, window-editor D3, window-editor D4
  and window-editor D5 wait for `RunRecord` and `attach`.
- **Hosts and workspace.** `web/workspace/file_changes.ts`, which takes `EDIT_TOOLS`,
  `insideWorkspace` and `harnessFiles` (`derive/follow.ts:23-56`) so the controller's count and
  `views/workspace_calls.ts` read one list of file-editing calls; `workspace_calls.ts` imports them
  from it. The Workspace id on the wire, so Documents key by Workspace and path
  (ruling 7); the file routes the editor calls (`/file`, `/diff`, `/files`, `/files/find`,
  `/files/list`, `/files/watch`, `/bytes`, `/lines`, `/search`, `/search/replace`) addressed by
  Workspace. Stage 7 lands these before E1.
- **Orchestration.** The manifest field names of a RunRecord's initials (driver, version, workspace,
  bundle, length, tone) so W3's names match; ParentLink as data the window reads, for W4.
- **Daemon.** The decision on defect 7 for window-editor D7; the one follow route for window-editor D5; the PUT `/file` route's
  default codec, to settle window-editor D1's spec.
- **Electron main.** The menu command names stay one list with `surface/menu_commands.ts`
  (`shell.ts:39`, `reveal.ts:110`); it takes `build_commits.spec.ts` and `invariants.spec.ts`.
- **Test harness.** Selectors and globals that name `web/app/` or `web/reveal/` paths move with
  M1-M7 and W8; the `test:unit` and coverage globs; the gates that read `__substrateEditor`,
  `__substrateCodeParses`, `__vm`, `__vmTape` and `__noTranscriptWindowing` keep working.

## 6. Where the full read contradicts the master plan or the draft

1. **Master section 7, the `surface/` layer.** Settled: the master's chain reads window → editor →
   views → surface → controller. Its list of what `surface/` holds names the store, viewer
   settings, find, the context menu, the Input draft and bar, tiling and the view hook; this plan
   also puts `appearance/*`, `menu_commands`, `control_notes` and `FindBar.tsx` there (section
   1.1), and asks the master's list to name them.
2. **Master section 7, "Only `RecordView` writes per-record state."** Settled by master ruling 12:
   the four incremental caches (`derive/stream_index.ts:329-336`, `derive/record_index.ts:101-108`,
   `reveal/transcript/Transcript.tsx:83-90`, `reveal/activity.ts:31`) are Views in `views/` that
   read `RecordView`'s arrays. This plan moves them unchanged.
3. **Master section 7, "No `composite_of`, `childSid` or `runRoot` outside the ParentLink
   module."** `runRoot` here marks a pane that shows a run's record read-only, and PANE_BOUND
   reports it as `binding: record` (`App.tsx:1006-1008`), and PANE_DRAWN as `state: record`
   (1037). That is a Binding's kind, not a parent link. W5 keeps it as `Binding.kind`, so the check
   holds without moving that meaning into ParentLink.
4. **Master section 8, "a child opened from the picker gets a second pane: window card W5."**
   Confirmed and wider: the records page and the session deep link have the same gap (window-editor D4).
5. *Settled:* master ruling 14 now says sixteen (`PLAN-2026-12-10-master-refactor.md:91`). **Master section 5, scope.** 19 specs in this part test other layers: two are Electron main's
   (`build_commits`, `invariants`) and 17 are the controller's (`sdd_send_loss` and 16 of the 32 in
   `reveal/__tests__`, `before_turn` among them), plus `turn_state`'s controller half
   (section 2). Master ruling 14 says seventeen in `reveal/__tests__` plus `sdd_send_loss`; the
   rows in section 2 (361-392) give sixteen, so the master's count is asked to read sixteen.
6. **The draft's W7 deleted `TWEAK_PROPS` and `AppProps`.** `App.tsx:135-137` records that sprint
   334 restored them under the 2026-11-05 ruling that a refactor may not remove what the dc-runtime
   template had. `reveal.ts:94` mounts `App` with no props, so they are inert, but deleting them is
   a behaviour decision this plan does not take. They move to `design_tool_props.ts`. Removing them
   is a separate card if the ruling is lifted.
7. **The draft's other errors, corrected here.** It put the sign-in terminal, the input bar, the
   find bar, settings and the pixel anchor in `window/` (contradicted by `Row.tsx:21`,
   `EditorView.tsx:15-16, 28`, `reveal_text.ts:5`). It counted three saves (five: section 4, E2).
   It mapped `sdd_send_loss.spec` and `before_turn.spec` to the editor's save (they test
   `vm/instrumentation/sdd.ts` and `vm/controller/turns.ts`), and `build_commits.spec` and
   `invariants.spec` to window state (they test `electron/`). It put `Hunk` in `editor/document.ts`,
   which `views/` could not import. It kept `widgets.ts`, which nothing uses.


**W11. A folder attachment carries its file list (stage 5, before orchestration's attachment change in O-31 and before hosts and workspace H-9).** A chip already carries `text` for a line range (`web/app/state/input_bar.ts:27`, `Chip.text`), which the daemon uses in place of reading the file (`daemon/sessions/attachments.py:113`, `given`). A folder chip (`web/app/editor/chips.ts:18`, `folderChip`) now carries the folder's file list the same way, read from the service host's listing (`files/list`, the request quick open uses). The daemon's second copy of the file listing (`daemon/workspace/listing.py`) then has no use, and hosts and workspace H-9 deletes it. Spec: a folder chip's Input carries the list; the folder attachment test in `tests/test_turn_attachments_*.py` sends the list and gets the same text as today. Gate: `sent_message_chips`.
