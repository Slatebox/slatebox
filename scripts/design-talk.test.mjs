// Where a sentence goes: two hundred requests as people write them, read in the order Ask Slatebox reads them, with stand-in
// answers where only an agent can say (nothing here calls a model). A retro stays a retro, "poster campaign tasks" a board.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { matchDesignAction, runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { readPages, readSelected } from '../web/app/imports/api/common/design/pages.mjs'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { createDesignActions } from '../web/app/server/exec/design-action.mjs'
import { back, board, invitation, story } from './fixtures/design-page.mjs'
import { ON, REQUESTS } from './fixtures/design-talk.mjs'

// (talking about a design is where the design studio is on, and finding a picture where the museums' are)
process.env.SLATEBOX_DESIGN = '1'
process.env.SLATEBOX_PICTURE_SEARCH = 'on'

const nodes = [...invitation({ first: true }), ...back(), ...board(), ...story()], pages = readPages(nodes)
const read = ({ on, text }) => {
  const ids = ON[on], selected = ids ? readSelected(nodes, ids, pages) : null
  return matchDesignAction(text, { pages, page: ids?.[0].startsWith('sto') ? 'sto' : 'inv', selected, last: [] })
}
const starts = (text) => plainDesign(text)?.id ?? startAsk(text)?.id ?? null
const goes = (one) => { const found = read(one); return found && found.id !== 'start' ? found.id : starts(one.text) ? `start:${starts(one.text)}` : null }

test('two hundred requests, a third of them not about design', () => {
  assert.equal(REQUESTS.length, 200)
  assert.ok(REQUESTS.filter((one) => one.goes === 'elsewhere').length >= 67)
  assert.equal(new Set(REQUESTS.map(({ on, text }) => `${on} ${text}`)).size, 200)
})

test('what a rule reads goes where it was meant, and nothing else is touched', () => {
  const wrong = []
  for (const one of REQUESTS) {
    const went = goes(one), wanted = ['agent', 'elsewhere'].includes(one.goes) ? null : one.goes
    if (went !== wanted) wrong.push(`[${one.on}] "${one.text}" went to ${went}, not ${wanted}`)
  }
  assert.deepEqual(wrong, [])
})

test('what is not a design keeps the card, board or drawing it had', () => {
  for (const { on, text } of REQUESTS.filter((one) => one.goes === 'elsewhere')) {
    const ctx = { vendors: [{ id: 'posthog', name: 'PostHog' }], rooms: true, live: true, importSources: [{ id: 'canva', name: 'Canva', say: ['Canva'] }] }
    const before = routeChatIntent(text, ctx), after = routeChatIntent(text, { ...ctx, design: (words) => read({ on, text: words }) })
    assert.deepEqual(after, before, text)
  }
})

test('an answer an agent gives becomes the same action a press makes, or nothing', () => {
  for (const one of REQUESTS.filter(({ goes: where }) => where === 'agent')) {
    const ids = ON[one.on]
    const offered = createDesignActions({ board: { nodes }, pageId: ids?.[0].startsWith('sto') ? 'sto' : 'inv', selection: ids && { kind: 'notes', ids, count: ids.length } })
    const action = offered.read(one.says)
    assert.equal(action?.id ?? null, one.does, one.text)
    if (!action) continue
    const out = runDesignAction(action.id, action.input, { slate: { nodes }, target: action.target })
    assert.ok(out.ops?.length || out.takes?.length || out.card || out.run, `${one.text}: ${JSON.stringify(out)}`)
    for (const ops of [out.ops, ...(out.takes ?? []).map((take) => take.ops)].filter(Boolean)) {
      assert.ok(ops.every((op) => !['n1', 'n2'].some((id) => op.target?.ids?.includes(id))), one.text)
    }
  }
})

test('the design family is read before pictures and export, and only where a page hands its reading in', () => {
  const design = (text) => read({ on: 'page', text })
  assert.equal(matchChatIntent('download it as a PDF', { design }).intent, 'design.download')
  assert.equal(matchChatIntent('find a picture of an orchard', { design }).intent, 'design.findPicture')
  assert.equal(matchChatIntent('download as PDF').card, 'download')
  assert.equal(matchChatIntent('find a picture of an orchard').intent, 'pictures.find')
  // the conversation reads a design before anything that would take its words for a board, a card or a drawing
  const source = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const ask = source.slice(source.indexOf('async function ask('))
  assert.ok(ask.indexOf('design.answer(message') > ask.indexOf('routeMessage(message,') && ask.indexOf('design.answer(message') < ask.indexOf('makeRequest(message,'))
})

test('the agent is told what a selected note is on its page, and an ordinary slate says what it always said', async () => {
  const { selectedNotesContext, noteSelection } = await import('../web/app/imports/api/common/chat-selection.mjs')
  const { selectedFacts } = await import('../web/app/imports/api/common/design/selected-facts.mjs')
  const { invitation, board } = await import('./fixtures/design-page.mjs')
  const nodes = [...invitation({ first: true }), ...board()]
  const { notes } = selectedNotesContext({ nodes }, noteSelection(['inv', 'inv-names', 'inv-bird', 'n1']), selectedFacts)
  assert.deepEqual([notes[0].kind, notes[0].size, notes[0].parts > 3], ['page', '5 x 7 in', true])
  assert.deepEqual([notes[1].kind, notes[1].onPage, notes[1].fontSize > 12, Boolean(notes[1].font), Boolean(notes[1].color)], ['words', 'inv', true, true, true])
  assert.deepEqual([notes[2].kind, notes[2].onPage, Number.isInteger(notes[2].width)], ['drawing', 'inv', true])
  assert.deepEqual(Object.keys(notes[3]), ['id', 'text'], 'a note of the board, beside the page')
  assert.equal(selectedFacts({ nodes: board() }), null)
})
test('with a page on the slate the sentences to try are about the page, each one a row of the table; off, nothing changes', async () => {
  const { canvasStarters } = await import('../web/app/imports/api/common/native-canvas-conversation.mjs')
  const { agentStarters } = await import('../web/app/imports/api/common/agent-starters.mjs')
  const { matchDesignAction } = await import('../web/app/imports/api/common/design/actions.mjs')
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const { invitation, board, story } = await import('./fixtures/design-page.mjs')
  const nodes = invitation({ first: true }), pages = readPages(nodes), was = process.env.SLATEBOX_DESIGN
  try {
    process.env.SLATEBOX_DESIGN = '1'
    const texts = canvasStarters(nodes).map(({ text }) => text)
    assert.equal(texts.length, 3)
    assert.deepEqual(agentStarters({ origin: 'filled', page: true }), [], 'no second card that says the same')
    assert.deepEqual(canvasStarters([...nodes, ...story()]).map(({ label }) => label), ['Try other colors', 'Make a post of it', 'Check it'], 'a story is there already')
    for (const text of texts) assert.ok(['colors', 'sizes', 'check'].includes(matchDesignAction(text, { pages, page: 'inv', selected: null })?.id), text)
    assert.equal(canvasStarters(board())[0].label, 'Draw a flow')
    process.env.SLATEBOX_DESIGN = '0'
    assert.equal(canvasStarters(nodes)[0].label, 'Draw a flow')
  } finally { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was }
})

test('a bar\'s button that is a sentence is one Ask Slatebox reads: also as a story, another look, our brand, draw it again', async () => {
  const { matchDesignAction } = await import('../web/app/imports/api/common/design/actions.mjs')
  const { readPages, readSelected } = await import('../web/app/imports/api/common/design/pages.mjs')
  const { invitation } = await import('./fixtures/design-page.mjs')
  const nodes = invitation({ first: true }), pages = readPages(nodes)
  const read = (text, id = 'inv') => matchDesignAction(text, { pages, page: 'inv', selected: readSelected(nodes, [id], pages) })
  for (const text of ['a story and a poster of this', 'a post and a poster of this', 'a post and a story of this']) assert.deepEqual([read(text)?.id, read(text)?.input.sizes.length], ['sizes', 2], text)
  assert.deepEqual([read('another look')?.id, read('use our brand')?.id, read('draw it again', 'inv-bird')?.id], ['look', 'brand', 'redraw'])
  const bars = ['PageBar', 'ThingBar'].map((name) => readFileSync(new URL(`../web/app/imports/ui/components/design/${name}.jsx`, import.meta.url), 'utf8'))
  for (const said of ["'another look'", "'use our brand'"]) assert.ok(bars[0].includes(`onSay(${said})`), said)
  // a drawing's Swap sends no sentence: it opens the panel that sentence opens too (swap.test.mjs)
  assert.ok(!bars[1].includes('say('))
})
test('what the check could not look at is said, in plain words', async () => {
  const { uncheckedWords } = await import('../web/app/imports/ui/components/design/findings.mjs')
  const names = (id) => ({ a: '“Ada”', b: 'the date' })[id]
  assert.deepEqual(uncheckedWords([], names), [])
  const [one] = uncheckedWords([{ what: 'contrast', noteId: 'a', why: 'on a picture' }, { what: 'contrast', noteId: 'b', why: 'on a picture' }], names)
  assert.match(one, /^Look for yourself whether “Ada” and the date read well: they lie on a picture/)
})

test('what is shown beside a page stands beside it, for a note of an open slate too, which says its place twice', async () => {
  const { invitation } = await import('./fixtures/design-page.mjs')
  const { takesBeside, rowBeside } = await import('../web/app/imports/api/common/design/shown.mjs')
  const { boxOf, readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const nodes = invitation({ first: true }).map(({ options }) => ({ options: { ...options, x: options.xPos, y: options.yPos } }))
  const [page] = readPages(nodes)
  const items = takesBeside(nodes, page, ['#ffe0e0', '#e0ffe0', '#e0e0ff'].map((color, i) => ({ id: `c${i}`, name: color, ops: [{ kind: 'update_nodes', target: { ids: [page.id] }, changes: { backgroundColor: color } }] })))
  const inside = (box, frame) => box.x >= frame.x - 1 && box.y >= frame.y - 1 && box.x + box.width <= frame.x + frame.width + 1 && box.y + box.height <= frame.y + frame.height + 1
  assert.equal(items.length, 3)
  for (const list of [items, rowBeside(nodes, items)]) for (const { page: frame, nodes: drawn } of list) {
    assert.ok(frame.x >= page.box.x + page.box.width, 'clear of the page itself')
    for (const { options } of drawn) assert.ok(inside(boxOf(options), frame), `${options.id} in its frame`)
  }
})

test('words about a design while the view is on the ones to choose from are still about a design', async () => {
  const { invitation, story } = await import('./fixtures/design-page.mjs')
  const nodes = [...invitation(), ...story()], pages = readPages(nodes), ask = (choosing) => matchDesignAction('make the names red', { pages, page: null, selected: null, choosing, last: [] })
  assert.equal(ask([{ name: 'Big letters' }, { name: 'Under the tree' }]).ask, 'page')
  assert.equal(ask(null), null, 'with nothing to choose, no page in view and two on the slate, the agent answers')
})

test('a small picture of a take wears its new colors, for a drawing whose parts name theirs', async () => {
  const { smallPage } = await import('../web/app/imports/api/common/design/shown.mjs')
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const { invitation } = await import('./fixtures/design-page.mjs')
  const svgContent = '<svg viewBox="0 0 10 10"><path fill="none" stroke="#062a25" stroke-width="2" data-sb-token-stroke="deep" d="M0 0L9 9"/><rect fill="#ff7a59" data-sb-token-fill="coral" width="4" height="4"/></svg>'
  const nodes = invitation({ first: true }).map(({ options }) => ({ options: options.svgContent ? { ...options, svgContent, artwork: { tokens: { deep: '#112233', coral: 'red;x' } } } : options }))
  const drawn = JSON.stringify(smallPage(nodes, readPages(nodes)[0]))
  assert.match(drawn, /stroke=\\"#112233\\" stroke-width=\\"2\\"/)
  assert.match(drawn, /<rect fill=\\"#ff7a59\\"/, 'only a color is ever written in')
})

test('the small picture of a page stands its drawings right on it and its words where the slate has them', async () => {
  const { smallPage } = await import('../web/app/imports/api/common/design/shown.mjs')
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const textBox = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, nodes = [
    { options: { id: 'p', xPos: 0, yPos: 0, width: 480, height: 672, backgroundColor: '#f3d9b8', page: { v: 1, unit: 'in', w: 5, h: 7 } } },
    { options: { id: 'tree', pageId: 'p', xPos: 0, yPos: 0, width: 480, height: 438, backgroundColor: '#f3d9b8', svgContent: '<svg viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>' } },
    { options: { id: 'names', pageId: 'p', text: 'Wren', xPos: 10, yPos: 447, width: 463, height: 94, backgroundColor: 'transparent', textYAlign: 'bottom', textBox, textOffset: { x: 0, y: -56.8 } } }]
  const { notes } = smallPage(nodes, readPages(nodes)[0])
  assert.deepEqual(notes.map(({ ids }) => ids[0]), ['page', 'tree-art', 'names'])
  assert.deepEqual(notes.at(-1).style.textBox, textBox)
  assert.deepEqual(notes.at(-1).style.textOffset, { x: 0, y: -56.8 })
})

test('a small picture shows the photo on a page, the part of it that shows, and never an address that is not one', async () => {
  const { smallPage } = await import('../web/app/imports/api/common/design/shown.mjs')
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const { story } = await import('./fixtures/design-page.mjs')
  const photo = (image, imageCrop) => { const nodes = story().map(({ options }) => ({ options: options.slot === 'picture' ? { ...options, image, imageCrop } : options })); return smallPage(nodes, readPages(nodes)[0]).notes.find((note) => note.photo)?.photo }
  assert.deepEqual(photo('/files/dog.png'), { src: '/files/dog.png', crop: null })
  assert.deepEqual(photo('https://pictures.test/dog.png', { x: 0.1, y: 0, w: 0.5, h: 0.5 }).crop, { x: 0.1, y: 0, w: 0.5, h: 0.5 })
  assert.equal(photo('javascript:alert(1)'), undefined)
})
