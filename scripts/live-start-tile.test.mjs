// "Turn a call into a slate" on the start page (/new), growth tick 37: someone with a call coming up opens a new slate
// with Listen to a call opened on it. The tile shows only where that slate offers something that works (listening now,
// or the free try that signing up or confirming opens), never the paid notice, never on a small screen, never where
// listening is off; its words name no price and make no claim about starting from inside Zoom; the new slate's ask is
// used once and only briefly; and a start from it is counted as entry new-tile.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-start-tile.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startTileState, nextSlateAskAction, listenButtonState } from '../enterprise/client/live/live-ui-model.mjs'
import { askOnNextSlate, nextSlateAskWaiting, takeNextSlateAsk, NEXT_SLATE_ASK_MS } from '../enterprise/client/live/live-context.js'
import { START_TILE_WORDS, liveWords } from '../enterprise/common/live/words.mjs'
import { LIVE_START_ENTRIES, liveStartKind, readLiveStartKind } from '../web/app/imports/api/common/growth.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'

const C = liveWords({ cloud: true })
const TRY = 10
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const tile = (over) => startTileState({ cloud: true, signedIn: true, wide: true, ...over })

test('the tile: shown where the new slate can listen, with the minutes left on Cloud', () => {
  assert.deepEqual(tile({ status: { available: true, plan: 'try', minutesLeft: TRY, tryMinutes: TRY } }),
    { show: true, title: 'Turn a call into a slate', lines: [START_TILE_WORDS.line, 'Free try: 10 listening minutes left.'] })
  assert.deepEqual(tile({ status: { available: true, plan: 'pro', minutesLeft: 240, minutesPerMonth: 300 } }).lines, [START_TILE_WORDS.line, C.allowanceLeft(240)])
  // a self-hosted server counts no minutes: the line alone
  assert.deepEqual(startTileState({ status: { available: true, plan: 'self-host', minutesLeft: null }, cloud: false, signedIn: true, wide: true }).lines, [START_TILE_WORDS.line])
})

test('the tile: a guest or an unconfirmed account is offered the free try, then Pro and Business, in the gate\'s own words', () => {
  const guest = tile({ status: { available: false, code: 'needs-account', tryMinutes: TRY } })
  assert.equal(guest.show, true)
  assert.equal(guest.lines[1], C.tryOffer(TRY))
  assert.match(guest.lines[1], /Pro and Business/)
  assert.equal(tile({ status: { available: false, code: 'needs-confirmed-email', tryMinutes: TRY } }).lines[1], C.tryConfirm(TRY))
  // the slate it opens then shows that same notice (listenButtonState's gate), so the click keeps its word
  assert.equal(listenButtonState({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: true, canEdit: true }).kind, 'gate')
})

test('the tile: a first visit on Cloud (no account until a click) says what signing up opens, without a number', () => {
  const first = startTileState({ status: null, cloud: true, signedIn: false, wide: true })
  assert.deepEqual(first.lines, [START_TILE_WORDS.line, START_TILE_WORDS.signUpLine])
  assert.doesNotMatch(first.lines.join(' '), /\d/)
  assert.deepEqual(startTileState({ status: null, cloud: false, signedIn: false, wide: true }), { show: false }, 'a self-hosted server: never before an account')
})

test('the tile: hidden where it would lead to nothing, or only to the paid notice (calm)', () => {
  const hidden = { show: false }
  assert.deepEqual(tile({ status: null }), hidden, 'while live.status loads')
  assert.deepEqual(tile({ wide: false, status: { available: true, plan: 'try', minutesLeft: TRY } }), hidden, 'a small screen: Listen to a call is desktop only')
  assert.deepEqual(startTileState({ cloud: true, signedIn: false, wide: false }), hidden)
  for (const status of [
    { available: false, code: 'turned-off' },
    { available: false, code: 'student' },
    { available: false, code: 'needs-plan', gate: { manager: false, onTeam: false, proOnSale: true } },
    { available: false, code: 'allowance-used', plan: 'try', gate: { manager: false, onTeam: false, proOnSale: true } },
    { available: false, code: 'allowance-used', plan: 'pro' },
    { available: false, code: 'needs-account' },
    { available: false, code: 'needs-account', tryMinutes: 0 },
    { available: false, code: 'no-provider' },
    { available: false, code: 'held' },
  ]) assert.deepEqual(tile({ status }), hidden, JSON.stringify(status))
  // the try is Cloud's only
  assert.deepEqual(startTileState({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: false, signedIn: true, wide: true }), hidden)
})

test('the tile\'s words: no price, no plan amount, no claim that Slatebox starts from inside Zoom, agent not AI', () => {
  const words = Object.values(START_TILE_WORDS).join(' ')
  assert.doesNotMatch(words, /\$|€|£|\bper month\b|\/mo\b|\bAI\b|Zoom/)
  assert.match(START_TILE_WORDS.line, /agent/)
})

test('the new slate\'s ask: opens the dialog or the notice once, never a dead control, and only briefly', () => {
  assert.equal(nextSlateAskAction({ kind: 'button' }), 'dialog')
  assert.equal(nextSlateAskAction({ kind: 'gate', gate: {} }), 'gate')
  assert.equal(nextSlateAskAction({ kind: 'hidden' }), 'none')
  assert.equal(nextSlateAskAction(null), 'none')

  const t0 = 1_000_000
  assert.equal(takeNextSlateAsk(t0), null, 'nothing asked')
  askOnNextSlate('new-tile', t0)
  assert.equal(nextSlateAskWaiting(t0 + 1000), true)
  assert.deepEqual(takeNextSlateAsk(t0 + 1000), { entry: 'new-tile', source: null })
  assert.equal(nextSlateAskWaiting(t0 + 1000), false, 'used up')
  assert.equal(takeNextSlateAsk(t0 + 2000), null, 'a later slate never opens it')
  askOnNextSlate('new-tile', t0)
  assert.equal(nextSlateAskWaiting(t0 + NEXT_SLATE_ASK_MS + 1), false)
  assert.equal(takeNextSlateAsk(t0 + NEXT_SLATE_ASK_MS + 1), null, 'too old: dropped')
  // Live's link (growth tick 46) asks the same way, with Zoom as its source when the link said so; nothing else is a source
  askOnNextSlate('link', t0, 'zoom')
  assert.deepEqual(takeNextSlateAsk(t0 + 1000), { entry: 'link', source: 'zoom' })
  askOnNextSlate('link', t0, 'tab')
  assert.deepEqual(takeNextSlateAsk(t0 + 1000), { entry: 'link', source: null })
})

test('a start from the tile is counted as new-tile, and live.open takes it', () => {
  assert.ok(LIVE_START_ENTRIES.includes('new-tile'))
  assert.equal(liveStartKind('new-tile', 'try'), 'new-tile.try')
  assert.equal(readLiveStartKind('new-tile.pro'), 'new-tile.pro')
  const actions = Object.fromEntries(liveActions(() => ({})).map((a) => [a.id, a]))
  assert.ok(actions['live.open'].input.properties.entry.enum.includes('new-tile'))
  assert.match(actions['live.open'].input.properties.entry.description, /new-tile: the start page/)
})

test('the wiring: the start page holds the slot under More ways to start, the tile asks for the next slate, the canvas uses it once', () => {
  const page = read('web/app/imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /<EnterpriseSlot name="start\.live" onOpen=\{\(\) => startEmpty\('\/new\?empty=1'\)\}/)
  // fun P2-1 (posture 2026-12-11): Live is folded into More ways to start, after the jobs, not a third door by the field
  assert.ok(page.indexOf('>More ways to start<') < page.indexOf('name="start.live"'), 'under More ways to start')
  assert.ok(page.indexOf('{JOBS.map(') < page.indexOf('name="start.live"'), 'after the jobs')
  const index = read('enterprise/client/live/index.js')
  assert.match(index, /'start\.live': StartListenTile/)
  assert.match(index, /LIVE_SLOTS = Object\.freeze\(\[[^\]]*'start\.live'/)
  const tileSrc = read('enterprise/client/live/StartListenTile.jsx')
  assert.match(tileSrc, /askOnNextSlate\(START_TILE_ENTRY\)\n\s+onOpen\(\)/)
  assert.match(tileSrc, /START_TILE_ENTRY = 'new-tile'/)
  assert.match(tileSrc, /Meteor\.callAsync\('live\.status', \{\}\)/)
  const button = read('enterprise/client/live/ListenButton.jsx')
  assert.match(button, /const ask = takeNextSlateAsk\(\)/)
  assert.match(button, /if \(action === 'dialog'\) setDialog\(\{ huddle: null, source: ask\.source \|\| null, entry: ask\.entry \}\)\n\s+else if \(action === 'gate'\) setGateOpen\(true\)/)
  assert.match(button, /else if \(LIVE_START_ENTRIES\.includes\(dialog\?\.entry\)\) entry = dialog\.entry/)
  // the ask's effect runs before any early return (hooks keep their order)
  assert.ok(button.indexOf('takeNextSlateAsk()') < button.indexOf('if (bar) {'))
})
