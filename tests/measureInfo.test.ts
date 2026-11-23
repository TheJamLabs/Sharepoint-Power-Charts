import {
  MEASURE_INFO_FIELDS,
  labelForField,
  measureInfoEntries
} from '../src/webparts/sharepointPowerCharts/data/measureInfo';

describe('measureInfoEntries', () => {
  const row = {
    MeasureKey: 'IPU_ADMITTED',
    MeasureName: 'Admissions',
    MeasureGroup: 'Census',
    Unit: 'people',
    AggregationType: 'sum',
    DefaultPeriodType: 'MONTH',
    DecimalPlaces: 0,
    DefinitionVersion: 'FY2026-27-v2',
    SharePointTitle: 'Number of admissions',
    Notes: 'Not derived in v2 — no ETL arm',
    GovernanceStatus: 'Approved',
    IsActive: true,
    Empty: '',
    Blank: null
  };

  it('renders the standard fields with friendly labels, in order', () => {
    const entries = measureInfoEntries(row);
    expect(entries.map((e) => e.field)).toEqual(MEASURE_INFO_FIELDS);
    expect(entries[0]).toEqual({ field: 'MeasureName', label: 'Measure', value: 'Admissions' });
    expect(entries[entries.length - 1]).toEqual({
      field: 'GovernanceStatus',
      label: 'Governance status',
      value: 'Approved'
    });
  });

  it('drops blank/null/missing columns (an absent key reads as undefined)', () => {
    const fields = [...MEASURE_INFO_FIELDS, 'Empty', 'Blank', 'Missing'];
    const entries = measureInfoEntries(row, fields);
    expect(entries.some((e) => e.field === 'Empty' || e.field === 'Blank' || e.field === 'Missing')).toBe(false);
  });

  it('honours a custom field list and order', () => {
    const entries = measureInfoEntries(row, ['GovernanceStatus', 'MeasureKey', 'Ave. waiting time']);
    expect(entries.map((e) => e.field)).toEqual(['GovernanceStatus', 'MeasureKey']);
    expect(entries[1].label).toBe('MeasureKey'); // unknown column keeps its name
  });

  it('treats 0 and false as values, not blanks', () => {
    const entries = measureInfoEntries(row, ['DecimalPlaces', 'IsActive']);
    expect(entries).toEqual([
      { field: 'DecimalPlaces', label: 'Decimal places', value: '0' },
      { field: 'IsActive', label: 'Active', value: 'true' }
    ]);
  });

  it('returns an empty array for a row with nothing asked / blank values', () => {
    expect(measureInfoEntries({}, ['MeasureName'])).toEqual([]);
    expect(measureInfoEntries({ A: '  ' }, ['A'])).toEqual([]);
  });
});

describe('labelForField', () => {
  it('maps known register columns to manager-facing labels', () => {
    expect(labelForField('DefaultPeriodType')).toBe('Frequency');
    expect(labelForField('Notes')).toBe('Notes / gap');
    expect(labelForField('GovernanceStatus')).toBe('Governance status');
  });

  it('falls back to the column name for unknown fields', () => {
    expect(labelForField('SomeFutureColumn')).toBe('SomeFutureColumn');
  });
});