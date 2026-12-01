// Run with: node --test 'scripts/*.test.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkReleaseTitle, compareVersions, formatReleaseNotes, latestVersion, parseReleaseTitle } from './release.mjs'

test('parseReleaseTitle reads vX.Y.Z', () => {
  assert.equal(parseReleaseTitle('v1.15.2'), '1.15.2')
  assert.equal(parseReleaseTitle('  v2.0.10 '), '2.0.10')
  assert.equal(parseReleaseTitle('v0.0.1'), '0.0.1')
})

test('parseReleaseTitle rejects anything else', () => {
  for (const title of ['1.15.2', 'v1.15', 'v1.15.2-rc.1', 'v01.2.3', 'Release v1.15.2', 'v1.15.2 (#542)', '', null, undefined]) {
    assert.equal(parseReleaseTitle(title), null, String(title))
  }
})

test('compareVersions compares numerically, not as text', () => {
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0)
  assert.ok(compareVersions('1.15.1', '1.15.2') < 0)
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0)
})

test('latestVersion picks the highest vX.Y.Z tag and ignores others', () => {
  assert.equal(latestVersion(['v1.9.0', 'v1.15.1', 'v1.10.0', 'nightly', 'v2.0.0-rc.1']), '1.15.1')
  assert.equal(latestVersion([]), null)
})

test('checkReleaseTitle accepts a higher version', () => {
  assert.deepEqual(checkReleaseTitle('v1.16.0', ['v1.15.1']), { ok: true, version: '1.16.0' })
  assert.deepEqual(checkReleaseTitle('v0.1.0', []), { ok: true, version: '0.1.0' })
})

test('checkReleaseTitle rejects a bad title, an existing or a lower version', () => {
  assert.match(checkReleaseTitle('Bump deps', ['v1.15.1']).error, /not a release version/)
  assert.match(checkReleaseTitle('v1.15.1', ['v1.15.1']).error, /not higher than the latest release v1\.15\.1/)
  assert.match(checkReleaseTitle('v1.14.9', ['v1.15.1']).error, /not higher/)
})

test('formatReleaseNotes splits changes from dependency updates', () => {
  const notes = formatReleaseNotes([
    'feat(forms): add loan equipment form (#530)',
    'build(deps): bump the actions-minor-patch group with 2 updates (#537)',
    'build(version): version bump for patch release v1.15.1',
    'fix(admin): keep filters after reload',
    'chore(deps-dev): bump vitest from 5.1.1 to 5.1.2 (#538)',
    "Merge branch 'main' into develop",
    '',
  ])
  assert.equal(notes, [
    '## Changes',
    '- feat(forms): add loan equipment form (#530)',
    '- fix(admin): keep filters after reload',
    '',
    '## Dependency updates',
    '- build(deps): bump the actions-minor-patch group with 2 updates (#537)',
    '- chore(deps-dev): bump vitest from 5.1.1 to 5.1.2 (#538)',
  ].join('\n'))
})

test('formatReleaseNotes leaves out empty sections', () => {
  assert.equal(formatReleaseNotes(['build(deps): bump x (#1)']), '## Dependency updates\n- build(deps): bump x (#1)')
  assert.equal(formatReleaseNotes(['build(version): version bump']), 'No changes listed.')
})
