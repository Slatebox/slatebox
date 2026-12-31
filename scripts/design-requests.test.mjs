// Asked for a design, get a design (2026-12-21): thirty ordinary requests typed on /new ("a post for my bakery", "a lost
// cat flyer") and none of the answers could be used as they came. The plan made of a request, what a drawing is sent back
// for and what is put right without a model, all over stand-ins. The agent says what is a design; the stand-in answers what
// fixtures/design-requests.json says it should (the thirty, and twenty written after, some of which are not designs at all).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import {
  DESIGNS as KINDS, briefTurns, colorsAsked, dateLine, datesAsked, designBrief, designOf, designSpec, frameAsked, plainDesign, quotedWords, sizeAsked,
} from '../web/app/imports/api/common/design/request.mjs'
import { designPlan } from '../web/app/imports/api/common/design/start-plan.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { photosPlan, placePhotos } from '../web/app/imports/api/common/photos/photos.mjs'
import { chatUnavailableWords } from '../web/app/imports/api/common/chat-words.mjs'
import { PLAN_TOOL_NAME } from '../web/app/imports/api/common/start-interview.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { drawBriefOf } from '../web/app/server/start/talk-build.mjs'
import { createDesigns, designContext as contextOf, designLines, designPages, designProblem, fitDesignPlan, sizeThatFits } from '../web/app/server/exec/design-draft.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { abortWords } from '../web/app/server/methods/ai/abort-words.mjs'
import { chatPrompts } from '../web/app/server/methods/ai/exec-chat.mjs'
import { fitModelPlan } from '../web/app/server/actions/model-plan-fit.mjs'
import { nameCandidates } from '../web/app/server/common/site-guess.mjs'
import { sourceLine } from '../web/app/imports/api/common/infographics/components/chrome.mjs'
import { heroDraws } from '../web/app/imports/api/common/infographics/compile.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'
process.env.SLATEBOX_DESIGN = '1'

const LISTS = JSON.parse(readFileSync(new URL('./fixtures/design-requests.json', import.meta.url), 'utf8'))
const ALL = [...LISTS.thirty, ...LISTS.twenty]
const DESIGNS = ALL.filter((each) => each.goes === 'design')
const NOW = new Date('2026-12-21T15:00:00Z')
const squeeze = (text) => text.replace(/\s+/g, ' ')
const labelOf = (id) => KINDS.find((kind) => kind.id === id).label
// a drawing's brief as the plan writes it ("Draw a flyer: ..."), with the design it names
const designContext = (brief, ...rest) => contextOf(designOf(/^Draw an? ([^:]+):/.exec(brief)[1]), brief, ...rest)
const planOf = (...boards) => ({ toolCall: { name: PLAN_TOOL_NAME, arguments: { title: 'The plan', blurb: 'What they asked for.', icon: 'plan', summary: 'They asked for it.', boards } } })
const slateFor = (kind) => ({ kind: 'slate', name: 'The design', brief: 'Draw it: FREE COFFEE for all who come.', why: 'They asked.', design: [labelOf(kind)] })

// The talk of /new with nothing behind it: a model that must not be asked, or one that answers with `answer`.
function talk({ answer = null } = {}) {
  const asked = []
  const start = createStartInterview({
    loadUser: async (id) => ({ _id: id }), profile: {}, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false,
    allowed: async () => {}, lock: async () => async () => {}, run: (_user, fn) => fn(), tiles: {},
    request: async (req) => { asked.push(req); return answer ?? { abort: true, shape: true } },
    talk: { canWrite: async () => true, savePlan: async () => {}, fallback: async () => ({ key: 'job' }) },
  })
  return { asked, turn: (message, more = {}) => start.turn({ userId: 'u' }, { shareId: 's', message, ...more }) }
}

// ---- reading a request -----------------------------------------------------------------------------------------------

test('the page has the size it was asked at, else the kind\'s own', () => {
  for (const { id, ask, kind, size } of DESIGNS.filter((each) => each.size)) {
    const { page } = designSpec([ask], designOf(labelOf(kind)), NOW)
    assert.deepEqual([page.width, page.height], size, id)
  }
})

test('nothing but a plain design is settled before the agent answers', () => {
  const settled = [...LISTS.twenty.filter((each) => !['design', 'talk'].includes(each.goes)).map((each) => each.ask),
    'Plan the flyer for our bake sale', 'review the menu with the chef', 'poster campaign tasks: design, print, hang', 'track invitation replies',
    'teach my class to make a poster', 'a course on writing a good story', 'user story map for the app menu', 'our blog post process', 'a kanban for our card game',
    'Draw a course map for teaching children. Start with a central node, Write a good story, and five lessons', 'Draw a concept map of the parts of a menu',
    'make the flyer bigger', 'change the color of the card', 'a poster explaining the water cycle', 'make me a flyer', 'design a logo and email it to ana@example.com',
  ].filter((text) => plainDesign(text))
  assert.deepEqual(settled, [])
  // the ones that are plain name their own kind
  const plain = DESIGNS.filter(({ ask }) => plainDesign(ask))
  for (const { id, ask, kind } of plain) assert.equal(plainDesign(ask).id, kind, id)
})

test('sizes, colors, exact words and dates are read as they were given', () => {
  assert.deepEqual(['4x6 inches', '1080 x 1350', 'a square post', 'an Instagram story', 'A5'].map((text) => { const s = sizeAsked(text); return s && [s.width, s.height] }).slice(0, 2), [[384, 576], [1080, 1350]])
  const square = sizeAsked('a square post'), story = designSpec(['a story for my shop: open late'], designOf('story'), NOW).page
  assert.equal(square.width, square.height)
  assert.deepEqual([story.width, story.height], [1080, 1920])
  assert.deepEqual(colorsAsked('a flyer with black background and yellow letters').asked.map((c) => c.said), ['black', 'yellow'])
  assert.deepEqual(colorsAsked('a card, #ff8800 on white').asked.map((c) => c.hex), ['#ff8800', '#ffffff'])
  assert.deepEqual(colorsAsked('a flyer for Mr Brown and the Green Party').asked, [], 'a name is not a color')
  const said = (text) => colorsAsked(text).asked.map((c) => c.said)
  assert.deepEqual(said('Menu for Tolliver: Green salad 6, Pork chop, salsa verde 25, Hake 24, House red, glass 8, House white, glass 8'), [], 'what is sold is not a color')
  assert.deepEqual(said('A menu in navy and gold: Hake 24, Lamb 27, Salad 6, Rice 19, House red 8. Cream background'), ['navy', 'gold', 'cream'])
  assert.deepEqual(said('Price list, black and white: cut $20, color $60, wash $10, kids $12'), ['black', 'white'])
  assert.deepEqual(said('A flyer for a sale on June 5, all in blue, tickets $5'), ['blue'])
  assert.deepEqual([colorsAsked('A Flyer In Black'), colorsAsked('Einladung in Blau')].map((c) => c.asked.length), [1, 1])
  assert.deepEqual(quotedWords('a sign that says "Back at 3"'), ['Back at 3'])
  assert.deepEqual(datesAsked('Saturday 9 January, 8am', NOW).map(dateLine), ['January 9, 2027 is a Saturday'])
  assert.deepEqual([frameAsked('an infographic as an Instagram story'), frameAsked('an infographic on an A4 page'), frameAsked('an infographic that tells our story')], ['story', 'a4', null])
})

test('a color in front of what is asked for is the color of it, and so is one at the end of a line', () => {
  const said = (text) => colorsAsked(text).asked.map((c) => c.said)
  for (const [text, want] of [
    ['make a green flyer for our bake sale on June 5', ['green']], ['a red poster for the Fall Fair, Oct 3', ['red']], ['Green flyer for the bake sale', ['green']],
    ['make a navy business card for Ana Ruiz, plumber', ['navy']], ['here is my resume, make a navy and gold business card', ['navy', 'gold']],
    ['can you design me a simple dark blue invitation for our wedding', ['dark blue']], ['I need some purple stickers for the club', ['purple']],
    ['make a pink birthday invitation for Mia', ['pink']], ['make a flyer in green\nBake sale, June 5', ['green']], ['make a business card in navy and gold\nMaya Delgado\nNurse', ['navy', 'gold']],
    ['make a business card from this resume. make it green\nMaya Delgado', ['green']],
    ['We need a red poster for the fair', ['red']], ['hi, a red poster for the fair', ['red']], ['I would like a gold invitation', ['gold']], ['can you make a flyer in red\nBake sale', ['red']], ['a business card in navy\nMaya Delgado', ['navy']], ['We want to make a red poster', ['red']],
  ]) assert.deepEqual(said(text), want, text)
  // what is sold, lost or shown on it, a name, and a color of something else
  for (const text of ['make a flyer for a lost blue badge', 'make a flyer: we sell red stickers', 'a flyer about the green card office', 'make a cream label', 'make a Rose invitation',
    'make a rose poster', 'make a flyer for Green Valley School', 'make a Red Cross poster', 'make a flyer for the Blue Door\nMain Street 4', 'a poster for our red wine evening', 'House red\nHouse white\nBeer',
    'We design blue logos for small shops. Make a business card', 'we make red banners. a flyer for our open day', 'I love the red poster in the hall, make a flyer for the bake sale', 'We want to thank whoever found the blue badge, make a poster', 'make a poster: the red flyer was wrong',
    'make a resume\nMaya Delgado\nPrinted flyers in red\nLed a team', 'make a flyer for the match\nOur team plays in red\nSaturday 3 pm', 'make a resume\nGraphic Design in red\n2019', 'make a resume\nCreate banners in red\n2019',
    'a menu: Salsa verde\nGuacamole', 'make a flyer for my yellow Labrador\nCall 555 0134', 'make a flyer, no green\nBake sale']) assert.deepEqual(said(text), [], text)
})

test('the brief is everything they said, in order, never a retelling', () => {
  for (const { id, ask, kind } of DESIGNS) {
    const brief = drawBriefOf(designPlan([ask], designOf(labelOf(kind))))
    assert.match(brief, /^Draw an? /, id)
    assert.ok(brief.length <= 1200, id)
    assert.equal(squeeze(briefTurns(brief).turns.join(' ')), squeeze(ask).replace(/\s*(?:→|->)\s*/g, ' - '), id)
  }
  const said = ['make me a post', 'bake sale Saturday at 10', 'can it be blue?'], brief = designBrief(said, designOf('post'))
  assert.equal(brief, 'Draw a post: make me a post\nThen: bake sale Saturday at 10\nThen: can it be blue?\n(Later words change earlier ones.)')
  assert.deepEqual(briefTurns(brief).turns, said)
})

// ---- the talk --------------------------------------------------------------------------------------------------------

test('every design on both lists is planned from their own words: a plain one with no model asked, the rest by the agent\'s answer', async () => {
  for (const { id, ask, kind, empty } of DESIGNS) {
    if (empty) continue // the agent asks what goes on it
    const { asked, turn } = talk({ answer: planOf(slateFor(kind)) })
    const { plan } = await turn(ask)
    assert.equal(asked.length, plainDesign(ask) ? 0 : 1, id)
    assert.deepEqual(plan.boards.map((b) => [b.kind, b.design]), [['slate', [labelOf(kind)]]], id)
    assert.equal(plan.boards[0].brief, designBrief([ask], designOf(labelOf(kind))), id)
  }
})

test('what the agent plans as something else stays that, whatever design its words name', async () => {
  for (const { id, ask, goes } of LISTS.twenty.filter((each) => ['board', 'grid'].includes(each.goes))) {
    const { plan } = await talk({ answer: planOf({ kind: goes === 'grid' ? 'grid' : 'component', name: 'The work', brief: 'Lanes: To do, Doing, Done.', why: 'It moves.' }) }).turn(ask)
    assert.deepEqual(plan.boards.map((b) => b.kind), [goes === 'grid' ? 'grid' : 'component'], id)
  }
})

test('a color that begins a sentence behind a name or a month is a color, and a surname is none', () => {
  for (const [words, wanted] of [['a flyer for our bake sale at Town Hall. Blue background', ['blue']], ['a flyer for our bake sale at Town Hall\nBlue background', ['blue']], ['a flyer for our bake sale on May 9 at Oak Street School. Blue and gold please', ['blue', 'gold']], ['a flyer for our bake sale in May. Blue background', ['blue']],
    ['a flyer for our bake sale at 12 Main St. Blue background', ['blue']], ['a flyer for our open house at 5 Old Oak Dr. Green background', ['green']], ['a flyer for Ana. Navy and white', ['navy', 'white']], ['un volante para la feria en Madrid. Azul y blanco', ['azul', 'blanco']], ['a card for Mr. Brown, Friday', []], ['a card for Tom White, Friday', []], ['a card for J. Black, Friday', []], ['a card for Dr. Green, dentist', []], ['Dear Dr. Green, thank you', []], ['a card for Mary-Ann White', []], ['a card for St. Brown, Friday', []], ['a card for Prof. White, Friday', []], ['a card for Rev. Green, Friday', []], ['eine Karte für Hr. Brown, Freitag', []], ['the show at 8 P.M. Blue background', ['blue']], ['our fair by Ana B. Blue background', ['blue']], ['a flyer by Ana Ruiz\nGold letters', ['gold']], ['a flyer for the Blue Door', []]]) assert.deepEqual(colorsAsked(words, { roughly: true }).asked.map(({ said }) => said.toLowerCase()), wanted, words)
})
test('a street, a surname and a person with a title are not looked up as sites; a company still is', () => {
  for (const text of ['make something for the sale at 114 Alder st', 'the page for Ana Ruiz and Tom Okafor', 'a note to thank Ms Albright', 'we meet at Grace Hall']) assert.deepEqual(nameCandidates(text), [], text)
  assert.ok(nameCandidates('explain how the company k12 works').length)
  assert.ok(nameCandidates('an architecture diagram of our product Linear').length)
})

// ---- judging a drawing -----------------------------------------------------------------------------------------------

const ASK = 'Draw a flyer: yard sale, Saturday 8 to 2, 114 Alder St, tools and a couch. yellow background'
const note = (id, text, x, y, width, height, more = {}) => ({ options: { id, text, xPos: x, yPos: y, width, height, fontSize: 40, backgroundColor: 'transparent', foregroundColor: '#1b1b1b', opacity: 1, ...more } })
const PAGE = note('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#ffe14d' })
const GOOD = [PAGE, note('a', 'Yard sale', 60, 60, 696, 160), note('b', 'Saturday 8 to 2', 60, 260, 696, 100), note('c', '114 Alder St', 60, 400, 696, 100), note('d', 'Tools and a couch', 60, 540, 696, 100)]

test('a drawing with their words, colors and page passes', () => {
  assert.equal(designProblem(GOOD, designContext(ASK, null, NOW)), null)
})

// ---- putting a drawing right -----------------------------------------------------------------------------------------

const add = (id, text, x, y, width, height, style = {}, more = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 40, ...style }, ...more })
function drawn(operations) {
  const { slate, report } = applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false })
  return { nodes: slate.nodes, created: report?.created ?? operations.map((op) => (op.kind === 'add_nodes' ? op.ids : [])) }
}
function putRight(message, operations) {
  const design = designContext(message, null, NOW)
  const first = drawn(operations)
  const fixed = fitDesignPlan(operations, operations.map((op) => (op.kind === 'add_nodes' ? op.ids : [])), first.nodes, design)
  return { fixed, nodes: Object.fromEntries((fixed ? drawn(fixed).nodes : first.nodes).map(({ options }) => [options.id, options])), design }
}
const inside = (page, o) => o.xPos >= page.xPos - 1 && o.yPos >= page.yPos - 1 && o.xPos + o.width <= page.xPos + page.width + 1 && o.yPos + o.height <= page.yPos + page.height + 1

test('the page takes the size they asked for, and everything on it with it', () => {
  const { nodes } = putRight('Draw a story: open late', [add('design-page', '', 0, 0, 540, 960, { backgroundColor: '#222222' }), add('t', 'Open late', 60, 300, 420, 120, { foregroundColor: '#ffffff' })])
  assert.deepEqual([nodes['design-page'].width, nodes['design-page'].height], [1080, 1920])
  assert.ok(nodes.t.width === 840 && nodes.t.fontSize > 40)
})

test('a page grows with words that run past it, and a shape over its edge comes back in', () => {
  const { nodes } = putRight('Draw a flyer: open late', [add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#fff3d6' }), add('t', 'Open late', 60, 1000, 600, 160), add('dot', '', 760, 40, 160, 160, { backgroundColor: '#ee5533' })])
  assert.ok(inside(nodes['design-page'], nodes.t) && inside(nodes['design-page'], nodes.dot))
})

test('words with no page get one; lines between words go', () => {
  const { fixed, nodes } = putRight('Draw a flyer: open late, come in', [add('a', 'Open late', 0, 0, 400, 100), add('b', 'Come in', 0, 200, 400, 100), { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] } }])
  assert.ok(nodes['design-page'] && inside(nodes['design-page'], nodes.b))
  assert.ok(!fixed.some((op) => op.kind === 'connect_nodes'))
  // a line that carries words is not only a line
  const said = putRight('Draw a flyer: open late, come in', [add('a', 'Open late', 0, 0, 400, 100), add('b', 'Come in', 0, 200, 400, 100), { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b'] }, style: { label: 'so' } }]).fixed
  assert.ok(said.some((op) => op.kind === 'connect_nodes'))
})

test('words nobody could read are put right: no opacity 0, no ink the color of its page, none wider than its circle', () => {
  const { nodes } = putRight('Draw a flyer: open late, come in, 50 years', [
    add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#f5efe3' }), add('a', 'Open late', 60, 60, 600, 100, { opacity: 0 }), add('b', 'Come in', 60, 200, 600, 100, { foregroundColor: '#f7f1e6' }),
    add('disc', '', 258, 400, 300, 300, { backgroundColor: '#8a3b12' }, { shape: 'ellipse' }), add('c', '50 years', 108, 480, 600, 140, { foregroundColor: '#f7f1e6', fontSize: 120 }),
  ])
  assert.equal(nodes.a.opacity, 1)
  assert.notEqual(nodes.b.foregroundColor, '#f7f1e6')
  assert.ok(nodes.c.fontSize < 80, `${nodes.c.fontSize} fits a circle 300 across`)
  assert.ok(sizeThatFits('announcement', { width: 300, height: 100, shape: 'rectangle', fontSize: 90 }) < 45)
})

test('words drawn over each other are set apart: a long name takes more lines than the model thought', () => {
  const page = add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#fff3d6' }), name = 'Maximiliana Wolfeschlegelsteinhausen and Bartholomäus Vandenbroucke'
  const { nodes } = putRight(`Draw an invitation: ${name}, June 19, the lighthouse, bring a coat`, [page, add('n', name, 60, 60, 696, 330, { fontSize: 84 }), add('d', 'June 19', 60, 260, 696, 90, { fontSize: 48 }), add('p', 'The lighthouse', 60, 330, 696, 80, { fontSize: 40 }), add('c', 'Bring a coat', 60, 900, 696, 60, { fontSize: 24 })])
  const mid = (o) => o.yPos + o.height / 2
  assert.ok(mid(nodes.n) < mid(nodes.d) && mid(nodes.d) < mid(nodes.p) && mid(nodes.p) < mid(nodes.c), 'in the order they were in')
  assert.ok(mid(nodes.p) - mid(nodes.d) >= (nodes.p.fontSize + nodes.d.fontSize) * 0.55)
  assert.ok(mid(nodes.d) - mid(nodes.n) > nodes.n.fontSize * 1.2 * 1.5, `${mid(nodes.d) - mid(nodes.n)} clears the lines of the names`)
  for (const id of ['n', 'd', 'p', 'c']) assert.ok(inside(nodes['design-page'], nodes[id]), id)
  // twenty dishes given half the room they need still end on the page, none over another
  const dishes = Array.from({ length: 20 }, (_, i) => add(`x${i}`, `Dish number ${i + 1}, with bread ${i + 5}`, 60, 200 + i * 38, 696, 60, { fontSize: 44 }))
  const list = putRight('Draw a menu: Tolliver', [page, add('t', 'Tolliver', 60, 40, 696, 130, { fontSize: 110 }), ...dishes]).nodes
  for (let i = 1; i < 20; i += 1) assert.ok(mid(list[`x${i}`]) - mid(list[`x${i - 1}`]) >= list[`x${i}`].fontSize * 1.15, `dish ${i + 1}: ${mid(list[`x${i}`]) - mid(list[`x${i - 1}`])} at ${list[`x${i}`].fontSize}`)
  assert.ok(list.x19.fontSize >= 18 && list.x19.yPos + list.x19.height <= 1057)
  // what stands well is not touched, and a badge keeps its words
  assert.equal(putRight('Draw a flyer: open late, come in', [page, add('a', 'Open late', 60, 60, 600, 140), add('b', 'Come in', 60, 220, 600, 100)]).nodes.b.yPos, 220)
})

test('lines of their own sizes shrink together until the note holds them', () => {
  const { nodes } = putRight('Draw a story: we play the Blue Door', [add('design-page', '', 0, 0, 1080, 1920, { backgroundColor: '#0d0f14' }),
    add('t', 'We play the\nBlue Door', 54, 580, 972, 420, { foregroundColor: '#f2ead8', fontSize: 170, textLines: [{ fontSize: 110 }, { fontSize: 170 }] })])
  assert.ok(nodes.t.fontSize < 165 && nodes.t.textLines[1].fontSize < 165 && nodes.t.textLines[0].fontSize < 107)
})

test('no word of a drawing is changed, cut or removed, whatever it says', () => {
  const page = add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#fff3d6' })
  for (const text of ['Friday, April 10', 'Monday to Friday', 'Mon - Sat: 9 to 5', 'Free', '$5', 'Noon', '0612345678', '[phone number]', 'Source: Your words']) {
    const { nodes } = putRight('Draw a flyer: cleanup on April 10, open mon-fri', [page, add('t', text, 60, 1000, 900, 100), add('u', `Cleanup\n${text}`, 60, 60, 600, 100)])
    assert.deepEqual([nodes.t?.text, nodes.u?.text], [text, `Cleanup\n${text}`])
  }
})

test('six badges stay six badges: a part whose id begins like its page is not a page', () => {
  const operations = ['Maya', 'Tom'].flatMap((name, i) => {
    const id = i ? `design-page-${i}` : 'design-page', x = i * 424
    return [add(id, '', x, 0, 384, 288, { backgroundColor: '#ec7a1c' }), add(`${id}-frame`, '', x + 16, 16, 352, 256, { borderWidth: 6, borderColor: '#ffffff' }), add(`${id}-name`, name, x + 34, 67, 316, 154, { foregroundColor: '#ffffff' })]
  })
  const { nodes } = putRight('Draw a badge: name badges for Maya and Tom, orange', operations)
  assert.ok(inside(nodes['design-page'], nodes['design-page-name']) && inside(nodes['design-page-1'], nodes['design-page-1-name']) && inside(nodes['design-page-1'], nodes['design-page-1-frame']))
})

test('a second design on a slate gets a page of its own beside the first', () => {
  const design = designContext('Draw a flyer: open late', { nodes: GOOD }, NOW)
  assert.equal(design.page.id, 'design-page-of2')
  assert.ok(design.page.x >= 816)
})

// ---- Ask Slatebox, from the brief to Keep ----------------------------------------------------------------------------

const program = (operations) => `const s = await slatebox.slates.get({ shareId: "demo", limit: 1 });
return await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: s.revision, plan: { message: "The flyer", operations: ${JSON.stringify(operations)} } });`
const flyer = (extra = []) => [
  add('design-page', '', 480, 40, 816, 1056, { backgroundColor: '#ffe14d' }), add('t', 'Yard sale', 540, 100, 696, 160), add('w', 'Saturday 8 to 2', 540, 300, 696, 100),
  add('p', '114 Alder St', 540, 440, 696, 100), add('i', 'Tools and a couch', 540, 580, 696, 100), ...extra]

function chat(t, ...programs) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const principal = sessionPrincipal('owner', 'conn-1')
  const asked = [], rejected = []
  const model = async (request) => {
    asked.push(request)
    const code = programs[asked.length - 1]
    return code ? { toolCall: { name: 'exec', arguments: { intent: 'Draw', code } }, rejected: async (check) => { rejected.push(check) } } : { abort: true }
  }
  return { world, conversation, principal, model, asked, rejected, preview: (message = ASK) => conversation.preview({ principal, shareId: 'demo', board: structuredClone(world.slate('demo')), message, design: ['flyer'], id: 'A'.repeat(17), useAI: true, model }) }
}

test('a flyer without the phone number they gave is drawn again, and what is kept is what was previewed', async (t) => {
  const message = `${ASK}, call 555-0133`, call = add('x', 'Call 555-0133', 540, 900, 400, 60)
  const c = chat(t, program(flyer()), program(flyer([call])))
  const preview = await c.preview(message)
  assert.equal(c.asked.length, 2)
  assert.deepEqual(c.rejected, ['designDraft'])
  assert.match(c.asked[0].system, /design-page|design/i)
  assert.match(JSON.stringify(c.asked[0].prompts), /#|yellow/)
  assert.match(JSON.stringify(c.asked[1].prompts), /leaves out 555-0133/)
  await c.conversation.keep({ principal: c.principal, writes: preview.writes, execId: preview.execId })
  assert.ok(c.world.slate('demo').nodes.some((n) => n.options.text === 'Call 555-0133'))
})

test('a number they asked to keep off, in a message before: a page that prints it is drawn again, and without it the second time', async (t) => {
  const call = add('x', 'Call (612) 555-0133', 540, 900, 400, 60), history = [{ message: 'My number is 555-0133', reply: 'What day is it?' }, { message: 'Do not print my number', reply: 'It stays off.' }]
  const ask = (c) => c.conversation.preview({ principal: c.principal, shareId: 'demo', board: structuredClone(c.world.slate('demo')), message: ASK, history, design: ['flyer'], id: 'C'.repeat(17), useAI: true, model: c.model })
  for (const again of [[], [call]]) {
    const c = chat(t, program(flyer([call])), program(flyer(again))), preview = await ask(c)
    assert.deepEqual(c.rejected, ['keptOff']); assert.equal(c.asked.length, 2)
    assert.match(JSON.stringify(c.asked[0].prompts), /Do not print my number/)
    assert.match(JSON.stringify(preview.writes), /Yard sale/); assert.doesNotMatch(JSON.stringify(preview.writes), /555-0133/)
    assert.match(preview.tell, /Kept off the page, as you asked: “555-0133”/)
  }
})

test('a design the agent names is handed on where finished pages make it, and what it drew itself is put aside', async (t) => {
  const c = chat(t), named = [], model = async () => ({ toolCall: { name: 'exec', arguments: { intent: 'Draw', design: ['flyer'], code: program(flyer()) } }, rejected: async () => {} })
  const ask = (handed) => c.conversation.preview({ principal: c.principal, shareId: 'demo', board: structuredClone(c.world.slate('demo')), message: 'something to hang up in the window for our yard sale, Saturday 8 to 2, 114 Alder St', id: 'B'.repeat(17), useAI: true, model, handed })
  const had = c.world.slate('demo').nodes.length
  assert.deepEqual(await ask((design) => { named.push(design.labels); return true }), { handed: ['flyer'] })
  assert.deepEqual(named, [['flyer']])
  assert.equal(c.world.slate('demo').nodes.length, had, 'nothing of it is on the slate')
  assert.ok((await ask(() => false)).canvas.design, 'where they do not, the page is the agent\u2019s own')
})

test('a flyer with a photo is kept as a page of a design, and the photo goes where its place was left', async (t) => {
  const message = `${ASK}, with a photo of our house`, place = add('ph', 'Photo', 540, 700, 696, 300, { backgroundColor: '#e6e6e6' })
  const c = chat(t, program(flyer([place]))), had = c.world.slate('demo').nodes.length
  const preview = await c.preview(message)
  const { x, y, width, height } = preview.canvas.design, sheet = preview.canvas.nodes.find((n) => n.options.page).options
  assert.deepEqual([x, y, width, height], [sheet.xPos ?? sheet.x, sheet.yPos ?? sheet.y, sheet.width, sheet.height])
  await c.conversation.keep({ principal: c.principal, writes: preview.writes, execId: preview.execId })
  const nodes = c.world.slate('demo').nodes, [page] = readPages(nodes)
  assert.deepEqual([page.real, page.name, page.size, page.parts.length], [true, 'Flyer', { unit: 'in', w: 8.5, h: 11 }, nodes.length - had - 1])
  const left = page.parts.find((o) => o.slot === 'picture')
  assert.deepEqual([left.id, left.text ?? ''], ['ph', ''])
  const photo = { url: 'https://files.example/house.jpg', width: 1800, height: 1350 }, notes = nodes.map((n) => n.options)
  const spot = placePhotos([photo], { x: page.box.x + 100, y: page.box.y + 100 }, notes)
  assert.deepEqual([spot.into, photosPlan([photo], spot).operations[0].target.ids], [['ph'], ['ph']])
})

test('each piece of several is a page of its own, whatever made its notes', () => {
  const sheet = (i) => add(`design-page-${i}`, '', (i - 1) * 424, 0, 384, 288, { backgroundColor: '#ec7a1c' }), design = designContext('Draw a badge: name badges for Maya and Tom', null, NOW)
  const names = { kind: 'add_nodes', count: 2, ids: ['n1', 'n2'], shape: 'rectangle', text: 'Name', x: 40, y: 80, width: 300, height: 90, style: { backgroundColor: 'transparent' } }, move = { kind: 'update_nodes', target: { ids: ['n2'] }, changes: { x: 464, y: 80 } }
  const operations = designPages([sheet(1), sheet(2), names, move], null, design), { slate } = applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations })
  assert.deepEqual(readPages(slate.nodes).map((page) => [page.id, page.real, page.name, page.parts.length]), [['design-page-1', true, 'Badge', 1], ['design-page-2', true, 'Badge', 1]])
  // words with no page behind them stay what they are, and "Photo booth" is not a place for one
  assert.equal(designPages([add('t', 'Hello', 0, 0, 300, 90)], null, design), null)
  const booth = designPages([sheet(1), add('b', 'Photo booth', 20, 20, 300, 90, { backgroundColor: '#ffffff' })], null, design)
  assert.deepEqual([booth[1].text, booth[1].style.design], ['Photo booth', { page: 'design-page-1', part: 'Words' }])
})

test('the drawing is told the page, the colors and the calendar; where no design may be made it is told none of it', () => {
  const design = designContext('Draw a flyer: cleanup on April 10, green', null, NOW)
  assert.deepEqual(designLines(design).calendar, ['April 10, 2027 is a Saturday'])
  assert.match(designLines(design).colors[0], /^green, such as #/)
  const board = { options: {}, nodes: [] }
  assert.match(JSON.stringify(chatPrompts({ board, shareId: 'demo', message: 'x', designs: { settled: design } })), /design-page/)
  assert.match(JSON.stringify(chatPrompts({ board, shareId: 'demo', message: 'x', designs: createDesigns({ message: 'x', board }) })), /newPage/)
  assert.doesNotMatch(JSON.stringify(chatPrompts({ board, shareId: 'demo', message: 'x' })), /design/)
})

// ---- what a person reads when it fails -------------------------------------------------------------------------------

test('a failed draft says what to do next, and never names a model the person did not choose', () => {
  const words = chatUnavailableWords({ reason: 'unavailable' }, { design: 'flyer' })
  assert.match(words, /flyer/)
  assert.match(words, /try again/)
  assert.doesNotMatch(words, /model|settings|AI\b/)
  const answer = { abort: true, capability: true, abortMessage: 'Acme-9 cannot call tools. Choose another model in your AI settings.', chosenLabel: 'Acme-9' }
  assert.equal(abortWords({ ...answer, chosen: 'server' }), '')
  assert.equal(abortWords({ ...answer, chosen: 'me:key1' }), answer.abortMessage)
  assert.equal(abortWords(null), '')
})

// ---- plans and infographics beside it --------------------------------------------------------------------------------

test('a panel grows with the notes on it, and what stood below it moves down', () => {
  const long = 'Bring gloves, a rake and a bag. '.repeat(14)
  const { plan } = fitModelPlan({ message: 'm', operations: [
    add('panel', '', 0, 0, 400, 300, { backgroundColor: '#eeeeee' }), add('words', long, 20, 20, 360, 100, { fontSize: 20 }), add('under', 'Below', 0, 320, 400, 60)] }, [])
  const [panel, words, under] = plan.operations
  assert.ok(words.y + words.height <= panel.y + panel.height)
  assert.ok(under.y >= panel.y + panel.height)
})

test('a worded note with opacity 0 keeps its words and loses only its fill', () => {
  const { plan } = fitModelPlan({ message: 'm', operations: [add('a', 'Hello', 0, 0, 200, 80, { opacity: 0, backgroundColor: '#ff0000' }), add('b', '', 0, 200, 200, 80, { opacity: 0 })] }, [])
  assert.deepEqual([plan.operations[0].style.opacity, plan.operations[0].style.backgroundColor], [1, 'transparent'])
  assert.equal(plan.operations[1].style.opacity, 0)
})

test('an infographic prints no "Source: Your words" and no picture that is not about it', () => {
  const facts = new Map([['f1', { id: 'f1', status: 'given', source: { kind: 'person', title: 'Your words' } }], ['f2', { id: 'f2', status: 'sourced', source: { kind: 'url', ref: 'https://example.org/a' } }]])
  assert.equal(sourceLine(facts, ['f1']).line, '')
  assert.equal(sourceLine(facts, ['f1', 'f2']).line, 'Source: example.org')
  const kit = { sceneFor: (concept) => (/office/.test(concept) ? 'office' : null), scenes: { office: {} } }
  assert.equal(heroDraws({ mode: 'vector', concept: 'candles on sale' }, kit), false)
  assert.equal(heroDraws({ mode: 'vector', concept: 'an office' }, kit), true)
  assert.equal(heroDraws({ mode: 'raster' }, kit), true)
})

test('the prompts carry the rule, not the test list', () => {
  const all = ['exec', 'start'].map((name) => readFileSync(new URL(`../web/app/server/ai-control/prompts/${name}.mjs`, import.meta.url), 'utf8')).join('\n')
  for (const word of ['Biscuit', 'GLOW20', 'Alder', 'Okafor', 'Hollis', 'Lindqvist', 'Priya', 'croissant']) assert.ok(!all.includes(word), word)
})
