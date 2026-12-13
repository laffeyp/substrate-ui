// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the centre's parts share: its refs, its store and the helpers over them.

import type * as React from "react";
import type { EditorView } from "@codemirror/view";
import type { Look, Scheme } from "../../../surface/appearance/look";
import type { groupEditor } from "../../../editor/editor_groups";
import type { Binding } from "../../../surface/viewer_settings";

export interface CentreContext {
  paneId: number;
  sessionId: string;
  editor: ReturnType<typeof groupEditor>;
  view: React.MutableRefObject<EditorView | null>;
  shown: React.MutableRefObject<string | null>;
  host: React.RefObject<HTMLDivElement>;
  key: (rel: string) => string;
  unsaved: (rel: string | null) => boolean;
  markUnsaved: (rel: string, on: boolean) => void;
  against: (rel: string, text: string) => { plus: number; minus: number; base: string } | null;
  takeJump: () => void;
  now: React.MutableRefObject<{ binding: Binding; look: Look; matches: boolean; scheme: Scheme }>;
}
