# Contributing

Thanks for your interest in improving SharePoint Power Charts! This document
covers the local development loop and what a pull request needs before it can
be merged.

## Ground rules

- **Open an issue first** for anything non-trivial (new features, schema
  changes, behavioural changes). Small fixes (typos, obvious bugs) can go
  straight to a pull request.
- One concern per pull request. Keep diffs focused; unrelated clean-ups go in
  a separate PR.
- This is a standards-gapped codebase being brought up to house standard:
  changes are expected to keep the CI gate green and to add or update tests
  for any logic they touch.

## Local development

Requirements: **Node.js 18.x** (the SPFx rig is not compatible with newer Node
majors) and npm.

```bash
npm install
npm start                 # gulp serve — local workbench (or gulp serve-deprecated)
npx gulp test-only        # jest suite only (fast loop)
npx gulp test             # full verification: bundle + jest
npx eslint --ext .ts,.tsx src   # lint the source
```

Test files live in `tests/` at the repo root. Pure data-layer logic (query
engine, normalizer, SPC, adapters, interpretation, assurance, drill URLs,
measure info) must stay unit-testable without a SharePoint tenant — keep new
logic in the same pure-function style and cover it.

## Pull request checklist

- [ ] `npx gulp test-only` passes (the CI gate runs the same suite).
- [ ] `npx eslint --ext .ts,.tsx src` is clean.
- [ ] New or changed logic has tests; bug fixes come with a regression test.
- [ ] The PR description references the issue(s) it closes (`Closes #NN`).
- [ ] No product behaviour changes sneak into standards/CI/test-only PRs.
- [ ] For anything that changes the shipped package: `solution.version` in
      `config/package-solution.json` is bumped (the release pipeline blocks
      otherwise) and `package.json` matches.

## CI and release

- Every push and pull request runs the [CI test+lint gate](.github/workflows/ci.yml).
- The [release pipeline](.github/workflows/release.yml) runs on pushes to
  `main` and is gated on the CI result; it publishes the `.sppkg` as a GitHub
  Release when the version was bumped.
- A daily [CAR assurance pipeline](.github/workflows/assurance-daily.yml)
  scans dependencies and publishes an auditable record under `.agents/car/`.
- [Dependabot](.github/dependabot.yml) opens small, grouped upgrade PRs
  weekly; the `@microsoft/*` SPFx toolchain is deliberately grouped into a
  single PR because the rig is version-locked.

## Reporting security issues

Please do not open a public issue for security vulnerabilities — see
[SECURITY.md](SECURITY.md) for the private reporting path.

## License

By contributing you agree that your contributions are licensed under the
repository's [MIT license](LICENSE).