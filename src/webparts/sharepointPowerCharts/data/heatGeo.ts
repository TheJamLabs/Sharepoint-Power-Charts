/**
 * Pure geographic shaping for the heat map block.
 *
 * Turns normalized DataRow[] into the heat points the map renders:
 * validate/parse lat-lon columns, optionally group rows by a region column
 * (aggregating a measure per group, centroid = mean of valid member coords),
 * and count skipped rows so the UI can be honest about dropped data.
 *
 * No DOM, no Leaflet — deterministic and unit-testable (house convention).
 */

import { asNumber, aggregateMeasure, groupBy } from './query';
import { DataRow, MeasureSpec } from './types';

/** A validated coordinate pair. */
export interface GeoPointInput {
  lat: number;
  lon: number;
}

/** Column names carrying the coordinates. */
export interface GeoParseOptions {
  latColumn: string;
  lonColumn: string;
}

/** One renderable heat point: position + aggregated weight + tooltip label. */
export interface HeatPoint {
  lat: number;
  lon: number;
  /** Aggregated measure value used as the heat intensity weight. */
  weight: number;
  /** Tooltip label (label column value, or "lat, lon" when unset). */
  label: string;
  /** Number of source rows behind this point (1 in point mode). */
  count: number;
}

export interface ShapeHeatPointsOptions extends GeoParseOptions {
  /** Measure aggregated per point (point mode) or per group (group mode). */
  measure: MeasureSpec;
  /** Optional label column for tooltips; defaults to "lat, lon". */
  labelColumn?: string;
  /**
   * Optional region column: rows are grouped by it, each group becomes one
   * point at the centroid of its valid coordinates with the aggregated
   * measure as weight (mirrors Power BI's "summarise by location").
   */
  groupByColumn?: string;
}

export interface ShapeHeatPointsResult {
  points: HeatPoint[];
  /** Rows dropped for missing/invalid coordinates (or all-invalid groups). */
  skipped: number;
}

const LAT_LIMIT = 90;
const LON_LIMIT = 180;

/**
 * Parse and validate one row's coordinates. Returns null when either column
 * is missing, non-numeric, non-finite, or out of range. Boundary values
 * (±90 lat, ±180 lon) are legal.
 */
export function parseGeoRow(row: DataRow, opts: GeoParseOptions): GeoPointInput | null {
  if (!row) {
    return null;
  }
  const latRaw = row[opts.latColumn];
  const lonRaw = row[opts.lonColumn];
  // Blank/missing coordinate values must not slip through as 0 (Number('') === 0).
  if (latRaw === null || latRaw === undefined || latRaw === '' || lonRaw === null || lonRaw === undefined || lonRaw === '') {
    return null;
  }
  const lat = asNumber(row, opts.latColumn);
  const lon = asNumber(row, opts.lonColumn);
  if (!isFinite(lat) || !isFinite(lon)) {
    return null;
  }
  if (Math.abs(lat) > LAT_LIMIT || Math.abs(lon) > LON_LIMIT) {
    return null;
  }
  return { lat, lon };
}

function defaultLabel(p: GeoPointInput): string {
  return p.lat + ', ' + p.lon;
}

function rowLabel(row: DataRow, labelColumn?: string): string | null {
  if (!labelColumn) {
    return null;
  }
  const v = row[labelColumn];
  if (v === null || v === undefined || v === '') {
    return null;
  }
  return String(v);
}

/**
 * Shape rows into heat points.
 *
 * Point mode (no groupByColumn): every row with valid coordinates becomes a
 * point weighted by its own measure value.
 *
 * Group mode (groupByColumn set): rows are grouped (stable first-seen order,
 * query.groupBy); each group's weight is the aggregated measure over its
 * VALID members; its position is the centroid (mean) of those members'
 * coordinates; its label is the first valid member's label (review R2).
 * Groups whose members all fail validation are dropped and counted.
 */
export function shapeHeatPoints(rows: DataRow[], opts: ShapeHeatPointsOptions): ShapeHeatPointsResult {
  const points: HeatPoint[] = [];
  let skipped = 0;

  if (!opts.groupByColumn) {
    for (const row of rows) {
      const p = parseGeoRow(row, opts);
      if (!p) {
        skipped++;
        continue;
      }
      points.push({
        lat: p.lat,
        lon: p.lon,
        weight: aggregateMeasure([row], opts.measure),
        label: rowLabel(row, opts.labelColumn) || defaultLabel(p),
        count: 1
      });
    }
    return { points, skipped };
  }

  const buckets = groupBy(rows, opts.groupByColumn);
  for (const bucket of buckets) {
    let sumLat = 0;
    let sumLon = 0;
    let n = 0;
    const validRows: DataRow[] = [];
    let firstLabel: string | null = null;
    for (const row of bucket.rows) {
      const p = parseGeoRow(row, opts);
      if (!p) {
        continue;
      }
      sumLat += p.lat;
      sumLon += p.lon;
      n++;
      validRows.push(row);
      if (firstLabel === null) {
        firstLabel = rowLabel(row, opts.labelColumn);
      }
    }
    if (n === 0) {
      // Every member invalid: drop the group, count its rows as skipped.
      skipped += bucket.rows.length;
      continue;
    }
    points.push({
      lat: sumLat / n,
      lon: sumLon / n,
      weight: aggregateMeasure(validRows, opts.measure),
      label: firstLabel || bucket.label,
      count: n
    });
  }
  return { points, skipped };
}

/**
 * Data domain of a set of weights (for the colour scale default). Returns
 * [min, max]; empty input yields [0, 0] which normalizeWeight maps to t=0.5.
 */
export function weightDomain(points: HeatPoint[]): [number, number] {
  if (points.length === 0) {
    return [0, 0];
  }
  let min = points[0].weight;
  let max = points[0].weight;
  for (const p of points) {
    if (p.weight < min) {
      min = p.weight;
    }
    if (p.weight > max) {
      max = p.weight;
    }
  }
  return [min, max];
}