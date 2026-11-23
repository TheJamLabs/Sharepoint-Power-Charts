import { applyTokens, buildDrillUrl, parseDrillParams, serializeCarryParams } from '../src/webparts/sharepointPowerCharts/data/drill';

describe('applyTokens', () => {
  it('replaces resolved tokens with URL-encoded values', () => {
    expect(applyTokens('/SitePages/Detail.aspx?measure={MeasureKey}&period={MonthLabel}', {
      MeasureKey: 'IPU_ADMITTED',
      MonthLabel: 'Aug 2026'
    })).toBe('/SitePages/Detail.aspx?measure=IPU_ADMITTED&period=Aug%202026');
  });

  it('encodes values that would break a URL', () => {
    expect(applyTokens('/x/{ServiceKey}', { ServiceKey: 'IPU/Ward & 1' })).toBe('/x/IPU%2FWard%20%26%201');
  });

  it('resolves a token with an empty value to an empty string', () => {
    expect(applyTokens('/d?m={MeasureKey}', { MeasureKey: '' })).toBe('/d?m=');
  });

  it('leaves placeholders not present in the token map literal (template typo stays visible)', () => {
    expect(applyTokens('/d?m={MeasureKey}&x={MeausereKey}', { MeasureKey: 'IPU_ADMITTED' })).toBe(
      '/d?m=IPU_ADMITTED&x={MeausereKey}'
    );
  });

  it('ignores text without placeholders', () => {
    expect(applyTokens('/SitePages/Detail.aspx', { MeasureKey: 'IPU_ADMITTED' })).toBe(
      '/SitePages/Detail.aspx'
    );
  });
});

describe('serializeCarryParams', () => {
  it('serializes non-empty values as encoded column=value pairs', () => {
    expect(serializeCarryParams({ ServiceKey: 'IPU', MonthLabel: 'Aug 2026' })).toBe(
      'ServiceKey=IPU&MonthLabel=Aug%202026'
    );
  });

  it('drops empty and undefined values', () => {
    expect(serializeCarryParams({ ServiceKey: '', MonthLabel: undefined as unknown as string })).toBe('');
  });

  it('returns an empty string when there is nothing to carry', () => {
    expect(serializeCarryParams({})).toBe('');
  });
});

describe('buildDrillUrl', () => {
  it('appends carried params with ? when the template has no query string', () => {
    expect(buildDrillUrl('/SitePages/Detail.aspx', { MeasureKey: 'IPU_ADMITTED' }, { ServiceKey: 'IPU' })).toBe(
      '/SitePages/Detail.aspx?ServiceKey=IPU'
    );
  });

  it('only inserts tokens the template actually places', () => {
    expect(buildDrillUrl('/d?m={MeasureKey}', { MeasureKey: 'IPU_ADMITTED' }, { ServiceKey: 'IPU' })).toBe(
      '/d?m=IPU_ADMITTED&ServiceKey=IPU'
    );
  });

  it('does not add an empty carry tail', () => {
    expect(buildDrillUrl('/d?m={MeasureKey}', { MeasureKey: 'IPU_ADMITTED' }, {})).toBe(
      '/d?m=IPU_ADMITTED'
    );
  });

  it('omits the carry entirely when not requested', () => {
    expect(buildDrillUrl('/d?m={MeasureKey}', { MeasureKey: 'IPU_ADMITTED' })).toBe('/d?m=IPU_ADMITTED');
  });

  it('keeps the URL well-formed when every token is empty and nothing is carried', () => {
    expect(buildDrillUrl('/d?m={MeasureKey}', { MeasureKey: '' })).toBe('/d?m=');
  });
});

describe('parseDrillParams', () => {
  it('parses column=value pairs including URL-encoded values', () => {
    expect(parseDrillParams('?ServiceKey=IPU&MonthLabel=Aug%202026')).toEqual({
      ServiceKey: 'IPU',
      MonthLabel: 'Aug 2026'
    });
  });

  it('treats + as a space (form encoding)', () => {
    expect(parseDrillParams('?a=one+two')).toEqual({ a: 'one two' });
  });

  it('skips empty values (nothing to re-apply)', () => {
    expect(parseDrillParams('?a=1&b=')).toEqual({ a: '1' });
  });

  it('first occurrence wins on duplicate columns', () => {
    expect(parseDrillParams('?a=1&a=2')).toEqual({ a: '1' });
  });

  it('ignores malformed %-escapes without failing the whole parse', () => {
    expect(parseDrillParams('?a=1&b=%zz&c=3')).toEqual({ a: '1', c: '3' });
  });

  it('returns an empty object for an empty or absent search string', () => {
    expect(parseDrillParams('')).toEqual({});
    expect(parseDrillParams('#fragment')).toEqual({});
  });

  it('round-trips a carried payload through the URL', () => {
    const carried = { ServiceKey: 'IPU', MonthLabel: 'Aug 2026' };
    const url = buildDrillUrl('/d', {}, carried);
    expect(parseDrillParams(url.slice(url.indexOf('?')))).toEqual(carried);
  });
});