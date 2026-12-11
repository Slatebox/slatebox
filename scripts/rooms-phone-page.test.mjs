// Join by phone, the phone page (JP3): web/app/server/rooms/phone-page.mjs and its script
// (web/app/private/rooms/phone-logic.mjs + phone-client.js).
//   - headers and the CSP, as a snapshot; the switch off answers 404 with the plain sentence
//   - no address but this server's in the page or its script; gzip size under 150 KB (the preflight budget)
//   - the script's pure logic (codes, the #k fragment, the seat in localStorage, SSE parsing, backoff, screens)
//   - the whole page run against the real routes (in-memory stores) in a small fake DOM: join by the QR link,
//     answer, change, reveal shows my answer, reload resumes; the #k only ever in the join request's body;
//     localStorage holds the seat key and nothing else; questions, upvotes, reactions (1/s), the room ending
//   - the routes the page added: the room's settings in join and /me, a nickname room's rename, a sign-in room
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import vm from 'node:vm'
import express from 'express'
import { createRooms } from '../web/app/server/rooms/core.mjs'
import { createRoomFeeds, pollWatch, ROOM_FEED_TIMING } from '../web/app/server/rooms/feed.mjs'
import { createRoomsRouter, ROOMS_PATH } from '../web/app/server/rooms/http.mjs'
import {
  mountPhonePage,
  phoneHeaders,
  phoneOffPage,
  phonePage,
  phoneScript,
  PHONE_PAGE_BUDGET_GZIP,
  PHONE_SCRIPT_FILES,
} from '../web/app/server/rooms/phone-page.mjs'
import * as logic from '../web/app/private/rooms/phone-logic.mjs'
import { normalizeRoomCode, ROOM_CODE_ALPHABET } from '../web/app/imports/api/common/rooms/code.mjs'
import { REACTIONS } from '../web/app/imports/api/common/rooms/reactions.mjs'
import { ROOMS_OFF } from '../web/app/imports/api/common/rooms/flag.mjs'
import { APP_LINK_ROUTES } from '../web/app/server/mobile/app-links.mjs'
import { loginDestination, outsideApp } from '../web/app/imports/api/common/login-return.mjs'
import { roomCollections } from './rooms-test-stores.mjs'
import { fakeStorage, runPhonePage, waitFor } from './rooms-phone-dom.mjs'

const source = (file) => readFileSync(new URL(`../web/app/private/${file}`, import.meta.url), 'utf8')
const SCRIPT = phoneScript(...PHONE_SCRIPT_FILES.map(source))
const NONCE = 'testNonce123'
const HOST = 'host-user'
const SLATE = { _id: 'slate1', shareId: 'share1', orgId: null }

// ── The page and its headers ────────────────────────────────────────────────────────────────────────────────

test('headers: the CSP and the rest, as a snapshot', () => {
  assert.deepEqual(phoneHeaders(NONCE), {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Content-Security-Policy':
      "default-src 'none'; script-src 'nonce-testNonce123'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  })
})

async function pageServer(t, { on = () => true } = {}) {
  const app = express()
  let nonces = 0
  mountPhonePage(app, { on, script: () => SCRIPT, nonce: () => `n${++nonces}abc` })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}

test('GET /j and /j/<CODE>: the page, one nonce script (Rocket Loader off), a fresh nonce each time, no cookie', async (t) => {
  const base = await pageServer(t)
  const res = await fetch(`${base}/j/k7q-4mz`)
  assert.equal(res.status, 200)
  for (const [name, value] of Object.entries(phoneHeaders('n1abc'))) assert.equal(res.headers.get(name), value, name)
  assert.equal(res.headers.get('set-cookie'), null)
  const html = await res.text()
  assert.match(html, /^<!doctype html>\n<html lang="en">/)
  const scripts = [...html.matchAll(/<script\b([^>]*)>/g)]
  assert.equal(scripts.length, 1, 'one script')
  assert.match(scripts[0][1], /^ nonce="n1abc" data-cfasync="false"$/)
  assert.ok(html.includes(SCRIPT), 'the script is the two files, inlined')
  assert.match(html, /<input id="code"[^>]* value="K7Q-4MZ">/, 'the code from the address is filled in')
  const again = await fetch(`${base}/j`)
  assert.match(again.headers.get('content-security-policy'), /'nonce-n2abc'/)
  assert.match(await again.text(), /<input id="code"[^>]* value="">/)
  // Every element the script looks up is in the page.
  const ids = [...source('rooms/phone-client.js').matchAll(/byId\('([\w-]+)'\)/g)].map((m) => m[1])
  assert.ok(ids.length >= 7)
  for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), id)
})

test('switch off: /j and /j/<CODE> answer 404 with the plain sentence, the same headers, and no script', async (t) => {
  const base = await pageServer(t, { on: () => false })
  for (const path of ['/j', '/j/K7Q4MZ']) {
    const res = await fetch(base + path)
    assert.equal(res.status, 404)
    assert.match(res.headers.get('content-security-policy'), /^default-src 'none'/)
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
    const html = await res.text()
    assert.ok(html.includes(ROOMS_OFF))
    assert.equal(ROOMS_OFF, 'Join by phone is not turned on on this server.')
    assert.doesNotMatch(html, /<script/)
  }
  assert.ok(phoneOffPage().includes(ROOMS_OFF))
})

test('no other origin: no http(s) address, no protocol-relative one, no outside script, font or picture', () => {
  const html = phonePage({ nonce: NONCE, script: SCRIPT, code: 'K7Q4MZ' })
  for (const [name, text] of [['page', html], ['script', SCRIPT], ['off page', phoneOffPage()]]) {
    assert.doesNotMatch(text, /https?:\/\//i, `${name}: an absolute address`)
    assert.doesNotMatch(text, /(?:src|href|action)\s*=\s*["']?\/\//i, `${name}: a protocol-relative address`)
    assert.doesNotMatch(text, /@import|url\(|<link\b|<iframe\b|<img\b/i, `${name}: an outside file`)
    assert.doesNotMatch(text, /google|facebook|segment|posthog|sentry|cloudflareinsights|analytics|gtag|hotjar|plausible/i, `${name}: a tracker`)
  }
  assert.doesNotMatch(SCRIPT, /document\.cookie|sessionStorage|indexedDB|navigator\.sendBeacon|new Image\(/, 'the script keeps nothing else and sends nothing else')
  // Every request the script makes goes to this server's /j/api.
  assert.deepEqual([...SCRIPT.matchAll(/var API = '([^']+)'/g)].map((m) => m[1]), ['/j/api'])
})

test('size: the page plus its script is under 150 KB gzip (aim: under 30 KB)', () => {
  const html = phonePage({ nonce: NONCE, script: SCRIPT, code: 'K7Q4MZ' })
  const gz = gzipSync(Buffer.from(html)).length
  assert.equal(PHONE_PAGE_BUDGET_GZIP, 153600)
  assert.ok(gz < PHONE_PAGE_BUDGET_GZIP, `phone page ${gz} B gzip, budget ${PHONE_PAGE_BUDGET_GZIP} B`)
  assert.ok(gz < 30 * 1024, `phone page ${gz} B gzip, aim 30 KB`)
  console.log(`# phone page: ${Buffer.byteLength(html)} B, ${gz} B gzip`) // eslint-disable-line no-console
})

test('the script is one plain script: it parses, imports nothing, and refuses an import, an export or </script', () => {
  assert.doesNotThrow(() => new vm.Script(SCRIPT))
  assert.doesNotMatch(SCRIPT, /^\s*(import|export)\b/m)
  assert.throws(() => phoneScript("import x from 'y'", ''), /cannot import/)
  assert.throws(() => phoneScript('', 'export const a = 1'), /cannot import/)
  assert.throws(() => phoneScript("const a = '</script>'", ''), /<\/script/)
})

test('app links: the app opens /j/* (the QR keeps an https link); signing in comes back to /j/<CODE> in full', () => {
  assert.ok(APP_LINK_ROUTES.includes('/j/*'))
  assert.equal(loginDestination(new URLSearchParams('phone=K7Q4MZ')), '/j/K7Q4MZ')
  assert.equal(loginDestination(new URLSearchParams('phone=K7Q4M0')), '/', 'not a code: home')
  assert.equal(loginDestination(new URLSearchParams('phone=../x')), '/')
  assert.equal(outsideApp('/j/K7Q4MZ'), true)
  assert.equal(outsideApp('/j/K7Q4MZ?x=1'), false)
  assert.equal(outsideApp('/canvas/abc'), false)
})

// ── The pure logic ──────────────────────────────────────────────────────────────────────────────────────────

test('logic: codes read as the server reads them; /j/<CODE>; the #k fragment', () => {
  assert.equal(logic.CODE_ALPHABET, ROOM_CODE_ALPHABET)
  const samples = ['K7Q-4MZ', 'k7q4mz', ' k7q.4mz ', 'K7Q_4MZ', 'K7Q4M0', 'K7Q4MZZ', '', 'IIIIII', 'abc-def', 'x'.repeat(41)]
  for (let i = 0; i < 300; i += 1) samples.push(Array.from({ length: 6 }, () => String.fromCharCode(45 + Math.floor(Math.random() * 78))).join(''))
  for (const s of samples) assert.equal(logic.normalizeCode(s), normalizeRoomCode(s), s)
  assert.equal(logic.formatCode('K7Q4MZ'), 'K7Q-4MZ')
  assert.equal(logic.codeFromPath('/j/K7Q4MZ'), 'K7Q4MZ')
  assert.equal(logic.codeFromPath('/j/k7q-4mz/'), 'K7Q4MZ')
  assert.equal(logic.codeFromPath('/j'), null)
  assert.equal(logic.codeFromPath('/j/K7Q4MZ-3'), null, 'team suffixes wait for wave 3')
  assert.equal(logic.codeFromPath('/j/api'), null)
  assert.equal(logic.codeFromPath('/x/K7Q4MZ'), null)
  assert.equal(logic.linkSecretFrom('#k=abcdefghij_KLMNOP-123'), 'abcdefghij_KLMNOP-123')
  assert.equal(logic.linkSecretFrom('#x=1&k=abcdefghijKLMNOP1234'), 'abcdefghijKLMNOP1234')
  assert.equal(logic.linkSecretFrom('#k=short'), null)
  assert.equal(logic.linkSecretFrom('#k=<script>alert(1)</script>'), null)
  assert.equal(logic.linkSecretFrom(''), null)
})

test('logic: the seat is one localStorage key per room, holding the token, its room and when it runs out', () => {
  const storage = fakeStorage()
  const now = 1_000_000_000
  assert.equal(logic.saveSeat(storage, 'K7Q4MZ', { roomId: 'room12345', seatToken: 'tok', exp: now / 1000 + 60, nickname: 'Ann', extra: 1 }), true)
  assert.deepEqual([...storage.entries.keys()], ['slatebox.seat.K7Q4MZ'])
  assert.deepEqual(JSON.parse(storage.getItem('slatebox.seat.K7Q4MZ')), { roomId: 'room12345', seatToken: 'tok', exp: now / 1000 + 60 })
  assert.deepEqual(logic.readSeat(storage, 'K7Q4MZ', now), { roomId: 'room12345', seatToken: 'tok', exp: now / 1000 + 60 })
  assert.equal(logic.readSeat(storage, 'K7Q4MZ', now + 61_000), null, 'run out')
  assert.equal(storage.length, 0, 'and removed')
  logic.saveSeat(storage, 'AAAAAA', { roomId: 'r1aaaaaaa', seatToken: 't', exp: 10 })
  logic.saveSeat(storage, 'BBBBBB', { roomId: 'r2aaaaaaa', seatToken: 't', exp: now })
  storage.setItem('slatebox.seat.CCCCCC', 'not json')
  storage.setItem('someone.else', 'kept')
  assert.deepEqual(logic.sweepSeats(storage, now).sort(), ['AAAAAA', 'CCCCCC'])
  assert.deepEqual([...storage.entries.keys()].sort(), ['slatebox.seat.BBBBBB', 'someone.else'])
  const full = { length: 0, key: () => null, getItem: () => null, setItem: () => { throw new Error('QuotaExceeded') }, removeItem: () => {} }
  assert.equal(logic.saveSeat(full, 'K7Q4MZ', { roomId: 'r', seatToken: 't', exp: 1 }), false, 'a browser that keeps nothing')
  assert.equal(logic.readSeat(null, 'K7Q4MZ', now), null)
})

test('logic: SSE in pieces; reconnects back off from 1 s to 30 s with jitter', () => {
  let { events, rest } = logic.parseSse('retry: 3000\n\nevent: view\ndata: {"rev":1}\n\n: hb 1\n\nevent: tok')
  assert.deepEqual(events, [{ event: 'view', data: '{"rev":1}' }])
  ;({ events, rest } = logic.parseSse(rest + 'en\ndata: {"seatToken":"x"}\r\n\r\nevent: view\ndata: a\ndata: b\n\n'))
  assert.deepEqual(events, [{ event: 'token', data: '{"seatToken":"x"}' }, { event: 'view', data: 'a\nb' }])
  assert.equal(rest, '')
  assert.equal(logic.backoff(0, () => 0), 500)
  assert.equal(logic.backoff(0, () => 1), 1000)
  assert.equal(logic.backoff(3, () => 1), 8000)
  assert.equal(logic.backoff(9, () => 1), 30000)
  assert.equal(logic.backoff(9, () => 0), 15000)
  for (let i = 0; i < 50; i += 1) {
    const ms = logic.backoff(i % 8)
    assert.ok(ms >= 500 && ms <= 30000)
  }
})

const pollActivity = (status, extra = {}) => ({
  id: 'act1',
  kind: 'poll',
  publicPart: { question: 'Which first?', options: ['Red', 'Blue', 'Green'], multi: false },
  status,
  closesAt: null,
  secondsLeft: null,
  responders: 2,
  ...extra,
})
const viewWith = (activity, status = 'open') => ({ v: 1, rev: 3, status, step: { index: 1, caption: 'Step two' }, seats: 4, activity, questions: [], moreQuestions: 0 })

test('logic: view and my answer → the screen (wait, answer, locked, change, closed, result, ended)', () => {
  assert.equal(logic.screenModel({}).screen, 'connecting')
  const wait = logic.screenModel({ view: viewWith(null) })
  assert.deepEqual(wait, { screen: 'wait', key: 'wait', heading: 'Look up at the screen', caption: 'Step two' })
  const answer = logic.screenModel({ view: viewWith(pollActivity('open')) })
  assert.equal(answer.screen, 'answer')
  assert.equal(answer.heading, 'Which first?')
  assert.deepEqual(answer.input, { kind: 'poll', multi: false, options: [{ value: 0, label: 'Red', picked: false }, { value: 1, label: 'Blue', picked: false }, { value: 2, label: 'Green', picked: false }] })
  const locked = logic.screenModel({ view: viewWith(pollActivity('open')), mine: { choices: [1] } })
  assert.equal(locked.screen, 'locked')
  assert.equal(locked.text, 'Locked in. Change answer?')
  assert.equal(locked.mine, 'Blue')
  const editing = logic.screenModel({ view: viewWith(pollActivity('open')), mine: { choices: [1] }, editing: true })
  assert.equal(editing.screen, 'answer')
  assert.equal(editing.changing, true)
  assert.equal(editing.input.options[1].picked, true)
  assert.notEqual(editing.key, locked.key, 'a new screen: focus moves')
  assert.equal(logic.screenModel({ view: viewWith(pollActivity('closed')), mine: { choices: [1] } }).screen, 'closed')
  const results = { responders: 3, rows: [{ label: 'Red', count: 1, percent: 33 }, { label: 'Blue', count: 2, percent: 67 }, { label: 'Green', count: 0, percent: 0 }] }
  const result = logic.screenModel({ view: viewWith(pollActivity('revealed', { results })), mine: { choices: [1] } })
  assert.equal(result.screen, 'result')
  assert.equal(result.mine, 'Blue')
  assert.deepEqual(result.rows.map((r) => r.mine), [false, true, false])
  assert.equal(logic.screenModel({ view: viewWith(pollActivity('revealed', { results })) }).mine, null)
  assert.equal(logic.screenModel({ view: viewWith(null, 'ended') }).screen, 'ended')
  // A kind this page does not know (a wave 2 Learn check): the waiting screen, never a broken input.
  assert.equal(logic.screenModel({ view: viewWith({ ...pollActivity('open'), kind: 'learn.quiz' }) }).screen, 'wait')
  // Rating and pulse.
  const rating = { id: 'r', kind: 'rating', publicPart: { question: 'How useful?', low: 'Not at all', high: 'Very' }, status: 'open' }
  assert.deepEqual(logic.inputOf(rating, { value: 4 }).options.map((o) => o.picked), [false, false, false, true, false])
  assert.equal(logic.answerText(rating, { value: 4 }), '4 out of 5')
  assert.deepEqual(logic.mineOf(rating, { value: 4 }), [3])
  const pulse = { id: 'p', kind: 'pulse', publicPart: { question: 'How is the pace?', choices: [{ value: 'slow', label: 'Too slow' }, { value: 'right', label: 'Just right' }, { value: 'fast', label: 'Too fast' }] }, status: 'open' }
  assert.deepEqual(logic.inputOf(pulse, null).options.map((o) => o.label), ['Too slow', 'Just right', 'Too fast'])
  assert.deepEqual(logic.mineOf(pulse, { value: 'fast' }), [2])
})

test('logic: answers, questions and names are checked as the server checks them; reactions 1/s; errors in sentences', () => {
  const single = pollActivity('open')
  const multi = pollActivity('open', { publicPart: { question: 'Which?', options: ['A', 'B', 'C'], multi: true } })
  assert.deepEqual(logic.responseOf(single, [2]), { choices: [2] })
  assert.deepEqual(logic.responseOf(multi, [2, 0, 2]), { choices: [0, 2] })
  assert.equal(logic.checkAnswer(single, { choices: [] }), 'Pick an option.')
  assert.equal(logic.checkAnswer(multi, { choices: [] }), 'Pick at least one option.')
  assert.equal(logic.checkAnswer(single, { choices: [0, 1] }), 'Pick one option.')
  assert.equal(logic.checkAnswer(single, { choices: [7] }), 'That option is not in this poll.')
  assert.equal(logic.checkAnswer(single, { choices: [1] }), null)
  assert.equal(logic.checkAnswer({ kind: 'rating' }, { value: 6 }), 'Pick a number from 1 to 5.')
  assert.equal(logic.checkAnswer({ kind: 'pulse' }, { value: 'right' }), null)
  assert.deepEqual(logic.checkQuestion('  Is   lunch included? '), { ok: true, text: 'Is lunch included?' })
  assert.equal(logic.checkQuestion('   ').ok, false)
  assert.equal(logic.checkQuestion('x'.repeat(280)).ok, true)
  assert.equal(logic.checkQuestion('x'.repeat(281)).error, 'Keep your question to 280 characters.')
  assert.equal(logic.checkNickname('').ok, false)
  assert.equal(logic.checkNickname('x'.repeat(25)).ok, false)
  assert.deepEqual(logic.checkNickname(' Ann '), { ok: true, name: 'Ann' })
  const list = [{ id: 'a', upvotes: 5, at: 1 }, { id: 'b', upvotes: 1, at: 3 }, { id: 'c', upvotes: 2, at: 2 }]
  assert.deepEqual(logic.sortQuestions(list, 'top').map((q) => q.id), ['a', 'b', 'c'], 'Top keeps the view\'s order')
  assert.deepEqual(logic.sortQuestions(list, 'new').map((q) => q.id), ['b', 'c', 'a'])
  assert.equal(logic.reactionAllowed(0, 5), true)
  assert.equal(logic.reactionAllowed(1000, 1999), false)
  assert.equal(logic.reactionAllowed(1000, 2000), true)
  assert.deepEqual(logic.PHONE_REACTIONS, REACTIONS.map(({ key, label, symbol }) => ({ key, label, symbol })))
  assert.equal(logic.errorText(404, { error: 'room_not_found', message: 'No open room has that code.' }), "That code isn't open. Check the screen and try again.")
  assert.equal(logic.errorText(0), "Can't reach the server. Check your connection and try again.")
  assert.equal(logic.errorText(429, { error: 'rate_limited', message: 'Too many tries. Wait a minute and try again.' }), 'Too many tries. Wait a minute and try again.')
  assert.equal(logic.errorText(404, { error: 'ROOMS_OFF' }), ROOMS_OFF)
  assert.equal(logic.errorText(500, null), "That didn't work. Try again.")
})

// ── The page against the real routes ────────────────────────────────────────────────────────────────────────

async function roomServer(t, { guestsAllowed, userOf } = {}) {
  const collections = roomCollections()
  const rooms = createRooms({ collections, serverKey: 'test-server-key-phone', origin: () => 'https://app.example', ...(guestsAllowed && { guestsAllowed }) })
  const feeds = createRoomFeeds({
    store: rooms,
    watch: pollWatch(async (roomId) => (await collections.rooms.findOne({ _id: roomId }, { projection: { rev: 1 } }))?.rev ?? null, { intervalMs: 20 }),
    timing: { ...ROOM_FEED_TIMING, batchMs: 20, tallyMs: 20 },
  })
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: rooms, feeds, on: () => true, ...(userOf && { userOf }) }))
  mountPhonePage(app, { on: () => true, script: () => SCRIPT, nonce: () => 'pageNonce' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(
    () =>
      new Promise((resolve) => {
        feeds.stop()
        server.closeAllConnections?.()
        server.close(resolve)
      })
  )
  const base = `http://127.0.0.1:${server.address().port}`
  const page = async (path) => (await fetch(base + path)).text()
  return { rooms, collections, base, page }
}

const codeOf = (opened) => opened.code.replace('-', '')
const kOf = (opened) => opened.link.split('#k=')[1]
const heading = (p) => p.byId('answer-heading')?.textContent
const buttonNamed = (p, name) => p.document.body.querySelectorAll('button').find((b) => b.textContent === name || b.getAttribute('aria-label') === name)

test('phone page: join by the QR link, answer, change, reveal shows my answer; reload resumes; #k stays out of every address', async (t) => {
  const s = await roomServer(t)
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, caption: 'Welcome' })
  const roomId = opened.room.roomId
  const code = codeOf(opened)
  const k = kOf(opened)
  const html = await s.page(`/j/${code}`)
  const storage = fakeStorage()
  const p = runPhonePage({ html, script: SCRIPT, base: s.base, path: `/j/${code}`, hash: `#k=${k}`, storage })
  t.after(() => p.close())

  await waitFor(p, () => heading(p) === 'Look up at the screen', 'the waiting screen')
  assert.equal(p.byId('join-screen').hidden, true)
  assert.ok(p.text().includes('Welcome'), 'the step caption')
  // The secret: read from the fragment, sent once in the join request's body, never in an address or a header.
  const withSecret = p.calls.filter((c) => JSON.stringify(c).includes(k))
  assert.equal(withSecret.length, 1)
  assert.equal(withSecret[0].url, '/j/api/join')
  assert.equal(withSecret[0].method, 'POST')
  assert.deepEqual(JSON.parse(withSecret[0].body), { code, k })
  for (const c of p.calls) assert.ok(!c.url.includes(k) && !JSON.stringify(c.headers).includes(k))
  assert.ok(p.calls.every((c) => c.url.startsWith('/j/api/')), 'only this server\'s /j/api')
  assert.deepEqual(p.replaced[0], `/j/${code}`, 'the fragment is taken out of the address at once')
  // localStorage: the seat key and nothing else.
  assert.deepEqual([...storage.entries.keys()], [`slatebox.seat.${code}`])
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(`slatebox.seat.${code}`))).sort(), ['exp', 'roomId', 'seatToken'])
  assert.equal(p.calls.filter((c) => c.url.endsWith('/feed')).length >= 1, true, 'following the feed')
  assert.ok(p.calls.find((c) => c.url.endsWith('/feed')).headers.Authorization.startsWith('Seat '))

  // The host opens a poll: the question shows, and focus moves to its heading.
  await s.rooms.openActivity(roomId, HOST, { activity: { id: 'q1', kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue', 'Green'] } } })
  await waitFor(p, () => heading(p) === 'Which first?', 'the poll')
  assert.equal(p.document.activeElement, p.byId('answer-heading'), 'focus on the new activity\'s heading')
  const radios = p.byId('panel-answer').querySelectorAll('input')
  assert.deepEqual(radios.map((r) => r.getAttribute('type')), ['radio', 'radio', 'radio'])
  assert.deepEqual(radios.map((r) => p.document.body.querySelector(`label[for=${r.id}]`)?.textContent), ['Red', 'Blue', 'Green'], 'every option has its label')
  // Sending nothing says what is missing.
  buttonNamed(p, 'Send answer').click()
  await waitFor(p, () => p.text().includes('Pick an option.'), 'the error')
  radios[0].click()
  buttonNamed(p, 'Send answer').click()
  await waitFor(p, () => p.text().includes('Locked in. Change answer?'), 'locked in')
  assert.ok(p.text().includes('Your answer: Red'))
  // Feedback is fun: what was sent pops and a small burst of confetti (CSS only, aria-hidden) plays over the page.
  const burst = p.document.body.querySelector('[data-celebration]')
  assert.ok(burst, 'a burst after sending')
  assert.equal(burst.getAttribute('data-celebration'), 'small')
  assert.equal(burst.getAttribute('aria-hidden'), 'true')
  assert.equal(burst.children.length, 14)
  assert.match(p.byId('panel-answer').querySelector('.locked').getAttribute('class'), /\bpop\b/)
  // Change it.
  buttonNamed(p, 'Change answer').click()
  await waitFor(p, () => buttonNamed(p, 'Change my answer'), 'the change form')
  assert.equal(p.byId('panel-answer').querySelectorAll('input')[0].checked, true, 'my answer is picked')
  p.byId('panel-answer').querySelectorAll('input')[1].click()
  buttonNamed(p, 'Change my answer').click()
  await waitFor(p, () => p.text().includes('Your answer: Blue'), 'the changed answer')
  const tally = [...s.collections.tallies.docs.values()][0]
  assert.equal(tally.counts.c0, 0)
  assert.equal(tally.counts.c1, 1)

  // Reveal: the results, and mine marked.
  await s.rooms.reveal(roomId, HOST)
  await waitFor(p, () => p.byId('panel-answer').querySelector('ul.bars'), 'the results')
  assert.ok(p.text().includes('Your answer: Blue'))
  const rows = p.byId('panel-answer').querySelectorAll('li')
  assert.equal(rows.length, 3)
  assert.equal(rows[1].getAttribute('class'), 'mine')
  assert.ok(rows[1].textContent.includes('100% (1 person)'))
  p.close()

  // Reload: no fragment now; the kept seat resumes through /me, no second join.
  const again = runPhonePage({ html, script: SCRIPT, base: s.base, path: `/j/${code}`, storage })
  t.after(() => again.close())
  await waitFor(again, () => again.byId('panel-answer')?.querySelector('ul.bars'), 'the results after a reload')
  assert.ok(again.text().includes('Your answer: Blue'), 'my answer, from /me')
  assert.equal(again.calls.filter((c) => c.url === '/j/api/join').length, 0)
  assert.equal(again.calls[0].url, `/j/api/rooms/${roomId}/me`)
  assert.equal(s.collections.rooms.docs.get(roomId).seatCount, 1, 'still one seat')

  // The next activity: rating as large buttons; one tap sends.
  await s.rooms.openActivity(roomId, HOST, { activity: { id: 'q2', kind: 'rating', publicPart: { question: 'How useful?', low: 'Not at all', high: 'Very' } } })
  await waitFor(again, () => heading(again) === 'How useful?', 'the rating')
  assert.ok(again.text().includes('1 means Not at all. 5 means Very.'))
  buttonNamed(again, '4 out of 5').click()
  await waitFor(again, () => again.text().includes('Your answer: 4 out of 5'), 'the rating answer')

  // The room ends: the ended screen, and the seat is gone from localStorage.
  await s.rooms.end(roomId, HOST)
  await waitFor(again, () => again.text().includes('This room has ended'), 'the end')
  assert.equal(storage.length, 0)
})

test('phone page: with reduced motion, sending an answer or a question adds no pop and no confetti; the words still say it', async (t) => {
  const s = await roomServer(t)
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, caption: 'Welcome' })
  const p = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${codeOf(opened)}`, hash: `#k=${kOf(opened)}` })
  t.after(() => p.close())
  p.window.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' })
  await waitFor(p, () => heading(p) === 'Look up at the screen', 'the waiting screen')
  await s.rooms.openActivity(opened.room.roomId, HOST, { activity: { id: 'q1', kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue'] } } })
  await waitFor(p, () => heading(p) === 'Which first?', 'the poll')
  p.byId('panel-answer').querySelectorAll('input')[0].click()
  buttonNamed(p, 'Send answer').click()
  await waitFor(p, () => p.text().includes('Locked in. Change answer?'), 'locked in')
  assert.equal(p.document.body.querySelector('[data-celebration]'), null, 'no confetti')
  assert.doesNotMatch(p.byId('panel-answer').querySelector('.locked').getAttribute('class'), /\bpop\b/)
  buttonNamed(p, 'Questions').click()
  p.byId('ask').value = 'Is lunch included?'
  buttonNamed(p, 'Ask').click()
  await waitFor(p, () => p.text().includes('Waiting for the host'), 'my pending question')
  assert.equal(p.document.body.querySelector('[data-celebration]'), null, 'no confetti for a question either')
  assert.doesNotMatch(buttonNamed(p, 'Ask').getAttribute('class'), /\bpop\b/)
  // The page's own CSS stills everything too, should a burst ever be drawn.
  assert.match(phonePage({ nonce: NONCE }), /prefers-reduced-motion: reduce\) \{[^}]*animation: none !important; \} \.confetti \{ display: none; \}/)
  p.close()
})

test('phone page: questions (moderated, Top/New, upvote), reactions at most 1/s, a typed code, a nickname room', async (t) => {
  const s = await roomServer(t)
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, settings: {}, mode: 'workshop' })
  const roomId = opened.room.roomId
  const code = codeOf(opened)
  const html = await s.page('/j')
  const storage = fakeStorage()
  const p = runPhonePage({ html, script: SCRIPT, base: s.base, path: '/j', storage })
  t.after(() => p.close())
  // A wrong code: a sentence, focus back in the field.
  p.byId('code').value = 'ZZZ-ZZZ'
  p.byId('join-form').dispatch('submit')
  await waitFor(p, () => p.byId('join-error').textContent, 'the error')
  assert.equal(p.byId('join-error').textContent, "That code isn't open. Check the screen and try again.")
  assert.equal(p.document.activeElement, p.byId('code'))
  // The right one, typed loosely.
  p.byId('code').value = `${code.slice(0, 3).toLowerCase()} ${code.slice(3)}`
  p.byId('join-form').dispatch('submit')
  // A nickname room: the name screen, a made-up name filled in.
  await waitFor(p, () => p.byId('nickname'), 'the name screen')
  assert.match(p.byId('nickname').value, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{2}$/)
  assert.deepEqual(p.replaced, [`/j/${code}`], 'the address now carries the code, for a reload')
  p.byId('nickname').value = 'Ann'
  buttonNamed(p, 'Continue').click()
  await waitFor(p, () => heading(p) === 'Look up at the screen', 'the room')
  assert.ok(p.text().includes('as Ann'))
  assert.equal([...s.collections.seats.docs.values()][0].nickname, 'Ann')

  // Questions: ask (waits for the host), the host shows it, upvote.
  buttonNamed(p, 'Questions').click()
  assert.equal(p.byId('panel-questions').hidden, false)
  assert.equal(p.document.activeElement, p.byId('questions-heading'))
  buttonNamed(p, 'Ask').click()
  await waitFor(p, () => p.text().includes('Type a question first.'), 'the empty-question error')
  assert.equal(p.byId('ask').getAttribute('maxlength'), '280')
  p.byId('ask').value = 'Is lunch included?'
  buttonNamed(p, 'Ask').click()
  await waitFor(p, () => p.text().includes('Waiting for the host'), 'my pending question')
  assert.ok(p.text().includes('No questions yet.'), 'the room does not see it yet')
  assert.ok(p.document.body.querySelector('[data-celebration]'), 'a question sent: a small burst')
  const [question] = await s.rooms.hostQuestions(roomId, HOST)
  await s.rooms.moderateQuestion(roomId, HOST, question.id, 'shown')
  await waitFor(p, () => p.document.body.querySelector('button.vote'), 'the shown question')
  assert.ok(!p.text().includes('Waiting for the host'))
  const vote = p.document.body.querySelector('button.vote')
  assert.equal(vote.getAttribute('aria-label'), 'Upvote. 0 votes')
  vote.click()
  await waitFor(p, () => p.document.body.querySelector('button.vote')?.getAttribute('aria-label') === 'Upvote. 1 vote', 'the upvote')
  assert.equal(p.document.body.querySelector('button.vote').getAttribute('aria-pressed'), 'true')
  buttonNamed(p, 'New').click()
  assert.equal(buttonNamed(p, 'New').getAttribute('aria-pressed'), 'true')

  // Reactions: two taps in a row send one.
  const like = buttonNamed(p, 'Like')
  like.click()
  like.click()
  buttonNamed(p, 'Wow').click()
  await waitFor(p, () => p.byId('live').textContent === 'Like sent.', 'the reaction')
  assert.equal(p.calls.filter((c) => c.url.endsWith('/react')).length, 1)
  assert.equal(p.calls.filter((c) => c.url.endsWith('/react')).map((c) => JSON.parse(c.body).reaction)[0], 'like')
  assert.deepEqual([...storage.entries.keys()], [`slatebox.seat.${code}`])
})

test('phone page: classroom mode hides typed questions unless the teacher allows them; no sign-in prompt', async (t) => {
  const s = await roomServer(t)
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, settings: { classroom: true, identity: 'nickname' } })
  const p = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${codeOf(opened)}`, hash: `#k=${kOf(opened)}` })
  t.after(() => p.close())
  await waitFor(p, () => heading(p) === 'Look up at the screen', 'the room')
  assert.equal(p.byId('nickname'), null, 'made-up names only: no name field')
  buttonNamed(p, 'Questions').click()
  assert.equal(p.byId('ask'), null, 'no typing')
  p.close()
  const allowed = await s.rooms.open({ slate: { ...SLATE, _id: 's2', shareId: 'share2' }, hostUserId: HOST, settings: { classroom: true, freeText: true } })
  const q = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${codeOf(allowed)}`, hash: `#k=${kOf(allowed)}` })
  t.after(() => q.close())
  await waitFor(q, () => heading(q) === 'Look up at the screen', 'the room')
  assert.ok(q.byId('ask'), 'the teacher allowed typing')
  q.close()
  const signed = await s.rooms.open({ slate: { ...SLATE, _id: 's3', shareId: 'share3' }, hostUserId: HOST, settings: { classroom: true, identity: 'signedIn' } })
  const r = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${codeOf(signed)}`, hash: `#k=${kOf(signed)}` })
  t.after(() => r.close())
  await waitFor(r, () => r.text().includes('Ask your teacher how to join this room.'), 'the classroom sign-in screen')
  assert.equal(r.document.body.querySelector('a.button'), null, 'no sign-in link')
})

test('phone page: a sign-in room sends a guest to sign in and back; a signed-in phone joins with its login token', async (t) => {
  const users = { 'a-real-meteor-login-token-1234': 'user-1' }
  const s = await roomServer(t, { userOf: async (req) => users[req.headers['x-slatebox-login-token']] ?? null })
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, settings: { identity: 'signedIn' } })
  const code = codeOf(opened)
  const guest = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${code}`, hash: `#k=${kOf(opened)}` })
  t.after(() => guest.close())
  await waitFor(guest, () => guest.document.body.querySelector('a.button'), 'the sign-in link')
  assert.equal(guest.document.body.querySelector('a.button').getAttribute('href'), `/login?phone=${code}`)
  assert.equal(guest.calls.filter((c) => c.url === '/j/api/join').length, 1)
  assert.ok(!('X-Slatebox-Login-Token' in guest.calls[0].headers), 'an anonymous try first')
  guest.close()
  const storage = fakeStorage(new Map([['Meteor.loginToken', 'a-real-meteor-login-token-1234']]))
  const member = runPhonePage({ html: await s.page('/j'), script: SCRIPT, base: s.base, path: `/j/${code}`, storage })
  t.after(() => member.close())
  await waitFor(member, () => heading(member) === 'Look up at the screen', 'the room')
  const joins = member.calls.filter((c) => c.url === '/j/api/join')
  assert.equal(joins.length, 2)
  assert.equal(joins[1].headers['X-Slatebox-Login-Token'], 'a-real-meteor-login-token-1234')
  const seat = [...s.collections.seats.docs.values()][0]
  assert.equal(seat.kind, 'user')
  assert.equal(seat.userId, 'user-1')
  assert.deepEqual([...storage.entries.keys()].sort(), ['Meteor.loginToken', `slatebox.seat.${code}`], 'the page added only its seat')
})

test('routes: join and /me carry the room\'s phone settings; only a sign-in room reads who is signed in; rename', async (t) => {
  let asked = 0
  const s = await roomServer(t, { userOf: async () => { asked += 1; return 'user-2' } })
  const opened = await s.rooms.open({ slate: SLATE, hostUserId: HOST, settings: {}, mode: 'workshop' })
  const post = (path, body, headers = {}) => fetch(s.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const joined = await (await post('/j/api/join', { code: opened.code, k: kOf(opened) }, { 'X-Slatebox-Login-Token': 'a-real-meteor-login-token-1234' })).json()
  assert.deepEqual(joined.room, { identity: 'nickname', classroom: false, qa: true, freeText: true, reactions: true })
  assert.equal(asked, 0, 'a room that does not ask for sign-in never reads the login token')
  assert.equal([...s.collections.seats.docs.values()][0].userId, null)
  const seat = { Authorization: `Seat ${joined.seatToken}` }
  const me = await (await fetch(`${s.base}/j/api/rooms/${joined.roomId}/me`, { headers: seat })).json()
  assert.deepEqual(me.room, joined.room)
  const renamed = await post(`/j/api/rooms/${joined.roomId}/nickname`, { nickname: '  Bea  ' }, seat)
  assert.equal(renamed.status, 200)
  assert.deepEqual(await renamed.json(), { nickname: 'Bea' })
  assert.equal((await post(`/j/api/rooms/${joined.roomId}/nickname`, { nickname: 'Bea' })).status, 401, 'a seat only')
  const anon = await s.rooms.open({ slate: { ...SLATE, _id: 's2', shareId: 'share2' }, hostUserId: HOST })
  const a = await (await post('/j/api/join', { code: anon.code, k: kOf(anon) })).json()
  const refused = await post(`/j/api/rooms/${a.roomId}/nickname`, { nickname: 'Bea' }, { Authorization: `Seat ${a.seatToken}` })
  assert.equal(refused.status, 409)
  assert.equal((await refused.json()).error, 'names_off')
  const signed = await s.rooms.open({ slate: { ...SLATE, _id: 's3', shareId: 'share3' }, hostUserId: HOST, settings: { identity: 'signedIn', classroom: true } })
  const blocked = await post('/j/api/join', { code: signed.code, k: kOf(signed) })
  assert.equal(blocked.status, 403)
  assert.deepEqual(await blocked.json(), { error: 'sign_in_required', message: 'This room asks people to sign in to Slatebox first.', classroom: true })
})
