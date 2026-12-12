import { computeSpc, spcSignals } from '../src/webparts/sharepointPowerCharts/data/spc';

/**
 * SPC math: control limits (centre/UCL/LCL, sigma from MR-bar / d2),
 * runs-rule flags (R1..R5) and insufficient-data returns (issue #18).
 */

const D2 = 1.128;

describe('computeSpc — control limits', () => {
  it('computes centre, sigma and symmetric limits from the mean moving range', () => {
    // Values 10..19: every moving range is 1, so MR-bar = 1 and sigma = 1/1.128.
    const values = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    const stats = computeSpc(values);
    expect(stats).not.toBeNull();
    const s = stats as NonNullable<ReturnType<typeof computeSpc>>;
    expect(s.n).toBe(10);
    expect(s.center).toBeCloseTo(14.5, 10);
    expect(s.sigma).toBeCloseTo(1 / D2, 10);
    expect(s.ucl).toBeCloseTo(s.center + 3 * s.sigma, 10);
    expect(s.lcl).toBeCloseTo(s.center - 3 * s.sigma, 10);
  });

  it('returns null for fewer than two points', () => {
    expect(computeSpc([])).toBeNull();
    expect(computeSpc([5])).toBeNull();
  });

  it('returns null when fewer than two finite points exist', () => {
    expect(computeSpc([NaN, NaN])).toBeNull();
    expect(computeSpc([1, NaN, undefined as unknown as number])).toBeNull();
  });

  it('returns null when no moving range can be estimated', () => {
    // Two finite points separated by a non-finite gap cannot form a range.
    expect(computeSpc([1, NaN, 2])).toBeNull();
  });

  it('treats a zero moving range as sigma 0 with no spurious flags', () => {
    const stats = computeSpc([7, 7, 7, 7]);
    expect(stats).not.toBeNull();
    const s = stats as NonNullable<ReturnType<typeof computeSpc>>;
    expect(s.sigma).toBe(0);
    expect(s.ucl).toBe(7);
    expect(s.lcl).toBe(7);
    expect(s.flags.every((f) => f.length === 0)).toBe(true);
  });
});

describe('computeSpc — runs rules', () => {
  // Base series: 12 points alternating 0/2 around centre 1 (MR-bar = 2,
  // sigma = 2/1.128 ≈ 1.773). z of a 0 is ≈ -0.564, of a 2 is ≈ +0.564.
  const base = [0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2];

  it('flags nothing on a stable in-control series', () => {
    const stats = computeSpc(base);
    expect(stats).not.toBeNull();
    const s = stats as NonNullable<ReturnType<typeof computeSpc>>;
    expect(s.flags.every((f) => f.length === 0)).toBe(true);
  });

  it('R1: flags a single point beyond ±3 sigma', () => {
    const values = base.slice();
    values[5] = 40; // far beyond UCL
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    expect(s.flags[5]).toContain('R1');
  });

  it('R2: flags 2-of-3 points beyond ±2 sigma on the same side', () => {
    // Stable base (centre 0, sigma ≈ 1), then two points beyond -2 sigma
    // within one 3-window. The spike keeps the following range large so the
    // dips stay past 2 sigma despite the inflated MR-bar; the longer tail
    // pulls the centre back near the base so no R4 window interferes.
    // (The spike itself trips R1; R2 is asserted independently of it.)
    const values = [0, 1, 0, 1, 0, 1, -5, 1, -5, 12, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0];
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const r2 = s.flags.reduce((acc: number[], f, i) => (f.indexOf('R2') >= 0 ? acc.concat(i) : acc), []);
    expect(r2).toContain(6);
    expect(r2).toContain(8);
  });

  it('R3: flags 4-of-5 points beyond ±1 sigma on the same side', () => {
    // Stable base (centre 0, sigma ≈ 1), then four consecutive points beyond
    // +1 sigma inside one 5-window.
    const values = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2, 0, 1];
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const r3 = s.flags.reduce((acc: number[], f, i) => (f.indexOf('R3') >= 0 ? acc.concat(i) : acc), []);
    expect(r3).toContain(8);
    expect(r3).toContain(11);
  });

  it('R4: flags 8 consecutive points on the same side of centre', () => {
    // 13 identical points (centre = value, sigma 0 → z = 0) then one spike:
    // the centre shifts up so every point before it sits strictly below.
    // Windows [0..7] … [5..12] all qualify, so indices 0–12 are flagged.
    const values = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 20];
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const r4 = s.flags.reduce((acc: number[], f, i) => (f.indexOf('R4') >= 0 ? acc.concat(i) : acc), []);
    expect(r4).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('R5: flags a 6-point monotonic trend', () => {
    const values = [5, 5, 6, 7, 8, 9, 10, 5, 5, 5, 5, 5];
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const r5 = s.flags.reduce((acc: number[], f, i) => (f.indexOf('R5') >= 0 ? acc.concat(i) : acc), []);
    expect(r5.length).toBeGreaterThanOrEqual(6);
  });

  it('never flags the same rule twice on one point', () => {
    const values = [5, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60];
    const s = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    s.flags.forEach((codes) => {
      expect(new Set(codes).size).toBe(codes.length);
    });
  });
});

describe('spcSignals', () => {
  it('omits unflagged points and labels direction by side of centre', () => {
    const values = [0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2];
    values[11] = 40; // R1 spike above centre
    const stats = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const signals = spcSignals(stats, values);
    expect(signals.length).toBeGreaterThan(0);
    signals.forEach((sig) => {
      expect(stats.flags[sig.index].length).toBeGreaterThan(0);
      expect(sig.direction).toBe(sig.value >= stats.center ? 'Rising' : 'Falling');
    });
    expect(signals.some((sig) => sig.index === 11 && sig.direction === 'Rising')).toBe(true);
  });

  it('skips flagged points whose value is not finite', () => {
    const values = [0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2];
    values[3] = NaN;
    const stats = computeSpc(values) as NonNullable<ReturnType<typeof computeSpc>>;
    const signals = spcSignals(stats, values);
    expect(signals.every((sig) => Number.isFinite(sig.value))).toBe(true);
  });
});