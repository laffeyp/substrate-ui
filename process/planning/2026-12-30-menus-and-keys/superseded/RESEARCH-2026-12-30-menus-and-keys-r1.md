# RESEARCH: Substrate's menus and keyboard shortcuts, against Apple's guidelines and VS Code

*2026-12-30, round 1. The Architect, 2026-12-30: the top-bar menus should hold every option in the right place, "just as VS Code would or any program on Mac would", and the key commands (⌘D, ⇧⌘E and the rest) are "not really listed anywhere"; "a known kind of quantity". This document holds facts from the code and from the sources named; it decides nothing. The plan is written from it.*

## 1. What Substrate has today

Read at `08f73a4e`: `src/main/menu.ts` (the menu bar), `src/shared/menu_commands.ts` (the menu's commands), `src/renderer/window/window_keys.ts` (which action a key takes) and `src/renderer/window/key_actions.ts` (runs it).

### The menu bar (`src/main/menu.ts`)

| Menu | Items, in order (shortcut shown) |
| --- | --- |
| substrate (lower case) | About; Settings… (none); Services; Hide, Hide Others, Show All; Quit |
| File | New Window (⌘N); Open Record… (⌘O); Save (⌘S); Close Pane (⌘W); Close Window (⇧⌘W) |
| Edit | Undo (⌘Z); Redo (⇧⌘Z); Cut, Copy, Paste, Paste and Match Style, Delete, Select All; Substitutions ▸; Speech ▸ |
| View | Meta (none); Assays (none); Editor (none); Dock Terminal Right; Swap Sides; Focus; Toggle Full Screen; Actual Size, Zoom In, Zoom Out; Reload; Toggle Developer Tools |
| Go | Quick Open (none) |
| Window | Minimize (none); Zoom; Bring All to Front |
| Help | empty |

The file's header says why most items show no shortcut: "The renderer's keydown owns ⌘M, ⌘, ⌘D, ⌘E, ⌘F and ⌘3 … Meta, Assays and Settings… carry no accelerator: on macOS Electron cannot show a key without registering it (registerAccelerator is Linux/Windows only), and a registered one would compete with the renderer's handler for the same press." Minimize carries no ⌘M because ⌘M toggles Meta.

### The keys the window handles (`window_keys.ts`), none of them shown in any menu

| Key | Action | Where |
| --- | --- | --- |
| ⌘M | Meta view | anywhere |
| ⌘E | tool output shown or hidden | anywhere |
| ⌘T | thinking shown or hidden | anywhere |
| ⇧⌘E | editor view and back | anywhere |
| ⌘D / ⇧⌘D | split pane right / down; in the editor, split editor group right / down | anywhere |
| ⌘F | find; in the editor, find in file; ⌥⌘F replace | anywhere |
| ⇧⌘F | search the workspace | editor |
| ⌥⌘F | find in the file tree | editor, tree focused |
| ⌘P | Quick Open | editor |
| ⌥⌘L / ⌥⌘R / ⌘J | fold left / right / bottom column | editor |
| ⌥A | add the selection to the prompt | editor code |
| ⌘, | Settings | anywhere |
| ⌘3 | Assays | anywhere |
| ⌘] / ⌘[ (⇧ for thinking) | reply reveal rate up / down | outside the editor |
| ⌘. / ⇧⌘. | hold the reveal / jump to live | outside the editor |
| Esc | close find, dialog, cards, page, in that order; else interrupt the running turn (⇧Esc: stop after this tool) | anywhere |
| ⌃C | interrupt, in an empty text box | text box |
| arrows, ↵ | the records list; the picker; the language lens | per view |

No screen, page or command in the app lists these keys (`git grep -i "keyboard shortcuts\|key commands" src/renderer` finds none). The slash commands are listed by `/help`.

## 2. Electron (the version in `package.json`: `^44.9.1`)

`docs/api/menu-item.md` (electron/electron, main): `registerAccelerator` is marked "_Linux_ _Windows_ - If false, the accelerator won't be registered with the system, but it will still be displayed." On macOS a menu item that shows a shortcut registers it, and the shortcut fires the item. The code comment in `menu.ts` is correct.

## 3. VS Code, also an Electron app on macOS

`src/vs/platform/menubar/electron-main/menubar.ts` (microsoft/vscode, main):

- Every menu item that has a key binding carries it as its `accelerator` (`withKeybinding`, lines 857–884), so macOS shows and registers it.
- When the item fires from the key (`event.triggeredByAccelerator`), the main process sends the key, not the command, to the window: `vscode:runKeybinding` with the key's label (`createMenuItem`, lines 711–718; `runActionInRenderer`, 840–844). The window resolves the key by its own rules for the current context. When the item is clicked, it sends the command (`vscode:runAction`).
- A binding the system cannot show is appended to the label in brackets instead (lines 866–877).
- Its top-level menus, in order (lines 314–382): the app menu, File, Edit, Selection, View, Go, Run, Terminal, Window, Help.

So one owner per key is kept by making the menu the owner and having it hand the key back to the window, which still decides by context.

## 4. Apple's Human Interface Guidelines

"The menu bar" (developer.apple.com/design/human-interface-guidelines/the-menu-bar):

- Order: the app menu, File, Edit, Format, View, "App-specific menus, if any", Window, Help.
- "Always show the same set of menu items … If a menu bar item isn't actionable, disable the action instead of hiding it."
- "Support the keyboard shortcuts defined for the standard menu items you include."
- App menu: About, Settings…, app-level items, Services, Hide, Hide Others, Show All, Quit; the menu bar shows the app's name.
- View: "Ensure that each show/hide item title reflects the current state", e.g. Show Toolbar / Hide Toolbar; Enter/Exit Full Screen belongs here.
- App-specific menus: "Even when commands are available elsewhere in your app, it's important to list them in the menu bar … lets you assign keyboard shortcuts to them".
- Window: Minimize and Zoom are included; Bring All to Front; the open windows by name.
- Help: the app's help; "keep the total number of items … small".

"Keyboards" (developer.apple.com/design/human-interface-guidelines/keyboards), standard shortcuts that Substrate's keys meet:

| Key | Apple's standard action | Substrate today |
| --- | --- | --- |
| ⌘M | Minimize the active window | Meta view |
| ⌘E | Use the selection for a find | tool output shown or hidden |
| ⌘T | Display the Fonts window | thinking shown or hidden |
| ⌘. | Cancel an operation | hold the reveal |
| ⌘J | Scroll to a selection | fold the editor's bottom column |
| ⌘, | the app's settings window | Settings (same) |
| ⌘F, ⌘W, ⌘N, ⌘O, ⌘S, ⌘Z, ⇧⌘Z | Find, Close, New, Open, Save, Undo, Redo | the same |
| ⌘? | open the Help menu | nothing |

"Prefer the Command key as the main modifier … Shift … secondary … Option … sparingly … Avoid using the Control key as a modifier."

## 5. Sources

- electron/electron `docs/api/menu-item.md` and `docs/tutorial/keyboard-shortcuts.md`, main branch, read 2026-12-30.
- microsoft/vscode `src/vs/platform/menubar/electron-main/menubar.ts`, main branch, read 2026-12-30.
- Apple Human Interface Guidelines, "The menu bar" and "Keyboards", read 2026-12-30 (change logs dated June 9, 2025).
