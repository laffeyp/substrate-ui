// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The editor view's column sizes (sprint 414; roadmap 2026-11-09-code-editor r6, R10; spec r6 §5.1
// (5): "widths remembered per mode"). Each side column's width and the substrate terminal's height
// start at sheet frame 24a's measured sizes, change by dragging their edge, and are kept per mode
// in localStorage until collection restore keeps them (round 4). A drag never takes the centre
// below its minimum, where the prompt lives (D90), nor a column below what its header needs.

export type EditorMode = "code";
export interface EditorSizes {
  left: number;
  right: number;
  bottom: number;
  side: number;
}

export const DEFAULT_SIZES: EditorSizes = { left: 210, right: 300, bottom: 176, side: 380 };
export const MIN_SIDE = 120;
export const MIN_BOTTOM = 96;
export const CENTRE_MIN = 240;
export const CENTRE_MIN_HEIGHT = 120;

const key = (mode: EditorMode) => `substrate.editor.sizes.${mode}`;

export function loadSizes(mode: EditorMode, store: Pick<Storage, "getItem"> | null): EditorSizes {
  try {
    const raw = store?.getItem(key(mode));
    if (!raw) return { ...DEFAULT_SIZES };
    const v = JSON.parse(raw) as Partial<EditorSizes>;
    const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n);
    if ([v.left, v.right, v.bottom].every(ok))
      return {
        left: v.left!,
        right: v.right!,
        bottom: v.bottom!,
        side: ok(v.side) ? v.side! : DEFAULT_SIZES.side,
      };
  } catch {}
  return { ...DEFAULT_SIZES };
}

export function saveSizes(
  mode: EditorMode,
  sizes: EditorSizes,
  store: Pick<Storage, "setItem"> | null,
): void {
  try {
    store?.setItem(key(mode), JSON.stringify(sizes));
  } catch {}
}

export function clampSize(
  column: keyof EditorSizes,
  want: number,
  sizes: EditorSizes,
  view: { width: number; height: number },
  dockRight = false,
): number {
  if (column === "bottom")
    return Math.round(Math.max(MIN_BOTTOM, Math.min(want, view.height - CENTRE_MIN_HEIGHT)));
  const across = (["left", "right", "side"] as const).filter(
    (c) => c !== column && (c !== "side" || dockRight),
  );
  const others = across.reduce((n, c) => n + Math.max(MIN_SIDE, Math.min(sizes[c], view.width)), 0);
  return Math.round(Math.max(MIN_SIDE, Math.min(want, view.width - CENTRE_MIN - others)));
}
