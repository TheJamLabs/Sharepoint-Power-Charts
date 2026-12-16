# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
for the web part's report schema and behaviour; the four-part `solution.version`
in `config/package-solution.json` follows the SPFx packaging convention.

## [0.1.3.0] - 2026-12-16

### Added

- **Geographic heat map block** (new block type `heat-map`): renders a
  SharePoint list's rows as a weighted heat map on an interactive Leaflet map.
  - Configurable colour gradient: six curated presets (viridis, inferno, turbo,
    blue-red, traffic-light, cool-warm) or custom min/mid/max hex colours, with
    fixed or data-driven colour domain and optional logarithmic intensity
    scaling (mirrors Power BI's Azure Maps heat visual and Esri-style
    heat-map controls, without any paid/keyed dependency).
  - Point mode (lat/lon columns, optional tooltip label column) and region
    mode (group-by column; each region plotted at the centroid of its valid
    members, weighted by the aggregated measure).
  - leaflet.heat intensity layer (radius / blur / max-intensity configurable),
    optional point markers sized and coloured by weight, gradient legend,
    light/dark/OpenStreetMap/custom basemaps, zoom/pan, configurable height.
  - Invalid or out-of-range coordinates are skipped and counted (surfaced in
    the block footer); blank coordinate cells never coerce to 0.
  - New pure-logic modules `data/heatColor.ts` (gradient model, interpolation,
    domain normalisation) and `data/heatGeo.ts` (coordinate parsing, point and
    region shaping) with 40 unit tests (`tests/heatColor.test.ts`,
    `tests/heatGeo.test.ts`, `tests/instanceConfig.test.ts`); suite grows from 113 to 153 tests.
  - Runtime dependencies: `leaflet@1.9.4`, `leaflet.heat@1.0.1` (bundled by
    webpack into the web part bundle; no network/API keys required).

## [0.1.2.0] - 2026-12-12

### Added

- **CI test+lint gate** (`.github/workflows/ci.yml`): the jest suite and
  ESLint run on every push and pull request on Node 18.x, and the release
  pipeline is gated on the result — a broken build can no longer reach a
  GitHub Release.
- **Continuous Assurance Record (CAR)**: a daily vulnerability-scan pipeline
  (`.github/workflows/assurance-daily.yml`) with schema-validated, auditable
  records published under `.agents/car/` (`scripts/car/` scanner + verifier).
- **Dependabot** (`.github/dependabot.yml`): weekly, grouped and capped
  upgrade PRs for npm and GitHub Actions; the `@microsoft/*` SPFx toolchain is
  grouped into a single PR because the rig is version-locked.
- **Core-logic test coverage** for the data layer: SPC engine (`spc.ts`),
  query engine (`query.ts`), normalizer (`normalizer.ts`) and source adapters
  (`adapters.ts`) — the suite grows from 47 to 113 tests.
- `CONTRIBUTING.md` (development loop, PR checklist) and `SECURITY.md`
  (private vulnerability-reporting path), linked from the README.

### Changed

- README test and CI/CD sections refreshed to describe the full covered
  surface and the new pipelines.
- All GitHub Actions jobs moved to a self-hosted macOS ARM64 runner
  (`[self-hosted, macOS, ARM64]`), superseding the earlier windows-latest
  decision for the release pipeline.
- `package.json` and `config/package-solution.json` reconciled at 0.1.2.0
  (the release gate requires them to agree and to exceed the latest release).
- Measure intelligence: deterministic plain-English interpretation sentences,
  target-assurance chips with SPC polarity mapping, and measure-info register
  cards.
- Drill links with carried-filter encoding on KPI and chart cards.

[0.1.1.3]: https://github.com/TheJamLabs/Sharepoint-Power-Charts/releases/tag/v0.1.1.3