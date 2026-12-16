import {
  buildCustomGradient,
  buildGradient,
  colorForWeight,
  formatWeight,
  GRADIENT_PRESETS,
  interpolateGradient,
  normalizeHex,
  normalizeWeight,
  toLeafletGradient
} from '../src/webparts/sharepointPowerCharts/data/heatColor';

describe('heatColor: presets', () => {
  it('ships six curated presets, each with ordered stops in [0,1]', () => {
    expect(GRADIENT_PRESETS.length).toBe(6);
    const ids = GRADIENT_PRESETS.map((p) => p.id);
    expect(ids).toContain('viridis');
    expect(ids).toContain('inferno');
    expect(ids).toContain('turbo');
    expect(ids).toContain('blueRed');
    expect(ids).toContain('traffic');
    expect(ids).toContain('coolWarm');
    for (const p of GRADIENT_PRESETS) {
      expect(p.stops.length).toBeGreaterThanOrEqual(2);
      expect(p.stops[0].t).toBe(0);
      expect(p.stops[p.stops.length - 1].t).toBe(1);
      for (let i = 1; i < p.stops.length; i++) {
        expect(p.stops[i].t).toBeGreaterThan(p.stops[i - 1].t);
      }
    }
  });

  it('buildGradient falls back to the default preset for unknown ids', () => {
    const fallback = buildGradient('nope' as unknown as never);
    const def = buildGradient('blueRed');
    expect(fallback.stops).toEqual(def.stops);
  });
});

describe('heatColor: hex normalisation', () => {
  it('normalises #rrggbb and #rgb, lowercases, rejects garbage', () => {
    expect(normalizeHex('#ABCDEF')).toBe('#abcdef');
    expect(normalizeHex('#f00')).toBe('#ff0000');
    expect(normalizeHex('red')).toBe('#000000');
    expect(normalizeHex('')).toBe('#000000');
    expect(normalizeHex(null as unknown as never)).toBe('#000000');
  });
});

describe('heatColor: custom gradient', () => {
  it('sorts stops by t and clamps positions', () => {
    const spec = buildCustomGradient([
      { t: 1, color: '#ff0000' },
      { t: -0.2, color: '#0000ff' },
      { t: 0.5, color: '#00ff00' }
    ]);
    expect(spec).not.toBeNull();
    const stops = spec!.stops;
    expect(stops[0].t).toBe(0);
    expect(stops[1].t).toBe(0.5);
    expect(stops[2].t).toBe(1);
    expect(stops[0].color).toBe('#0000ff');
    expect(stops[2].color).toBe('#ff0000');
  });

  it('returns null for fewer than two usable stops', () => {
    expect(buildCustomGradient(undefined)).toBeNull();
    expect(buildCustomGradient([{ t: 0, color: '#000000' }])).toBeNull();
    expect(buildCustomGradient([{ t: 0, color: '#000000' }, { t: NaN, color: '#fff' }])).toBeNull();
  });
});

describe('heatColor: interpolation', () => {
  const spec = buildGradient('blueRed');

  it('returns endpoint colours at the ends and clamps outside', () => {
    expect(interpolateGradient(spec, 0)).toBe('#2c7bb6');
    expect(interpolateGradient(spec, 1)).toBe('#d7191c');
    expect(interpolateGradient(spec, -5)).toBe('#2c7bb6');
    expect(interpolateGradient(spec, 5)).toBe('#d7191c');
  });

  it('interpolates linearly between stops', () => {
    // blueRed: #2c7bb6 (t=0) -> #ffffbf (t=0.5) -> #d7191c (t=1)
    expect(interpolateGradient(spec, 0.5)).toBe('#ffffbf');
    const mid = interpolateGradient(spec, 0.25);
    // halfway between #2c7bb6 and #ffffbf in RGB: (44+255)/2=150, (123+255)/2=189, (182+191)/2=187
    expect(mid).toBe('#96bdbb');
  });

  it('handles a two-stop gradient and an empty spec', () => {
    const two = { stops: [{ t: 0, color: '#000000' }, { t: 1, color: '#ffffff' }] };
    expect(interpolateGradient(two, 0.5)).toBe('#808080');
    expect(interpolateGradient({ stops: [] }, 0.5)).toBe('#000000');
  });
});

describe('heatColor: domain normalisation', () => {
  it('maps linearly over the domain and clamps', () => {
    expect(normalizeWeight(5, 0, 10)).toBe(0.5);
    expect(normalizeWeight(0, 0, 10)).toBe(0);
    expect(normalizeWeight(10, 0, 10)).toBe(1);
    expect(normalizeWeight(-3, 0, 10)).toBe(0);
    expect(normalizeWeight(13, 0, 10)).toBe(1);
  });

  it('supports negative domains', () => {
    expect(normalizeWeight(0, -10, 10)).toBe(0.5);
    expect(normalizeWeight(-10, -10, 10)).toBe(0);
  });

  it('pins min === max to mid-gradient (review R3)', () => {
    expect(normalizeWeight(7, 7, 7)).toBe(0.5);
    expect(normalizeWeight(7, 0, 0)).toBe(0.5);
  });

  it('falls back to linear for log scale on non-positive domains', () => {
    expect(normalizeWeight(5, -10, 10, { logScale: true })).toBe(0.75);
    expect(normalizeWeight(5, 0, 10, { logScale: true })).toBe(0.5);
  });

  it('applies log scaling on positive domains', () => {
    // log domain [1, 100]: weight 10 -> (log10 - log1)/(log100 - log1) = 0.5
    expect(normalizeWeight(10, 1, 100, { logScale: true })).toBeCloseTo(0.5, 10);
    expect(normalizeWeight(1, 1, 100, { logScale: true })).toBe(0);
    expect(normalizeWeight(100, 1, 100, { logScale: true })).toBe(1);
  });

  it('colorForWeight combines domain + gradient', () => {
    const spec = buildGradient('blueRed');
    expect(colorForWeight(spec, 0, 0, 10)).toBe('#2c7bb6');
    expect(colorForWeight(spec, 10, 0, 10)).toBe('#d7191c');
    expect(colorForWeight(spec, 5, 0, 10)).toBe('#ffffbf');
  });
});

describe('heatColor: leaflet.heat bridge', () => {
  it('converts stops to a position->colour map with 0 and 1 anchors', () => {
    const spec = buildGradient('traffic');
    const g = toLeafletGradient(spec);
    expect(g[0]).toBe('#1a9641');
    expect(g[0.5]).toBe('#fee08b');
    expect(g[1]).toBe('#d7191c');
  });

  it('adds the 0/1 anchors when stops do not cover them', () => {
    const spec = { stops: [{ t: 0.2, color: '#123456' }, { t: 0.8, color: '#abcdef' }] };
    const g = toLeafletGradient(spec);
    expect(g[0]).toBe('#123456');
    expect(g[1]).toBe('#abcdef');
    expect(g[0.2]).toBe('#123456');
    expect(g[0.8]).toBe('#abcdef');
  });
});

describe('heatColor: formatting', () => {
  it('formats weights compactly and handles edge values', () => {
    expect(formatWeight(0)).toBe('0');
    expect(formatWeight(12.5)).toBe('12.5');
    expect(formatWeight(12.0)).toBe('12');
    expect(formatWeight(0.125)).toBe('0.13');
    expect(formatWeight(123456)).toBe('1.23e+5');
    expect(formatWeight(NaN)).toBe('—');
  });
});