// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";

export const drawnTreeRows = (win: Page) =>
  win.evaluate<string[]>(
    "Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })",
  );
export const drawnCodeText = (win: Page) =>
  win.evaluate<string>(
    "(function () { var h = Array.from(document.querySelectorAll('[data-editor-code]')).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector('[data-editor-code]'); var r = h && h.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()",
  );
export const drawnActiveTab = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })()",
  );

export const bytesRowText = (win: Page, path: string, row: number) =>
  win.evaluate<string | null>(
    `(function () { var e = document.querySelector('[data-bytes-view="${path}"] [data-bytes-row="${row}"]'); return e ? e.textContent : null; })()`,
  );
