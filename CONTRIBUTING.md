# Contributing to The Harry List

Thanks for your interest in contributing to The Harry List! This is the reservation system for [Stichting Bar Potential](https://hubble.cafe)'s community cafes — Hubble and Meteor.

## Getting Started

1. **Fork** the repository and clone your fork
2. Set up local development (see [README.md](README.md#local-development))
3. Create a branch from `develop`, named after its issue: `<issue#>-feature-<slug>` or `<issue#>-bug-<slug>`:
   ```bash
   git checkout develop
   git checkout -b 123-feature-calendar-recurrence
   ```

## Project Structure

This is a monorepo with three components:

| Directory | What | Stack |
|-----------|------|-------|
| `the-harry-list-backend` | REST API | Spring Boot, Java, MariaDB |
| `the-harry-list-admin` | Admin portal | React, TypeScript, Vite |
| `the-harry-list-public` | Public reservation form | React, TypeScript, Vite |

## Development Workflow

### Before You Code

- Check the [existing issues](../../issues) to see if someone is already working on it
- For larger changes, open an issue first to discuss the approach
- For bug fixes, a PR is usually fine without prior discussion

### Writing Code

- **Tests are required** — all new features and bug fixes should include tests
  - Backend: JUnit 5 + Mockito (`src/test/`)
  - Frontends: Vitest + React Testing Library (`src/test/`)
- **Run tests before pushing**:
  ```bash
  # Backend
  cd the-harry-list-backend && ./mvnw test

  # Frontends: one npm workspace, install once at the repo root
  npm install

  # Admin frontend
  cd the-harry-list-admin && npm test

  # Public frontend
  cd the-harry-list-public && npm test
  ```
- **Run the linter** on frontend changes:
  ```bash
  npm run lint
  ```
- Don't commit secrets, `.env` files, or credentials

### Commit Messages

Use clear, descriptive commit messages. We loosely follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add calendar appointment recurrence support
fix: correct reply-to header on catering emails
build(deps): bump spring-boot from 3.4 to 3.5
docs: update calendar feed setup instructions
```

### Pull Requests

- Open PRs against `develop`. Only release PRs go into `main` (see [Releases](#releases))
- Fill in the PR template: describe what changed and why
- Make sure CI passes (tests + build)
- All PRs require review from @PimVanLeeuwen before merging
- Keep PRs focused — one feature or fix per PR

## Dependency Updates

Dependabot opens its PRs against `develop`, like any other change. See [`.github/dependabot.yml`](.github/dependabot.yml).

1. Every Monday, Dependabot opens grouped PRs per ecosystem (Maven, the npm workspace at the root, e2e npm, Docker, GitHub Actions): at most one batched *minor/patch* PR and one isolated *major* PR each.
   A **cooldown** holds back releases that are only days old (7 days by default, 3 for patches, 30 for majors), so a compromised publish can't auto-merge into `develop` before it's been noticed. Cooldown applies to version updates only; Dependabot *security* updates bypass it.
2. Minor/patch PRs are **auto-merged** into `develop` once CI passes, via [`.github/workflows/dependabot-auto-merge.yml`](.github/workflows/dependabot-auto-merge.yml). Major updates are commented and left open for manual review.
3. They reach production with the next release.

## Releases

The version is never bumped in code: `package.json` and `pom.xml` stay at `0.0.0`. The title of the release PR is the version.

1. Open a single **`develop → main`** PR titled `vX.Y.Z`, for example `v1.16.0`. The *Release Title Check* ([`.github/workflows/release-title.yml`](.github/workflows/release-title.yml)) fails unless the title is exactly `vX.Y.Z` and higher than the latest release tag.
2. Once it is approved and merged, CI reads the version back from the PR title. It tags the images, creates the Sentry releases and creates the GitHub release, whose notes are generated from the PR's commits (dependency updates in their own section). So the PR description needs no change list.
3. Reset `develop` onto `main`. Release PRs are squash-merged, so `main` holds the release as one new commit and a fast-forward is not possible. First check that nothing landed on `develop` after the release PR's last commit (it would be lost), then:
   ```bash
   git checkout develop
   git fetch origin
   git reset --hard origin/main
   git push --force-with-lease origin develop
   ```

## Reporting Bugs

Use the [bug report template](../../issues/new?template=bug_report.md). Include:
- Which component is affected (backend, admin, public form)
- Steps to reproduce
- Expected vs. actual behavior
- Browser/device info for frontend issues

## Requesting Features

Use the [feature request template](../../issues/new?template=feature_request.md). Describe the problem you're trying to solve, not just the solution you have in mind.

## Security Vulnerabilities

**Do not open a public issue for security vulnerabilities.** See [SECURITY.md](SECURITY.md) for responsible disclosure instructions.

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you agree to uphold it. Report unacceptable behavior to pim@hubble.cafe.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).