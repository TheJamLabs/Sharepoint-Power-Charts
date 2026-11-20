import { assessVariation, classifyDirection, VariationAssessment } from '../src/webparts/sharepointPowerCharts/data/interpretation';
import { computeSpc, SpcStats, spcSignals, SpcSignalPoint } from '../src/webparts/sharepointPowerCharts/data/spc';

/** Minimal stats fixture: centre 10, sigma 3⅓ so UCL/LCL sit at 20/0. */
function statsWithFlags(flags: string[][]): SpcStats {
  return { n: flags.length, center: 10, ucl: 20, lcl: 0, sigma: 3.33, flags };
}

function signal(index: number, direction: 'Rising' | 'Falling', value: number): SpcSignalPoint {
  return { index, direction, value };
}

describe('classifyDirection', () => {
  it('maps directions onto quality meaning per polarity', () => {
    expect(classifyDirection('Rising', 'high-is-good')).toBe('improving');
    expect(classifyDirection('Falling', 'low-is-good')).toBe('improving');
    expect(classifyDirection('Rising', 'low-is-good')).toBe('concern');
    expect(classifyDirection('Falling', 'high-is-good')).toBe('concern');
  });
});

describe('assessVariation', () => {
  it('cannot assess without enough data for control limits', () => {
    const a = assessVariation({ stats: null, signals: [], label: 'Avg occupancy' });
    expect(a.verdict).toBe('cannot-assess');
    expect(a.sentence).toContain('Cannot assess');
    expect(a.sentence).toContain('Avg occupancy');
  });

  it('reports stable when no runs-rule signal fired', () => {
    const a = assessVariation({ stats: statsWithFlags([[], [], []]), signals: [], label: 'Occupancy' });
    expect(a.verdict).toBe('stable');
    expect(a.sentence).toContain('No significant change detected');
    expect(a.sentence).toContain('3 periods');
  });

  it('reports improvement for a favourable-direction signal', () => {
    const a = assessVariation({
      stats: statsWithFlags([[], ['R2'], []]),
      signals: [signal(1, 'Falling', 4)],
      polarity: 'low-is-good',
      label: 'Waiting days'
    });
    expect(a.verdict).toBe('improving');
    expect(a.sentence).toContain('Evidence of improvement detected');
    expect(a.direction).toBe('Falling');
  });

  it('reports concern for an unfavourable-direction signal', () => {
    const a = assessVariation({
      stats: statsWithFlags([[], [], ['R1']]),
      signals: [signal(2, 'Rising', 25)],
      polarity: 'low-is-good',
      label: 'Waiting days'
    });
    expect(a.verdict).toBe('concern');
    expect(a.sentence).toContain('Evidence of deterioration detected');
    expect(a.direction).toBe('Rising');
  });

  it('reports concern when rising is bad (low-is-good polarity)', () => {
    const a = assessVariation({
      stats: statsWithFlags([['R1'], [], []]),
      signals: [signal(0, 'Rising', 22)],
      polarity: 'low-is-good',
      label: 'Waiting days'
    });
    expect(a.verdict).toBe('concern');
    expect(a.sentence).toContain('Evidence of deterioration');
  });

  it('reports change without classifying when polarity is unset', () => {
    const a = assessVariation({
      stats: statsWithFlags([[], ['R5'], []]),
      signals: [signal(1, 'Rising', 15)],
      label: 'Occupancy'
    });
    expect(a.verdict).toBe('change-detected');
    expect(a.sentence).toContain('Significant change detected');
    expect(a.sentence).toContain('no polarity is configured');
  });

  it('follows the freshest flagged point, not the first', () => {
    const a = assessVariation({
      stats: statsWithFlags([['R1'], ['R2'], [], [], [], [], [], ['R1', 'R5']]),
      signals: [signal(0, 'Falling', 1), signal(7, 'Rising', 24)],
      polarity: 'low-is-good',
      label: 'Occupancy'
    });
    expect(a.verdict).toBe('concern');
    expect(a.signalIndex).toBe(7);
    expect(a.direction).toBe('Rising');
    expect(a.ruleCodes).toEqual(['R1', 'R5']);
    expect(a.sentence).toContain('rule R1, R5');
  });

  it('carries the freshest signal rule codes in the sentence', () => {
    const a: VariationAssessment = assessVariation({
      stats: statsWithFlags([[], [], ['R3', 'R4']]),
      signals: [signal(2, 'Falling', 2)],
      polarity: 'high-is-good',
      label: 'Occupancy'
    });
    expect(a.sentence).toContain('rule R3, R4');
  });

  it('end-to-end: a sustained uptrend fires signals and maps to concern for low-is-good', () => {
    const values = [10, 11, 12, 13, 14, 15, 16];
    const stats = computeSpc(values);
    expect(stats).not.toBeNull();
    const a = assessVariation({
      stats,
      signals: spcSignals(stats as SpcStats, values),
      polarity: 'low-is-good',
      label: 'Waiting days'
    });
    expect(a.verdict).toBe('concern');
    expect(a.direction).toBe('Rising');
  });

  it('end-to-end: the same uptrend is improvement for high-is-good', () => {
    const values = [10, 11, 12, 13, 14, 15, 16];
    const stats = computeSpc(values);
    const a = assessVariation({
      stats,
      signals: spcSignals(stats as SpcStats, values),
      polarity: 'high-is-good',
      label: 'Occupancy'
    });
    expect(a.verdict).toBe('improving');
    expect(a.direction).toBe('Rising');
  });
});