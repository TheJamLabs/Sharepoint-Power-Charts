import {
  DemoDataSource,
  SharePointListDataSource,
  createDataSource,
  flattenFieldValue
} from '../src/webparts/sharepointPowerCharts/data/adapters';
import { ReportSourceConfig } from '../src/webparts/sharepointPowerCharts/data/types';

/**
 * Adapter mapping: field flattening, the list source through the fetch
 * abstraction (fake fetcher at the boundary — no module mocks), the demo
 * source and the factory (issue #21).
 */

/** Fake fetcher standing in for SPHttpClient at the data-layer boundary. */
function fakeFetcher(items: unknown[], calls: { count: number }): () => Promise<unknown[]> {
  return () => {
    calls.count += 1;
    return Promise.resolve(items);
  };
}

describe('flattenFieldValue', () => {
  it('passes scalars through and nulls nullish values', () => {
    expect(flattenFieldValue('text')).toBe('text');
    expect(flattenFieldValue(42)).toBe(42);
    expect(flattenFieldValue(true)).toBe(true);
    expect(flattenFieldValue(null)).toBeNull();
    expect(flattenFieldValue(undefined)).toBeNull();
  });

  it('normalizes Dates to UTC midnight', () => {
    const withTime = new Date('2026-07-15T23:30:00.000Z');
    expect((flattenFieldValue(withTime) as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
  });

  it('parses date-like text tokens (ISO and DD/MM/YYYY)', () => {
    expect((flattenFieldValue('2026-07-15') as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    expect((flattenFieldValue('15/07/2026') as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    // Non-date text passes through untouched.
    expect(flattenFieldValue('Q3 report')).toBe('Q3 report');
  });

  it('unwraps @pnp-style field objects', () => {
    expect(flattenFieldValue({ LookupValue: 'North', LookupId: 3 })).toBe('North');
    expect(flattenFieldValue({ Label: 'Category A' })).toBe('Category A');
    expect(flattenFieldValue({ LookupId: 7 })).toBe(7);
    expect(flattenFieldValue({ Title: 'Item' })).toBe('Item');
    expect(flattenFieldValue({ Unknown: 'shape' })).toBeNull();
  });
});

describe('SharePointListDataSource (fake fetcher at the boundary)', () => {
  // The adapter keeps a module-level per-listId cache keyed by raw-promise
  // identity; a unique listId per test keeps the tests independent.
  let n = 0;
  const uniqueId = (): string => `list-${(n += 1)}`;

  const sampleItems = () => [
    { ID: 1, Title: 'Alpha', Amount: 10, When: '2026-01-05', Region: { LookupValue: 'North', LookupId: 1 } },
    { ID: 2, Title: 'Beta', Amount: 20, When: '15/07/2026', Region: { LookupValue: 'South', LookupId: 2 } },
    { ID: 3, Title: 'Gamma', Amount: null, When: null, Region: null }
  ];

  it('maps items to rows: drops ID, flattens fields, parses dates', async () => {
    const calls = { count: 0 };
    const source = new SharePointListDataSource(uniqueId(), 'Measure data', fakeFetcher(sampleItems(), calls));
    const loaded = await source.load();
    expect(loaded.name).toBe('Measure data');
    expect(loaded.rows).toHaveLength(3);
    expect(loaded.rows[0].ID).toBeUndefined();
    expect(loaded.rows[0].Title).toBe('Alpha');
    expect(loaded.rows[0].Amount).toBe(10);
    expect((loaded.rows[0].When as Date).toISOString()).toBe('2026-01-05T00:00:00.000Z');
    expect(loaded.rows[1].When).toBeInstanceOf(Date);
    expect((loaded.rows[1].When as Date).toISOString()).toBe('2026-07-15T00:00:00.000Z');
    expect(loaded.rows[0].Region).toBe('North');
    expect(loaded.rows[2].Amount).toBeNull();
  });

  it('discovers column kinds across rows', async () => {
    const calls = { count: 0 };
    const source = new SharePointListDataSource(uniqueId(), 'L', fakeFetcher(sampleItems(), calls));
    const loaded = await source.load();
    const kinds = loaded.columns.reduce((acc: Record<string, string>, c) => {
      acc[c.internalName] = c.kind;
      return acc;
    }, {});
    expect(kinds.Title).toBe('text');
    expect(kinds.Amount).toBe('number');
    expect(kinds.When).toBe('date');
    expect(kinds.Region).toBe('text');
  });

  it('refetches when a new raw fetch promise arrives (cache invalidation)', async () => {
    const id = uniqueId();
    const calls = { count: 0 };
    // Each load() calls the injected fetcher; a new raw promise (what the web
    // part produces after a background refresh) must bypass any previous
    // normalized entry and fetch again.
    const fetcher = fakeFetcher(sampleItems(), calls);
    const a = new SharePointListDataSource(id, 'L', fetcher);
    await a.load();
    expect(calls.count).toBe(1);

    const fetcher2 = fakeFetcher(sampleItems(), calls);
    const b = new SharePointListDataSource(id, 'L', fetcher2);
    await b.load();
    expect(calls.count).toBe(2); // new raw promise invalidated the entry
  });

  it('falls back to "List <id>" as the name when no title is given', async () => {
    const id = uniqueId();
    const calls = { count: 0 };
    const source = new SharePointListDataSource(id, '', fakeFetcher([], calls));
    expect((await source.load()).name).toBe(`List ${id}`);
  });
});

describe('DemoDataSource', () => {
  it('loads the bundled demo CSV through the normalizer', async () => {
    const source = new DemoDataSource();
    expect(source.kind).toBe('demo');
    const loaded = await source.load();
    expect(loaded.rows.length).toBeGreaterThan(0);
    expect(loaded.columns.length).toBeGreaterThan(0);
    // Every column carries a detected kind.
    loaded.columns.forEach((c) => {
      expect(['text', 'number', 'date', 'boolean']).toContain(c.kind);
    });
  });
});

describe('createDataSource factory', () => {
  const listSource: ReportSourceConfig = { id: 's1', kind: 'list', listId: 'guid-1' };
  const demoSource: ReportSourceConfig = { id: 's2', kind: 'demo' };

  it('builds a list source when kind, listId and fetcher are all present', async () => {
    const calls = { count: 0 };
    const src = createDataSource(listSource, { listId: 'guid-1', listTitle: 'T', fetch: fakeFetcher([], calls) });
    expect(src.kind).toBe('list');
    expect(src.name).toBe('T');
  });

  it('falls back to the demo source for demo configs and missing deps', async () => {
    expect(createDataSource(demoSource, {}).kind).toBe('demo');
    // list config but no fetcher injected → demo fallback
    expect(createDataSource(listSource, {}).kind).toBe('demo');
    // list config, fetcher but no listId → demo fallback
    const calls = { count: 0 };
    expect(createDataSource(listSource, { fetch: fakeFetcher([], calls) }).kind).toBe('demo');
  });
});