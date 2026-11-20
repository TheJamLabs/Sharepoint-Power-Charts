/**
 * Target assurance (IPU milestone US07).
 *
 * Answers "does the recent window actually meet the declared target?" as a
 * separate judgement from variation: a measure can be stable and off target,
 * or improving and still short of the target. The comparison is deterministic
 * — share of window periods meeting the target, with the favourable side
 * carried by the config's polarity (>= target for high-is-good, <= for
 * low-is-good).
 */
import type { BlockAssuranceConfig } from './types';

export type AssuranceVerdict = 'cannot-assess' | 'likely' | 'mixed' | 'unlikely';

export interface AssuranceResult {
  verdict: AssuranceVerdict;
  /** One-line, manager-facing sentence; '' when there is nothing to assess. */
  sentence: string;
  /** Share of finite window periods meeting the target (0..1); NaN when cannot-assess. */
  share: number;
  /** Number of periods meeting the target. */
  meeting: number;
  /** Number of finite periods considered. */
  total: number;
}

/** Periods with a target share at or above this are "likely met". */
const LIKELY_SHARE = 0.8;
/** Periods at or below this share are "unlikely met". */
const UNLIKELY_SHARE = 0.2;

/**
 * Assess a window against a config-carried target. Returns `cannot-assess`
 * (with an empty sentence) when no target is configured or fewer than two
 * finite periods exist — mirroring the SPC engine's own data floor.
 */
export function assessAssurance(input: {
  assurance?: BlockAssuranceConfig;
  /** Recent window values, oldest first (non-finite entries are skipped). */
  values: number[];
  /** Human-readable measure name used in the sentence. */
  label: string;
}): AssuranceResult {
  const { assurance, values, label } = input;
  if (!assurance) {
    return { verdict: 'cannot-assess', sentence: '', share: Number.NaN, meeting: 0, total: 0 };
  }
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length < 2) {
    return {
      verdict: 'cannot-assess',
      sentence: `Cannot assess ${label} against target: not enough periods of data.`,
      share: Number.NaN,
      meeting: 0,
      total: finite.length
    };
  }

  const meets = (v: number): boolean =>
    assurance.polarity === 'high-is-good' ? v >= assurance.target : v <= assurance.target;

  const meeting = finite.filter(meets).length;
  const total = finite.length;
  const share = meeting / total;

  const op = assurance.polarity === 'high-is-good' ? '\u2265' : '\u2264';
  const polarityLabel = assurance.polarity === 'high-is-good' ? 'higher is better' : 'lower is better';

  let verdict: AssuranceVerdict;
  let prefix: string;
  if (share >= LIKELY_SHARE) {
    verdict = 'likely';
    prefix = 'On track';
  } else if (share <= UNLIKELY_SHARE) {
    verdict = 'unlikely';
    prefix = 'Off track';
  } else {
    verdict = 'mixed';
    prefix = 'Mixed';
  }

  return {
    verdict,
    sentence: `${prefix}: ${meeting} of ${total} recent periods meet the target (${op} ${assurance.target}, ${polarityLabel}).`,
    share,
    meeting,
    total
  };
}