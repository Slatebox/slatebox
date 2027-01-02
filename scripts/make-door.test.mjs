// "What should we make?" as it is wired: the page a visit opens on, the served first screen, what Ask Slatebox asks and sends,
// and the slate a picked design becomes. With designs off, all of it is as it was (first-slate*.test.mjs hold that).
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogEntry } from 'slateboxjs/catalog'
import { DOOR, MAKE, firstMakes, makeLink, makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { readMake, toAsk } from '../web/app/imports/api/common/make/read.mjs'
import { bareMessage } from '../web/app/imports/api/common/make/message.mjs'
import { BOARD_ENTRY, firstAsk, paneGoal, paneMessage, paneNext } from '../web/app/imports/api/common/make/pane.mjs'
import { startersFit, toldOf } from '../web/app/imports/api/common/make/starters.mjs'
import { WELLS } from '../web/app/imports/api/common/make/wells.mjs'
import { DESIGN_LABELS, designNamed } from '../web/app/imports/api/common/design/request.mjs'
import { creationRoute } from '../web/app/imports/api/common/first-slate-route.mjs'
import { newShellHtml } from '../web/app/server/first-load/new-shell.mjs'
import { designSlateContent } from '../web/app/server/first-slate-design.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'

const now = new Date(2026, 11, 22)
const row = (id) => MAKE.find((one) => one.id === id)

test('every kind of visit without somewhere else to be opens on the question', () => {
  for (const visit of [{ search: '' }, { search: '', member: true }, { search: '', member: true, tiles: 4 }, { search: '?make=flyer' }, { search: '?group=boards' }]) assert.equal(creationRoute({ ...visit, door: true }), 'first', JSON.stringify(visit))
  assert.notEqual(creationRoute({ search: '?projectId=abc', member: true, door: true }), 'first', 'a project\'s own New stays as it is')
  for (const visit of [{ search: '?empty=1' }, { search: '', member: true }]) assert.equal(creationRoute({ ...visit, door: false }), creationRoute(visit))
})

test('the first screen the server sends is the list\'s own: words, order and colors', () => {
  const html = newShellHtml({ door: true })
  assert.ok(html.includes(`>${DOOR.question}</h1>`))
  const drawn = [...html.matchAll(/data-new-make="([^"]+)"/g)].map(([, id]) => id)
  assert.ok(drawn.length >= 8)
  assert.deepEqual(drawn, firstMakes({ on: { designs: true, infographics: drawn.includes('infographic') }, count: drawn.length }).map(({ id }) => id))
  for (const id of drawn) assert.ok(html.includes(`background:${WELLS[id]}`), id)
  assert.equal(newShellHtml({ door: false }).includes(DOOR.question), false)
  assert.ok(MAKE.every(({ id }) => !new RegExp(`data-new-make="${id}"`).test(newShellHtml({ door: false }))))
  for (const [, href, id] of html.matchAll(/href="([^"]+)" data-new-make="([^"]+)"/g)) if (row(id).opens !== 'job') assert.equal(makeLink(new URL(href, 'https://x.test').search, { designs: true, infographics: true })?.id, id)
})

test('a board picked in the pane is one the library has', () => {
  for (const [id, entry] of Object.entries(BOARD_ENTRY)) { assert.ok(row(id), id); assert.ok(catalogEntry(entry), entry) }
  for (const one of MAKE.filter(({ opens }) => opens === 'job' || opens === 'entry')) assert.ok(BOARD_ENTRY[one.id], one.id)
})

test('one question at most, then the words go out and are read as that design', () => {
  for (const one of MAKE.filter(({ opens }) => opens === 'design')) {
    const goal = paneGoal(one)
    assert.ok(goal.question && goal.placeholder, one.id)
    const next = paneNext(goal, 'something nice')
    const words = next.send ?? paneNext(next.ask, 'May 6 at the big hall').send
    assert.equal(typeof words, 'string', `${one.id}: a second question`)
    // by the names designs are asked for: no agent is needed to know it, or the agent has the name in its list
    assert.ok(designNamed(words) || DESIGN_LABELS.some((label) => words.startsWith(`Make a ${label}: `)), `${one.id}: ${words}`)
  }
})

test('a design is made at once, whatever it still lacks; only what a talk, a course or an infographic is about is asked first', () => {
  // (the owner, 2027-01-02: what somebody asks for by its name is always drawn, and what only they know is said beside it)
  for (const words of ['birthday invitation', 'make me a flyer', 'business card', 'thank you card', 'certificate', 'newsletter', 'a newsletter for my church', 'flyer for a yard sale', 'a wedding invitation for Wren and Otis', 'an invitation for Jo and Max on September 31',
    'Einladung zum Geburtstag', 'Speisekarte', 'invitación de cumpleaños', 'convite de aniversário']) {
    const read = readMake(words), row = makeOf(read.kinds[0])
    assert.equal(row?.group, 'designs', words)
    assert.deepEqual([toAsk(row, read), firstAsk(words, { on: true })], [null, null], words)
  }
  assert.equal(firstAsk('A party for Mia', { on: true, tag: 'invitation' }), null, 'nor where the press named it')
  assert.deepEqual(['presentation', 'course', 'infographic'].map((id) => toAsk(makeOf(id), readMake(`make a ${id}`, { tag: id }))?.need), ['who', 'who', 'who'])
  assert.equal(firstAsk('make a presentation', { on: true })?.question, makeOf('presentation').ask)
  assert.equal(firstAsk('make the blue note bigger', { on: true }), null)
  // Enter with the choice pressed and nothing typed: the kind by its name
  assert.deepEqual(['invitation', 'card', 'post'].map((id) => bareMessage(makeOf(id))), ['Make an invitation', 'Make a greeting card', 'Make a social post'])
  const maker = readFileSync(new URL('../web/app/imports/ui/components/make/useMaker.mjs', import.meta.url), 'utf8')
  assert.match(maker, /act\.hand\(\{ make: row\.id, text: words \|\| bareMessage\(row\) \}\)/)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/make/useMakeTurn.mjs', import.meta.url), 'utf8'), /firstAsk\(words, \{ on: true, tag: make\.asks \? row\?\.id : null \}\)/)
})

test('a picked design is a slate of real pages with the person\'s words, open on the one shown', async () => {
  const text = 'A wedding invitation for Wren and Otis, September 18, in the orchard'
  const [name] = startersFit('invitation', text, now).names
  const content = await designSlateContent({ make: 'invitation', starter: name, text, now })
  const pages = readPages(content.nodes.map((options) => (options.options ? options : { options })))
  assert.ok(pages.some(({ id }) => id === content.options.openOn))
  const words = JSON.stringify(content.nodes)
  assert.match(words, /Wren/); assert.match(words, /Otis/); assert.match(words, /orchard/i)
  assert.equal(content.options.made.make, 'invitation')
  assert.equal(content.options.made.starter, name)
  assert.ok(content.options.made.told)
  await assert.rejects(designSlateContent({ make: 'invitation', starter: 'no-such', text, now }))
  assert.equal(typeof toldOf, 'function')
})

test('a page being shown is a view somebody asked for: no panel fits everything over it', async () => {
  const { showPage } = await import('../web/app/imports/ui/common/showPage.mjs')
  let seen = null
  const engine = { element: { clientWidth: 1096, clientHeight: 756 }, fitToWidth: (region) => { seen = region }, canvas: { viewbox: () => seen } }
  showPage(engine, { x: 10000, y: 10000, width: 480, height: 672 })
  assert.deepEqual(engine.pageView, seen)
  // whole, with room for its bar above it, a small page and a large one
  for (const [w, h] of [[480, 672], [1080, 1350], [1920, 640]]) {
    showPage(engine, { x: 0, y: 0, width: w, height: h })
    const zoom = Math.min(1096 / seen.width, 756 / seen.height)
    assert.ok(seen.x <= 0 && seen.x + seen.width >= w && -seen.y * zoom >= 59.9, JSON.stringify(seen))
  }
  const hook = readFileSync(new URL('../web/app/imports/ui/common/useFitClear.js', import.meta.url), 'utf8')
  // (both later fits go through settle, which asks first)
  assert.match(hook, /const settle = \(\) => \{\n\s*clearTimeout\(later\)\n\s*if \(!still\(\)\) return\n/)
  assert.deepEqual([hook.match(/requestAnimationFrame\(settle\)|\.length\) settle\(\)/g)?.length, hook.match(/fitted = fitClear\(/g)?.length], [2, 2], 'the pressed fit and settle')
  assert.match(hook, /!sameView\(now, v2\.pageView\)/)
})

test('an empty slate opens without a fit where designs are on, so what is picked first stays in view; any other slate as before', () => {
  // Restated (chat that flows, 2026-12-26): a slate that began with someone's words is empty too, so it opens the same way
  const source = readFileSync(new URL('../web/app/imports/api/client/createSlate.js', import.meta.url), 'utf8')
  assert.match(source, /async function phoneBoardCamera\(slate, stored, \{ embed = false, reads = false \} = \{\}\) \{\n(\s*\/\/.*\n)*\s*if \(designHere\(\) && !stored\?\.creative && !stored\?\.nodes\?\.length\) return \(\) => \{\}/)
})

test('an answer that is no answer is not put on the page: no date yet, show me designs, cancel', () => {
  const goal = paneGoal(makeOf('invitation'))
  for (const text of ['No date yet', 'not sure yet', 'I don’t know']) {
    const { ask } = paneNext(goal, text)
    assert.match(ask.question, /^That can wait\./, text)
    assert.equal(paneNext(ask, 'Wren and Otis').send, 'Make an invitation: Wren and Otis', 'the day is not asked for again')
  }
  // (an answer is enough to begin with: the day is not asked for after it)
  assert.equal(paneNext(goal, 'Wren and Otis').send, 'Make an invitation: Wren and Otis')
  for (const text of ['Show me designs first', 'show me some examples']) assert.deepEqual([paneNext(goal, text).ask.showing, paneNext(goal, text).send], [true, undefined], text)
  // put off for good: the same question never comes round again
  for (const [row, ends] of [['invitation', true], ['flyer', true], ['talk', false]].filter(([id]) => makeOf(id))) for (const off of ['skip', 'later', 'I don’t know']) {
    let now = paneGoal(makeOf(row)), shown = false, turns = 0
    const seen = new Set()
    while (now && turns < 6) { assert.ok(!seen.has(now.question), `${row}: asked twice: ${now.question}`); seen.add(now.question); const next = paneNext(now, off); turns += 1; shown ||= Boolean(next.ask?.showing); now = next.ask ?? null }
    assert.ok(turns <= 3, `${row}, ${off}: ${turns}`)
    assert.equal(shown, ends, row)
  }
  for (const text of ['cancel', 'never mind', 'forget it']) assert.deepEqual(paneNext(day, text), { stop: true }, text)
  assert.match(paneNext(goal, 'Cancel culture book club, June 5').send, /Cancel culture book club, June 5$/, 'words that only begin so are an answer')
  // for a talk or a course what they said first is kept
  const course = { ...paneGoal(makeOf('course')), first: 'Volcanoes', asked: true }
  assert.match(paneNext(course, 'for ten year olds').send, /Volcanoes\. for ten year olds/)
})
