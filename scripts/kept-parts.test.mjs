// What a page keeps of a slate when its person's session or right to edit ends (web/app/imports/api/client/offlineCanvas.js) holds
// the whole slate, with that person's changes only (own-words.mjs ownOnly), so that it can be saved as the slate. An older page
// kept only some of the notes at times: those are offered to their person. Run with the browser's store, in memory
// (offline-slates.mjs), and the server's own save (native-slate-save.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { memoryBackend, offlineSlates, waitingAsText } = await import('../web/app/imports/api/common/offline-slates.mjs')
let open = null
let backend = null
let store = null
let slateNow = null
const device = new Proxy({}, { get: (_, name) => (...args) => store[name](...args) })
meteor.mock('imports/api/client/offlineDevice', { setLeavingAsks() {}, deviceSlates: device, deviceUserId: () => 'ben', forgetOwnName() {}, getOpenPage: () => open, setOpenPage(page) { open = page }, hasIndexedDB: () => true, signingOut: () => false })
meteor.mock('imports/api/client/connectionWatch', { savesWaiting: () => false, trackSave: (save) => save, setWaitingCheck() {} })
Object.assign(meteor.Meteor, { userId: () => 'ben', loggingIn: () => false, status: () => ({ connected: true }), user: () => ({}) })
const listeners = { addEventListener() {}, removeEventListener() {} }
Object.assign(globalThis, { window: globalThis, document: { ...listeners, querySelector: () => null, documentElement: { classList: { contains: () => false } } } }, listeners)
const { editsOf, keepWhileOffline, openKept, placedAgain, saveUnsaved, seatSays, sendKept, unsavedNotice } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { leaveSaveOf, nameSave } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { PAGE_FIELDS, savePatch, saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const EDIT = CONSTANTS.slateAccessPermissions.edit.id

const mk = (id, text = id.toUpperCase()) => ({ options: { id, text, xPos: 1, yPos: 2, width: 3, height: 4 }, relationships: { associations: [] } })
const wordsOf = (entry) => entry.slate.nodes.map((note) => note.options.text)
const settle = async () => { for (let i = 0; i < 60; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
const newStore = () => { backend = memoryBackend(); store = offlineSlates({ backend, enabled: () => true }) }

// A stored slate the server's save writes to: $set (dotted paths), $inc and $push applied.
function stored(doc) {
  const board = structuredClone(doc)
  const get = (at, path) => path.split('.').reduce((value, name) => value?.[name], at)
  const set = (path, value) => {
    const names = path.split('.')
    const last = names.pop()
    names.reduce((value, name) => (value[name] ??= {}), board)[last] = value
  }
  const match = (selector) => Object.entries(selector).every(([name, value]) => (get(board, name) ?? null) === (value ?? null))
  const slates = {
    async findOne(selector) { return match(selector) ? structuredClone(board) : null },
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(path, structuredClone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne() { throw new Error('unexpected insert') },
  }
  const deps = {
    slates, saveCore: createSlateSaveCore({ slates, events: { insertOne: async () => {} } }), denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => ({ _id: 'receipt' }) }, isTeamAdmin: async () => false,
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: 1700000000000,
  }
  return { board, save: (request) => saveNativeSlate(deps, { _id: 'ben' }, request) }
}

// board: a board stands on the slate; its cards are the board's, not among the slate's notes
const BOARD = { creative: { revision: 3, trades: {}, model: { kind: 'workshop', workshop: { cards: [{ id: 'card', text: 'A card', lane: 'l1' }], lanes: [{ id: 'l1', title: 'One' }] } } } }
const newServer = (nodes, { board = false } = {}) => stored({ _id: 'slate1', userId: 'ben', shareId: 'share1', revision: 1, recentTouches: [], options: { name: 'Plan', isUnlisted: true }, nodes, ...(board && structuredClone(BOARD)) })
const openedOf = (server) => ({ accessLevel: EDIT, slateBase: { options: { id: 'slate1', name: 'Plan' }, nodes: structuredClone(server.board.nodes), recentTouches: structuredClone(server.board.recentTouches), nativeConversationRevision: server.board.nativeConversationRevision ?? 0 } })

/** Ben's page on the slate as stored. draft: what stands in the open text box of note a, or, with a board on it, of the board's card. */
async function page(t, server, { draft = null, board = false, look = async () => null } = {}) {
  const nodes = structuredClone(server.board.nodes)
  const card = board ? mk('card', 'A card') : null
  let box = draft
  ;(card ?? nodes.find((one) => one.options.id === 'a')).editor = { isInlineEditing: () => box !== null, draft: () => ({ text: box }), cancelInline() { box = null } }
  const exported = () => ({ options: { id: 'slate1', name: 'Plan' }, nodes: nodes.map(({ options, relationships }) => structuredClone({ options, relationships })) })
  const collab = { invoke: (pkgs) => [pkgs].flat().forEach(({ data }) => { nodes.find((one) => one.options.id === data.id).options.text = data.text }), send() {} }
  slateNow = { exportJSON: () => JSON.stringify(exported()), saveBase: saveBaseOf(exported()), options: exported().options, nodes: { allNodes: card ? [...nodes, card] : nodes }, collab, governanceOf: (note) => (note === card ? {} : null) }
  const slate = slateNow
  const key = `k${Math.random()}`
  const told = []
  let writes = true
  await store.remember({ key, userId: 'ben', slate: exported(), access: 'edit' })
  t.after(saveUnsaved(key, { getSlate: () => slate, save: async () => {}, mayWrite: () => writes, look, tell: (...said) => told.push(said), onLost: () => { writes = false }, onBack: () => { writes = true } }))
  const rewords = (note, text) => { note.options.text = text; editsOf(key).mine({ type: 'onNodeTextChanged', data: { id: note.options.id, text } }) }
  return { key, slate, nodes, told, exported, rewords, waits: () => store.waits(key, 'ben') }
}
/** The slate opened again: what waits is sent to the server's own save. Answers what sendKept said and the saves made. */
async function opensAgain(server, key) {
  const saves = []
  meteor.Meteor.callAsync = (name, args) => { saves.push(args); return server.save({ ...args, routeKey: 'share1', slate: { ...args.slate, options: { ...args.slate.options, id: 'slate1' } } }) }
  const answer = await sendKept(key, server.board.nativeConversationRevision ?? 0, { opened: openedOf(server), open: async () => openedOf(server) })
  return { answer, saves }
}
const textsOn = (server) => server.board.nodes.map((note) => note.options.text)

test('words written on one card as the session ends, again and again: each is saved, and every other note stays', async (t) => {
  newStore()
  const server = newServer(['a', 'b', 'c', 'd'].map((id) => mk(id)), { board: true })
  const written = ['A, first', 'A, second', 'A, third']
  for (const words of written) {
    const one = await page(t, server, { draft: words, board: true })
    await open.sessionEnded()
    assert.equal((await opensAgain(server, one.key)).answer.sent, true)
  }
  assert.deepEqual(textsOn(server), ['A', 'B', 'C', 'D', ...written])
  assert.equal(new Set(server.board.nodes.map((note) => note.options.id)).size, 7)
})

test('more changes than a save can name one by one: the whole slate is kept, and saved', async (t) => {
  for (const way of ['session', 'access']) {
    newStore()
    const server = newServer([...Array(5100).keys()].map((i) => mk(i ? `n${i}` : 'a', `Note ${i}`)))
    const one = await page(t, server, { draft: 'A, last words' })
    const moved = one.nodes.slice(1, 5050)
    moved.forEach((note) => { note.options.xPos = 900 })
    editsOf(one.key).mine({ type: 'onNodesMove', data: { nodes: moved.map((note) => ({ id: note.options.id })) } })
    // what a teammate changed, and added, is not this person's to keep
    one.nodes[5060].options.text = 'By a teammate'
    editsOf(one.key).theirs({ type: 'onNodeTextChanged', data: { id: 'n5060', text: 'By a teammate' } })
    one.nodes.push(mk('theirs'))
    editsOf(one.key).theirs({ type: 'onNodeAdded', data: { nodeOptions: [one.nodes.at(-1).options] } })
    if (way === 'session') await open.sessionEnded(); else { seatSays(one.key, 'none'); await settle() }
    const [entry] = await one.waits()
    assert.equal(savePatch(entry.saveBase, entry.slate), null)
    assert.deepEqual(entry.slate.nodes.map((note) => note.options.id), server.board.nodes.map((note) => note.options.id), way)
    assert.equal(entry.slate.nodes[5060].options.text, 'Note 5060')
    if (way === 'access') {
      const [, entries] = one.told.find(([what]) => what === 'ended')
      assert.match(waitingAsText(entries), /^Plan, .*UTC\n\nNotes you reworded\n- A, last words\n {2}\(before: Note 0\)\n\nNotes you moved or restyled: 5049\n$/)
      continue
    }
    const { answer, saves } = await opensAgain(server, one.key)
    assert.deepEqual([answer.sent, saves.length, saves[0].patch], [true, 1, undefined])
    assert.deepEqual([server.board.nodes.length, server.board.nodes[0].options.text, server.board.nodes.filter((note) => note.options.xPos === 900).length], [5100, 'A, last words', 5049])
  }
})

test('what waited before is saved too, each once: the page\'s own is kept anew, another tab\'s stays beside it', async (t) => {
  newStore()
  const server = newServer(['a', 'b', 'c', 'd'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  const other = one.exported()
  other.nodes[2].options.text = 'C, in another tab'
  await store.keepPending({ key: one.key, userId: 'ben', slate: other, saveBase: one.slate.saveBase, page: 'another', access: 'edit', edits: editsOf(one.key).state })
  one.rewords(one.nodes[1], 'B, reworded')
  await open.sessionEnded()
  const kept = await one.waits()
  // the page's, the other tab's, and the card's words, which only add a note
  assert.equal(kept.length, 3)
  assert.deepEqual(kept.map((entry) => { const { changed, added } = savePatch(entry.saveBase, entry.slate); return [changed.map((one) => one.id), added.map((note) => note.options.text)] }).sort(), [[[], ['A, on the card']], [['b'], []], [['c'], []]])
  // an older page still open may send them as they are: each holds every note, and takes none away
  for (const entry of kept) assert.deepEqual(savePatch(entry.saveBase, entry.slate).removed, [])
  const { answer, saves } = await opensAgain(server, one.key)
  assert.deepEqual([saves.length, answer.sent, answer.refused], [3, true, undefined])
  assert.deepEqual(textsOn(server), ['A', 'B, reworded', 'C, in another tab', 'D', 'A, on the card'])
  assert.equal((await opensAgain(server, one.key)).saves.length, 0)
})

test('kept by an older page, which did not say whether it is all of the slate: some of its notes are offered, never drawn or saved as the slate', async () => {
  const all = ['a', 'b', 'c', 'd', 'card-words'].map((id) => mk(id))
  const saveBase = saveBaseOf({ options: { id: 'slate1', name: 'Plan' }, nodes: all })
  const without = (...ids) => all.filter((note) => !ids.includes(note.options.id))
  const edits = { own: new Map([['card-words', null]]), others: new Set(), reworded: new Set(), labels: new Set(), theirLabels: new Set(), all: false, settings: false }
  // nodes: what was kept; saved: whether it goes to the server; offered: the words offered, null when nothing is said
  const cases = [
    ['no note left', { nodes: [] }, false, []],
    ['one note, as the server has it', { nodes: [mk('b')] }, false, []],
    ['one note, reworded', { nodes: [mk('b', 'B, more')] }, false, [['B, more']]],
    ['a card\'s words twice', { nodes: [mk('card-words', 'one'), mk('card-words', 'two')] }, false, [['one', 'two']]],
    ['all notes, one reworded', { nodes: [mk('a', 'A, more'), ...without('a')] }, true, null],
    ['a note deleted', { nodes: without('c') }, true, null],
    ['kept whole, a card\'s words deleted', { nodes: without('card-words'), edits }, true, null],
    ['by a newer page, a card\'s words deleted', { nodes: without('card-words'), whole: true }, true, null],
  ]
  for (const [title, { nodes, ...more }, saved, offered] of cases) {
    newStore()
    const server = newServer(all)
    const slate = (notes) => ({ options: { id: 'slate1', name: 'Plan' }, nodes: structuredClone(notes) })
    await store.remember({ key: 'k', userId: 'ben', slate: slate(all), access: 'edit' })
    await backend.changePending('k', () => ({ put: { key: 'k', of: 'k', userId: 'ben', access: 'edit', page: 'older', at: Date.now(), saveId: 'older-1', saveBase, slate: slate(nodes), ...more }, drop: [] }))
    // with no connection: the slate as it was
    const kept = await openKept('k')
    assert.deepEqual([kept.slateBase.nodes.length, kept.unsent], saved ? [nodes.length, true] : [5, false], title)
    // the server does not answer: the page draws what waits, and only that
    meteor.Meteor.callAsync = async () => { throw new Error('no answer') }
    const unanswered = await sendKept('k', 0, { opened: openedOf(server), open: async () => openedOf(server) })
    assert.equal(unanswered.waiting?.length ?? 0, saved ? 1 : 0, title)
    if (saved) assert.equal(unanswered.refused, undefined, title)
    else assert.deepEqual([unanswered.refused, unanswered.entries.map(wordsOf)], ['part', offered], title)
    const { answer, saves } = await opensAgain(server, 'k')
    assert.equal(saves.length, saved ? 1 : 0, title)
    if (saved) { assert.deepEqual(textsOn(server), nodes.map((note) => note.options.text), title); continue }
    assert.deepEqual(textsOn(server), all.map((note) => note.options.text), title)
    // with nothing in it to offer it was said once, with no download, and is gone
    assert.equal(answer.refused, offered.length ? 'part' : undefined, title)
    assert.equal((await store.waits('k', 'ben')).length, offered.length, title)
    const notice = unsavedNotice('refused', { key: 'k', entries: unanswered.entries, why: 'part' })
    assert.deepEqual([notice.text, notice.action?.label], ['Some of your latest changes to this slate could not be saved.', offered.length ? 'Save a copy to My slates' : undefined], title)
  }
})

test('a save of the slate without a card\'s words reached the server as the session ended: the words are still saved', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  one.rewords(one.nodes[1], 'B, reworded')
  const { saveId } = nameSave(one.slate, one.slate.exportJSON())
  await open.sessionEnded()
  server.board.nodes[1].options.text = 'B, reworded'
  server.board.recentTouches = [{ saves: [saveId] }]
  await opensAgain(server, one.key)
  assert.deepEqual(textsOn(server), ['A', 'B, reworded', 'A, on the card'])
})

test('a card\'s words are their writer\'s own, also after someone else replaced the whole slate', async (t) => {
  for (const way of ['session', 'access']) {
    newStore()
    const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
    const one = await page(t, server, { draft: 'A, on the card', board: true })
    editsOf(one.key).theirs({ type: 'onSlateReplaced', data: {} })
    if (way === 'session') await open.sessionEnded(); else { seatSays(one.key, 'none'); await settle() }
    assert.ok((await one.waits()).flatMap(wordsOf).includes('A, on the card'), way)
  }
})

test('the page\'s last save as it goes comes after a card\'s words were kept: they are still saved, once', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  one.rewords(one.nodes[1], 'B, reworded')
  await open.sessionEnded()
  await server.save(leaveSaveOf({ slate: one.slate, routeKey: 'share1', hasLocalEdit: true }).input)
  await opensAgain(server, one.key)
  assert.deepEqual(textsOn(server), ['A', 'B, reworded', 'A, on the card'])
  assert.equal((await opensAgain(server, one.key)).saves.length, 0)
})

test('a save under way arrives, and a teammate rewords that note before what was kept is sent: the teammate\'s words stay', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  one.rewords(one.nodes[1], 'B, reworded')
  const underWay = leaveSaveOf({ slate: one.slate, routeKey: 'share1', hasLocalEdit: true })
  await open.sessionEnded()
  await server.save(underWay.input)
  server.board.nodes[1].options.text = 'B, by a teammate'
  server.board.revision += 1
  const { saves } = await opensAgain(server, one.key)
  assert.equal(saves.length, 1)
  assert.deepEqual(textsOn(server), ['A', 'B, by a teammate', 'A, on the card'])
})

test('the right to edit ends: a card\'s words are offered with the rest, the slate named once, and once more when it is opened', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  one.rewords(one.nodes[1], 'B, reworded')
  seatSays(one.key, 'none')
  await settle()
  const ended = one.told.filter(([what]) => what === 'ended')
  assert.deepEqual([ended.length, ended[0][1].length, ended[0][2].kept], [1, 1, true])
  const written = /^Plan, .* UTC\n\n(Notes you added\n- A, on the card\n\n?|Notes you reworded\n- B, reworded\n {2}\(before: B\)\n\n?){2}$/
  assert.match(waitingAsText(ended[0][1]), written)
  const kept = await one.waits()
  assert.deepEqual([kept.length, kept.every((entry) => Boolean(entry.refused))], [2, true])
  assert.match(waitingAsText(kept), written)
  assert.deepEqual(textsOn(server), ['A', 'B'])
})

test('they may edit after all: a card\'s words are offered at once, and wait no longer', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  let answer = null
  const one = await page(t, server, { draft: 'A, on the card', board: true, look: async () => answer })
  seatSays(one.key, 'none')
  await settle()
  answer = openedOf(server)
  seatSays(one.key, 'write')
  await settle()
  const [, entries] = one.told.find(([what]) => what === 'back')
  assert.deepEqual(entries.map(wordsOf), [['A, on the card']])
  assert.deepEqual((await one.waits()).filter((entry) => !entry.sent), [])
  assert.equal((await opensAgain(server, one.key)).saves.length, 0)
})

test('one of the two could not be kept: that is said', async (t) => {
  newStore()
  const server = newServer(['a', 'b'].map((id) => mk(id)), { board: true })
  const one = await page(t, server, { draft: 'A, on the card', board: true })
  one.rewords(one.nodes[1], 'B, reworded')
  const { keepPending } = store
  store.keepPending = async (entry) => (wordsOf(entry).includes('A, on the card') ? false : keepPending(entry))
  seatSays(one.key, 'none')
  await settle()
  assert.equal(one.told.find(([what]) => what === 'ended')[2].kept, false)
})

test('whatever way the page keeps it, what waits says which fields the page knows and how far its room went', async (t) => {
  const ways = {
    'no connection': async (one) => {
      const { status } = meteor.Meteor
      meteor.Meteor.status = () => ({ connected: false })
      try { keepWhileOffline(one.key, () => one.slate)(); await settle() } finally { meteor.Meteor.status = status }
    },
    'the session ends': () => open.sessionEnded(),
    'the right to edit ends': async (one) => { seatSays(one.key, 'none'); await settle() },
  }
  for (const [way, keeps] of Object.entries(ways)) {
    newStore()
    const one = await page(t, newServer(['a', 'b'].map((id) => mk(id)), { board: true }), { draft: way === 'no connection' ? null : 'A, on the card', board: true })
    one.slate.collab.roomTime = () => 55
    one.rewords(one.nodes[1], 'B, reworded')
    await keeps(one)
    const kept = await one.waits()
    // (a card's words are an entry of their own)
    assert.equal(kept.length, way === 'no connection' ? 1 : 2, way)
    for (const entry of kept) assert.deepEqual([entry.fields, entry.roomTime], [PAGE_FIELDS, 55], way)
  }
})

test('a copy of one\'s words says so when a picture of it is not kept any more, and only when the server says that', async (t) => {
  const { picturesGone, picturesToAsk } = await import('../web/app/imports/api/client/picturesGone.mjs')
  const origin = 'https://app.slatebox.com'
  const [own, agents, deck] = ['2026/12/01/u_anaanaanaanaanaan_picturepicturepic.jpg', '2026/12/01/ai_anaanaanaanaanaan_picturepicturepic.png', '2026/12/presentation_anaanaanaanaanaan_picturepicturepic.png']
  const ours = (key) => `${origin}/stored-photo?of=${encodeURIComponent(`https://files.slatebox.com/${key}`)}`
  const shown = (image, text = 'Mine') => ({ options: { id: image, text, image } })
  assert.deepEqual(picturesToAsk([shown(`https://files.slatebox.com/${own}`), shown(`url("https://files.slatebox.com/${agents}")`), shown(`/files/${own}`), shown(`${origin}/files/${deck}`), shown(`https://files.slatebox.com/${own}`),
    // none of these is a file that goes with a slate
    shown('https://example.com/cat.png'), shown('https://example.com/Screenshot_1746196282000.png'), shown('data:image/png;base64,AAAA'), shown(undefined, `https://files.slatebox.com/${deck}`), {}], origin),
  [ours(own), ours(agents), `${origin}/files/${own}`, `${origin}/files/${deck}`])
  const nodes = [shown(`https://files.slatebox.com/${own}`), shown(`https://files.slatebox.com/${agents}`)]
  const answers = (...list) => async () => { const next = list.shift(); if (next instanceof Error) throw next; return { status: next } }
  for (const [list, gone] of [[[200, 200], false], [[200, 404], true], [[404, new Error('away')], true], [[503, 429], false], [[new Error('away'), 500], false]]) assert.equal(await picturesGone(nodes, { origin, ask: answers(...list) }), gone, String(list))
  assert.equal(await picturesGone(nodes, { origin, ask: () => new Promise(() => {}), waitMs: 5 }), false, 'no answer in time')
  let asked = 0
  assert.equal(await picturesGone(nodes, { origin, ask: () => ((asked += 1) === 1 ? new Promise(() => {}) : Promise.resolve({ status: 404 })), waitMs: 2000 }), true, 'one slow answer does not hide a 404')
  assert.equal(await picturesGone([shown(undefined)], { origin, ask: () => assert.fail('nothing to ask about') }), false)

  // the notice itself
  const before = { callAsync: meteor.Meteor.callAsync, fetch: globalThis.fetch, location: globalThis.location }
  t.after(() => { meteor.Meteor.callAsync = before.callAsync; globalThis.fetch = before.fetch; globalThis.location = before.location })
  globalThis.location = { origin }
  meteor.Meteor.callAsync = async () => 'new-share'
  for (const [status, line2] of [[404, 'Some pictures may be missing from the copy.'], [200, undefined]]) {
    newStore()
    globalThis.fetch = async () => ({ status })
    const slate = { options: { id: 'slate1', name: 'Plan' }, nodes: [{ ...mk('a', 'Mine'), options: { ...mk('a', 'Mine').options, image: `https://files.slatebox.com/${own}` } }] }
    const said = []
    const notice = unsavedNotice('refused', { key: 'k', entries: [{ slate, saveBase: saveBaseOf({ options: slate.options, nodes: [] }), at: 0 }], why: 'gone', show: (one) => said.push(one) })
    assert.equal(notice.action.label, 'Save a copy to My slates')
    await notice.action.run()
    assert.deepEqual([said.length, said[0].text, said[0].line2, said[0].severity], [1, 'Your words are in a new slate in My slates.', line2, 'success'])
  }
})
test('a run moved the note this person just moved: their page tells the room, for that note only, and only while it has the room', () => {
  const told = []
  const slate = { collab: { synced: true, collabMap: new Map(), writeToRoom: (pkg, name) => told.push([name, pkg]) } }
  editsOf('placed').mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 300, y: 40 }] } })
  const placed = [{ id: 'a', x: 800, y: 0 }, { id: 'b', x: 1, y: 1 }] // (b: a teammate's move, their page tells it)
  placedAgain('placed', placed, slate)
  assert.deepEqual(told, [['placed:a', { type: 'onNodesMove', data: { dur: 0, nodes: [{ id: 'a', x: 800, y: 0 }] } }]])
  slate.collab.synced = false
  placedAgain('placed', placed, slate)
  slate.collab.synced = true
  // (words of theirs on it are no move, nor is a move from before a teammate's)
  editsOf('worded').mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'mine' } })
  placedAgain('worded', placed, slate)
  assert.equal(told.length, 1)
})
