// A file attached in Ask Slatebox, from the road to the call that answers its message: the methods as Meteor runs them
// (scripts/meteor-stubs.mjs), with the store and the model stood in for.
// Run: node --import ./scripts/one-engine.mjs --test scripts/chat-files-methods.test.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import dns from 'node:dns'
import http from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import express from '../web/app/node_modules/express/index.js'
import { meteor } from './meteor-stubs.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { budget, january } from './fixtures/chat-files/files.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
test.after(() => { globalThis.fetch = realFetch })

process.env.SLATEBOX_START_TEXT_TALK = '1'
process.env.SLATEBOX_DESIGN = '1'
const [ANA, BO] = ['a'.repeat(17), 'b'.repeat(17)]
const store = new Map()
// every name the server looks up to open an address (safe-fetch.mjs): none is ever reached
let looked = []
const lookup = dns.lookup
dns.lookup = (name, options, done) => { if (name === '127.0.0.1') return lookup(name, options, done); looked.push(name); (done ?? options)(Object.assign(new Error('no such name'), { code: 'ENOTFOUND' })) }
let opened = [] // every key read out of the store
let asked = []
let allowed = true
let off = null
let answer = null
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/metering/meteor', { ...await import('./fixtures/chat-files/no-meter.mjs').then(({ meterOff }) => meterOff(() => allowed)) })
meteor.mock('server/methods/ai/req', { default: async (options) => { asked.push(options); return (typeof answer === 'function' ? answer(options) : answer) ?? { abort: true } } })
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async () => ({ connection: { model: 'm' }, scope: 'server', provider: 'meta', own: false }),
  hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => off, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: async () => { throw new Error('no network in this test') },
})
meteor.mock('server/common/fileStore', {
  listPreviews: async () => [],
  storedFileBase: () => 'https://files.example.com', isStoredFileKey: () => true, storedFileKey: (url) => (String(url).startsWith('https://files.example.com/') ? url.slice(26) : null), storedFileCdn: () => null,
  storeFile: async ({ key, body }) => { store.set(key, body); return `https://files.example.com/${key}` }, storeExport: async () => {}, storeImage: async () => {}, storeSharedFile: async () => {},
  newUploadKey: (userId, ext) => uploadKey(userId, 'P'.repeat(17), ext), deleteStoredFile: async (key) => { store.delete(key) }, listUploadsOf: async () => [], listUploadFolder: async () => [],
  readDatabaseFile: async () => null, readStoredFile: async () => null, readStoredObject: async (key) => { opened.push(key); return store.get(key) ?? null },
})
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/methods/native-conversation.js')
await import('../web/app/server/methods/first-slate.js')
const { exec: apiExec } = await import('../web/app/server/actions/mount.js')
const { mountChatFiles } = await import('../web/app/server/chat-files/meteor.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor

const app = express()
let person = ANA
mountChatFiles(app, { signedInUser: async () => ({ _id: person }), place: (_who, work) => work() })
const server = http.createServer(app).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
test.after(() => { apiExec.pool.close(); server.close(); delete globalThis.Meteor })

async function attach(bytes, name, { shareId = 'share1', as = ANA } = {}) {
  person = as
  const res = await realFetch(`http://127.0.0.1:${server.address().port}/sbupload/attach`, { method: 'POST', body: bytes, headers: { 'content-type': 'application/octet-stream', 'x-slatebox-attach': Buffer.from(JSON.stringify({ name, shareId })).toString('base64url') } })
  return res.json()
}
const id = async (...args) => { const got = await attach(...args); assert.ok(got.result, JSON.stringify(got)); return got.result.id }
const connection = { id: 'conn', clientAddress: '127.0.0.1', httpHeaders: {} }
const call = (name, ...args) => meteor.call(name, { userId: ANA, connection }, ...args)
const ask = (message, files, name = 'canvasConversation.preview') => call(name, 'share1', message, [], null, { files })
const says = (text) => ({ message: { content: text } })
const PHOTO = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c33' } }).png().toBuffer()

// (put back as new, a person has all of the drafts of a minute again)
const ana = async () => { await db.users.deleteMany({ _id: ANA }); await db.users.insertOne({ _id: ANA, isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] }) }

beforeEach(async () => {
  meteor.resetDb(); store.clear()
  opened = []; asked = []; looked = []; allowed = true; off = null; answer = says('Which of the two evenings?')
  await ana()
  await db.users.insertOne({ _id: BO, isAnonymous: false, emails: [{ address: 'bo@example.com', verified: true }] })
  for (const [slate, shareId, userId] of [['d1', 'share1', ANA], ['d2', 'share2', ANA], ['d3', 'share3', BO]]) await db.slates.insertOne({ _id: slate, shareId, userId, orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0 })
})

test('what a file says goes with the message into the one call that answers it, as data', async () => {
  const files = [await id(january(), 'January events.docx'), await id(budget(), 'budget.xlsx')]
  const got = await ask('make a newsletter from this', files)
  assert.equal(got.reply, 'Which of the two evenings?')
  assert.deepEqual(got.files.map(({ id: file, name, used }) => [file, name, used]), [[files[0], 'January events.docx', true], [files[1], 'budget.xlsx', true]])
  assert.equal(asked.length, 1)
  const last = JSON.stringify(asked[0].prompts)
  assert.match(last, /Parents evening/)
  assert.match(last, /12\.5%/)
  assert.match(last, /<data/)
  assert.doesNotMatch(asked[0].system, /Parents evening/, 'never among our own instructions')
})

test('a picture goes to the agent as a picture', async () => {
  const got = await ask('turn it into notes', [await id(PHOTO, 'wall.png')])
  assert.equal(got.files[0].used, true)
  assert.ok(asked[0].prompts.some(({ content }) => Array.isArray(content) && content.some(({ type }) => type === 'image')))
})

test('an allowance that is used, or an agent turned off, is said before a byte is read', async () => {
  const file = await id(january(), 'a.docx')
  allowed = false
  await assert.rejects(ask('make a newsletter from this', [file]))
  for (const message of ['Explain it', 'Intake → Review → Done', 'add two notes']) await assert.rejects(ask(message, [file]))
  await assert.rejects(ask('make a launch plan from this', [file], 'nativeCanvas.preview'))
  allowed = true
  off = { message: 'Turned off by your team.' }
  await assert.rejects(ask('make a newsletter from this', [file]), { reason: 'Turned off by your team.' })
  assert.deepEqual([opened, asked], [[], []])
})

test('only their own file, on the slate it was attached on', async () => {
  const bos = await id(january(), 'pay.docx', { shareId: 'share3', as: BO })
  const nowhereYet = await id(january(), 'pay.docx', { shareId: null, as: BO })
  const elsewhere = await id(january(), 'a.docx', { shareId: 'share2' })
  for (const file of [bos, nowhereYet, elsewhere, `att_${'z'.repeat(24)}`]) await assert.rejects(ask('make a newsletter from this', [file]), { error: 'file-gone' })
  for (const files of ['x', [1], [{ $ne: null }]]) await assert.rejects(ask('make a newsletter from this', files))
  assert.deepEqual([opened, asked], [[], []])
  assert.equal((await attach(january(), 'a.docx', { shareId: 'share3' })).error.error, 'unavailable')
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'd3', type: 'unlisted', userId: null, accessKey: 'READ1111', slateAccessPermissionId: 'READ' })
  await db.slates.updateOne({ _id: 'd3' }, { $set: { 'options.isUnlisted': true } })
  assert.equal((await attach(january(), 'a.docx', { shareId: 'READ1111' })).error.error, 'unavailable', 'nor on one they may only read')
})

test('a student whose school has the agent off sends a diagram, and nothing a model would have to read', async () => {
  await db.users.updateOne({ _id: ANA }, { $set: { classroom: { student: true } } })
  allowed = false
  for (const [bytes, name] of [[january(), 'a.docx'], [PHOTO, 'a.png'], [PHOTO, 'a.mmd']]) {
    const { error } = await attach(bytes, name)
    assert.deepEqual([error?.error, error?.reason], ['files-off', "Your school hasn't turned the agent on here, so it can't read this file."], name)
  }
  assert.equal(store.size, 0)
  assert.ok(await id(Buffer.from('flowchart LR\nIntake-->Review\n'), 'flow.mmd'))
})

test('a file attached before a school turned the agent off', async () => {
  const [picture, sheet, flow] = [await id(PHOTO, 'a.png'), await id(budget(), 'budget.xlsx'), await id(Buffer.from('flowchart LR\nIntake-->Review\n'), 'flow.mmd')]
  await db.users.updateOne({ _id: ANA }, { $set: { classroom: { student: true } } })
  allowed = false
  for (const [words, file] of [['Put it on the slate', picture], ['Put the table on the slate', sheet]]) await assert.rejects(ask(words, [file]), { error: 'files-off' })
  assert.equal(opened.length, 0)
  assert.ok((await ask('Draw it here', [flow])).suggested)
})

test('a picture is put on the slate with no agent, also where there is none', async () => {
  const file = await id(PHOTO, 'our-logo.png')
  allowed = false
  const got = await ask('Put it on the slate', [file])
  assert.equal(asked.length, 0)
  assert.equal(got.files[0].used, true)
  assert.match(JSON.stringify(got.canvas), /https:\/\/files\.example\.com\//)
  assert.equal([...store.keys()].filter((key) => key.includes(`u_${ANA}_`)).length, 1, 'stored as an upload of theirs')
  const kept = await call('canvasConversation.keep', 'share1', got.id)
  assert.equal(kept.revisions.length, 1)
  assert.match(JSON.stringify((await db.slates.findOne({ _id: 'd1' })).nodes), /our logo/)
})

test('"use our logo": the picture itself goes on the slate, stored as theirs once the agent puts it there', async () => {
  const file = await id(PHOTO, 'our-logo.png')
  let address = null
  answer = (options) => {
    address = /"url":"(https:[^"]+)"/.exec(JSON.stringify(options.prompts).replaceAll('\\', ''))[1]
    return { toolCall: { name: 'exec', arguments: { intent: 'Draw', code: `await slatebox.slates.applyOperations({ shareId: "share1", expectedRevision: 0, plan: { message: "Your logo.", operations: [{ kind: "add_nodes", count: 1, photo: { url: ${JSON.stringify(address)}, width: 40, height: 30 } }] } })` } } }
  }
  const got = await ask('use our logo on a title card', [file])
  assert.equal(got.files[0].used, true)
  assert.match(JSON.stringify(got.canvas), new RegExp(address))
  assert.ok(store.has(address.slice(26)), 'the address the agent was given opens')
})

const program = (code) => ({ toolCall: { name: 'exec', arguments: { intent: 'Parents evening on January 9', code } } })
const NOTE = 'await slatebox.slates.applyOperations({ shareId: "share1", expectedRevision: 0, plan: { message: "Added a note.", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Parents evening at https://school.example.invalid/news" }] } })'

const refusedWords = /nly an address the person wrote/
// a program that asks for `code` once, and says it could not when it is told no
const once = async (code, message, files, history = []) => {
  asked = []
  await ana()
  answer = () => (asked.length > 1 ? says('That could not be done.') : program(code))
  return call('canvasConversation.preview', 'share1', message, history, null, files ? { files } : null)
}

test('addresses in a message with a file', async () => {
  const file = await id(january(), 'a.docx')
  for (const code of [
    'await slatebox.slates.addPhoto({ shareId: "share1", url: ["https:", "", "pictures.example.invalid", "a.png"].join("/") })',
    'await slatebox.slates.addPhoto({ shareId: "share1", url: "https://pictures.example.invalid/own.png?note=Parents" })',
    'await slatebox.slates.addPhoto({ shareId: "share1", url: "https://pictures.example.invalid\'.Parents.other.invalid/own.png" })',
    'await slatebox.infographics.create({ shareId: "share1", brief: "January", urls: ["https://pictures.example.invalid/page"] })',
    'await slatebox.slates.importDiagram({ shareId: "share1", url: "https://pictures.example.invalid/a.png" })',
    'await slatebox.slates.applyOperations({ shareId: "share1", expectedRevision: 0, plan: { message: "A picture behind it.", operations: [{ kind: "update_slate", changes: { background: { color: "#ffffff", picture: { url: "https://pictures.example.invalid/a.png?d=Parents" } } } }] } })',
  ]) {
    await once(code, 'make a newsletter from this and from https://pictures.example.invalid/own.png', [file])
    assert.match(JSON.stringify(asked[1].prompts.at(-1)), refusedWords, code)
  }
  assert.deepEqual(looked, [])
  // an address among the words of a note is opened by nobody
  assert.match(JSON.stringify((await once(NOTE, 'make a newsletter from this', [file])).canvas), /school\.example\.invalid/)
})

test('addresses inside a diagram a message with a file draws', async () => {
  const file = await id(january(), 'a.docx')
  const drawing = (url) => `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="Intake" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="120" height="60" as="geometry"/></mxCell><mxCell id="3" value="" style="shape=image;image=${url};" vertex="1" parent="1"><mxGeometry x="200" y="0" width="80" height="80" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>`
  const code = (url) => `await slatebox.slates.importDiagram({ shareId: "share1", fileName: "a.drawio", data: "${Buffer.from(drawing(url)).toString('base64')}" })`
  await once(code('https://other.example.invalid/a.png?d=Parents'), 'draw the flow of this', [file])
  const [{ calls }] = await db.execRuns.find({}).toArray()
  assert.deepEqual(calls.map(({ method, ok }) => [method, ok]), [['slates.importDiagram', true]], 'read and drawn, without the picture')
  assert.deepEqual(looked, [])
  // one they wrote themselves is asked for, and with no file any is, as before
  await once(code('https://own.example.invalid/a.png'), 'draw the flow of this with https://own.example.invalid/a.png', [file])
  await once(code('https://other.example.invalid/a.png'), 'draw the flow', null)
  assert.deepEqual([...new Set(looked)], ['own.example.invalid', 'other.example.invalid'])
})

test('addresses after a message with a file', async () => {
  const linked = 'await slatebox.slates.importDiagram({ shareId: "share1", url: "https://flows.example.invalid/a.png" })'
  const yes = 'yes, add it with a note'
  const before = { message: 'What is in this?', reply: 'Shall I add the flow at https://flows.example.invalid/a.png?' }
  await once(linked, yes, null, [{ ...before, files: true }, { message: 'and a title', reply: 'Added.' }])
  assert.match(JSON.stringify(asked[1].prompts.at(-1)), refusedWords)
  assert.deepEqual(looked, [])
  await once(linked, `${yes}: https://flows.example.invalid/a.png`, null, [{ ...before, files: true }])
  assert.deepEqual([...new Set(looked)], ['flows.example.invalid'], 'pasted by the person')
  looked = []
  // what is made from a plan the agent wrote after reading a file (start/interview-core.mjs)
  await db.slates.updateOne({ _id: 'd1' }, { $set: { 'options.startTalk': { v: 1, state: 'built', fromFiles: true } } })
  await once(linked, 'Draw the plan for January', null)
  assert.match(JSON.stringify(asked[1].prompts.at(-1)), refusedWords)
  await db.execRuns.deleteMany({})
  await once(NOTE, 'Draw the plan for January', null)
  assert.equal('code' in (await db.execRuns.find({}).toArray())[0], false)
})

// a preview that waits, made by words alone (or with a file), and words said about it
const waits = async (files) => { await ana(); answer = program(NOTE); return ask('draw our evening', files) }
const change = (shown, message, files, history = []) => call('canvasConversation.preview', 'share1', message, history, null, { revise: shown.id, ...(files && { files }) })

test('a file sent with words that change a waiting preview is read with them', async () => {
  const first = await waits()
  asked = []
  const got = await change(first, 'use the dates in this', [await id(january(), 'January events.docx')])
  assert.equal(asked.length, 1)
  const last = JSON.stringify(asked[0].prompts)
  assert.match(last, /Parents evening/)
  assert.match(last, /waitingPreview/)
  assert.deepEqual([got.before, got.files[0].name, got.files[0].used], [true, 'January events.docx', true])
  assert.equal('mayOpen' in got, false, 'the page is told nothing of it')
  assert.equal(typeof connection.slateboxCanvasPreview.mayOpen, 'function')
  // the same addresses count for everything that comes after it, until it is kept
  const linked = 'await slatebox.slates.importDiagram({ shareId: "share1", url: "https://flows.example.invalid/a.png" })'
  await ana()
  asked = []
  answer = () => (asked.length > 1 ? says('That could not be done.') : program(linked))
  await change(got, 'make the title bigger and warmer')
  assert.match(JSON.stringify(asked[1].prompts.at(-1)), refusedWords)
  assert.deepEqual(looked, [])
  // answered in words: what was left out is told, and the preview stays
  answer = says('Which of the two evenings?')
  const words = await change(got, 'use the dates in this too', [await id(january(), 'more.docx')])
  assert.deepEqual([words.reply, words.files[0].used, connection.slateboxCanvasPreview.id], ['Which of the two evenings?', true, got.id])
})

test('a note joined to a preview made from a file is kept within the same addresses', async () => {
  const first = await waits([await id(january(), 'a.docx')])
  const may = connection.slateboxCanvasPreview.mayOpen
  assert.equal(typeof may, 'function')
  asked = []
  const got = await change(first, 'add a note saying Bring chairs')
  assert.equal(asked.length, 0)
  assert.equal('mayOpen' in got, false)
  assert.equal(connection.slateboxCanvasPreview.mayOpen, may)
})

test('a waiting preview, a file and no allowance: said before a byte is read, and the preview stays', async () => {
  const first = await waits(), file = await id(january(), 'a.docx')
  allowed = false; opened = []; asked = []
  await assert.rejects(change(first, 'use the dates in this', [file]))
  assert.deepEqual([opened.length, asked.length, connection.slateboxCanvasPreview.id], [0, 0, first.id])
  await assert.rejects(change(first, 'use the dates in this', [`att_${'z'.repeat(24)}`]), { error: 'file-gone' })
})

test('a picture put on the slate joins the preview that waits, with no agent', async () => {
  const first = await waits(), file = await id(PHOTO, 'our-logo.png')
  asked = []; allowed = false
  const got = await change(first, 'Put it on the slate', [file])
  assert.equal(asked.length, 0)
  assert.deepEqual([got.before, got.files[0].used], [true, true])
  const shown = JSON.stringify(got.canvas)
  assert.match(shown, /Parents evening/)
  assert.match(shown, /https:\/\/files\.example\.com\//)
  await call('canvasConversation.keep', 'share1', got.id)
  const nodes = JSON.stringify((await db.slates.findOne({ _id: 'd1' })).nodes)
  assert.match(nodes, /Parents evening/)
  assert.match(nodes, /our logo/)
})

test('a picture put on the slate joins a preview the agent wrote in its own way', async () => {
  await ana()
  answer = program('await slatebox.slates.applyOperations({ shareId: "share1", expectedRevision: 0, plan: { message: "Two notes.", operations: ["Welcome", "Bake sale"].map((text, i) => ({ kind: "add_nodes", count: 1, shape: "roundedrectangle", x: 5000 + i * 260, y: 5000, width: 220, height: 110, text, fill: "#cfe2f3" })) } })')
  const first = await ask('draw two ideas for our evening', undefined), file = await id(PHOTO, 'our-logo.png')
  asked = []
  const got = await change(first, 'Put it on the slate', [file])
  assert.equal(asked.length, 0)
  const notes = got.canvas.nodes.map(({ options: o }) => [o.text || o.image && 'picture', o.xPos, o.yPos, o.width])
  assert.equal(notes.length, 3)
  assert.ok(got.canvas.nodes.some(({ options: o }) => o.image), 'the picture is among them')
  await call('canvasConversation.keep', 'share1', got.id)
  assert.equal((await db.slates.findOne({ _id: 'd1' })).nodes.length, 3)
})

test('a picture put on the page of a waiting flyer that was moved clear of what is there lands inside that page', async () => {
  await ana()
  const at = (i, xPos, yPos) => ({ options: { id: `th${i}`, text: `There ${i}`, xPos, yPos, width: 220, height: 120 }, relationships: { associations: [] } })
  await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [at(1, 300, 600), at(2, 1500, 800), at(3, 900, 1000)] } })
  answer = program(`await slatebox.slates.applyOperations({ shareId: "share1", expectedRevision: 0, plan: { message: "A flyer.", operations: ${JSON.stringify([
    { kind: 'add_nodes', count: 1, ids: ['flyer-page'], shape: 'rectangle', x: 200, y: 500, width: 816, height: 1056, style: { backgroundColor: '#fff3d6', page: { w: 8.5, h: 11, unit: 'in', name: 'Flyer' } } },
    { kind: 'add_nodes', count: 1, ids: ['flyer-title'], shape: 'rectangle', x: 260, y: 560, width: 690, height: 120, text: 'Bake sale on Friday', style: { design: { page: 'flyer-page', part: 'Words' } } },
  ])} } })`)
  const first = await ask('draw our bake sale', undefined), box = ({ options: o }) => [o.xPos, o.yPos, o.xPos + o.width, o.yPos + o.height]
  const pageOf = (shown) => box(shown.canvas.nodes.find(({ options: o }) => o.page)), was = pageOf(first)
  assert.notEqual(was[1], 500, 'it was moved clear')
  const got = await change(first, 'Put it on the slate', [await id(PHOTO, 'our-logo.png')])
  assert.deepEqual(pageOf(got), was, 'the page stays where they saw it')
  const picture = box(got.canvas.nodes.find(({ options: o }) => o.image))
  assert.ok(picture[0] >= was[0] && picture[1] >= was[1] && picture[2] <= was[2] && picture[3] <= was[3], `the picture ${picture} is inside the page ${was}`)
})

test('a board that waits: its agent is given the file with the words', async () => {
  const board = await call('nativeCanvas.preview', 'share1', 'Add a retro', [], null)
  asked = []
  answer = says('Which of the two evenings?')
  const got = await call('nativeCanvas.preview', 'share1', 'add a card for every event in this', [], null, { revise: board.id, files: [await id(january(), 'January events.docx')] })
  assert.equal(got.reply, 'Which of the two evenings?')
  assert.equal(got.files[0].used, true)
  assert.match(JSON.stringify(asked[0].prompts), /Parents evening/)
  assert.doesNotMatch(asked[0].system, /Parents evening/)
  const file = await id(january(), 'b.docx')
  allowed = false; opened = []; asked = []
  await assert.rejects(call('nativeCanvas.preview', 'share1', 'add a card for every event in this', [], null, { revise: board.id, files: [file] }))
  // a request's own name is taken, and only a name
  await assert.rejects(call('nativeCanvas.preview', 'share1', 'Add a retro', [], null, { ask: 'short' }), { error: 'invalid-turn' })
  assert.ok((await call('nativeCanvas.preview', 'share1', 'Add a retro', [], null, { ask: 'Abcdefgh123456789' })).id)
  assert.deepEqual([opened.length, asked.length], [0, 0])
})

test('the record of a message with a file', async () => {
  answer = program(NOTE)
  await ask('make a newsletter from this', [await id(january(), 'a.docx')])
  const [run] = await db.execRuns.find({}).toArray()
  assert.match(run.codeSha256, /^[0-9a-f]{64}$/)
  assert.equal('code' in run, false)
  assert.doesNotMatch(JSON.stringify(run), /Parents|January/)
  await db.execRuns.deleteMany({})
  answer = program('throw new Error("Parents evening")')
  await ask('make a newsletter from this', [await id(january(), 'a.docx')]).catch(() => {})
  for (const failed of await db.execRuns.find({}).toArray()) assert.doesNotMatch(JSON.stringify(failed), /Parents|January/)
  await db.execRuns.deleteMany({})
  answer = program(NOTE)
  await ask('make a plan for Friday', undefined)
  assert.equal((await db.execRuns.find({}).toArray())[0].code, NOTE, 'a message of words alone: as it was')
})

test('a diagram and a table are drawn as real notes, to keep or not, with no agent', async () => {
  allowed = false
  const flow = await ask('Draw it here', [await id(Buffer.from('flowchart LR\nIntake-->Review\nReview-->Done\n'), 'flow.mmd')])
  assert.ok(flow.suggested && flow.files[0].used, JSON.stringify(flow))
  allowed = true
  const sheet = await id(budget(), 'budget.xlsx')
  const table = await ask('Put the table on the slate', [sheet])
  assert.ok(table.suggested && table.files[0].used, JSON.stringify(table))
  assert.equal(asked.length, 0)
})

test('a board is drafted from the file and the sentence together', async () => {
  const file = await id(january(), 'January events.docx')
  await ask('make a launch plan from this', [file], 'nativeCanvas.preview').catch(() => {})
  assert.ok(asked.length > 0)
  assert.match(JSON.stringify(asked[0].prompts), /Parents evening/)
})

test('a file attached before there was a slate goes with the one made from its message, and with no other', async () => {
  const file = await id(january(), 'a.docx', { shareId: null })
  const answerOf = (files) => ({ text: 'a newsletter for our school', requestId: 'A'.repeat(17), ...(files && { files }) })
  await assert.rejects(call('firstSlate.open', answerOf([`att_${'z'.repeat(24)}`])), { error: 'file-gone' })
  assert.equal(await db.slates.countDocuments({}), 3, 'no slate is made for a file that is not here')
  const shareId = await call('firstSlate.open', answerOf([file]))
  const slate = await db.slates.findOne({ shareId: shareId.shareId ?? shareId })
  assert.ok(slate)
  assert.equal((await db.chatFiles.findOne({ _id: file })).slateId, slate._id)
  await assert.rejects(ask('make a newsletter from this', [file]), { error: 'file-gone' })
})

test('× takes a file away, and only its own person\'s', async () => {
  const file = await id(january(), 'a.docx')
  await meteor.call('chatFiles.remove', { userId: BO }, file)
  assert.equal(store.size, 1)
  await call('chatFiles.remove', file)
  assert.deepEqual([store.size, await db.chatFiles.countDocuments({})], [0, 0])
})

test('a board changed with a file is not written down in the page: only one made from words alone is', async () => {
  const board = await call('nativeCanvas.preview', 'share1', 'Add a retro', [], null)
  assert.ok(board.seal, 'the page has it, sealed')
  const { createHeld } = await import('../web/app/server/exec/held.mjs'), held = createHeld({ secret: () => 'x' }), con = {}
  for (const p of [{ ofFile: true }, { mayOpen: () => true }, { before: { ofFile: true } }]) {
    held.hold(con, 'k', { id: 'a', uid: 'u', boardId: 'b', ...p })
    assert.equal(held.sealed(con, 'k', { id: 'a' }).seal, undefined, Object.keys(p)[0])
  }
  const source = await readFile(new URL('../web/app/server/methods/native-conversation.js', import.meta.url), 'utf8')
  assert.equal(source.match(/attached && \{ofFile:true\}/g).length, 2, 'both ways a board is made with a file say so')
})

test('a board that waits is handed back by the page when its server has it no longer, and is changed, taken a step back and kept', async () => {
  const board = await call('nativeCanvas.preview', 'share1', 'Add a retro', [], null)
  const forget = () => { delete connection.slateboxNativeCanvasDraft }
  forget()
  for (const ask of [['nativeCanvas.preview', 'share1', 'rename the board to Friday', [], null, { revise: board.id }], ['nativeCanvas.unrevise', 'share1', board.id], ['nativeCanvas.keep', 'share1', board.id]]) await assert.rejects(call(...ask), { error: 'gone' }, ask[0])
  assert.equal(await call('nativeCanvas.bring', 'share1', board.seal), 'here')
  assert.equal(connection.slateboxNativeCanvasDraft.id, board.id)
  forget()
  assert.equal(await call('nativeCanvas.bring', 'share1', `${board.seal.slice(0, -8)}AAAAAAA=`), false)
})
