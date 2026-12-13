// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A file's bytes as rows, in four forms (sprint 463; roadmap r13 E14;
// RESEARCH-2026-11-11-binary-files-and-highlighting). Each form follows the tool people read bytes
// with, as this machine prints the same bytes:
//   hex     `hexdump -C`: "00000000  89 50 4e 47 0d 0a 1a 0a  00 00 00 0d 49 48 44 52
//           |.PNG........IHDR|"
//   binary  `xxd -b`:     "00000000: 10001001 01010000 01001110 01000111 00001101 00001010  .PNG.."
//   octal   `od -b`:      "0000000   211 120 116 107 015 012 032 012 000 000 000 015 111 110 104
//           122"
//   text    the bytes as Latin-1, sixty-four a row, a dot for each control byte.
// Pure: no I/O, no state.

export const BYTES_FORMS = ["hex", "binary", "octal", "text"] as const;
export type BytesForm = (typeof BYTES_FORMS)[number];

export const ROW_BYTES: Record<BytesForm, number> = { hex: 16, binary: 6, octal: 16, text: 64 };

const shown = (b: number): string => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".");
const latin1 = (b: number): string =>
  b < 0x20 || (b >= 0x7f && b <= 0x9f) ? "." : String.fromCharCode(b);
const hex2 = (b: number): string => b.toString(16).padStart(2, "0");

export function bytesRow(form: BytesForm, offset: number, bytes: Uint8Array): string {
  const all = Array.from(bytes);
  if (form === "hex") {
    const cells = Array.from({ length: 16 }, (_, k) => (k < all.length ? hex2(all[k]) : "  "));
    const body = `${cells.slice(0, 8).join(" ")}  ${cells.slice(8).join(" ")}`;
    return `${offset.toString(16).padStart(8, "0")}  ${body}  |${all.map(shown).join("")}|`;
  }
  if (form === "binary") {
    const cells = Array.from({ length: 6 }, (_, k) =>
      k < all.length ? all[k].toString(2).padStart(8, "0") : "        ",
    );
    return `${offset.toString(16).padStart(8, "0")}: ${cells.join(" ")}  ${all.map(shown).join("")}`;
  }
  if (form === "octal")
    return `${offset.toString(8).padStart(7, "0")}   ${all.map((b) => b.toString(8).padStart(3, "0")).join(" ")}`;
  return all.map(latin1).join("");
}

export const rowCount = (form: BytesForm, size: number): number =>
  Math.ceil(size / ROW_BYTES[form]);

export const DIGIT_FORMS = ["hex", "binary", "octal"] as const;
export type DigitForm = (typeof DIGIT_FORMS)[number];
export const DIGITS: Record<DigitForm, number> = { hex: 2, binary: 8, octal: 3 };
const RADIX: Record<DigitForm, number> = { hex: 16, binary: 2, octal: 8 };
export const isDigitForm = (form: string): form is DigitForm =>
  (DIGIT_FORMS as readonly string[]).includes(form);

export function digitColumn(form: DigitForm, k: number, d: number): number {
  if (form === "hex") return 10 + k * 3 + (k >= 8 ? 1 : 0) + d;
  return 10 + k * (form === "binary" ? 9 : 4) + d;
}

export function typeDigit(form: DigitForm, byte: number, d: number, ch: string): number | null {
  const radix = RADIX[form];
  if (ch.length !== 1 || Number.isNaN(parseInt(ch, radix))) return null;
  const digits = byte.toString(radix).padStart(DIGITS[form], "0").split("");
  digits[d] = ch.toLowerCase();
  const out = parseInt(digits.join(""), radix);
  return out > 255 ? null : out;
}
