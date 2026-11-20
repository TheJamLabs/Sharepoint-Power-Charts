import { assessAssurance } from '../src/webparts/sharepointPowerCharts/data/assurance';

describe('assessAssurance', () => {
  it('cannot assess when no target is configured (empty sentence)', () => {
    const r = assessAssurance({ values: [10, 11, 12], label: 'Occupancy' });
    expect(r.verdict).toBe('cannot-assess');
    expect(r.sentence).toBe('');
  });

  it('cannot assess with fewer than two finite periods', () => {
    const r = assessAssurance({ assurance: { target: 10, polarity: 'high-is-good' }, values: [9], label: 'Occupancy' });
    expect(r.verdict).toBe('cannot-assess');
    expect(r.sentence).toContain('not enough periods');
  });

  it('is likely when most recent periods meet the target', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'high-is-good' },
      values: [12, 13, 14, 15],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('likely');
    expect(r.meeting).toBe(4);
    expect(r.total).toBe(4);
    expect(r.sentence).toContain('On track');
    expect(r.sentence).toContain('4 of 4 recent periods meet the target (≥ 10, higher is better)');
  });

  it('is unlikely when almost no periods meet the target', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'high-is-good' },
      values: [1, 2, 3],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('unlikely');
    expect(r.sentence).toContain('Off track');
    expect(r.sentence).toContain('0 of 3');
  });

  it('is mixed in between', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'high-is-good' },
      values: [9, 10, 11, 8, 9],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('mixed');
    expect(r.sentence).toContain('Mixed: 2 of 5');
  });

  it('is likely right at the 80% boundary', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'high-is-good' },
      values: [10, 11, 12, 13, 9],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('likely');
  });

  it('uses <= for low-is-good polarity', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'low-is-good' },
      values: [12, 13, 14],
      label: 'Waiting days'
    });
    expect(r.verdict).toBe('unlikely');
    expect(r.sentence).toContain('≤ 10, lower is better');
  });

  it('skips non-finite values when judging the window', () => {
    const r = assessAssurance({
      assurance: { target: 10, polarity: 'high-is-good' },
      values: [12, Number.NaN, 14],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('likely');
    expect(r.total).toBe(2);
    expect(r.meeting).toBe(2);
  });

  it('reports a stable-but-off-target window as unlikely (assurance independent of variation)', () => {
    // Six flat points are in control (no SPC signal) but all below target.
    const r = assessAssurance({
      assurance: { target: 20, polarity: 'high-is-good' },
      values: [9, 9, 9, 9, 9, 9],
      label: 'Occupancy'
    });
    expect(r.verdict).toBe('unlikely');
  });
});