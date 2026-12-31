# RESEARCH: Substrate's menus and keyboard shortcuts, against Apple's guidelines and VS Code

*2026-12-30, round 2. Supersedes round 1 (`superseded/`), which a review of the same day found incomplete: the order in which Electron hands a key to the page and to the menu, the shortcuts Electron's role items carry, every key outside `window_keys.ts`, the context menus, and two clashes with Apple's standard keys. The Architect, 2026-12-30: the menus should hold every option in the right place, "just as VS Code would or any program on Mac would"; the key commands are "not really listed anywhere"; and "I don't think command t does anything … How much of this is just mush that doesn't do anything?" This document holds facts from the code and the sources named; it decides nothing.*

## 1. The menu bar today

`src/main/menu.ts` at `0465416a`. Shortcuts in brackets come from Electron's role defaults (`shell/browser/api/electron_api_menu_roles.cc`, lines 53–100).

| Menu | Items, in order (shortcut) |
| --- | --- |
| substrate (lower case) | About; Settings… (none); Services; Hide (⌘H), Hide Others (⌥⌘H), Show All; Quit (⌘Q) |
| File | New Window (⌘N); Open Record… (⌘O; with the picker showing, it chooses a folder); Save (⌘S; outside the editor it is refused, `window_commands.ts:82–85`); Close Pane (⌘W); Close Window (⇧⌘W) |
| Edit | Undo (⌘Z), Redo (⇧⌘Z), routed to the editor or the page (`window_commands.ts:86–87, 104–108`); Cut (⌘X), Copy (⌘C), Paste (⌘V), Paste and Match Style (⌥⇧⌘V), Delete, Select All (⌘A); Substitutions ▸; Speech ▸ |
| View | Meta; Assays; Editor; Dock Terminal Right; Swap Sides; Focus (none of these six shows a shortcut or a check, and the titles do not change with the state); Toggle Full Screen (⌃⌘F); Actual Size (⌘0), Zoom In (⌘+), Zoom Out (⌘-); Reload (⌘R); Toggle Developer Tools (⌥⌘I) |
| Go | Quick Open (none) |
| Window | Minimize (no ⌘M: a custom item, because the `minimize` role would bring ⌘M, which toggles Meta); Zoom; Bring All to Front |
| Help | empty |

Quick Open, Dock Terminal Right, Swap Sides and Focus do nothing outside the editor (`window_commands.ts:75–79`) and are never disabled. One command reaches the window outside the menu: `leave-editor` (`surface/menu_commands.ts:23`, sent from `editor/focused_group.ts:36`).

## 2. The keys the window handles (`window_keys.ts`), none shown in any menu, and whether anything tests them

"Gates" counted action names (`git grep -l <action>`), not key presses, and so missed the gates that press these keys. Corrected 2026-12-31: every key in this table is pressed in the built app by a gate that passed at `60513d7d`: `reveal_keys` (⌘] ⌘[ ⇧⌘] ⇧⌘[ ⌘T), `tool_output_toggle` (⌘E), `editor_folds` (⌥⌘L ⌥⌘R ⌘J), `find_counts_transcript` (⌘F), `reveal_timing` (⌘. ⇧⌘.). ⌘E and ⌘T act on tool cards and thinking rows already on screen.

| Key | Action | Where | Gates |
| --- | --- | --- | --- |
| ⌘M | Meta view | anywhere | 6 |
| ⌘E | tool output expanded or collapsed (`toggleToolOutputMode`); changes only tool rows on screen | anywhere | 0 |
| ⌘T | thinking rows open or shut (`toggleThinkingOpen`); changes only thinking rows on screen | anywhere | 0 |
| ⇧⌘E | editor view and back | anywhere | 3 |
| ⌘D / ⇧⌘D | split pane right / down; in the editor, split the editor group | anywhere (extra modifiers also match, line 126) | 3 |
| ⌘F | find in the transcript; in the editor's code, find in file; in the editor's terminal, the window's find | per focus | 0 for the transcript find |
| ⌥⌘F | in the editor: replace (code focused) or find in the file tree (tree focused) | editor | 2 (tree) |
| ⇧⌘F | search the workspace | editor | 4 |
| ⌘P | Quick Open | editor | 2 |
| ⌥⌘L, ⌥⌘R, ⌘J | fold the left, right, bottom column | editor | 0 |
| ⌥A | add the selection to the prompt | editor code | 1 |
| ⌘, | Settings | anywhere | 24 |
| ⌘3 | Assays | anywhere | 1 |
| ⌘] / ⌘[ (⇧ for thinking) | the reveal speed up / down by 10 | outside the editor | 0 |
| ⌘. / ⇧⌘. | pause or resume the reveal / jump to its end | outside the editor | 0 |
| Esc | close the right-click menu; else find, dialog, cards, page, in that order; else interrupt the running turn (⇧Esc: stop after this tool); in the editor with vim binding, vim's | anywhere | 27 |
| ⌃C | interrupt, in an empty text box | text box | — |

The transcript's find (`surface/FindBar.tsx`, `surface/find.ts`) shows how many matches there are (`findCount`, line 35) and nothing else: it handles no key, so ↵, ⇧↵, ↑, ↓, ⌘G and ⇧⌘G do not move to a match, no match is marked as the current one, and nothing scrolls to it (the Architect, 2026-12-30: "It tells you there's X matching lines, but then it doesn't … take you to them"). The editor's find in file does step through matches with ↵ and ⇧↵ (section 3).

"The reveal" (`views/transcript/text_reveal.ts`): Substrate types a streamed reply onto the screen at a set speed rather than all at once. ⌘. pauses and resumes the typing, ⇧⌘. jumps to the end, ⌘] and ⌘[ change the speed. They act only while a reply is being typed out.

## 3. Keys handled elsewhere

- Input bar (`surface/input/input_draft.ts:214–306`): ↵ sends; ⇧↵ a new line; Tab completes a slash command; ↑ ↓ ↵ Esc work the slash list; ↑ ↓ walk the sent-message history; Backspace at the start removes the last chip.
- Pane picker (`window/run_initials/picker_keys.ts:172–186, 233`): ↑ ↓ ← → ↵ Esc in the model column; Tab fills the path.
- Top bar rename (`window/TopBar.tsx:61–62`): ↵ saves, Esc cancels.
- Quick Open (`editor/QuickOpen.tsx:110–122`): ↑ ↓ ↵ Esc; ⌘↵ and ⌘-click open the file differently from ↵.
- Find in file (`editor/InspectorFind.tsx:51–54, 69, 119`): ↵ / ⇧↵ next / previous match, Esc closes, ↵ in the replace box replaces.
- Bytes view (`editor/BytesView.tsx:214–235`): arrows, Home, End, digits.
- Editor terminal (`editor/EditorTerminal.tsx:49–52`): printable keys go to the input bar.
- Transcript (`views/transcript/use_scroll_anchor.ts:281–288`): scroll keys release the scroll anchor.
- Sign-in terminal (`views/transcript/SignInTerminal.tsx:219`): its own key translation.
- Tree find and workspace search fields (`editor/TreeFindBar.tsx:55`, `editor/SearchFields.tsx:59`).
- The code editor (`editor/codemirror/key_bindings.ts`): the standard binding is CodeMirror's `defaultKeymap` and `historyKeymap` (line 89); the vim binding is `@replit/codemirror-vim`, `:w` saves (lines 93–97); the nano binding uses ⌃O save, ⌃K cut, ⌃U paste, ⌃X leave, ⌃G help (lines 102–129).
- Context menus, one renderer menu (`surface/context_menu.ts:58`): the editor tab (`editor/Tab.tsx:15–45`: add to prompt, show source or rendered, split right, split down, close, close others); the file tree (`editor/TreeRow.tsx:169`), the code (`editor/EditorCentre.tsx:344`) and search results (`editor/SearchResults.tsx:42`): add to prompt.
- The slash commands, listed by `/help` (`controller/input/slash_commands.ts`): `/model`, `/think`, `/guidance`, `/length`, `/tone`, `/handoff`, `/name`, `/language`, `/exit` and the rest. They have no menu item and no key.

No page, menu or command lists the keys of sections 2 and 3 (`git grep -i "keyboard shortcuts\|key commands" src/renderer` finds none).

## 4. Electron 44 (`package.json`: `^44.9.1`)

- `docs/api/menu-item.md:46`: `registerAccelerator` is "_Linux_ _Windows_ — If false, the accelerator won't be registered with the system, but it will still be displayed." On macOS a shortcut a menu item shows is registered. Line 42: `acceleratorWorksWhenHidden`, macOS, default true: a hidden item's shortcut still fires.
- `docs/api/web-contents.md:749–751`, `before-input-event`: "Emitted before dispatching the `keydown` and `keyup` events in the page. Calling `event.preventDefault` will prevent the page `keydown`/`keyup` events and the menu shortcuts." `setIgnoreMenuShortcuts` turns off the menu shortcuts alone. The page's key events and the menu's shortcuts are separate stages; the documentation does not state their order.
- `docs/tutorial/menus.md`: "When specifying a `role` on macOS, `label` and `accelerator` are the only options that will affect the menu item."
- `key_actions.ts:273` already calls `preventDefault` on every key the window acts on.

## 5. VS Code, an Electron app on macOS

`src/vs/platform/menubar/electron-main/menubar.ts` (microsoft/vscode, main):

- `withKeybinding` (854–884): a menu item whose binding the system can show carries it as its `accelerator` (861–864); one it cannot show has the key appended to its label in brackets (866–874).
- `createMenuItem` (710–718): an item fired by its shortcut (`event.triggeredByAccelerator`) sends the key, not the command: `vscode:runKeybinding` (842–843); a click sends the command, `vscode:runAction` (839–840).
- The window: `src/vs/workbench/electron-browser/window.ts:200–206` handles `vscode:runKeybinding` with `keybindingService.dispatchByUserSettingsLabel(…, activeElement)`, resolving the key against the focused element.
- Top-level menus, in order: the app menu, File (311), Edit, Selection (328), View, Go, Run (354), Terminal (362), Window (371), Help (382).
- Keys VS Code has that Substrate lacks a counterpart for: ⇧⌘P, the command palette, which lists every command with its key; ⌘1–⌘9, focus editor group 1–9; ⌘K ⌘S, a page listing every key binding.

## 6. Apple's Human Interface Guidelines

"The menu bar":

- Order: the app menu, File, Edit, Format, View, app-specific menus, Window, Help.
- "Always show the same set of menu items … If a menu bar item isn't actionable, disable the action instead of hiding it."
- "Support the keyboard shortcuts defined for the standard menu items you include."
- The app menu shows the app's name.
- Edit: Undo, Redo, Cut, Copy, Paste, Paste and Match Style, Delete, Select All, Find ▸ (Find, Find and Replace, Find Next, Find Previous, Use Selection for Find, Jump to Selection), Spelling and Grammar ▸, Substitutions ▸, Transformations ▸, Speech ▸. "Determine whether Find menu items belong in the Edit menu … might be more appropriate in the File menu."
- View: "Ensure that each show/hide item title reflects the current state", e.g. Show Toolbar / Hide Toolbar; Enter/Exit Full Screen.
- App-specific menus sit between View and Window: "Even when commands are available elsewhere in your app, it's important to list them in the menu bar … lets you assign keyboard shortcuts to them."
- Window: "Provide a Window menu even if your app has only one window. Include the Minimize and Zoom menu items so people using Full Keyboard Access can use the keyboard." "Consider including menu items for showing and hiding panels."
- Help: the app's help; keep its items few.

"Keyboards": standard shortcuts that Substrate's keys meet.

| Key | Apple's standard action | Substrate |
| --- | --- | --- |
| ⌘M | Minimize the active window | Meta view |
| ⌘E | Use the selection for a find | tool output |
| ⌘T | Display the Fonts window | thinking rows |
| ⌘. | Cancel an operation | pause the reveal |
| ⌘J | Scroll to a selection | fold the editor's bottom |
| ⌘P | Display the Print dialog | Quick Open (editor) |
| ⌥⌘F | Jump to the search field | replace; tree find (editor) |
| ⌘G / ⇧⌘G | Find next / previous | nothing |
| ⌘? | open the Help menu | nothing |
| ⌥⌘M | Minimize all windows | nothing |
| ⌘, ⌘F ⌘W ⌘N ⌘O ⌘S ⌘Z ⇧⌘Z ⌘H ⌘Q | the standard actions | the same |

"Prefer the Command key as the main modifier … Shift … secondary … Option … sparingly … Avoid using the Control key as a modifier." The nano binding's ⌃ keys are nano's own.

## 7. Sources

Read 2026-12-30, main branches: electron/electron `docs/api/menu-item.md`, `docs/api/web-contents.md`, `docs/tutorial/menus.md`, `shell/browser/api/electron_api_menu_roles.cc`; microsoft/vscode `src/vs/platform/menubar/electron-main/menubar.ts`, `src/vs/workbench/electron-browser/window.ts`; Apple Human Interface Guidelines "The menu bar" and "Keyboards" (change logs June 9, 2025). The VS Code window lines and the section 3 code lines come from a review of 2026-12-30.
