// A note's words when a save arrives late: whoever wrote last having read the others stays, in the store as on every page; two who wrote
// without reading each other both keep their words (server/common/late-words.mjs, client/saveSlateLite.js, common/word-times.mjs).
// The page's own save and the server's own save, with a stand-in for the canvas, the live room and the lines between them.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { readStored, weighWords } from '../web/app/server/common/late-words.mjs'
import { noticePlace } from '../web/app/imports/ui/common/clearOfNotes.mjs'
import { followWords, hadRead, printOf, readTimes } from '../web/app/imports/api/common/word-times.mjs'

process.env.SLATEBOX_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
meteor.mock('imports/api/client/connectionWatch', { trackSave: (promise) => promise })
const copy = (value) => structuredClone(value)
const START = 1700000000000

// The stored slate, as the save core writes to it. `clock`: the server's own.
function server(clock = () => Date.now()) {
  const board = { _id: 's', userId: 'ana', shareId: 'sh', revision: 1, recentTouches: [], options: { name: 'Plan', isUnlisted: true },
    nodes: [{ options: { id: 'a', text: 'The plan', xPos: 1, yPos: 1 }, relationships: { associations: [] } }, { options: { id: 'b', text: 'Other', xPos: 5, yPos: 5 }, relationships: { associations: [] } }] }
  const at = (path) => path.split('.').reduce((value, key) => value?.[key], board)
  const put = (path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((value, key) => (value[key] ??= {}), board)[last] = value }
  const fits = (query) => Object.entries(query).every(([key, value]) => (at(key) ?? null) === (value ?? null))
  const slates = {
    findOne: async (query) => (fits(query) ? copy(board) : null),
    async updateOne(query, { $set = {}, $inc = {}, $push = {} }) {
      if (!fits(query)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries($set)) put(path, copy(value))
      for (const [path, value] of Object.entries($inc)) put(path, (at(path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries($push)) put(path, [...at(path) ?? [], ...$each].slice($slice))
      return { matchedCount: 1 }
    },
  }
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const access = { find: () => ({ toArray: async () => [{ slateId: 's', type: 'unlisted', userId: null, accessKey: 'k', slateAccessPermissionId: 'EDIT' }] }) }
  const save = (user, request) => saveNativeSlate({ slates, saveCore, access, guestViews: { findOne: async () => ({ _id: 'r' }) }, denied: () => new Error('denied'),
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: clock() }, { _id: user }, { ...copy(request), routeKey: 'sh' })
  return { board, save, words: (id = 'a') => board.nodes.find((one) => one.options.id === id).options.text }
}

// Pages of that slate. `room`: the live room's map, one latest writing of each note's words, as the engine keeps it (Collab.collabMap).
// `line`: each page's saves arrive one after the other, as over one connection.
async function world(t, { clock, lag = 0, line = false } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }); t.after(() => mock.timers.reset())
  const pass = async (ms) => { for (let left = ms; left > 0; left -= 250) { mock.timers.tick(Math.min(250, left)); for (let i = 0; i < 60; i += 1) await Promise.resolve() } } // eslint-disable-line no-await-in-loop
  const said = [], copied = [], host = server(clock), pages = new Map(), room = new Map()
  const was = { window: globalThis.window, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') }
  globalThis.window = { dispatchEvent: ({ detail }) => said.push(detail) }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => { copied.push(text) } } } })
  t.after(() => { globalThis.window = was.window; if (was.navigator) Object.defineProperty(globalThis, 'navigator', was.navigator); else delete globalThis.navigator })
  const { default: saveSlateLite, drewChange, leaveSaveOf, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
  const requests = []
  meteor.Meteor.callAsync = async (name, request) => {
    const page = pages.get(request.guestCollaboratorId), sent = copy(request)
    requests.push(sent)
    const { late, earlier } = page
    if (earlier) delete sent.wordsAt
    const from = Date.now(), at = Math.max(line ? (page.free ?? 0) + 1 : 0, from + late); page.free = at
    if (at > from) await new Promise((done) => { setTimeout(done, at - from) })
    const answer = await host.save(page.name, sent)
    // (the page is gone: nobody reads the answer)
    if (page.closed) await new Promise(() => {})
    return answer
  }
  function open(name, { ahead = 0 } = {}) {
    const doc = { options: { id: 's', name: 'Plan' }, shareId: 'sh', nodes: copy(host.board.nodes) }
    const map = new Map(copy([...room]))
    const live = { collabMap: map, synced: true, isCollabConnected: () => live.on, on: true, getClientID: () => writer, newestReplacement: () => (map.has('whole') ? { pkg: map.get('whole') } : null) }
    const v2 = { collab: live, element: { isConnected: true }, nodes: { one: (id) => doc.nodes.find((one) => one.options.id === id) } }
    const slate = { v2, options: { id: 's' }, shareId: 'sh', exportJSON: () => JSON.stringify(doc) }
    let writer = 100 + pages.size
    let count = Math.max(0, ...[...room.values()].map((one) => one.timestamp)) // (the room's own count: past the clock and past all this page saw, or the room holds as it opens)
    const tick = () => { count = Math.max(count + 1, Date.now() + ahead); return count }
    const waiting = [], left = new Map() // (what the room had there as this page wrote without it)
    const page = { name, slate, live, late: 0, closed: false }
    rememberSaveBase(slate)
    const placeOf = (pkg) => (pkg.type === 'onSlateReplaced' ? 'whole' : `node-text:${pkg.data.id}`)
    const newer = (had, pkg) => Boolean(had) && (had.timestamp > pkg.timestamp || (had.timestamp === pkg.timestamp && had.clientID >= pkg.clientID))
    const draw = (pkg) => {
      // (nor what somebody wrote before a whole slate that is here already)
      if (newer(map.get(placeOf(pkg)), pkg) || newer(map.get('whole'), pkg)) { count = Math.max(count, pkg.timestamp); return }
      count = Math.max(count, pkg.timestamp)
      if (pkg.type === 'onSlateReplaced') { doc.nodes = copy(JSON.parse(pkg.data.snapshot).nodes); doc.options.collabBaseline = { id: 's', t: pkg.timestamp, c: pkg.clientID, k: 'whole' }
        // (what was written after it stays over it, as the engine lays it)
        const since = [...map.values()].filter((one) => one.type === 'onNodeTextChanged' && newer(one, pkg))
        map.clear(); map.set('whole', pkg); for (const one of since) { map.set(placeOf(one), one); v2.nodes.one(one.data.id).options.text = one.data.text }
      } else { v2.nodes.one(pkg.data.id).options.text = pkg.data.text; map.set(`node-text:${pkg.data.id}`, pkg) }
      drewChange(slate, copy(pkg), false)
    }
    // (what the room had before this page opened is drawn as it comes in, where the store has something else)
    for (const pkg of [...map.values()]) if (pkg.type === 'onNodeTextChanged' && v2.nodes.one(pkg.data.id).options.text !== pkg.data.text) { map.delete(placeOf(pkg)); draw(copy(pkg)) }
    const tell = (pkg) => { if (!live.on) { waiting.push(pkg); return } keep(pkg); for (const other of pages.values()) if (other !== page && !other.closed && other.live.on) { if (lag) setTimeout(() => other.draw(copy(pkg)), lag); else other.draw(copy(pkg)) } }
    const keep = (pkg) => { if (pkg.type === 'onSlateReplaced') { room.clear(); room.set('whole', pkg) } else if (!newer(room.get(placeOf(pkg)), pkg) && !newer(room.get('whole'), pkg)) room.set(placeOf(pkg), pkg) }
    Object.assign(page, {
      draw, words: (id = 'a') => v2.nodes.one(id).options.text,
      types(text, id = 'a') {
        v2.nodes.one(id).options.text = text
        drewChange(slate, { type: 'onNodeTextChanged', data: { id, text } }, true)
        const was = map.get(`node-text:${id}`), pkg = { type: 'onNodeTextChanged', data: { id, text }, clientID: writer, timestamp: tick() }
        if (!live.on && !left.has(id)) left.set(id, was)
        map.set(`node-text:${id}`, pkg); tell(copy(pkg))
      },
      // an undo: the whole slate as it was
      undoes(text) {
        v2.nodes.one('a').options.text = text
        const pkg = { type: 'onSlateReplaced', data: { snapshot: JSON.stringify(doc), did: { changed: [{ id: 'a', keys: ['text'] }] } }, clientID: writer, timestamp: tick() }
        doc.options.collabBaseline = { id: 's', t: pkg.timestamp, c: writer, k: 'whole' }
        drewChange(slate, copy(pkg), true); map.clear(); map.set('whole', pkg); tell(copy(pkg))
      },
      nodes: () => doc.nodes,
      moves(id) { v2.nodes.one(id).options.xPos += 1; drewChange(slate, { type: 'onNodesMove', data: { nodes: [{ id }] } }, true) },
      saves: () => saveSlateLite({ slate, guestCollaboratorId: name, routeKey: 'sh' }).catch((error) => { if (!page.closed) throw error }),
      leaves(after) { const { input } = leaveSaveOf({ slate, guestCollaboratorId: name, routeKey: 'sh' }); page.closed = true; v2.element.isConnected = false; setTimeout(() => host.save(name, copy(input)), after) },
      away() { live.on = false },
      // (joined again, after a role given back: the room knows the page by another name)
      renamed() { writer += 1000 },
      // back in the room: of two writings of one note nobody had read, the room keeps one for everybody (`wins`)
      back(wins) {
        live.on = true
        // (of two writings side by side the room keeps one by its own rule, whatever their counts say)
        for (const [place, pkg] of new Map(waiting.splice(0).map((one) => [placeOf(one), one]))) {
          const there = room.get(place), was = left.get(pkg.data.id)
          if (!wins && there && !(was && was.timestamp === there.timestamp && was.clientID === there.clientID)) continue
          room.set(place, pkg)
          for (const other of pages.values()) if (other !== page && !other.closed && other.live.on) { other.live.collabMap.delete(place); other.draw(copy(pkg)) }
        }
        left.clear()
        for (const [place, pkg] of [...room]) { const had = map.get(place); if (had?.timestamp !== pkg.timestamp || had?.clientID !== pkg.clientID) { map.delete(place); draw(copy(pkg)) } }
      },
    })
    pages.set(name, page)
    return page
  }
  const all = () => [...new Set([host.words(), ...[...pages.values()].filter((one) => !one.closed).map((one) => one.words())])]
  return { host, open, pass, said, copied, requests, all, room }
}

for (const late of [3000, 30000]) for (const third of [true, false]) test(`three people: the shorter words arrive ${late / 1000} s late, ${third ? 'a third person wrote on meanwhile' : 'nobody wrote since'}`, async (t) => {
  const w = await world(t), [ben, ana, cy] = ['ben', 'ana', 'cy'].map((name) => w.open(name))
  ana.types('The plan for June'); await ana.saves()
  ana.late = late; ana.types('Plan'); const hers = ana.saves(); await w.pass(500)
  cy.types('Plan B for June'); await cy.saves()
  if (third) { ben.types('Plan B for June!'); await ben.saves() }
  await w.pass(late + 5000); await hers
  assert.deepEqual([w.all(), w.said], [[third ? 'Plan B for June!' : 'Plan B for June'], []])
  // what she does next is saved as ever
  ana.late = 0; ana.types('Plan C'); await ana.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['Plan C'], []])
})

test('the rest of a save that brings older words is taken', async (t) => {
  const w = await world(t), [ana, cy] = ['ana', 'cy'].map((name) => w.open(name))
  ana.late = 3000; ana.types('Plan'); ana.types('Other, by Ana', 'b'); const hers = ana.saves(); await w.pass(500)
  cy.types('Plan B'); await cy.saves(); await w.pass(5000); await hers
  assert.deepEqual([w.host.words('a'), w.host.words('b')], ['Plan B', 'Other, by Ana'])
})

for (const leaving of [false, true]) test(`every page is closed before anything more is saved: the newer words are the stored ones already (${leaving ? 'hers comes from a page that closes' : 'hers was on its way as she closed the page'})`, async (t) => {
  const w = await world(t), [ana, cy] = ['ana', 'cy'].map((name) => w.open(name))
  ana.types('Plan')
  if (leaving) ana.leaves(8000); else { ana.late = 8000; ana.saves(); await w.pass(300); ana.closed = true }
  await w.pass(300)
  cy.types('Plan B for June'); await cy.saves(); cy.closed = true
  assert.equal(w.host.words(), 'Plan B for June')
  await w.pass(20000)
  assert.equal(w.requests.length + leaving, 2, 'both arrived')
  assert.equal(w.host.words(), 'Plan B for June')
})

for (const first of ['the closing save', 'the save under way']) test(`she reads his words, types over them and closes the page before that is saved: hers are stored (${first} arrives first)`, async (t) => {
  const w = await world(t), [ana, cy] = ['ana', 'cy'].map((name) => w.open(name))
  ana.types('First, by Ana'); await ana.saves()
  cy.types('By Cy'); await cy.saves(); await w.pass(300)
  assert.equal(ana.words(), 'By Cy')
  ana.late = first === 'the closing save' ? 3000 : 100
  ana.types('Last, by Ana')
  ana.saves(); ana.leaves(first === 'the closing save' ? 100 : 3000)
  await w.pass(8000)
  assert.equal(w.host.words(), 'Last, by Ana')
})

test('clocks that differ, of the servers and of the computers, change nothing', async (t) => {
  for (const [servers, computers] of [[4000, 0], [0, 600000], [0, -600000], [-4000, 86400000]]) {
    await t.test(`servers ${servers} ms, computers ${computers} ms apart`, async (inner) => {
      let turn = 0
      const w = await world(inner, { clock: () => { turn += 1; return Date.now() + (turn % 2 ? servers : 0) } })
      const ana = w.open('ana', { ahead: computers }), cy = w.open('cy'), ben = w.open('ben', { ahead: -computers })
      ana.late = 3000; ana.types('Plan'); const hers = ana.saves(); await w.pass(300)
      cy.types('Plan B'); await cy.saves(); ben.types('Plan B!'); await ben.saves()
      await w.pass(5000); await hers
      assert.deepEqual([w.all(), w.said], [['Plan B!'], []])
      ana.late = 0; ana.types('Plan, after all'); await ana.saves(); await w.pass(5000)
      assert.deepEqual([w.all(), w.said], [['Plan, after all'], []])
    })
  }
})

// No time can tell which of these two is meant to stay: nothing is thrown away, and it is said.
for (const wins of [true, false]) for (const computers of [0, -600000, 600000]) test(`offline, and back with newer words over a teammate's: the live room keeps ${wins ? 'hers' : 'his'}, the other's are offered (clocks ${computers} ms apart)`, async (t) => {
  const w = await world(t), ana = w.open('ana', { ahead: computers }), cy = w.open('cy')
  ana.away(); await w.pass(1000)
  cy.types('By Cy'); await cy.saves(); await w.pass(60000)
  ana.types('By Ana, a minute later')
  // (her save leaves as the line is back, a while before she is in the room again)
  await ana.saves(); await w.pass(4000)
  assert.deepEqual([w.host.words(), w.said], ['By Ana, a minute later', []], 'nothing is said before the room is there')
  ana.back(wins)
  await w.pass(10000)
  assert.deepEqual(w.all(), [wins ? 'By Ana, a minute later' : 'By Cy'])
  assert.deepEqual(w.said.map(({ text, stay, action }) => [text, stay, action.label]), [wins
    ? ['Someone wrote in the same note at the same time as you. Your words are on it.', true, 'Copy their words']
    : ['Someone wrote in the same note at the same time as you, and their words are on it now.', true, 'Copy my words']])
  w.said[0].action.run()
  assert.deepEqual(w.copied, [wins ? 'By Cy' : 'By Ana, a minute later'])
})

test('offline with nobody else in that note, and with words he had read before: hers are saved, and nothing is said', async (t) => {
  const w = await world(t), ana = w.open('ana'), cy = w.open('cy')
  cy.types('By Cy'); await cy.saves(); await w.pass(500)
  ana.away(); await w.pass(60000); ana.types('By Ana'); ana.back(true); await ana.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['By Ana'], []])
})

test('an undo to a shorter text stays, and what arrives after it does not come over it', async (t) => {
  const w = await world(t), ana = w.open('ana'), ben = w.open('ben')
  ana.types('Plan'); await ana.saves()
  ben.types('Plan B for June'); await ben.saves(); await w.pass(500)
  // hers is on its way; he reads it, writes, and takes his own back
  ana.late = 8000; ana.types('Plan A, by Ana'); const hers = ana.saves(); await w.pass(300)
  ben.types('Plan A, by Ana, and more'); await ben.saves()
  ben.undoes('Plan'); await ben.saves()
  assert.equal(w.host.words(), 'Plan')
  await w.pass(10000); await hers; await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['Plan'], []])
  // and what is written on the undone words is saved
  ana.late = 0; ana.types('Plan D'); await ana.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['Plan D'], []])
})

test('people who take turns, and one who opens the slate a day later: nothing is ever said, and the last words are stored', async (t) => {
  const w = await world(t), pages = ['ana', 'cy', 'ben'].map((name) => w.open(name))
  for (let i = 0; i < 12; i += 1) { pages[i % 3].types(`Turn ${i}`); await pages[i % 3].saves(); await w.pass(400) } // eslint-disable-line no-await-in-loop
  assert.deepEqual([w.all(), w.said], [['Turn 11'], []])
  for (const page of pages) page.closed = true
  w.room.clear(); await w.pass(86400000 / 24)
  const dee = w.open('dee'); dee.types('Turn 12'); await dee.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['Turn 12'], []])
})

test('without a time nothing is weighed: no live room, an agent\'s edit since, a page of an earlier release', async (t) => {
  const w = await world(t), ana = w.open('ana'), cy = w.open('cy')
  cy.types('By Cy'); await cy.saves()
  // an agent's edit, which says no time
  w.host.board.nodes[0].options.text = 'By an agent'; w.host.board.revision += 1; w.host.board.recentTouches.push({ revision: w.host.board.revision, properties: [['a', 'options.text']], fields: [] })
  ana.types('By Ana'); await ana.saves()
  assert.equal(w.host.words(), 'By Ana')
  // no room: hers says nothing, and is taken as ever
  ana.live.collabMap = null; ana.types('By Ana, alone'); await ana.saves()
  assert.equal('wordsAt' in w.requests.at(-1), false)
  assert.equal(w.host.words(), 'By Ana, alone')
  assert.deepEqual(w.said, [])
})

test('a page of an earlier release says nothing of what it had read: its saves and those beside it are taken, and nothing is said', async (t) => {
  const w = await world(t), old = w.open('old'), ana = w.open('ana'); old.earlier = true
  for (let i = 0; i < 10; i += 1) { const page = i % 2 ? ana : old; page.types(`Turn ${i}`); await page.saves(); await w.pass(300); assert.equal(w.host.words(), `Turn ${i}`) } // eslint-disable-line no-await-in-loop
  // both wrote at one time: nobody can say who had read whom, so it goes as before this release
  old.away(); old.types('By the earlier page'); await old.saves()
  assert.equal(w.host.words(), 'By the earlier page')
  old.back(false); ana.types('By Ana'); await ana.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['By Ana'], []])
  // its late save, too, is taken as it comes, and leaves nothing behind that would turn the next one away
  old.late = 3000; old.types('Late, by the earlier page'); const his = old.saves(); await w.pass(300)
  ana.types('By Ana again'); await ana.saves(); await w.pass(5000); await his
  ana.types('By Ana, at last'); await ana.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['By Ana, at last'], []])
})

for (const [lag, late] of [[40, 200], [150, 2500], [400, 6000]]) test(`one person who types fast, in two tabs: never a notice, and the last words stay (the room takes ${lag} ms, a save ${late} ms)`, async (t) => {
  const w = await world(t, { lag }), tabs = [w.open('one'), w.open('two')], saves = []
  let text = ''
  for (let turn = 0; turn < 12; turn += 1) {
    const tab = tabs[turn % 2]; tab.late = late * (1 + (turn % 3)) / 2
    for (let i = 0; i < 25; i += 1) {
      text += 'abcde '[i % 6]; tab.types(text)
      if (i % 6 === 5) saves.push(tab.saves())
      await w.pass(250) // eslint-disable-line no-await-in-loop
    }
    // (to the other tab, and on)
    saves.push(tab.saves()); await w.pass(500) // eslint-disable-line no-await-in-loop
  }
  await w.pass(30000); await Promise.all(saves)
  assert.ok(saves.length > 50)
  assert.deepEqual([w.all(), w.said], [[text], []])
})

test('the notice covers neither the note, nor the words being written, nor the keyboard', () => {
  const phone = { width: 390, height: 844, top: 0, bottom: 844 }, note = (top, high = 80) => ({ left: 120, right: 270, top, bottom: top + high })
  assert.equal(noticePlace([], phone), null)
  assert.equal(noticePlace([note(400), undefined], phone), null, 'at the top, as every notice')
  assert.deepEqual(noticePlace([note(60)], phone), { bottom: 8 })
  // with the keyboard up: over it; and where the phone has moved the page under it, at the top of what is seen
  assert.deepEqual(noticePlace([note(60)], { ...phone, bottom: 508 }), { bottom: 344 })
  assert.deepEqual(noticePlace([note(560)], { ...phone, top: 336 }), { top: 344 })
  // beside a note at the top of a wide window
  assert.equal(noticePlace([note(20)], { width: 1440, height: 900, top: 0, bottom: 900 }), null)
  assert.deepEqual(noticePlace([{ left: 600, right: 800, top: 20, bottom: 100 }], { width: 1440, height: 900, top: 0, bottom: 900 }), { bottom: 8 })
  // under the header, where it stands by itself, and not above that
  assert.deepEqual(noticePlace([note(230, 40)], phone), { bottom: 8 })
  // no free place: where it covers the least, and it says so
  assert.deepEqual(noticePlace([note(100, 600)], phone), { bottom: 8, covers: true })
  assert.deepEqual(noticePlace([note(200, 640)], phone), { covers: true })
  assert.deepEqual(noticePlace([note(560, 100), note(720, 40)], { ...phone, top: 500, bottom: 844 }), { bottom: 8, covers: true })
})

test('a teammate\'s words saved from a third page prove nothing of what their writer had read: nobody\'s are left out for it', async (t) => {
  const w = await world(t), ana = w.open('ana'), cy = w.open('cy'), ben = w.open('ben')
  // she writes, and he too without having heard her; the room keeps his; hers is saved last, and before it the third page's, which heard both
  cy.away(); ana.types('By Ana'); ana.late = 3000; const hers = ana.saves(); await w.pass(300)
  cy.types('By Cy'); cy.back(true)
  ben.slate.saveBase.notes.get('a')['options.text'] = JSON.stringify('The plan'); await ben.saves()
  assert.deepEqual([w.requests.at(-1).wordsAt.a.second, w.host.words()], [true, 'By Cy'])
  await w.pass(3000)
  assert.equal(w.host.words(), 'By Ana', 'taken, and answered with the words it replaced')
  await w.pass(5000); await hers
  assert.deepEqual([w.all(), w.said], [['By Cy'], []], 'the room keeps his; whether he had read hers, only his own page can say')
  // his own save comes, and says that he had not
  await cy.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said.map(({ text }) => text)], [['By Cy'], ['Someone wrote in the same note at the same time as you. Your words are on it.']])
  w.said[0].action.run(); assert.deepEqual(w.copied, ['By Ana'])
})

// (words-reader's plays) Two take turns, and one of them has a slow line: his move of another note brings her words, her move brings his.
const offers = (w) => w.said.map((one) => { w.copied.length = 0; one.action.run(); return [one.text, w.copied[0]] })
test('taking turns, one slow connection: nobody is offered anything, least of all the words that are on the note', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), cy = w.open('cy')
  ana.types('By Ana'); ana.moves('b'); cy.late = 4000
  await w.pass(200); cy.moves('b'); const move = cy.saves(); await ana.saves()
  await w.pass(300); cy.types('By Cy, after reading'); const his = cy.saves(); await w.pass(200)
  ana.moves('b'); await ana.saves()
  await w.pass(30000); await Promise.all([move, his])
  assert.deepEqual([w.all(), offers(w)], [['By Cy, after reading'], []])
})
test('a teammate who had not read her words undoes, back to the text her page last had from the store; her save comes after his: what every page shows is stored, and she is offered hers', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), ben = w.open('ben')
  ben.types('By Ben'); await ben.saves(); await w.pass(3000)
  ana.late = 3000; ana.types('By Ana'); const hers = ana.saves()
  await w.pass(50); ben.undoes('The plan'); await w.pass(500); await ben.saves()
  await w.pass(20000); await hers; await w.pass(5000)
  assert.deepEqual([w.all(), offers(w)], [['The plan'], [['Someone wrote in the same note at the same time as you, and their words are on it now.', 'By Ana']]])
})
test('a room that still shows somebody\'s older words while their page is away: they never go over that person\'s newer ones in the store', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), ben = w.open('ben')
  ana.away(); ben.types('First, by Ben'); await w.pass(300)
  ben.away(); ben.types('Last, by Ben'); await ben.saves()
  // she comes back into the room, which has only his first; her page saves what every page there shows, more than once
  ana.back(false); const sent = w.requests.length
  for (let i = 0; i < 4; i += 1) { await ana.saves(); await w.pass(3000) } // eslint-disable-line no-await-in-loop
  assert.equal(w.host.words(), 'Last, by Ben')
  assert.ok(w.requests.length - sent <= 8, `${w.requests.length - sent} saves`)
  ben.back(true); await w.pass(20000)
  assert.deepEqual([w.all(), w.host.words(), w.said], [['Last, by Ben'], 'Last, by Ben', []])
})
test('words the page has seen every page show are never a writer\'s older ones: also where others wrote since, or read the newer ones', () => {
  const note = (text) => ({ options: { id: 'a', text }, relationships: { associations: [] } })
  const touch = (revision, at, heard = [], more = {}) => ({ revision, properties: [['a', 'options.text']], words: [{ id: 'a', at, heard, ...more }] })
  const takes = (touches) => weighWords({ nodes: [note('stored')], recentTouches: touches }, { changed: [{ id: 'a', paths: ['options.text'], note: note('settles') }] }, { a: { at: [10, 7], heard: [], over: printOf('stored'), second: true, stays: true } }).left.length === 0
  assert.equal(takes([touch(1, [20, 7])]), false, 'stored')
  assert.equal(takes([touch(1, [20, 7]), touch(2, [15, 8])]), false, 'replaced since')
  assert.equal(takes([touch(1, [30, 8], [[7, 20]])]), false, 'read by who wrote after')
  assert.deepEqual([takes([touch(1, [5, 7]), touch(2, [15, 8])]), takes([touch(1, [30, 8], [[7, 10]])])], [true, true], 'another writer\'s over his newest: the room chose')
})
test('words that a page only passes on, over stored ones it never had, are named so that they are kept for their writer; read ones, the same ones and a writer\'s own save are not', () => {
  const note = (text) => ({ options: { id: 'a', text }, relationships: { associations: [] } })
  const passes = (more, text = 'his', at = [20, 8]) => weighWords({ nodes: [note('hers')], recentTouches: [{ revision: 1, properties: [['a', 'options.text']], words: [{ id: 'a', at, heard: [] }] }] },
    { changed: [{ id: 'a', paths: ['options.text'], note: note(text) }] }, { a: { at: [10, 7], heard: [], over: printOf('hers'), second: true, ...more } })
  const unread = passes({})
  assert.deepEqual([unread.passed, unread.left, unread.apart], [['a'], [], []], 'the save is taken, and its page is told nothing')
  assert.deepEqual(passes({ heard: [[8, 20]] }).passed, [], 'its page had them')
  assert.deepEqual(passes({}, 'hers').passed, [], 'nothing goes')
  assert.deepEqual(passes({}, 'his', [10, 7]).passed, [], 'the same writing')
  assert.deepEqual(passes({ second: false }).passed, [], 'their writer\'s own save says it itself')
  assert.deepEqual(weighWords({ nodes: [note('hers')] }, null, null).passed, [])
  // (a page that passes on a whole slate: as many as can be kept and answered)
  const many = Array.from({ length: 60 }, (_, i) => `n${i}`), of = (id, text) => ({ options: { id, text }, relationships: { associations: [] } })
  const all = weighWords({ nodes: many.map((id) => of(id, 'hers')), recentTouches: [{ revision: 1, properties: many.map((id) => [id, 'options.text']), words: many.map((id) => ({ id, at: [20, 8], heard: [] })) }] },
    { changed: many.map((id) => ({ id, paths: ['options.text'], note: of(id, 'his') })) }, Object.fromEntries(many.map((id) => [id, { at: [10, 7], heard: [], over: printOf('hers'), second: true }])))
  assert.deepEqual([all.passed, all.patch.changed.length], [many.slice(0, 50), 60])
})
test('words the server only said it has count as unread, and a writer whose own save is in is told, whoever saved the same after it', () => {
  const note = (text) => ({ options: { id: 'a', text }, relationships: { associations: [] } })
  const touch = (revision, at, more = {}) => ({ revision, properties: [['a', 'options.text']], words: [{ id: 'a', at, heard: [], ...more }] })
  const saves = (touches, more = {}) => weighWords({ nodes: [note('stored')], recentTouches: touches }, { changed: [{ id: 'a', paths: ['options.text'], note: note('typed') }] }, { a: { at: [10, 7], heard: [], over: printOf('stored'), ...more } })
  assert.equal(saves([touch(1, [5, 8])]).apart[0].only, 'shown', 'typed over the very words: read')
  const unseen = saves([touch(1, [5, 8])], { unseen: true })
  assert.deepEqual([unseen.apart, unseen.words[0].heard], [[{ id: 'a', words: 'stored', at: [5, 8] }], []])
  const other = { over: printOf('something else') }
  assert.equal(saves([touch(1, [5, 8], { second: true })], other).apart[0].only, 'save', 'their own save has still to come')
  assert.equal(saves([touch(1, [5, 8]), touch(2, [6, 9]), touch(3, [5, 8], { second: true })], other).apart[0].only, undefined, 'it came before')
  // (a teammate's page can't say what they had read: their own save did)
  const older = saves([touch(1, [12, 8], { heard: [[7, 10]] }), touch(2, [12, 8], { second: true })], other)
  assert.deepEqual([older.apart, older.words, older.left.map(({ value }) => value)], [[], [], ['"stored"']], 'they had read these: older words, which nobody is asked about')
  // the same writing sent once more goes over words its writer had read, and over nothing else
  const has = (words) => readStored({ recentTouches: [touch(1, [5, 8]), ...words] }, 'a', { a: { at: [10, 7], heard: [[8, 5]] } })
  assert.deepEqual([has([]), has([touch(2, [6, 8])]), has([{ revision: 2, properties: [['a', 'options.text']] }]), readStored({ recentTouches: [touch(1, [5, 8])] }, 'a', null),
    readStored({ recentTouches: [touch(1, [5, 8])] }, 'a', { a: { at: [10, 7], heard: [[8, 5]] } }, 'options.textColor')], [true, false, false, false, false])
})
test('offline while a teammate undoes: what the room shows is stored, and the notice says rightly whose words are on the note', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), ben = w.open('ben')
  ana.away(); ben.types('By Ben'); await ben.saves(); await w.pass(500); ben.undoes('Older, by Ben'); await ben.saves(); await w.pass(500)
  ana.types('By Ana'); await ana.saves(); await w.pass(200)
  ana.live.on = true; ana.draw(copy(w.room.get('whole'))); await w.pass(60000)
  assert.equal(w.host.words(), ana.words())
  const mine = ana.words() === 'By Ana'
  assert.deepEqual(offers(w).map(([text, lost]) => [/Your words are on it/.test(text), lost]), [[mine, mine ? 'Older, by Ben' : 'By Ana']])
})
test('her own undo after her save: her words are on the note, and the notice says so', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), cy = w.open('cy')
  ana.away(); cy.types('By Cy'); await cy.saves()
  ana.types('By Ana'); ana.back(true); const hers = ana.saves(); ana.undoes('Before, by Ana'); await hers; ana.saves()
  await w.pass(20000)
  assert.deepEqual([w.all(), offers(w)], [['Before, by Ana'], [['Someone wrote in the same note at the same time as you. Your words are on it.', 'By Cy']]])
})
test('words typed before the page joined its room under another name are still its own: the one who did not read them is offered', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), cy = w.open('cy')
  ana.away(); cy.types('By Cy'); await cy.saves(); await w.pass(500)
  ana.types('By Ana'); ana.renamed(); ana.back(true); await ana.saves(); await w.pass(10000)
  assert.equal(w.requests.at(-1).wordsAt.a.second, undefined)
  assert.deepEqual([w.all(), offers(w)], [['By Ana'], [['Someone wrote in the same note at the same time as you. Your words are on it.', 'By Cy']]])
})
test('what the slate remembers of words stays small: not of a save that rewords very many notes, nor very long words', () => {
  const note = (id, text) => ({ options: { id, text }, relationships: { associations: [] } })
  const said = (n) => ({ at: [5, 1], heard: [], over: null, second: true, n })
  const many = (n, size) => {
    const nodes = Array.from({ length: n }, (_, i) => note(`n${i}`, 'x'.repeat(size)))
    const current = { nodes, recentTouches: [{ revision: 1, properties: [], words: nodes.map(({ options }) => ({ id: options.id, at: [4, 2], heard: [] })) }] }
    const patch = { changed: nodes.map(({ options }) => ({ id: options.id, paths: ['options.text'], note: note(options.id, 'new') })) }
    return weighWords(current, patch, Object.fromEntries(nodes.map(({ options }) => [options.id, said()])))
  }
  assert.equal(many(64, 10).words.length, 64); assert.deepEqual(many(65, 10).words, []); assert.equal(many(65, 10).patch.changed.length, 65)
  assert.ok(JSON.stringify(many(64, 1999).words).length < 24000); assert.equal(many(1, 5000).words[0].lost, undefined)
  // (whoever opens the slate is sent what it remembers: nobody reads there what was on a note)
  const one = many(1, 40).words[0]
  assert.ok(one.lost.sealed); assert.doesNotMatch(JSON.stringify(one), /xxxx/)
  const had = process.env.SLATEBOX_KEY_ENCRYPTION_KEY
  try { delete process.env.SLATEBOX_KEY_ENCRYPTION_KEY; assert.equal(many(1, 40).words[0].lost, undefined, 'no key: none is kept') } finally { process.env.SLATEBOX_KEY_ENCRYPTION_KEY = had }
})
test('two notes, one kept as each wrote it: one notice, and both texts are in what it copies', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), cy = w.open('cy')
  ana.away(); cy.types('A, by Cy'); cy.types('B, by Cy', 'b'); await cy.saves(); await w.pass(500)
  ana.types('A, by Ana'); ana.types('B, by Ana', 'b'); await ana.saves(); await w.pass(200)
  // (the room keeps his in one note, hers in the other)
  ana.live.on = true; ana.live.collabMap.delete('node-text:a'); ana.draw(copy(w.room.get('node-text:a')))
  w.room.set('node-text:b', copy(ana.live.collabMap.get('node-text:b'))); cy.draw(copy(w.room.get('node-text:b'))); await w.pass(20000)
  assert.deepEqual([w.host.words('a'), w.host.words('b')], ['A, by Cy', 'B, by Ana'])
  assert.deepEqual(offers(w), [['Someone wrote in the same 2 notes at the same time as you. Not all of the words are on them.', 'A, by Ana\n\nB, by Cy']])
})
test('two notes, both kept as he wrote them: one notice, which says that it is two, and what it copies holds both of hers', async (t) => {
  const w = await world(t, { lag: 100, line: true }), ana = w.open('ana'), cy = w.open('cy')
  ana.away(); cy.types('A, by Cy'); cy.types('B, by Cy', 'b'); await cy.saves(); await w.pass(500)
  ana.types('A, by Ana'); ana.types('B, by Ana', 'b'); await ana.saves(); await w.pass(200)
  ana.back(false); await w.pass(20000)
  assert.deepEqual([w.host.words('a'), w.host.words('b')], ['A, by Cy', 'B, by Cy'])
  assert.deepEqual(offers(w), [['Someone wrote in the same 2 notes at the same time as you, and their words are on them now.', 'A, by Ana\n\nB, by Ana']])
})
test('an undo that rewords a thousand notes: its save reads the slate it brought once', async (t) => {
  const w = await world(t), ana = w.open('ana'), { parse } = JSON; let reads = 0
  for (let i = 0; i < 1000; i += 1) { const one = { options: { id: `m${i}`, text: 'one', xPos: i, yPos: 0 }, relationships: { associations: [] } }; w.host.board.nodes.push(copy(one)) }
  const ben = w.open('ben'); for (const one of ben.nodes()) one.options.text = `${one.options.text}, undone`
  ben.undoes('The plan, undone')
  JSON.parse = (text, ...more) => { if (String(text).length > 50000) reads += 1; return parse(text, ...more) }
  try { await ben.saves() } finally { JSON.parse = parse }
  assert.equal(Object.keys(w.requests.at(-1).wordsAt).length, 1002)
  assert.ok(reads < 12, `the slate was read ${reads} times`); assert.ok(ana)
})
// By chance: words are saved the moment they are written, a move or an undo half a second later (Canvas.jsx); one page of three may have a slow line.
function chance(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 } }
const PLAYS = Number(process.env.LATE_PLAYS) || 60
for (const kind of ['words and moves', 'undo too', 'offline too']) test(`by chance, ${kind}: the store is what every page shows, and nobody is offered words that whoever wrote after them had read`, async (t) => {
  const seen = { plays: 0, notices: 0, wrong: [], differs: [], untold: 0 }
  for (let n = 0; n < PLAYS; n += 1) {
    const seed = n * 7919 + 11, r = chance(seed)
    await t.test(`${seed}`, async (inner) => { // eslint-disable-line no-await-in-loop, no-loop-func
      const w = await world(inner, { lag: [40, 100, 300][Math.floor(r() * 3)], line: true })
      const pages = ['ana', 'cy', 'ben'].slice(0, 2 + Math.floor(r() * 2)).map((name) => w.open(name, { ahead: Math.floor((r() - 0.5) * 20000) }))
      pages.forEach((one, i) => { one.late = seed % 3 === 0 && i === 0 ? 4000 : [60, 150, 400][Math.floor(r() * 3)] })
      // (text → what its writer had read by then)
      const texts = new Map([['The plan', new Set()]]), log = [], saves = [], due = new Map()
      let k = 0, now = 0
      const look = () => pages.forEach((one) => { one.known = new Set([...(one.known ?? []), one.words(), ...(texts.get(one.words()) ?? [])]) })
      const goOn = async (ms) => { for (let left = ms; left > 0; left -= 50) { await w.pass(50); now += 50; look(); for (const [page, at] of [...due]) if (now >= at) { due.delete(page); saves.push(page.saves()) } } } // eslint-disable-line no-await-in-loop
      const writes = (page, how) => { k += 1; const text = `${how[0].toUpperCase()}${k} by ${page.name}`; texts.set(text, new Set(page.known)); page[how](text); log.push(`${now} ${page.name} ${how} ${text} (${page.late})`) }
      for (let step = 0; step < 12; step += 1) {
        const page = pages[Math.floor(r() * pages.length)], dice = r(); look()
        if (dice < 0.5) { writes(page, 'types'); due.delete(page); saves.push(page.saves()) }
        else if (dice < 0.75 || kind === 'words and moves') { page.moves('b'); due.set(page, now + 500); log.push(`${now} ${page.name} moves`) }
        else if (kind === 'undo too') { writes(page, 'undoes'); due.set(page, now + 500) }
        else if (page.live.on) { page.away(); log.push(`${now} ${page.name} away`) } else { page.back(false); log.push(`${now} ${page.name} back`) }
        await goOn([50, 250, 1000, 5000][Math.floor(r() * 4)]) // eslint-disable-line no-await-in-loop
      }
      pages.forEach((one) => { if (!one.live.on) one.back(false); one.late = 60 }); await goOn(12000)
      await w.pass(60000); await Promise.all(saves); look()
      const stays = pages[0].words(); seen.plays += 1; seen.notices += w.said.length
      if (new Set(pages.map((one) => one.words())).size === 1 && w.host.words() !== stays) seen.differs.push([seed, stays, w.host.words(), log.join('; ')])
      const offered = offers(w)
      for (const [text, lost] of offered) {
        // (wrong: nobody wrote since without having read them; or they are on the note)
        const over = [...texts].filter(([one, read]) => one !== lost && !read.has(lost) && !texts.get(lost)?.has(one) && one !== 'The plan')
        if (!over.length || lost === stays) seen.wrong.push([seed, lost, stays, text, log.join('; ')])
      }
      const lostUnread = [...texts.keys()].filter((text) => text !== stays && text !== 'The plan' && ![...texts.values()].some((read) => read.has(text)))
      if (lostUnread.some((text) => !offered.some(([, lost]) => lost === text))) seen.untold += 1
    })
  }
  t.diagnostic(JSON.stringify({ ...seen, wrong: seen.wrong.length, differs: seen.differs.length }))
  assert.deepEqual(seen.wrong.slice(0, 2), [])
  // (offline: where two come back one after the other and a third wrote, the store may keep the words between, until the next save; as before)
  if (kind === 'offline too') assert.ok(seen.differs.length <= PLAYS / 50, `${seen.differs.length} of ${PLAYS}: ${seen.differs[0]}`)
  else assert.deepEqual(seen.differs.slice(0, 2), [])
})

test('a page that joined its room again under another name still knows its own words: nothing is said', async (t) => {
  const w = await world(t), ana = w.open('ana'), cy = w.open('cy')
  ana.types('Plan'); ana.late = 3000; const first = ana.saves(); await w.pass(200)
  ana.renamed(); ana.late = 0; ana.types('Plan B'); await ana.saves(); await w.pass(5000); await first
  assert.deepEqual([w.all(), w.said], [['Plan B'], []])
  cy.types('Plan C'); await cy.saves(); await w.pass(5000)
  assert.deepEqual([w.all(), w.said], [['Plan C'], []])
})

test('words typed here that the room does not have are not taken for the older ones it names', async (t) => {
  const w = await world(t), ana = w.open('ana'), cy = w.open('cy')
  cy.types('Plan'); await cy.saves()
  // she writes, and writes his words again: the room has not taken either
  const { set } = ana.live.collabMap
  ana.live.collabMap.set = () => ana.live.collabMap
  ana.types('Something else'); ana.types('Plan')
  ana.live.collabMap.set = set
  await ana.saves()
  assert.equal('wordsAt' in (w.requests.at(-1) ?? {}), false)
})

test('what a save says of its words is read with care', () => {
  assert.equal(readTimes({ at: [1, 2], heard: [], over: 'x'.repeat(80) }).over, null)
  assert.deepEqual([undefined, 'yes', true].map((second) => readTimes({ at: [1, 2], heard: [], second }).second), [false, false, true])
  for (const said of [null, {}, { at: [1], heard: [] }, { at: ['1', 2], heard: [] }, { at: [1, 2] }, { at: [1, 2], heard: [[1]] }, { at: [1, 2], heard: Array(500).fill([1, 1]) }, { at: [1, -2], heard: [] }]) assert.equal(readTimes(said), null)
  assert.deepEqual([hadRead({ at: [9, 1], heard: [[2, 5]] }, [5, 2]), hadRead({ at: [9, 1], heard: [[2, 5]] }, [6, 2]), hadRead({ at: [9, 1], heard: [] }, [8, 1])], [true, false, true])
  assert.notEqual(printOf('Plan'), printOf('Plan '))
  const words = followWords()
  for (let i = 0; i < 30; i += 1) words.drew({ type: 'onNodeTextChanged', data: { id: 'a', text: 'x' }, clientID: i, timestamp: i }, false)
  assert.equal(words.heard('a').length, 12)
  assert.deepEqual(words.heard('a')[0], [29, 29], 'the latest are kept')
})
