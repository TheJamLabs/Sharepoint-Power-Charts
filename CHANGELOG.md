# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
for the web part's report schema and behaviour; the four-part `solution.version`
in `config/package-solution.json` follows the SPFx packaging convention.

## [Unreleased]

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
  decision for the release pipeline; the macOS ARM64 SPFx ship build is
  unverified (risk recorded in `.agents/pipeline.md`).

## [0.1.2.0] - 2026-12-12

### Added

- Measure intelligence: deterministic plain-English interpretation sentences,
  target-assurance chips with SPC polarity mapping, and measure-info register
  cards.
- Drill links with carried-filter encoding on KPI and chart cards.

[Unreleased]: https://github.com/TheJamLabs/Sharepoint-Power-Charts/compare/v0.1.2.0...HEAD
[0.1.2.0]: https://github.com/TheJamLabs/Sharepoint-Power-Charts/releases/tag/v0.1.2.0