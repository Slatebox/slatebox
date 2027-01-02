// A change the person made is never lost when the page goes away (imports/api/common/leave-save.mjs): r32 TEST walk
// 2026-12-16, a marker dropped on a course stop on a phone came back empty after a reload in 2 of 7 runs (an answer on
// its way while the connection dropped), and a canvas edit waits 500 ms before its save. Every unanswered write goes
// once more over HTTP (keepalive) as the page is hidden; the server runs the same method for the same person.
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { KEPT_ANSWERS_KEY, KEPT_ANSWERS_MAX_AGE_MS, LEAVE_SAVE_MAX_BYTES, LEAVE_SAVE_METHODS, LEAVE_SAVE_PATH, closeTextBox, createLeaveSaves, keptAnswers, leaveSaveBody, listenForLeave, settleKeptAnswers } from '../web/app/imports/api/common/leave-save.mjs'
import { handleLeaveSave } from '../web/app/server/leave-save-server.mjs'
import { createAnswerSync } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { applySavePatch, saveBaseOf } from '../web/app/imports/api/common/slate-save-patch.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const posted = () => {
  const sent = []
  return { sent, saves: createLeaveSaves({ post: (text) => sent.push(JSON.parse(text)) }) }
}

test('a call in flight goes again as the page is hidden, once, and not after Meteor answered it', () => {
  const { sent, saves } = posted()
  const done = saves.inFlight({ method: 'learn.respond', input: { itemId: 'c', componentId: 'b', answer: { t: 'values', at: { me: 35 } } }, options: { idempotencyKey: 'k1' } })
  assert.equal(saves.leave(), 1)
  assert.deepEqual(sent[0], { method: 'learn.respond', input: { itemId: 'c', componentId: 'b', answer: { t: 'values', at: { me: 35 } } }, options: { idempotencyKey: 'k1' } })
  // a reload fires visibilitychange (hidden) and then pagehide: the same call is not sent twice
  assert.equal(saves.leave(), 0)
  done()
  const later = saves.inFlight({ method: 'learn.respond', input: { itemId: 'c' } })
  later()
  assert.equal(saves.leave(), 0, 'an answered call is not sent')
  assert.equal(sent.length, 1)
})

test('a watched key: its write as the page holds it now, at every hide, never the same body twice', () => {
  const { sent, saves } = posted()
  let body = null
  saves.watch('slate:s1', () => body)
  assert.equal(saves.leave(), 0, 'nothing waits: nothing sent')
  body = { method: 'slates.update', input: { slate: { options: { id: 's1' } }, patch: { v: 1, n: 1 } } }
  // the page leaves inside the save's 500 ms wait
  assert.equal(saves.leave(), 1)
  // a reload fires visibilitychange (hidden), then pagehide: the same write once
  assert.equal(saves.leave(), 0)
  body = { method: 'slates.update', input: { slate: { options: { id: 's1' } }, patch: { v: 1, n: 2 } } }
  assert.equal(saves.leave(), 1, 'a later change goes at the next hide')
  body = null
  assert.equal(saves.leave(), 0, 'saved meanwhile: nothing')
  assert.deepEqual(sent.map((b) => b.input.patch.n), [1, 2])
})

test('flush(key) sends a key at once (the canvas closing inside the app); build null or throwing sends nothing', () => {
  const { sent, saves } = posted()
  let body = null
  const stop = saves.watch('slate:a', () => body)
  assert.equal(saves.flush('slate:a'), false, 'nothing waits: nothing')
  body = { method: 'slates.update', input: { slate: { options: { id: 'a' } }, patch: { v: 1 } } }
  assert.equal(saves.flush('slate:a'), true)
  assert.equal(saves.flush('slate:a'), false)
  saves.watch('slate:b', () => { throw new Error('gone') })
  assert.equal(saves.leave(), 0)
  stop()
  body = { method: 'slates.update', input: { slate: { options: { id: 'a' } }, patch: { v: 2 } } }
  assert.equal(saves.flush('slate:a'), false, 'a key no longer watched sends nothing')
  assert.equal(saves.leave(), 0)
  assert.equal(sent.length, 1)
})

test('a move queued behind the answer in flight goes too, the same body once', () => {
  const { sent, saves } = posted()
  let input = { itemId: 'c', componentId: 'b', answer: { t: 'values', at: { me: 40 } } }
  saves.watch('answer:b', () => input && { method: 'learn.respond', input })
  assert.equal(saves.leave(), 1)
  assert.equal(saves.leave(), 0)
  input = { ...input, answer: { t: 'values', at: { me: 45 } } }
  assert.equal(saves.leave(), 1)
  input = null
  assert.equal(saves.leave(), 0)
  assert.deepEqual(sent.map((b) => b.input.answer.at.me), [40, 45])
})

test('only the named methods go, and never a body over the keepalive budget', () => {
  assert.deepEqual([...LEAVE_SAVE_METHODS], ['slates.update', 'learn.respond', 'security.set', 'asks.leave'])
  assert.equal(LEAVE_SAVE_PATH, '/sb/leave-save')
  assert.equal(leaveSaveBody({ method: 'users.delete', input: {} }), null)
  assert.equal(leaveSaveBody({ method: 'learn.respond', input: null }), null)
  assert.equal(leaveSaveBody({ method: 'learn.respond', input: { text: 'x'.repeat(LEAVE_SAVE_MAX_BYTES) } }), null)
  assert.ok(LEAVE_SAVE_MAX_BYTES < 64 * 1024, 'keepalive requests share 64 KiB')
  assert.deepEqual(JSON.parse(leaveSaveBody({ method: 'learn.respond', input: { a: 1 }, options: { idempotencyKey: 'k', other: 1 } })), { method: 'learn.respond', input: { a: 1 }, options: { idempotencyKey: 'k' } })
  const { sent, saves } = posted()
  saves.inFlight({ method: 'learn.respond', input: { text: 'x'.repeat(LEAVE_SAVE_MAX_BYTES) } })
  assert.equal(saves.leave(), 0)
  assert.equal(sent.length, 0)
})

test('the page listens for pagehide and a hidden document, never unload or beforeunload (bfcache)', () => {
  const added = []
  const removed = []
  const doc = { visibilityState: 'visible', addEventListener: (t, f) => added.push(['doc', t, f]), removeEventListener: (t) => removed.push(['doc', t]) }
  const win = { document: doc, addEventListener: (t, f) => added.push(['win', t, f]), removeEventListener: (t) => removed.push(['win', t]) }
  const heard = []
  const stop = listenForLeave(win, (why) => heard.push(why))
  assert.deepEqual(added.map(([o, t]) => `${o}:${t}`), ['win:pagehide', 'doc:visibilitychange'])
  const fire = (o, t) => added.find(([oo, tt]) => oo === o && tt === t)[2]()
  fire('doc', 'visibilitychange')
  assert.deepEqual(heard, [], 'visible again: nothing')
  doc.visibilityState = 'hidden'
  fire('doc', 'visibilitychange')
  fire('win', 'pagehide')
  assert.deepEqual(heard, ['hidden', 'pagehide'])
  stop()
  assert.deepEqual(removed.map(([o, t]) => `${o}:${t}`), ['win:pagehide', 'doc:visibilitychange'])
  // nowhere in the leave save's files
  for (const file of ['web/app/imports/api/common/leave-save.mjs', 'web/app/imports/api/client/leaveSave.js'])
    assert.doesNotMatch(read(file).replace(/^\s*\/\/.*$/gm, ''), /['"](unload|beforeunload)['"]/, file)
})

test('words in a note\'s open text box go with a page that goes; in a tab that is only hidden the box stays open', () => {
  const { sent, saves } = posted()
  const words = { note: 'Plan', box: 'Plan B', open: true }
  const box = { classList: { contains: (name) => name === 'sb-inline-editor' }, blur: () => { words.note = words.box; words.open = false } }
  const heard = {}
  const doc = { visibilityState: 'hidden', get activeElement() { return words.open ? box : null }, addEventListener: (type, fn) => { heard[type] = fn }, removeEventListener() {} }
  const win = { document: doc, addEventListener: (type, fn) => { heard[type] = fn }, removeEventListener() {} }
  saves.watch('slate:a', () => (words.note === 'Plan' ? null : { method: 'slates.update', input: { slate: { options: { id: 'a' } }, patch: { v: 1, words: words.note } } }))
  // as leaveSave.js listens
  assert.match(read('web/app/imports/api/client/leaveSave.js'), /listenForLeave\(window, \(why\) => \{\n[^\n]*\n\s*try \{ if \(why === 'pagehide'\) closeTextBox\(window\.document\) \} finally \{ leaveSaves\.leave\(\) \}\n\s*\}\)/)
  listenForLeave(win, (why) => { try { if (why === 'pagehide') closeTextBox(win.document) } finally { saves.leave() } })
  heard.visibilitychange()
  assert.deepEqual([doc.activeElement, sent.length], [box, 0])
  heard.pagehide()
  assert.deepEqual([doc.activeElement, sent.map((one) => one.input.patch.words)], [null, ['Plan B']])
  // a box that cannot put its words on the note takes nothing else along: what waits is sent all the same
  Object.assign(words, { note: 'Plan C', open: true })
  box.blur = () => { throw new Error('the note is gone') }
  assert.throws(() => heard.pagehide(), /the note is gone/)
  assert.deepEqual(sent.map((one) => one.input.patch.words), ['Plan B', 'Plan C'])
  // any other field, and no field at all, are left as they are
  const field = { classList: { contains: () => false }, blur: () => assert.fail('not a note\'s text box') }
  closeTextBox({ activeElement: field }); closeTextBox({ activeElement: null }); closeTextBox(undefined)
})

test('the text box of a note is the one the engine opens, and it saves as it loses focus', () => {
  const folder = new URL('../web/app/node_modules/slateboxjs/dist/', import.meta.url)
  const files = readdirSync(folder).filter((name) => name.endsWith('.mjs')).map((name) => readFileSync(new URL(name, folder), 'utf8'))
  assert.ok(files.some((one) => one.includes('sb-inline-editor') && /addEventListener\(["'`]blur["'`],\s*\(\)\s*=>\s*\w+\((true|!0)\)\)/.test(one)))
})

// ---------------------------------------------------------------- the server's door
const door = (over = {}) => {
  const ran = []
  return {
    ran,
    deps: {
      userIdOfToken: async (token) => (token === 'tok-'.padEnd(24, 'x') ? 'u1' : null),
      slateExists: async (id) => id === 's1',
      run: async (method, userId, input, options) => { ran.push({ method, userId, input, options }); if (input?.fail) throw Object.assign(new Error('no'), { reason: 'You do not have permission to save this slate.' }) },
      allow: () => true,
      address: '10.0.0.1',
      ...over,
    },
  }
}
const TOKEN = 'tok-'.padEnd(24, 'x')
const patchBody = (extra = {}) => ({ method: 'slates.update', input: { slate: { options: { id: 's1', name: 'big' }, shareId: 'sh1', nodes: [{ options: { id: 'n' } }] }, patch: { v: 1, changed: [], added: [], removed: [], order: null, options: {} }, keepProof: 'proof', guestCollaboratorId: 'g', nativeConversationRevision: 2, ...extra } })

// ---------------------------------------------------------------- course answers kept in the tab (r34/r35 TEST walks)
// 3 course drops in 160 made while the connection was down came back empty after an immediate reload: the request the
// page sent as it went was lost (a phone between networks) or reached the server after the next page had read the
// course. The tab keeps the answer until Meteor answers it; the next course page settles it before it reads the course.
const sessionStore = () => {
  const items = new Map()
  return { items, getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => { items.set(k, String(v)) }, removeItem: (k) => { items.delete(k) } }
}
const answerBody = (me, key) => ({ method: 'learn.respond', input: { itemId: 'c', componentId: 'b', stepId: 's', answer: { t: 'values', at: { me } } }, ...(key && { options: { idempotencyKey: key } }) })

test('a course answer is kept in the tab from the moment it is sent until Meteor answers it', () => {
  const store = sessionStore()
  let who = 'u1'
  const kept = keptAnswers(store, { user: () => who })
  const sent = []
  const saves = createLeaveSaves({ post: (text) => sent.push(text), keep: (t) => kept.keep(t), forget: (t) => kept.forget(t) })
  const done = saves.inFlight(answerBody(35, 'k1'))
  // kept before any hide: a page that goes without one (or whose request is lost) still has it
  assert.deepEqual(kept.mine().map((t) => JSON.parse(t).input.answer.at.me), [35])
  assert.equal(saves.leave(), 1)
  assert.equal(kept.mine().length, 1, 'the same key is kept once')
  done()
  assert.deepEqual(kept.mine(), [], 'answered on the connection: nothing to settle')
  assert.equal(store.getItem(KEPT_ANSWERS_KEY), null)
  // only a course answer with its key: a canvas patch or a keyless answer is never kept
  saves.inFlight({ method: 'slates.update', input: { slate: { options: { id: 's1' } }, patch: { v: 1 } } })
  saves.inFlight(answerBody(40, null))
  assert.deepEqual(kept.mine(), [])
  // another person signed in on this tab never settles the first one's answer
  saves.inFlight(answerBody(50, 'k2'))
  who = 'u2'
  assert.deepEqual(kept.mine(), [])
  who = 'u1'
  assert.equal(kept.mine().length, 1)
})

test('a course move queued behind the one in flight is kept as it goes at the hide', () => {
  const store = sessionStore()
  const kept = keptAnswers(store, { user: () => 'u1' })
  const saves = createLeaveSaves({ post: () => {}, keep: (t) => kept.keep(t), forget: (t) => kept.forget(t) })
  let body = null
  saves.watch('answer:b', () => body)
  body = answerBody(45, 'k-w')
  assert.equal(saves.leave(), 1)
  assert.deepEqual(kept.mine().map((t) => JSON.parse(t).options.idempotencyKey), ['k-w'])
})

test('kept answers age out, a broken or missing store keeps nothing and never throws', () => {
  let clock = 1000
  const store = sessionStore()
  const kept = keptAnswers(store, { user: () => 'u1', now: () => clock })
  assert.equal(kept.keep(JSON.stringify(answerBody(35, 'k1'))), true)
  clock += KEPT_ANSWERS_MAX_AGE_MS
  assert.deepEqual(kept.mine(), [], 'too old to send again')
  store.setItem(KEPT_ANSWERS_KEY, '{not json')
  assert.deepEqual(kept.mine(), [])
  const none = keptAnswers(null, { user: () => 'u1' })
  assert.equal(none.keep(JSON.stringify(answerBody(35, 'k1'))), false)
  assert.deepEqual(none.mine(), [])
  const full = keptAnswers({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem: () => {} }, { user: () => 'u1' })
  assert.equal(full.keep(JSON.stringify(answerBody(35, 'k1'))), false)
})

test('the next page settles what the tab kept before it reads: the read has the answer even when the hide request was lost', async () => {
  // the server, as the door runs learn.respond: a key runs once (alreadyAnswered), answers are kept per component
  const server = { answers: new Map(), keys: new Set(), runs: 0 }
  const door = async (text) => {
    const answer = await handleLeaveSave({ body: JSON.parse(text), headerToken: TOKEN }, {
      userIdOfToken: async () => 'u1', slateExists: async () => true, allow: () => true,
      alreadyAnswered: async (_u, key) => server.keys.has(key),
      run: async (_m, _u, input, options) => { server.runs += 1; server.keys.add(options.idempotencyKey); server.answers.set(input.componentId, input.answer.at.me) },
    })
    return answer.status
  }
  const store = sessionStore()
  // page 1: the connection is down; the marker is dropped at 35, then moved to 37 behind it; the page reloads and the
  // request it sends as it goes is lost
  const page1 = keptAnswers(store, { user: () => 'u1' })
  const saves = createLeaveSaves({ post: () => { throw new TypeError('Failed to fetch') }, keep: (t) => page1.keep(t), forget: (t) => page1.forget(t) })
  saves.inFlight(answerBody(35, 'k1'))
  let waiting = answerBody(37, 'k2')
  saves.watch('answer:b', () => waiting)
  saves.leave()
  waiting = null
  assert.equal(server.answers.size, 0, 'nothing reached the server')
  // page 2 (the same tab), before learn.enroll reads the course
  const page2 = keptAnswers(store, { user: () => 'u1' })
  assert.deepEqual(await settleKeptAnswers({ kept: page2, send: door }), { settled: 2, left: 0 })
  assert.equal(server.answers.get('b'), 37, 'the read that follows has the last answer')
  assert.deepEqual(page2.mine(), [])
  // the hide request got there after all, later: the door runs neither key again
  await door(JSON.stringify(answerBody(35, 'k1')))
  assert.equal(server.runs, 2)
})

test('settling: a first request still running is waited for (503), one not through or refused for floods stays kept', async () => {
  const store = sessionStore()
  const kept = keptAnswers(store, { user: () => 'u1' })
  // each on a stop of its own (a later answer to the same stop replaces an earlier one: the next test)
  const onStop = (me, key) => { const body = answerBody(me, key); return JSON.stringify({ ...body, input: { ...body.input, componentId: key } }) }
  kept.keep(onStop(35, 'running'))
  kept.keep(onStop(36, 'offline'))
  kept.keep(onStop(37, 'flood'))
  kept.keep(onStop(38, 'refused'))
  const asked = []
  let running = 2
  const send = async (text) => {
    const key = JSON.parse(text).options.idempotencyKey
    asked.push(key)
    if (key === 'running') return running-- > 0 ? 503 : 200
    if (key === 'offline') throw new TypeError('Failed to fetch')
    if (key === 'flood') return 429
    return 409
  }
  const waits = []
  const result = await settleKeptAnswers({ kept, send, wait: async (ms) => { waits.push(ms) } })
  assert.deepEqual(result, { settled: 2, left: 2 })
  assert.deepEqual(asked, ['running', 'running', 'running', 'offline', 'flood', 'refused'], 'oldest first; a running key asked again until answered')
  assert.equal(waits.length, 2)
  assert.deepEqual(kept.mine().map((t) => JSON.parse(t).options.idempotencyKey), ['offline', 'flood'], 'kept for the next page')
  // nothing kept: nothing sent
  const empty = keptAnswers(sessionStore(), { user: () => 'u1' })
  assert.deepEqual(await settleKeptAnswers({ kept: empty, send: async () => { throw new Error('never') } }), { settled: 0, left: 0 })
})

test('a move kept at a lost hide request, then sent over the connection once the tab is back, is never settled over a later answer', async () => {
  const server = { answers: new Map(), keys: new Set() }
  const door = async (text) => {
    const answer = await handleLeaveSave({ body: JSON.parse(text), headerToken: TOKEN }, {
      userIdOfToken: async () => 'u1', slateExists: async () => true, allow: () => true,
      alreadyAnswered: async (_u, key) => server.keys.has(key),
      run: async (_m, _u, input, options) => { server.keys.add(options.idempotencyKey); server.answers.set(input.componentId, input.answer.at.me) },
    })
    return answer.status
  }
  let clock = 1000
  const store = sessionStore()
  const kept = keptAnswers(store, { user: () => 'u1', now: () => clock })
  const saves = createLeaveSaves({ post: () => { throw new TypeError('Failed to fetch') }, keep: (t) => kept.keep(t), forget: (t) => kept.forget(t) })
  // a move queued behind the answer in flight; the tab is hidden while the connection is down (the request is lost)
  let waiting = answerBody(37, 'k-w')
  saves.watch('answer:b', () => waiting)
  saves.leave()
  waiting = null
  assert.equal(kept.mine().length, 1)
  // the tab comes back, the connection too: the queued move goes over it with its own key, then the learner moves on
  clock += 1000
  const sentAgain = saves.inFlight(answerBody(37, 'k3'))
  server.answers.set('b', 37)
  sentAgain()
  clock += 1000
  const later = saves.inFlight(answerBody(40, 'k4'))
  server.answers.set('b', 40)
  later()
  // another stop's kept answer is not touched
  clock += 1000
  kept.keep(JSON.stringify({ ...answerBody(9, 'k-other'), input: { itemId: 'c', componentId: 'other', stepId: 's', answer: { t: 'values', at: { me: 9 } } } }))
  // a reload: the next page settles what the tab kept, and the learner's last answer stays 40
  await settleKeptAnswers({ kept, send: door })
  assert.equal(server.answers.get('b'), 40, 'the move from before is not put back over the later answer')
  assert.equal(server.answers.get('other'), 9)
  // settling itself: an older answer that does not get through is dropped once a later one to its stop is in
  const store2 = sessionStore()
  const kept2 = keptAnswers(store2, { user: () => 'u1' })
  kept2.keep(JSON.stringify(answerBody(50, 'old')))
  kept2.keep(JSON.stringify(answerBody(52, 'new')))
  const statuses = { old: 0, new: 200 }
  await settleKeptAnswers({ kept: kept2, send: async (text) => { const k = JSON.parse(text).options.idempotencyKey; if (!statuses[k]) throw new TypeError('Failed to fetch'); return statuses[k] } })
  assert.deepEqual(kept2.mine(), [], 'the older move is never sent again over the later answer')
})

test('the door says 503 while a first request with the same key is still running', async () => {
  const { deps } = door({ run: async () => { throw Object.assign(new Error('The first request with this key is still running.'), { error: 'request_in_progress' }) } })
  assert.deepEqual(await handleLeaveSave({ body: { method: 'learn.respond', input: { itemId: 'c' }, options: { idempotencyKey: 'k' } }, headerToken: TOKEN }, deps), { status: 503, text: 'Still running.' })
})

test('the door runs the method as the token\'s person, with its idempotency key', async () => {
  const { ran, deps } = door()
  const answer = await handleLeaveSave({ body: { method: 'learn.respond', input: { itemId: 'c', componentId: 'b', answer: 3 }, options: { idempotencyKey: 'k1' } }, headerToken: TOKEN, origin: 'https://test.slatebox.com', host: 'test.slatebox.com' }, deps)
  assert.deepEqual(answer, { status: 200, text: 'Saved.' })
  assert.deepEqual(ran, [{ method: 'learn.respond', userId: 'u1', input: { itemId: 'c', componentId: 'b', answer: 3 }, options: { idempotencyKey: 'k1' } }])
  // a beacon carries the token in its body
  const beacon = await handleLeaveSave({ body: { method: 'learn.respond', input: { itemId: 'c' }, token: TOKEN } }, deps)
  assert.equal(beacon.status, 200)
  assert.equal(ran[1].userId, 'u1')
})

test('a course answer the connection already brought is not run again (a badge check would use up an attempt)', async () => {
  const asked = []
  const { ran, deps } = door({ alreadyAnswered: async (userId, key) => { asked.push([userId, key]); return key === 'done-key' } })
  const body = (key) => ({ method: 'learn.respond', input: { itemId: 'c', componentId: 'b', answer: { placements: [] } }, options: { idempotencyKey: key } })
  assert.deepEqual(await handleLeaveSave({ body: body('done-key'), headerToken: TOKEN }, deps), { status: 200, text: 'Saved.' })
  assert.equal(ran.length, 0, 'the registry holds the key: not run a second time')
  assert.deepEqual(asked, [['u1', 'done-key']])
  assert.equal((await handleLeaveSave({ body: body('new-key'), headerToken: TOKEN }, deps)).status, 200)
  assert.equal(ran.length, 1, 'a key the registry has never seen runs')
  const keyless = await handleLeaveSave({ body: { method: 'learn.respond', input: { itemId: 'c' } }, headerToken: TOKEN }, deps)
  assert.equal(keyless.status, 200)
  assert.equal(ran.length, 2)
  assert.equal(asked.length, 2, 'no key: nothing to look up')
})

test('the door refuses another site, other methods, a bad token, a course answer from no one, and floods', async () => {
  const { ran, deps } = door()
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} }, headerToken: TOKEN, origin: 'https://evil.example', host: 'test.slatebox.com' }, deps)).status, 403)
  assert.equal((await handleLeaveSave({ body: { method: 'users.delete', input: {} }, headerToken: TOKEN }, deps)).status, 400)
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: 'x' }, headerToken: TOKEN }, deps)).status, 400)
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} }, headerToken: 'not-a-real-token-but-long' }, deps)).status, 401)
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} }, headerToken: 'short' }, deps)).status, 401)
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} } }, deps)).status, 401)
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} }, headerToken: TOKEN, size: LEAVE_SAVE_MAX_BYTES + 4096 }, deps)).status, 413)
  const flooded = door({ allow: () => false })
  assert.equal((await handleLeaveSave({ body: { method: 'learn.respond', input: {} }, headerToken: TOKEN }, flooded.deps)).status, 429)
  assert.equal(ran.length + flooded.ran.length, 0)
})

test('words of the Security panel go through the door for the person who typed them, once, and never for nobody', async () => {
  const { ran, deps } = door()
  const body = { method: 'security.set', input: { shareId: 'sh1', lines: { l: { ports: '443' } }, expectedRevision: 4 }, options: { idempotencyKey: 'words-1' } }
  assert.equal((await handleLeaveSave({ body }, deps)).status, 401)
  assert.equal((await handleLeaveSave({ body, headerToken: TOKEN }, { ...deps, alreadyAnswered: async () => true })).status, 200)
  assert.equal(ran.length, 0, 'the connection got there first')
  assert.equal((await handleLeaveSave({ body, headerToken: TOKEN }, deps)).status, 200)
  assert.deepEqual([ran[0].method, ran[0].input, ran[0].options], ['security.set', body.input, body.options])
  assert.ok(ran[0].userId)
})

test("a person's last words go on from their own save that was still on its way as the page went, never over somebody else's", async () => {
  // the slate's properties were last changed at `changed`; the save on its way has the key 'first' and was made on revision 4
  const world = (changed, first) => {
    const slate = { changed }
    const ran = []
    const { deps } = door({
      run: async (_method, _userId, input) => {
        ran.push(input.expectedRevision)
        if (slate.changed > input.expectedRevision) throw Object.assign(new Error('The security properties changed since you read them.'), { error: 'security_changed' })
        slate.words = input.lines.l.notes
      },
      answeredRevision: async (userId, key) => (userId === 'u1' && key === 'first' ? first : null),
    })
    return { slate, ran, send: (options = { idempotencyKey: 'last', after: 'first' }) => handleLeaveSave({ body: { method: 'security.set', input: { shareId: 'sh1', lines: { l: { notes: 'All of it' } }, expectedRevision: 4 }, options }, headerToken: TOKEN }, deps) }
  }
  const mine = world(5, 5)
  assert.equal((await mine.send()).status, 200)
  assert.deepEqual([mine.slate.words, mine.ran], ['All of it', [4, 5]])
  const before = world(5, null) // somebody else's came first, so the save on its way was refused
  assert.equal((await before.send()).status, 409)
  assert.equal(before.slate.words, undefined)
  const since = world(6, 5) // mine went in at 5, somebody else's at 6
  assert.equal((await since.send()).status, 409)
  assert.equal(since.slate.words, undefined)
  const alone = world(5, 5) // it names no save it goes on from
  assert.equal((await alone.send({ idempotencyKey: 'last' })).status, 409)
  const nobody = world(4, null)
  assert.equal((await nobody.send()).status, 200)
})

test('only a refusal because the properties changed, and only words of the Security panel, go on from a save before them', async () => {
  const tried = async (method, error) => {
    let runs = 0, asked = 0
    const { deps } = door({ run: async () => { runs += 1; throw Object.assign(new Error('No.'), { error }) }, answeredRevision: async () => { asked += 1; return 5 } })
    const sent = await handleLeaveSave({ body: { method, input: { shareId: 'sh1', expectedRevision: 4 }, options: { idempotencyKey: 'last', after: 'first' } }, headerToken: TOKEN }, deps)
    return [sent.status, runs, asked]
  }
  assert.deepEqual(await tried('security.set', 'security_changed'), [409, 2, 1])
  for (const error of ['forbidden', 'not_found', 'invalid_security']) assert.deepEqual(await tried('security.set', error), [409, 1, 0], error)
  for (const method of LEAVE_SAVE_METHODS.filter((m) => m !== 'security.set' && m !== 'slates.update')) assert.deepEqual(await tried(method, 'security_changed'), [409, 1, 0], method)
})

test('a canvas leave save is a patch of a slate that exists, trimmed, with no keep proof; a visitor may send one', async () => {
  const { ran, deps } = door()
  assert.equal((await handleLeaveSave({ body: patchBody({ patch: undefined }), headerToken: TOKEN }, deps)).status, 400, 'never a whole slate')
  const first = patchBody()
  first.input.slate.options.id = 'new-one'
  assert.equal((await handleLeaveSave({ body: first, headerToken: TOKEN }, deps)).status, 404, 'never a first save')
  assert.equal((await handleLeaveSave({ body: patchBody(), headerToken: TOKEN }, deps)).status, 200)
  const { input } = ran[0]
  assert.deepEqual(input.slate, { options: { id: 's1' }, shareId: 'sh1', nodes: [] })
  assert.equal('keepProof' in input, false)
  assert.equal(input.guestCollaboratorId, 'g')
  assert.equal(input.nativeConversationRevision, 2)
  // a visitor on a slate open to edit (no account): the method decides, as over the connection
  assert.equal((await handleLeaveSave({ body: patchBody() }, deps)).status, 200)
  assert.equal(ran[1].userId, null)
  // the method said no: the answer says so, nothing more
  assert.deepEqual(await handleLeaveSave({ body: patchBody({ fail: true }), headerToken: TOKEN }, deps), { status: 409, text: 'You do not have permission to save this slate.' })
})

test('a canvas patch sent twice (the connection got there too) leaves the slate as once', () => {
  const stored = [{ options: { id: 'a', x: 1, text: 'one' } }, { options: { id: 'b', x: 2 } }]
  const base = saveBaseOf({ nodes: stored, options: {} })
  const page = { nodes: [{ options: { id: 'a', x: 99, text: 'one' } }, { options: { id: 'c', x: 5 } }], options: {} }
  const patch = { v: 1, changed: [{ id: 'a', paths: ['options.x'], note: page.nodes[0] }], added: [page.nodes[1]], removed: ['b'], order: null, options: {} }
  assert.ok(base)
  const once = applySavePatch(stored, patch)
  assert.deepEqual(applySavePatch(once, patch), once)
})

// ---------------------------------------------------------------- the course answer queued behind another
test('the answer sync says which move waits behind the one in flight; the course transport makes its request', async () => {
  let release
  const sends = []
  const sync = createAnswerSync({
    send: (input) => { sends.push(input); return new Promise((resolve) => { release = () => resolve({ ...input, attemptId: 'b', rev: 1, state: 'open' }) }) },
    reread: async () => null,
  })
  sync.reset({ attemptId: 'b', rev: 1, state: 'open', placements: [] })
  assert.equal(sync.waiting(), null)
  sync.move([{ cardId: 'me', laneId: 'l1' }])
  assert.equal(sends.length, 1)
  assert.equal(sync.waiting(), null, 'the move in flight is the caller\'s own (callKept)')
  sync.move([{ cardId: 'me', laneId: 'l2' }])
  assert.deepEqual(sync.waiting(), { placements: [{ cardId: 'me', laneId: 'l2' }] })
  release()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(sends.length, 2, 'the waiting move went once the first was answered')
  assert.equal(sync.waiting(), null)

  // the course transport's own request for it: scripts/learn-component-answers.test.mjs (a compiled course's poll)
})

// ---------------------------------------------------------------- the canvas save, as the page runs it
test('saveSlateLite: the leave save is the slate as the page holds it now, as a patch against the last answered save', async () => {
  meteor.mock('imports/api/client/connectionWatch', { trackSave: (promise) => promise })
  const calls = []
  let answer
  meteor.Meteor.methods({ 'slates.update': (request) => { calls.push(request); return new Promise((resolve) => { answer = resolve }) } })
  const { default: saveSlateLite, leaveKeyOf, leaveSaveOf, nameSave, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const doc = { options: { id: 's1', name: 'Plan' }, shareId: 'sh1', nodes: [{ options: { id: 'a', x: 1 } }] }
  let held = false
  const slate = { exportJSON: () => JSON.stringify(doc), nativeConversationRevision: 3, hasHeldChanges: () => held, options: { id: 's1' } }
  assert.equal(leaveKeyOf(slate), 'slate:s1')
  assert.equal(leaveSaveOf({ slate }), null, 'no save base yet (a new slate): never a leave save')
  rememberSaveBase(slate)
  assert.equal(leaveSaveOf({ slate }), null, 'nothing changed since the server answered: nothing waits')
  // a drag the engine drew (reported or not yet)
  doc.nodes[0].options.x = 50
  const body = leaveSaveOf({ slate, routeKey: 'sh1', hasLocalEdit: true, keepProof: 'p' })
  assert.equal(body.method, 'slates.update')
  assert.deepEqual(body.input.slate, { options: { id: 's1' }, shareId: 'sh1', nodes: [] })
  assert.deepEqual(body.input.patch.changed.map((c) => [c.id, c.paths]), [['a', ['options.x']]])
  assert.equal(body.input.nativeConversationRevision, 3)
  assert.equal(body.input.hasLocalEdit, true)
  assert.equal(body.input.routeKey, 'sh1')
  assert.equal('keepProof' in body.input, false)
  // whether the page holds a note its engine can't draw: its notes don't go with it (keep-lines.mjs)
  assert.equal(body.input.undrawn, false)
  const odd = { exportJSON: () => JSON.stringify({ options: { id: 's2' }, shareId: 'sh2', nodes: [{ options: { id: 'a', x: 1, vectorPath: 5 } }] }), options: { id: 's2' } }
  rememberSaveBase(odd, { options: { id: 's2' }, nodes: [{ options: { id: 'a', x: 0, vectorPath: 5 } }] })
  assert.equal(leaveSaveOf({ slate: odd }).input.undrawn, true)
  // an engine that opens such a slate with its lines says so with every save, and nothing more is asked
  const { noteEngine } = await import('../web/app/imports/api/client/engineMarks.js')
  assert.equal('loadGuard' in leaveSaveOf({ slate: odd }).input, false)
  noteEngine({ loadGuard: 1 })
  try {
    const guarded = leaveSaveOf({ slate: odd }).input
    assert.deepEqual([guarded.loadGuard, 'undrawn' in guarded], [1, false])
  } finally { noteEngine({}) }
  assert.equal(leaveSaveOf({ slate }).input.saveId, body.input.saveId, 'asked again at the next hide: the same save')
  held = true
  assert.equal(leaveSaveOf({ slate }), null, 'a host step still waiting for its save: not stored half made')
  held = false
  // the save runs and another drag lands before its answer: only that later change still waits
  const saving = saveSlateLite({ slate, routeKey: 'sh1' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls.length, 1)
  assert.equal(calls[0].slate.nodes[0].options.x, 50)
  // one change, one name, whichever way it goes: the save in flight, the one sent as the page closes, the copy kept here
  assert.match(calls[0].saveId, /^.{10,80}$/)
  assert.equal(calls[0].saveId, body.input.saveId)
  assert.deepEqual(nameSave(slate, slate.exportJSON()), { saveId: calls[0].saveId })
  doc.nodes[0].options.x = 70
  const later = leaveSaveOf({ slate }).input
  assert.notEqual(later.saveId, calls[0].saveId)
  assert.deepEqual(later.covers, [calls[0].saveId], 'the unanswered save is in this one')
  answer(Date.now())
  await saving
  assert.deepEqual(leaveSaveOf({ slate }).input.patch.changed.map((c) => c.note.options.x), [70], 'against what the answered save stored')
  assert.deepEqual(leaveSaveOf({ slate }).input.covers, [later.saveId], 'the answered one is done with; the one that may have gone as the page was hidden is not')
  // until the page knows which of its room's values are out of date, both saves say so, and what the server left out is not taken as stored
  slate.uncheckedRoom = (page) => ({ only: [[page.nodes[0].options.id, 'options.x']] })
  assert.deepEqual(leaveSaveOf({ slate }).input.unchecked, { only: [['a', 'options.x']] })
  const unchecked = saveSlateLite({ slate })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(calls.at(-1).unchecked, { only: [['a', 'options.x']] })
  answer({ savedAt: Date.now(), left: [{ id: 'a', path: 'options.x', value: '900' }] })
  await unchecked
  assert.deepEqual(leaveSaveOf({ slate }).input.patch.changed.map((c) => c.paths), [['options.x']], 'the page still shows its own: said again, not counted as saved')
  delete slate.uncheckedRoom
  const second = saveSlateLite({ slate })
  await new Promise((resolve) => setTimeout(resolve, 0))
  answer(Date.now())
  await second
  assert.equal(leaveSaveOf({ slate }), null)
  // what a save left out is said
  const said = []
  const before = globalThis.window
  globalThis.window = { dispatchEvent: (event) => said.push(event.detail) }
  try {
    for (const refused of ['1 drawing is left out.', undefined, 'Kept without its colors.']) {
      const saving = saveSlateLite({ slate })
      await new Promise((resolve) => setTimeout(resolve, 0))
      answer({ savedAt: Date.now(), ...(refused && { refused }) })
      await saving
    }
  } finally { globalThis.window = before }
  assert.deepEqual(said, ['1 drawing is left out.', 'Kept without its colors.'])
})

test('saveSlateLite: a save with a new undo marker names what the page saw come back, until one is answered', async () => {
  const calls = []
  meteor.Meteor.methods({ 'slates.update': async (request) => { calls.push(request); return Date.now() } })
  const { default: saveSlateLite, followSlate, leaveSaveOf, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
  const undo = (t) => ({ id: 's3', t, c: 1, k: `onSlateReplaced_${t}` })
  const doc = { options: { id: 's3' }, shareId: 'sh3', nodes: [{ options: { id: 'a', x: 1 } }, { options: { id: 'b', x: 1 } }] }
  const slate = { exportJSON: () => JSON.stringify(doc), options: { id: 's3' } }
  rememberSaveBase(slate)
  const cameBack = followNotes(['a', 'b'])
  const undoes = (t) => {
    cameBack.heard({ type: 'onNodeDeleted', data: { id: 'b' } })
    cameBack.heard({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(doc) } })
    doc.options.collabBaseline = undo(t)
  }
  undoes(5)
  // a page nothing tells: as before pages said so
  assert.equal('back' in leaveSaveOf({ slate }).input.patch, false)
  followSlate(slate, cameBack)
  assert.deepEqual(leaveSaveOf({ slate }).input.patch.back.map((one) => one.note.options.id), ['b'])
  await saveSlateLite({ slate })
  assert.deepEqual(calls[0].patch.back.map((one) => one.note.options.id), ['b'])
  undoes(6)
  cameBack.heard({ type: 'onNodeDeleted', data: { id: 'b' } })
  doc.nodes.pop()
  await saveSlateLite({ slate })
  assert.deepEqual(calls[1].patch.back, [])
  doc.options.collabBaseline = undo(7) // (one no event told of)
  await saveSlateLite({ slate })
  assert.equal('back' in calls[2].patch, false)
})

/** A page's slate as the engine has it: notes a and b, what the server holds. `closed()` is Slate.destroy: marked, then no notes. */
async function openSlate({ wrapped = false, waits = null } = {}) {
  const { rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const line = (parentId, childId) => ({ id: `${parentId}-${childId}`, parentId, childId })
  const note = (id, lines = []) => ({ options: { id, x: 1 }, relationships: { associations: lines } })
  const doc = { options: { id: 's9' }, shareId: 'sh9', nodes: [note('a', [line('a', 't'), line('a', 'b')]), note('b'), note('t')] }
  let holds = Boolean(waits)
  waits?.then(() => { holds = false })
  const engine = { hasHeldChanges: () => holds, whenHeldSettled: () => waits ?? Promise.resolve(), _destroyed: false }
  const slate = { ...(wrapped ? { v2: engine } : engine), exportJSON: () => JSON.stringify(doc), options: { id: 's9' } }
  rememberSaveBase(slate)
  return { slate, doc, note, line, engine: wrapped ? engine : slate, closed() { (wrapped ? engine : slate)._destroyed = true; doc.nodes = [] } }
}
const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

test('a save that waited while its canvas closed sends nothing: a slate taken down has no notes, and they are not removed ones', async () => {
  const { default: saveSlateLite } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const calls = []
  meteor.Meteor.methods({ 'slates.update': (request) => { calls.push(request); return Date.now() } })
  for (const wrapped of [false, true]) {
    let answered
    const one = await openSlate({ wrapped, waits: new Promise((resolve) => { answered = resolve }) })
    const base = one.slate.saveBase
    one.doc.nodes[0].options.x = 50
    const saving = saveSlateLite({ slate: one.slate }).then(() => 'saved', (error) => error.error)
    await turn()
    one.closed()
    answered()
    assert.equal(await saving, 'slate-closed')
    assert.equal(one.slate.saveBase, base)
    assert.equal('savedExport' in one.slate, false)
  }
  assert.deepEqual(calls, [])
})

test('the leave save never reads a slate taken down', async () => {
  const { leaveSaveOf } = await import('../web/app/imports/api/client/saveSlateLite.js')
  for (const wrapped of [false, true]) {
    const one = await openSlate({ wrapped })
    one.doc.nodes[0].options.x = 50
    assert.equal(leaveSaveOf({ slate: one.slate }).input.patch.changed.length, 1)
    one.closed()
    assert.equal(leaveSaveOf({ slate: one.slate }), null)
  }
})

test('left while a note and a card wait to have traded places: everything but that note is sent, and the save after it is another one', async () => {
  const { leaveSaveOf } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const { holdTrade } = await import('../web/app/imports/api/common/held-trades.mjs')
  // note t became a card: it is off the canvas, and the line to it with it
  let answered
  const waits = new Promise((resolve) => { answered = resolve })
  const one = await openSlate({ wrapped: true, waits })
  assert.equal(leaveSaveOf({ slate: one.slate }), null)
  holdTrade(one.engine, { cardId: 't', noteToCard: { noteId: 't' } }, waits)
  one.doc.nodes = [one.note('a', [one.line('a', 'b')]), one.note('b'), one.note('new')]
  assert.deepEqual(leaveSaveOf({ slate: one.slate }).input.patch.removed, [])
  one.doc.nodes[0].options.x = 50
  const { patch, saveId } = leaveSaveOf({ slate: one.slate }).input
  assert.deepEqual(patch.changed.map(({ id, paths }) => [id, paths]), [['a', ['options.x']]])
  assert.deepEqual([patch.added.map((note) => note.options.id), patch.removed], [['new'], []])
  assert.equal(leaveSaveOf({ slate: one.slate }).input.saveId, saveId, 'asked again at the next hide: the same save')
  // what is stored then has the note, and the line to it, as before the trade
  const stored = (await openSlate()).doc.nodes
  const after = applySavePatch(stored, patch)
  assert.deepEqual(after.map((note) => [note.options.id, note.options.x, note.relationships.associations.length]), [['a', 50, 2], ['b', 1, 0], ['t', 1, 0], ['new', 1, 0]])
  // the page stayed, and the server took the trade: the save after it holds the note's going too, and is not taken for the one sent
  answered()
  await turn()
  const whole = leaveSaveOf({ slate: one.slate }).input
  assert.deepEqual(whole.patch.removed, ['t'])
  assert.notEqual(whole.saveId, saveId)
  assert.ok(whole.covers.includes(saveId))
  // card t became a note, with a line drawn to it
  const other = await openSlate({ waits: new Promise(() => {}) })
  holdTrade(other.engine, { cardId: 'c', cardToNote: { noteId: 'c' } }, new Promise(() => {}))
  other.doc.nodes[1].relationships.associations = [other.line('b', 'c')]
  other.doc.nodes.push(other.note('c'))
  assert.equal(leaveSaveOf({ slate: other.slate }), null, 'only the trade: nothing of the person\'s own waits')
  other.doc.nodes[2].options.x = 7
  assert.deepEqual(leaveSaveOf({ slate: other.slate }).input.patch, { v: 1, changed: [{ id: 't', note: other.doc.nodes[2], paths: ['options.x'] }], added: [], removed: [], order: null, options: {} })
})

test('left while a trade waits, on a page that says whose its changes are and what came back: nothing sent names the note of the trade', async () => {
  const { followSlate, leaveSaveOf } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
  const { validHeard } = await import('../web/app/imports/api/common/heard-changes.mjs')
  const { holdTrade } = await import('../web/app/imports/api/common/held-trades.mjs')
  const waits = new Promise(() => {})
  const one = await openSlate({ waits })
  const cameBack = followNotes(['a', 'b', 't'])
  followSlate(one.slate, cameBack)
  // b and t were deleted, an undo brought both back; then t went onto the board, not answered yet
  for (const id of ['b', 't']) cameBack.heard({ type: 'onNodeDeleted', data: { id } })
  cameBack.heard({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(one.doc) } })
  one.doc.options.collabBaseline = { id: 's9', t: 5, c: 1, k: 'onSlateReplaced_5' }
  holdTrade(one.engine, { cardId: 't', noteToCard: { noteId: 't' } }, waits)
  one.doc.nodes[0].options.x = 50
  const { patch, heard } = leaveSaveOf({ slate: one.slate }).input
  assert.deepEqual(patch.back.map(({ note, lines }) => [note.options.id, lines.map(({ line }) => line.id)]), [['b', ['a-b']]])
  assert.deepEqual([patch.changed.map(({ id }) => id), patch.removed], [['a'], []])
  assert.ok(!heard || validHeard(heard, patch))
})

test('a change too large for a page that goes is handed back as the canvas closes: the page stays and sends it itself', () => {
  const { sent, saves } = posted()
  const body = { method: 'slates.update', input: { slate: { options: { id: 'a' } }, patch: { v: 1, words: 'x'.repeat(LEAVE_SAVE_MAX_BYTES) } } }
  saves.watch('slate:a', () => body)
  const larger = []
  assert.equal(saves.flush('slate:a', (one) => larger.push(one)), true)
  assert.deepEqual([larger, sent.length], [[body], 0])
  assert.equal(saves.leave(), 0)
  assert.match(read('web/app/imports/api/client/leaveSave.js'), /leaveSaves\.flush\(key, \(\{ method, input, options \}\) => \{ Meteor\.callAsync\(method, input, options\)/)
})

test('the engine marks a slate it takes down before it lets go of its notes', () => {
  const folder = new URL('../web/app/node_modules/slateboxjs/dist/', import.meta.url)
  const start = /\bdestroy\(\)\s*\{[^]{0,200}_lineTool/
  const code = readdirSync(folder).filter((name) => name.endsWith('.mjs')).map((name) => readFileSync(new URL(name, folder), 'utf8')).find((one) => start.test(one)) ?? ''
  const at = code.search(start)
  assert.match(code.slice(at, at + 400), /this\._destroyed\s*=\s*(true|!0)/)
})

// ---------------------------------------------------------------- the wiring
test('a trade is known as held from the moment the board hands it over', () => {
  assert.match(read('web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js'), /const answer = new Promise\(resolve => answers\.current\.set\(sent, resolve\)\)\n\s*holdTrade\(engine, change, answer\)\n\s*playRef\.current\(\)/)
})

test('the canvas watches its slate (not a reader\'s or a commenter\'s, not offline, not once someone else is signed in) and sends what waits before it closes', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /watchLeave\(leaveKeyOf\(sBase\), \(\) => slate\.current && !someoneElses\(id\) && !accessLevel\.current\?\.isReadOnly && !accessLevel\.current\?\.isCommentOnly && !offline && leaveSaveOf\(\{/)
  const close = canvas.indexOf('flushLeave(leaveKeyOf(slate.current))')
  assert.ok(close > 0 && close < canvas.indexOf('slate.current?.destroy?.()\n      slate.current = null'), 'sent before the slate is taken down')
  assert.match(read('web/app/imports/api/client/saveSlateLite.js'), /if \(!patchChanges\(request\.patch\)\) return null/)
})

test('course answers go through callKept, and the server mounts the door', () => {
  const taking = read('web/app/imports/ui/components/learn/useComponentTaking.js')
  assert.doesNotMatch(taking, /once\('learn\.respond'/)
  assert.equal((taking.match(/kept\('learn\.respond'/g) || []).length, 2)
  assert.match(taking, /watchLeave\(`answer:\$\{sourceKey\}`/)
  // the move queued behind carries its own key (kept in the tab, settled once by the next page)
  assert.match(taking, /return \{ method: 'learn\.respond', input: body, options: \{ idempotencyKey: keyed\.key \} \}/)
  // the course is read only once what the tab kept is settled
  const player = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  const settle = player.indexOf('await settleKeptCourseAnswers()')
  assert.ok(settle > 0 && settle < player.indexOf('await learnApi.player.enroll('), 'settled before learn.enroll reads the answers')
  assert.match(read('web/app/imports/api/client/learn.js'), /respond: \(input\) => callKept\('learn\.respond', input, \{ idempotencyKey: Random\.id\(24\) \}\)/)
  assert.match(read('web/app/server/main.js'), /import '\.\/leave-save-meteor'/)
  const glue = read('web/app/server/leave-save-meteor.js')
  assert.match(glue, /app\.post\(LEAVE_SAVE_PATH/)
  assert.match(glue, /DDP\._CurrentMethodInvocation\.withValue\(invocation/)
  assert.match(glue, /async function alreadyAnswered\(userId, key\) \{[\s\S]*?idempotency\.get\(userId, key\)[\s\S]*?return record\?\.state === 'done'\n\}/)
  assert.match(glue, /run, allow, address: requestBucket\(req\),\s+alreadyAnswered, answeredRevision \}\)/)
  const client = read('web/app/imports/api/client/leaveSave.js')
  assert.match(client, /keepalive: true/)
  assert.match(client, /'x-slatebox-login-token'/)
  assert.match(client, /credentials: 'omit'/)
  assert.match(client, /createLeaveSaves\(\{ post, keep: \(text\) => kept\.keep\(text\), forget: \(text\) => kept\.forget\(text\) \}\)/)
  assert.match(client, /keptAnswers\(session\(\), \{ user: signedIn \}\)/)
  assert.match(client, /window\.sessionStorage/)
})
