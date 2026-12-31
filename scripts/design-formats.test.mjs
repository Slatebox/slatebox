// "A poster and an Instagram story": three designs of the first, and the one they keep made in the other sizes too. And which requests
// are made in steps at all: every design but what really is several pages (web/app/server/design/formats.mjs, route.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { act } from '../web/app/imports/api/common/design/act.mjs'
import { LINES, boxOf, optionsOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { formatsSay } from '../web/app/server/design/formats.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { oldWay } from '../web/app/server/design/route.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'
import { PAGE_REQUESTS } from './fixtures/design-pages.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
const design = (labels, words) => designContext(designOf(labels), words, null, NOW)
const JAZZ = 'a poster and an Instagram story for our jazz night, Friday 8 pm at the Blue Room'
const sizeOf = (at) => `${at.page.width}x${at.page.height}`

test('two or three kinds of one design are made in steps, the first of them first', () => {
  const two = design(['poster', 'story'], JAZZ), three = design(['flyer', 'post', 'story'], 'flyer, instagram post and story: bake sale Sat 9am at the church')
  assert.deepEqual([oldWay(two), oldWay(three)], [null, null])
  assert.equal(sizeOf(two), '816x1056')
  assert.equal(formatsSay(two), 'The story comes from the same design, beside it.')
  assert.equal(formatsSay(three), 'The post and story come from the same design, beside it.')
  assert.equal(formatsSay(design('poster', 'poster for our jazz night, Friday 8 pm at the Blue Room')), '')
})

test('a second format their words name plainly counts where the agent named only the first', () => {
  const kinds = (label, words) => (design(label, words).pieces ?? []).map(({ label: each, page }) => `${each} ${page.width}x${page.height}`)
  assert.deepEqual(kinds('poster', 'Trivia Thursdays at the Copper Rail, 7:30 pm. I need it as a poster for the wall and as an instagram story'), ['poster 816x1056', 'story 1080x1920'])
  assert.deepEqual(kinds('flyer', 'a flyer and a Facebook post for our bake sale, Saturday 9am'), ['flyer 816x1056', 'post 1080x1350'])
  for (const words of ['a poster for the story hour at the library, Saturday 10 am', 'a flyer for the post office picnic, and a story by Ana', 'poster for our sale and a raffle, May 4']) assert.deepEqual(kinds(words.includes('poster') ? 'poster' : 'flyer', words), [], words)
})

test('a print run or three versions to choose from are one design; what is really several pages stays the older way', () => {
  for (const [kind, words] of [['flyer', 'I need 200 flyers for my dog walking, call 555-0133'], ['flyer', 'need to print 100 copies. Yard sale Saturday 8am, 12 Elm St'], ['poster', 'three versions of a poster for our jazz night Friday 8pm'], ['flyer', '2 for 1 flyers for taco tuesday'], ['flyer', 'flyer with my photo: Ana Ruiz, realtor, 555-0133']]) assert.equal(oldWay(design(kind, words)), null, words)
  for (const [kind, words] of [['post', '3 instagram posts for my bakery: croissants $4, baguette $3, rye $6'], ['poster', 'two versions of the poster: one for kids and one for adults'], ['ticket', 'tickets numbered 1 to 50 for our raffle, $5'], ['card', 'four cards per page, thank you'],
    ['badge', 'name badges for our volunteers: Maya, Devon, Luis, Priya'], ['flyer', 'flyer for math tutoring with tear off tabs at the bottom, 555-0177'], ['menu', 'a folded menu for the cafe, front and back, soup 6, salad 8']]) assert.equal(oldWay(design(kind, words)), 'several', words)
})

test('the cover or the title slide of a talk is 16:9; an album, a book and a size they give keep their own', () => {
  for (const [kind, words] of [['cover', 'cover for my presentation on soil health, Dr. Ana Ruiz'], ['design', 'title slide for our quarterly review, Q3 2026, Finance team'], ['cover', 'a cover for the deck: Where the river went'], ['cover', 'webinar cover: Payroll in ten minutes, May 4']]) assert.equal(sizeOf(design(kind, words)), '1920x1080', words)
  for (const [kind, words, size] of [['cover', 'album cover for my band The Larks', '768x768'], ['cover', 'book cover: The Long Shore by Ana Ruiz', '768x768'], ['cover', 'cover for our deck building cookbook, by Ana', '768x768'], ['cover', 'square cover for my presentation on soil', '1080x1080'], ['design', 'title slide 1080 x 1350: Q3 review', '1080x1350'],
    ['post', 'a post about our new presentation skills course, starts Oct 3', '1080x1350'], ['flyer', 'flyer for my talk on soil health, Tuesday 7 pm', '816x1056']]) assert.equal(sizeOf(design(kind, words)), size, words)
})

const one = PAGE_REQUESTS.find(({ id }) => id === 's07')
const made = (at, layout) => composeDesign({ idea: { move: 'type', idea: 'x', picture: '', touch: '', empty: '', pair: one.pair, colors: one.colors, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map(), layout }, words: one.words, design: at, drawing: null })
const BOARD = { _id: 'b1', revision: 4, options: { id: 'slate' }, nodes: [{ options: { id: 'mine', text: 'Mine', xPos: 10, yPos: 20, width: 100, height: 60 }, relationships: { associations: [] } }] }

test('the one they keep is made in the other sizes, each with every word, beside it and off what was there', () => {
  const at = design(['poster', 'story', 'post'], `${one.ask} also as a story and a post`)
  for (const layout of ['banner', 'table', 'framed', 'side']) {
    const writes = writesFor({ label: at.label, message: one.ask, design: at }, made(at, layout).notes, BOARD, 's1', { pages: true })
    assert.ok(writes.length > 1)
    const slate = writes.reduce((now, { input }) => { assert.deepEqual(validatePlan(input.plan).errors, []); return applyPlanToJSON(now, structuredClone(input.plan)).slate }, structuredClone(BOARD)), pages = readPages(slate.nodes)
    assert.deepEqual(pages.map(({ name, box }) => `${name} ${box.width}x${box.height}`), ['Poster 816x1056', 'Story 1080x1920', 'Post 1080x1350'])
    assert.equal(new Set(pages.map(({ set }) => set)).size, 1, 'they are one design in three sizes')
    for (const page of pages) {
      const has = page.parts.map((o) => wordsOf(o).replace(/\s/g, '')).join(' ')
      for (const { text } of one.words) for (const piece of text.split(/\s+/)) assert.ok(has.includes(piece), `${layout} ${page.name}: ${piece}`)
      const inside = page.parts.filter(wordsOf).map(boxOf).every((b) => b.x >= page.box.x - 60 && b.y >= page.box.y - 60 && b.x + b.width <= page.box.x + page.box.width + 60 && b.y + b.height <= page.box.y + page.box.height + 60)
      assert.ok(inside, `${layout} ${page.name}: its words are on it`)
    }
    const boxes = [boxOf(optionsOf(slate.nodes).find(({ id }) => id === 'mine')), ...pages.map(({ box }) => box)].sort((a, b) => a.x - b.x)
    for (const [i, box] of boxes.slice(1).entries()) assert.ok(box.x >= boxes[i].x + boxes[i].width, 'none lies on another')
  }
  assert.equal(writesFor({ label: 'poster', message: 'x', design: design('poster', one.ask) }, made(design('poster', one.ask), 'banner').notes, BOARD, 's1', { pages: true }).length, 1, 'one kind is one save, as before')
})

const menu = PAGE_REQUESTS.find(({ id }) => id === 's05')
const slide = (more = []) => {
  const at = design('menu', menu.ask), idea = { move: 'type', idea: 'x', picture: '', touch: '', empty: '', pair: menu.pair, colors: menu.colors, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map(), layout: 'table' }
  const [write] = writesFor({ label: 'menu', message: menu.ask, design: at }, composeDesign({ idea, words: menu.words, design: at, drawing: null }).notes, { nodes: [] }, 's1', { pages: true })
  const slate = applyPlanToJSON({ options: {}, nodes: [] }, write.input.plan).slate, [page] = readPages(slate.nodes), full = more.length ? applyPlanToJSON(slate, { message: 'x', operations: more.map((one) => ({ ...one, style: { ...one.style, design: { page: page.id, part: one.part } } })).map(({ part: _part, ...one }) => one) }).slate : slate
  const out = act('size', { size: { width: 1920, height: 1080, said: '1920 x 1080 px' }, width: 1920, height: 1080, said: '1920 x 1080 px' }, { slate: full, target: { ids: [page.id], page: page.id } })
  const laid = (out.plans ?? [out.ops]).reduce((now, operations) => applyPlanToJSON(now, { message: 'x', operations }).slate, full)
  return readPages(laid.nodes)[0]
}

test('in another shape the dots of a list stay on its rows, and go where the words are laid out beside a picture', () => {
  const page = slide(), of = (name) => page.parts.filter((o) => (name.test ? name.test(o.partName) : o.partName === name)), dots = of(LINES)
  assert.equal(page.box.width, 1920)
  assert.ok(dots.length > 3)
  for (const row of dots.map(boxOf)) assert.ok(of(/^Dish/).map(boxOf).some((b) => row.y > b.y - 2 && row.y < b.y + b.height + 2 && row.x >= b.x), 'a row of dots stands on the line of a dish')
  const cat = slide([{ kind: 'add_nodes', count: 1, ids: ['cat'], shape: 'rectangle', text: '', x: 100, y: 700, width: 500, height: 300, part: 'Drawing', style: { role: 'art', backgroundColor: 'transparent', artwork: { svg: '<svg viewBox="0 0 50 30"><circle cx="25" cy="15" r="14" fill="#fff"/></svg>' } } }])
  assert.equal(cat.parts.filter((o) => o.partName === LINES).length, 0)
  assert.ok(cat.parts.some((o) => o.id === 'cat'))
})

test('each save of a Keep is made on the slate as the one before it left it', async () => {
  const at = design(['poster', 'story'], one.ask), writes = writesFor({ label: at.label, message: one.ask, design: at }, made(at, 'banner').notes, BOARD, 's1', { pages: true }), sent = []
  const conversation = createCanvasConversation({ registry: { run: async (_who, method, input) => { sent.push(input); return { status: 200, body: { revision: input.expectedRevision + 3 } } } } })
  await conversation.keep({ principal: sessionPrincipal('u1', 'c1'), writes, execId: 'e1' })
  assert.deepEqual(sent.map(({ expectedRevision }) => expectedRevision), sent.map((_, i) => 4 + 3 * i))
  // writes of any other preview go as they were made
  sent.length = 0
  await conversation.keep({ principal: sessionPrincipal('u1', 'c1'), writes: [{ n: 1, method: 'x', input: { expectedRevision: 4 } }, { n: 2, method: 'x', input: { expectedRevision: 4 } }], execId: 'e2' })
  assert.deepEqual(sent.map(({ expectedRevision }) => expectedRevision), [4, 4])
})
