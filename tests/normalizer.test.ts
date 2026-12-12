import { coerceValue, detectColumnKind, normalizeCsv } from '../src/webparts/sharepointPowerCharts/data/normalizer';

/**
 * Normalizer: column-kind detection, value coercion and CSV normalization,
 * including the nullish-token and date-token edge cases (issue #20).
 */

describe('detectColumnKind', () => {
  it('detects numbers, rejecting currency and comma-grouped tokens', () => {
    expect(detectColumnKind(['1', '2.5', '-3', '1e3'])).toBe('number');
    expect(detectColumnKind(['$5', '6'])).toBe('text');
    expect(detectColumnKind(['1,000', '2'])).toBe('text');
  });

  it('detects ISO dates and booleans (0/1 count as boolean)', () => {
    expect(detectColumnKind(['2026-01-02', '2026-01-03T10:00'])).toBe('date');
    expect(detectColumnKind(['true', 'False', '0', '1'])).toBe('boolean');
  });

  it('falls back to text for mixed or empty samples', () => {
    expect(detectColumnKind(['1', 'abc'])).toBe('text');
    expect(detectColumnKind([])).toBe('text');
    expect(detectColumnKind([null, '', '  '])).toBe('text');
  });

  it('ignores nullish tokens while sampling', () => {
    // "N/A", "null", "na" and "-" are treated as no-value, not text evidence.
    expect(detectColumnKind(['5', 'N/A', 'null', '-', 'na', '6'])).toBe('number');
    expect(detectColumnKind(['2026-01-01', 'n/a', null])).toBe('date');
  });
});

describe('coerceValue', () => {
  it('returns null for null, empty and nullish tokens regardless of kind', () => {
    (['number', 'date', 'boolean', 'text'] as const).forEach((kind) => {
      expect(coerceValue(null, kind)).toBeNull();
      expect(coerceValue('   ', kind)).toBeNull();
      expect(coerceValue('N/A', kind)).toBeNull();
      expect(coerceValue(' null ', kind)).toBeNull();
      expect(coerceValue('-', kind)).toBeNull();
    });
  });

  it('coerces numbers, stripping currency and grouping characters', () => {
    expect(coerceValue('1,234.5', 'number')).toBe(1234.5);
    expect(coerceValue(' £99 ', 'number')).toBe(99);
    expect(coerceValue('$1,000', 'number')).toBe(1000);
    // Unparseable numbers stay as trimmed text rather than NaN.
    expect(coerceValue('abc', 'number')).toBe('abc');
  });

  it('parses the calendar-date portion of date tokens into UTC midnight', () => {
    expect(coerceValue('2026-07-15', 'date') instanceof Date).toBe(true);
    expect((coerceValue('2026-07-15', 'date') as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    // Time components are dropped; the day token is stable.
    expect((coerceValue('2026-07-15T23:59:00Z', 'date') as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    // Non-date text in a date column stays text.
    expect(coerceValue('sometime', 'date')).toBe('sometime');
  });

  it('coerces boolean tokens case-insensitively', () => {
    expect(coerceValue('TRUE', 'boolean')).toBe(true);
    expect(coerceValue('1', 'boolean')).toBe(true);
    expect(coerceValue('False', 'boolean')).toBe(false);
    expect(coerceValue('0', 'boolean')).toBe(false);
    expect(coerceValue('yes', 'boolean')).toBe('yes');
  });

  it('trims text values', () => {
    expect(coerceValue('  hello  ', 'text')).toBe('hello');
  });
});

describe('normalizeCsv', () => {
  it('builds stable internal names, dedupes collisions, labels blanks', () => {
    const { columns } = normalizeCsv([' Amount ', '', 'Amount!'], [['1'], [], ['2']]);
    expect(columns.map((c) => c.internalName)).toEqual(['Amount', 'Column2', 'Amount_2']);
    expect(columns.map((c) => c.displayName)).toEqual(['Amount', 'Column2', 'Amount!']);
  });

  it('detects kinds per column and coerces every cell', () => {
    const { columns, data } = normalizeCsv(['When', 'Qty', 'Note'], [
      ['2026-01-02', '10', 'ok'],
      ['N/A', '2', null as unknown as string]
    ]);
    expect(columns.map((c) => c.kind)).toEqual(['date', 'number', 'text']);
    expect((data[0].When as Date).toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(data[0].Qty).toBe(10);
    expect(data[1].When).toBeNull();
    expect(data[1].Note).toBeNull();
  });

  it('pads short rows with nulls', () => {
    const { data } = normalizeCsv(['A', 'B'], [['only']]);
    expect(data[0]).toEqual({ A: 'only', B: null });
  });
});