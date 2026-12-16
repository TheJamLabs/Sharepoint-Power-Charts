# DESIGN.md — standing visual standard

Created 2026-12-16 by the designer stage of the geographic-heat-map run.
This file is the repo's standing visual standard; per-run briefs live in
`.agents/design*.md` and append dated deltas here when they change the standard.

## Card system (as built, Power Charts web part)

- Surface: white card (`$spc-card-bg`), 1px `$spc-card-border`, soft shadow,
  8px radius. Header: title (14px semibold, `$spc-heading`) + optional muted
  subtitle. Footer: muted 11px metadata ("Data as of …").
- Typography: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
  Helvetica, Arial, sans-serif` everywhere.
- Colour tokens (SCSS vars in `SharepointPowerCharts.module.scss`):
  `$spc-heading`, `$spc-muted`, `$spc-card-bg`, `$spc-card-border`,
  `$spc-good` (#0f7b0f), `$spc-bad` (#c50f1f). Status badges use 10%-alpha
  tints of good/bad.
- Loading: centred Fluent `Spinner`. Empty states: centred muted message.

## Data-viz standard

- Chart colours come from the block config (per-KPI accent, Chart.js palettes);
  the card chrome never competes with data ink.
- Heat maps: gradient presets are data-viz colours defined in
  `src/webparts/sharepointPowerCharts/data/heatColor.ts` (viridis, inferno,
  turbo, blueRed, traffic, coolWarm). Default `blueRed`. Legend and heat layer
  must share one gradient source (`interpolateGradient`).
- Map chrome (basemap, Leaflet controls, tooltips, legend) is scoped under the
  block's `.heatMap` class; overlays are translucent white panels with the
  card's radius/padding rhythm.

## Rules

1. New surfaces reuse the card system; do not introduce new brand colours.
2. Data-viz palettes live in TS (testable), chrome colours in SCSS tokens.
3. Every interactive control has a visible focus/hover state (Fluent defaults
   acceptable inside the property pane).
4. Visual changes are judged by the visual-reviewer against `.agents/design*.md`
   and this file; Blocking findings loop back through the coder.

## Deltas

- 2026-12-16: geographic heat map block added (brief: `.agents/design-heatmap.md`).
  Legend/tooltip/zoom-control restyle rules above; empty-state wording standard
  set ("No valid coordinates in this data" + skipped-row count).