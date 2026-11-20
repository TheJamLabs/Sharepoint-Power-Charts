/**
 * Deterministic variation interpretation (IPU milestone US03/US04).
 *
 * Turns SPC control-chart output into a plain-English verdict for a service
 * manager: has anything meaningful changed, and is it improving or
 * deteriorating? Everything here is derived from the SPC runs rules and the
 * measure's declared polarity — never from month-to-month deltas, which are
 * noise-prone and would contradict the control-chart evidence.
 *
 * Without a polarity, out-of-control movement is honestly reported as an
 * unclassified "significant change"; the page never guesses which direction
 * is good.
 */
import type { MeasurePolarity } from './types';
import type { SpcDirection, SpcSignalPoint, SpcStats } from './spc';

export type VariationVerdict =
  /** Not enough periods to estimate control limits. */
  | 'cannot-assess'
  /** No runs-rule signals: the process is in control. */
  | 'stable'
  /** Out-of-control movement in the favourable direction. */
  | 'improving'
  /** Out-of-control movement on the unfavourable side. */
  | 'concern'
  /** Out-of-control movement exists but polarity is unset, so it is unclassified. */
  | 'change-detected';

export interface VariationInput {
  /** Control-chart stats for the window, or null when there is not enough data. */
  stats: SpcStats | null;
  /** Out-of-control points (from `spcSignals(stats, values)`). */
  signals: SpcSignalPoint[];
  /** Favourable direction for the measure; unset → change is reported unclassified. */
  polarity?: MeasurePolarity;
  /** Human-readable measure name used in the sentence. */
  label: string;
}

export interface VariationAssessment {
  verdict: VariationVerdict;
  sentence: string;
  /** Direction of the freshest out-of-control point, when one exists. */
  direction?: SpcDirection;
  /** Rule codes of the freshest out-of-control point (e.g. ['R1', 'R5']). */
  ruleCodes?: string[];
  /** Series index of the freshest out-of-control point. */
  signalIndex?: number;
}

/**
 * Map an SPC direction (relative to the centre line) onto quality meaning for
 * a polarity. Rising = values above the centre line (towards the UCL),
 * Falling = below (towards the LCL). Above-centre movement is favourable when
 * higher is better, and below-centre movement when lower is better.
 */
export function classifyDirection(direction: SpcDirection, polarity: MeasurePolarity): 'improving' | 'concern' {
  const improving =
    (direction === 'Rising' && polarity === 'high-is-good') ||
    (direction === 'Falling' && polarity === 'low-is-good');
  return improving ? 'improving' : 'concern';
}

/**
 * Assess variation in a window. The verdict follows the *freshest* flagged
 * point — a signal that fired six periods ago and has settled is history, not
 * a current change — while the existing SPC panel still lists every signal.
 */
export function assessVariation(input: VariationInput): VariationAssessment {
  const { stats, signals, polarity, label } = input;
  if (!stats) {
    return {
      verdict: 'cannot-assess',
      sentence: `Cannot assess change in ${label}: not enough periods of data to estimate control limits.`
    };
  }
  if (signals.length === 0) {
    return {
      verdict: 'stable',
      sentence: `No significant change detected in ${label} over the last ${stats.n} periods: all points are within control limits.`
    };
  }

  const latest = signals.reduce((a, b) => (b.index > a.index ? b : a));
  const flags = stats.flags[latest.index] || [];
  // Dedupe with indexOf so this compiles under the web part's ES5 target (no Set iteration).
  const ruleCodes = flags.filter((code, i) => flags.indexOf(code) === i).sort();
  const codes = ruleCodes.join(', ');
  const direction = latest.direction;

  const outcome = polarity ? classifyDirection(direction, polarity) : undefined;
  if (outcome === 'improving') {
    return {
      verdict: 'improving',
      sentence: `Evidence of improvement detected in ${label}: out-of-control movement in the favourable direction (${direction} vs centre, rule ${codes}).`,
      direction,
      ruleCodes,
      signalIndex: latest.index
    };
  }
  if (outcome === 'concern') {
    return {
      verdict: 'concern',
      sentence: `Evidence of deterioration detected in ${label}: out-of-control movement on the unfavourable side (${direction} vs centre, rule ${codes}).`,
      direction,
      ruleCodes,
      signalIndex: latest.index
    };
  }
  return {
    verdict: 'change-detected',
    sentence: `Significant change detected in ${label} (${direction} vs centre, rule ${codes}); no polarity is configured, so this is not classified as improvement or deterioration.`,
    direction,
    ruleCodes,
    signalIndex: latest.index
  };
}