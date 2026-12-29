// The page a phone opens on (web/app/imports/api/common/open-on.mjs): a slate that names one is shown at that page's
// full width under 600 px, by the canvas, by the library's live slate and in the server's first view, all at the same
// place. A wider window and every other slate are framed whole, as before. createSlate.js itself runs here, with the
// canvas and the account stood in for, so what it does to a phone's camera is read from the canvas, not from its source.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'
import { OPEN_ON_PAD, openOnRegion, phoneOpening } from '../web/app/imports/api/common/open-on.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { SHELL_BOARD_FIELDS, canvasShellBoard, canvasShellBoardHtml, shellPhoneFit } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
const drawn = DESIGN_STARTERS.map((starter) => librarySlateContent(starter, applyPlanToJSON).slate)
const engine = (width) => { const calls = []; return { calls, element: { clientWidth: width }, fitToWidth: (...args) => calls.push(args) } }

test('every design starter, and a copy of it, opens on its first page at phone width and whole on a wider window', () => {
  for (const [i, slate] of drawn.entries()) {
    const { shape } = DESIGN_STARTERS[i].pages[0]
    const copy = copyDocument(slate, { id: 'c', shareId: 's', user: { _id: 'u' }, now: new Date(0), name: 'Mine' })
    for (const each of [slate, copy]) {
      const region = openOnRegion(each)
      assert.deepEqual([region.width, region.height], [shape.width, shape.height])
      const phone = engine(390)
      phoneOpening(phone, each)()
      assert.deepEqual(phone.calls, [[region, OPEN_ON_PAD, 1]])
      assert.equal(phoneOpening(engine(600), each), null)
      assert.equal(phoneOpening(engine(1440), each), null)
    }
  }
})

// createSlate.js with stand-ins for what it reaches outside this subject: the account, the canvas, saving and the fonts.
const standIn = (code) => `data:text/javascript,${encodeURIComponent(code)}`
const STAND_INS = {
  'meteor/meteor': standIn('export const Meteor = { user: () => null }'),
  slateboxjs: standIn('export const Slatebox = { utils: {}, get slate() { return globalThis.openOnTestCanvas } }'),
  './engineMarks': standIn('export const noteEngine = () => {}'),
  './stickyShape': standIn(''), // registers the sticky note's outline with the engine, which is a stand-in here
  './saveSlate': standIn('export default async () => {}'),
  '../common/models': standIn('export const Organizations = {}, OrganizationSettings = {}'),
  '../common/constants': standIn('export default { methods: {} }'),
  '../common/ai': standIn('export const createAINodes = async () => {}'),
  '../../ui/components/node/defaultShapes': standIn('export default []'),
  '../../ui/common/page-team': standIn('export const callForTeam = async () => {}'),
  '../../ui/components/presentations/slateFaces.mjs': standIn('export const loadSlateFaces = async () => {}'),
}
registerHooks({
  resolve: (specifier, context, next) => (context.parentURL?.endsWith('/api/client/createSlate.js') && STAND_INS[specifier] ? { url: STAND_INS[specifier], shortCircuit: true } : next(specifier, context)),
  load: (url, context, next) => next(url, url.endsWith('/api/client/createSlate.js') ? { ...context, format: 'module' } : context),
})

/** Open a stored slate as the canvas page does, on a canvas `width` px wide: { slate, did: every camera move and load, in order }. */
async function opened(stored, width, how = {}) {
  const { default: createSlate } = await import('../web/app/imports/api/client/createSlate.js')
  const did = []
  const v2 = {
    element: { clientWidth: width, clientHeight: 700, style: {} }, options: {}, nodes: { allNodes: [] },
    canvas: { node: { style: {} }, viewbox: (...view) => did.push(['sheet', ...view.map(Math.round)]) }, disablePanZoom: () => did.push(['still']),
    fitToWidth: (region, pad) => did.push(['frame', region, pad]),
    loadJSON: async (json, preserve, skipZoom) => { did.push(['load', JSON.parse(json).nodes.length, skipZoom ? 'camera left' : 'fitted whole']) },
  }
  globalThis.openOnTestCanvas = class { constructor(options) { this.options = options } async init() { return Object.assign(this, { v2, loadJSON: v2.loadJSON }) } }
  try { return { slate: await createSlate(stored, {}, false, true, null, { offline: true, ...how }), did } } finally { delete globalThis.openOnTestCanvas }
}

test('on a phone the canvas page frames the first page before a note is drawn and after, and keeps that framing for the phone editor', async () => {
  for (const stored of drawn) {
    const page = openOnRegion(stored)
    const { slate, did } = await opened(stored, 390)
    assert.deepEqual(did, [['frame', page, OPEN_ON_PAD], ['load', stored.nodes.length, 'camera left'], ['frame', page, OPEN_ON_PAD]])
    // Canvas.jsx calls this once a phone's toolbars are in, instead of fitting the whole slate
    assert.equal(typeof slate.phoneFrame, 'function')
    slate.phoneFrame()
    assert.deepEqual(did.at(-1), ['frame', page, OPEN_ON_PAD])
  }
})

test('on a wider window, and for a slate that names no page, the canvas page fits the whole slate and keeps no framing', async () => {
  const plain = { options: {}, nodes: drawn[0].nodes }
  for (const [stored, width] of [[drawn[0], 1440], [plain, 390], [plain, 1440]]) {
    const { slate, did } = await opened(stored, width)
    assert.deepEqual(did.at(-1), ['load', stored.nodes.length, 'fitted whole'])
    assert.ok(did.every(([what, region]) => what !== 'frame' || region.width > 1080), 'never one page')
    assert.equal(slate.phoneFrame, undefined)
  }
})

test('an embed has no small map and no zoom control, as nothing moves it; every other page keeps what its slate says', async () => {
  const asks = async (options, how) => { const { slate } = await opened({ options, nodes: drawn[0].nodes }, 1440, how); return [slate.options.showbirdsEye, slate.options.showZoom] }
  assert.deepEqual(await asks({}, { embed: true }), [false, false])
  assert.deepEqual(await asks({ showbirdsEye: true, showZoom: true }, { embed: true }), [false, false])
  assert.deepEqual(await asks({}), [true, true])
  assert.deepEqual(await asks({ showbirdsEye: false, showZoom: false }), [false, false])
  assert.match(readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8'), /\{ offline, reads: Boolean\(asEmbed \|\| accessLevel\.current\.isReadOnly \|\| accessLevel\.current\.isCommentOnly\), embed: Boolean\(asEmbed\) \}/)
})

test('an embed is put on all of its slate before a note is drawn; one that names the page it opens on shows that page on a phone as it did', async () => {
  const [stored] = drawn, page = openOnRegion(stored)
  const phone = await opened(stored, 390, { embed: true })
  assert.deepEqual(phone.did, [['frame', page, OPEN_ON_PAD], ['load', stored.nodes.length, 'camera left'], ['frame', page, OPEN_ON_PAD]])
  assert.equal(phone.slate.v2.embedPlaced, undefined)
  for (const [each, width] of [[stored, 1440], [{ options: {}, nodes: stored.nodes }, 390]]) {
    const { slate, did } = await opened(each, width, { embed: true })
    assert.deepEqual(did.slice(0, 2).map(([what]) => what), ['still', 'sheet'])
    assert.equal(did.filter(([what]) => what === 'sheet').length, 1)
    assert.equal(slate.v2.embedPlaced, true)
  }
})

test('a slate that names no page, or one that is gone, is framed whole as before', () => {
  const note = { options: { id: 'a', x: 0, y: 0, width: 10, height: 10 } }
  for (const slate of [null, {}, { nodes: [note] }, { options: { openOn: 'b' }, nodes: [note] }, { options: { openOn: 4 }, nodes: [note] }, { options: { openOn: 'a' }, nodes: [{ options: { id: 'a', x: 'x', y: 0, width: 10, height: 10 } }] }]) {
    assert.equal(openOnRegion(slate), null)
    assert.equal(phoneOpening(engine(390), slate), null)
  }
})

test('the server paints that page where the canvas will draw it on a phone', () => {
  assert.equal(SHELL_BOARD_FIELDS['options.openOn'], 1)
  for (const slate of drawn) {
    const board = canvasShellBoard({ ...slate, options: { ...slate.options, isPublic: true, isPrivate: false, isUnlisted: false } })
    const { phone } = board
    const page = openOnRegion(slate)
    assert.deepEqual([phone.region.x + phone.ox, phone.region.y + phone.oy, phone.region.width], [page.x, page.y, page.width])
    const fit = shellPhoneFit({ w: 390, h: 700 }, phone)
    assert.ok(phone.region.x * fit.scale + fit.x >= 0 && (phone.region.x + phone.region.width) * fit.scale + fit.x <= 390, 'its full width is in view')
    assert.ok(fit.scale > 0.3, `readable: ${fit.scale}`)
    assert.ok(phone.notes.length < board.notes.length, 'only that page')
    assert.match(canvasShellBoardHtml(board), /sb-p" data-fit=/)
  }
  const plain = { options: { isPublic: true }, nodes: [{ options: { id: 'a', x: 0, y: 0, width: 100, height: 60, text: 'Hello' } }] }
  assert.equal('phone' in canvasShellBoard(plain), false, 'every other slate as before')
})

test('the canvas, the phone editor and the library page all ask the one helper', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
  assert.match(read('api/client/createSlate.js'), /phoneOpening\(engine, stored\)[\s\S]*framedBoard = await phoneBoardCamera\(slate, loaded, \{ embed, reads \}\)/)
  assert.match(read('ui/pages/Canvas.jsx'), /slate\.current\.phoneFrame \?\?/)
  assert.match(read('ui/components/library/LibraryLiveSlate.jsx'), /openOnRegion\(json\)/)
})
