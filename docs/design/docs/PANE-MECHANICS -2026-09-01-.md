# Pane Mechanics — the rules, enumerated

*2026-08-31 · companion to DESIGN-DECISIONS D39/D42. What pane dragging IS, programmatically, so the build phase implements rules, not vibes. Prototype v6 implements the zone system; the pairwise-divider rule needs the split-tree layout (build phase).*

## Grab

- Grab surface: anywhere on a pane's header that is not a control (name, driver ▾, ⌥, records, studio, ⌃`). No drag handle exists.
- On grab: a ghost of the pane follows the cursor (the drag image), unfocused panes stay dimmed.

## Drop zones (per hovered pane, by thirds) — STANDARD semantics

| Cursor region | Zone | Action |
|---|---|---|
| left 30% | W | the dragged pane becomes the LEFT HALF of the target (splits it vertically) |
| right 30% | E | becomes the target's right half |
| top 30% (middle band) | N | becomes the target's top half (splits it horizontally) |
| bottom 30% (middle band) | S | becomes the target's bottom half |
| center | C | swap places exactly |

- The highlighted half-region IS the contract: what lights up is exactly the space the dragged pane will occupy. The source's old spot closes up (the layout re-flows).
- These are the standard terminal/editor semantics (iTerm pane drag, VS Code editor-group drag); no bespoke push/insert rules.
- **Grid approximation until FD-2**: edge drops today reorder the dragged pane to that side of the target within the fixed grid (the closest representable behavior); true drop-splits require the split-tree layout and ship with FD-2. Center-swap is exact today.
- Grid bound stays 4×2 = 8 (D35); drops never create sessions.

## Dividers

- Basic drag (unmodified): resizes ONLY the two panes adjacent to the grabbed boundary segment. **Requires the split-tree layout model — flagged FD-2**: the current uniform grid can only move whole column/row lines.
- Modifier-drag (⌥ held, or the current behavior until FD-2 lands): full-line drag — moves the entire column/row boundary across all rows/columns at once. Kept deliberately as the "coordinated" mode.

## iTerm vs Ghostty — what we take from each

- **iTerm's model**: panes are a recursive split TREE (every split divides one pane in two), dividers are per-split (inherently pairwise — the behavior we want as basic), arrangements are saveable objects (our collection, D57), and every action has an explicit menu/keystroke path.
- **Ghostty's model**: zero-configuration defaults, splits as a tree with directional new-split commands, unfocused-split dimming (adopted — focus is brightness, no outline), platform-native feel over custom chrome, and features hidden until needed rather than surfaced as UI (our D40).
- **The synthesis**: iTerm's tree/pairwise geometry + Ghostty's restraint and dimming, plus the one thing neither has — every pane is a durable session on a record, so any rearrangement is pure layout, never lifecycle.

## Invariants

1. Dragging never creates or destroys a session (layout ≠ lifecycle).
2. ≤ 8 panes; minimum pane sizes hold through every drop and resize.
3. Focus follows the moved pane.
4. No drop target ambiguity: exactly one zone is live at a time, always previewed before commit.
5. Esc during a drag cancels it (build phase).

## Open (FD-2 and friends)

- FD-2: split-tree layout to enable pairwise dividers and true drop-splits (a drop that CREATES a split rather than reordering — deferred with it).
- Modifier key final choice (⌥ proposed).
- Drop-on-half creating new splits vs reorder-only (reorder-only until FD-2).
