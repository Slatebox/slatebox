// A design and something else asked for in one breath: "a flyer to hand out, and a task board for the team". On TEST (2026-12-31,
// with the real agent) the flyer held a second, tiny board and its own words stood in its left half: the page took in whatever was
// drawn beside it. And from the start page the pair went to a chat that can only draw, so there was no board at all.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createDesigns, designContext as contextOf, pagesContext, designLines, designPages, designProblem, designSafety, designSheets, designWarning, fitDesignPlan } from '../web/app/server/exec/design-draft.mjs'
import { notMadeYet } from '../web/app/imports/api/common/chat-words.mjs'
import { ideaRequest } from '../web/app/server/design/idea.mjs'
import { chatSystemPrompt } from '../web/app/server/methods/ai/exec-chat.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { textRoute } from '../web/app/imports/api/common/first-slate.mjs'
import { asksPair, besideOf, withoutPlease, workPart } from '../web/app/imports/api/common/make/pair.mjs'

process.env.SLATEBOX_DESIGN = '1'
const NOW = new Date('2026-12-31T12:00:00Z')
const SAID = 'Plan the opening of our bakery on Saturday, May 8 at 9 am, 12 Mill Street, free coffee until noon. I need two things: a flyer to hand out, and a task board for the team with To do, Doing and Done.'
const BRIEF = `Draw a flyer: ${SAID}`
const slate = (more = {}) => ({ nodes: [], options: { startTalk: { state: 'built', drawBrief: BRIEF, design: ['flyer'], plan: { boards: [{ kind: 'slate', name: 'Opening flyer', design: ['flyer'], brief: BRIEF }, { kind: 'component', name: 'Opening Task Board', brief: 'lanes' }] }, ...more } } })
const settled = (board) => createDesigns({ message: BRIEF, board, settled: ['flyer'], now: NOW }).settled

const add = (id, text, x, y, width, height, style = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: 'transparent', borderWidth: 0, foregroundColor: '#1b1b1b', fontSize: 32, ...style } })
const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
const FLYER = [add('design-page', '', 0, 0, 816, 1056, { backgroundColor: '#fff3e0' }), add('band', '', 0, 0, 816, 330, { backgroundColor: '#c8502a' }), add('name', 'Our bakery is opening!', 60, 60, 696, 200, { fontSize: 80, foregroundColor: '#ffffff' }),
  add('day', 'Saturday, May 8 at 9 am', 60, 400, 696, 90, { fontSize: 44 }), add('place', '12 Mill Street', 60, 520, 696, 80), add('free', 'Free coffee until noon', 60, 660, 696, 90, { fontSize: 44 })]
const BOARD = (x, y = 0) => [add('board', 'Opening Day Task Board', x, y, 640, 60, { backgroundColor: '#2b1a12', foregroundColor: '#ffffff' }),
  ...['To do', 'Doing', 'Done'].flatMap((lane, i) => [add(`lane-${i}`, lane, x + i * 220, y + 80, 200, 50, { backgroundColor: '#f3b400' }), ...[0, 1, 2].map((n) => add(`card-${i}-${n}`, `Job ${i}${n}`, x + i * 220, y + 150 + n * 80, 200, 60, { backgroundColor: '#ffffff', borderWidth: 1 }))])]
function putRight(operations, design = contextOf(designOf('flyer'), 'Make a flyer for it and a board with the jobs until then', null, NOW)) {
  const fixed = fitDesignPlan(operations, operations.map((op) => op.ids ?? []), drawn(operations), design) ?? operations
  return { fixed, at: Object.fromEntries(drawn(fixed).map(({ options }) => [options.id, options])), design }
}
const box = (o) => [o.xPos, o.yPos, o.width, o.height]

test('a flyer with a board drawn beside it is the flyer it is alone, and the board stands clear of it', () => {
  const alone = putRight(FLYER).at
  for (const [x, y] of [[896, 0], [896, 300], [-740, 0], [0, 1140]]) {
    const { at, fixed, design } = putRight([...FLYER, ...BOARD(x, y)]), page = at['design-page'], where = `board at ${x}, ${y}`
    for (const { ids: [id] } of FLYER) assert.deepEqual(box(at[id]), box(alone[id]), `${where}: ${id}`)
    for (const { ids: [id] } of BOARD(x, y)) {
      const o = at[id]
      assert.ok(o.xPos >= page.xPos + page.width + 40 || o.xPos + o.width <= page.xPos - 40 || o.yPos >= page.yPos + page.height + 40, `${where}: ${id} lies on the flyer`)
    }
    // its page is a design's, the board's notes are none of it
    const made = drawn(designPages(fixed, null, design))
    assert.ok(made.every(({ options }) => !/^(?:board|lane|card)/.test(options.id) || !options.pageId), where)
    assert.equal(made.find(({ options }) => options.id === 'day').options.pageId, 'design-page')
  }
})

test('a flyer drawn small takes its own size, and the board beside it makes room as one', () => {
  const small = FLYER.map((op) => ({ ...op, x: op.x / 2, y: op.y / 2, width: op.width / 2, height: op.height / 2, style: { ...op.style, fontSize: op.style.fontSize / 2 } }))
  const { at } = putRight([...small, ...BOARD(488)]), page = at['design-page']
  assert.deepEqual([page.width, page.height], [816, 1056])
  assert.ok(at['lane-0'].xPos >= 816 + 40)
  assert.equal(at['lane-1'].xPos - at['lane-0'].xPos, 220)
  assert.equal(at['card-0-1'].yPos - at['card-0-0'].yPos, 80)
})

test('a flyer of two sides whose words were drawn on one of them is put right, and the board beside it goes onto neither', () => {
  const design = contextOf(designOf('flyer'), 'Make a flyer, front and back, and a board with the jobs until then', null, NOW), [one, two] = design.pages
  const side = (page, name, lines) => [add(page.id, '', page.x, page.y, page.width, page.height, { backgroundColor: '#fff3e0' }), ...lines.map((line, i) => add(`${name}-${i}`, line, one.x + 60, one.y + 60 + i * 200, page.width - 120, 160, { fontSize: 44 }))]
  const sides = [...side(one, 'front', ['Our bakery is opening!', 'Saturday, May 8 at 9 am']), ...side(two, 'back', ['Free coffee until noon', '12 Mill Street'])]
  const alone = putRight(sides, design).at, { at, fixed } = putRight([...sides, ...BOARD(one.x - 740)], design)
  assert.ok(at['back-0'].xPos >= two.x, 'the back has its own words again')
  for (const { ids: [id] } of sides) assert.deepEqual(box(at[id]), box(alone[id]), id)
  for (const { ids: [id], x, y } of BOARD(one.x - 740)) assert.deepEqual([at[id].xPos, at[id].yPos], [x, y], `${id} was brought onto a side`)
  assert.deepEqual(designSheets([fixed], null, design).flatMap(({ notes }) => notes).filter((id) => /^(?:board|lane|card)/.test(id)), [], 'and counts as part of neither')
})

test('lines between the notes of what stands beside a poster stay, those on the poster go', () => {
  const link = (a, b) => ({ kind: 'connect_nodes', from: { ids: [a] }, to: { ids: [b] } })
  const { fixed } = putRight([...FLYER, ...BOARD(896), link('lane-0', 'lane-1'), link('day', 'place')])
  assert.deepEqual(fixed.filter(({ kind }) => kind === 'connect_nodes').map(({ from }) => from.ids[0]), ['lane-0'])
})

test('words that ran off a page are still the page’s: a last line, a list that goes on below, two lines beside it', () => {
  const list = Array.from({ length: 6 }, (_, i) => add(`l${i}`, `Line ${i}`, 60, 900 + i * 90, 600, 60))
  for (const more of [[add('foot', 'See you there', 60, 1130, 600, 60)], list, [add('a', 'Tell a friend', 900, 100, 300, 60), add('b', 'and a neighbor', 900, 200, 300, 60)]]) {
    const { at } = putRight([...FLYER, ...more]), page = at['design-page']
    for (const { ids: [id] } of more) assert.ok(at[id].xPos >= page.xPos - 1 && at[id].xPos + at[id].width <= page.xPos + page.width + 1 && at[id].yPos + at[id].height <= page.yPos + page.height + 1, id)
  }
})

test('a flyer asked for alone keeps every word on its page, wherever they were drawn', () => {
  const alone = contextOf(designOf('flyer'), 'Make a flyer for our supper club: soup $6, quiche $9, pie $4, tea $2', null, NOW), dishes = ['Soup $6', 'Quiche $9', 'Pie $4', 'Tea $2']
  const on = (at, id) => { const page = at['design-page'], o = at[id]; return o.xPos >= page.xPos - 1 && o.xPos + o.width <= page.xPos + page.width + 1 && o.yPos >= page.yPos - 1 && o.yPos + o.height <= page.yPos + page.height + 1 }
  const small = [add('design-page', '', 0, 0, 400, 500, { backgroundColor: '#fff3e0' }), add('head', 'Supper club', 20, 30, 360, 90, { fontSize: 60 })]
  for (const [where, first, x, y] of [['a list that begins under the page', FLYER, 60, 1150], ['words at their real size on a page drawn small', small, 60, 620], ['a list beside it', FLYER, 960, 100]]) {
    const { at } = putRight([...first, ...dishes.map((dish, i) => add(`c${i}`, dish, x, y + i * 100, 500, 70))], alone)
    for (const i of [0, 1, 2, 3]) assert.ok(on(at, `c${i}`), `${where}: ${dishes[i]}`)
  }
  // asked for with a board, one column under the page is still the flyer's
  const { at } = putRight([...FLYER, ...dishes.map((dish, i) => add(`c${i}`, dish, 60, 1150 + i * 100, 500, 70))])
  assert.ok(on(at, 'c3'))
  // and so it is with the board beside it, or in two columns under a page drawn too small
  const both = putRight([...FLYER, ...dishes.map((dish, i) => add(`c${i}`, dish, 60, 1150 + i * 100, 500, 70)), ...BOARD(896)]).at
  assert.deepEqual([on(both, 'c0'), on(both, 'c3'), on(both, 'lane-0')], [true, true, false])
  assert.ok([0, 1, 2, 3].every((i) => on(putRight([...small, ...dishes.map((dish, n) => add(`c${n}`, dish, 20 + (n % 2) * 320, 620 + Math.floor(n / 2) * 90, 300, 60))]).at, `c${i}`)))
  // what is headed as work and drawn under the page is the other thing
  assert.ok(!on(putRight([...FLYER, add('c', 'Checklist for the team', 60, 1150, 500, 70), ...dishes.map((dish, i) => add(`c${i}`, dish, 60, 1250 + i * 100, 500, 70))]).at, 'c0'))
  // and so is a board of cards with columns of their own names, under a title that says nothing of work
  const own = [add('t', 'Until Saturday', 60, 1150, 640, 60), ...['Buy', 'Bake', 'Clean'].flatMap((lane, i) => [add(`own-${i}`, lane, 60 + i * 220, 1230, 200, 50, { backgroundColor: '#f3b400' }), add(`do-${i}`, `Job ${i}`, 60 + i * 220, 1300, 200, 70, { backgroundColor: '#ffffff' })])]
  const under = putRight([...FLYER, ...own]).at
  assert.deepEqual(['t', 'own-0', 'own-2', 'do-1'].map((id) => on(under, id)), [false, false, false, false])
  assert.equal(under['own-1'].xPos - under['own-0'].xPos, 220)
  // nobody named a board in words that are read, and one plainly stands there
  assert.ok(!on(putRight([...FLYER, ...BOARD(896)], alone).at, 'lane-0'))
})

test('a board called what the event is called does not cost the flyer its headline', () => {
  const party = slate({ plan: { boards: [{ kind: 'slate', name: 'Flyer', design: ['flyer'] }, { kind: 'component', name: 'Summer party' }] } })
  const flyer = [...FLYER.slice(0, 2), add('name', 'Summer Party', 60, 60, 696, 200), ...FLYER.slice(3)]
  assert.equal(designProblem(drawn(flyer), settled(party)), null)
  assert.match(designProblem(drawn([...flyer, ...BOARD(896).slice(1)]), settled(party)), /it draws Summer party/)
})

test('the design step of a plan is told what Slatebox makes by itself beside it, from the plan on the slate', () => {
  assert.deepEqual(designLines(settled(slate())).madeApart, ['Opening Task Board'])
  assert.equal(settled(slate()).words, SAID, 'their words stay whole')
  assert.deepEqual(ideaRequest({ ...settled(slate()), page: { width: 816, height: 1056, said: 'Letter' } }, { count: 1, ownLine: true }).madeApartNeverOnIt, ['Opening Task Board'])
  // nothing else in the plan, a board that could not be made, words that are not the plan's: nothing is said to stand there
  assert.equal(designLines(settled(slate({ missing: ['Opening Task Board'] }))).madeApart, undefined)
  assert.equal(designLines(settled(slate({ plan: { boards: [{ kind: 'slate', name: 'Flyer', design: ['flyer'] }] } }))).madeApart, undefined)
  assert.equal(designLines(contextOf(designOf('flyer'), 'another flyer, in blue', slate(), NOW)).madeApart, undefined)
})

test('a flyer that draws the board too is asked for again, once, on its own', () => {
  const design = settled(slate()), board = BOARD(896)
  assert.equal(designProblem(drawn(FLYER), design), null)
  for (const more of [board, board.slice(1).map((op) => ({ ...op, x: (op.x - 896) / 2 + 440, y: op.y / 2, width: op.width / 2 })), [add('t', 'Opening task board', 440, 0, 300, 60)]])
    assert.match(designProblem(drawn([...FLYER, ...more]), design), /it draws Opening Task Board, which Slatebox makes by itself beside it\. Draw the flyer alone, over its whole page/)
  // with no such board made apart, the same words are the flyer's own business
  assert.equal(designProblem(drawn([...FLYER, ...board]), contextOf(designOf('flyer'), 'Make a flyer', null, NOW)), null)
})

test('an amount that may be the board’s is asked about, never forced onto the flyer', () => {
  const said = `Draw a flyer: ${SAID} The team has $300 for balloons.`, board = slate({ drawBrief: said })
  const why = designProblem(drawn(FLYER), createDesigns({ message: said, board, settled: ['flyer'], now: NOW }).settled)
  assert.match(why, /leaves out \$300.*unless they asked to leave it off, or it belongs to Opening Task Board and not on a flyer/)
})

test('the agent is told both ways: what is made apart is left alone, and in a chat the other thing stands beside the page', () => {
  const manifest = { methods: [], errorDeclaration: '', types: [] }
  const said = (designs) => { try { return chatSystemPrompt(manifest, 's1', { designs }) } catch { return chatSystemPrompt({ ...manifest, dts: '' }, 's1', { designs }) } }
  const plan = said({ settled: { label: 'flyer' }, place: {} }), chat = said({ settled: null, place: {} })
  assert.match(plan, /When design\.madeApart is given, Slatebox makes what it names by itself/)
  assert.doesNotMatch(chat, /madeApart/)
  assert.match(chat, /the other thing is drawn as its own notes 80 to the right of the page, none of it on the page/)
  assert.doesNotMatch(plan, /80 to the right of the page/)
})

test('a design and something to work with are read as a pair; a design alone, whatever it is about, is not', () => {
  for (const words of [
    'Our bakery opens on Saturday, May 8 at 9 am, 12 Mill Street, free coffee until noon. Make a flyer for it and a board with the jobs until then.',
    'A poster for the summer concert on June 5 and a plan of who does what until then', 'Make a menu for our cafe and a timetable for the staff', 'A birthday invitation for Mia, Saturday 3 pm, and a guest list',
    'I need a flyer and a sign-up sheet for the school fair', 'a task board for our open day and a flyer', 'An invitation to our wedding, June 5, and a checklist for the week before', 'a flyer with a drawing of a cake and a board for the jobs',
    'Mach einen Flyer für unser Sommerfest am 5. Juni und eine Aufgabenliste für das Team', 'Un volante para la feria del 5 de junio y un tablero con las tareas', 'ein Flyer und ein Essensplan', 'un cartel y una lista de tareas',
  ]) assert.equal(asksPair(words), true, words)
  for (const words of [
    'A flyer for our yard sale, Saturday 9 to 2', 'A flyer and an Instagram story for our yard sale, Saturday 9 to 2', 'a poster with the date and a list of the bands', 'A flyer for the planning board meeting on Friday at 7',
    'make a menu: soup $6, pie $4, and a coffee', 'An invitation to a board game night, Friday at 7', 'a flyer about our new schedule and opening hours', 'a poster with the date, a map and a plan of the site', 'a flyer that says "a board and a plan"', 'A task board with To do, Doing and Done', 'plan our spring fundraiser: flyers, invitations, budget', '', null,
  ]) assert.equal(asksPair(words), false, String(words))
  // a choice pressed with the words counts as named; and what opens as work goes to the start conversation anyway
  assert.equal(asksPair('our open day on May 8, and a board with the jobs until then', { tag: 'flyer' }), true)
  assert.equal(textRoute(SAID), 'talk')
})

test('what they gave that stands only on the board beside a flyer is not on the flyer, and the reply says so', () => {
  const said = 'Make a flyer for our bake sale on Saturday, May 8, cakes $4 each, call 612-555-0142. Everything contains nuts. And a task board for the team with To do, Doing and Done.'
  const design = contextOf(designOf('flyer'), said, null, NOW), words = [['Cakes $4 each'], ['Call 612-555-0142'], ['Everything contains nuts']]
  const on = (list, x, y) => list.map(([text], i) => add(`${x}-${i}`, text, x + 60, y + i * 160, 400, 120))
  const board = BOARD(896), whole = drawn([...FLYER, ...on(words, 0, 560), ...board]), split = drawn([...FLYER, ...board, ...on(words, 896, 420)])
  assert.deepEqual([designWarning(whole, design), designSafety(whole, design)], [null, null])
  assert.match(designWarning(split, design), /\$4, 612-555-0142 stand only on what is beside it/)
  assert.match(designSafety(split, design), /contains nuts.* not on it/i)
  // a board is seen as one by its columns in Portuguese, Italian and Dutch too, where nobody named it in words that are read
  for (const [lang, asked, columns, line] of [['pt', 'Faça um panfleto para a feira de bolos, 612-555-0142. Contém nozes. E um quadro para a equipe.', ['A fazer', 'Em andamento', 'Feito'], 'Contém nozes'], ['en', 'Un volantino per la vendita di torte, 612-555-0142.', ['Da fare', 'In corso', 'Fatto'], null], ['en', 'Een flyer voor de taartverkoop, 612-555-0142.', ['Te doen', 'Bezig', 'Klaar'], null]]) {
    const theirs = contextOf(designOf('flyer'), asked, null, NOW), names = Object.fromEntries(['To do', 'Doing', 'Done'].map((name, i) => [name, columns[i]]))
    const its = [...board, ...on([['612-555-0142'], ...(line ? [[line]] : [])], 896, 420)].map((one) => (names[one.text] ? { ...one, text: names[one.text] } : one))
    // (in Portuguese to somebody who wrote Portuguese)
    assert.match(designWarning(drawn([...FLYER, ...its]), theirs), lang === 'pt' ? /só está no que fica ao lado: 612-555-0142/ : /612-555-0142 stands only on what is beside it/, columns[0])
    if (line) assert.match(designSafety(drawn([...FLYER, ...its]), theirs, lang), /falta .*nozes/i)
  }
  // and one nobody gave is named wherever it stands
  assert.match(designWarning(drawn([...FLYER, ...on(words, 0, 560), ...board, add('x', 'Tables $75', 956, 900, 200, 60)]), design), /it shows \$75/)
})

// On an open slate the finished pages answer such a request: the board was left out without a word, and the ready-made ones printed
// "A board with the jobs until then." on the flyer (walk of 2026-12-31).
test('finished pages are made of what was said without the board, and the reply names it in their language', () => {
  const OPENING = 'Make a flyer for our bakery opening on Saturday, May 8 at 9 am, 12 Mill Street. Everything contains nuts.'
  // every sentence of the readers who tried to break it: { said, flyer: what the flyer is made of, named: what the reply names }
  const ROWS = JSON.parse(readFileSync(new URL('./fixtures/flyer-and-board.json', import.meta.url), 'utf8')), words = (text) => text.toLowerCase().match(/[\p{L}\d$@]+/gu) ?? []
  assert.ok(ROWS.length > 90)
  for (const { said, flyer, named } of ROWS) {
    const text = flyer === 'as it is' ? said : flyer
    assert.deepEqual(besideOf(said), text === null ? null : { part: named, text }, said)
    // whatever isn't on the flyer is named in the reply, but for the word that joined the two
    const kept = new Set(text === null ? words(said) : [...words(text), ...words(named)])
    assert.deepEqual(words(said).filter((word) => !kept.has(word) && !['and', 'und', 'y', 'et', 'e'].includes(word)), [], said)
  }
  // what may stand on the design, or is nothing to work with, stays where it is
  for (const words of ['A flyer for the camp and a schedule: 9 am swimming, 10 am crafts', 'a poster with the date and a list of the bands', 'A flyer for our school gala, the principal and the board', 'A flyer for the fundraiser and a board meeting on Monday',
    'a flyer for our chess club and a board game night', 'a flyer for the garage sale: a desk, a lamp and a white board', 'We sell a sofa and a planner. Make a flyer', 'a flyer and a poster', 'They named goals and an agenda.', 'plan a school fair with my neighbors and a budget', '']) assert.equal(besideOf(words), null, words)
  const made = pagesContext(designOf('flyer'), `${OPENING} And a board with the jobs until then`, null, NOW)
  assert.equal(made.words, OPENING); assert.equal(made.notYet, 'a board with the jobs until then')
  assert.equal(notMadeYet(made.notYet), 'Not made yet: a board with the jobs until then. Ask for it after this.')
  assert.match(notMadeYet('eine Checkliste für die Helfer', 'de'), /^Noch nicht gemacht: Checkliste für die Helfer\./)
  assert.equal(notMadeYet(null), '')
  // the plan of the start page makes the board itself: nothing is missing, and no word of the board is on the page
  const planned = pagesContext(designOf('flyer'), BRIEF, slate(), NOW)
  assert.deepEqual([planned.notYet, planned.apart], [undefined, ['Opening Task Board']])
  assert.doesNotMatch(planned.words, /task board|To do|Doing/)
  assert.match(planned.words, /Saturday, May 8 at 9 am, 12 Mill Street, free coffee until noon/)
})

// The twelve requests for two things that were made on TEST with the real agent (2026-12-31): the wedding invitation printed the budget, the
// menu the staff's hours, the door sign "Checklist for the three of us".
test('twelve requests for two things: nothing of the second one is on the page, and it is named whole', () => {
  const PAIRS = JSON.parse(readFileSync(new URL('./fixtures/twelve-pairs.json', import.meta.url), 'utf8'))
  assert.equal(PAIRS.length, 12)
  for (const { label, said, page, other } of PAIRS) {
    const made = pagesContext(designOf(label), said, null, NOW)
    assert.deepEqual([made.words, made.notYet ?? null], [page ?? said, other], said)
  }
  assert.deepEqual(besideOf('Plan our street party in Oak Lane: a flyer for the neighbors, a timetable and a list of jobs. The burgers contain sesame', { design: true }), { part: 'a timetable and a list of jobs', text: 'Plan our street party in Oak Lane: a flyer for the neighbors. The burgers contain sesame' })
})

test('the half that asks for the board is cut out of their own words, or not at all', () => {
  for (const [said, part] of [
    ['Make a flyer for our bakery opening on Saturday, May 8. Everything contains nuts. And a board with the jobs until then', 'a board with the jobs until then'],
    ['Make a flyer for it and a board with the jobs until then.', 'a board with the jobs until then'],
    ['a flyer to hand out, and a task board for the team with To do, Doing and Done. Thank you!', 'a task board for the team with To do, Doing and Done'],
    ['a task board for our school open day on Friday, March 12 at 4 pm, and a flyer that invites the parents', 'a task board for our school open day on Friday, March 12 at 4 pm'],
    ['Make a menu for our cafe: tomato soup $6, quiche $9. And a timetable for the staff: Ana mornings, Ben afternoons', 'a timetable for the staff: Ana mornings, Ben afternoons'],
    ['A birthday invitation for Mia on Saturday, February 13, and a guest list to fill in', 'a guest list to fill in'],
    ['An invitation that says “cake and a board game” and a checklist for the day', 'a checklist for the day'],
    ['Mach einen Flyer für unser Sommerfest am Samstag und eine Aufgabenliste für das Team', 'eine Aufgabenliste für das Team'],
    ['Un volante para la feria del barrio y un tablero con las tareas del equipo', 'un tablero con las tareas del equipo'],
    ['Une affiche pour la fête et un tableau avec les tâches de l’équipe', 'un tableau avec les tâches de l’équipe'],
    // a design alone, one inside the half, or nothing to cut
    ['Make a flyer for our bakery opening', null], ['a flyer that says "a board and a plan"', null], ['', null],
    ['a flyer and a board with the jobs and a poster for the door', null],
  ]) assert.equal(workPart(said), part, said)
})

test('words behind "for the team" with no mark between, as one dictates them, stay on the flyer', () => {
  for (const [said, theirs] of [
    ['make a flyer for our bake sale and a task board for the team cakes four dollars each', 'cakes four dollars each'],
    ['make a flyer for our bake sale and a task board for the team dogs welcome', 'dogs welcome'],
    ['mach einen Flyer für unser Hoffest und ein Board für das Team nur Barzahlung', 'nur Barzahlung'],
  ]) { const beside = besideOf(said); assert.ok(beside.text.includes(theirs), said) }
  assert.equal(besideOf('Make a flyer for our bake sale and a task board for the team').text, 'Make a flyer for our bake sale')
})

test('"please" at the end of a request is no line of the page, and stays where it is theirs to print', () => {
  for (const [said, page] of [
    ['Make a flyer for our bake sale, please', 'Make a flyer for our bake sale'],
    ['Make a flyer for our bake sale on May 8 and a task board for the team, please.', 'Make a flyer for our bake sale on May 8.'],
    ['We sell bread. Make a flyer for our bakery, free coffee, please!', 'We sell bread. Make a flyer for our bakery, free coffee!'],
    ['Mach einen Flyer für unser Fest, bitte', 'Mach einen Flyer für unser Fest'], ['Mach einen Flyer für unser Fest am 8. Mai, bitte', 'Mach einen Flyer für unser Fest am 8. Mai'], ['Haz un volante para la feria, por favor', 'Haz un volante para la feria'], ['Fais un flyer pour la fête, merci', 'Fais un flyer pour la fête'],
  ]) { assert.equal(withoutPlease(besideOf(said)?.text ?? said), page); assert.equal(pagesContext(designOf('flyer'), said, null, NOW).words, page) }
  // as the start page sends it: the kind, then their words, turn by turn
  for (const [turns, page] of [
    [['Make a flyer for our bake sale, please'], 'Make a flyer for our bake sale'],
    [['Make a flyer for our bake sale and a task board for the team, please.'], 'Make a flyer for our bake sale.'],
  ]) assert.equal(pagesContext(designOf('flyer'), designBrief(turns, designOf('flyer')), null, NOW).words, page)
  assert.ok(!/please/i.test(withoutPlease(designBrief(['Make a flyer for our bake sale, please', 'on May 8'], designOf('flyer')))))
  for (const theirs of ['Make a sign that says no shoes, please', 'no shoes, please']) assert.ok(withoutPlease(designBrief([theirs], designOf('flyer'))).endsWith(theirs), theirs)
  for (const said of ['Make a sign that says no shoes, please', 'Make a sign: no shoes, please', 'Make a door sign. No shoes, please', 'No shoes, please', 'Make a sign “quiet, please”', 'Make a flyer for our bake sale\nCash only, please', 'Please make a flyer for our bake sale']) assert.equal(withoutPlease(said), said)
})
