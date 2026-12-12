import {
  aggregate,
  aggregateMeasure,
  aggregateValues,
  applyFilters,
  bucketByTime,
  buildCategoricalSeries,
  buildChartSeries,
  buildTimeSeries,
  buildWindowedChartSeries,
  groupBy,
  groupKey,
  latestDataTimestamp,
  matchesFilter,
  orderedDistinctValues,
  parseAnchorToDate,
  parseFilterExpression
} from '../src/webparts/sharepointPowerCharts/data/query';
import { DataRow, DataColumn } from '../src/webparts/sharepointPowerCharts/data/types';

/**
 * Query engine: grouping keys, time bucketing, aggregations, filter semantics
 * and the chart/window builders (issue #19).
 */

const d = (y: number, m: number, day: number): Date => new Date(Date.UTC(y, m - 1, day));

const rows: DataRow[] = [
  { Region: 'North', Amount: 10, When: d(2026, 1, 5) },
  { Region: 'North', Amount: 20, When: d(2026, 1, 20) },
  { Region: 'South', Amount: 5, When: d(2026, 2, 3) },
  { Region: null, Amount: 7, When: d(2026, 2, 15) }
];

describe('groupKey / groupBy', () => {
  it('maps null and undefined to the (blank) key', () => {
    expect(groupKey(null)).toBe('(blank)');
    expect(groupKey(undefined)).toBe('(blank)');
    expect(groupKey(0)).toBe('0');
    expect(groupKey(false)).toBe('false');
    expect(groupKey('x')).toBe('x');
  });

  it('groups rows preserving first-seen order, blanks included', () => {
    const buckets = groupBy(rows, 'Region');
    expect(buckets.map((b) => b.key)).toEqual(['North', 'South', '(blank)']);
    expect(buckets[0].rows).toHaveLength(2);
    expect(buckets[0].label).toBe('North');
  });
});

describe('aggregations', () => {
  it('sum / count / average / min / max over numeric columns', () => {
    expect(aggregate(rows, 'Amount', 'sum')).toBe(42);
    expect(aggregate(rows, 'Amount', 'count')).toBe(4);
    expect(aggregate(rows, 'Amount', 'average')).toBeCloseTo(10.5, 10);
    expect(aggregate(rows, 'Amount', 'min')).toBe(5);
    expect(aggregate(rows, 'Amount', 'max')).toBe(20);
  });

  it('count includes non-finite cells; sum/average skip them', () => {
    const mixed: DataRow[] = [{ V: 1 }, { V: 'bad' }, { V: null }, { V: 3 }];
    expect(aggregate(mixed, 'V', 'count')).toBe(4);
    expect(aggregate(mixed, 'V', 'sum')).toBe(4);
    expect(aggregate(mixed, 'V', 'average')).toBe(2);
  });

  it('distinctCount counts unique values', () => {
    expect(aggregateValues([1, 1, 2, 3, 3, 3], 'distinctCount')).toBe(3);
  });

  it('ratio divides numerator sum by denominator sum, zero on zero denominator', () => {
    expect(aggregateValues([0, 0], 'ratio', [3, 4], [5, 5])).toBeCloseTo(0.7, 10);
    expect(aggregateValues([0], 'ratio', [3], [0])).toBe(0);
  });

  it('empty finite sets yield 0 for average/min/max', () => {
    expect(aggregateValues([NaN], 'average')).toBe(0);
    expect(aggregateValues([NaN], 'min')).toBe(0);
    expect(aggregateValues([NaN], 'max')).toBe(0);
  });

  it('aggregateMeasure honours ratio numerator/denominator columns', () => {
    const spec = { column: 'x', agg: 'ratio' as const, numeratorColumn: 'Num', denominatorColumn: 'Den' };
    // Ratio is (sum of numerators) / (sum of denominators) across rows.
    const data: DataRow[] = [{ Num: 1, Den: 4 }, { Num: 3, Den: 4 }];
    expect(aggregateMeasure(data, spec)).toBeCloseTo(0.5, 10);
  });
});

describe('time bucketing', () => {
  it('buckets by month, sorted chronologically', () => {
    const points = bucketByTime(rows, 'When', 'month');
    expect(points.map((p) => p.sortKey)).toEqual(['2026-01', '2026-02']);
    expect(points[0].rows).toHaveLength(2);
    expect(points[0].label).toBe('Jan 2026');
  });

  it('buckets by day', () => {
    const points = bucketByTime(rows, 'When', 'day');
    expect(points.map((p) => p.sortKey)).toEqual(['2026-01-05', '2026-01-20', '2026-02-03', '2026-02-15']);
  });

  it('buckets by week (ISO week starting Monday) and year and quarter', () => {
    // dayjs starts weeks on Monday (locale default), not ISO Sunday.
    expect(bucketByTime(rows, 'When', 'week').map((p) => p.sortKey)).toEqual([
      '2026-01-04',
      '2026-01-18',
      '2026-02-01',
      '2026-02-15'
    ]);
    expect(bucketByTime(rows, 'When', 'year').map((p) => p.sortKey)).toEqual(['2026']);
    expect(bucketByTime(rows, 'When', 'quarter').map((p) => p.sortKey)).toEqual(['2026-Q1']);
  });

  it('skips non-Date values', () => {
    const mixed: DataRow[] = [{ When: d(2026, 1, 1) }, { When: '2026-01-02' }, { When: null }];
    expect(bucketByTime(mixed, 'When', 'day')).toHaveLength(1);
  });
});

describe('filter semantics', () => {
  it('eq/ne are case-insensitive string comparisons', () => {
    expect(matchesFilter('North', { op: 'eq', value: 'north' })).toBe(true);
    expect(matchesFilter('North', { op: 'ne', value: 'south' })).toBe(true);
    expect(matchesFilter(null, { op: 'eq', value: '' })).toBe(true);
  });

  it('contains is a case-insensitive substring match', () => {
    expect(matchesFilter('North Region', { op: 'contains', value: 'th reg' })).toBe(true);
    expect(matchesFilter('North', { op: 'contains', value: 'south' })).toBe(false);
  });

  it('in matches any list item case-insensitively', () => {
    expect(matchesFilter('north', { op: 'in', value: ['SOUTH', 'North'] })).toBe(true);
    expect(matchesFilter('east', { op: 'in', value: ['SOUTH', 'North'] })).toBe(false);
    expect(matchesFilter('x', { op: 'in', value: 'not-an-array' as unknown as string[] })).toBe(false);
  });

  it('range operators compare dates and numbers; incomparable values fail closed', () => {
    expect(matchesFilter(d(2026, 6, 1), { op: 'ge', value: '20260101' })).toBe(true);
    expect(matchesFilter(d(2025, 6, 1), { op: 'ge', value: '20260101' })).toBe(false);
    expect(matchesFilter(5, { op: 'lt', value: 10 })).toBe(true);
    expect(matchesFilter('abc', { op: 'gt', value: 3 })).toBe(false);
    expect(matchesFilter(null, { op: 'le', value: 3 })).toBe(false);
  });

  it('treats compact YYYYMMDD strings as UTC-midnight dates, not integers', () => {
    // 20200101 as a raw number would match everything; as a date it does not.
    expect(matchesFilter(d(2019, 1, 1), { op: 'ge', value: '20200101' })).toBe(false);
    expect(matchesFilter(d(2020, 1, 1), { op: 'ge', value: '20200101' })).toBe(true);
  });

  it('applyFilters ANDs clauses and ignores empty-column clauses', () => {
    // The empty-column clause is dropped; ne keeps the null-Region row too
    // ('' !== 'south').
    const kept = applyFilters(rows, [
      { column: 'Region', op: 'ne', value: 'South' },
      { column: '', op: 'eq', value: 'ignored' }
    ]);
    expect(kept).toHaveLength(3);
    expect(applyFilters(rows, [])).toBe(rows);
  });

  it('parseFilterExpression splits on commas and "and", strips quotes, skips junk', () => {
    const clauses = parseFilterExpression("PeriodStart GE '20200101', Region = North and junk fragment");
    expect(clauses).toHaveLength(2);
    expect(clauses[0]).toEqual({ column: 'PeriodStart', op: 'ge', value: '20200101' });
    expect(clauses[1]).toEqual({ column: 'Region', op: 'eq', value: 'North' });
    expect(parseFilterExpression(undefined)).toEqual([]);
  });
});

describe('orderedDistinctValues / parseAnchorToDate', () => {
  it('drops blank keys and orders by an order column', () => {
    const data: DataRow[] = [
      { M: 'Aug 2026', S: d(2026, 8, 1) },
      { M: 'Jul 2026', S: d(2026, 7, 1) },
      { M: null, S: d(2026, 6, 1) }
    ];
    expect(orderedDistinctValues(data, 'M')).toEqual(['Aug 2026', 'Jul 2026']);
    expect(orderedDistinctValues(data, 'M', 'S')).toEqual(['Jul 2026', 'Aug 2026']);
    expect(orderedDistinctValues(data, 'M', 'S', 'desc')).toEqual(['Aug 2026', 'Jul 2026']);
    // Ordering by the label column itself parses MMM yyyy chronologically.
    expect(orderedDistinctValues(data, 'M', 'M')).toEqual(['Jul 2026', 'Aug 2026']);
  });

  it('parses month labels, ISO dates and Dates; rejects the rest', () => {
    expect(parseAnchorToDate('Jul 2026')?.toISOString()).toBe(d(2026, 7, 1).toISOString());
    expect(parseAnchorToDate('2026-07-15T10:00:00Z')?.toISOString()).toBe(d(2026, 7, 15).toISOString());
    const when = d(2026, 3, 4);
    expect(parseAnchorToDate(when)).toBe(when);
    expect(parseAnchorToDate('not a date')).toBeNull();
    expect(parseAnchorToDate(42)).toBeNull();
  });
});

describe('chart builders', () => {
  it('buildCategoricalSeries aggregates per group', () => {
    expect(buildCategoricalSeries(rows, 'Region', 'Amount', 'sum')).toEqual([
      { label: 'North', value: 30 },
      { label: 'South', value: 5 },
      { label: '(blank)', value: 7 }
    ]);
  });

  it('buildTimeSeries buckets then aggregates', () => {
    expect(buildTimeSeries(rows, 'When', 'month', 'Amount', 'sum')).toEqual([
      { label: 'Jan 2026', value: 30 },
      { label: 'Feb 2026', value: 12 }
    ]);
  });

  it('buildChartSeries: categorical with multiple Y columns and x ordering', () => {
    const data: DataRow[] = [
      { Cat: 'B', V1: 1, V2: 10 },
      { Cat: 'A', V1: 2, V2: 20 },
      { Cat: 'B', V1: 3, V2: 30 }
    ];
    const res = buildChartSeries(data, 'Cat', ['V1', 'V2'], 'sum');
    expect(res.labels).toEqual(['B', 'A']);
    expect(res.series).toEqual([
      { name: 'V1', values: [4, 2] },
      { name: 'V2', values: [40, 20] }
    ]);
    // xOrderColumn sorts by the EARLIEST value per bucket: B's earliest V2
    // (10) precedes A's (20), so B stays first.
    const ordered = buildChartSeries(data, 'Cat', ['V1'], 'sum', undefined, 'V2');
    expect(ordered.labels).toEqual(['B', 'A']);
  });

  it('buildChartSeries: time bucketing path', () => {
    const res = buildChartSeries(rows, 'When', ['Amount'], 'sum', 'month');
    expect(res.labels).toEqual(['Jan 2026', 'Feb 2026']);
    expect(res.series[0].values).toEqual([30, 12]);
  });

  it('buildWindowedChartSeries zero-fills gaps and anchors at the window end', () => {
    const res = buildWindowedChartSeries(rows, d(2026, 3, 10), 'When', 'month', 4, ['Amount'], 'sum');
    expect(res.labels).toHaveLength(4);
    expect(res.labels[3]).toBe('Mar 2026');
    expect(res.series[0].values).toEqual([0, 30, 12, 0]);
    expect(buildWindowedChartSeries(rows, d(2026, 3, 10), 'When', 'month', 0, ['Amount'], 'sum')).toEqual({
      labels: [],
      series: []
    });
  });
});

describe('latestDataTimestamp', () => {
  const columns: DataColumn[] = [{ internalName: 'When', displayName: 'When', kind: 'date' }];

  it('prefers an explicit as-of column', () => {
    expect(latestDataTimestamp(rows, columns, 'When')?.toISOString()).toBe(d(2026, 2, 15).toISOString());
  });

  it('falls back to Modified when present', () => {
    const withMod: DataRow[] = [{ When: d(2026, 1, 1), Modified: d(2026, 5, 5) }];
    expect(latestDataTimestamp(withMod, columns)?.toISOString()).toBe(d(2026, 5, 5).toISOString());
  });

  it('falls back to the latest date-kind column, then null', () => {
    expect(latestDataTimestamp(rows, columns)?.toISOString()).toBe(d(2026, 2, 15).toISOString());
    expect(latestDataTimestamp([], columns)).toBeNull();
  });
});