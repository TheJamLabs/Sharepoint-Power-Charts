# Security policy

## Reporting a vulnerability

Please **do not** open a public issue or pull request for security
vulnerabilities.

Report them privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
for this repository (Security tab → "Report a vulnerability"), or by opening
a draft security advisory. We aim to acknowledge reports within a few working
days and to ship a fix or mitigation as quickly as the SPFx release cycle
allows.

## What this web part does and does not do

- The web part runs **entirely in the user's browser** and reads SharePoint
  data **as the signed-in user** through the standard REST API. It requests no
  elevated or tenant-wide permissions (`skipFeatureDeployment`, no app-only
  access), so it can only ever see what that user can already see.
- There is **no server component and no backend**: no secrets, tokens or
  credentials are stored or transmitted by the web part itself.
- Report configuration is versioned JSON validated with AJV; report imports
  are validated against the same schema before use.

## Automated monitoring

- A daily [CAR assurance pipeline](.github/workflows/assurance-daily.yml)
  runs a dependency vulnerability scan (`npm audit` plus lockfile review) and
  publishes an auditable, schema-validated record under `.agents/car/`.
- [Dependabot](.github/dependabot.yml) opens small, grouped upgrade PRs weekly
  for the npm and GitHub Actions ecosystems.
- The [CI test+lint gate](.github/workflows/ci.yml) runs on every push and
  pull request and gates the release pipeline.

## Supported versions

The project is pre-1.0 (v0.1.x). Security fixes are applied to the latest
released version only; older versions are not maintained.