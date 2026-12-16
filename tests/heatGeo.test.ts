import { parseGeoRow, shapeHeatPoints, weightDomain } from '../src/webparts/sharepointPowerCharts/data/heatGeo';
import { DataRow, MeasureSpec } from '../src/webparts/sharepointPowerCharts/data/types';

/**
 * heatGeo: coordinate validation, point/group shaping, weight domain.
 * Covers the edge cases pinned by review R2/R3: invalid coords skipped and
 * counted, boundary coords legal, all-invalid groups dropped, centroid =
 * mean of valid members, label = first valid member.
 */

const measure: MeasureSpec = { column: 'Value', agg: 'sum' };

function row(fields: { [k: string]: string | number }): DataRow {
  return fields as DataRow;
}

const base = { latColumn: 'Lat', lonColumn: 'Lon' };

describe('parseGeoRow', () => {
  it('accepts numeric and numeric-text coordinates', () => {
    expect(parseGeoRow(row({ Lat: 51.5, Lon: -0.12 }), base)).toEqual({ lat: 51.5, lon: -0.12 });
    expect(parseGeoRow(row({ Lat: '51.5', Lon: '-0.12' }), base)).toEqual({ lat: 51.5, lon: -0.12 });
  });

  it('accepts boundary values (±90 lat, ±180 lon)', () => {
    expect(parseGeoRow(row({ Lat: 90, Lon: 180 }), base)).toEqual({ lat: 90, lon: 180 });
    expect(parseGeoRow(row({ Lat: -90, Lon: -180 }), base)).toEqual({ lat: -90, lon: -180 });
  });

  it('rejects missing, non-numeric, non-finite and out-of-range values', () => {
    expect(parseGeoRow(row({ Lat: '', Lon: 1 }), base)).toBeNull();
    expect(parseGeoRow(row({ Lat: 'abc', Lon: 1 }), base)).toBeNull();
    expect(parseGeoRow(row({ Lat: 91, Lon: 1 }), base)).toBeNull();
    expect(parseGeoRow(row({ Lat: 1, Lon: 181 }), base)).toBeNull();
    expect(parseGeoRow(row({ Lat: Infinity, Lon: 1 }), base)).toBeNull();
    expect(parseGeoRow(null as never, base)).toBeNull();
  });
});

describe('shapeHeatPoints: point mode', () => {
  it('maps each valid row to a point weighted by its own measure', () => {
    const rows = [
      row({ Lat: 51.5, Lon: -0.12, Value: 10, Name: 'London' }),
      row({ Lat: 48.85, Lon: 2.35, Value: 20, Name: 'Paris' })
    ];
    const res = shapeHeatPoints(rows, { ...base, measure, labelColumn: 'Name' });
    expect(res.points.length).toBe(2);
    expect(res.points[0]).toEqual({ lat: 51.5, lon: -0.12, weight: 10, label: 'London', count: 1 });
    expect(res.skipped).toBe(0);
  });

  it('skips and counts rows with invalid coordinates', () => {
    const rows = [
      row({ Lat: 51.5, Lon: -0.12, Value: 10 }),
      row({ Lat: 'oops', Lon: -0.12, Value: 10 }),
      row({ Lat: 95, Lon: -0.12, Value: 10 })
    ];
    const res = shapeHeatPoints(rows, { ...base, measure });
    expect(res.points.length).toBe(1);
    expect(res.skipped).toBe(2);
  });

  it('falls back to "lat, lon" labels when no label column is set', () => {
    const rows = [row({ Lat: 51.5, Lon: -0.12, Value: 1 })];
    const res = shapeHeatPoints(rows, { ...base, measure });
    expect(res.points[0].label).toBe('51.5, -0.12');
  });

  it('returns empty points for empty input', () => {
    const res = shapeHeatPoints([], { ...base, measure });
    expect(res.points).toEqual([]);
    expect(res.skipped).toBe(0);
  });
});

describe('shapeHeatPoints: group mode', () => {
  const rows = [
    row({ Region: 'North', Lat: 54, Lon: -2, Value: 10, Name: 'A' }),
    row({ Region: 'North', Lat: 56, Lon: -2, Value: 20, Name: 'B' }),
    row({ Region: 'South', Lat: 51, Lon: 0, Value: 5, Name: 'C' }),
    row({ Region: 'South', Lat: 'bad', Lon: 0, Value: 7, Name: 'D' }),
    row({ Region: 'Void', Lat: 'bad', Lon: 'bad', Value: 9 })
  ];

  it('centroids groups over valid members and aggregates the measure', () => {
    const res = shapeHeatPoints(rows, { ...base, measure, labelColumn: 'Name', groupByColumn: 'Region' });
    expect(res.points.length).toBe(2);
    const north = res.points[0];
    expect(north.lat).toBe(55);
    expect(north.lon).toBe(-2);
    expect(north.weight).toBe(30);
    expect(north.count).toBe(2);
    expect(north.label).toBe('A');
    const south = res.points[1];
    expect(south.lat).toBe(51);
    expect(south.weight).toBe(5);
    expect(south.count).toBe(1);
  });

  it('drops all-invalid groups and counts their rows as skipped (R2)', () => {
    const res = shapeHeatPoints(rows, { ...base, measure, groupByColumn: 'Region' });
    expect(res.skipped).toBe(1); // only the all-invalid 'Void' group's row
  });

  it('uses the group label when no member carries a label value', () => {
    const noLabels = [row({ Region: 'North', Lat: 54, Lon: -2, Value: 1 })];
    const res = shapeHeatPoints(noLabels, { ...base, measure, groupByColumn: 'Region' });
    expect(res.points[0].label).toBe('North');
  });

  it('honours the configured aggregation in group mode', () => {
    const res = shapeHeatPoints(rows, {
      ...base,
      measure: { column: 'Value', agg: 'average' },
      groupByColumn: 'Region'
    });
    expect(res.points[0].weight).toBe(15);
    expect(res.points[1].weight).toBe(5);
  });
});

describe('weightDomain', () => {
  it('returns [0,0] for empty input and the min/max otherwise', () => {
    expect(weightDomain([])).toEqual([0, 0]);
    const rows = [
      row({ Lat: 1, Lon: 1, Value: 5 }),
      row({ Lat: 2, Lon: 2, Value: -3 }),
      row({ Lat: 3, Lon: 3, Value: 12 })
    ];
    const res = shapeHeatPoints(rows, { ...base, measure });
    expect(weightDomain(res.points)).toEqual([-3, 12]);
  });
});