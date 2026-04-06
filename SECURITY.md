# Security Policy

## Supported Versions

Security fixes are only guaranteed on the latest state of the default branch.

- Supported: `main`
- Not supported: long-lived feature branches, archived snapshots, exported zip bundles, and generated artifacts

## Reporting A Vulnerability

Do not report suspected vulnerabilities in a public issue, pull request, or discussion.

Preferred reporting path:

1. Use GitHub private vulnerability reporting for this repository if the setting is enabled.
2. If private reporting is not available, contact the repository maintainers privately through the repository owners before sharing full technical details.

When reporting, include:

- affected area or file path
- reproduction steps or proof of concept
- impact assessment
- whether secrets, auth boundaries, or data integrity are involved
- any suggested mitigation if already known

## Response Expectations

Maintainers review reports as capacity allows and will try to:

- acknowledge valid reports privately
- confirm scope and severity
- prepare a fix through the protected `main` workflow
- disclose publicly only after a fix or mitigation is in place when appropriate

## Repository-Specific Notes

- Operational changes are expected to flow through pull requests into `main`.
- Dependency hygiene is handled through `.github/dependabot.yml`.
- Intake, triage, and stale handling are documented in the GitHub governance docs under `docs/`.

For repository setup details, see `docs/GITHUB_SECURITY_AUTOMATION_TH.md`.