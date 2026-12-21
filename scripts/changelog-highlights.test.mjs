// The Highlights in CHANGELOG.md are what slatebox.com/changelog shows (the site's scripts/build-changelog.mjs --pull reads
// this file from main). A release without them shows only "N additions, M fixes", so every minor or major release from
// 2.5.0 on carries written Highlights (scripts/release.mjs refuses a new one without them; 2.5.0 to 2.30.0 were written
// afterwards, 2026-12-14).
//
// The Highlights also keep the site's copy rules, so the next --pull does not bring back words its checks refuse
// (slatebox-home tests/no-plans.mjs, tests/copy-claims.mjs, tests/no-vendor-names.mjs): Slatebox Pro is never a bare
// "Pro", there are no plans, tiers, upgrade prompts or "free accounts", no vendor names, no "ghost" for a preview, LTI 1.3
// always with its registration link, a certificate always with the account it needs; and the app's own rules: "agent",
// not "AI", and US spelling.
//
//   node --test scripts/changelog-highlights.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { curatedUnreleased } from './release.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')

const parse = v => v.split('.').map(Number)
const atLeast = (v, min) => {
  const a = parse(v), b = parse(min)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return true
}

/** Each released version's heading and body, as the site reads them: [{version, highlights}]. */
export function releases(text) {
  const src = String(text).replace(/\r\n?/g, '\n')
  const heads = [...src.matchAll(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}[^\n]*$/gm)]
  return heads.map((head, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].index : src.length
    const body = src.slice(head.index + head[0].length, end).replace(/^\[[^\]]+\]: .*$/gm, '').trim()
    const section = body.split(/^### /m).slice(1).find(part => part.slice(0, part.indexOf('\n')).trim() === 'Highlights')
    return { version: head[1], highlights: section ? section.slice(section.indexOf('\n') + 1).trim() : '' }
  })
}

/** Releases from `from` on that start a minor or major line (x.y.0) and have no written Highlights. */
export function missing(text, from = '2.5.0') {
  return releases(text)
    .filter(({ version }) => /^\d+\.\d+\.0$/.test(version) && atLeast(version, from))
    .filter(({ highlights }) => !/[A-Za-z]{3}/.test(highlights))
    .map(({ version }) => version)
}

// [pattern, what it is]. Read line by line, as the site's checks read it.
const RULES = [
  [/(?<!Slatebox )\bPro\b(?!\/Con| credits?\b)/, 'a bare "Pro" (say Slatebox Pro or Pro credits)'],
  [/\bfree account\b/i, '"a free account", as if there were another kind'],
  [/\b(free|paid|team|cloud|hosted) plans?\b|\b(every|any|which|each) plans?\b/i, 'plans'],
  [/\btiers?\b/i, 'tiers'],
  [/upgrade/i, 'an upgrade prompt (say "a new version")'],
  [/\bunlock/i, 'unlock'],
  [/\bper seat\b/i, 'seats'],
  [/(?<!Slatebox )\bEnterprise\b(?! License\b)/, 'Enterprise as a label'],
  [/DeepInfra|\bDaily\b(?! Scrum\b)|OpenRouter/, 'a vendor name'],
  [/\bghost(s|ed|ly)?\b/i, '"ghost" for a preview (the app says Preview)'],
  [/\bAI\b/, '"AI" (say agent)'],
  [/\b(colour|behaviour|favourite|organis|recognis|centre|licence|cancelled|travelled|labelled|modelling|catalogue|grey)/i, 'British spelling'],
]
const lti = /\bLTI 1\.3\b/
const certificate = /\bfinish(es|ed)?\b[^.]{0,25}\bgets? (a |their |the )?(signed )?certificate|\bcertificate (for|to) (each|every) \w+ who finish(es)?\b/i

/** What a block of Highlights says that the site's or the app's copy rules refuse. */
export function copyProblems(highlights) {
  const problems = []
  for (const line of highlights.split('\n')) {
    for (const [pattern, what] of RULES) if (pattern.test(line)) problems.push(`${what}: ${line.trim().slice(0, 120)}`)
  }
  for (const passage of highlights.split(/\n\s*\n|\n(?=- )/)) {
    if (lti.test(passage) && !/registration link/.test(passage)) problems.push('LTI 1.3 without its registration link: ' + passage.trim().slice(0, 120))
    if (certificate.test(passage) && !/\baccount\b/i.test(passage)) problems.push('a certificate for everyone who finishes, without the account: ' + passage.trim().slice(0, 120))
  }
  return problems
}

test('every minor or major release from 2.5.0 on has written Highlights', () => {
  assert.deepEqual(missing(changelog), [])
})

test('the 2.x releases are all read (the heading format the site and scripts/release.mjs expect)', () => {
  const minors = releases(changelog).filter(({ version }) => /^2\.\d+\.0$/.test(version) && atLeast(version, '2.5.0'))
  assert.ok(minors.length >= 31, `found ${minors.length} minor releases from 2.5.0`)
  for (const v of ['2.5.0', '2.17.0', '2.30.0']) assert.ok(minors.some(({ version }) => version === v), v)
})

test('Highlights from 2.5.0 on keep the site copy rules, "agent" not "AI", and US spelling', () => {
  const problems = releases(changelog)
    .filter(({ version, highlights }) => highlights && atLeast(version, '2.5.0'))
    .flatMap(({ version, highlights }) => copyProblems(highlights).map(p => `${version}: ${p}`))
  assert.deepEqual(problems, [])
})

test('what waits under Unreleased keeps the same rules, so a release never finds out afterwards', () => {
  assert.deepEqual(copyProblems(curatedUnreleased(changelog) || ''), [])
  // the release that found out afterwards: 2.70.0 said "Vertex AI" and "a paid plan", which only CI on main read
  const waiting = '# Changelog\n\n## [Unreleased]\n\n- Diagrams know Vertex AI.\n- Credits no longer tells someone with a paid plan to wait.\n\n## [9.0.0] - 2026-12-18\n\n- x\n'
  assert.equal(copyProblems(curatedUnreleased(waiting)).length, 2)
})

test('the checks catch what they are for', () => {
  const sample = '## [9.1.0] - 2026-12-20\n\n### Fixed\n\n- a fix\n\n## [9.0.1] - 2026-12-19\n\n### Fixed\n\n- x\n\n## [9.0.0] - 2026-12-18\n\n### Highlights\n\n### Added\n\n- y\n'
  assert.deepEqual(missing(sample, '9.0.0'), ['9.1.0', '9.0.0'], 'no Highlights, or an empty heading, is missing; a patch never is')
  assert.deepEqual(missing(sample.replace('### Fixed\n\n- a fix', '### Highlights\n\n- People can copy a slate.\n\n### Fixed\n\n- a fix'), '9.0.0'), ['9.0.0'])
  assert.equal(copyProblems('- Agent drafts come with Pro.').length, 1)
  assert.equal(copyProblems('- Agent drafts come with Slatebox Pro and Pro credits; Pro/Con boards too.').length, 0)
  assert.equal(copyProblems('- Sign up for a free account.').length, 1)
  assert.equal(copyProblems('- The AI drafts a board.').length, 1)
  assert.equal(copyProblems('- Pick a colour.').length, 1)
  assert.equal(copyProblems('- Connect your LMS with LTI 1.3.').length, 1)
  assert.equal(copyProblems('- Connect your LMS with LTI 1.3; ask us for a registration link.').length, 0)
  assert.equal(copyProblems('- Everyone who finishes gets a certificate.').length, 1)
  assert.equal(copyProblems('- Everyone who finishes gets a certificate with an account.').length, 0)
})
