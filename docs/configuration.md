# Configuration help — SharePoint Power Charts

This guide explains how a report is put together and what every property in the
web part configuration means. It is written for the person *configuring* the
web part (the "power user" / site admin), not for developers.

> This is a **reference**. If you just want a first report in under five
> minutes, add the web part to a page — it renders the *Sales dashboard*
> preset on the bundled demo data immediately, and you can then point it at
> your own list.

---

## 1. How the web part is organized

Every page is built from **instances** of the same web part. Each instance has
one of two jobs (its **role**):

| Role | What it does |
|---|---|
| **Viewer** | Renders exactly **one block** — a KPI card, a chart, a table, or a measure-info register view — from one data source. |
| **Hub** | Renders **linked filter dropdowns** (e.g. Service, Financial year). No block itself — it exists to filter the viewers. |

Instances on the same page share a *linked filter store*: when someone picks a
value in a hub dropdown, every viewer that has *Use linked filters* switched on
re-queries and redraws immediately.

A typical "dashboard page" therefore contains one hub at the top and several
viewers below it, all reading the same underlying list.

The property pane for every instance is grouped under **Instance settings**
and contains the same sections:

- **Data sources** — the lists (or the built-in demo) the instance can read
- Role-specific editors (block wizard for viewers, filter fields for hubs)
- **Export config** / **Import** buttons at the bottom

---

## 2. Data sources

Every instance holds its own *source table* — the list of sources it can read.
A viewer block picks one of them via **Source**.

- **Demo data** — a bundled, **fictional** dataset (retail sales records with
  period, department, measure, value and status columns) for a made-up chain,
  used here purely as an example. It exercises exactly the same pipeline as a
  live list, so it is ideal for learning. It is always available, even before
  any list is configured.
- **SharePoint list** — a web part can be added to any site and pointed at any
  list the current user can read. Click **Add list source**, pick the list, and
  (optionally) rename it — the name defaults to the list title.

For each list, the web part discovers the columns and their **types**
(text / number / date / boolean). It reads rows through the SharePoint REST API
**as the signed-in user** — no elevated permissions are requested, and the
report shows exactly what that user is allowed to see.

> ⚠️ **Canonical column names.** Configs reference columns by *internal name*
> (e.g. `PeriodStart`, `MeasureKey`) — the dropdowns in the editor show
> friendly display names, so you rarely need to type them. Filter *values*
> (e.g. a `MeasureKey` equals `SAL_TOTAL`) come from the list's own data:
> the bundled demo dataset deliberately uses different key values from any
> live list, so pick filter values from the **actual list** you bound.

---

## 3. Blocks — settings common to all block types

| Property | Meaning |
|---|---|
| **Type** | KPI, Chart, Table, Measure info (register), or Geographic heat map. You pick this first — the rest of the form changes. |
| **Title** | The card's heading. |
| **Source** | Which data source (from *Data sources*) this block reads. |
| **Width (cols)** | Block width in the 12-column grid (`layout.cols`). 12 = full width, 6 = half, 4 = third. |
| **Block filters** | Filters applied to *this block only*, **on top of** any linked-filter values and on top of global report filters. |

### Filters & operators

A filter rule is **Column** + **Operator** + **Value**. Supported operators:

| Operator | Meaning |
|---|---|
| `eq` / `ne` | Equals / Not equals |
| `gt` `ge` `lt` `le` | Greater than (or equals) / Less than (or equals) — works on numbers and dates |
| `contains` | Text contains the value (case-insensitive substring) |
| `in` | Value is one of a list (enter several values) |

Dates in filter values are entered as `YYYY-MM-DD` (e.g. `2026-07-01`).

---

## 4. KPI blocks

The KPI card shows one **measure** (a big number), an optional **sparkline** of
its recent trend (with per-point hover tooltips), and an optional **delta
chip** comparing the number against the previous period.

| Property | Meaning |
|---|---|
| **Measure column** | Which numeric column to aggregate. |
| **Aggregation** | `Sum`, `Count`, `Distinct count`, `Average`, `Min`, `Max`, or `Ratio (num / denom)`. |
| **Numerator / Denominator column** | Only for `Ratio`: the two columns whose per-row values form the ratio (e.g. orders returned over total orders). |
| **Compare column** | An optional **date** column used to compute the delta (e.g. `PeriodStart`). |
| **Compare bucket** | The bucketing for the *previous* period: Day / Week / Month / Quarter / Year. Month is a common choice. |
| **Color** | Accent colour of the big number / sparkline (a hex value, e.g. `#0f6cbd`). |
| **SPC status chip** | Optional. Needs **Compare column** set. Badges the card with the SPC verdict on its own series window: `Improving` / `Stable` / `Concern` / `Change detected` / `Cannot assess` (see below). Off by default. |
| **Polarity** | Which direction counts as good: `Higher is better` / `Lower is better`, or `None`. Drives the SPC status wording — with `None` an out-of-control card reads as the unclassified `Change detected`. Also reused by the chart interpretation (§5). |
| **Target assurance chip** | Optional. Switch on and set a **Target value** + **Target polarity** to classify the card's recent window against the target: `On track` / `Off track` / `Mixed vs target` (see below). Off by default. |
| **Drill link** | Optional. Makes the whole card a link to a detail page built from a URL template — see the *Drill link* subsection at the end of §5 (shared with charts). Off by default. |

### How the delta chip works ("vs prev")

The chip compares the **last two buckets of the compare column found inside
the rows the block already filters to** — it does *not* mean "this calendar
month vs last calendar month".

- **Previous = the nearest earlier bucket that actually has data** (gaps are
  skipped, not zero-filled).
- The delta is `%` change; the chip labels the unit explicitly, e.g.
  `▲ 29.5% vs prev month`, `▼ 4.1% vs prev quarter`.
- Because the comparison happens inside the filtered rows, a linked
  FY/quarter selection in a hub changes the meaning: with FY 2026/27 **and**
  Q2 linked, a `vs prev month` chip compares **Sep 2026 vs Aug 2026** —
  month-on-month *inside the quarter* — not "vs the previous quarter".
- No filters → the comparison uses the last two buckets in the whole source.

### Intel chips on KPI cards (SPC status / target assurance)

Two optional chips — both **off by default** — let a KPI card answer "has anything
meaningful changed, and are we on target?":

- **SPC status chip** — needs **Compare column** set and at least two periods of
  data. It runs the same SPC engine as the chart control limits over the card's
  own series (R1–R5 signal rules), reads the direction of the out-of-control
  movement vs the centre line, and maps it through **Polarity**: above-centre
  movement with *higher is better* (or below-centre with *lower is better*) =
  **Improving**; the opposite direction = **Concern**; all points within limits =
  **Stable**; a signal with **Polarity = None** = **Change detected**
  (unclassified). Fewer than two periods → **Cannot assess**.
- **Target assurance chip** — switch the toggle on, then set a **Target value**
  and **Target polarity**. Each period in the card's window is compared with the
  target (`≥` when higher is better, `≤` when lower is better): **On track**
  when at least 80% of the periods meet it, **Off track** when at most 20% meet
  it, **Mixed vs target** otherwise. Fewer than two periods, or a missing
  target/polarity → no chip. A stable-but-off-target measure therefore shows
  **Off track** — variation and target performance are deliberately kept
  separate, never merged into one colour.
- Both chips render under the delta chip; hovering a chip shows the full
  sentence behind the verdict.

---

## 5. Chart blocks

### Basic chart properties

| Property | Meaning |
|---|---|
| **Chart kind** | `bar`, `line`, `donut`, `pie`, `polarArea`, or `radar`. |
| **X column** | The category column for the axis — or, when a time bucket is set, a **date** column for the time series. |
| **Y columns** | One or more numeric columns to plot (each aggregated with the same aggregation). Multiple Y columns draw one series each. |
| **Aggregation** | How Y values combine per X bucket: `sum`, `count`, `distinctCount`, `average`, `min`, `max` (see §3). |
| **Time bucket** | Day / Week / Month / Quarter / Year — turns the X column into a chronological series with one tick per bucket. Off = X categories as-is. |
| **X order column** | Orders the X categories by the *earliest value* of this column. Use it when the X axis shows a display label but should sort by a real date or number (e.g. order a `MonthLabel` axis by `PeriodStart`). Ignored when a time bucket is set (already chronological). |
| **Stacked** | On/off — for bar charts with several Y columns or multiple series. |
| **Legend** | Show/hide and position (top / bottom / left / right). |
| **Height** | Optional fixed chart height in px (defaults to an automatic fit). |
| **Drill link** | Optional. Makes the whole chart card a link to a detail page built from a URL template — see the *Drill link* subsection below. Off by default. |

### SPC control charts

Switch **SPC** on for a **bar or line time series** to overlay statistical
process control reference lines — the **centre line** (average) plus **UCL /
LCL** (upper/lower control limits, typically 3σ) — with dashed reference lines
and an inline summary box beside the chart. It lets a trend chart double as a
quality-control chart (e.g. for measures run under a defined limit).

### Plain-English interpretation (SPC panel)

For a time series with **SPC** on, switch **Interpretation** on to add a
sentence under the SPC summary box that explains the chart's verdict in plain
English — e.g.:

- `No significant change detected in Waiting days over the last 12 periods: all points are within control limits.`
- `Evidence of improvement detected in Waiting days: out-of-control movement in the favourable direction (Falling vs centre, rule R1).`
- `Evidence of deterioration detected in Waiting days: out-of-control movement on the unfavourable side (Rising vs centre, rule R1, R5).`

The verdict is **deterministic**: it is derived from the same SPC rule flags
and signal direction as the numbered signal list, mapped through the chart's
**Polarity** (higher/lower is better) — it is never a month-to-month value
delta. With **Polarity = None** an out-of-control signal reads as an
unclassified *Change detected* ("no polarity is configured, so this is not
classified as improvement or deterioration"). When the chart is stable the
sentence says so; too few periods → *Cannot assess*. If several signals exist,
the sentence follows the **most recent** out-of-control point and lists that
point's rule codes.

### Target assurance row (time series)

With **Target assurance** set on a time-series chart (same toggle/value/polarity
editor as the KPI card, §4), a row of chips renders **above the chart** — one
per series — classifying how the series has performed against the target
recently: `On track` / `Off track` / `Mixed vs target` (thresholds as in §4).
Target performance is reported alongside, never merged into, the variation
verdict.

### Rolling time windows (the "last N buckets" chart)

Instead of plotting the whole axis, a chart can show **exactly `lookback`
buckets ending at a chosen point**. This is the property-pane section with the
"None — window ends at the linked-filter month" placeholder.

| Property | Meaning |
|---|---|
| **Anchor column** | The *linked store* column whose selected value is the window's **end**. The linked value is **not** applied as an equals filter — it only decides where the axis ends (e.g. a hub `MonthLabel` = Jul 2026 → window ends at Jul 2026). |
| **Window column** | The **date** column that is bucketed into the time series (e.g. `PeriodStart`). |
| **Bucket** | Granularity of the window's ticks: day / week / month / quarter / year. |
| **Lookback** | How many buckets to show backwards from the anchor (e.g. 12 months, 24 months, 7 days). Free number, no presets. |
| **Period columns (optional)** | Linked columns that **position the window end instead of filtering the rows** (multi-select). When a value is selected for any of them, the window ends at the latest `windowColumn` date among the rows that match the block's other filters **plus** those values — i.e. at the *end of the selected period* — and still draws the full `lookback` of data back from it. |

Behaviour notes:

- Gap buckets are **zero-filled**, so the axis always shows exactly `lookback`
  evenly spaced ticks (e.g. the first months of a financial year render as 0
  when the hub selects a later period).
- When the hub links extra period columns as well (e.g. `FinancialYear` +
  `FinancialQuarter`), the window **ends at the filtered rows' latest**
  `windowColumn` **date** — the filter set picks the end and `lookback` is the
  span back from it. Example: FY 2026/27 + Q2 linked → the window ends at
  Sep 2026 and draws 12 months back from it, **not** just the quarter's own rows.
- With **no** anchor or period value linked, the window ends at the filtered
  rows' latest date (same default rule).

---

### Drill link (KPI cards and charts)

Switch **Drill link** on for a KPI or chart card to make the **whole card
clickable** — it opens the detail page for the measure the card shows (keyboard:
`Enter` / `Space` on the focused card). The link is built from a **URL template**,
e.g. `/SitePages/Detail.aspx?measure={MeasureKey}`.

| Property | Meaning |
|---|---|
| **Detail page URL template** | The page + query/path, with `{Token}` placeholders. A `{Column}` token becomes that column's **effective filter value** (the block's own filters first, then linked-filter values); `{instanceId}` becomes this instance's id. A token with no value becomes an empty string (an optional segment can be left in for an unselected column); an unknown placeholder is left **literal**, so a template typo stays visible in the URL instead of hiding. |
| **Open in a new tab** | Default **on** — a drill leaves the dashboard; the card navigates in place only when switched off. |
| **Carry linked filters as query parameters** | Appends every non-empty linked-filter value as encoded `Column=value` parameters (`?` when the template has none, `&` when it already has a query). The receiving page re-applies them to instances that have **Apply page-URL filter params** switched on. Default off. |

Example: with `Service` and `Month` selected in a hub, the template
`/SitePages/Detail.aspx?measure={MeasureKey}` with *carry* on links to
`/SitePages/Detail.aspx?measure=ADM_TOTAL&Service=IPU&Month=2026-09` (values
URL-encoded).

---

## 6. Measure info blocks

A **Measure info** block renders the **registered definition** of the measure(s)
the block filters on — the row from the *measure register* that stands behind the
numbers (definition, group, unit, aggregation, frequency, definition version,
register title, gap note, governance status). It is a read-only reference card:
no aggregation, no chart, no drill.

| Property | Meaning |
|---|---|
| **Type** | Measure info (register). The block needs the register list declared as a data source **and** configured as the instance's *Status register* (§10) — without either, the card renders a *"No register"* placeholder, never an error. |
| **Fields to show** | The register columns displayed, in order (multi-select drop-down; toggle on/off like the chart Y columns). Defaults to the standard projection: Measure, Group, Unit, Aggregation, Frequency, Decimal places, Definition version, Register title, Notes / gap, Governance status. |

How it behaves:

- The measure keys come from the block's filters on the **key filter column** —
  the same mapping the status badges use (§10), so filters on the data list's
  `MeasureKey` resolve against the register's `publication_key` correctly.
- Only register columns that **exist on the loaded row with a non-blank value**
  are shown — register columns added later (e.g. Owner / Source / Target once the
  governance process publishes them) appear automatically; an empty register cell
  renders nothing rather than a blank line.
- Multiple matching keys (e.g. an `in` filter) render one card section per key.
- No matching key → a *"No register row"* placeholder.

---

## 7. Table blocks

| Property | Meaning |
|---|---|
| **Columns** | Which columns to display (canonical names; pick from the discovered columns). |
| **Group by** | Optional categorical column: rows are grouped and the group appears as a section/row with a subtotal. |
| **Subtotal column** | The numeric column aggregated into group subtotals when *Group by* is set. |
| **Subtotal aggregation** | `sum`, `count`, `average`, etc. for the subtotals. |
| **Limit rows** | Cap on displayed rows (applied after grouping), e.g. `100`. |

---

## 8. Geographic heat map blocks

A heat map block plots your list's rows on an interactive map (Leaflet), with
the visual intensity driven by a **measure** you choose. It mirrors the
capabilities of commercial heat-map controls (e.g. Power BI's Azure Maps heat
visual) **without any paid or API-key dependency** — the map library and the
heat renderer ship inside the web part bundle.

| Property | Meaning |
|---|---|
| **Latitude column** | Numeric column holding latitude (−90 … 90). |
| **Longitude column** | Numeric column holding longitude (−180 … 180). |
| **Tooltip label column** | Optional column whose value shows in the marker tooltip (defaults to the `lat, lon` pair). |
| **Group by region (optional)** | Categorical column: rows are grouped, each group is plotted at the **centroid of its valid members**, and the measure is aggregated per group (region mode). Unset = one point per row (point mode). |
| **Weight measure column** | Numeric column whose aggregated value drives heat intensity and marker colour. |
| **Weight aggregation** | `sum`, `count`, `distinctCount`, `average`, `min`, `max`, or `ratio`. |
| **Colour scheme** | Gradient preset: `viridis`, `inferno`, `turbo`, `blueRed` (default), `traffic`, or `coolWarm`. |
| **Custom colours** | Switch on to override the preset with your own **min / mid / max** hex colours (`#rrggbb`). |
| **Colour domain min / max** | Fix the colour scale to absolute values instead of the data's own min/max (blank = data-driven). |
| **Logarithmic intensity scaling** | On = the colour scale is log-scaled (useful when a few points dominate). |
| **Basemap** | `light` (CARTO), `dark` (CARTO), `osm` (OpenStreetMap), or `custom` (your own tile URL template + attribution). |
| **Heat radius / blur / maximum intensity** | leaflet.heat layer tuning: point radius in px, blur in px, and the intensity ceiling (1 = normalise to the data's max). |
| **Map height** | Card height in px (default 420). |
| **Show gradient legend** | On = a gradient bar with min/max labels under the map. |
| **Show point markers and tooltips** | On = circle markers sized and coloured by weight, with hover tooltips. |

Behaviour notes:

- Rows whose coordinates are **missing, non-numeric, non-finite, or out of
  range** are skipped and counted; the count is surfaced in the card footer.
  Blank cells never coerce to 0 — a missing coordinate is not a position on
  the equator.
- In region mode a group whose members are **all** invalid is dropped and its
  rows counted as skipped; a group with some valid members is plotted at the
  centroid of the valid ones.
- The map needs network access to the chosen tile server (CARTO/OSM are
  key-free). If tiles fail to load the heat layer still renders on a plain
  background.

---

## 9. Filter hubs

A hub renders one dropdown per **field**. Its configuration is:

| Property (field) | Meaning |
|---|---|
| **Column** | Which column's distinct values fill the dropdown. |
| **Label (optional)** | Friendly heading shown above the dropdown (defaults to the column name). |
| **Searchable** | Render as a searchable combo so long option lists can be narrowed by typing. |
| **Order by (optional)** | Column whose *earliest value* orders the option list (e.g. order a month-label list by `PeriodStart`). Unset → values keep first-seen data order. |
| **Direction** | `asc` / `desc` for the ordered list (ignored without *Order by*). |
| **Default (optional)** | Selection applied **on load only when the column has no value yet**: `latest` = the newest (chronologically last) option, `latestOne` = the second-newest. Most useful with *Order by* set — e.g. default a month dropdown to the most recent finished month. |
| **Filter rows (optional)** | A small expression limiting *which rows* contribute options (this also governs the default, since it is computed from the same option set). |

The **filter rows** expression grammar: one or more clauses

```
Column OP value   (clauses separated by ',' or 'and')
```

- `OP` is one of `eq | ne | gt | ge | lt | le | contains`
- values may optionally be wrapped in quotes; dates as `YYYYMMDD`

Example:

```
PeriodStart GE '20200101', MeasureGroup eq 'Sales'
```

The hub also has **Source** (which source's distinct values to read) and an
optional **Title** heading.

---

## 10. Data as of, debug strip, and status badges (viewers)

All three live in the viewer part of the pane.

### Data as of footer

Every card footer shows how fresh the data is. Auto (recommended) works
without setup:

- List sources: the **newest internal `Modified` date** of the fetched list
  (i.e. when the list actually last changed).
- Sources without a `Modified` column (the demo CSV): the latest value across
  the date columns.

An explicit **Data as of column** (e.g. `PeriodEnd`) overrides both — use this
only when you want the footer to show a business date (e.g. the period the
data is for) instead of the load date.

### Debug strip

Turn **Debug** on to render a small diagnostic line inside the card with the
**loaded / matched / grouped** row counts (and, when a status register is
configured, a `Status register:` line). Useful when a chart looks empty — it
tells you whether the source loaded at all, whether filters matched zero rows,
or whether the aggregation grouped everything into nothing. Leave it off in
production.

### Measure status badges

A viewer can badge its card header with the **approval status** of the
measure(s) it shows, resolved from a second list — a *measure register* that
maps each measure key to a status text (e.g. "Approved", "In review",
"Withdrawn"). Configuration:

| Property | Meaning |
|---|---|
| **Status register source** | The source (from *Data sources*) whose rows carry measure-key → status. Loaded best-effort: a missing or failing register never stops the block from rendering. |
| **Key column** | Column in the *register* holding the measure key (default `MeasureKey`). |
| **Key filter column** | Column in the *block's source* holding the keys the block filters on. Defaults to the key column, then `MeasureKey`. Needed when the register names its identity column differently — e.g. the data list filters on `MeasureKey` while the register stores the same bare keys under `publication_key`. |
| **Status column** | Column holding the status text (default `Status`). |

The pane auto-corrects this mapping when the defaults are absent from the
register: if the register has no `MeasureKey` / `Status` columns, the key and
status columns are prefilled from what it actually has (e.g. `publication_key`
/ `GovernanceStatus` on the DW-EPR register) — so badges work without manual
column picking.

Badge tone is derived from the status text (case-insensitive):

- **Green (approved)** — contains `approved`, `live`, `active`, `current`, `published`, `signed`
- **Red (rejected)** — contains `rejected`, `withdrawn`, `superseded`, `retired`, `archived`, `failed`, `cancelled`
- **Amber (in review)** — contains `review`, `pend`, `draft`, `progress`, `awaiting`, `submitted`, `proposed`
- **Grey (unknown)** — anything else

One pill is rendered per distinct status of each measure key the block shows
(e.g. two pills when a block aggregates two measures with different statuses).

---

## 11. Export / Import

The report configuration is a single **versioned JSON document**
(`schemaVersion: 1`), validated on import with a JSON Schema (AJV), so a
malformed or incompatible file is rejected with a readable error instead of
half-applying.

The **?** button in the same footer opens this reference in a dialog inside
the pane, so the help is one click away without opening the repository.

- **Export config** — downloads the current instance's config (`.json`).
  Use it to back up, copy, or share a report.
- **Import** — pick a previously exported file. Requires a recognizable
  instance config (must contain an `instanceId`); older exported configs are
  upgraded to the current schema version on import and the errors list shows
  precisely which fields failed validation. The intelligence keys
  (`spcStatus`, `interpretation`, `polarity`, `assurance`), the drill link
  (`drill`), the `applyQueryParams` instance flag, and the `fields` list on
  measure-info blocks are all optional and default to their neutral setting,
  so older exports round-trip unchanged at `schemaVersion: 1`.

> Because every block/source reference lives in the JSON, a report can be
> authored, reviewed, and pasted between sites or tenants without touching
> code — checklist for sharing: the target list IDs exist on the target site
> and the current user can read them.

---

## 12. Presets

When an instance is created it starts from a **preset** — a pre-authored
report over the demo dataset (e.g. the *Sales dashboard*: KPI cards, a sales
trend chart, and a department breakdown). Selecting a preset in the pane
**overwrites the current report**, so export first if you have work in
progress. Presets are the fastest way to learn what each block type can do.

---

## 13. Example configurations

These are real shapes you get from the editor (abridged for readability).

**Viewer — KPI with a linked-filter delta (demo source), full width:**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-abc123",
  "role": "viewer",
  "sources": [{ "id": "demo", "kind": "demo", "name": "Northwind Retail (demo)" }],
  "useLinkedFilters": true,
  "block": {
    "id": "blk-kpi1",
    "sourceId": "demo",
    "type": "kpi",
    "title": "Total sales",
    "layout": { "cols": 4 },
    "color": "#0f6cbd",
    "measure": { "column": "Value", "agg": "sum" },
    "compareColumn": "PeriodStart",
    "compareBucket": "month",
    "drill": { "urlTemplate": "/SitePages/Detail.aspx?measure={MeasureKey}", "carryFilters": true },
    "filter": [{ "column": "MeasureKey", "op": "eq", "value": "SAL_TOTAL" }]
  }
}
```

**Viewer — KPI with SPC status + target assurance (default-off keys):**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-kpi2",
  "role": "viewer",
  "sources": [{ "id": "demo", "kind": "demo" }],
  "block": {
    "id": "blk-kpi2",
    "sourceId": "demo",
    "type": "kpi",
    "title": "Waiting days",
    "layout": { "cols": 4 },
    "measure": { "column": "Value", "agg": "avg" },
    "compareColumn": "PeriodStart",
    "compareBucket": "month",
    "spcStatus": true,
    "polarity": "low-is-good",
    "assurance": { "target": 90, "polarity": "low-is-good" }
  }
}
```

(`spcStatus`, `polarity` and `assurance` are optional and default to off — the
chart equivalents are `interpretation`, `polarity` and `assurance`.)

**Viewer — measure info card (register definition, e.g. one IPU census measure):**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-mi1",
  "role": "viewer",
  "sources": [
    { "id": "dat", "kind": "list", "listId": "a8078081-48b8-4952-8b19-6239a20d7e3e", "name": "DW-EPR-Measure-Data" },
    { "id": "reg", "kind": "list", "listId": "4ac4ccae-bfac-4668-9075-4996cfbb20b3", "name": "DW-EPR-Measure-Register" }
  ],
  "useLinkedFilters": true,
  "block": {
    "id": "blk-mi1",
    "sourceId": "reg",
    "type": "measure-info",
    "title": "IPU admissions",
    "layout": { "cols": 12 },
    "filter": [{ "column": "MeasureKey", "op": "eq", "value": "IPU_ADMITTED" }]
  },
  "status": {
    "sourceId": "reg",
    "keyFilterColumn": "MeasureKey",
    "keyColumn": "publication_key",
    "statusColumn": "GovernanceStatus"
  }
}
```

**Viewer — 12-month rolling window chart ending at the linked period:**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-xyz789",
  "role": "viewer",
  "sources": [{ "id": "demo", "kind": "demo" }],
  "useLinkedFilters": true,
  "block": {
    "id": "blk-chart1",
    "sourceId": "demo",
    "type": "chart",
    "title": "Sales trend",
    "layout": { "cols": 8 },
    "chart": "line",
    "xColumn": "PeriodStart",
    "yColumns": ["Value"],
    "agg": "sum",
    "timeBucket": "month",
    "stacked": false,
    "timeWindow": {
      "anchorColumn": "MonthLabel",
      "windowColumn": "PeriodStart",
      "bucket": "month",
      "lookback": 12,
      "periodColumns": ["FinancialYear", "FinancialQuarter"]
    }
  }
}
```

**Hub — three linked dropdowns over the demo source:**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-hub1",
  "role": "hub",
  "sources": [{ "id": "demo", "kind": "demo" }],
  "hub": {
    "sourceId": "demo",
    "title": "Linked filters",
    "fields": [
      { "column": "ServiceName", "label": "Department", "searchable": true },
      { "column": "MeasureGroup", "label": "Measure group" },
      {
        "column": "MonthLabel",
        "orderBy": "PeriodStart",
        "orderDir": "desc",
        "defaultOption": "latest"
      }
    ]
  }
}
```

**Viewer — geographic heat map over a list with coordinates:**

```json
{
  "schemaVersion": 1,
  "instanceId": "inst-hm001",
  "role": "viewer",
  "sources": [{ "id": "src-1", "kind": "list", "name": "Site locations" }],
  "useLinkedFilters": false,
  "block": {
    "id": "blk-hm1",
    "sourceId": "src-1",
    "type": "heat-map",
    "title": "Incidents by location",
    "layout": { "cols": 12 },
    "latColumn": "Latitude",
    "lonColumn": "Longitude",
    "labelColumn": "SiteName",
    "measure": { "column": "IncidentCount", "agg": "sum" },
    "color": { "preset": "turbo", "logScale": true },
    "basemap": "light",
    "radius": 25,
    "blur": 15,
    "height": 480,
    "showLegend": true,
    "showPoints": true
  }
}
```

---

## 14. Limits and operational notes

- **5,000 rows per REST query** — the classic SharePoint list limit. The web
  part pushes `$filter` to the server and paginates, but a *fully unfiltered*
  load of a very large list is still bounded by it. Keep hub filters and block
  filters selective for big lists.
- **Rendering is in-browser** — aggregation (group → bucket → count/sum/avg)
  runs in the page over the fetched rows; there is no server-side OLAP.
- **Caching** — fetched lists are cached for **15 minutes** with a background
  refresh, plus an IndexedDB copy, so rapid config edits don't hammer REST and
  charts stay instant. The "Data as of" footer reflects the cached data; the
  debug strip shows whether a load was a cache **HIT** or a fresh **MISS**.
- **Demo dataset** — the bundled demo is a **fictional** retail dataset for a
  made-up chain, generated from a CSV export (`scripts/generateDemoData.js`);
  none of it is real data, and the source CSV is intentionally not part of the
  repository.
- **Schema versioning** — configs carry `schemaVersion` so future versions can
  migrate older exports rather than break them; imports are upgraded to the
  current version.

## See also

- [`../README.md`](../README.md) — what the web part is, quick start, building
  and packaging
- [`../InitialIdea.md`](../InitialIdea.md) — the original design notes and
  rationale (PowerBI-lite over SharePoint lists)