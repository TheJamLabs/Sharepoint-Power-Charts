/**
 * Pure colour model for the geographic heat map block.
 *
 * Everything here is deterministic string/number math — no canvas, no DOM —
 * so it is fully unit-testable under jest 26 (house convention: the tested
 * surface is pure modules; the map itself lives behind the HeatMapBlock
 * boundary). Mirrors the colour features of best-in-class heat-map controls:
 * named multi-stop gradient presets, custom min/mid/max stops, explicit
 * domain with linear/log intensity scaling.
 */

import { AggregationType, GradientPresetId } from './types';

/** A gradient stop: position t in [0,1] mapped to a hex colour. */
export interface ColorStop {
  t: number;
  color: string;
}

/** An ordered gradient: stops sorted by t, at least two entries. */
export interface GradientSpec {
  stops: ColorStop[];
}

export interface GradientPreset {
  id: GradientPresetId;
  label: string;
  stops: ColorStop[];
}

/**
 * Curated presets (data-viz colours; see DESIGN.md). blueRed and traffic are
 * the classic "cool → hot" heat ramps; viridis/inferno/turbo are the
 * perceptually-uniform scientific ramps; coolWarm mirrors diverging schemes.
 */
export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'blueRed',
    label: 'Blue → Red (classic heat)',
    stops: [
      { t: 0, color: '#2c7bb6' },
      { t: 0.5, color: '#ffffbf' },
      { t: 1, color: '#d7191c' }
    ]
  },
  {
    id: 'traffic',
    label: 'Green → Yellow → Red (traffic)',
    stops: [
      { t: 0, color: '#1a9641' },
      { t: 0.5, color: '#fee08b' },
      { t: 1, color: '#d7191c' }
    ]
  },
  {
    id: 'viridis',
    label: 'Viridis (perceptual)',
    stops: [
      { t: 0, color: '#440154' },
      { t: 0.25, color: '#3b528b' },
      { t: 0.5, color: '#21918c' },
      { t: 0.75, color: '#5ec962' },
      { t: 1, color: '#fde725' }
    ]
  },
  {
    id: 'inferno',
    label: 'Inferno (perceptual)',
    stops: [
      { t: 0, color: '#000004' },
      { t: 0.25, color: '#420a68' },
      { t: 0.5, color: '#932667' },
      { t: 0.75, color: '#f76808' },
      { t: 1, color: '#fcffa4' }
    ]
  },
  {
    id: 'turbo',
    label: 'Turbo (perceptual)',
    stops: [
      { t: 0, color: '#30123b' },
      { t: 0.25, color: '#28bceb' },
      { t: 0.5, color: '#a4fc3c' },
      { t: 0.75, color: '#fb7e21' },
      { t: 1, color: '#7a0403' }
    ]
  },
  {
    id: 'coolWarm',
    label: 'Cool → Warm (diverging)',
    stops: [
      { t: 0, color: '#3b4cc0' },
      { t: 0.5, color: '#dddddd' },
      { t: 1, color: '#b40426' }
    ]
  }
];

export const DEFAULT_PRESET: GradientPresetId = 'blueRed';

// ---------------------------------------------------------------------------
// Parsing / building
// ---------------------------------------------------------------------------

function clamp01(t: number): number {
  if (!isFinite(t)) {
    return 0;
  }
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Normalise a hex colour to '#rrggbb' (lowercase). Falls back to '#000000'. */
export function normalizeHex(color: string): string {
  if (typeof color !== 'string') {
    return '#000000';
  }
  const c = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) {
    return c;
  }
  if (/^#[0-9a-f]{3}$/.test(c)) {
    return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
  }
  return '#000000';
}

/**
 * Build a GradientSpec from a preset id. Unknown ids fall back to the default
 * preset so a stale config can never crash the render.
 */
export function buildGradient(preset: GradientPresetId): GradientSpec {
  const found = GRADIENT_PRESETS.filter((p) => p.id === preset)[0];
  const source = found || GRADIENT_PRESETS.filter((p) => p.id === DEFAULT_PRESET)[0];
  return { stops: source.stops.map((s) => ({ t: clamp01(s.t), color: normalizeHex(s.color) })) };
}

/**
 * Build a GradientSpec from custom stops (the wizard's min/mid/max colour
 * pickers produce this shape). Stops are sorted by t and clamped; invalid or
 * degenerate input (fewer than 2 usable stops) falls back to the default
 * preset. Custom stops override the preset when present.
 */
export function buildCustomGradient(stops?: ColorStop[]): GradientSpec | null {
  if (!stops || stops.length < 2) {
    return null;
  }
  const usable = stops
    .filter((s) => s && isFinite(s.t))
    .map((s) => ({ t: clamp01(s.t), color: normalizeHex(s.color) }))
    .sort((a, b) => a.t - b.t);
  if (usable.length < 2) {
    return null;
  }
  return { stops: usable };
}

// ---------------------------------------------------------------------------
// Interpolation
// ---------------------------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const to2 = (v: number) => {
    const n = Math.round(Math.max(0, Math.min(255, v)));
    const hex = n.toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };
  return '#' + to2(r) + to2(g) + to2(b);
}

/**
 * Interpolate the gradient at t in [0,1] (clamped). Returns '#rrggbb'.
 * Between stops, linear RGB interpolation; outside the stop range, the edge
 * colour is held.
 */
export function interpolateGradient(spec: GradientSpec, t: number): string {
  const stops = spec.stops;
  if (!stops || stops.length === 0) {
    return '#000000';
  }
  const x = clamp01(t);
  if (x <= stops[0].t) {
    return normalizeHex(stops[0].color);
  }
  const last = stops[stops.length - 1];
  if (x >= last.t) {
    return normalizeHex(last.color);
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x >= a.t && x <= b.t) {
      const span = b.t - a.t;
      const f = span === 0 ? 0 : (x - a.t) / span;
      const ca = hexToRgb(a.color);
      const cb = hexToRgb(b.color);
      return rgbToHex(ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f);
    }
  }
  return normalizeHex(last.color);
}

// ---------------------------------------------------------------------------
// Domain normalisation (weight -> t)
// ---------------------------------------------------------------------------

export interface ColorScaleOptions {
  /** Explicit domain lower bound; defaults to the data minimum. */
  min?: number;
  /** Explicit domain upper bound; defaults to the data maximum. */
  max?: number;
  /** Log intensity scaling; falls back to linear when the domain is not > 0. */
  logScale?: boolean;
}

/**
 * Map a raw weight to t in [0,1] over the domain [min,max] (clamped).
 * Edge cases pinned by review R3:
 *  - min === max (or a non-finite domain) → t = 0.5 (mid-gradient, no crash);
 *  - logScale with min <= 0 → falls back to linear (log undefined there);
 *  - negative weights are legal: the domain simply spans negatives.
 */
export function normalizeWeight(w: number, min: number, max: number, opts?: ColorScaleOptions): number {
  const log = !!(opts && opts.logScale);
  const lo = isFinite(min as number) ? (min as number) : 0;
  const hi = isFinite(max as number) ? (max as number) : 0;
  if (!isFinite(w as number) || hi === lo) {
    return 0.5;
  }
  if (log) {
    if (lo <= 0 || hi <= 0) {
      // Linear fallback for non-positive domains.
      return clamp01((w - lo) / (hi - lo));
    }
    const lw = Math.log(Math.max(w, Number.MIN_VALUE));
    const llo = Math.log(lo);
    const lhi = Math.log(hi);
    if (lhi === llo) {
      return 0.5;
    }
    return clamp01((lw - llo) / (lhi - llo));
  }
  return clamp01((w - lo) / (hi - lo));
}

/** Colour for a raw weight over the domain — the one-call path used by the block. */
export function colorForWeight(spec: GradientSpec, w: number, min: number, max: number, opts?: ColorScaleOptions): string {
  return interpolateGradient(spec, normalizeWeight(w, min, max, opts));
}

// ---------------------------------------------------------------------------
// leaflet.heat bridge
// ---------------------------------------------------------------------------

/**
 * Convert a GradientSpec to leaflet.heat's gradient format: a map of
 * stop-position → colour (e.g. {0.4: '#000', 0.6: '#f00', 1: '#fff'}).
 * The single point where the pure model meets the plugin; unit-tested as a
 * pure data transformation.
 */
export function toLeafletGradient(spec: GradientSpec): Record<number, string> {
  const out: Record<number, string> = {};
  const stops = spec.stops || [];
  for (const s of stops) {
    out[clamp01(s.t)] = normalizeHex(s.color);
  }
  // leaflet.heat expects at least the 0 and 1 anchors to behave predictably.
  if (out[0] === undefined) {
    out[0] = normalizeHex(stops.length > 0 ? stops[0].color : '#000000');
  }
  if (out[1] === undefined) {
    out[1] = normalizeHex(stops.length > 0 ? stops[stops.length - 1].color : '#ffffff');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Formatting helpers (tooltip/legend)
// ---------------------------------------------------------------------------

/** Format a weight for tooltips/legend: compact, locale-independent. */
export function formatWeight(w: number): string {
  if (!isFinite(w)) {
    return '—';
  }
  const abs = Math.abs(w);
  if (abs !== 0 && (abs >= 100000 || abs < 0.01)) {
    return w.toExponential(2);
  }
  // Up to 2 decimals, trimming trailing zeros.
  const s = w.toFixed(2);
  return s.replace(/\.?0+$/, '');
}

/** Re-exported for convenience so callers need not import query.ts for aggs. */
export type { AggregationType };