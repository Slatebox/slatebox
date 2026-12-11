// The course finish line, round 2 (2026-12-11, posture plan wave 2 item 7: 77 starts, 0 completions, 79% leave by
// step 1). Node tests for:
//   1. the opening beat, enforced by the quality gate (course-quality.mjs openingBeatItem): every course and every quick
//      run gives the learner one unscored thing to do, that ripples as they do it, in their first 2 stops as played;
//   2. Continue where you left off after a quick run (edges B4): the full course opens on the first stop the badge
//      still needs (course-quick-resume.mjs quickResume, finaleJump's stop), never the run's last check again;
//   3. Security awareness's phishing practice before its badge check (edges B6: the check averaged 31%, no practice
//      before it): a tree of tells, practice with a hint, taught first, in the quick run too;
//   4. the read-only PROD certificate probe (claims P1-3, scripts/certificate-probe.mjs): published keys, the app's
//      signing key, and a probe certificate's Ed25519 proof checked against the published document.
// The browser walk of the course's first stop and the quick run to the certificate is learn-course-finish-line.spec.mjs.
//   node --import ./scripts/one-engine.mjs --test scripts/learn-course-finish-line.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { gradeResponse } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { SECURITY_AWARENESS } from '../web/app/imports/api/common/learn/library-courses/security-awareness.mjs'
import { QUICK_RUN } from '../web/app/imports/api/common/learn/library-courses/security-awareness.script.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { OPENING_BEAT_WITHIN, courseQuality, isListingItem, openingBeatItem, openingBeatOf, quickItem, teachItem } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { QUICK_LIMITS, quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { quickResume } from '../web/app/imports/api/common/learn/course-quick-resume.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { finaleJump } from '../web/app/imports/api/common/learn/course-play.mjs'
import { DELIGHT_EVENTS } from '../web/app/imports/api/common/delight.mjs'
import { probeCertificates, probeOptions, publicKeysOf } from './certificate-probe.mjs'
import { createKeyRing, generateIssuerKey } from '../web/app/server/credentials/keys.mjs'
import { didDocument } from '../web/app/server/credentials/did.mjs'
import { checkProof, signDocument, VC_V2 } from '../web/app/server/credentials/proofs.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const compiled = new Map(LIBRARY_COURSES.map((entry) => [entry.slug, compileCourse(entry.script, { path: entry.steps })]))
const boardsOf = (c) => new Map(c.slates.flatMap((s) => s.boards.map((b) => [b.id, b])))
const SEC = compiled.get('security-awareness')

// ---- 1. the opening beat -------------------------------------------------------------------------------------------

test('every library course and its quick run open on a beat: unscored, rippling, in the first 2 stops as played', () => {
  assert.equal(OPENING_BEAT_WITHIN, 2)
  for (const entry of LIBRARY_COURSES) {
    const c = compiled.get(entry.slug)
    const item = openingBeatItem(c, { script: entry.script })
    assert.equal(item.pass, true, `${entry.slug}: ${item.detail}`)
    assert.equal(item.severity, 'error')
    assert.match(item.detail, /the course at stop [12] .*the quick run at stop [12]/, entry.slug)
    // the beat itself, as the player plays it: a board answered by anyone, whose drop ripples
    const boards = boardsOf(c)
    for (const tour of [openingFirst(c.tour), openingFirst(quickTour(c.tour, entry.script), { from: c.tour })]) {
      const beat = tour.steps.slice(0, OPENING_BEAT_WITHIN).find((stop) => openingBeatOf(stop, boards, tour.steps[0].slate))
      assert.ok(beat, entry.slug)
      assert.notEqual(beat.gate?.need, 'passed', `${entry.slug}: ${beat.id} is never scored`)
      const kind = openingBeatOf(beat, boards, tour.steps[0].slate)
      const event = kind === 'rank' ? 'swap' : 'drop'
      assert.equal(DELIGHT_EVENTS[kind][event].node, 'ripple', `${entry.slug}: ${beat.id} (${kind}) ripples on ${event}`)
    }
  }
})

test('the quality gate holds every course to it: an opening of reading only fails, a beat that is scored or silent is no beat', () => {
  // the course with its warm-up gone: the cover, the map and two chapters, then an exhibit (and the quick run has
  // nothing to borrow)
  const noWarmUp = { ...SEC, tour: { ...SEC.tour, steps: SEC.tour.steps.filter((s) => s.id !== 'q-start-confidence') } }
  const bare = openingBeatItem(noWarmUp, { script: SECURITY_AWARENESS.script })
  assert.equal(bare.pass, false)
  assert.match(bare.detail, /^Nothing to do in the first 2 stops: the course and the quick run\.$/)
  assert.match(bare.fixHint, /Before we start/)
  assert.match(bare.fixHint, /never scored/)
  // a warm-up that grades (need: passed) is a test, not a beat
  const scored = { ...SEC, tour: { ...SEC.tour, steps: SEC.tour.steps.map((s) => (s.id === 'q-start-confidence' ? { ...s, gate: { ...s.gate, need: 'passed' } } : s)) } }
  assert.equal(openingBeatItem(scored, { script: SECURITY_AWARENESS.script }).pass, false)
  // a board whose own celebrate map turns its drop off plays nothing: no ripple, no beat
  const warm = SEC.tour.steps.find((s) => s.id === 'q-start-confidence').gate.component
  const silent = { ...SEC, slates: SEC.slates.map((sl) => ({ ...sl, boards: sl.boards.map((b) => (b.id === warm ? { ...b, model: { ...b.model, celebrate: { drop: null } } } : b)) })) }
  const quiet = openingBeatItem(silent, { script: SECURITY_AWARENESS.script })
  assert.equal(quiet.pass, false, 'a silent board is no beat')
  // a badge check's board never counts, whatever its gate says
  const asCheck = { ...SEC, slates: SEC.slates.map((sl) => ({ ...sl, boards: sl.boards.map((b) => (b.id === warm ? { ...b, role: 'era-check' } : b)) })) }
  assert.equal(openingBeatItem(asCheck, { script: SECURITY_AWARENESS.script }).pass, false)
  // no tour at all: nothing measured, nothing passes
  assert.equal(openingBeatItem({}, { script: null }).pass, false)
})

test('the opening beat is in the checklist with the compiled course, and it is part of the catalog\'s bar', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'incident-response')
  const out = courseQuality({ script: entry.script, minutes: 30, library: true, compiled: compiled.get(entry.slug), path: entry.steps, now: Date.parse('2026-12-11T12:00:00Z') })
  const item = out.items.find((i) => i.id === 'opening-beat')
  assert.ok(item, 'the item is in the checklist')
  assert.equal(item.pass, true, item.detail)
  // without the compiled course there is no tour to measure: the item is not asked
  assert.equal(courseQuality({ script: entry.script, minutes: 30 }).items.some((i) => i.id === 'opening-beat'), false)
  // a course below it still publishes link only (the bar is a listing gate, never a validity gate)
  assert.equal(isListingItem('opening-beat'), true)
})

// ---- 2. Continue where you left off, after a quick run ---------------------------------------------------------------

const quickOf = (c, script) => openingFirst(quickTour(c.tour, script), { from: c.tour })

test('after a quick run, the full course resumes at the first stop the badge still needs, as the run\'s own Continue does', () => {
  const full = SEC.tour
  const run = quickOf(SEC, SECURITY_AWARENESS.script).steps.filter((s) => !s.quickFinale)
  const last = run.at(-1)
  // the run's place: its last lesson (the finale is never saved), every stop seen one of the run's, with the script
  // steps they timed
  const seen = run.flatMap((s) => [s.id, s.id.split('~')[0]])
  for (const next of ['check-social-engineering', 'social-engineering', 'data-handling', 'tabletop']) {
    const progress = { complete: false, percent: 40, next }
    const at = quickResume(full, SECURITY_AWARENESS.script, { at: last.id, seen }, progress)
    assert.ok(at, `${next}: a stop to go on from`)
    assert.equal(at, finaleJump(full, progress), `${next}: the same stop the quick run's Continue the full course opens`)
    assert.notEqual(at, last.id)
    assert.ok(full.steps.some((s) => s.id === at))
  }
  // the run left anywhere in the middle resumes the same way
  const mid = quickResume(full, SECURITY_AWARENESS.script, { at: run[2].id, seen: run.slice(0, 3).map((s) => s.id) }, { complete: false, next: 'passwords-mfa' })
  assert.equal(mid, finaleJump(full, { complete: false, next: 'passwords-mfa' }))
})

test('a learner who has played the full course resumes where they were; nothing changes when there is nothing to jump to', () => {
  const full = SEC.tour
  const script = SECURITY_AWARENESS.script
  const run = quickOf(SEC, script).steps.filter((s) => !s.quickFinale)
  const progress = { complete: false, next: 'check-social-engineering' }
  const runSeen = run.map((s) => s.id)
  // a stop outside the run seen: they walked the full course, and its saved place (with its camera) stands
  const outside = full.steps.find((s) => !runSeen.includes(s.id) && s.kind === 'exhibit')
  assert.equal(quickResume(full, script, { at: run.at(-1).id, seen: [...runSeen, outside.id] }, progress), null)
  // a place that is not one of the run's
  assert.equal(quickResume(full, script, { at: outside.id, seen: runSeen }, progress), null)
  // complete, no next, no place, no quick run
  assert.equal(quickResume(full, script, { at: run.at(-1).id, seen: runSeen }, { complete: true }), null)
  assert.equal(quickResume(full, script, { at: run.at(-1).id, seen: runSeen }, { complete: false }), null)
  assert.equal(quickResume(full, script, { seen: runSeen }, progress), null)
  assert.equal(quickResume({ steps: full.steps.filter((s) => s.kind !== 'finale') }, script, { at: run.at(-1).id, seen: runSeen }, progress), null)
  // the badge's first need is the very place: resume there as saved (with its camera)
  const here = full.steps.find((s) => s.pathStepId === 'check-passwords-mfa')
  if (runSeen.includes(here.id)) assert.equal(quickResume(full, script, { at: here.id, seen: runSeen }, { complete: false, next: 'check-passwords-mfa' }), null)
})

test('every library course with a quick run resumes past it', () => {
  for (const entry of LIBRARY_COURSES) {
    const c = compiled.get(entry.slug)
    const quick = quickTour(c.tour, entry.script)
    if (!quick) continue
    const run = quickOf(c, entry.script).steps.filter((s) => !s.quickFinale)
    const taken = new Set(run.map((s) => s.pathStepId).filter(Boolean))
    const next = entry.steps.find((s) => !taken.has(s.stepId))?.stepId
    assert.ok(next, entry.slug)
    const at = quickResume(c.tour, entry.script, { at: run.at(-1).id, seen: run.map((s) => s.id) }, { complete: false, next })
    assert.equal(at, finaleJump(c.tour, { complete: false, next }), entry.slug)
  }
})

test('the player resumes a quick run\'s place with quickResume, and only for the full course with no ?step', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /import \{ quickResume \} from '..\/..\/..\/api\/common\/learn\/course-quick-resume\.mjs'/)
  assert.match(player, /if \(at\) return \{ at, seen: e\.seen \|\| \[\] \}\n[\s\S]{0,400}const after = quickResume\(state\.slates\.tour, script, e, state\.progress\)\n\s+if \(after\) return \{ at: after, seen: e\.seen \|\| \[\] \}/)
  // the quick run itself never jumps (it picks up on its own stops), and a recall plays as it is
  const start = player.slice(player.indexOf('const start = useMemo'), player.indexOf('const left = useMemo'))
  assert.ok(start.indexOf('if (quickRun && !at)') < start.indexOf('quickResume('))
  assert.ok(start.indexOf('if (recalling)') < start.indexOf('quickResume('))
  // the public course page reads course-quick.mjs for its words: the resume (and the opening's code) stays out of it
  assert.doesNotMatch(read('web/app/imports/api/common/learn/course-quick.mjs'), /from '\.\/course-opening\.mjs'|from '\.\/course-quick-resume\.mjs'/)
})

// ---- 3. phishing practice before the phishing check -----------------------------------------------------------------

test('security awareness practices spotting the tells right before the phishing check, taught first, in the quick run too', () => {
  const steps = SECURITY_AWARENESS.script.steps
  const at = steps.findIndex((s) => s.id === 'q-spot-tells')
  const check = steps.findIndex((s) => s.id === 'c-check-phishing')
  assert.ok(at > 0 && at === check - 1, 'the practice is the stop before the check')
  const tree = steps[at]
  assert.equal(tree.kind, 'tree')
  assert.equal(tree.teaches, 'is-a')
  assert.match(tree.title, /^Practice/)
  assert.ok(tree.hint && tree.hint.length > 20, 'a hint after a wrong try')
  assert.ok(steps.findIndex((s) => s.id === 'x-phishing') < at, 'after the lesson that teaches it')
  // every card rests on one of the lesson's facts, and none repeats a badge question word for word
  const facts = new Set(SECURITY_AWARENESS.steps.find((s) => s.stepId === 'phishing').facts.map((f) => f.id))
  for (const card of tree.cards) assert.ok(facts.has(card.factId), card.id)
  const asked = SECURITY_AWARENESS.steps.find((s) => s.stepId === 'check-phishing').questions.flatMap((q) => [q.prompt, ...(q.choices || [])])
  for (const card of tree.cards) assert.ok(!asked.includes(card.label), `${card.id} is its own words`)
  assert.ok(tree.cards.some((c) => c.under === 'sign') && tree.cards.some((c) => c.under === 'not-proof'), 'both branches')
  // it is practice: its gate opens on any answer, and the right answer earns every point
  const stop = SEC.tour.steps.find((s) => s.id === 'q-spot-tells')
  assert.ok(stop, 'a stop of the course')
  assert.notEqual(stop.gate?.need, 'passed')
  const boards = boardsOf(SEC)
  const board = boards.get(stop.gate?.component || stop.boards?.[0])
  assert.equal(board.model.kind, 'nest')
  const slate = SEC.slates.find((sl) => sl.boards.includes(board))
  const keys = SEC.keys[slate.key][board.id]
  const right = gradeResponse(board.model, { t: 'parents', parent: { ...keys.tree.parent } }, keys)
  assert.equal(right.score, right.max)
  // the quick run plays it before its own phishing check, under its stop limit, and still teaches before it tests
  assert.ok(QUICK_RUN.indexOf('q-spot-tells') === QUICK_RUN.indexOf('c-check-phishing') - 1)
  const quick = quickTour(SEC.tour, SECURITY_AWARENESS.script)
  const ids = quick.steps.map((s) => s.id)
  assert.ok(ids.indexOf('q-spot-tells') < ids.findIndex((id) => id.startsWith('c-check-phishing')))
  const item = quickItem(SECURITY_AWARENESS.script, { compiled: SEC, path: SECURITY_AWARENESS.steps })
  assert.equal(item.pass, true, item.detail)
  assert.ok(QUICK_RUN.length + 1 < QUICK_LIMITS.under)
  const taught = teachItem(SEC, { script: SECURITY_AWARENESS.script, path: SECURITY_AWARENESS.steps })
  assert.equal(taught.pass, true, taught.detail)
})

// ---- 4. the PROD certificate probe -----------------------------------------------------------------------------------

const DID = 'did:web:slatebox.com'
const KEY = generateIssuerKey({ id: 'key-2026', now: new Date('2026-01-02T00:00:00Z') })
const RING = createKeyRing({ current: KEY })
const PUBLISHED = didDocument(DID, RING.publicKeys())

async function signedProbe() {
  const unsigned = { '@context': [VC_V2], id: 'https://app.slatebox.com/credentials/probe0001', type: ['VerifiableCredential'], issuer: DID, validFrom: '2026-12-11T00:00:00Z', credentialSubject: { id: 'urn:uuid:7d3c2f0e-6f1a-4b8e-9a51-0d3c1e2f4a5b' } }
  return signDocument(unsigned, { ring: RING, did: DID, date: '2026-12-11T00:00:00Z' })
}

/** A fake web: url → { status, body }, and the urls read (GETs only). */
function web(routes) {
  const seen = []
  return { seen, getJson: async (url) => { seen.push(url); if (!(url in routes)) return { status: 404, body: null }; const r = routes[url]; if (r instanceof Error) throw r; return r } }
}
const ROUTES = (extra = {}) => ({
  'https://slatebox.com/.well-known/did.json': { status: 200, body: PUBLISHED },
  'https://app.slatebox.com/credentials/issuer/did.json': { status: 200, body: PUBLISHED },
  ...extra,
})

test('the probe passes on published keys and a signing app, and says when no certificate was checked', async () => {
  const w = web(ROUTES())
  const out = await probeCertificates({ getJson: w.getJson, checkProof })
  assert.equal(out.ok, true, JSON.stringify(out.checks))
  assert.deepEqual(out.checks.map((c) => c.id), ['published-did', 'app-signing-key', 'current-key-published'])
  assert.match(out.warnings[0], /No probe certificate named/)
  assert.deepEqual(publicKeysOf(PUBLISHED), [{ id: 'key-2026', publicKeyMultibase: KEY.publicKeyMultibase }])
  // --require-certificate makes a missing probe certificate a failure
  assert.equal((await probeCertificates({ getJson: w.getJson, checkProof, requireCertificate: true })).ok, false)
})

test('the probe fails when the app has no signing key (the KEK is missing) or signs with a key nobody can check', async () => {
  const noKey = await probeCertificates({ getJson: web(ROUTES({ 'https://app.slatebox.com/credentials/issuer/did.json': { status: 503, body: { error: { code: 'not_ready', message: 'no key' } } } })).getJson, checkProof })
  assert.equal(noKey.ok, false)
  assert.match(noKey.checks.find((c) => c.id === 'app-signing-key').detail, /no signing key.*KEK/)
  const other = createKeyRing({ current: generateIssuerKey({ id: 'key-2027' }) })
  const unpublished = await probeCertificates({ getJson: web(ROUTES({ 'https://app.slatebox.com/credentials/issuer/did.json': { status: 200, body: didDocument(DID, other.publicKeys()) } })).getJson, checkProof })
  assert.equal(unpublished.ok, false)
  assert.match(unpublished.checks.find((c) => c.id === 'current-key-published').detail, /does not list/)
  // the published document gone, or unreachable
  const gone = await probeCertificates({ getJson: web(ROUTES({ 'https://slatebox.com/.well-known/did.json': new Error('ECONNREFUSED') })).getJson, checkProof })
  assert.equal(gone.ok, false)
  assert.match(gone.checks[0].detail, /ECONNREFUSED/)
  // a document that carries a private field is refused
  const leaky = { ...PUBLISHED, verificationMethod: PUBLISHED.verificationMethod.map((m) => ({ ...m, secretKeyMultibase: 'z1' })) }
  assert.equal((await probeCertificates({ getJson: web(ROUTES({ 'https://slatebox.com/.well-known/did.json': { status: 200, body: leaky } })).getJson, checkProof })).ok, false)
})

test('a probe certificate is checked end to end: its Ed25519 proof against the published keys, and the app\'s own check', async () => {
  const credential = await signedProbe()
  const good = ROUTES({
    'https://app.slatebox.com/credentials/probe0001': { status: 200, body: credential },
    'https://app.slatebox.com/credentials/probe0001/check.json': { status: 200, body: { found: true, check: { ok: true, problems: [], revoked: false } } },
  })
  const w = web(good)
  const out = await probeCertificates({ getJson: w.getJson, checkProof, certificate: 'probe0001' })
  assert.equal(out.ok, true, JSON.stringify(out.checks))
  assert.match(out.checks.find((c) => c.id === 'probe-signature').detail, /Ed25519 proof \(did:web:slatebox\.com#key-2026\) checks/)
  // read-only: GETs of public addresses only
  assert.ok(w.seen.every((url) => url.startsWith('https://')))
  // a changed credential no longer checks
  const tampered = { ...credential, validFrom: '2026-12-12T00:00:00Z' }
  const bad = await probeCertificates({ getJson: web({ ...good, 'https://app.slatebox.com/credentials/probe0001': { status: 200, body: tampered } }).getJson, checkProof, certificate: 'probe0001' })
  assert.equal(bad.ok, false)
  assert.equal(bad.checks.find((c) => c.id === 'probe-signature').ok, false)
  // revoked, as the app says
  const revoked = await probeCertificates({ getJson: web({ ...good, 'https://app.slatebox.com/credentials/probe0001/check.json': { status: 200, body: { found: true, check: { ok: false, revoked: true, problems: [{ code: 'revoked', message: 'The issuer revoked this certificate.' }] } } } }).getJson, checkProof, certificate: 'probe0001' })
  assert.equal(revoked.ok, false)
  assert.match(revoked.checks.find((c) => c.id === 'probe-app-check').detail, /revoked/)
  // not found, and a malformed id never reaches the network
  assert.equal((await probeCertificates({ getJson: web(ROUTES()).getJson, checkProof, certificate: 'probe0001' })).ok, false)
  const odd = web(ROUTES())
  assert.equal((await probeCertificates({ getJson: odd.getJson, checkProof, certificate: '../admin' })).ok, false)
  assert.ok(!odd.seen.some((url) => url.includes('admin')))
})

test('the probe\'s options: PROD by default, a test origin and a probe certificate from the environment or flags', () => {
  assert.deepEqual(probeOptions([], {}), { origin: 'https://app.slatebox.com', didUrl: 'https://slatebox.com/.well-known/did.json', did: DID, certificate: null, requireCertificate: false, json: false })
  const opt = probeOptions(['--certificate', 'abc123', '--require-certificate', '--json'], { SLATEBOX_ORIGIN: 'https://test.slatebox.com' })
  assert.equal(opt.origin, 'https://test.slatebox.com')
  assert.equal(opt.certificate, 'abc123')
  assert.equal(opt.requireCertificate, true)
  assert.equal(probeOptions([], { SLATEBOX_PROBE_CERTIFICATE: 'xyz789' }).certificate, 'xyz789')
  // the script only reads: no POST, no method calls, no database
  const src = read('scripts/certificate-probe.mjs')
  assert.doesNotMatch(src, /method:\s*['"](POST|PUT|PATCH|DELETE)/i)
  assert.doesNotMatch(src, /mongo|Meteor\.call|callAsync/i)
})
