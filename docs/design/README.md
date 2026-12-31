# The designs of the app

*2026-12-25. Copied from the Claude Design project "Substrate UI redesign exploration", exported 2026-12-20; v13 of the sheet added turn 28 here, v14 turn 29. The newest version of each design stands in this folder; every earlier one is in `superseded/`.*

Open any `.dc.html` file directly in a browser; it needs only the `support.js` beside it.

| File or folder | What it is |
| --- | --- |
| `Substrate Shell Directions v14.dc.html` | The design document as full-size frames, newest turn on top: turn 29, the menu bar, the command palette, the keys listed and find that steps; turn 28, the opening picker in three screens. It loads `support.js`, `ios-frame.jsx`, `assets/` and `refs/` |
| `Substrate Prototype v7.dc.html` | The clickable app. It reads the records in `fixtures/` |
| `language-designs/` | The designs of the language views, with their decisions D74–D80 |
| `docs/` | The written documents, each the latest of its kind: `DESIGN-SPEC -2026-11-04- r6.md` is the spec, and `DESIGN-DECISIONS -through 2026-11-04-.md` holds D1–D98 with their reasons |
| `assets/`, `refs/` | The art and the reference screenshots the sheet shows |
| `fixtures/` | The `.record` folders the prototype reads |
| `tools/` | `lang-data.js` and `lang-views.js`, the generators behind the data-true frames |

`superseded/` holds Shell Directions v1 to v13, Prototype v1 to v6, the earlier rounds of the spec, the decisions and the planning analysis, and the design project's handoff package of 2026-11-05: its README, BLACKBOARD, KIT_DIARY and its own fixtures. The superseded sheets load their art from `assets/` and `refs/` beside them, which stand here at the root, so they open without it.
