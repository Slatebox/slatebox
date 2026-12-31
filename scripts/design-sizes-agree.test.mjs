// A date or a place changed by hand on one page of a design is not left old on its story unsaid: a card offers it at once, the page's
// Download and "is it ready?" name it, and "a story of this" brings the story that is there up to date.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { differNote, differWords, differing } from '../web/app/imports/api/common/design/differ.mjs'
import { readPages, setOf, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (/\/executeSlateOperations$/.test(specifier)) return { url: 'data:text/javascript,export default (run) => globalThis.__ran(run)', shortCircuit: true }
    if (specifier.startsWith('/imports/')) for (const ext of ['', '.mjs', '.js', '.jsx']) { const file = app + specifier + ext; if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true } }
    return next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true }), win = dom.window
for (const k of ['window', 'Event', 'CustomEvent', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const NOW = new Date(2026, 11, 24)
await pageWords()
async function made(make, look, text) {
  const { said, names } = startersFit(make, text, NOW), one = wordStarter(await loadStarter(look ?? names[0]), make, said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const page = `${one.page}_page`, w = world({ nodes: slate.nodes, host: { pageInView: () => page, made: () => ({ make, starter: look, text, told: '' }), now: () => NOW } })
  const pages = () => readPages(w.nodes()), on = (id) => pages().find((p) => p.id === id), mate = pages().find((p) => p.id !== page).id
  return { ...w, page, mate, pages, on, line: (part, id = page) => on(id).parts.find((o) => o.partName === part), says: (id) => on(id).parts.filter(wordsOf).map((o) => wordsOf(o).replace(/\s+/g, ' ')) }
}
const PARTY = ['invitation', 'toasted', 'Birthday party for Nora, turning 7, Sunday January 24, 1 pm to 4 pm, 88 Canal Road, RSVP to Dana 555 0188 by January 15']
/** The front as it was changed by hand: another day and another place. */
async function byHand() {
  const w = await made(...PARTY)
  w.edit(w.line('Day').id, { text: 'Saturday January 30' })
  w.edit(w.line('Place').id, { text: '12 New Street' })
  return w
}

test('the pages of a finished design agree, on every design there is', async () => {
  for (const [make, text] of [[PARTY[0], PARTY[2]], ['flyer', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'], ['menu', 'Lunch at Noor: lentil soup 7, falafel wrap 11, lamb plate 19, mint tea 3'], ['business-card', 'Ana Ruiz, dog walker, 555 0142, 12 Mill Lane'], ['card', 'Happy birthday card for my brother Dan, turning 40, love from Jo'], ['poster', 'Quiz night every Thursday at 8 pm, The Red Lion']]) {
    for (const look of startersFit(make, text, NOW).names) { const w = await made(make, look, text); for (const page of w.pages()) assert.deepEqual(differing(w.pages(), page).map((line) => differWords(page, line)), [], `${make} ${look}`) }
  }
})
test('a line changed by hand is named with both wordings', async () => {
  const w = await byHand(), page = w.on(w.page)
  assert.deepEqual(differing(w.pages(), page).map((line) => differWords(page, line)), ['The invitation says “Saturday January 30”, and the story “Sunday January 24”.', 'The invitation says “12 New Street”, and the story “88 Canal Road”.'])
  assert.equal(differNote(w.pages(), page), ' The invitation says “Saturday January 30”, and the story “Sunday January 24”. 1 more line differs. Say “is it ready?” to choose one.')
  assert.match((await w.ask('send me a link')).reply, /and the story “Sunday January 24”/)
  // (another line break is not another wording)
  const other = await made(...PARTY)
  other.edit(other.line('Place').id, { text: '88 Canal\nRoad' })
  assert.deepEqual(differing(other.pages(), other.on(other.page)), [])
})
test('“a story of this” where there is one brings it up to date and says what it says now', async () => {
  const w = await byHand(), out = await w.ask('a story of this')
  assert.equal(out.reply, 'There is a story of it already, and it says “Saturday January 30” and “12 New Street” now too.')
  assert.deepEqual(w.says(w.mate), w.says(w.page))
  await w.ask('undo that')
  assert.ok(w.says(w.mate).includes('Sunday January 24') && w.says(w.page).includes('Saturday January 30'))
  const both = await byHand()
  assert.match((await both.ask('a post and a story of this')).reply, /^A post, beside yours\. There is a story of it already, and it says “Saturday January 30” and “12 New Street” now too\./)
  await both.ask('keep it')
  for (const page of setOf(both.pages(), both.on(both.page))) assert.deepEqual(both.says(page.id), both.says(both.page))
  // (nothing to bring: as before)
  const same = await made(...PARTY)
  assert.match((await same.ask('a story of this')).reply, /^There is a story of it already\. Say “copy the story”/)
})
test('a new day said after that reaches the story too, and so does the one the page says already', async () => {
  for (const [ask, day, reply] of [['it is on January 31', 'Sunday, January 31', /^Saturday January 30 is Sunday, January 31 now\. The story says so too\./], ['the place is 12 New Street', '12 New Street', /^It says “12 New Street” already, and now the story does too\./]]) {
    const w = await byHand(), out = await w.ask(ask)
    assert.match(out.reply, reply)
    for (const id of [w.page, w.mate]) assert.ok(w.says(id).includes(day), `${ask}: ${w.says(id)}`)
  }
})

// ---- what the person sees ------------------------------------------------------------------------------------------------
const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { default: SizesCard, SizesDiffer } = await import('../web/app/imports/ui/components/design/SizesCard.jsx')
const { WORDS_CHANGED } = await import('../web/app/imports/ui/components/photos/photoBus.js')
const settle = async (ms = 0) => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((done) => setTimeout(done, i ? 5 : ms)) }) } // eslint-disable-line no-await-in-loop
const slateOf = (w) => ({ v2: { nodes: { get allNodes() { return w.nodes() } } } })
async function shown(w, node) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), runs = []
  globalThis.__ran = async ({ plan }) => { runs.push(plan); for (const { target, changes } of plan.operations) for (const id of target.ids) w.edit(id, { ...changes }) }
  await act(async () => { root.render(node) })
  return { host, runs, press: async (name) => { await act(async () => { [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name || b.textContent === name).click() }); await settle() }, done: () => act(async () => root.unmount()) }
}
test('the card comes after a change by hand, changes the story when it is asked to, and leaves it when it is not', async () => {
  for (const press of ['Change it too', 'Leave it']) {
    const w = await made(...PARTY), card = await shown(w, React.createElement(SizesCard, { slate: slateOf(w), place: { bottom: 76 } })), day = w.line('Day').id
    assert.equal(card.host.textContent, '')
    w.edit(day, { text: 'Saturday January 30' })
    window.dispatchEvent(new CustomEvent(WORDS_CHANGED, { detail: { id: day } }))
    await settle(450)
    assert.match(card.host.textContent, /^The story still says “Sunday January 24”\./)
    await card.press(press)
    assert.equal(card.host.textContent, '')
    assert.equal(w.says(w.mate).includes('Saturday January 30'), press === 'Change it too')
    await card.done()
  }
  // (a line both pages say, or a note on no page: nothing)
  const w = await made(...PARTY), card = await shown(w, React.createElement(SizesCard, { slate: slateOf(w), place: { bottom: 76 } }))
  for (const id of [w.line('Day').id, 'nobody']) { window.dispatchEvent(new CustomEvent(WORDS_CHANGED, { detail: { id } })); await settle(450); assert.equal(card.host.textContent, '') }
  await card.done()
})
test('where a page is handed on, each line has both wordings to choose from, and “Ready” is not said over them', async () => {
  for (const [use, on] of [['Use “Saturday January 30”', 'Saturday January 30'], ['Use “Sunday January 24”', 'Sunday January 24']]) {
    const w = await byHand(), list = await shown(w, React.createElement(SizesDiffer, { slate: slateOf(w), pageId: w.page }, (differ) => (differ ? 'they differ. ' : 'Ready. ')))
    assert.match(list.host.textContent, /^they differ\. The invitation says “Saturday January 30”/)
    assert.equal(list.host.querySelectorAll('[data-sizes-line]').length, 2)
    await list.press(use)
    assert.equal(list.runs.length, 1)
    for (const id of [w.page, w.mate]) assert.ok(w.says(id).includes(on), `${use}: ${w.says(id)}`)
    await list.press('Use “12 New Street”')
    assert.equal(list.host.textContent, 'Ready. ')
    await list.done()
  }
  const source = (path) => readFileSync(`${app}/imports/ui/${path}`, 'utf8')
  assert.match(source('components/design/PageBar.jsx'), /<SizesDiffer slate=\{slate\} pageId=\{page\.id\} \/>/)
  assert.equal(source('components/design/PageCards.jsx').match(/<Found /g).length, 2)
  assert.match(source('pages/Canvas.jsx'), /pkg\.type === 'onNodeTextChanged' && pkg\.data\?\.id && designHere\(\)\) \{ wordsChanged\(pkg\.data\); typedPrice\(slate\.current, pkg\.data\) \}/)
  assert.match(source('components/photos/PhotoLayer.jsx'), /designHere\(\) && <SizesCard slate=\{slate\} place=\{place\} \/>/)
})
