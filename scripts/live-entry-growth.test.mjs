// Slatebox Live's ways in, seen and opened (growth tick 46): 0 listening sessions ever on prod, and nothing said whether
// anyone saw Listen to a call. The funnel's live-seen and live-opened (once per account per entry), the page's reports
// from every way in, the /new?live= link that opens a fresh slate with Listen to a call asked, and the chat's words.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { LIVE_ENTRY_STEPS, LIVE_ENTRY_STEP_LABELS, LIVE_START_ENTRIES, SIDE_STEPS, liveEntryKind, liveStartKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { creationRoute, liveLink } from '../web/app/imports/api/common/first-slate-route.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-04T12:00:00Z')

// the smallest stand-in for the funnel's three collections (scripts/growth-funnel.test.mjs has the full one)
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const matches = (doc, filter) => Object.entries(filter).every(([path, want]) => (want && typeof want === 'object' && '$exists' in want ? (get(doc, path) !== undefined) === want.$exists : get(doc, path) === want))
function collection() {
  const rows = new Map()
  let next = 0
  return {
    rows,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        if (filter._id !== undefined && rows.has(filter._id)) { const e = new Error('dup'); e.code = 11000; throw e }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne() { return { deletedCount: 0 } },
    async deleteMany() { return { deletedCount: 0 } },
    async createIndex() {},
  }
}
function setup(accounts) {
  const stores = { events: collection(), days: collection(), people: collection() }
  const io = { account: async (id) => accounts[id] ?? null, state: async () => ({ slate: false, share: false, invite: false, paid: {} }), keepFirstTouch: async () => {}, forgetFirstTouch: async () => {} }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => true, now: () => T0, log: { warn() {} } })
  const count = (step, source, kind = null) => [...stores.days.rows.values()]
    .filter((r) => r.step === step && r.source === source && (r.kind ?? null) === kind).reduce((n, r) => n + r.n, 0)
  return { funnel, stores, count }
}

test('the steps: side steps, their kinds the entries Live already counts starts by (chat and link added)', () => {
  assert.deepEqual(LIVE_ENTRY_STEPS, ['live-seen', 'live-opened'])
  for (const step of LIVE_ENTRY_STEPS) {
    assert.ok(SIDE_STEPS.includes(step), step)
    assert.equal(typeof LIVE_ENTRY_STEP_LABELS[step], 'string')
    assert.doesNotMatch(LIVE_ENTRY_STEP_LABELS[step], /\bAI\b/)
  }
  assert.deepEqual(LIVE_START_ENTRIES, ['dock', 'huddle', 'zoom-invite', 'new-tile', 'chat', 'link'])
  for (const entry of LIVE_START_ENTRIES) assert.equal(liveEntryKind(entry), entry)
  for (const bad of [null, undefined, '', 'other', 'ana@example.com', 'dock.try', 42]) assert.equal(liveEntryKind(bad), null, String(bad))
  assert.equal(liveStartKind('chat', 'try'), 'chat.try')
  assert.equal(liveStartKind('link', 'pro'), 'link.pro')
})

test('seen and opened: once per account per entry, under the account\'s source; an unknown entry is not counted', async () => {
  const { funnel, stores, count } = setup({ g1: { createdAt: new Date(T0), isAnonymous: true } })
  await funnel.visit({ userId: 'g1', input: { source: 'chatgpt.com', first: true, since: '2026-12-04' } })
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-seen', kind: 'dock' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-seen', kind: 'dock' }), false, 'once')
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-seen', kind: 'new-tile' }), true, 'another entry is its own')
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-opened', kind: 'dock' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-opened' }), false, 'no entry: not counted')
  assert.equal(await funnel.step({ userId: 'g1', step: 'live-opened', kind: 'somewhere' }), false, 'unknown entry: not counted')
  assert.equal(count('live-seen', 'chatgpt.com', 'dock'), 1)
  assert.equal(count('live-seen', 'chatgpt.com', 'new-tile'), 1)
  assert.equal(count('live-opened', 'chatgpt.com', 'dock'), 1)
  const marks = Object.keys(stores.people.rows.get('g1').steps).filter((k) => k.startsWith('live-')).sort()
  assert.deepEqual(marks, ['live-opened:dock', 'live-seen:dock', 'live-seen:new-tile'])
  for (const row of stores.events.rows.values()) assert.ok(!JSON.stringify(row).includes('g1'), 'no account id in a raw event')
  // an account the beacon never reported is not counted
  assert.equal(await funnel.step({ userId: 'nobody', step: 'live-seen', kind: 'dock' }), false)
})

test('the server method: Cloud only, a signed-in account, a known step and entry, rate limited', () => {
  const src = read('web/app/server/growth/meteor.js')
  assert.match(src, /async \[CONSTANTS\.methods\.growth\.live\]\(input\) \{\n\s+if \(!on\(\) \|\| !this\.userId \|\| !input \|\| typeof input !== 'object'\) return false/)
  assert.match(src, /const step = \{ seen: 'live-seen', opened: 'live-opened' \}\[input\.step\]\n\s+const entry = liveEntryKind\(input\.entry\)/)
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.live, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /live: 'growth\.live'/)
})

test('the page reports: never with Do Not Track or off Cloud, only for an account, each once a page load', () => {
  const src = read('web/app/imports/api/client/live-growth.js')
  assert.match(src, /if \(!kind \|\| \(step !== 'seen' && step !== 'opened'\) \|\| !userId\) return/)
  assert.match(src, /if \(sent\.has\(key\)\) return/)
  assert.match(src, /if \(!growthOn\(Meteor\.settings\) \|\| privacySignal\(\)\) return/)
  assert.match(src, /Meteor\.callAsync\(CONSTANTS\.methods\.growth\.live, \{ step, entry: kind \}\)\.catch\(\(\) => \{\}\)/)
})

test('every way in reports seen and opened, without moving or restyling Listen to a call', () => {
  const button = read('enterprise/client/live/ListenButton.jsx')
  // the dock's own button: seen while on screen (desktop, an editor, not the bar, badge or Carry on), opened on its press
  // Restated (owner 2026-12-23, "one balanced corner"): not on screen either while Listen to this huddle shows in the call
  assert.match(button, /const pillShown = Boolean\(wide && !inHuddle && canEdit && !bar && !viewerBadge\(rows\) && view\.kind !== 'hidden' && !\(session\.carry && view\.kind === 'button'\)\)/)
  assert.match(button, /useEffect\(\(\) => \{ if \(pillShown\) reportLive\('seen', 'dock'\) \}, \[pillShown\]\)/)
  assert.ok(button.indexOf("reportLive('seen', 'dock')") < button.indexOf('if (bar) {'), 'the hook runs before any early return')
  assert.match(button, /onClick=\{\(\) => \{ reportLive\('opened', 'dock'\); return view\.kind === 'gate' \? setGateOpen\(!gateOpen\) : setDialog\(\{ huddle: null \}\) \}\}/)
  // the button keeps its look and its place in the corner dock
  assert.match(button, /<Button ref=\{anchor\} size="small" variant="outlined" sx=\{\{ bgcolor: 'background\.paper' \}\} data-live-listen=""/)
  assert.match(button, /<CornerDockItem order=\{DOCK_ORDER\.live\} fallback=\{PLACE\}>/)
  // asked from elsewhere: the entry it came from is opened, and the dialog keeps it for live-start
  assert.match(button, /reportLive\('opened', options\?\.entry\)/)
  assert.match(button, /setDialog\(\{ huddle: null, source: options\?\.source \|\| null, entry: options\?\.entry \|\| null \}\)/)
  assert.match(button, /if \(action !== 'none' && \(ask\.entry === 'link' \|\| ask\.entry === 'new-tile'\)\) \{ reportLive\('seen', ask\.entry\); reportLive\('opened', ask\.entry\) \}/)

  const tile = read('enterprise/client/live/StartListenTile.jsx')
  assert.match(tile, /useEffect\(\(\) => \{ if \(shown && userId\) reportLive\('seen', START_TILE_ENTRY\) \}, \[shown, userId\]\)/)
  assert.match(tile, /reportLive\('opened', START_TILE_ENTRY\)\n\s+askOnNextSlate\(START_TILE_ENTRY\)/)

  const zoom = read('enterprise/client/live/ZoomInviteEntry.jsx')
  assert.match(zoom, /useEffect\(\(\) => \{ if \(shown\) reportLive\('seen', 'zoom-invite'\) \}, \[shown\]\)/)
  assert.match(zoom, /askToListen\(\{ source: 'zoom', entry: 'zoom-invite' \}\)/)

  const huddle = read('enterprise/client/live/HuddleListen.jsx')
  assert.match(huddle, /useEffect\(\(\) => \{ if \(shown\) reportLive\('seen', 'huddle'\) \}, \[shown\]\)/)
  assert.match(huddle, /reportLive\('opened', 'huddle'\); askToListenToHuddle\(callObject\)/)

  const card = read('web/app/imports/ui/components/chat-cards/share-present.jsx')
  assert.match(card, /useEffect\(\(\) => \{ if \(card\?\.kind === 'live'\) reportLive\('seen', 'chat'\) \}, \[card\?\.kind\]\)/)
  assert.match(read('web/app/imports/api/client/chatActions.js'), /const detail = \{ source: step === 'liveZoom' \? 'zoom' : null, entry: 'chat', handled: false \}/)
  const context = read('enterprise/client/live/live-context.js')
  assert.match(context, /askToListen\(\{ \.\.\.\(detail\.source && \{ source: detail\.source \}\), \.\.\.\(detail\.entry && \{ entry: detail\.entry \}\) \}\)/)
})

test('/new?live=start: a fresh slate with Listen to a call asked, on a wide screen only; the person still presses Start', () => {
  assert.equal(liveLink('?live=start'), 'start')
  assert.equal(liveLink('?live=zoom&ref=site-live'), 'zoom')
  for (const bad of ['', '?live=1', '?live=START', '?live=start2', '?x=live']) assert.equal(liveLink(bad), null, bad)
  // a wide screen: a blank slate (GetStarted), for a newcomer and a member alike
  assert.equal(creationRoute({ search: '?live=start', wide: true }), 'blank')
  assert.equal(creationRoute({ search: '?live=zoom', wide: true, member: true }), 'blank')
  // a phone (or no answer): /new as it would be without the link
  assert.equal(creationRoute({ search: '?live=start' }), creationRoute({ search: '' }))
  assert.equal(creationRoute({ search: '?live=start', wide: false }), 'first')
  // a brief still wins
  assert.equal(creationRoute({ hash: '#brief=x', search: '?live=start', wide: true }), 'brief')

  const main = read('web/app/client/main.jsx')
  assert.match(main, /tiles: account\.tiles, wide: wideScreen\(\) \}\)/)
  assert.match(main, /^import \{[^}]*\bwideScreen\b[^}]*\} from '\.\.\/imports\/api\/client\/start-arrival\.mjs'$/m)
  assert.match(read('web/app/imports/api/client/start-arrival.mjs'), /wideScreen = \(win = window\) => \{ try \{ return win\.matchMedia\('\(min-width: 900px\)'\)\.matches/)
  const started = read('web/app/imports/ui/pages/GetStarted.jsx')
  assert.match(started, /const live = liveLink\(`\?\$\{params\.toString\(\)\}`\)/)
  assert.match(started, /navigate\(`\/canvas\/\$\{shareId\}\$\{live \? `\?live=\$\{live\}` : ''\}`/)
  // the canvas lands it through the next-slate ask (waits for live.status), at once, never a timer that ran too early
  const context = read('enterprise/client/live/live-context.js')
  assert.match(context, /askOnNextSlate\(LINK_ENTRY, Date\.now\(\), asked === 'zoom' \? 'zoom' : null\)/)
  assert.match(context, /export const LINK_ENTRY = 'link'/)
  assert.doesNotMatch(context, /setTimeout\(landFromLink/)
  assert.match(context, /\n\s+landFromLink\(\)\n/)
})
