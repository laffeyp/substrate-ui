// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { ciede2000, lab } from "./colour_difference";
import type { Image } from "./png";

export type Rgb = [number, number, number];

export interface ColourBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DIVIDER: Rgb = [0x2d, 0x2f, 0x33];
const DIVIDER_TOLERANCE = 3;
const ACCENT_BLUE_OVER_RED = 45;
const ACCENT_BLUE_FLOOR = 140;
const CORNER_INSET = { x: 3, y: 6, width: 8, height: 3 };

function offsetOf(image: Image, column: number, row: number): number {
  return (row * image.width + column) * 4;
}

function within(image: Image, offset: number, colour: Rgb, tolerance: number): boolean {
  return colour.every(
    (channel, index) => Math.abs(image.data[offset + index] - channel) < tolerance,
  );
}

export function averageColour(image: Image, scale: number, box: ColourBox): Rgb {
  let red = 0,
    green = 0,
    blue = 0,
    count = 0;
  const right = Math.floor((box.x + box.width) * scale);
  const bottom = Math.floor((box.y + box.height) * scale);
  for (let row = Math.ceil(box.y * scale); row < bottom; row++) {
    for (let column = Math.ceil(box.x * scale); column < right; column++) {
      const offset = offsetOf(image, column, row);
      red += image.data[offset];
      green += image.data[offset + 1];
      blue += image.data[offset + 2];
      count++;
    }
  }
  if (!count) throw new Error("an empty box was sampled");
  return [Math.round(red / count), Math.round(green / count), Math.round(blue / count)];
}

function boxHolds(
  image: Image,
  pixelRatio: number,
  box: number[],
  colour: Rgb,
  tolerance: number,
): boolean {
  const [left, top, width, height] = box;
  const right = Math.round((left + width) * pixelRatio);
  const bottom = Math.round((top + height) * pixelRatio);
  for (let row = Math.round(top * pixelRatio); row < bottom; row++) {
    for (let column = Math.round(left * pixelRatio); column < right; column++) {
      if (within(image, offsetOf(image, column, row), colour, tolerance)) return true;
    }
  }
  return false;
}

export function boxesHoldingColour(
  image: Image,
  pixelRatio: number,
  boxes: number[][],
  colour: Rgb,
  tolerance = 20,
): number {
  return boxes.filter((box) => boxHolds(image, pixelRatio, box, colour, tolerance)).length;
}

function onDivider(image: Image, column: number, row: number): boolean {
  return within(image, offsetOf(image, column, row), DIVIDER, DIVIDER_TOLERANCE);
}

export function verticalDividerPositions(
  image: Image,
  pixelRatio: number,
  rowAt: number,
): number[] {
  const row = Math.round(rowAt * pixelRatio);
  const positions: number[] = [];
  for (let column = 1; column < image.width; column++) {
    if (onDivider(image, column, row) && !onDivider(image, column - 1, row)) {
      positions.push(Math.round(column / pixelRatio));
    }
  }
  return positions;
}

export function lowestHorizontalDivider(
  image: Image,
  pixelRatio: number,
  columnAt: number,
  top: number,
  bottom: number,
): number | null {
  const column = Math.round(columnAt * pixelRatio);
  for (let row = Math.round(bottom * pixelRatio) - 1; row > Math.round(top * pixelRatio); row--) {
    if (onDivider(image, column, row)) return Math.round(row / pixelRatio);
  }
  return null;
}

function isAccent(image: Image, offset: number): boolean {
  const blueOverRed = image.data[offset + 2] - image.data[offset];
  return blueOverRed >= ACCENT_BLUE_OVER_RED && image.data[offset + 2] > ACCENT_BLUE_FLOOR;
}

export function accentAt(image: Image, column: number, row: number): boolean {
  return isAccent(image, offsetOf(image, column, row));
}

export function accentPixelCount(image: Image): number {
  let count = 0;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    if (isAccent(image, offset)) count++;
  }
  return count;
}

export interface Ink {
  rgb: Rgb;
  pixels: number;
}

export function hexColour(hex: string): Rgb {
  const channel = (start: number): number => parseInt(hex.slice(start, start + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

export function cssColour(css: string): Rgb {
  const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
}

export function inkOf(image: Image, ground: Rgb, cut: number): Ink {
  const far: Rgb[] = [];
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const colour: Rgb = [image.data[offset], image.data[offset + 1], image.data[offset + 2]];
    if (ciede2000(colour, ground) > cut) far.push(colour);
  }
  if (!far.length) return { rgb: [0, 0, 0], pixels: 0 };
  const median = (channel: 0 | 1 | 2): number =>
    far.map((colour) => colour[channel]).sort((low, high) => low - high)[
      Math.floor(far.length / 2)
    ];
  return { rgb: [median(0), median(1), median(2)], pixels: far.length };
}

export function cornerAverage(image: Image, scale: number, element: ColourBox): Rgb {
  return averageColour(image, scale, {
    x: element.x + CORNER_INSET.x,
    y: element.y + CORNER_INSET.y,
    width: CORNER_INSET.width,
    height: CORNER_INSET.height,
  });
}

/** The lightness (CIE L*) of a box's text: the mean of its brightest 1% of pixels, the glyphs'
 * inked cores (a short row is mostly ground). */
export function textLightness(image: Image, scale: number, box: ColourBox): number {
  const lightnesses: number[] = [];
  for (let row = Math.ceil(box.y * scale); row < Math.floor((box.y + box.height) * scale); row++)
    for (
      let column = Math.ceil(box.x * scale);
      column < Math.floor((box.x + box.width) * scale);
      column++
    ) {
      const offset = offsetOf(image, column, row);
      lightnesses.push(
        lab([image.data[offset], image.data[offset + 1], image.data[offset + 2]])[0],
      );
    }
  lightnesses.sort((high, low) => low - high);
  const core = lightnesses.slice(0, Math.max(1, Math.floor(lightnesses.length * 0.01)));
  return core.reduce((sum, value) => sum + value, 0) / core.length;
}

/** The pitch, in CSS pixels, between the starts of consecutive text lines in `box`, read from the
 * pixels. */
export function linePitch(
  image: Image,
  scale: number,
  box: ColourBox,
): { pitch: number[]; lines: number } {
  const left = Math.ceil(box.x * scale),
    right = Math.floor((box.x + box.width) * scale),
    top = Math.floor(box.y * scale),
    bottom = Math.ceil((box.y + box.height) * scale);
  const brightness = (column: number, row: number) => {
    const offset = offsetOf(image, column, row);
    return image.data[offset] + image.data[offset + 1] + image.data[offset + 2];
  };
  const ground = brightness(right - 2, top + 1);
  const hasInk: boolean[] = [];
  for (let row = top; row < bottom; row++) {
    let inked = 0;
    for (let column = left; column < right; column++)
      if (Math.abs(brightness(column, row) - ground) > 90) inked++;
    hasInk.push(inked > 2);
  }
  const starts: number[] = [];
  for (let row = 0; row < hasInk.length; row++)
    if (hasInk[row] && (row === 0 || !hasInk[row - 1])) starts.push(row);
  // A text line can hold two bands (a letter's dot, an accent): starts closer than 8 CSS px belong
  // to one line.
  const lines = starts.filter(
    (start, position) => position === 0 || start - starts[position - 1] > 8 * scale,
  );
  const pitch = lines
    .slice(1)
    .map((start, position) => Math.round(((start - lines[position]) / scale) * 10) / 10);
  return { pitch, lines: lines.length };
}
