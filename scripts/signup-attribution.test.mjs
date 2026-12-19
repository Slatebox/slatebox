// Sign-up attribution (growth/signup-attribution-1217): a real sign-up on 2026-12-17 came with no landing page, referrer,
// ref tag or first action. The browser now keeps its first visit's details (landing path, referring host, the
// allow-listed ref and utm tags, Google's srsltid as a yes/no, the device class) in its own local storage, the account
// keeps them in users.firstTouch with the first thing it made (users.firstMade: kind and template, never content), and a
// guest who signs in to an account is followed into it by the funnel (growthPeople handedOverTo / guests).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { firstVisit,
  GROWTH_STORAGE_KEY, cleanTouch, deviceClass, firstMadeOf, landingPath, laterVisitInput, planVisit, readRemembered, remember, touchFromLocation,
} from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel, firstTouchOf, readVisit } from '../web/app/server/growth/funnel-core.mjs'
import { attributionToCarry, handOverGuest } from '../web/app/imports/api/common/guest-handover.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-17T04:06:00Z')
const DESKTOP = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/131', maxTouchPoints: 0 }
const WIDE = { width: 1440, height: 900 }
const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', maxTouchPoints: 5 }

// --- capture ---------------------------------------------------------------------------------
test('capture: the landing path without its query, ids as :id, at most 4 segments', () => {
  assert.equal(landingPath('/'), '/')
  assert.equal(landingPath('/new?ref=hn#x'), '/new')
  assert.equal(landingPath('/learn/incident-response'), '/learn/incident-response')
  // a slate's share id, a Meteor id, a token: never kept
  assert.equal(landingPath('/canvas/4a3f28d306'), '/canvas/:id')
  assert.equal(landingPath('/canvas/abcdefghij'), '/canvas/:id', 'the page after canvas is always an id')
  assert.equal(landingPath('/present/Zx9QwErTyUiOpAsDf'), '/present/:id')
  assert.equal(landingPath('/library/JKmAbCdEfGhIjKlMn'), '/library/:id', 'a capital means an id')
  assert.equal(landingPath('/reset-password/sometokenvalue'), '/reset-password/:id')
  assert.equal(landingPath('/a/b/c/d/e/f'), '/a/b/c/d')
  assert.equal(landingPath('/x/' + 'a'.repeat(30)), '/x/:id')
  assert.equal(landingPath('/bad%zz'), '/:id')
  assert.equal(landingPath('/tim@example.com'), '/:id', 'nothing that could name a person')
  assert.equal(landingPath('https://app.slatebox.com/new'), null)
  assert.equal(landingPath(undefined), null)
})

test('capture: the device class from the user agent and the screen', () => {
  assert.equal(deviceClass(DESKTOP, WIDE), 'desktop')
  assert.equal(deviceClass(IPHONE, { width: 390, height: 844 }), 'phone')
  assert.equal(deviceClass({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari' }, {}), 'phone')
  assert.equal(deviceClass({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X710) Safari' }, {}), 'tablet')
  assert.equal(deviceClass({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0)' }, {}), 'tablet')
  // an iPad asking for the desktop site
  assert.equal(deviceClass({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }, WIDE), 'tablet')
  assert.equal(deviceClass({ userAgent: 'x' }, { width: 360, height: 740 }), 'phone')
  assert.equal(deviceClass(undefined, undefined), 'desktop')
})

test('capture: a first visit keeps path, referring host, ref, utm and device, never the full referrer', () => {
  const touch = touchFromLocation({
    search: '?ref=chatgpt&utm_source=chatgpt.com&utm_medium=answer&utm_campaign=Launch Week&utm_term=team+canvas&utm_content=cta',
    path: '/new',
    referrer: 'https://www.chatgpt.com/c/68f0c-private-conversation?q=secret',
  }, DESKTOP, WIDE)
  assert.deepEqual(touch, {
    path: '/new',
    refHost: 'chatgpt.com',
    ref: 'chatgpt',
    utm: { source: 'chatgpt.com', medium: 'answer', campaign: 'launch-week', term: 'team-canvas', content: 'cta' },
    device: 'desktop',
  })
  assert.doesNotMatch(JSON.stringify(touch), /secret|private-conversation|68f0c/)
  // nothing tagged, no referrer: just the path and device
  assert.deepEqual(touchFromLocation({ search: '', path: '/', referrer: '' }, IPHONE, { width: 390, height: 844 }), { path: '/', device: 'phone' })
  // our own app as referrer is no referrer
  assert.equal(touchFromLocation({ path: '/new', referrer: 'https://app.slatebox.com/canvas/abc' }, DESKTOP, WIDE).refHost, undefined)
  // slatebox.com pages and search engines are kept as their host
  assert.equal(touchFromLocation({ path: '/new', referrer: 'https://slatebox.com/compare/miro/?x=1' }, DESKTOP, WIDE).refHost, 'slatebox.com')
})

// --- allow-listing -----------------------------------------------------------------------------
test('allow-listing: only ref, utm_* and srsltid (as yes/no) leave the address; other keys and odd values are dropped', () => {
  const touch = touchFromLocation({
    search: '?email=tim%40example.com&gclid=abc123&fbclid=zzz&q=private+words&token=sk-abcdef123456&srsltid=AfmBOoq-click-id&utm_source=tim@example.com&utm_medium=cpc&utm_foo=bar&ref=https://evil.example/x',
    path: '/new',
    referrer: 'https://www.google.com/search?q=team+canvas',
  }, DESKTOP, WIDE)
  assert.deepEqual(touch, { path: '/new', refHost: 'google.com', utm: { medium: 'cpc' }, srsltid: true, device: 'desktop' })
  const text = JSON.stringify(touch)
  for (const leak of ['example.com', 'abc123', 'zzz', 'private', 'sk-abc', 'AfmBO', 'bar', 'evil', 'team']) assert.doesNotMatch(text, new RegExp(leak))
})

test('allow-listing: a report or a local entry is cleaned again, known keys only', () => {
  assert.equal(cleanTouch(null), null)
  assert.equal(cleanTouch('x'), null)
  assert.equal(cleanTouch([]), null)
  assert.equal(cleanTouch({ email: 'tim@example.com' }), null)
  assert.deepEqual(cleanTouch({
    at: T0, path: '/new', refHost: 'claude.ai', ref: 'hn', utm: { source: 'x', medium: 'tim@example.com', other: 'y' }, srsltid: 'value', device: 'phone', email: 'tim@example.com', referrer: 'https://claude.ai/chat/1',
  }), { at: T0, path: '/new', refHost: 'claude.ai', ref: 'hn', utm: { source: 'x' }, device: 'phone' })
  // a path that is not already in kept form (a full query, an id) is dropped, not rewritten from what a page sent
  assert.equal(cleanTouch({ path: '/canvas/4a3f28d306', device: 'desktop' }).path, undefined)
  assert.equal(cleanTouch({ path: '/new?email=x', device: 'desktop' }).path, undefined)
  assert.equal(cleanTouch({ path: '/canvas/:id', device: 'desktop' }).path, '/canvas/:id')
  assert.equal(cleanTouch({ refHost: 'app.slatebox.com', device: 'desktop' }).refHost, undefined)
  assert.equal(cleanTouch({ device: 'fridge' }), null)
  // the server's report reader keeps the cleaned touch, and nothing when there is none
  assert.deepEqual(readVisit({ source: 'hn', touch: { path: '/new', device: 'desktop', q: 'x' } }).touch, { path: '/new', device: 'desktop' })
  assert.equal('touch' in readVisit({ source: 'hn' }), false)
  assert.equal('touch' in readVisit({ source: 'hn', touch: { nope: 1 } }), false)
})

test('the browser keeps the details from its first visit only; a later visit or an older entry never makes them up', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  const first = planVisit({ location: { search: '?ref=claude&utm_medium=answer', path: '/new', referrer: 'https://claude.ai/' }, remembered: readRemembered(storage), now: T0, nav: DESKTOP, screen: WIDE })
  assert.deepEqual(first.keep.t, { at: T0, path: '/new', refHost: 'claude.ai', ref: 'claude', utm: { medium: 'answer' }, device: 'desktop' })
  // what the page sends first is unchanged (the beacon adds the touch beside it)
  assert.equal('touch' in first.send, false)
  remember(first.keep, storage)
  assert.deepEqual(readRemembered(storage).t, first.keep.t)
  // a week later by another link on a phone: the kept details stay the first visit's
  const later = planVisit({ location: { search: '?ref=hn', path: '/learn', referrer: 'https://news.ycombinator.com/' }, remembered: readRemembered(storage), now: T0 + 7 * 86_400_000, nav: IPHONE, screen: { width: 390 } })
  assert.deepEqual(later.keep.t, first.keep.t)
  assert.deepEqual(laterVisitInput(later.keep).touch, first.keep.t)
  assert.equal(laterVisitInput(later.keep).first, false)
  // an entry from before the details were kept reads without them, and gets none later
  store.set(GROWTH_STORAGE_KEY, JSON.stringify({ s: 'direct', c: null, d: '2026-12-01' }))
  const old = planVisit({ location: { search: '?ref=hn', path: '/new' }, remembered: readRemembered(storage), now: T0, nav: DESKTOP, screen: WIDE })
  assert.equal(old.keep.t, undefined)
  assert.equal('touch' in laterVisitInput(old.keep), false)
  // a tampered entry's details are cleaned on read
  store.set(GROWTH_STORAGE_KEY, JSON.stringify({ s: 'direct', c: null, d: '2026-12-01', t: { path: '/new', device: 'desktop', email: 'tim@example.com' } }))
  assert.deepEqual(readRemembered(storage).t, { path: '/new', device: 'desktop' })
})

test('the beacon sends the first visit\'s details with its first report and every later one', () => {
  const beacon = read('web/app/imports/ui/components/GrowthBeacon.jsx')
  assert.match(beacon, /: firstVisit\(plan\)/)
  assert.deepEqual(firstVisit({ send: { source: 'hn', first: true }, keep: { d: '2026-12-01', t: { path: '/new' } } }), { source: 'hn', first: true, since: '2026-12-01', touch: { path: '/new' } })
  assert.deepEqual(firstVisit({ send: { source: 'hn' }, keep: { d: '2026-12-01' } }), { source: 'hn', since: '2026-12-01' })
  assert.match(beacon, /\? laterVisitInput\(plan\.keep\)/)
  assert.doesNotMatch(beacon, /document\.cookie/)
})

// --- carry-over onto the account, at guest creation and at sign-up --------------------------------
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
    if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
    if (want && typeof want === 'object' && '$ne' in want) return have !== want.$ne
    return have === want
  })
}
function collection() {
  const rows = new Map()
  return {
    rows,
    async insertOne(doc) { rows.set(doc._id ?? `r${rows.size + 1}`, structuredClone(doc)); return {} },
    async findOne(filter) { return structuredClone([...rows.values()].find((d) => matches(d, filter)) ?? null) },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        doc = { _id: filter._id, ...structuredClone(update.$setOnInsert || {}) }
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) doc[k] = structuredClone(v)
      for (const [k, v] of Object.entries(update.$addToSet || {})) doc[k] = [...new Set([...(doc[k] || []), v])]
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne(filter) { const d = [...rows.values()].find((x) => matches(x, filter)); if (d) rows.delete(d._id); return {} },
  }
}
function setup({ accounts = {}, slates = {} } = {}) {
  const clock = { at: T0 }
  const people = collection()
  const users = new Map()
  const io = {
    account: async (id) => accounts[id] ?? null,
    state: async (id) => ({ slate: Boolean(slates[id]), share: false, invite: false, paid: {} }),
    keepFirstTouch: async (id, touch) => { const u = users.get(id) || {}; if (!u.firstTouch) users.set(id, { ...u, firstTouch: structuredClone(touch) }) },
    keepFirstMade: async (id, first) => { const u = users.get(id) || {}; if (!u.firstMade) users.set(id, { ...u, firstMade: structuredClone(first) }) },
    firstSlate: async (id) => slates[id] ?? null,
    forgetFirstTouch: async (id) => { const u = users.get(id); if (u) { delete u.firstTouch; delete u.firstMade } },
  }
  const funnel = createGrowthFunnel({ events: collection(), days: collection(), people, io, on: () => true, now: () => clock.at, log: { warn() {} } })
  return { funnel, people, users, clock, accounts, slates }
}
const TOUCH = { at: T0 - 60_000, path: '/new', refHost: 'chatgpt.com', utm: { source: 'chatgpt.com' }, device: 'phone' }

test('carry-over: a guest made in this browser keeps the first visit\'s details on its account', async () => {
  const { funnel, users, people } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', campaign: null, first: true, since: '2026-12-17', touch: TOUCH } })
  assert.deepEqual(users.get('g').firstTouch, {
    source: 'chatgpt.com', campaign: null, day: '2026-12-17', at: new Date(TOUCH.at), path: '/new', refHost: 'chatgpt.com', utm: { source: 'chatgpt.com' }, device: 'phone',
  })
  assert.deepEqual(people.rows.get('g').touch, TOUCH)
  // a later report with other details never moves it
  await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', since: '2026-12-17', touch: { ...TOUCH, path: '/learn', device: 'desktop' } } })
  assert.equal(users.get('g').firstTouch.path, '/new')
  // without details (a browser from before), the old shape exactly
  assert.deepEqual(firstTouchOf({ source: 'direct', campaign: null }, '2026-12-17'), { source: 'direct', campaign: null, day: '2026-12-17' })
})

test('carry-over: no details for an account from before the funnel', async () => {
  const { funnel, users, people } = setup({ accounts: { old: { createdAt: new Date(T0 - 400 * 86_400_000), isAnonymous: false } } })
  await funnel.visit({ userId: 'old', input: { source: 'hn', since: '2026-12-17', touch: TOUCH } })
  assert.equal(people.rows.get('old').touch, undefined)
  assert.equal(users.get('old'), undefined)
})

test('the first thing made: kept once, kind and template only, only for an account the funnel counts', async () => {
  const { funnel, users, people, clock } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  const row = { _id: 's1', options: { name: 'This term', firstRun: { key: 'lesson-plan' } }, nodes: [{ text: 'secret plan' }] }
  // no people row yet (the browser never reported, or asked not to be tracked): nothing kept
  assert.equal(await funnel.made({ userId: 'g', row, source: 'first-run' }), false)
  assert.equal(users.get('g'), undefined)
  await funnel.visit({ userId: 'g', input: { source: 'direct', since: '2026-12-17', touch: TOUCH } })
  clock.at = T0 + 5_000
  assert.equal(await funnel.made({ userId: 'g', row, source: 'first-run' }), true)
  assert.deepEqual(users.get('g').firstMade, { kind: 'first-run', template: 'lesson-plan', at: new Date(T0 + 5_000) })
  assert.deepEqual(people.rows.get('g').made, { kind: 'first-run', template: 'lesson-plan' })
  assert.doesNotMatch(JSON.stringify(users.get('g')), /This term|secret plan/)
  // the second slate changes nothing
  assert.equal(await funnel.made({ userId: 'g', row: { options: {} }, source: 'create' }), false)
  assert.equal(users.get('g').firstMade.kind, 'first-run')
})

test('the first thing made: what each writer and slate says', () => {
  assert.deepEqual(firstMadeOf({ options: { name: 'x' }, nodes: [] }, 'create'), { kind: 'blank' })
  assert.deepEqual(firstMadeOf({ options: {}, creative: { model: { kind: 'workshop' } } }, 'create'), { kind: 'board', template: 'workshop' })
  assert.deepEqual(firstMadeOf({ options: {}, libraryOrigin: { itemId: 'retro-board', version: 2 } }, 'library'), { kind: 'library', template: 'retro-board' })
  assert.deepEqual(firstMadeOf({ options: {} }, 'copy'), { kind: 'copy' })
  assert.deepEqual(firstMadeOf({ options: {} }, 'start-tile'), { kind: 'start-tile' })
  // with no writer (a catch-up read of the slate), what the slate itself says
  assert.deepEqual(firstMadeOf({ options: { firstRun: { key: 'standup' } } }), { kind: 'first-run', template: 'standup' })
  assert.deepEqual(firstMadeOf({ libraryOrigin: { itemId: 'okr' } }), { kind: 'library', template: 'okr' })
  assert.deepEqual(firstMadeOf({}), { kind: 'blank' })
  // a writer or template that is not a clean label is never kept as typed
  assert.deepEqual(firstMadeOf({ options: { firstRun: { key: 'tim@example.com' } } }, 'create'), { kind: 'first-run' })
  assert.equal(firstMadeOf(null), null)
})

test('the first thing made: a slate made before the account\'s row existed is read from the slate at the next report', async () => {
  const { funnel, users } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } }, slates: { g: { libraryOrigin: { itemId: 'okr' } } } })
  await funnel.visit({ userId: 'g', input: { source: 'direct', since: '2026-12-17' } })
  assert.deepEqual(users.get('g').firstMade, { kind: 'library', template: 'okr', at: new Date(T0) })
})

test('carry-over at sign-up: the guest\'s funnel row joins the new account, and the account takes the guest\'s attribution', async () => {
  const { funnel, users, people, accounts } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', since: '2026-12-17', touch: TOUCH } })
  await funnel.made({ userId: 'g', row: { options: { firstRun: { key: 'lesson-plan' } } }, source: 'first-run' })
  // Continue with Google makes another account; its first report came before the hand-over, from an older entry (no details)
  accounts.m = { createdAt: new Date(T0 + 60_000), isAnonymous: false }
  await funnel.visit({ userId: 'm', input: { source: 'chatgpt.com', since: '2026-12-17' } })
  assert.equal(people.rows.get('m').touch, undefined)
  assert.equal(await funnel.handOver({ guestId: 'g', memberId: 'm' }), true)
  assert.equal(people.rows.get('g').handedOverTo, 'm')
  assert.deepEqual(people.rows.get('m').guests, ['g'])
  assert.deepEqual(people.rows.get('m').touch, TOUCH)
  assert.deepEqual(people.rows.get('m').made, { kind: 'first-run', template: 'lesson-plan' })
  // a guest with no row (never counted), or the same id: nothing
  assert.equal(await funnel.handOver({ guestId: 'nobody', memberId: 'm' }), false)
  assert.equal(await funnel.handOver({ guestId: 'm', memberId: 'm' }), false)
  // the account record: the guest's first touch and first thing made (users.handOverGuest carryAttribution)
  const guest = { createdAt: new Date(T0), ...users.get('g') }
  const member = { createdAt: new Date(T0 + 60_000) }
  assert.deepEqual(attributionToCarry(guest, member), { firstTouch: guest.firstTouch, firstMade: guest.firstMade })
  // an account that made something of its own earlier keeps it; a later one takes the guest's
  assert.equal(attributionToCarry(guest, { ...member, firstTouch: { source: 'x' }, firstMade: { kind: 'blank', at: new Date(T0 - 1) } }), null)
  assert.deepEqual(attributionToCarry(guest, { ...member, firstTouch: { source: 'x' }, firstMade: { kind: 'blank', at: new Date(T0 + 120_000) } }), { firstMade: guest.firstMade })
})

test('forget takes the guests that became the account with it: their rows name it and hold the same first touch', async () => {
  const { funnel, users, people, accounts } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', since: '2026-12-17', touch: TOUCH } })
  accounts.m = { createdAt: new Date(T0 + 60_000), isAnonymous: false }
  await funnel.visit({ userId: 'm', input: { source: 'chatgpt.com', since: '2026-12-17', touch: TOUCH } })
  // another account's guest stays
  accounts.h = { createdAt: new Date(T0), isAnonymous: true }
  accounts.o = { createdAt: new Date(T0 + 60_000), isAnonymous: false }
  await funnel.visit({ userId: 'h', input: { source: 'direct', since: '2026-12-17', touch: TOUCH } })
  await funnel.visit({ userId: 'o', input: { source: 'direct', since: '2026-12-17' } })
  await funnel.handOver({ guestId: 'g', memberId: 'm' })
  await funnel.handOver({ guestId: 'h', memberId: 'o' })
  assert.equal(await funnel.forget('m'), true)
  assert.equal(people.rows.has('m'), false)
  assert.equal(people.rows.has('g'), false, 'the guest row that named the account is gone')
  assert.equal(users.get('g').firstTouch, undefined)
  assert.equal(people.rows.get('h').handedOverTo, 'o')
  assert.ok(users.get('h').firstTouch)
})

test('handOverGuest links the funnel after the slates move, and the server method wires it', async () => {
  const calls = []
  const deps = {
    hashToken: (t) => `h:${t}`,
    findGuest: async (h) => (h === 'h:guest-token' ? { _id: 'g1' } : null),
    findMember: async (id) => ({ _id: id, isAnonymous: false }),
    moves: [{ name: 'slates', move: async () => { calls.push('slates'); return 1 } }],
    carryAttribution: async (g, m) => calls.push(`carry:${g}->${m}`),
    linkFunnel: async (g, m) => calls.push(`link:${g}->${m}`),
    endGuestSession: async () => calls.push('end'),
  }
  assert.equal((await handOverGuest(deps, { memberId: 'm1', guestToken: 'guest-token' })).moved, 1)
  assert.deepEqual(calls, ['slates', 'carry:g1->m1', 'link:g1->m1', 'end'])
  const server = read('web/app/server/methods/guest-handover.js')
  assert.match(server, /linkFunnel: \(guestId, memberId\) => growthHandOver\(guestId, memberId\)/)
  assert.match(server, /const fields = \{ createdAt: 1, firstTouch: 1, firstMade: 1, referredBy: 1 \}/)
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /updateOne\(\{ _id: userId, firstMade: \{ \$exists: false \} \}, \{ \$set: \{ firstMade: first \} \}\)/)
  assert.match(glue, /export function growthHandOver\(guestId, memberId\) \{\n\s*return growth\.handOver\(\{ guestId, memberId \}\)/)
  // every slate a person or guest makes tells the funnel what it was (the writer and the row, never sent anywhere else)
  assert.match(read('web/app/server/slate-save.js'), /growthStep\(actor\.userId, 'slate'\)\n(?:\s*\/\/[^\n]*\n)*\s*growthMade\(actor\.userId, request\.row, request\.source\)/)
})
