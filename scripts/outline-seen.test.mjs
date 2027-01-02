// The slate as a list says what this person sees of it on the canvas, and nothing else (web/app/imports/ui/common/seenReading.mjs):
// the page's own modules and the installed engine, in Chromium.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = () => Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports)
  .map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))

async function page(t) {
  const { chromium } = createRequire(import.meta.url)('playwright'), server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports: imports() })}</script><div id="slate" style="width:1000px;height:700px"></div>`))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => { listening.close(resolve); listening.closeAllConnections() }))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const opened = await browser.newPage()
  await opened.goto(`http://127.0.0.1:${listening.address().port}/`)
  return opened
}

/** A slate whose board shows the note "Forty-two" once it is answered; readOnly: for whoever only reads. What the list says at every stage. */
const stages = async (readOnly) => {
  const [{ Slate }, { attachWorkshop }, , { waitingOn }, { boardDrawn, hideInFiles, unseenAgain, unseenUntilDrawn }, { seenReading }, { boardStands }] = await Promise.all([
    import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/seenReading.mjs'), import('/app/imports/ui/common/boardPlaces.mjs')])
  const note = (id, text, y) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: id === 'intro' ? [{ id: 'l', parentId: 'intro', childId: 'answer', label: 'Zebra' }] : [] } })
  const slate = new Slate(document.getElementById('slate'), {})
  await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0), note('answer', 'Forty-two', 200)] }))
  const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
  const opacity = () => Number(slate.nodes.one('answer').svgGroup.node.getAttribute('opacity') ?? 1)
  const settled = async (shown) => { for (let i = 0; i < 200 && opacity() !== shown; i += 1) await new Promise((resolve) => { setTimeout(resolve, 50) }) }
  const look = () => { const read = seenReading(slate), all = JSON.stringify(read); return { free: read.items.filter(({ id }) => ['intro', 'answer'].includes(id)).map(({ says }) => says), leaks: ['Forty-two', 'Zebra'].some((said) => all.includes(said)) } }
  const out = { free: look() }
  unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
  out.before = look()
  let saved = board('tray')
  const live = attachWorkshop(slate, board('tray'), { origin: { x: 400, y: 0 }, readOnly }), gone = hideInFiles(slate, 'main', () => waitingOn(saved))
  out.coming = look()
  await boardDrawn('main', slate, live)
  out.waiting = look()
  // the same slate that never had that note: the two lists are the same to the letter, with the count and every depth
  if (readOnly) {
    const other = new Slate(document.body.appendChild(Object.assign(document.createElement('div'), { style: 'width:1000px;height:700px' })), {}), intro = note('intro', 'Your turn', 0)
    await other.loadJSON(JSON.stringify({ options: {}, nodes: [{ ...intro, relationships: { associations: [] } }] }))
    const beside = attachWorkshop(other, board('tray'), { origin: { x: 400, y: 0 }, readOnly })
    await beside.whenDrawn()
    boardStands(slate, 'main', () => live)
    boardStands(other, 'main', () => beside)
    const [a, b] = [slate, other].map((one) => JSON.stringify(seenReading(one)))
    out.without = { same: a === b, read: a, never: a === b ? '' : b }
  }
  // their own answer; the saved board does not know of it
  live.update(board('yes'))
  await settled(1)
  out.one = look()
  live.update(board('tray'))
  if (readOnly) await settled(0); else await new Promise((resolve) => { setTimeout(resolve, 600) })
  out.again = look()
  // access that ends: the board goes while the slate stays for a moment
  unseenAgain('main', slate)
  live.destroy()
  gone({ lost: true })
  out.ended = look()
  saved = board('yes')
  return out
}
const SEEN = { free: ['Your turn, leads to Forty-two (Zebra)', 'Forty-two'], leaks: true }, NOT = { free: ['Your turn'], leaks: false }
const FAINT = { free: ['Your turn, leads to Forty-two (Zebra)', 'Forty-two, hidden until its board is answered'], leaks: true }

test('a note a board hides: for whoever reads, not a word of it or of its line before it is answered, at any stage', { timeout: 60000 }, async (t) => {
  const { without, ...said } = await (await page(t)).evaluate(stages, true)
  assert.ok(without.same, `with the hidden note: ${without.read}\nnever there: ${without.never}`)
  assert.match(without.read, /"count":"2 notes, 3 lanes, 1 board"/)
  assert.deepEqual(said, { free: SEEN, before: NOT, coming: NOT, waiting: NOT, one: SEEN, again: NOT, ended: NOT })
})
test('whoever may edit sees it faint, and the list says that others do not', { timeout: 60000 }, async (t) => {
  assert.deepEqual(await (await page(t)).evaluate(stages, false), { free: SEEN, before: NOT, coming: NOT, waiting: FAINT, one: FAINT, again: FAINT, ended: NOT })
})

test('a note no line goes to, hidden before its board is drawn: whoever shows the list hears it at once', { timeout: 60000 }, async (t) => {
  const { heard, asked } = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { unseenUntilDrawn }, { onReadingChange, seenReading }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/seenReading.mjs')])
    const slate = new Slate(document.getElementById('slate'), {}), out = []
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: ['Your turn', 'Forty-two'].map((text, i) => ({ options: { id: `n${i}`, text, xPos: 0, yPos: i * 200, width: 200, height: 80 }, relationships: { associations: [] } })) }))
    onReadingChange(slate, () => out.push(seenReading(slate).items.map(({ says }) => says)), 30000)
    // while a note is dragged nobody reads; who wants to keep up all the same does, now and then
    const asked = { quiet: 0, latest: 0 }, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
    onReadingChange(slate, () => { asked.quiet += 1 }, 300)
    onReadingChange(slate, () => { asked.latest += 1 }, 300, 600)
    for (let i = 0; i < 60; i += 1) { slate.nodes.one('n0').position(i, 0); await wait(25) }
    const during = { ...asked }
    await wait(600)
    unseenUntilDrawn([{ id: 'main', notes: ['n1'] }], slate)
    return { heard: out, asked: { during, after: asked.quiet } }
  })
  assert.deepEqual(heard, [['Your turn']])
  assert.equal(asked.during.quiet, 0)
  assert.ok(asked.during.latest >= 1 && asked.during.latest <= 4, `${asked.during.latest} times`)
  assert.equal(asked.after, 2) // (once it was quiet, and for the hidden note)
})

/** The same stages with the sentence on the canvas: what every note says of itself, after each (and right after, where nothing may linger). */
const said = async () => {
  const [{ Slate }, { attachWorkshop }, , { waitingOn }, { boardDrawn, hideInFiles, unseenAgain, unseenUntilDrawn }, { sayLeads }] = await Promise.all([import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'),
    import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/noteLeads.mjs')])
  const note = (id, text, y, to) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: to ? [{ id: `l-${id}`, parentId: id, childId: to, label: 'Zebra', showChildArrow: true }] : [] } })
  const slate = new Slate(document.getElementById('slate'), {}), wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
  await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0, 'answer'), note('answer', 'Forty-two', 200, 'next'), note('next', 'Go on', 400)] }))
  const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
  const says = () => Object.fromEntries([...slate.canvas.node.querySelectorAll('[aria-description]')].map((one) => [one.getAttribute('data-node-id'), one.getAttribute('aria-description')]))
  const settled = async (shown) => { for (let i = 0; i < 200 && Number(slate.nodes.one('answer').svgGroup.node.getAttribute('opacity') ?? 1) !== shown; i += 1) await wait(50) }
  const stop = sayLeads(slate), out = { free: says() }
  slate.nodes.one('next').options.text = 'Go further'
  slate.nodes.one('next').position(0, 420)
  await wait(700)
  out.changed = says()
  unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
  await wait(0)
  out.before = says()
  const live = attachWorkshop(slate, board('tray'), { origin: { x: 400, y: 0 }, readOnly: true })
  hideInFiles(slate, 'main', () => waitingOn(board('tray')))
  await boardDrawn('main', slate, live)
  await wait(0)
  out.waiting = says()
  await wait(700)
  out.later = says()
  live.update(board('yes'))
  await settled(1)
  await wait(700)
  out.one = says()
  // hidden again: not a moment in which it is still named
  let lingers = 0
  const hides = new MutationObserver(() => { const away = slate.nodes.one('answer').svgGroup.node.hasAttribute('data-workshop-reveal'); if (away) queueMicrotask(() => { if (JSON.stringify(says()).includes('Forty-two')) lingers += 1 }) })
  hides.observe(slate.canvas.node, { subtree: true, attributes: true, attributeFilter: ['data-workshop-reveal'] })
  live.update(board('tray'))
  await settled(0)
  await wait(0)
  out.again = says()
  out.lingers = lingers
  unseenAgain('main', slate)
  live.destroy()
  await wait(700)
  out.ended = says()
  out.file = slate.svg({}).includes('aria-description')
  stop()
  out.stopped = says()
  return out
}
test('a note on the canvas says what it leads to, and never names one that a board hides', { timeout: 60000 }, async (t) => {
  const all = { intro: 'leads to Forty-two (Zebra)', answer: 'leads to Go further (Zebra)' }
  assert.deepEqual(await (await page(t)).evaluate(said), { free: { ...all, answer: 'leads to Go on (Zebra)' }, changed: all, before: {}, waiting: {}, later: {}, one: all, again: {}, lingers: 0, ended: {}, file: false, stopped: {} })
})

test('what a style wrote out of a hidden note is looked for again only when words, roles or hidden notes change, not when a note moves', async () => {
  const { hideInFiles, leftOut } = await import('../web/app/imports/ui/common/hiddenNotes.mjs'), { quotingArt } = await import('../web/app/imports/api/common/waiting-notes.mjs')
  const all = [['q', 'The capital is Paris'], ['n', 'A question'], ['t', 'Paris', 'title'], ['u', 'Rome', 'title']].map(([id, text, styleRole]) => ({ options: { id, text, x: 0, ...(styleRole && { styleRole }) } }))
  const engine = { nodes: { allNodes: all, one: (id) => all.find((one) => one.options.id === id) } }
  let asked = 0, waits = ['q']
  const find = (...given) => { asked += 1; return quotingArt(...given) }
  hideInFiles(engine, 'main', () => waits, () => find)
  const out = () => [...leftOut(engine)].sort().join(' ')
  assert.equal(out(), 'q t')
  const once = asked
  all[1].options.x = 400
  for (let i = 0; i < 5; i += 1) assert.equal(out(), 'q t')
  assert.equal(asked, once, 'a note moved: nothing is read again')
  all[2].options.text = 'A city'; assert.equal(out(), 'q')
  all[3].options.text = 'Paris it is'; assert.equal(out(), 'q u')
  delete all[3].options.styleRole; assert.equal(out(), 'q')
  all[3].options.styleRole = 'title'; assert.equal(out(), 'q u')
  all[1].options.text = 'Is it Paris?'; assert.equal(out(), 'q', 'a note in sight says it')
  all[1].options.text = 'A question'; waits = ['q', 'n']; assert.equal(out(), 'n q u')
  waits = []; assert.equal(out(), '')
})
