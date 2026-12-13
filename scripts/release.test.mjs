import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import {
  addGeneratedLine, missingHighlights, highlightsText, runsLines, artifactForTag, compareSemver, curatedUnreleased, extractSection, generatedBody, nextVersion,
  sectionBody, tagPattern, ARTIFACTS, writeSection, moveVersionText,
  checkImagePin,
  imagePinLag,
  readPinnedTag,
} from './release.mjs'

test('bumps follow SemVer, including prereleases', () => {
  assert.equal(nextVersion('0.2.3', 'patch'), '0.2.4')
  assert.equal(nextVersion('0.2.3', 'minor'), '0.3.0')
  assert.equal(nextVersion('0.2.3', 'major'), '1.0.0')
  assert.equal(nextVersion('2.0.0-rc.1', 'major'), '2.0.0')
  assert.equal(nextVersion('2.1.0-rc.1', 'minor'), '2.1.0')
  assert.equal(nextVersion('2.1.3-rc.1', 'patch'), '2.1.3')
  assert.equal(nextVersion('0.2.2', '2.0.0'), '2.0.0')
})

test('an explicit version must be above the current one', () => {
  assert.throws(() => nextVersion('0.2.3', '0.2.3'), /not above/)
  assert.throws(() => nextVersion('0.2.3', '0.1.9'), /not above/)
  assert.throws(() => nextVersion('0.2.3', 'huge'), /Bump must be/)
})

test('prereleases sort below their release', () => {
  assert.equal(compareSemver('2.0.0-rc.1', '2.0.0'), -1)
  assert.equal(compareSemver('2.0.0-rc.2', '2.0.0-rc.10'), -1)
  assert.equal(compareSemver('2.0.0-alpha', '2.0.0-alpha.1'), -1)
  assert.equal(compareSemver('1.3.21', '0.2.2'), 1)
})

test('tags map to their artifact; slatebox-mcp@ is never read as slatebox@', () => {
  assert.equal(artifactForTag('v2.0.0').name, 'app')
  assert.equal(artifactForTag('slatebox@0.2.4').name, 'slatebox')
  assert.deepEqual([artifactForTag('slatebox-mcp@0.4.2').name, artifactForTag('slatebox-mcp@0.4.2').version], ['slatebox-mcp', '0.4.2'])
  assert.throws(() => artifactForTag('v.release.12'), /Not a release tag/)
  assert.ok(!new RegExp(tagPattern(ARTIFACTS.slatebox)).test('slatebox-mcp@0.4.1'))
  assert.ok(new RegExp(tagPattern(ARTIFACTS.app)).test('v2.0.0'))
})

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- A hand-written note.

## [0.2.3] - 2026-11-25

### Fixed

- Older.

[Unreleased]: https://github.com/Slatebox/slatebox/compare/slatebox%400.2.3...HEAD
[0.2.3]: https://github.com/Slatebox/slatebox/compare/slatebox%400.2.2...slatebox%400.2.3
`

test('hand-written Unreleased notes become the highlights of the release', () => {
  assert.equal(curatedUnreleased(CHANGELOG), '### Added\n\n- A hand-written note.')
  const generated = generatedBody('## [0.2.4] - 2026-11-26\n\n### Fixed\n\n- **installer:** A fix ([abc12345](x))\n')
  const body = sectionBody(curatedUnreleased(CHANGELOG), generated)
  const out = writeSection(CHANGELOG, { version: '0.2.4', date: '2026-11-26', body, tag: 'slatebox@0.2.4', prevTag: 'slatebox@0.2.3' })
  assert.match(out, /## \[Unreleased\]\n\n## \[0\.2\.4\] - 2026-11-26\n\n### Highlights\n\n#### Added\n\n- A hand-written note\.\n\n### Fixed\n\n- \*\*installer:\*\* A fix/)
  assert.match(out, /^\[Unreleased\]: .*compare\/slatebox%400\.2\.4\.\.\.HEAD$/m)
  assert.match(out, /^\[0\.2\.4\]: .*compare\/slatebox%400\.2\.3\.\.\.slatebox%400\.2\.4$/m)
  assert.equal(curatedUnreleased(out), '')
  assert.equal(extractSection(out, '0.2.3'), '### Fixed\n\n- Older.')
  assert.match(extractSection(out, '0.2.4'), /^### Highlights/)
})

test('an empty Unreleased section takes the generated notes only', () => {
  const empty = CHANGELOG.replace('### Added\n\n- A hand-written note.\n\n', '')
  assert.equal(curatedUnreleased(empty), '')
  assert.equal(sectionBody('', '### Fixed\n\n- x'), '### Fixed\n\n- x')
  assert.match(sectionBody('', ''), /No user-facing changes/)
})

test('a package changelog edit alone is not a package change', () => {
  assert.ok(ARTIFACTS.slatebox.excludePaths.includes('packages/slatebox/CHANGELOG.md'))
  assert.ok(ARTIFACTS['slatebox-mcp'].excludePaths.includes('packages/slatebox-mcp/CHANGELOG.md'))
  for (const a of Object.values(ARTIFACTS)) {
    for (const p of a.excludePaths) assert.ok(!p.endsWith('/**') || !a.includePaths.includes(p), `${p} is both included and excluded`)
  }
})

test('a slatebox-mcp release moves the installer\'s exact pin; a slatebox release moves create-slatebox', () => {
  const [mcp] = ARTIFACTS['slatebox-mcp'].companions
  assert.deepEqual([mcp.file, mcp.pin, mcp.lockPath], ['packages/slatebox/package.json', ['dependencies', 'slatebox-mcp'], 'packages/slatebox'])
  assert.ok(!mcp.bumpPatch, 'the installer keeps its own version line')
  const [create] = ARTIFACTS.slatebox.companions
  assert.deepEqual([create.file, create.pin, create.bumpPatch], ['packages/create-slatebox/package.json', ['dependencies', 'slatebox'], true])
})

test('the release tooling is not part of the app\'s notes', () => {
  for (const p of ['cliff.toml', 'scripts/release.mjs', 'scripts/release.test.mjs']) assert.ok(ARTIFACTS.app.excludePaths.includes(p), p)
})

test('a moved slatebox-mcp pin is a line in the installer\'s notes', () => {
  const runs = ARTIFACTS.slatebox.runs
  assert.deepEqual(runs.map((r) => [r.name, r.file, r.pin]), [['slatebox-mcp', 'packages/slatebox/package.json', ['dependencies', 'slatebox-mcp']]])
  const lines = runsLines(runs, () => ({ before: '0.4.1', now: '0.4.2' }))
  assert.deepEqual(lines, ['- Runs slatebox-mcp [0.4.2](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.4.2) (was 0.4.1).'])
  assert.deepEqual(runsLines(runs, () => ({ before: '0.4.2', now: '0.4.2' })), [])
  // No other changes: the line replaces "No user-facing changes".
  const alone = addGeneratedLine('', 'Changed', lines[0])
  assert.equal(alone, `### Changed\n\n${lines[0]}`)
  assert.doesNotMatch(sectionBody('', alone), /No user-facing changes/)
  // Joins an existing Changed group, or takes its place in Keep a Changelog order.
  assert.equal(addGeneratedLine('### Changed\n\n- a', 'Changed', '- b'), '### Changed\n\n- b\n- a')
  assert.equal(addGeneratedLine('### Added\n\n- a\n\n### Fixed\n\n- f', 'Changed', '- b'), '### Added\n\n- a\n\n### Changed\n\n- b\n\n### Fixed\n\n- f')
  assert.equal(addGeneratedLine('### Added\n\n- a', 'Changed', '- b'), '### Added\n\n- a\n\n### Changed\n\n- b')
})

test('an app release pins the engine and relay commits in self-host/sources.json; none given is refused', async () => {
  const { sourcesText, checkSourceCommits, SOURCE_REPOS } = await import('./release.mjs')
  const engine = 'a'.repeat(40)
  const relay = 'b'.repeat(40)
  assert.deepEqual(JSON.parse(sourcesText({ engine, relay })), { engine: { repo: SOURCE_REPOS.engine, commit: engine }, relay: { repo: SOURCE_REPOS.relay, commit: relay } })
  assert.throws(() => sourcesText({ engine: '', relay }), /--engine <full 40-character commit>/)
  assert.throws(() => sourcesText({ engine: 'abc123', relay }), /--engine/)
  const onMain = (dir, args) => ({ status: args[0] === 'merge-base' ? (args[2] === engine ? 0 : 1) : 0 })
  assert.throws(() => checkSourceCommits({ engine, relay, engineDir: '.', relayDir: '.', run: onMain }), /relay commit .* is not on the default branch/)
  assert.throws(() => checkSourceCommits({ engine, relay, engineDir: '/nonexistent', relayDir: '.', run: onMain }), /not a checkout/)
  checkSourceCommits({ engine, relay, engineDir: '.', relayDir: '.', run: () => ({ status: 0 }) })
})

test('a pinned commit on a repository whose default branch is master (the relay) is accepted', async () => {
  const { checkSourceCommits } = await import('./release.mjs')
  const seen = []
  const run = (dir, args) => { seen.push(args.join(' ')); return { status: args[0] === 'merge-base' && args.at(-1) === 'master' ? 0 : 1 } }
  assert.doesNotThrow(() => checkSourceCommits({ engine: 'a'.repeat(40), relay: 'b'.repeat(40), engineDir: '.', relayDir: '.', run: (d, a) => (a[0] === 'merge-base' && a[2] === 'a'.repeat(40)) ? { status: 0 } : run(d, a) }))
  assert.ok(seen.includes('fetch --quiet origin HEAD'), 'fetches the default branch, not main')
})

test('a minor or major app release without Highlights is refused; patches, prereleases and npm packages are not', () => {
  assert.match(missingHighlights({ name: 'app', current: '2.1.4', version: '2.2.0', curated: '' }), /^2\.2\.0 is a minor release with no Highlights\..*Nothing was released\.$/)
  assert.match(missingHighlights({ name: 'app', current: '2.1.4', version: '3.0.0', curated: '' }), /major release/)
  // a bare "### Highlights" heading with nothing under it is still no Highlights
  assert.match(missingHighlights({ name: 'app', current: '2.1.4', version: '2.2.0', curated: '### Highlights' }), /no Highlights/)
  assert.equal(missingHighlights({ name: 'app', current: '2.1.4', version: '2.2.0', curated: 'Notes.' }), '')
  assert.equal(missingHighlights({ name: 'app', current: '2.1.4', version: '2.1.5', curated: '' }), '')
  assert.equal(missingHighlights({ name: 'app', current: '2.1.4', version: '2.2.0-rc.1', curated: '' }), '')
  assert.equal(missingHighlights({ name: 'slatebox', current: '0.2.3', version: '0.3.0', curated: '' }), '')
})

test('notes that start with their own Highlights heading show it once (2.31.0 showed it twice)', () => {
  assert.equal(highlightsText('### Highlights\n\nPeople can copy a slate.'), 'People can copy a slate.')
  assert.equal(sectionBody('### Highlights\n\nPeople can copy a slate.', ''), '### Highlights\n\nPeople can copy a slate.')
  assert.equal(highlightsText('People can copy a slate.\n\n### Highlights of the week'), 'People can copy a slate.\n\n### Highlights of the week')
})

test('the release command refuses a minor app release with no Highlights before it writes anything', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const path = await import('node:path')
  const { spawnSync } = await import('node:child_process')
  const script = new URL('./release.mjs', import.meta.url).pathname
  const dir = mkdtempSync(path.join(tmpdir(), 'release-highlights-'))
  try {
    const sh = (cmd, args) => spawnSync(cmd, args, { cwd: dir, encoding: 'utf8' })
    sh('git', ['init', '--quiet', '--initial-branch=main'])
    writeFileSync(path.join(dir, 'cliff.toml'), '')
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '2.1.4' }) + '\n')
    const changelog = (notes) => `# Changelog\n\n## [Unreleased]\n\n${notes}## [2.1.4] - 2026-12-01\n\n### Fixed\n\n- a fix\n`
    writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog(''))
    for (const args of [['app', 'minor', '--dry-run'], ['app', 'minor', '--any-branch'], ['app', 'major', '--dry-run']]) {
      const run = sh(process.execPath, [script, ...args])
      assert.equal(run.status, 1, `${args.join(' ')} exits 1`)
      assert.match(run.stderr, /release: 2\.\d\.0|release: 3\.0\.0/)
      assert.match(run.stderr, /with no Highlights/)
    }
    assert.equal(readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8'), changelog(''), 'nothing written')
    assert.equal(readFileSync(path.join(dir, 'package.json'), 'utf8'), JSON.stringify({ name: 'x', version: '2.1.4' }) + '\n')
    // with Highlights it gets past the refusal (and stops later, at the missing tag, in this bare repo)
    writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog('People can copy a slate in one click.\n\n'))
    const ok = sh(process.execPath, [script, 'app', 'minor', '--dry-run'])
    assert.doesNotMatch(ok.stderr, /Highlights/)
    // a patch never needs Highlights
    writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog(''))
    assert.doesNotMatch(sh(process.execPath, [script, 'app', 'patch', '--dry-run']).stderr, /Highlights/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an app release moves the version the app shows in What\'s new', async () => {
  const { readFile } = await import('node:fs/promises')
  const files = ARTIFACTS.app.versionFiles.map((f) => f.file)
  assert.deepEqual(files, ['package.json', 'web/app/imports/ui/common/release.json'])
  const read = async (f) => JSON.parse(await readFile(new URL('../' + f, import.meta.url), 'utf8')).version
  assert.equal(await read(files[1]), await read(files[0]))
})

test('a slatebox-mcp release moves the npm version the README installs', async () => {
  const { readFile } = await import('node:fs/promises')
  const [tf] = ARTIFACTS['slatebox-mcp'].textFiles
  assert.equal(tf.file, 'packages/slatebox-mcp/README.md')
  const readme = await readFile(new URL('../' + tf.file, import.meta.url), 'utf8')
  const moved = moveVersionText(readme, tf, '9.8.7')
  const named = [...moved.matchAll(/slatebox-mcp@(\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?)/g)].map((m) => m[1])
  assert.ok(named.length >= 3, 'the README installs, runs and links this release')
  for (const v of named) assert.equal(v, '9.8.7')
  assert.match(moved, /npm install --global slatebox-mcp@9\.8\.7\n/)
  assert.match(moved, /releases\/tag\/slatebox-mcp@9\.8\.7\)/)
  assert.equal(moveVersionText('npx -y slatebox-mcp@0.4.1 and tag/slatebox-mcp@0.4.1)', tf, '0.5.1-rc.1'),
    'npx -y slatebox-mcp@0.5.1-rc.1 and tag/slatebox-mcp@0.5.1-rc.1)')
  assert.equal(moveVersionText('npx -y slatebox-mcp@0.5.1-rc.1.', tf, '0.5.1'), 'npx -y slatebox-mcp@0.5.1.')
})

test('a slatebox release re-renders the one-click scripts that carry its version (slatebox@0.5.0 left them stale)', () => {
  const regen = ARTIFACTS.slatebox.regenerate
  assert.deepEqual(regen, [{ script: 'self-host/one-click/render.mjs', paths: ['self-host/one-click'] }])
  for (const r of regen) assert.ok(existsSync(r.script), r.script)
  const source = readFileSync('scripts/release.mjs', 'utf8')
  assert.match(source, /for \(const r of artifact\.regenerate \|\| \[\]\) execFileSync\(process\.execPath, \[r\.script\]/)
  assert.match(source, /git\(\['add', '--', \.\.\.writes\.keys\(\), \.\.\.\[\.\.\.\(artifact\.regenerate \|\| \[\]\), \.\.\.\(artifact\.refresh \|\| \[\]\)\]\.flatMap\(\(r\) => r\.paths\)\]\)/)
  // the other artifacts generate nothing
  assert.equal(ARTIFACTS.app.regenerate, undefined)
  assert.equal(ARTIFACTS['slatebox-mcp'].regenerate, undefined)
})

test('an app release refreshes the README badges into its commit, the release badge drawn for the new tag (v2.17.4 carried v2.17.3)', async () => {
  const [refresh] = ARTIFACTS.app.refresh
  assert.equal(ARTIFACTS.app.refresh.length, 1)
  assert.equal(refresh.script, 'scripts/readme-badges.mjs')
  assert.ok(existsSync(refresh.script))
  assert.deepEqual(refresh.paths, ['.github/badges'])
  assert.deepEqual(refresh.args('v2.17.5'), ['--release', 'v2.17.5'])
  // best effort: a failed refresh warns, and its paths are still added to the release commit
  const source = readFileSync('scripts/release.mjs', 'utf8')
  assert.match(source, /for \(const r of artifact\.refresh \|\| \[\]\) \{\n\s+const run = spawnSync\(process\.execPath, \[r\.script, \.\.\.r\.args\(tag\)\]/)
  assert.match(source, /if \(run\.status !== 0\) console\.warn\(/)
  assert.equal(ARTIFACTS.slatebox.refresh, undefined)
  assert.equal(ARTIFACTS['slatebox-mcp'].refresh, undefined)

  const { badgesFor, BADGES } = await import('./readme-badges.mjs')
  assert.equal(badgesFor(), BADGES)
  const release = (tag) => badgesFor({ release: tag }).find((b) => b.file === 'release.svg').url
  assert.equal(release('v2.17.5'), 'https://img.shields.io/badge/release-v2.17.5-2f5d50')
  assert.equal(release('v3.0.0-rc.1'), 'https://img.shields.io/badge/release-v3.0.0--rc.1-2f5d50')
  assert.deepEqual(badgesFor({ release: 'v2.17.5' }).filter((b) => b.file !== 'release.svg'), BADGES.filter((b) => b.file !== 'release.svg'))
  for (const bad of ['', '2.17.5', 'slatebox@0.5.0', 'v2.17.5/../x']) assert.throws(() => badgesFor({ release: bad }), /--release needs an app tag/)
})

// slatebox@0.5.5 pinned image 2.2.1 while 2.9.1 was live: an installer release now refuses a pin
// more than one minor behind the app, and the repository's own pin is held to the same rule.
test('imagePinLag counts minors behind the app version; across majors or ahead is Infinity', () => {
  assert.equal(imagePinLag('2.9.1', '2.10.0'), 1)
  assert.equal(imagePinLag('2.10.0', '2.10.0'), 0)
  assert.equal(imagePinLag('2.2.1', '2.10.0'), 8)
  assert.equal(imagePinLag('2.9.1', '3.0.0'), Infinity)
  assert.equal(imagePinLag('2.11.0', '2.10.0'), Infinity)
})

test('checkImagePin refuses an installer release whose image lags by more than one minor', () => {
  assert.equal(checkImagePin('2.9.1', '2.10.0'), 1)
  assert.throws(() => checkImagePin('2.2.1', '2.10.0'), /pins image 2\.2\.1, but the app is at 2\.10\.0/)
  assert.throws(() => checkImagePin('2.9.1', '3.0.0'), /more than one minor behind/)
})

// The repository's own pin, checked where a stale pin could ship: publishing the installer
// (SLATEBOX_PUBLISH=1, as packages/slatebox prepublishOnly sets it). An app release moves the
// version before its image is signed, so a per-commit check reads red between the two.
const publishing = process.env.SLATEBOX_PUBLISH === '1'
test('publishing: the repository\'s installer pin is within one minor of the app version', { skip: !publishing && 'not publishing (SLATEBOX_PUBLISH=1 runs it)' }, () => {
  const pin = readPinnedTag(readFileSync(new URL('../packages/slatebox/src/image.mjs', import.meta.url), 'utf8'))
  const app = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
  assert.ok(imagePinLag(pin, app) <= 1, `the installer pins ${pin}, the app is ${app}`)
})
