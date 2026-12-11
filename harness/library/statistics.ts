// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export interface Distribution {
  n: number;
  p50: number;
  p99: number;
  max: number;
}

function ascending(values: number[]): number[] {
  return [...values].sort((first, second) => first - second);
}

export function median(values: number[]): number {
  const sorted = ascending(values);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function p90(values: number[]): number {
  return ascending(values)[Math.ceil(0.9 * values.length) - 1];
}

export function nearestRank(sorted: number[], quantile: number): number {
  if (!sorted.length) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.ceil(quantile * sorted.length) - 1)];
}

export function distribution(values: number[]): Distribution {
  const sorted = ascending(values);
  return {
    n: sorted.length,
    p50: nearestRank(sorted, 0.5),
    p99: nearestRank(sorted, 0.99),
    max: sorted.length ? sorted[sorted.length - 1] : NaN,
  };
}

export function round(value: number, places = 1): number {
  return Math.round(value * 10 ** places) / 10 ** places;
}

export function formatRounded(value: number, places = 1): string {
  return Number.isFinite(value) ? String(round(value, places)) : "n/a";
}

export function formatMilliseconds(value: number): string {
  return formatRounded(value);
}

export function distributionLine(spread: Distribution): string {
  const { n, p50, p99, max } = spread;
  const [low, high, top] = [p50, p99, max].map(formatMilliseconds);
  return `n=${n} p50 ${low} p99 ${high} max ${top} ms`;
}

export function slope(points: [number, number][]): number | null {
  if (points.length < 2) return null;
  const count = points.length;
  const meanX = points.reduce((sum, point) => sum + point[0], 0) / count;
  const meanY = points.reduce((sum, point) => sum + point[1], 0) / count;
  const spreadX = points.reduce((sum, point) => sum + (point[0] - meanX) ** 2, 0);
  if (!spreadX) return null;
  return points.reduce((sum, point) => sum + (point[0] - meanX) * (point[1] - meanY), 0) / spreadX;
}
