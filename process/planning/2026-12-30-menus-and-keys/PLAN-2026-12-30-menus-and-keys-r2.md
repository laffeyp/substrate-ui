# PLAN: every command in a menu, every key shown, one list of commands

*2026-12-30, round 2. Supersedes round 1 (`superseded/`), which moved keys and added a "New Session" command. The Architect, 2026-12-30: "we are NOT changing the key commands"; "the assay one can change"; a new pane is a new pane and a new window is a new window, and the plan does not redefine the app. From `RESEARCH-2026-12-30-menus-and-keys-r2.md`. Also asked for: the menus hold every option in the right place, as VS Code and Mac apps do; the keys are listed; the transcript's find steps through its matches; a command palette; keys for each pane (eight at most); the clash `menu.ts` fears is already solved by VS Code's pattern.*

## 1. The design

One list of commands, in `src/shared/commands.ts`. Each command has an id, a title, its menu and place, its key, and where it applies (always; the editor; a running session). Three things read the list, and nothing else defines a command or a key:

1. **The menu bar** (`src/main/menu.ts`): every command is an item showing its key. VS Code's pattern (research section 5): an item fired by its key sends the key to the window; a click sends the command. The window resolves either by the focus, as `window_keys.ts` does today. The comment in `menu.ts` about keys that "compete" goes.
2. **The command palette** (⇧⌘P): a searchable list of every command with its key; ↵ runs one.
3. **Help ▸ Keyboard Shortcuts**: a page listing every key, grouped by menu, read from the list, with the keys that belong to their own boxes (research section 3: the input bar, the picker, Quick Open, find in file, the code editor's bindings) as text.

Items that do nothing where the focus is are disabled, not hidden (Apple: "disable the action instead of hiding it"); the window tells the main process when the focus changes. Show and hide items carry a check that follows the window.

## 2. The menus

Every key in this table is the key the app uses today, except the three marked new and Assays.

| Menu | Items (key) |
| --- | --- |
| **Substrate** | About Substrate; Settings… (⌘,); Services; Hide Substrate (⌘H); Hide Others (⌥⌘H); Show All; Quit Substrate (⌘Q) |
| **File** | New Window (⌘N); Open Record… (⌘O); Save (⌘S, editor); Close Pane (⌘W); Close Window (⇧⌘W) |
| **Edit** | Undo (⌘Z); Redo (⇧⌘Z); Cut, Copy, Paste, Paste and Match Style, Delete, Select All; Find ▸ Find (⌘F), Find Next (⌘G, new), Find Previous (⇧⌘G, new), Replace (⌥⌘F, editor), Search Workspace (⇧⌘F, editor), Find in Files Tree (⌥⌘F, editor tree); Add Selection to Prompt (⌥A, editor); Substitutions ▸; Speech ▸ |
| **View** | Command Palette… (⇧⌘P, new); Meta (⌘M) ✓; Editor (⇧⌘E) ✓; Assays (⇧⌘A) ✓; Tool Output Expanded (⌘E) ✓; Thinking Open (⌘T) ✓; Editor Layout ▸ Left Column (⌥⌘L), Right Column (⌥⌘R), Bottom Panel (⌘J), Dock Terminal Right, Swap Sides, Focus; Reveal ▸ Pause (⌘.), Jump to End (⇧⌘.), Faster (⌘]), Slower (⌘[), Thinking Faster (⇧⌘]), Thinking Slower (⇧⌘[); Toggle Full Screen (⌃⌘F); Actual Size (⌘0), Zoom In (⌘+), Zoom Out (⌘-) |
| **Go** | Quick Open… (⌘P, editor); Pane 1 … Pane 8 (⌘1 … ⌘8, new); Split Right (⌘D); Split Down (⇧⌘D) |
| **Session** | Model… (opens `/model`); Thinking… (opens `/think`); Rename… (opens `/name`); Interrupt (Esc); Stop After This Tool (⇧Esc); End Session (`/exit`) |
| **Window** | Minimize (no key: ⌘M is Meta); Zoom; Bring All to Front |
| **Help** | Keyboard Shortcuts; Substrate Website; Developer ▸ Reload (⌘R), Toggle Developer Tools (⌥⌘I) |

Reload and the developer tools move from View to Help ▸ Developer, as VS Code keeps them; their keys stay.

## 3. Keys

- **Unchanged:** every key the app has today (research section 2), and the code editor's standard, vim and nano bindings.
- **Moved:** Assays, from ⌘3 to ⇧⌘A, which the app does not use, so that ⌘1–⌘8 are the panes.
- **New:** ⇧⌘P, the command palette; ⌘1–⌘8, focus pane 1–8 (a key for a pane that does not exist does nothing); ⌘G and ⇧⌘G, and ↵ and ⇧↵ in the find bar, the next and previous match.

## 4. Requirements

| Id | Text |
| --- | --- |
| MK1 | Every command in the window is in `src/shared/commands.ts`, and every menu item, palette entry and key comes from it. |
| MK2 | Every menu item shows its key; a key fired from the menu runs the same action as the key pressed in the window, chosen by the focus. |
| MK3 | The menus hold the items of section 2, in that order; items that do nothing where the focus is are disabled; show and hide items carry a check that follows the window. |
| MK4 | Every key of today is unchanged, except Assays on ⇧⌘A. |
| MK5 | ⇧⌘P opens a command palette listing every command with its key; typing narrows it; ↵ runs the lit command. |
| MK6 | ⌘1–⌘8 focus panes 1–8. |
| MK7 | The transcript's find: ↵ and ⌘G go to the next match, ⇧↵ and ⇧⌘G the previous; the current match is marked and scrolled into view; the count reads "3 of 12". |
| MK8 | Help ▸ Keyboard Shortcuts lists every key, grouped by menu, with the keys of the boxes. |
| MK9 | Every key and menu item has a gate in the built app that presses it and checks what changes on the screen, ⌘E, ⌘T and the reveal keys among them. A key that changes nothing on the screen is reported, not shipped silently. |

## 5. Cards

Each card is one concept, writes its tests and gates first and shows them failing, and follows `standards/python-form.md` where it touches Python. Builders run on Sonnet at high effort; each gate is modeled on an existing gate named in its card.

| Card | Concept | Requirements |
| --- | --- | --- |
| A | `src/shared/commands.ts`, the one list, with today's commands and keys; `menu.ts` and `window_keys.ts` read it | MK1, MK4 |
| B | the menu shows every key and sends the key back to the window, VS Code's pattern | MK2 |
| C | the menus of section 2; disabled and checked items follow the window | MK3 |
| D | a gate for every key of today, ⌘E, ⌘T and the reveal keys first | MK9 |
| E | the transcript's find steps through matches | MK7 |
| F | ⌘1–⌘8 and Assays on ⇧⌘A | MK4, MK6 |
| G | the command palette | MK5 |
| H | the Keyboard Shortcuts page | MK8 |

## 6. When it is finished

Every command the window has is in one list; every menu item shows its key; every key has a gate in the built app that passes; ⇧⌘P and Help ▸ Keyboard Shortcuts list them all.
