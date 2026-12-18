// Shared-link sign-up (2026-12-13): people who open or join a slate someone shared.
// - The "Welcome to Slatebox! … OK" dialog is gone (canvas-welcome.mjs): it held the live room until OK, covered the
//   viewer card (armed under its backdrop), and on a phone was one of five layers. Now a line at the top (desktop) or
//   nothing (a phone: the view-mode banner says it), and the room is joined at once.
// - The growth cards wait while any dialog is open (dialog-open.mjs): never drawn, said or armed under a backdrop.
// - "Keep what you made here" (joiner-keep.mjs, JoinerKeepCard.jsx): after a change of theirs is saved (edit) or a minute
//   live beside someone with something done (live), never on arrival; Keep this slate, Start your own slate, Not now for
//   good on that slate. It replaces the slim "Keep in My slates · Dismiss" bar.
// - The funnel: joiner-card-shown, -clicked, -dismissed, joiner-kept, joiner-signup (growth.mjs JOINER_STEPS), and the
//   ref=shared-join links (the card's Start, the header's Try free) as their own source; the readout (live.joinerKeep).
// - The sharer's name is their profile name, never the email's local part.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import * as joiner from '../web/app/imports/api/common/joiner-keep.mjs'
import { DIALOG_SELECTOR, dialogOpen } from '../web/app/imports/api/common/dialog-open.mjs'
import { ARRIVAL_LINE_MS, arrivalLineShows, sharedWelcomeLine } from '../web/app/imports/api/common/canvas-welcome.mjs'
import { JOINER_ANONYMOUS_STEPS, JOINER_STEPS, JOINER_STEP_LABELS, SIDE_STEPS, STEPS, joinerStepKind, sourceFromLocation } from '../web/app/imports/api/common/growth.mjs'
import { DOCK_ORDER, GROWTH_CARDS, visibleCards } from '../web/app/imports/api/common/corner-dock.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { joinerReadout } from '../web/app/server/growth/joiner-readout.mjs'
import { CARD } from '../web/app/imports/api/common/card-tokens.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-13T12:00:00Z')
const DAY = 86_400_000
function storage() {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map }
}

// ---- the welcome is not a dialog ------------------------------------------------------------------------------------
test('the shared-slate welcome never blocks: no confirm dialog, nothing awaited before the live room', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.doesNotMatch(canvas, /Welcome to Slatebox!/, 'the dialog\'s title is gone')
  // the welcome gate sets a line and goes on: the next thing is the room's details (userBaseData), with no await between
  const at = canvas.indexOf('setArrival({ key: id, line: sharedWelcomeLine(')
  assert.ok(at > 0, 'the line is set where the dialog was')
  const gateStart = canvas.lastIndexOf('if (!resuming && !slateBase.creative', at)
  const room = canvas.indexOf('const userBaseData = {', at)
  assert.ok(gateStart > 0 && room > at)
  assert.doesNotMatch(canvas.slice(gateStart, room), /await |confirmService/, 'nothing between the welcome and the room join waits')
  // drawn as a line at the top (role status, gone by itself), on a desktop only; once per visitor still
  assert.match(canvas, /\{arrival\?\.key === id && !asEmbed && <SharedArrivalLine key=\{id\} line=\{arrival\.line\} onDone=\{\(\) => setArrival\(null\)\} \/>\}/)
  assert.match(canvas.slice(gateStart, at), /arrivalLineShows\(\{ phone: onPhoneRef\.current \}\) &&\s*\n\s*welcomeDue\(/)
  const line = read('web/app/imports/ui/components/SharedArrivalLine.jsx')
  assert.match(line, /role="status" aria-live="polite" data-shared-arrival=""/)
  assert.match(line, /setTimeout\(\(\) => onDone\?\.\(\), ARRIVAL_LINE_MS\)/)
  assert.doesNotMatch(line, /<Dialog|Backdrop|Modal/)
  assert.match(line, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
  assert.equal(ARRIVAL_LINE_MS, 6000)
})

test('on a phone no welcome at all (the banner says it: one layer); on a desktop the line, with a real name only', () => {
  assert.equal(arrivalLineShows({ phone: true }), false)
  assert.equal(arrivalLineShows({ phone: false }), true)
  assert.equal(arrivalLineShows(), true)
  assert.equal(sharedWelcomeLine({ verb: 'read-only', owner: 'Mara Ruiz' }), 'You can view this slate, shared by Mara Ruiz.')
  assert.equal(sharedWelcomeLine({ verb: 'full', owner: '' }), 'You can edit this slate.')
})

// Restated (shared-link leftovers, 2026-12-14): getSharerName still names nobody for a guest; the guest sharer's name on
// the slate comes after it (sharer-name.mjs, scripts/shared-link-leftovers.test.mjs).
test('the sharer\'s name is their profile name, never the email\'s local part; getSharerName names no guest', () => {
  const users = read('web/app/server/methods/users.js')
  const fn = users.slice(users.indexOf('export async function getSharerName'), users.indexOf('// Names an account.'))
  assert.match(fn, /fields: \{ isAnonymous: 1, profile: 1 \}/, 'never reads the email')
  assert.doesNotMatch(fn, /emails/)
  assert.match(fn, /if \(!user \|\| user\.isAnonymous\) return ''/)
  const orgs = read('web/app/server/methods/organizations.js')
  assert.match(orgs, /const slateOwner = await getSharerName\(slate\.userId\)/)
  assert.doesNotMatch(orgs, /getUserName\(slate\.userId\)/)
})

// ---- the cards wait while a dialog is open -------------------------------------------------------------------------
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)

test('a dialog open: a MUI dialog, or anything modal; a closed kept-mounted one, a popover or a menu is not', () => {
  const doc = (html) => new JSDOM(`<!doctype html><body>${html}</body>`).window.document
  assert.equal(dialogOpen(doc('<div id="root"></div>')), false)
  assert.equal(dialogOpen(doc('<div class="MuiDialog-root MuiModal-root"><div class="MuiDialog-container"></div></div>')), true, 'the confirm dialog')
  assert.equal(dialogOpen(doc('<div role="dialog" aria-modal="true"></div>')), true)
  assert.equal(dialogOpen(doc('<div role="alertdialog"></div>')), true)
  assert.equal(dialogOpen(doc('<div class="MuiDialog-root" aria-hidden="true"></div>')), false, 'closed, kept mounted')
  assert.equal(dialogOpen(doc('<div aria-hidden="true"><div class="MuiDialog-root"></div></div>')), false)
  assert.equal(dialogOpen(doc('<div class="MuiPopover-root MuiModal-root"><div role="dialog"></div></div>')), false, 'the people popover')
  assert.equal(dialogOpen(doc('<div class="MuiMenu-root MuiModal-root" role="presentation"></div>')), false, 'a menu')
  assert.equal(dialogOpen(null), false)
  assert.equal(dialogOpen({ querySelectorAll() { throw new Error('x') } }), false)
  assert.match(DIALOG_SELECTOR, /\.MuiDialog-root/)
})

test('the viewer, save and joiner cards each wait while a dialog is open', () => {
  const viewerCard = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(viewerCard, /const dialogUp = useDialogOpen\(eligible && engaged\)\n\s*const showing = eligible && engaged && !dialogUp/)
  // the shown report and the arming run only once showing (so never under a backdrop)
  assert.match(viewerCard, /useEffect\(\(\) => \{\n\s*if \(!showing\) return undefined/)
  const save = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(save, /const loaded = .*\n.*\n\s*const dialogUp = useDialogOpen\(guest && loaded\)/, 'watched on a guest\'s slate only')
  assert.match(save, /const covered = .*\|\| dialogUp$/m)
  assert.match(save, /if \(!guest \|\| !loaded \|\| covered\) return null/)
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  assert.match(card, /const dialogUp = useDialogOpen\(Boolean\(eligible && moment\)\)\n\s*const showing = Boolean\(eligible && moment && !dialogUp\)/)
  assert.match(card, /if \(!showing\) return null/)
  const hook = read('web/app/imports/ui/common/useDialogOpen.js')
  assert.match(hook, /observer\.observe\(document\.body, \{ childList: true \}\)/, 'never the whole canvas subtree')
  assert.match(hook, /return watching && open/)
})

// ---- the joiner card: gating ----------------------------------------------------------------------------------------
const joinerHere = { cloud: true, account: 'none', loaded: true, editor: true }

test('the joiner card is for someone with no saved account who may edit someone else\'s slate', () => {
  assert.equal(joiner.joinerCardEligible(joinerHere), true)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, account: 'guest' }), true, 'a guest account')
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, account: 'member' }), false, 'a member saved already')
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, account: 'loading' }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, editor: false }), false, 'a viewer gets the viewer card instead')
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, isOwner: true }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, sameTeam: true }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, cloud: false }), false, 'self-hosted')
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, loaded: false }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, overlay: true }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, embedded: true }), false)
  assert.equal(joiner.joinerCardEligible({ ...joinerHere, dismissed: true }), false, 'put away on this slate')
  assert.equal(joiner.joinerCardEligible(), false)
})

test('after real participation, never on arrival: a change saved and a pause, or a minute live with something done', () => {
  // arrival: nothing, however long they look
  assert.equal(joiner.joinerMoment({}), null)
  assert.equal(joiner.joinerMoment({ liveMs: 0, interactions: 5 }), null)
  // edit: their change saved, then JOINER_QUIET_MS since the last one (promptly, but never under the hand)
  assert.equal(joiner.JOINER_QUIET_MS, 2000)
  assert.equal(joiner.joinerMoment({ edits: 1, saved: true, sinceEditMs: 1999 }), null)
  assert.equal(joiner.joinerMoment({ edits: 1, saved: true, sinceEditMs: 2000 }), 'edit')
  assert.equal(joiner.joinerMoment({ edits: 1, saved: false, sinceEditMs: 9000 }), null, 'not before the server has it')
  // live: a minute beside someone, and something of their own done (watching alone is the viewer card's)
  assert.equal(joiner.JOINER_LIVE_MS, 60_000)
  assert.equal(joiner.joinerMoment({ liveMs: 59_999, interactions: 3 }), null)
  assert.equal(joiner.joinerMoment({ liveMs: 60_000, interactions: 0 }), null, 'present but idle: not participation')
  assert.equal(joiner.joinerMoment({ liveMs: 60_000, interactions: 1 }), 'live')
  // an edit wins when both have come
  assert.equal(joiner.joinerMoment({ edits: 2, saved: true, sinceEditMs: 5000, liveMs: 90_000, interactions: 2 }), 'edit')
})

test('mid-keep and kept, the card stays through the sign-in (loading, then the new guest); a member or Not now ends it', () => {
  assert.equal(joiner.joinerCardStays({ status: 'keeping', account: 'loading' }), true, 'the keep sign-in under way')
  assert.equal(joiner.joinerCardStays({ status: 'keeping', account: 'none' }), true)
  assert.equal(joiner.joinerCardStays({ status: 'kept', account: 'loading' }), true, 'the guest flag not arrived yet')
  assert.equal(joiner.joinerCardStays({ status: 'kept', account: 'guest' }), true)
  assert.equal(joiner.joinerCardStays({ status: 'kept', account: 'member' }), false, 'saved: it goes')
  assert.equal(joiner.joinerCardStays({ status: 'kept', account: 'none' }), false, 'signed out again')
  assert.equal(joiner.joinerCardStays({ status: 'kept', account: 'guest', dismissed: true }), false)
  assert.equal(joiner.joinerCardStays({ status: 'ready', account: 'loading' }), false, 'nothing kept: eligibility decides')
  assert.equal(joiner.joinerCardStays({ status: 'gone', account: 'guest' }), false)
  assert.equal(joiner.joinerCardStays(), false)
})

test('what it offers: Keep this slate only where the server lets this visitor keep it; Start always', () => {
  assert.deepEqual(joiner.joinerOffers({ canKeep: true }), ['keep', 'start'])
  assert.deepEqual(joiner.joinerOffers({ canKeep: false }), ['start'])
  assert.deepEqual(joiner.joinerOffers(), ['start'])
  assert.equal(joiner.joinerStartHref('edit'), '/new?ref=shared-join&from=edit')
  assert.equal(joiner.joinerStartHref('live'), '/new?ref=shared-join&from=live')
  assert.equal(joiner.joinerStartHref('header'), '/new?ref=shared-join&from=header')
  assert.equal(joiner.joinerStartHref('mars'), '/new?ref=shared-join&from=edit')
})

test('Not now is for good on that slate (local storage), and only that slate', () => {
  const store = storage()
  assert.equal(joiner.joinerDismissed('abc', store), false)
  joiner.dismissJoinerCard('abc', { storage: store, now: T0 })
  assert.equal(joiner.joinerDismissed('abc', store), true)
  assert.equal(store.getItem(joiner.joinerDismissKey('abc')), '2026-12-13')
  assert.equal(joiner.joinerDismissed('xyz', store), false, 'another slate still asks')
  assert.equal(joiner.joinerDismissed('', store), false)
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.doesNotThrow(() => joiner.dismissJoinerCard('abc', { storage: blocked }))
  assert.equal(joiner.joinerDismissed('abc', blocked), false)
  // the card reads it on mount and writes it on Not now and Escape; a dismissed card is never eligible
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  assert.match(card, /useState\(\(\) => joinerDismissed\(shareId\)\)/)
  assert.match(card, /dismissJoinerCard\(shareId\)\n\s*setDismissed\(true\)/)
  assert.match(read('web/app/imports/ui/components/JoinerKeepView.jsx'), /if \(event\.key === 'Escape'\) onDismiss\?\.\(\)/)
})

test('a keep or Start is kept for the sign-up after, while fresh', () => {
  const value = joiner.pendingJoiner('live', 'keep', T0)
  assert.deepEqual(joiner.readPendingJoiner(value, T0 + DAY), { moment: 'live', offer: 'keep', at: T0 })
  assert.equal(joiner.readPendingJoiner(value, T0 + 31 * DAY), null, 'stale')
  assert.equal(joiner.readPendingJoiner(value, T0 - 1), null, 'from the future')
  assert.equal(joiner.readPendingJoiner('{nope', T0), null)
  assert.equal(joiner.readPendingJoiner(JSON.stringify({ moment: 'moon', offer: 'keep', at: T0 }), T0), null)
  assert.deepEqual(JSON.parse(joiner.pendingJoiner('x', 'y', 5)), { moment: 'edit', offer: 'start', at: 5 })
})

test('the words: short, plain, true; "agent" never "AI"; US spelling', () => {
  const words = Object.values(joiner.JOINER_WORDS).join(' ')
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /colour|organis|favourite|behaviour/i)
  assert.equal(joiner.JOINER_WORDS.title, 'Keep what you made here')
  assert.equal(joiner.JOINER_WORDS.keep, 'Keep this slate')
  assert.equal(joiner.JOINER_WORDS.start, 'Start your own slate')
  for (const line of Object.values(joiner.JOINER_WORDS)) assert.ok(line.length <= 90, line)
})

// ---- the canvas wiring ----------------------------------------------------------------------------------------------
test('the canvas: the joiner card replaces the Keep bar; a saved change of theirs is said to it', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.doesNotMatch(canvas, /KeepNativeSlate/, 'the slim bar is gone')
  assert.match(canvas, /^import JoinerKeepCard, \{ markJoinerEdit \} from '\.\.\/components\/JoinerKeepCard'$/m)
  const mount = canvas.slice(canvas.indexOf('<JoinerKeepCard'), canvas.indexOf('/>', canvas.indexOf('<JoinerKeepCard')))
  assert.match(mount, /key=\{`joiner-keep-\$\{id\}`\} shareId=\{id\}/, 'a fresh card per slate, under a key of its own')
  assert.match(mount, /keep=\{keepOffer\?\.key === id \? keepOffer : null\}/)
  assert.match(mount, /isOwner=\{Boolean\(viewer\.userId && viewer\.userId === \(nativeBoard\?\.userId \?\? slate\.current\?\.userId\)\)\}/)
  assert.match(mount, /editor=\{!grantedReadOnly\.current && !accessLevel\.current\.isCommentOnly\}/)
  // after the server has the change (saveSlateLite resolved), never before
  assert.match(canvas, /if \(result\?\.canKeep\) setKeepOffer\(.*\)\n\s*\/\/ .*\n\s*if \(edit\) markJoinerEdit\(id, edit\.type\)/)
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  // a member is never told; a person's own edit only
  assert.match(card, /if \(!shareId \|\| !isPersonEdit\(type\)\) return/)
  assert.match(card, /if \(Meteor\.userId\(\) && user\?\.isAnonymous !== true\) return/)
  // live: someone else on the slate (the relay's presence), the page visible
  assert.match(card, /if \(document\.visibilityState === 'visible' && othersNow\.current > 0\) liveMs \+= now - last/)
  // the keep is the server's keepNativeEdit sign-in, as the bar's was, then the save-your-work dialog
  assert.match(card, /methodArguments: \[\{ keepNativeEdit: \{ key: shareId, proof: keep\.proof \} \}\]/)
  assert.match(card, /saveYourWork\(\{ message: JOINER_WORDS\.saveMessage, returnAfterSave: true \}\)/)
  // mid-keep and kept it stays (the sign-in reads 'loading' for a moment); once saved (a member), the kept card goes
  assert.match(card, /\|\| joinerCardStays\(\{ status, account, dismissed \}\)/)
})

test('the keep is fun: a small burst from the button, a still note with reduced motion, loaded only then', () => {
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  assert.match(card, /import\('\.\.\/delight'\)\.then\(\(\{ celebrate, play \}\) => \{ play\('pop'\); celebrate\(\{ size: 'small', origin, reason: 'kept' \}\) \}\)/)
  assert.doesNotMatch(card, /^import .* from '\.\.\/delight'/m)
  const kit = read('web/app/imports/ui/delight/index.js')
  assert.match(kit, /if \(prefersReducedMotion\(\)\) return stillSuccess\(reason\)/)
  assert.match(kit, /kept: '✓ Saved to My slates'/)
  assert.match(read('web/app/imports/ui/components/JoinerKeepView.jsx'), /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
})

test('390px: in the corner dock, after the save card and before the others on a phone; full width less margins, 44px buttons', () => {
  assert.ok(GROWTH_CARDS.indexOf('joinerKeep') === GROWTH_CARDS.indexOf('guestSave') + 1)
  assert.deepEqual(visibleCards({ phone: true, cards: ['viewerCopy', 'teammate', 'joinerKeep'] }), ['joinerKeep'])
  assert.ok(Number.isInteger(DOCK_ORDER.joinerKeep))
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  assert.match(card, /<CornerDockItem order=\{DOCK_ORDER\.joinerKeep\} growth="joinerKeep"/)
  const view = read('web/app/imports/ui/components/JoinerKeepView.jsx')
  assert.match(view, /width: phone \? 'calc\(100vw - 32px\)' : 320, maxWidth: 'min\(100%, calc\(100vw - 16px\)\)'/)
  assert.match(view, /const big = \{ textTransform: 'none', fontWeight: 600, minHeight: 44/)
  // a BalancedCard (card-tokens.mjs): its close button a real target, inline on the title's first line
  assert.match(view, /<BalancedCard ref=\{cardRef\} kind="joiner-keep"/)
  assert.ok(CARD.close >= 36, 'the close button is a real target')
  assert.match(view, /<Box sx=\{\{ display: 'grid', gap: 1, width: '100%' \}\}>/, 'the buttons stack, so no label is cut at 390')
  assert.match(view, /pointerEvents: armed \? 'auto' : 'none'/)
  assert.match(view, /'@media print': \{ display: 'none' \}/)
})

test('the header: Try free next to Sign in for someone with no account (a whole-page link, ref=shared-join&from=header)', () => {
  const bar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /\{!user && !narrow && <Button className="sb-try-free" variant="contained" color="primary" disableElevation component="a" href=\{joinerStartHref\('header'\)\}/)
  assert.ok(bar.indexOf('sb-try-free') < bar.indexOf(">Sign in</Button>"), 'beside Sign in')
})

// ---- the funnel -----------------------------------------------------------------------------------------------------
test('the joiner steps sit beside the funnel, each labeled, with known kinds only', () => {
  for (const step of JOINER_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.ok(JOINER_STEP_LABELS[step], step)
  }
  assert.deepEqual(JOINER_ANONYMOUS_STEPS, ['joiner-card-shown', 'joiner-card-clicked', 'joiner-card-dismissed'])
  assert.equal(joinerStepKind('joiner-card-shown', 'edit'), 'edit')
  assert.equal(joinerStepKind('joiner-card-shown', 'edit-keep'), null)
  assert.equal(joinerStepKind('joiner-card-clicked', 'live-start'), 'live-start')
  assert.equal(joinerStepKind('joiner-card-clicked', 'live'), null, 'a click names its offer')
  assert.equal(joinerStepKind('joiner-card-clicked', 'live-copy'), null)
  assert.equal(joinerStepKind('joiner-kept', 'edit'), 'edit')
  assert.equal(joinerStepKind('joiner-signup', 'edit-keep'), 'edit-keep')
  assert.equal(joinerStepKind('joiner-signup', 'header-keep'), null, 'the header is a link source, not a card moment')
  assert.equal(joinerStepKind('viewer-card-shown', 'edit'), null)
  assert.equal(joinerStepKind('joiner-card-shown', { toString: () => 'edit' }), null)
})

test('the shared-join links are their own source, the place pressed their campaign', () => {
  assert.deepEqual(sourceFromLocation({ search: '?ref=shared-join&from=header', path: '/new' }), { source: 'shared-join', campaign: 'header', tagged: true })
  assert.deepEqual(sourceFromLocation({ search: '?ref=shared-join&from=edit', path: '/new' }), { source: 'shared-join', campaign: 'edit', tagged: true })
  assert.deepEqual(sourceFromLocation({ search: '?ref=shared-join&from=live', path: '/new' }), { source: 'shared-join', campaign: 'live', tagged: true })
  assert.deepEqual(sourceFromLocation({ search: '?ref=shared-join&from=mars', path: '/new' }), { source: 'shared-join', campaign: null, tagged: true })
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
  if (want && typeof want === 'object' && '$ne' in want) return have !== want.$ne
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

test('an account\'s joiner steps count once per step and kind, under the account\'s own source', async () => {
  const { growth, stores } = funnel()
  await stores.people.insertOne({ _id: 'g1', source: 'shared-link', campaign: null })
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-card-shown', kind: 'edit' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-card-shown', kind: 'edit' }), false, 'once')
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-card-clicked', kind: 'edit-keep' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-kept', kind: 'edit' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-signup', kind: 'edit-keep' }), true)
  assert.equal(await growth.step({ userId: 'g1', step: 'joiner-card-clicked', kind: 'edit' }), false, 'a click without its offer')
  assert.equal(await growth.step({ userId: 'nobody', step: 'joiner-card-shown', kind: 'live' }), false)
  assert.deepEqual(counts(stores).map(({ step, kind, source, n }) => [step, kind, source, n]), [
    ['joiner-card-shown', 'edit', 'shared-link', 1],
    ['joiner-card-clicked', 'edit-keep', 'shared-link', 1],
    ['joiner-kept', 'edit', 'shared-link', 1],
    ['joiner-signup', 'edit-keep', 'shared-link', 1],
  ])
})

test('a joiner sign-up is a new account\'s, never an old account signed in again', async () => {
  const { growth, stores } = funnel()
  await stores.people.insertOne({ _id: 'longago', source: 'shared-link', campaign: null, steps: { signup: '2026-09-01' } })
  await stores.people.insertOne({ _id: 'fresh', source: 'shared-link', campaign: null, steps: { signup: '2026-12-13' } })
  assert.equal(await growth.step({ userId: 'longago', step: 'joiner-signup', kind: 'live-start' }), false)
  assert.equal(await growth.step({ userId: 'fresh', step: 'joiner-signup', kind: 'live-start' }), true)
  assert.equal(await growth.step({ userId: 'longago', step: 'joiner-card-shown', kind: 'live' }), true, 'the card\'s own steps are not held to it')
})

test('a visitor with no account: shown, clicked and dismissed by the day; kept or a sign-up needs an account', async () => {
  const { growth, stores } = funnel()
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-shown', kind: 'edit', source: 'shared-link' }), true)
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-shown', kind: 'edit', source: 'shared-link' }), true, 'by the day')
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-clicked', kind: 'edit-start', source: 'shared-link' }), true)
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-dismissed', kind: 'live', source: 'shared-link' }), true)
  assert.equal(await growth.anonymousStep({ step: 'joiner-kept', kind: 'edit', source: 'shared-link' }), false)
  assert.equal(await growth.anonymousStep({ step: 'joiner-signup', kind: 'edit-keep', source: 'shared-link' }), false)
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-shown', kind: 'edit-keep', source: 'shared-link' }), false, 'an unknown kind')
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-shown', kind: 'edit', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }), false)
  assert.equal(await growth.anonymousStep({ step: 'joiner-card-shown', kind: 'edit', headers: { dnt: '1' } }), false)
  const shown = counts(stores).find((row) => row.step === 'joiner-card-shown')
  assert.deepEqual(shown, { step: 'joiner-card-shown', kind: 'edit', source: 'shared-link', campaign: null, n: 2 })
})

test('the readout (admin.growth live.joinerKeep): the card by moment, and the shared-join links\' arrivals by place', () => {
  const today = '2026-12-13'
  const rows = [
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-card-shown', kind: 'edit', n: 4 },
    { day: today, source: 'direct', campaign: null, step: 'joiner-card-shown', kind: 'live', n: 1 },
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-card-clicked', kind: 'edit-keep', n: 2 },
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-card-clicked', kind: 'live-start', n: 1 },
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-card-dismissed', kind: 'edit', n: 1 },
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-kept', kind: 'edit', n: 2 },
    { day: '2026-12-10', source: 'shared-link', campaign: null, step: 'joiner-signup', kind: 'edit-keep', n: 1 },
    { day: today, source: 'shared-join', campaign: 'header', step: 'landing', n: 3 },
    { day: today, source: 'shared-join', campaign: 'live', step: 'landing', n: 1 },
    { day: today, source: 'shared-join', campaign: 'header', step: 'signup', n: 1 },
    { day: today, source: 'viewer-copy', campaign: 'share', step: 'landing', n: 9 },
    { day: today, source: 'shared-link', campaign: null, step: 'joiner-card-shown', kind: 'bogus', n: 50 },
    { day: '2026-11-01', source: 'shared-link', campaign: null, step: 'joiner-card-shown', kind: 'edit', n: 99 },
  ]
  const { today: day, week } = joinerReadout(rows, { now: T0 })
  assert.equal(day.shown, 5)
  assert.equal(day.keepClicked, 2)
  assert.equal(day.startClicked, 1)
  assert.equal(day.dismissed, 1)
  assert.equal(day.kept, 2)
  assert.equal(day.signups, 0)
  assert.equal(week.signups, 1)
  assert.deepEqual(day.byMoment.edit, { shown: 4, keepClicked: 2, startClicked: 0, dismissed: 1, kept: 2, signups: 0 })
  assert.deepEqual(day.arrivals, { landing: 4, visit: 0, slate: 0, signup: 1, byFrom: { header: { landing: 3, visit: 0, slate: 0, signup: 1 }, live: { landing: 1, visit: 0, slate: 0, signup: 0 } } })
  assert.equal(week.shown, 5, 'a row past the week is left out')
  assert.match(read('web/app/server/growth/meteor.js'), /live\.joinerKeep = joinerReadout\(rows, \{ now \}\)/)
})

// r5 walk: a sign-up after the shared slate header's Try free was counted only when the browser had no earlier source
// (first touch wins), so launch-watch could not count it. Try free now keeps a pending Start (moment header), and the
// saved account's page reports joiner-signup 'header-start' under whatever source the account has.
test('Try free in the shared slate header: a pending Start kept, the sign-up after counted as header-start, read out under header', async () => {
  const kept = new Map()
  const storage = { setItem: (k, v) => kept.set(k, v), getItem: (k) => kept.get(k) ?? null }
  joiner.rememberHeaderStart({ storage, now: T0 })
  assert.deepEqual(joiner.readPendingJoiner(kept.get(joiner.JOINER_PENDING_KEY), T0 + DAY), { moment: 'header', offer: 'start', at: T0 })
  // a keep is never the header's
  assert.equal(joiner.readPendingJoiner(JSON.stringify({ moment: 'header', offer: 'keep', at: T0 }), T0), null)
  assert.deepEqual(JSON.parse(joiner.pendingJoiner('header', 'keep', 5)), { moment: 'edit', offer: 'keep', at: 5 })
  // private mode: nothing thrown
  joiner.rememberHeaderStart({ storage: { setItem() { throw new Error('quota') } }, now: T0 })
  // the kind the sign-up reports (ViewerCopySignup: `${pending.moment}-${pending.offer}`) is a known one
  assert.equal(joinerStepKind('joiner-signup', 'header-start'), 'header-start')
  assert.equal(joinerStepKind('joiner-card-clicked', 'header-start'), null, 'the header has no card to press')
  assert.equal(joinerStepKind('joiner-card-shown', 'header'), null)
  // counted once for a new account, under its own source (here: it came in on a shared link with no ref)
  const { growth, stores } = funnel()
  await stores.people.insertOne({ _id: 'new', source: 'shared-link', campaign: null, steps: { signup: '2026-12-13' } })
  assert.equal(await growth.step({ userId: 'new', step: 'joiner-signup', kind: 'header-start' }), true)
  assert.equal(await growth.step({ userId: 'new', step: 'joiner-signup', kind: 'header-start' }), false, 'once')
  assert.deepEqual(counts(stores), [{ step: 'joiner-signup', kind: 'header-start', source: 'shared-link', campaign: null, n: 1 }])
  const rows = counts(stores).map((row) => ({ ...row, day: '2026-12-13' }))
  const { today } = joinerReadout(rows, { now: T0 })
  assert.equal(today.signups, 1)
  assert.deepEqual(today.byMoment.header, { shown: 0, keepClicked: 0, startClicked: 0, dismissed: 0, kept: 0, signups: 1 })
  // the header's link keeps it when pressed
  const bar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /href=\{joinerStartHref\('header'\)\}\s*onClick=\{\(\) => rememberHeaderStart\(\)\} data-try-free="">Try free<\/Button>/)
  // and the saved account's page reads that pending value into the report
  assert.match(read('web/app/imports/ui/components/ViewerCopySignup.jsx'), /reportJoiner\('signup', `\$\{pending\.moment\}-\$\{pending\.offer\}`/)
})

test('growth.joiner: a guest\'s or visitor\'s card; kept needs the guest account; a sign-up only a saved account', () => {
  const meteor = read('web/app/server/growth/meteor.js')
  const method = meteor.slice(meteor.indexOf('async [CONSTANTS.methods.growth.joiner]'), meteor.indexOf('// The pay sheet (pay funnel)'))
  assert.match(method, /if \(!on\(\) \|\| !input/)
  assert.match(method, /if \(!JOINER_ANONYMOUS_STEPS\.includes\(step\)\) return false/)
  assert.match(method, /if \(\(step === 'joiner-signup'\) !== \(user\?\.isAnonymous === false\)\) return false/)
  assert.match(meteor, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.joiner, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /joiner: 'growth\.joiner'/)
})

test('the card reports each moment: shown once on screen, pressed by offer, put away, kept; the sign-up after', () => {
  const card = read('web/app/imports/ui/components/JoinerKeepCard.jsx')
  assert.match(card, /reportJoiner\('shown', moment\)/)
  assert.match(card, /if \(timer \|\| !card\.current\?\.getClientRects\(\)\.length\) return/)
  assert.match(card, /reportJoiner\('clicked', `\$\{moment\}-keep`\)/)
  assert.match(card, /reportJoiner\('clicked', `\$\{moment\}-start`\)/)
  assert.match(card, /reportJoiner\('dismissed', moment\)/)
  assert.match(card, /reportJoiner\('kept', moment, \{ retryMs: 5000 \}\)/)
  assert.match(card, /keepPendingJoiner\(moment, 'keep'\)/)
  assert.match(card, /keepPendingJoiner\(moment, 'start'\)/)
  const signup = read('web/app/imports/ui/components/ViewerCopySignup.jsx')
  assert.match(signup, /reportJoiner\('signup', `\$\{pending\.moment\}-\$\{pending\.offer\}`, \{ retryMs: 5000 \}\)\.finally\(forgetPendingJoiner\)/)
  const report = read('web/app/imports/ui/components/joinerReport.js')
  assert.match(report, /growthOn\(Meteor\.settings\) \|\| privacySignal\(\) \|\| isStudentAccount/)
  assert.match(report, /uncountedBrowser\(\{ location: window\.location, remembered \}\)/)
})
