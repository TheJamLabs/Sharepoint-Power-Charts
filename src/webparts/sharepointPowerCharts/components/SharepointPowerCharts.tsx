import * as React from 'react';
import { Spinner } from '@fluentui/react';
import { DataRow, FilterClause, IDataSource, InstanceConfig, LoadedSource, BlockConfig, ChartTimeWindow, MeasureInfoBlockConfig, SourceCacheInfo, FILTER_OPERATOR_LABELS, AGGREGATION_LABELS } from '../data/types';
import { applyFilters, buildChartSeries, buildWindowedChartSeries, latestDataTimestamp, latestDate, parseAnchorToDate } from '../data/query';
import { shapeHeatPoints } from '../data/heatGeo';
import { buildDrillUrl, parseDrillParams } from '../data/drill';
import { measureInfoEntries } from '../data/measureInfo';
import { formatDate } from '../utils/format';
import { linkedFilterStore } from '../filter/filterStore';
import KpiBlock from './block/KpiBlock';
import ChartBlock from './block/ChartBlock';
import TableBlock from './block/TableBlock';
import HeatMapBlock from './block/HeatMapBlock';
import FilterHub from './FilterHub';
import styles from './SharepointPowerCharts.module.scss';

export interface SharepointPowerChartsProps {
  config: InstanceConfig;
  /** Resolve a source id (from `config.sources`) to a data-source adapter. */
  getSource: (sourceId: string) => IDataSource;
  /**
   * Optionally report whether a list's rows came from the in-memory cache or a
   * fresh fetch. The web part supplies it so the debug strip can flag stale data.
   */
  getCacheInfo?: (listId: string) => SourceCacheInfo | undefined;
  /**
   * Optionally subscribe to a list's background cache refresh: the callback
   * fires after the web part swapped in fresh rows, so this card can silently
   * re-load instead of showing the pre-refresh snapshot until a filter change.
   */
  subscribeListChanges?: (listId: string, cb: () => void) => () => void;
}

interface ChartState {
  loaded?: LoadedSource;
  loading: boolean;
  error?: string;
  /** The measure register (approval status) source, loaded best-effort. */
  statusLoaded?: LoadedSource;
}

/**
 * Per-instance renderer. Reads the config's `role`:
 *  - hub     → renders the filter hub (dropdowns bound to the shared store)
 *  - viewer  → renders the single block, optionally applying linked filters
 *
 * Viewer instances subscribe to the shared filter store so they refresh the
 * instant a hub dropdown changes.
 */
export default class SharepointPowerCharts extends React.Component<SharepointPowerChartsProps, ChartState> {
  private unsubscribe: (() => void) | null = null;
  private listUnsubscribe: (() => void) | null = null;
  /** Monotonic load token: only the most recent load may land its result. */
  private loadSeq = 0;

  public state: ChartState = { loading: true };

  public componentDidMount(): void {
    this.attachStore();
    this.applyDrillParams();
    // Hubs load their own source inside FilterHub; only viewers load here.
    if (!this.isHub()) {
      this.attachListRefresh();
      // eslint-disable-next-line @typescript-eslint/no-floating-promises
      this.loadSource();
      this.loadStatusSource();
    }
  }

  public componentDidUpdate(prevProps: SharepointPowerChartsProps): void {
    this.attachStore();
    const nextSource = this.sourceId();
    const prevSource = this.resolveSourceId(prevProps.config);
    if (!this.isHub()) {
      if (this.sourceListId() !== this.resolveSourceListId(prevProps.config)) {
        this.attachListRefresh();
      }
      if (prevSource !== nextSource) {
        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        this.loadSource();
      }
    }
    // The register is independent of the block's source: reload only when the
    // configured register source itself changes.
    const prevStatus = prevProps.config.status ? prevProps.config.status.sourceId : '';
    if (!this.isHub() && prevStatus !== this.statusSourceId()) {
      this.loadStatusSource();
    }
  }

  public componentWillUnmount(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.listUnsubscribe) {
      this.listUnsubscribe();
      this.listUnsubscribe = null;
    }
  }

  private attachStore(): void {
    if (this.isViewer() && this.props.config.useLinkedFilters) {
      if (!this.unsubscribe) {
        this.unsubscribe = linkedFilterStore.subscribe(() => this.forceUpdate());
      }
    } else if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  private isViewer(): boolean {
    return this.props.config.role !== 'hub';
  }

  private isHub(): boolean {
    return this.props.config.role === 'hub' && !!this.props.config.hub;
  }

  private resolveSourceId(config: InstanceConfig): string {
    if (config.role === 'hub') {
      return (config.hub && config.hub.sourceId) || 'demo';
    }
    return (config.block && config.block.sourceId) || (config.sources[0] && config.sources[0].id) || 'demo';
  }

  private sourceId(): string {
    return this.resolveSourceId(this.props.config);
  }

  /** The SharePoint list id backing `config`'s active source, else undefined (demo). */
  private resolveSourceListId(config: InstanceConfig): string | undefined {
    const sid = this.resolveSourceId(config);
    const src = (config.sources || []).find((s) => s.id === sid);
    return src && src.kind === 'list' ? src.listId : undefined;
  }

  /** The SharePoint list id backing the active source, else undefined (demo). */
  private sourceListId(): string | undefined {
    return this.resolveSourceListId(this.props.config);
  }

  /**
   * (Re)subscribe to the active list's background refreshes so this card can
   * silently pull fresh rows the moment the web part swaps the cache — while a
   * refresh runs, the incoming data already passed its TTL and may have changed.
   * Re-armed whenever the block's list changes; hubs subscribe for themselves.
   */
  private attachListRefresh(): void {
    if (this.listUnsubscribe) {
      this.listUnsubscribe();
      this.listUnsubscribe = null;
    }
    const listId = this.sourceListId();
    if (listId && this.props.subscribeListChanges) {
      this.listUnsubscribe = this.props.subscribeListChanges(listId, () => {
        // eslint-disable-next-line @typescript-eslint/no-floating-promises
        this.loadSource(true);
      });
    }
  }

  /**
   * Load the block's source. `silent` skips the spinner (used by background
   * cache refreshes — the card keeps showing the current rows until new ones
   * land). A monotonic token drops stale responses so a slow load can never
   * overwrite a newer one after a source change.
   */
  private loadSource(silent?: boolean): void {
    const seq = ++this.loadSeq;
    if (!silent) {
      this.setState({ loading: true, error: undefined });
    }
    this.props
      .getSource(this.sourceId())
      .load()
      .then(
        (loaded) => {
          if (seq === this.loadSeq) {
            this.setState({ loaded, loading: false });
          }
        },
        (e) => {
          if (seq === this.loadSeq) {
            this.setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
          }
        }
      );
  }

  /** The configured measure-register source id, or '' when none is set. */
  private statusSourceId(): string {
    const status = this.props.config.status;
    return status ? status.sourceId : '';
  }

  /**
   * Load the measure register (approval status) source alongside the block's
   * source. Best-effort by design: a missing/broken register must never fail
   * the block itself — the badges simply don't render and nothing else changes.
   */
  private loadStatusSource(): void {
    const status = this.props.config.status;
    const declared = (this.props.config.sources || []).some((s) => s.id === this.statusSourceId());
    if (!status || !declared) {
      this.setState({ statusLoaded: undefined });
      return;
    }
    const sid = status.sourceId;
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    this.props
      .getSource(sid)
      .load()
      .then(
        // Ignore stale responses: only land if the register source is unchanged.
        (loaded) => {
          if (this.props.config.status && this.props.config.status.sourceId === sid) {
            this.setState({ statusLoaded: loaded });
          }
        },
        () => {
          if (this.props.config.status && this.props.config.status.sourceId === sid) {
            this.setState({ statusLoaded: undefined });
          }
        }
      );
  }

  /**
   * WS-E receiver (US12) — default-off (`applyQueryParams`). Reads
   * `?Column=value` pairs from the page URL once on mount and pushes them into
   * the shared linked-filter store, so this instance and every linked viewer
   * on the page open pre-filtered by a drill sender's carried filters. The
   * store is shared and `set` is a no-op when a value is unchanged, so the
   * call is idempotent across co-located instances.
   */
  private applyDrillParams(): void {
    const config = this.props.config;
    if (!config.applyQueryParams || typeof window === 'undefined' || !window.location) {
      return;
    }
    const params = parseDrillParams(window.location.search);
    for (const col in params) {
      if (Object.prototype.hasOwnProperty.call(params, col)) {
        linkedFilterStore.set(col, params[col]);
      }
    }
  }

  /** The block's drill config, when the block type supports drilling (KPI/chart). */
  private drillOf(block: BlockConfig): { urlTemplate: string; openInNewTab?: boolean; carryFilters?: boolean } | null {
    if (block.type !== 'kpi' && block.type !== 'chart') {
      return null;
    }
    const drill = block.drill;
    return drill && drill.urlTemplate ? drill : null;
  }

  /**
   * The drill token map: the token named after a column takes the column's
   * effective filter value — the block's own `eq`/`in` clauses first (so a
   * block-scoped measure filter always wins), then the linked filter store —
   * plus `{instanceId}`. Columns named but currently unselected resolve to ''.
   */
  private drillTokens(block: BlockConfig): Record<string, string> {
    const tokens: Record<string, string> = {};
    const put = (col: string, v: unknown): void => {
      if (!col || v === null || v === undefined) {
        return;
      }
      const s = String(v);
      if (s === '' || Object.prototype.hasOwnProperty.call(tokens, col)) {
        return;
      }
      tokens[col] = s;
    };
    (block.filter || []).forEach((c) => {
      if (!c.column) {
        return;
      }
      if (c.op === 'eq') {
        put(c.column, c.value);
      } else if (c.op === 'in' && Array.isArray(c.value) && c.value.length > 0) {
        put(c.column, c.value[0]);
      }
    });
    const snapshot = linkedFilterStore.snapshot();
    for (const col in snapshot) {
      if (Object.prototype.hasOwnProperty.call(snapshot, col)) {
        put(col, snapshot[col]);
      }
    }
    tokens.instanceId = this.props.config.instanceId;
    return tokens;
  }

  /** The resolved drill URL for a block, or null when the block has no drill. */
  private drillUrl(block: BlockConfig): string | null {
    const drill = this.drillOf(block);
    if (!drill) {
      return null;
    }
    const carry = drill.carryFilters ? linkedFilterStore.snapshot() : undefined;
    return buildDrillUrl(drill.urlTemplate, this.drillTokens(block), carry);
  }

  /** Open a drill URL, in a new tab by default (a drill leaves the dashboard). */
  private openDrill(url: string, openInNewTab: boolean): void {
    if (typeof window === 'undefined' || !window.location) {
      return;
    }
    if (openInNewTab) {
      window.open(url, '_blank');
    } else {
      window.location.href = url;
    }
  }

  /**
   * WS-D measure-info block (US05): the measure's register row, looked up by
   * the block's measure key(s) in the instance's `status` register source.
   * Read-only — the register is authoritative; only columns present on the
   * row with a non-blank value render (so later WS-A columns appear when they
   * exist). Fails soft: no register configured or no matching row renders a
   * short explanatory placeholder, never an error.
   */
  private renderMeasureInfo(block: MeasureInfoBlockConfig): React.ReactNode {
    const status = this.props.config.status;
    const loaded = this.state.statusLoaded;
    if (!status || !loaded) {
      return (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No register</p>
          <p>Configure the approval-status register for this instance to show measure definitions.</p>
        </div>
      );
    }
    const keyColumn = status.keyColumn || 'MeasureKey';
    const keys = this.statusKeyValues(block);
    const rows: DataRow[] = [];
    keys.forEach((key) => {
      if (rows.some((r) => String(r[keyColumn] ?? '') === key)) {
        return;
      }
      for (let i = 0; i < loaded.rows.length; i++) {
        if (String(loaded.rows[i][keyColumn] ?? '') === key) {
          rows.push(loaded.rows[i]);
          break;
        }
      }
    });
    if (rows.length === 0) {
      return (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No register row</p>
          <p>No register entry matches this block&apos;s measure key(s).</p>
        </div>
      );
    }
    return (
      <div>
        {rows.map((row) => {
          const key = String(row[keyColumn] ?? '');
          const entries = measureInfoEntries(row, block.fields);
          return (
            <div key={key} className={styles.measureInfo}>
              {entries.map((e) => (
                <div key={e.field} className={styles.measureInfoRow}>
                  <span className={styles.measureInfoLabel}>{e.label}</span>
                  <span className={styles.measureInfoValue}>{e.value}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  /**
   * Measure keys positively identified by the effective filters: `eq` or `in`
   * clauses on the block's key filter column (`keyFilterColumn`). `ne`/`contains`
   * clauses are ignored — they don't name a specific measure, so no single
   * status can be attributed. The keys are then matched against the register's
   * own `keyColumn`, which can differ from the block's filter column when the
   * two lists name the same key differently (e.g. Data's `MeasureKey` vs the
   * register's `publication_key`).
   */
  private statusKeyValues(block: BlockConfig): string[] {
    const status = this.props.config.status;
    if (!status) {
      return [];
    }
    const keyFilterColumn = status.keyFilterColumn || status.keyColumn || 'MeasureKey';
    const values: string[] = [];
    const push = (v: unknown): void => {
      if (v === null || v === undefined) {
        return;
      }
      const s = String(v);
      if (s !== '' && values.indexOf(s) === -1) {
        values.push(s);
      }
    };
    this.activeClauses(block).forEach((c) => {
      if (c.column !== keyFilterColumn) {
        return;
      }
      if (c.op === 'eq') {
        push(c.value);
      } else if (c.op === 'in' && Array.isArray(c.value)) {
        c.value.forEach(push);
      }
    });
    return values;
  }

  /** Distinct register status texts for each identified measure key. */
  private statusEntries(keys: string[]): { key: string; statuses: string[] }[] {
    const status = this.props.config.status;
    const loaded = this.state.statusLoaded;
    if (!status || !loaded) {
      return [];
    }
    const keyColumn = status.keyColumn || 'MeasureKey';
    const statusColumn = status.statusColumn || 'Status';
    const out: { key: string; statuses: string[] }[] = [];
    keys.forEach((key) => {
      const seen: string[] = [];
      loaded.rows.forEach((row) => {
        if (String(row[keyColumn] ?? '') !== key) {
          return;
        }
        const v = row[statusColumn];
        if (v === null || v === undefined) {
          return;
        }
        const s = String(v).trim();
        if (s !== '' && seen.indexOf(s) === -1) {
          seen.push(s);
        }
      });
      if (seen.length > 0) {
        out.push({ key, statuses: seen });
      }
    });
    return out;
  }

  /** Badge tone from the status text; unknown statuses fall back to neutral grey. */
  private statusToneClass(status: string): string {
    const s = status.toLowerCase();
    if (/(approved|live|active|current|published|signed)/.test(s)) {
      return styles.statusBadgeApproved;
    }
    if (/(rejected|withdrawn|superseded|retired|archived|failed|cancelled|canceled)/.test(s)) {
      return styles.statusBadgeRejected;
    }
    if (/(review|pend|draft|progress|awaiting|submitted|proposed)/.test(s)) {
      return styles.statusBadgeReview;
    }
    return styles.statusBadgeUnknown;
  }

  /** Status pills for the card header: one per distinct status of each measure on the block. */
  private renderStatusBadges(): React.ReactNode {
    const block = this.props.config.block;
    const status = this.props.config.status;
    if (!block || !status || !this.state.statusLoaded) {
      return null;
    }
    const entries = this.statusEntries(this.statusKeyValues(block));
    if (entries.length === 0) {
      return null;
    }
    const single = entries.length === 1 && entries[0].statuses.length === 1;
    return (
      <div className={styles.statusBadges}>
        {entries.map((entry) =>
          entry.statuses.map((s) => (
            <span
              key={entry.key + ':' + s}
              className={styles.statusBadge + ' ' + this.statusToneClass(s)}
              title={single ? entry.key : `${entry.key}: ${s}`}
            >
              {s}
            </span>
          ))
        )}
      </div>
    );
  }

  /** The clauses actually applied: block-scoped filters + any linked-store snapshot. */
  private activeClauses(block: BlockConfig): FilterClause[] {
    const { config } = this.props;
    const clauses: FilterClause[] = [];
    if (block.filter) {
      clauses.push(...block.filter);
    }
    if (config.useLinkedFilters) {
      // A time-window chart treats its anchor column — and any `periodColumns`
      // (e.g. FY/quarter) — as window-positioning inputs, not equals filters:
      // otherwise the axis would collapse to the selected period's own rows.
      const skip = new Set<string>();
      if (block.type === 'chart' && block.timeWindow) {
        skip.add(block.timeWindow.anchorColumn);
        (block.timeWindow.periodColumns || []).forEach((c) => skip.add(c));
      }
      const snapshot = linkedFilterStore.snapshot();
      Object.keys(snapshot).forEach((c) => {
        if (!skip.has(c)) {
          clauses.push({ column: c, op: 'eq', value: snapshot[c] });
        }
      });
    }
    return clauses;
  }

  private blockRows(block: BlockConfig): DataRow[] {
    const base = this.state.loaded ? this.state.loaded.rows : [];
    return applyFilters(base, this.activeClauses(block));
  }

  /**
   * True when the linked store holds values on columns other than `anchorColumn`
   * (relevant only for a viewer that applies linked filters). Any co-filter —
   * typically an FY/quarter field on the hub — narrows the rows, so the rolling
   * window must end where that filtered data ends rather than at the anchor
   * month's value, which may sit beyond the filtered set.
   */
  private hasCoFilters(anchorColumn: string): boolean {
    if (!this.props.config.useLinkedFilters) {
      return false;
    }
    return Object.keys(linkedFilterStore.snapshot()).some((c) => c !== anchorColumn);
  }

  /**
   * The linked `timeWindow.periodColumns` that currently hold a value in the
   * shared store. These position the window end (like `anchorColumn`) but were
   * excluded from the row filters, so the chart keeps its full history.
   */
  private linkedPeriodColumns(win: ChartTimeWindow): string[] {
    if (!this.props.config.useLinkedFilters || !win.periodColumns || win.periodColumns.length === 0) {
      return [];
    }
    const snapshot = linkedFilterStore.snapshot();
    return win.periodColumns.filter((c) => {
      if (c === win.anchorColumn) {
        return false;
      }
      const v = snapshot[c];
      return v !== undefined && v !== null && String(v).trim() !== '';
    });
  }

  /**
   * Window end when `periodColumns` are linked: the latest `windowColumn` date
   * among rows matching the block filters plus those period values — i.e. the
   * end of the selected period. Null when no period column is linked or no row
   * matches them (e.g. an as-yet-unpopulated future quarter), so callers fall
   * back to the default rule.
   */
  private periodWindowEnd(block: BlockConfig, win: ChartTimeWindow): Date | null {
    const periods = this.linkedPeriodColumns(win);
    if (periods.length === 0) {
      return null;
    }
    const snapshot = linkedFilterStore.snapshot();
    const periodClauses: FilterClause[] = periods.map((c) => ({ column: c, op: 'eq', value: snapshot[c] }));
    return latestDate(applyFilters(this.blockRows(block), periodClauses), win.windowColumn);
  }

  /**
   * The resolved window-end anchor for a chart block. Normally the linked
   * store's value on `timeWindow.anchorColumn` parsed to a Date. When `periodColumns`
   * (e.g. FY/quarter) are linked, the window ends at the selected period's end —
   * the latest `windowColumn` date among rows matching the block filters and
   * those period values — with the configured `lookback` as the span back from
   * it. When the hub links other columns instead (no `periodColumns`), the
   * filter set is the window end: the anchor re-anchors at the filtered rows'
   * latest `windowColumn` date, keeping `lookback` as the span — so a 12-month
   * window shows the 12 months back from the filtered period instead of
   * collapsing around a stale anchor month.
   */
  private windowAnchor(block: BlockConfig): Date | null {
    if (!(block.type === 'chart' && block.timeWindow)) {
      return null;
    }
    const win = block.timeWindow;
    const periodEnd = this.periodWindowEnd(block, win);
    if (periodEnd) {
      return periodEnd;
    }
    if (this.hasCoFilters(win.anchorColumn)) {
      return latestDate(this.blockRows(block), win.windowColumn);
    }
    return parseAnchorToDate(linkedFilterStore.getValue(win.anchorColumn));
  }

  /** Case-insensitive set of loaded column internal names, for presence checks. */
  private columnNames(): Set<string> {
    const cols = this.state.loaded ? this.state.loaded.columns : [];
    return new Set(cols.map((c) => c.internalName));
  }

  /** Count of `rows` whose `column` value is a finite number. */
  private numericRowCount(rows: DataRow[], column: string): number {
    const v = rows.map((r) => r[column]);
    const n = (x: unknown): number => (typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN);
    return v.filter((x) => isFinite(n(x))).length;
  }

  /** Count of `rows` whose `column` value is non-blank. */
  private countRowsWith(rows: DataRow[], column: string): number {
    return rows.filter((r) => {
      const v = r[column];
      return v !== null && v !== undefined && String(v).trim() !== '';
    }).length;
  }

  /**
   * Diagnostics strip shown only when the instance's `debug` flag is on. Prints
   * the count cross-tab (loaded -> matched -> grouped) plus column presence so a
   * "no data" report can be attributed without guessing.
   */
  private renderDebug(block: BlockConfig, rows: DataRow[]): React.ReactNode {
    const loaded = this.state.loaded;
    const present = this.columnNames();
    const mark = (col: string): string => (col ? (present.has(col) ? '✓' : '✗ missing') : '–');
    const lines: string[] = [];
    lines.push(`Source: ${loaded ? loaded.name : '(none)'}`);
    lines.push(`Loaded rows: ${loaded ? loaded.rows.length : 0}`);

    if (this.props.config.status) {
      const status = this.props.config.status;
      const sl = this.state.statusLoaded;
      const keyCol = status.keyColumn || 'MeasureKey';
      const filterCol = status.keyFilterColumn || keyCol;
      const mapping =
        filterCol === keyCol
          ? `${keyCol} → ${status.statusColumn || 'Status'}`
          : `${filterCol} → ${keyCol} → ${status.statusColumn || 'Status'}`;
      lines.push(`Status register: ${sl ? sl.name : '(not loaded)'} (${sl ? sl.rows.length : 0} rows, ${mapping})`);
    }

    const cacheInfo = this.props.getCacheInfo ? this.props.getCacheInfo(this.sourceListId() || '') : undefined;
    if (cacheInfo) {
      const hhmmss = (t?: number): string => (t ? new Date(t).toLocaleTimeString() : '–');
      const refreshes = cacheInfo.refreshCount ? `, refreshes ${cacheInfo.refreshCount}` : '';
      lines.push(`Cache: ${cacheInfo.hit ? 'HIT' : 'MISS'}${cacheInfo.persisted ? ' (persisted)' : ''} (hits ${cacheInfo.hitCount}, misses ${cacheInfo.missCount}${refreshes})`);
      lines.push(
        `  rows ${cacheInfo.rowCount != null ? cacheInfo.rowCount : '–'} · first fetched ${hhmmss(cacheInfo.firstLoadedAt)} · resolved ${hhmmss(cacheInfo.loadedAt)}`
      );
    }

    const clauses = this.activeClauses(block);
    if (clauses.length === 0) {
      lines.push('Filters: (none)');
    } else {
      clauses.forEach((c) => {
        const v = Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? '');
        lines.push(`Filter ${c.column} ${FILTER_OPERATOR_LABELS[c.op] || c.op} ${v}`);
        if (c.column) {
          lines.push(`  ${c.column} ${mark(c.column)} (${this.countRowsWith(rows, c.column)} values)`);
        }
      });
    }
    lines.push(`Matched rows (after filters): ${rows.length}`);

    if (block.type === 'chart') {
      let res: { labels: string[]; series: unknown[] };
      if (block.timeWindow) {
        const win = block.timeWindow;
        const anchor = this.windowAnchor(block) || latestDate(rows, win.windowColumn);
        res = anchor
          ? buildWindowedChartSeries(rows, anchor, win.windowColumn, win.bucket, win.lookback, block.yColumns, block.agg)
          : { labels: [], series: [] };
      } else {
        res = buildChartSeries(rows, block.xColumn, block.yColumns, block.agg, block.timeBucket, block.xOrderColumn);
      }
      lines.push(`X: ${block.xColumn} ${mark(block.xColumn)}`);
      lines.push(`Y: ${block.yColumns.join(', ')}`);
      block.yColumns.forEach((yc) => lines.push(`  Y ${yc} ${mark(yc)} (${this.numericRowCount(rows, yc)} numeric)`));
      lines.push(`Aggregation: ${AGGREGATION_LABELS[block.agg] || block.agg}`);
      lines.push(`Chart: ${block.chart}${block.timeBucket ? `, bucket=${block.timeBucket}` : ''}${block.xOrderColumn ? `, order=${block.xOrderColumn}` : ''}`);
      if (block.timeWindow) {
        const anchor = this.windowAnchor(block) || latestDate(rows, block.timeWindow.windowColumn);
        const anchorLabel = anchor ? anchor.toISOString().slice(0, 7) : 'none';
        const periodCols = this.linkedPeriodColumns(block.timeWindow);
        const reAnchored = this.hasCoFilters(block.timeWindow.anchorColumn);
        const mode =
          periodCols.length > 0
            ? `, period end: ${periodCols.join(', ')}`
            : reAnchored
              ? ', re-anchored: co-filters active'
              : '';
        lines.push(
          `Window: ${block.timeWindow.lookback}×${block.timeWindow.bucket} ending ${anchorLabel} (anchor column ${block.timeWindow.anchorColumn}${mode})`
        );
      }
      lines.push(`X groups: ${res.labels.length}`);
    } else if (block.type === 'kpi') {
      lines.push(`Measure: ${block.measure.column} ${mark(block.measure.column)} (${this.numericRowCount(rows, block.measure.column)} numeric)`);
      lines.push(`Aggregation: ${AGGREGATION_LABELS[block.measure.agg] || block.measure.agg}`);
    } else if (block.type === 'table') {
      lines.push(`Columns: ${block.columns.join(', ')}`);
      block.columns.forEach((c) => lines.push(`  ${c} ${mark(c)}`));
      if (block.groupBy) lines.push(`Group by: ${block.groupBy}`);
      if (block.subtotalColumn) lines.push(`Subtotal: ${block.subtotalColumn}`);
      lines.push(`Rows shown: ${rows.length}${block.limitRows ? ` (capped ${block.limitRows})` : ''}`);
    } else if (block.type === 'heat-map') {
      lines.push(`Lat: ${block.latColumn} ${mark(block.latColumn)}`);
      lines.push(`Lon: ${block.lonColumn} ${mark(block.lonColumn)}`);
      lines.push(`Measure: ${block.measure.column} ${block.measure.agg} ${mark(block.measure.column)}`);
      if (block.groupByColumn) lines.push(`Group by: ${block.groupByColumn} ${mark(block.groupByColumn)}`);
      const shaped = shapeHeatPoints(rows, {
        latColumn: block.latColumn,
        lonColumn: block.lonColumn,
        labelColumn: block.labelColumn,
        groupByColumn: block.groupByColumn,
        measure: block.measure
      });
      lines.push(`Heat points: ${shaped.points.length}`);
      lines.push(`Skipped rows (invalid coords): ${shaped.skipped}`);
      lines.push(`Basemap: ${block.basemap || 'light'}; gradient: ${(block.color && block.color.preset) || 'custom'}`);
    }

    return <pre className={styles.cardDebug}>{lines.join('\n')}</pre>;
  }

  /**
   * The most recent data period in the loaded (unfiltered) source, driving the
   * "Data as of" card footer. Prefers the per-instance `dataAsOfColumn`; falls
   * back to the latest value across every date column.
   */
  private dataAsOf(): Date | null {
    const loaded = this.state.loaded;
    return loaded ? latestDataTimestamp(loaded.rows, loaded.columns, this.props.config.dataAsOfColumn) : null;
  }

  private renderViewer(): React.ReactNode {
    const block = this.props.config.block;
    if (!block) {
      return (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No block</p>
          <p>Open the edit properties pane and pick a block for this viewer.</p>
        </div>
      );
    }
    const cardTitle = (
      <div className={styles.cardHeader}>
        {block.title ? <p className={styles.cardTitle}>{block.title}</p> : null}
        {this.renderStatusBadges()}
      </div>
    );

    let body: React.ReactNode;
    if (this.state.loading) {
      // Whole payload is paged in (possibly many REST requests) — show a clear
      // spinner inside the card rather than a misleading "No data" placeholder.
      body = (
        <div className={styles.cardLoading}>
          <Spinner label="Loading data…" />
        </div>
      );
    } else {
      const rows = this.blockRows(block);
      const columns = this.state.loaded ? this.state.loaded.columns : [];
      let blockBody: React.ReactNode;
      switch (block.type) {
        case 'kpi':
          blockBody = <KpiBlock config={block} rows={rows} />;
          break;
        case 'chart':
          blockBody = <ChartBlock config={block} rows={rows} anchorDate={this.windowAnchor(block)} />;
          break;
        case 'measure-info':
          blockBody = this.renderMeasureInfo(block);
          break;
        case 'table':
          blockBody = <TableBlock config={block} rows={rows} columns={columns} />;
          break;
        case 'heat-map':
          blockBody = <HeatMapBlock config={block} rows={rows} />;
          break;
        default:
          blockBody = null;
      }
      body = [this.props.config.debug ? this.renderDebug(block, rows) : null, blockBody];
    }

    const dataAsOf = this.dataAsOf();
    // WS-E (US12): a block with a drill config makes the whole card a link to
    // the detail page, carrying the selection over as query parameters.
    const drillUrl = this.drillUrl(block);
    const drill = this.drillOf(block);
    const drillLabel = drill
      ? `Open detail page for ${block.title || this.props.config.instanceId}`
      : undefined;
    const cardProps = drill && drillUrl
      ? {
          role: 'link',
          tabIndex: 0,
          'aria-label': drillLabel,
          title: drillLabel,
          className: styles.card + ' ' + styles.drillTarget,
          onClick: () => this.openDrill(drillUrl, drill.openInNewTab !== false),
          onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              this.openDrill(drillUrl, drill.openInNewTab !== false);
            }
          }
        }
      : {};

    return (
      <div className={styles.card} {...cardProps}>
        {cardTitle}
        <div className={styles.cardBody}>{body}</div>
        {dataAsOf ? (
          <div className={styles.cardFooter}>Data as of: {formatDate(dataAsOf)}</div>
        ) : null}
      </div>
    );
  }

  public render(): React.ReactElement<{}> {
    if (this.props.config.role === 'hub' && this.props.config.hub) {
      // FilterHub owns its own loading/error state; nothing to load up here.
      return (
        <div className={styles.root}>
          <FilterHub
            hub={this.props.config.hub}
            getSource={this.props.getSource}
            dataAsOfColumn={this.props.config.dataAsOfColumn}
            sourceListId={this.sourceListId()}
            subscribeListChanges={this.props.subscribeListChanges}
          />
        </div>
      );
    }

    return (
      <div className={styles.root}>
        {this.state.error ? <div className={styles.subtitle}>{this.state.error}</div> : null}
        {this.renderViewer()}
      </div>
    );
  }
}