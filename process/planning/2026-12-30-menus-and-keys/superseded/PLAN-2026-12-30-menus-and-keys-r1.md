# PLAN: every command in a menu, every key shown, one list of commands

*2026-12-30, round 1. From `RESEARCH-2026-12-30-menus-and-keys-r2.md`. The Architect, 2026-12-30: the menus should hold every option in the right place, as VS Code and Mac apps do; the keys are listed nowhere; ⌘T and ⌘E seem to do nothing; the transcript's find counts matches and cannot move to them; the clash `menu.ts` fears "seems like a red herring … already solved"; add a command palette and keys for each pane (eight at most).*

## 1. The design

One list of commands, in `src/shared/commands.ts`. Each command has an id, a title, its menu and place, its key, and where it applies (always; editor; a running session; and so on). Three things read the list, and nothing else defines a command or a key:

1. **The menu bar** (`src/main/menu.ts`): every command is an item showing its key. VS Code's pattern (`menubar.ts`, research section 5): an item fired by its key sends the key to the window (`menu:key`); a click sends the command (`menu:command`). The window resolves either by the focus, as `window_keys.ts` does today. The `menu.ts` comment on keys that "compete" goes.
2. **The command palette** (⇧⌘P): a searchable list of every command with its key; ↵ runs one.
3. **A key list page** (Help ▸ Keyboard Shortcuts): every key in the window, grouped by menu, read from the list. The keys of section 3 of the research (the input bar, the picker, Quick Open, find, the code editor's bindings) are listed there too, as text in the list, since they belong to their own boxes.

Items that do nothing where the focus is are disabled, not hidden: the window tells the main process when the focus changes (the editor opens or shuts, a session starts or ends), and the menu sets `enabled` (Apple: "disable the action instead of hiding it"). Show and hide items are checkboxes whose state follows the window.

## 2. The menus

In Apple's order, with VS Code's Go menu and one app menu for sessions between View and Window (Apple: app-specific menus sit there).

| Menu | Items (key) |
| --- | --- |
| **Substrate** | About Substrate; Settings… (⌘,); Services; Hide Substrate (⌘H); Hide Others (⌥⌘H); Show All; Quit Substrate (⌘Q) |
| **File** | New Window (⌘N); New Session (⌘T); Open Record… (⌘O); Save (⌘S, editor); Close Pane (⌘W); Close Window (⇧⌘W) |
| **Edit** | Undo (⌘Z); Redo (⇧⌘Z); Cut, Copy, Paste, Paste and Match Style, Delete, Select All; Find ▸ Find (⌘F), Find Next (⌘G), Find Previous (⇧⌘G), Replace (⌥⌘F, editor), Search Workspace (⇧⌘F, editor); Add Selection to Prompt (⌥A, editor); Substitutions ▸; Speech ▸ |
| **View** | Command Palette… (⇧⌘P); Meta (⇧⌘M) ✓; Editor (⇧⌘E) ✓; Assays (⇧⌘A) ✓; Tool Output Expanded (⌥⌘O) ✓; Thinking Open (⌥⌘T) ✓; Editor Layout ▸ Left Column (⌥⌘L), Right Column (⌥⌘R), Bottom Panel (⌘J), Dock Terminal Right, Swap Sides, Focus; Reveal ▸ Pause (⌥⌘.), Jump to End (⇧⌥⌘.), Faster (⌘]), Slower (⌘[); Enter Full Screen (⌃⌘F); Actual Size (⌘0), Zoom In (⌘+), Zoom Out (⌘-) |
| **Go** | Quick Open… (⌘P, editor); Pane 1 … Pane 8 (⌘1 … ⌘8); Next Pane (⌃Tab); Previous Pane (⌃⇧Tab); Split Right (⌘D); Split Down (⇧⌘D) |
| **Session** | Model… (opens `/model`); Thinking… (opens `/think`); Rename… (opens `/name`); Interrupt (⌘.; Esc also); Stop After This Tool (⇧Esc, shown in the title); End Session |
| **Window** | Minimize (⌘M); Zoom; Bring All to Front |
| **Help** | Keyboard Shortcuts; Substrate Website; Developer ▸ Reload (⌘R), Toggle Developer Tools (⌥⌘I) |

Reload and the developer tools move from View to Help ▸ Developer, as VS Code keeps them, so ⌘R stays but no longer sits among the user's views.

## 3. Keys that change, and why

| Command | Key now | Key after | Why |
| --- | --- | --- | --- |
| Minimize | none | ⌘M | Apple's standard key |
| Meta | ⌘M | ⇧⌘M | frees ⌘M |
| Tool output | ⌘E | ⌥⌘O | ⌘E is Apple's "use selection for find" |
| Thinking | ⌘T | ⌥⌘T | ⌘T becomes New Session, the new-tab key of Mac apps |
| Assays | ⌘3 | ⇧⌘A | ⌘1–⌘8 become the panes |
| Interrupt | Esc | ⌘. and Esc | ⌘. is Apple's "cancel an operation" |
| Pause the reveal | ⌘. | ⌥⌘. | frees ⌘. |
| Jump to the reveal's end | ⇧⌘. | ⇧⌥⌘. | follows the pause |
| Find next / previous | none | ⌘G / ⇧⌘G; ↵ / ⇧↵ in the find bar | Apple's standard keys |

Unchanged because they are VS Code's own: ⌘P, ⌘J, ⌥⌘F, ⇧⌘F, ⇧⌘E. Unchanged because they are iTerm's: ⌘D, ⇧⌘D. The code editor's vim and nano bindings keep their own keys, nano's Control keys among them.

## 4. Requirements

| Id | Text |
| --- | --- |
| MK1 | Every command in the window is in `src/shared/commands.ts`, and every menu item, palette entry and key comes from it. |
| MK2 | Every menu item shows its key; a key fired from the menu runs the same action as the key pressed in the window, chosen by the focus. |
| MK3 | The menus hold the items of section 2, in that order; items that do nothing where the focus is are disabled; show and hide items carry a check that follows the window. |
| MK4 | The keys of section 3 change as listed. |
| MK5 | ⇧⌘P opens a command palette listing every command with its key; typing narrows it; ↵ runs the lit command. |
| MK6 | ⌘1–⌘8 focus panes 1–8; ⌃Tab and ⌃⇧Tab the next and previous pane; a key for a pane that does not exist does nothing. |
| MK7 | ⌘T opens a new session in a new pane, through the picker, as splitting does. |
| MK8 | The transcript's find: ↵ and ⌘G go to the next match, ⇧↵ and ⇧⌘G the previous; the current match is marked and scrolled into view; the count reads "3 of 12". |
| MK9 | Help ▸ Keyboard Shortcuts opens a page listing every key, grouped by menu, with the keys of the boxes (research section 3). |
| MK10 | Every key and menu item has a gate in the built app that presses it and checks what changes on the screen: ⌘E's and ⌘T's replacements expand and collapse tool and thinking rows that are on screen; the reveal keys pause and speed a reply as it is typed out. |

## 5. Cards

Each card is one concept, writes its tests and gates first and shows them failing, and follows `standards/python-form.md` where it touches Python. Builders run on Sonnet at high effort; each gate is modeled on an existing gate named in its card.

| Card | Concept | Requirements |
| --- | --- | --- |
| A | `src/shared/commands.ts`, the one list, with today's commands and keys unchanged; `menu.ts` and `window_keys.ts` read it | MK1 |
| B | the menu shows every key and sends `menu:key`; the window resolves it by focus | MK2 |
| C | the menus of section 2; disabled and checked items follow the window | MK3 |
| D | the key changes of section 3, with a gate per moved key | MK4, MK10 |
| E | the transcript's find steps through matches | MK8 |
| F | panes by number and New Session | MK6, MK7 |
| G | the command palette | MK5 |
| H | the Keyboard Shortcuts page | MK9 |

## 6. When it is finished

Every command the window has is in one list; every menu item shows its key; every key has a gate in the built app that passes; ⇧⌘P and Help ▸ Keyboard Shortcuts list them all.
