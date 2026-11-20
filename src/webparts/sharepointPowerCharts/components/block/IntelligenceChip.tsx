import * as React from 'react';
import styles from '../SharepointPowerCharts.module.scss';
import { VariationAssessment, VariationVerdict } from '../../data/interpretation';
import { AssuranceResult, AssuranceVerdict } from '../../data/assurance';

/**
 * Compact intelligence chips shared by KPI and chart blocks (IPU milestone):
 * the SPC variation verdict chip and the target-assurance chip. Each chip's
 * hover title carries the full plain-English sentence so the pill stays short
 * without hiding the reasoning.
 */

const VARIATION_TEXT: Record<VariationVerdict, string> = {
  improving: 'Improving',
  concern: 'Concern',
  stable: 'Stable',
  'change-detected': 'Change detected',
  'cannot-assess': 'Cannot assess'
};

function verdictClass(verdict: VariationVerdict): string {
  if (verdict === 'improving') {
    return styles.intelGood;
  }
  if (verdict === 'concern') {
    return styles.intelBad;
  }
  return styles.intelMuted;
}

export function VariationChip({ assessment }: { assessment: VariationAssessment }): React.ReactElement {
  return (
    <span className={`${styles.intelChip} ${verdictClass(assessment.verdict)}`} title={assessment.sentence}>
      {VARIATION_TEXT[assessment.verdict]}
    </span>
  );
}

/** The full interpretation sentence, used inside the chart's SPC panel. */
export function VariationSentence({ assessment }: { assessment: VariationAssessment }): React.ReactElement {
  return (
    <div className={`${styles.spcInterpretation} ${verdictClass(assessment.verdict)}`}>{assessment.sentence}</div>
  );
}

const ASSURANCE_TEXT: Record<AssuranceVerdict, string> = {
  likely: 'Target on track',
  unlikely: 'Target off track',
  mixed: 'Mixed vs target',
  'cannot-assess': 'Target not assessable'
};

function assuranceClass(verdict: AssuranceVerdict): string {
  if (verdict === 'likely') {
    return styles.intelGood;
  }
  if (verdict === 'unlikely') {
    return styles.intelBad;
  }
  return styles.intelMuted;
}

export function AssuranceChip({ result }: { result: AssuranceResult }): React.ReactElement | null {
  if (result.verdict === 'cannot-assess' && !result.sentence) {
    return null;
  }
  return (
    <span className={`${styles.intelChip} ${assuranceClass(result.verdict)}`} title={result.sentence}>
      {ASSURANCE_TEXT[result.verdict]}
    </span>
  );
}