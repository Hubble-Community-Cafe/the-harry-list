#!/usr/bin/env node
// Release helpers for CI. The release version comes from the title of the release PR into main
// (`vX.Y.Z`), not from the package.json and pom.xml files (those hold 0.0.0). Used by
// .github/workflows/release-title.yml (checks the title on the PR) and ci.yml (reads it back after
// the merge, and writes the GitHub release notes from the PR's commits).
//
//   node scripts/release.mjs check "<PR title>"   validate the title against the v* tags
//   node scripts/release.mjs parse "<PR title>"   print X.Y.Z, or fail when the title is not vX.Y.Z
//   node scripts/release.mjs notes < subjects     markdown release notes from commit subjects, one per line

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const TITLE_PATTERN = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

/** Returns `X.Y.Z` for a title that is exactly `vX.Y.Z` (surrounding spaces ignored), else null. */
export function parseReleaseTitle(title) {
  const match = TITLE_PATTERN.exec(String(title ?? '').trim())
  return match ? match.slice(1).join('.') : null
}

/** Negative, zero or positive, like a sort comparator, for two `X.Y.Z` strings. */
export function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

/** Highest `X.Y.Z` among tags such as `v1.15.0`; tags that are not `vX.Y.Z` are ignored. */
export function latestVersion(tags) {
  return tags
    .map(parseReleaseTitle)
    .filter(Boolean)
    .reduce((max, v) => (max === null || compareVersions(v, max) > 0 ? v : max), null)
}

/**
 * Checks a release PR title against the existing tags.
 * @returns {{ ok: true, version: string } | { ok: false, error: string }}
 */
export function checkReleaseTitle(title, tags) {
  const version = parseReleaseTitle(title)
  if (!version) {
    return { ok: false, error: `PR title "${title}" is not a release version. Name a PR into main vX.Y.Z, for example v1.16.0.` }
  }
  const latest = latestVersion(tags)
  if (latest && compareVersions(version, latest) <= 0) {
    return { ok: false, error: `v${version} is not higher than the latest release v${latest}.` }
  }
  return { ok: true, version }
}

const DEPENDENCY_SUBJECT = /^(build|chore|fix)\(deps(-dev)?\)|^Bump /
const SKIPPED_SUBJECT = /^build\(version\)|^Merge /

/**
 * Markdown release notes from the commit subjects of a release PR: dependency bumps (Dependabot's
 * `build(deps): ...`) in their own section, version bumps and merge commits left out.
 */
export function formatReleaseNotes(subjects) {
  const changes = []
  const dependencies = []
  for (const subject of subjects.map((s) => s.trim()).filter(Boolean)) {
    if (SKIPPED_SUBJECT.test(subject)) continue
    ;(DEPENDENCY_SUBJECT.test(subject) ? dependencies : changes).push(`- ${subject}`)
  }
  const sections = []
  if (changes.length) sections.push(['## Changes', ...changes].join('\n'))
  if (dependencies.length) sections.push(['## Dependency updates', ...dependencies].join('\n'))
  return sections.length ? sections.join('\n\n') : 'No changes listed.'
}

function gitTags() {
  return execFileSync('git', ['for-each-ref', '--format=%(refname:short)', 'refs/tags/v*'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
}

function main([command, title]) {
  if (command === 'parse') {
    const version = parseReleaseTitle(title)
    if (!version) {
      console.error(`::error::Cannot read a release version from "${title}"; expected vX.Y.Z.`)
      return 1
    }
    console.log(version)
    return 0
  }
  if (command === 'check') {
    const result = checkReleaseTitle(title, gitTags())
    if (!result.ok) {
      console.error(`::error::${result.error}`)
      return 1
    }
    console.log(`Release version v${result.version}`)
    return 0
  }
  if (command === 'notes') {
    console.log(formatReleaseNotes(readFileSync(0, 'utf8').split('\n')))
    return 0
  }
  console.error('Usage: release.mjs <parse|check> "<PR title>" | release.mjs notes < subjects')
  return 2
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
