// Viewer to sign-up (2026-12-13, web/app/imports/api/common/viewer-copy.mjs): a guest viewing someone else's slate (a
// shared link, a public slate, an embed) gets "Make this slate your own" once engaged: Make your own copy (one click, a
// guest copy) and Start a new slate (/new?ref=viewer-copy&from=<surface>). Checked here:
// - gating: never for the owner, the slate's team, an editor, a commenter or a member; Cloud only; not before it loads;
// - engagement: 20 s on the canvas, or a pan, zoom or click and a pause; dismissal per slate;
// - the funnel: shown, clicked, dismissed, copy made, sign-up (growth.mjs VIEWER_STEPS), once per account, a visitor by
//   the day, the Start link's source viewer-copy, and the launch watch's readout (admin.growth live.viewerCopy);
// - the page: the canvas mounts the card with those gates, the dock places it, 390px layout, the copy delights.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as viewer from '../web/app/imports/api/common/viewer-copy.mjs'
import { SIDE_STEPS, STEPS, VIEWER_ANONYMOUS_STEPS, VIEWER_STEPS, VIEWER_STEP_LABELS, sourceFromLocation, viewerStepKind } from '../web/app/imports/api/common/growth.mjs'
import { GROWTH_CARDS, DOCK_ORDER, visibleCards } from '../web/app/imports/api/common/corner-dock.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { viewerCopyReadout } from '../web/app/server/growth/viewer-readout.mjs'
import { CARD } from '../web/app/imports/api/common/card-tokens.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-13T12:00:00Z')
const DAY = 86_400_000

function storage() {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map }
}

// ---- gating -------------------------------------------------------------------------------------------------------
const guestView = { cloud: true, account: 'guest', loaded: true }

test('the card is for a guest or a visitor who only views someone else\'s slate', () => {
  assert.equal(viewer.viewerCardEligible(guestView), true)
  assert.equal(viewer.viewerCardEligible({ ...guestView, account: 'none' }), true, 'a visitor with no account')
  // never the owner, their team, an editor, a commenter
  assert.equal(viewer.viewerCardEligible({ ...guestView, isOwner: true }), false, 'owner')
  assert.equal(viewer.viewerCardEligible({ ...guestView, sameTeam: true }), false, 'team member')
  assert.equal(viewer.viewerCardEligible({ ...guestView, editor: true }), false, 'an edit link')
  assert.equal(viewer.viewerCardEligible({ ...guestView, commenter: true }), false, 'a comment link')
  // never a member (saved already), nor while who is looking is not known
  assert.equal(viewer.viewerCardEligible({ ...guestView, account: 'member' }), false, 'member')
  assert.equal(viewer.viewerCardEligible({ ...guestView, account: 'loading' }), false, 'loading')
  assert.equal(viewer.viewerCardEligible({ ...guestView, account: undefined }), false, 'unknown is loading')
  // Cloud only, a loaded slate, not under an overlay, not once put away
  assert.equal(viewer.viewerCardEligible({ ...guestView, cloud: false }), false, 'self-hosted')
  assert.equal(viewer.viewerCardEligible({ ...guestView, loaded: false }), false, 'not drawn yet')
  assert.equal(viewer.viewerCardEligible({ ...guestView, overlay: true }), false, 'a drawing laid over the canvas')
  assert.equal(viewer.viewerCardEligible({ ...guestView, dismissed: true }), false, 'put away on this slate')
  assert.equal(viewer.viewerCardEligible(), false, 'nothing known: nothing shown')
})

test('engaged: 20 s on the canvas, or a pan, zoom or click once open 4 s and 1.5 s after the last', () => {
  assert.equal(viewer.VIEWER_ENGAGE_MS, 20_000)
  assert.equal(viewer.viewerEngaged({ visibleMs: 19_999 }), false)
  assert.equal(viewer.viewerEngaged({ visibleMs: 20_000 }), true)
  assert.equal(viewer.viewerEngaged({ visibleMs: 5_000, interactions: 1, sinceInteractionMs: 1_500 }), true)
  assert.equal(viewer.viewerEngaged({ visibleMs: 5_000, interactions: 1, sinceInteractionMs: 200 }), false, 'never under the hand')
  assert.equal(viewer.viewerEngaged({ visibleMs: 2_000, interactions: 3, sinceInteractionMs: 1_900 }), false, 'not the moment it opens')
  assert.equal(viewer.viewerEngaged({ visibleMs: 10_000, interactions: 0, sinceInteractionMs: 9_000 }), false, 'no input, under 20 s')
  assert.equal(viewer.viewerEngaged(), false)
  // a pan, zoom or click: trusted, not on the card
  assert.equal(viewer.isViewerInput({ type: 'wheel', trusted: true }), true)
  assert.equal(viewer.isViewerInput({ type: 'pointerdown', trusted: true }), true)
  assert.equal(viewer.isViewerInput({ type: 'touchstart', trusted: true }), true)
  assert.equal(viewer.isViewerInput({ type: 'pointerdown', trusted: false }), false, 'a script\'s event')
  assert.equal(viewer.isViewerInput({ type: 'pointerdown', trusted: true, onCard: true }), false, 'a press on the card itself')
  assert.equal(viewer.isViewerInput({ type: 'keydown', trusted: true }), false)
})

test('put away on one slate stays put away there, and only there', () => {
  const store = storage()
  assert.equal(viewer.viewerDismissed('abc', store), false)
  viewer.dismissViewerCard('abc', { storage: store, now: T0 })
  assert.equal(viewer.viewerDismissed('abc', store), true)
  assert.equal(store.getItem(viewer.viewerDismissKey('abc')), '2026-12-13')
  assert.equal(viewer.viewerDismissed('xyz', store), false, 'another slate still asks')
  assert.equal(viewer.viewerDismissed('', store), false)
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.doesNotThrow(() => viewer.dismissViewerCard('abc', { storage: broken }))
  assert.equal(viewer.viewerDismissed('abc', broken), false)
})

test('copy only where the server lets a viewer copy (a public slate); a view link offers Start alone', () => {
  assert.equal(viewer.viewerCanCopy({ isPublic: true }), true)
  assert.equal(viewer.viewerCanCopy({ isPublic: false }), false)
  assert.equal(viewer.viewerCanCopy(), false)
  // slates.copy's own rule: a view invitation alone never copies; a public slate does
  assert.match(read('web/app/server/actions/slate-copy.mjs'), /!found\.canEdit && !owner && found\.slate\.options\?\.isPublic !== true/)
  assert.equal(viewer.viewerSurfaceOf({ embedded: true, isPublic: true }), 'embed')
  assert.equal(viewer.viewerSurfaceOf({ isPublic: true }), 'public')
  assert.equal(viewer.viewerSurfaceOf({}), 'share')
  assert.equal(viewer.viewerCopyName('Roadmap'), 'Roadmap (copy)')
  assert.equal(viewer.viewerCopyName(''), 'Untitled slate (copy)')
  assert.equal(viewer.viewerCopyName('x'.repeat(300)).length, 200)
})

test('Start a new slate is tagged ref=viewer-copy with the surface; the funnel counts it as that source', () => {
  assert.equal(viewer.viewerStartHref('public'), '/new?ref=viewer-copy&from=public')
  assert.equal(viewer.viewerStartHref('nope'), '/new?ref=viewer-copy&from=share')
  for (const surface of viewer.VIEWER_SURFACES) {
    const params = new URL(viewer.viewerStartHref(surface), 'https://app.slatebox.com').search
    assert.deepEqual(sourceFromLocation({ search: params, path: '/new' }), { source: 'viewer-copy', campaign: surface, tagged: true })
  }
  assert.equal(sourceFromLocation({ search: '?ref=viewer-copy&from=<x>' }).campaign, null, 'an unknown surface is none')
  // an embed's copy opens the whole tab, where the copy is made
  assert.equal(viewer.viewerCopyHref('ab12', 'embed'), '/canvas/ab12?viewer-copy=embed')
  assert.equal(viewer.viewerCopyAsked('?viewer-copy=embed'), 'embed')
  assert.equal(viewer.viewerCopyAsked('?viewer-copy=evil'), null)
  assert.equal(viewer.viewerCopyAsked(''), null)
})

test('a sign-up counts within 30 days of a copy or a Start, kept by surface and offer', () => {
  const kept = viewer.pendingViewer('public', 'copy', T0)
  assert.deepEqual(viewer.readPendingViewer(kept, T0 + DAY), { surface: 'public', offer: 'copy', at: T0 })
  assert.equal(viewer.readPendingViewer(kept, T0 + 31 * DAY), null, 'stale')
  assert.equal(viewer.readPendingViewer(kept, T0 - 1), null, 'from the future')
  assert.equal(viewer.readPendingViewer('{"surface":"x","offer":"copy","at":1}', T0), null)
  assert.equal(viewer.readPendingViewer('not json', T0), null)
  assert.equal(viewer.readPendingViewer(null, T0), null)
})

test('the words: short, plain, true; "agent" never "AI"; US spelling', () => {
  const words = Object.values(viewer.VIEWER_COPY_WORDS).join(' ')
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /colour|organis|favourite|behaviour/i)
  assert.equal(viewer.VIEWER_COPY_WORDS.copy, 'Make your own copy')
  assert.equal(viewer.VIEWER_COPY_WORDS.start, 'Start a new slate')
  for (const line of Object.values(viewer.VIEWER_COPY_WORDS)) assert.ok(line.length <= 90, line)
})

test('a slate that cannot be copied: the card never says this slate becomes yours, and says that nothing comes along', () => {
  const { title, titleStart, bodyStart, label, labelStart } = viewer.VIEWER_COPY_WORDS
  assert.equal(viewer.viewerCanCopy({ isPublic: false, allowCopy: true }), false, 'an unlisted link')
  assert.equal(viewer.viewerCardLine({ canCopy: false, sharer: 'Ada' }), `Shared by Ada. ${bodyStart}`)
  assert.match(bodyStart, /^You start a new slate\. Nothing from this one is copied\./)
  for (const words of [titleStart, labelStart]) assert.doesNotMatch(words, /copy|this slate/i)
  assert.match(title, /this slate/)
  assert.match(label, /copy/)
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /\{canCopy \? VIEWER_COPY_WORDS\.title : VIEWER_COPY_WORDS\.titleStart\}/)
  assert.match(card, /aria-label=\{canCopy \? VIEWER_COPY_WORDS\.label : VIEWER_COPY_WORDS\.labelStart\}/)
})

// ---- the growth funnel ----------------------------------------------------------------------------------------------
test('the viewer steps sit beside the funnel, each labeled, with known kinds only', () => {
  for (const step of VIEWER_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.ok(VIEWER_STEP_LABELS[step], step)
  }
  // Restated (shared-link leftovers, 2026-12-14): the dwell step viewer-engaged too (scripts/shared-link-leftovers.test.mjs)
  assert.deepEqual(VIEWER_ANONYMOUS_STEPS, ['viewer-card-shown', 'viewer-card-clicked', 'viewer-card-dismissed', 'viewer-engaged'])
  assert.equal(viewerStepKind('viewer-card-shown', 'public'), 'public')
  assert.equal(viewerStepKind('viewer-card-shown', 'public-copy'), null)
  assert.equal(viewerStepKind('viewer-card-clicked', 'embed-start'), 'embed-start')
  assert.equal(viewerStepKind('viewer-card-clicked', 'embed'), null, 'a click names its offer')
  assert.equal(viewerStepKind('viewer-card-clicked', 'embed-pay'), null)
  assert.equal(viewerStepKind('viewer-copy-made', 'share'), 'share')
  assert.equal(viewerStepKind('viewer-signup', 'share-copy'), 'share-copy')
  assert.equal(viewerStepKind('viewer-signup', 'mars-copy'), null)
  assert.equal(viewerStepKind('library-open', 'share'), null)
  assert.equal(viewerStepKind('viewer-card-shown', { toString: () => 'share' }), null)
})

const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function put(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => {
  const have = get(doc, path)
  if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
  return have === want
})
function collection() {
  const rows = new Map()
  let next = 0
  return {
    rows,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return structuredClone([...rows.values()].find((d) => matches(d, filter)) ?? null) },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) put(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) put(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) put(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
  }
}
function funnel() {
  const stores = { events: collection(), days: collection(), people: collection() }
  const growth = createGrowthFunnel({ ...stores, io: { account: async () => null, state: async () => ({}) }, on: () => true, now: () => T0, log: { warn() {}, error() {} } })
  return { growth, stores }
}
const counts = (stores) => [...stores.days.rows.values()].map(({ step, kind, source, campaign, n }) => ({ step, kind, source, campaign, n }))

test('an account\'s viewer steps count once per step and kind, under the account\'s own source', async () => {
  const { growth, stores } = funnel()
  await stores.people.insertOne({ _id: 'g1', source: 'shared-link', campaign: null })
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-card-shown', kind: 'public' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-card-shown', kind: 'public' }), false, 'once')
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-card-clicked', kind: 'public-copy' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-copy-made', kind: 'public' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-signup', kind: 'public-copy' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-card-clicked', kind: 'public' }), false, 'a click without its offer')
  assert.equal(await growth.step({ userId: 'g1', step: 'viewer-copy-made', kind: 'moon' }), false)
  assert.equal(await growth.step({ userId: 'nobody', step: 'viewer-card-shown', kind: 'share' }), false, 'no funnel row, nothing counted')
  assert.deepEqual(counts(stores).map(({ step, kind, source, n }) => [step, kind, source, n]), [
    ['viewer-card-shown', 'public', 'shared-link', 1],
    ['viewer-card-clicked', 'public-copy', 'shared-link', 1],
    ['viewer-copy-made', 'public', 'shared-link', 1],
    ['viewer-signup', 'public-copy', 'shared-link', 1],
  ])
})

test('a viewer sign-up is a new account\'s: never one from before the funnel, nor an old account signed in again', async () => {
  const { growth, stores } = funnel()
  await stores.people.insertOne({ _id: 'old', source: 'existing', campaign: null })
  await stores.people.insertOne({ _id: 'longago', source: 'shared-link', campaign: null, steps: { signup: '2026-09-01' } })
  await stores.people.insertOne({ _id: 'fresh', source: 'shared-link', campaign: null, steps: { signup: '2026-12-13' } })
  await stores.people.insertOne({ _id: 'lagging', source: 'shared-link', campaign: null })
  assert.equal(await growth.step({ userId: 'old', step: 'viewer-signup', kind: 'share-start' }), false, 'an account from before the funnel')
  assert.equal(await growth.step({ userId: 'longago', step: 'viewer-signup', kind: 'share-start' }), false, 'signed up months before')
  assert.equal(await growth.step({ userId: 'fresh', step: 'viewer-signup', kind: 'share-start' }), true, 'signed up today')
  assert.equal(await growth.step({ userId: 'lagging', step: 'viewer-signup', kind: 'public-copy' }), true, 'its own sign-up not counted yet')
  // the card's other steps are not held to it
  assert.equal(await growth.step({ userId: 'longago', step: 'viewer-card-shown', kind: 'share' }), true)
  assert.deepEqual(counts(stores).filter((row) => row.step === 'viewer-signup').map(({ kind, n }) => [kind, n]), [['share-start', 1], ['public-copy', 1]])
})

test('a visitor with no account: shown, clicked and dismissed by the day; a copy or a sign-up needs an account', async () => {
  const { growth, stores } = funnel()
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-shown', kind: 'share', source: 'shared-link' }), true)
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-shown', kind: 'share', source: 'shared-link' }), true, 'by the day: no person to mark')
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-clicked', kind: 'share-start', source: 'shared-link' }), true)
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-dismissed', kind: 'embed', source: 'news.ycombinator.com' }), true)
  assert.equal(await growth.anonymousStep({ step: 'viewer-copy-made', kind: 'share', source: 'shared-link' }), false)
  assert.equal(await growth.anonymousStep({ step: 'viewer-signup', kind: 'share-copy', source: 'shared-link' }), false)
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-shown', kind: 'share-copy', source: 'shared-link' }), false, 'an unknown kind')
  // a crawler or headless browser counts nothing; Do Not Track, nothing; our own probe is kept apart
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-shown', kind: 'share', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }), false)
  assert.equal(await growth.anonymousStep({ step: 'viewer-card-shown', kind: 'share', headers: { dnt: '1' } }), false)
  const shown = counts(stores).find((row) => row.step === 'viewer-card-shown')
  assert.deepEqual(shown, { step: 'viewer-card-shown', kind: 'share', source: 'shared-link', campaign: null, n: 2 })
})

test('the launch watch\'s readout (admin.growth live.viewerCopy): the card by surface, and the Start link\'s arrivals', () => {
  const today = '2026-12-13'
  const rows = [
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-card-shown', kind: 'public', n: 5 },
    { day: today, source: 'direct', campaign: null, step: 'viewer-card-shown', kind: 'share', n: 2 },
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-card-clicked', kind: 'public-copy', n: 2 },
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-card-clicked', kind: 'share-start', n: 1 },
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-card-dismissed', kind: 'share', n: 1 },
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-copy-made', kind: 'public', n: 2 },
    { day: '2026-12-10', source: 'shared-link', campaign: null, step: 'viewer-signup', kind: 'public-copy', n: 1 },
    { day: today, source: 'viewer-copy', campaign: 'share', step: 'landing', n: 1 },
    { day: today, source: 'viewer-copy', campaign: 'share', step: 'signup', n: 1 },
    { day: today, source: 'made-with', campaign: 'share', step: 'landing', n: 9 },
    { day: today, source: 'shared-link', campaign: null, step: 'viewer-card-shown', kind: 'bogus', n: 50 },
    { day: '2026-11-01', source: 'shared-link', campaign: null, step: 'viewer-card-shown', kind: 'public', n: 99 },
  ]
  const { today: day, week } = viewerCopyReadout(rows, { now: T0 })
  assert.equal(day.shown, 7)
  assert.equal(day.copyClicked, 2)
  assert.equal(day.startClicked, 1)
  assert.equal(day.dismissed, 1)
  assert.equal(day.copies, 2)
  assert.equal(day.signups, 0)
  assert.equal(week.signups, 1, 'the week counts the sign-up three days ago')
  assert.deepEqual(day.bySurface.public, { shown: 5, copyClicked: 2, startClicked: 0, dismissed: 0, copies: 2, signups: 0 })
  assert.deepEqual(day.start, { landing: 1, visit: 0, slate: 0, signup: 1 })
  assert.equal(week.shown, 7, 'a row past the week is left out')
  assert.ok(!('embed' in day.bySurface))
  const meteor = read('web/app/server/growth/meteor.js')
  assert.match(meteor, /live\.viewerCopy = viewerCopyReadout\(rows, \{ now \}\)/)
})

test('growth.viewer: a guest\'s or visitor\'s card; a copy needs the guest account; a sign-up only a saved account', () => {
  const meteor = read('web/app/server/growth/meteor.js')
  const method = meteor.slice(meteor.indexOf('async [CONSTANTS.methods.growth.viewer]'), meteor.indexOf('// The pay sheet (pay funnel)'))
  assert.match(method, /if \(!on\(\) \|\| !input/)
  assert.match(method, /if \(!VIEWER_ANONYMOUS_STEPS\.includes\(step\)\) return false/)
  assert.match(method, /if \(\(step === 'viewer-signup'\) !== \(user\?\.isAnonymous === false\)\) return false/)
  assert.match(meteor, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.viewer, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /viewer: 'growth\.viewer'/)
})

// ---- the page -------------------------------------------------------------------------------------------------------
test('the canvas mounts the card for someone who only views it, with the gates the card checks', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /^import ViewerCopyCard from '\.\.\/components\/ViewerCopyCard'$/m)
  const mount = canvas.slice(canvas.indexOf('<ViewerCopyCard'), canvas.indexOf('/>', canvas.indexOf('<ViewerCopyCard')))
  assert.match(mount, /key=\{`viewer-copy-\$\{id\}`\} shareId=\{id\}/, 'a fresh card per slate, under a key of its own (the keep card beside it has the same id)')
  assert.match(mount, /isPublic=\{slate\.current\?\.options\?\.isPublic === true\}/)
  assert.match(mount, /isOwner=\{Boolean\(viewer\.userId && viewer\.userId === \(nativeBoard\?\.userId \?\? slate\.current\?\.userId\)\)\}/)
  assert.match(mount, /sameTeam=\{Boolean\(viewer\.orgId && viewer\.orgId === slateOrgId\.current\)\}/)
  assert.match(mount, /editor=\{!grantedReadOnly\.current \|\| showTools\}/, 'granted read-only by the server, never someone editing')
  assert.match(mount, /commenter=\{Boolean\(accessLevel\.current\.isCommentOnly\)\}/)
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /const cloud = isCloudEdition\(Meteor\.settings\)/)
  assert.match(card, /accountKind\(\{ userId: Meteor\.userId\(\), loggingIn: Meteor\.loggingIn\(\), user: Meteor\.user\(\) \}\)/)
  assert.match(card, /viewerCardEligible\(\{ \.\.\.who, dismissed \}\)/)
  // the copy: one click, the server's slates.copy (a guest account first), then the copy opens as the guest's own slate
  assert.match(card, /await copySlate\(shareId, \{ name: viewerCopyName\(name\), tell: setGlobalMessage \}\)/, 'the copy, and what it says of notes that were left out')
  assert.match(card, /openMadeSlateEditing\(copied\)\s*\n\s*navigate\(`\/canvas\/\$\{copied\}`\)/)
  assert.match(read('web/app/imports/api/client/copySlate.js'), /if \(!Meteor\.user\(\)\) await createAnonymousUser\(\)/)
  // the funnel: shown, clicked by offer, dismissed, the copy (retried: a new guest's row may lag), pending for the sign-up
  assert.match(card, /reportViewer\('shown', surface\)/)
  // said only once it is on the screen: on a phone the dock hides it while another growth card is up
  assert.match(card, /if \(timer \|\| !card\.current\?\.getClientRects\(\)\.length\) return/)
  assert.match(card, /observer = new ResizeObserver\(seen\)/)
  assert.match(card, /reportViewer\('clicked', `\$\{from\}-copy`\)/)
  assert.match(card, /reportViewer\('clicked', `\$\{surface\}-start`\)/)
  assert.match(card, /reportViewer\('dismissed', surface\)/)
  assert.match(card, /reportViewer\('copy', from, \{ retryMs: 5000 \}\)/)
  assert.match(card, /keepPendingViewer\(from, 'copy'\)/)
  assert.match(card, /keepPendingViewer\(surface, 'start'\)/)
  // put away for good on this slate: Not now (the close button) or Escape
  assert.match(card, /dismissViewerCard\(shareId\)/)
  assert.match(card, /if \(event\.key === 'Escape'\) putAway\(\)/)
  // Start is a whole-page link, so the beacon reads its ref on load
  assert.match(card, /component="a" href=\{viewerStartHref\(surface\)\}/)
})

test('the copy is fun: a small burst from the button (a still note with reduced motion), loaded only then', () => {
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /import\('\.\.\/delight'\)\.then\(\(\{ celebrate, play \}\) => \{ play\('pop'\); celebrate\(\{ size: 'small', origin, reason: 'landed' \}\) \}\)/)
  assert.doesNotMatch(card, /^import .* from '\.\.\/delight'/m, 'the kit loads only when a copy is made')
  const kit = read('web/app/imports/ui/delight/index.js')
  assert.match(kit, /if \(prefersReducedMotion\(\)\) return stillSuccess\(reason\)/)
  assert.match(kit, /landed: '✓ Your board is ready'/)
  assert.match(card, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
})

test('the sign-up after: the saved account\'s page says it once, mounted with the slate nudges', () => {
  const paper = read('web/app/imports/ui/components/MainPaper.jsx')
  assert.match(paper, /^const ViewerCopySignup = lazyQuiet\(\(\) => import\('\.\/ViewerCopySignup'\)\)$/m)
  assert.match(paper, /<FoundUsCard \/>\s*<ViewerCopySignup \/>/)
  const signup = read('web/app/imports/ui/components/ViewerCopySignup.jsx')
  assert.match(signup, /isMember\(Meteor\.user\(\)\)/)
  assert.match(signup, /reportViewer\('signup', `\$\{pending\.surface\}-\$\{pending\.offer\}`, \{ retryMs: 5000 \}\)\.finally\(forgetPendingViewer\)/)
  const report = read('web/app/imports/ui/components/viewerCopyReport.js')
  assert.match(report, /growthOn\(Meteor\.settings\) \|\| privacySignal\(\) \|\| isStudentAccount/)
  assert.match(report, /uncountedBrowser\(\{ location: window\.location, remembered \}\)/)
})

test('390px: in the corner dock as the one growth card on a phone, full width less the margins, 44px buttons', () => {
  assert.equal(DOCK_ORDER.viewerCopy, 11)
  assert.ok(GROWTH_CARDS.includes('viewerCopy'))
  assert.deepEqual(visibleCards({ phone: true, cards: ['viewerCopy'] }), ['viewerCopy'])
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /<CornerDockItem order=\{DOCK_ORDER\.viewerCopy\} growth="viewerCopy"/)
  // the phone's width: 390 - 32 = 358px, inside the dock's own maxWidth (100vw - 32px)
  assert.match(card, /width: embedded \? 300 : phone \? 'calc\(100vw - 32px\)' : 320, maxWidth: 'min\(100%, calc\(100vw - 16px\)\)'/)
  assert.ok(390 - 32 <= 390 - 16 && 320 + 16 <= 390, 'the wide card fits a 390px window too')
  assert.match(card, /const big = \{ textTransform: 'none', fontWeight: 600, minHeight: 44/)
  // a BalancedCard (card-tokens.mjs): its close button a real target, inline on the title's first line
  assert.match(card, /<BalancedCard ref=\{card\} kind="viewer-copy"/)
  assert.ok(CARD.close >= 36, 'the close button is a real target')
  // the buttons stack (a grid), so neither label is cut at 390
  assert.match(card, /<Box sx=\{\{ display: 'grid', gap: 1/)
  // no press lands as it slides in; never printed
  assert.match(card, /pointerEvents: armed \? 'auto' : 'none'/)
  assert.match(card, /'@media print': \{ display: 'none' \}/)
  // the dock sits above the "Made with Slatebox" chip (its bottom at least 67px off the canvas's foot; the chip's top 40px)
  assert.match(read('web/app/imports/api/common/corner-dock.mjs'), /\+ 67px\)/)
})

test('in an embed both buttons open the whole tab, and the copy is made there', () => {
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /const target = embedded \? \{ target: '_top', rel: 'noopener' \} : \{\}/)
  assert.match(card, /component: 'a', href: viewerCopyHref\(shareId, surface\), \.\.\.target, onClick: embedCopy/)
  assert.match(card, /const from = viewerCopyAsked\(search\)/)
  assert.match(card, /if \(!from \|\| asked\.current \|\| embedded \|\| !canCopy \|\| !viewerCardEligible\(\{ \.\.\.who, dismissed: false \}\)\) return/)
  assert.match(card, /makeCopy\(from, \{ pressed: false \}\)/)
})
