/**
 * Measure-info block support (US05): renders a measure's register row.
 *
 * The register list (e.g. DW-EPR-Measure-Register) is the definitional source
 * — one row per measure key carrying MeasureName, MeasureGroup, Unit,
 * AggregationType, DefaultPeriodType (frequency), DecimalPlaces,
 * DefinitionVersion, SharePointTitle, Notes (incl. the "not derived — no ETL
 * arm" gap note) and GovernanceStatus. This module is the pure projection:
 * which fields to show, what to call them, and which values are non-blank.
 * Only columns actually present on the loaded row with a non-blank value are
 * rendered, so register columns that arrive later (e.g. WS-A Owner/Source/
 * Target) appear automatically once the register carries them.
 */

import type { DataRow } from './types';

/** Default register columns a measure-info block shows, in display order. */
export const MEASURE_INFO_FIELDS: string[] = [
  'MeasureName',
  'MeasureGroup',
  'Unit',
  'AggregationType',
  'DefaultPeriodType',
  'DecimalPlaces',
  'DefinitionVersion',
  'SharePointTitle',
  'Notes',
  'GovernanceStatus'
];

/** Manager-facing labels for known register columns; unknown names keep their column name. */
export const MEASURE_INFO_LABELS: Record<string, string> = {
  MeasureName: 'Measure',
  MeasureGroup: 'Group',
  Unit: 'Unit',
  AggregationType: 'Aggregation',
  DefaultPeriodType: 'Frequency',
  DecimalPlaces: 'Decimal places',
  DefinitionVersion: 'Definition version',
  SharePointTitle: 'Register title',
  Notes: 'Notes / gap',
  GovernanceStatus: 'Governance status',
  GovernanceStatusUpdatedAt: 'Status updated',
  GovernanceStatusUpdatedBy: 'Status updated by',
  IsActive: 'Active',
  SortOrder: 'Sort order',
  SourceSystem: 'Source system',
  DataQualityStatus: 'Data quality',
  ImplementationStatus: 'Implementation',
  LastRefreshed: 'Last refreshed'
};

/** Friendly label for a register column, falling back to the column itself. */
export function labelForField(field: string): string {
  return MEASURE_INFO_LABELS[field] || field;
}

/** One rendered register row entry. */
export interface MeasureInfoEntry {
  /** Register column internal name. */
  field: string;
  /** Friendly label. */
  label: string;
  /** Trimmed, stringified value. */
  value: string;
}

/**
 * The asked-for fields of `row` that carry a non-blank value, in the order of
 * `fields` (defaults to `MEASURE_INFO_FIELDS`). `0`/`false` are values, not
 * blanks; only null/undefined/empty-trimmed are dropped.
 */
export function measureInfoEntries(row: DataRow, fields?: string[]): MeasureInfoEntry[] {
  const wanted = fields && fields.length > 0 ? fields : MEASURE_INFO_FIELDS;
  const out: MeasureInfoEntry[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const field = wanted[i];
    if (!field) {
      continue;
    }
    const v = row[field];
    if (v === null || v === undefined) {
      continue;
    }
    const s = String(v).trim();
    if (s === '') {
      continue;
    }
    out.push({ field, label: labelForField(field), value: s });
  }
  return out;
}