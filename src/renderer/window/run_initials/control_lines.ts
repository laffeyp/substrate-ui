// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The choices on the pane picker's GUIDANCE, LENGTH and TONE lines, each with its note, and the
// place on the LENGTH and TONE lines where the light starts.

import {
  GUIDANCE_AUTO_META,
  GUIDANCE_META,
  LENGTH_META,
  TONE_META,
} from "../../surface/control_notes";
import {
  GUIDANCE_LEVEL_BUNDLES,
  LENGTH_DEFAULT,
  LengthPosition,
  TONE_DEFAULT,
  TonePosition,
} from "../../vocabulary/controls.gen";

export interface ChoiceOption {
  label: string;
  meta: string;
}
export interface GuidanceOption extends ChoiceOption {
  level: string | null;
  bundle: string | null;
}
export interface ValueOption extends ChoiceOption {
  value: string;
}
export type SelKey = "guidanceSel" | "lengthSel" | "toneSel";

export const GUIDANCE_OPTIONS: GuidanceOption[] = [
  { level: null, bundle: null, label: "auto", meta: GUIDANCE_AUTO_META },
  ...Object.entries(GUIDANCE_LEVEL_BUNDLES).map(([level, bundle]) => ({
    level,
    bundle,
    label: level,
    meta: GUIDANCE_META[level] || "",
  })),
];
export const LENGTH_OPTIONS: ValueOption[] = Object.values(LengthPosition).map((value) => ({
  value,
  label: value,
  meta: LENGTH_META[value] || "",
}));
export const TONE_OPTIONS: ValueOption[] = Object.values(TonePosition).map((value) => ({
  value,
  label: value,
  meta: TONE_META[value] || "",
}));

const placeOf = (options: ValueOption[], value: string): number =>
  options.findIndex((option) => option.value === value);

export const LENGTH_DEFAULT_AT = placeOf(LENGTH_OPTIONS, LENGTH_DEFAULT);
export const TONE_DEFAULT_AT = placeOf(TONE_OPTIONS, TONE_DEFAULT);
