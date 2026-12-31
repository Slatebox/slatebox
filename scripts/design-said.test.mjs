// What people say to a design once it is on the slate, as two reviewers said it: "change it to blue" is never letters inside a
// word, "dinner is at 7" is not the wedding's time, "delete it" with the page selected is the page, and what was left off can be added.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { optionsOf, readPages, wordAt } from '../web/app/imports/api/common/design/pages.mjs'
import { asksChange, readAsk } from '../web/app/imports/api/common/design/say.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { afterOps, takesBeside } from '../web/app/imports/api/common/design/shown.mjs'
import { saidName, sayNames } from '../web/app/imports/api/common/design/said-name.mjs'
import { comesToNothing } from '../web/app/server/exec/design-action.mjs'
import { layoutWords, pageWords } from './design-starters-still.mjs'
import { invitation, story } from './fixtures/design-page.mjs'
import { world } from './fixtures/design-world.mjs'

/** A slate made as the door makes one, on every page of the design. */
async function madeSlate(make, starter, text) {
  const one = wordStarter(await loadStarter(starter), make, startersFit(make, text).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const w = world({ nodes: slate.nodes, host: { pageInView: () => `${one.page}_page`, made: () => ({ make, starter, text }) } })
  return { ...w, one, page: `${one.page}_page`, words: (id) => optionsOf(w.nodes()).filter((o) => o.pageId === id && o.text).map((o) => o.text).join(' | ') }
}
const texts = (nodes) => optionsOf(nodes).map((o) => o.text ?? '')

test('"change it to blue" is a color and "to bold" a style: letters inside words stay', async () => {
  for (const [text, id] of [['change it to blue', 'color'], ['change it to bold', 'textStyle'], ['turn it bold', 'textStyle'], ['change it to a serif font', 'font'], ['change it to all caps', 'textStyle']]) {
    const w = world({ nodes: invitation({ first: true }) }), before = texts(w.nodes())
    const nodes = w.nodes(), pages = readPages(nodes)
    const found = readAsk(text, { pages, page: 'inv', selected: { kind: 'words', ids: ['inv-names'], notes: [w.by('inv-names')], page: pages[0] } })
    assert.equal(found?.id, id, text)
    await w.ask(text, ['inv-names'])
    assert.deepEqual(texts(w.nodes()), before, text)
  }
  const w = world({ nodes: invitation({ first: true }) }), before = texts(w.nodes())
  for (const text of ['change it to blue', 'replace it with something warmer', 'change this to something else', 'change the page to green']) await w.ask(text, ['inv'])
  assert.deepEqual(texts(w.nodes()), before)
  assert.equal((await w.ask('change it to 3 pm', ['inv'])).reply, '2 pm is 3 pm now.')
  assert.deepEqual([wordAt('Everyone is invited', 'it'), wordAt('Is it on?', 'it'), wordAt('', 'it'), wordAt('a', '')], [-1, 3, -1, -1])
  assert.deepEqual(['ana@hill.org', 'write to ana-maria@hill.org', 'ana.org', 'ana-hill.org', 'ana hill.org', 'ana-hill'].map((text) => wordAt(text, 'ana')), [-1, -1, -1, -1, 0, 0])
  for (const end of ['a.b', '@', 'zq']) { const from = performance.now(); wordAt(`${'a-'.repeat(100000)}${end}`, 'a'); assert.ok(performance.now() - from < 1000, `${end}: ${Math.round(performance.now() - from)} ms`) }
})

test('a weekday that says which buns they are is not the date: "Six Sunday, January 24 buns" is never written', async () => {
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(await loadStarter('bunday'), { first: 'post' }).plans) slate = applyPlanToJSON(slate, plan).slate
  const made = () => world({ nodes: structuredClone(slate.nodes), host: { pageInView: () => 'post_page', made: () => ({ make: 'post', starter: 'bunday', text: '' }) } }), all = (w) => texts(w.nodes()).join(' | ')
  const w = made(), { reply } = await w.ask('Change the date to January 24')
  assert.match(all(w), /Six Sunday buns/)
  assert.match(all(w), /January 24/)
  assert.doesNotMatch(all(w), /January 24 buns/)
  assert.match(reply, /January 24/)
  // (another weekday is what the buns are called by)
  const other = made()
  await other.ask('change Sunday to Saturday')
  assert.match(all(other), /Six Saturday buns/)
})
test('words for words change whole words only', async () => {
  const w = world({ nodes: invitation({ first: true }) })
  assert.equal(await w.ask('change turd to Sunday'), null)
  // (a weekday and a date that do not agree are never printed together: the agent hears what the calendar says)
  assert.deepEqual(await w.ask('change Saturday to Sunday'), { send: 'change Saturday to Sunday (June 12, 2027 is a Saturday)' })
  assert.match(w.by('inv-date').text, /^Saturday, June 12/)
  assert.match((await w.ask('change Saturday to Sat')).reply, /“Saturday” is “Sat” now/)
  assert.match(w.by('inv-date').text, /^Sat, June 12/)
})

test('a time goes to what it is the time of, or is asked about', async () => {
  const w = world({ nodes: invitation({ first: true }) }), before = w.by('inv-date').text
  const dinner = await w.ask('dinner is at 7')
  assert.match(dinner.reply, /^The page does not say when dinner is\. Its time is 2 pm, and I left it\. You can say: add “Dinner at 7”, or it starts at 7\.$/)
  assert.equal(w.by('inv-date').text, before)
  assert.match((await w.ask('add “Dinner at 7”')).reply, /^Added “Dinner at 7”/)
  assert.equal((await w.ask('the wedding is at 4')).reply, '2 pm is 4 pm now.')
  const show = world({ nodes: invitation({ first: true }) })
  show.edit('inv-date', { text: 'Doors at 7 pm, show at 8 pm' })
  assert.equal((await show.ask('the show starts at 9')).reply, '8 pm is 9 pm now.')
  assert.equal(show.by('inv-date').text, 'Doors at 7 pm, show at 9 pm')
  assert.equal((await show.ask('doors at 6')).reply, '7 pm is 6 pm now.')
  assert.match((await show.ask('it starts at 5')).reply, /^There are 2 times on the page\. Which one\?/)
  assert.equal(show.by('inv-date').text, 'Doors at 6 pm, show at 9 pm')
})

test('with the page selected "it" is the page: taken out, copied, moved, locked, never a note of those words', async () => {
  const gone = world()
  assert.match((await gone.ask('delete it', ['inv'])).reply, /is gone, with the \d+ things on it\.$/)
  assert.equal(readPages(gone.nodes()).some(({ id }) => id === 'inv'), false)
  assert.match((await gone.talk.undo()).reply, /Back as it was/)
  const copied = world(), had = readPages(copied.nodes()).length
  await copied.ask('copy it', ['inv'])
  assert.equal(readPages(copied.nodes()).length, had + 1)
  const moved = world(), at = moved.by('inv').yPos, line = moved.by('inv-line').yPos
  assert.equal((await moved.ask('move it up a little', ['inv'])).reply, 'Moved the page up.')
  assert.ok(moved.by('inv').yPos < at && Math.abs((at - moved.by('inv').yPos) - (line - moved.by('inv-line').yPos)) < 1, 'what is on it goes with it')
  for (const text of ['lock it', 'lock this page']) {
    const locked = world()
    assert.match((await locked.ask(text, ['inv'])).reply, /^The page and everything on it stay as they are until you unlock it\.$/)
    assert.ok(readPages(locked.nodes())[0].parts.every((o) => o.isLocked))
    assert.equal((await locked.ask('unlock it', ['inv'])).reply, 'Unlocked.')
  }
  assert.match((await world().ask('make it bigger', ['inv'])).reply, /^The page is 5 x 7 in\. Say another size/)
  for (const text of ['try some other fonts', 'another font', 'change the font']) {
    const w = world()
    assert.match((await w.ask(text, ['inv'])).reply, /^Three fonts, beside yours/, text)
    assert.equal(w.state().choice.items.length, 3)
  }
})

test('a page is meant by "the page": never one named "the", and one thing on it is one thing', async () => {
  const one = invitation({ first: true }).filter(({ options: o }) => ['inv', 'inv-names'].includes(o.id))
  assert.match((await world({ nodes: one }).ask('delete the page')).reply, /is gone, with the one thing on it\.$/)
  for (const text of ['delete the page', 'move the page first', 'delete this page', 'move this page to the end']) {
    const found = readAsk(text, { pages: readPages([...invitation({ first: true }), ...story()]), page: 'inv' })
    assert.ok(['removePage', 'pageOrder'].includes(found?.id), text)
    assert.notEqual(found.input.which, 'the', text)
    assert.equal(found.target.page, 'inv', text)
  }
})

test('"paint it blue" is a color, and attention is not a drawing', () => {
  const nodes = invitation({ first: true }), pages = readPages(nodes)
  const ask = (text, selected = null) => readAsk(text, { pages, page: 'inv', selected })?.id ?? null
  const bird = pages[0].parts.find((o) => o.id === 'inv-bird')
  assert.equal(ask('paint it blue', { kind: 'drawing', ids: ['inv-bird'], notes: [bird], page: pages[0] }), 'recolorDrawing')
  assert.equal(ask('paint the bird blue'), 'recolorDrawing')
  assert.equal(ask('paint it blue', { kind: 'page', ids: ['inv'], notes: [pages[0].options], page: pages[0] }), 'colors')
  for (const text of ['draw attention to the date', 'draw people in', 'draw the eye to the names']) assert.notEqual(ask(text), 'draw', text)
  assert.equal(ask('draw a small fox under the names'), 'draw')
})

test('an amount nobody said is some: never a size that is not a number', () => {
  const nodes = invitation({ first: true })
  for (const id of ['textSize', 'resize']) for (const by of ['bigger', 'smaller']) for (const much of [undefined, 'enormous']) {
    const out = runDesignAction(id, { by, much }, { slate: { nodes }, target: { ids: ['inv-names'], page: 'inv' } })
    assert.doesNotMatch(JSON.stringify(out), /NaN|null,"y"|"fontSize":null/, `${id} ${by}`)
    assert.ok(out.ops.every(({ changes }) => Object.values(changes).every((value) => typeof value !== 'number' || Number.isFinite(value))))
  }
  const blue = runDesignAction('color', { color: '#2b62b8' }, { slate: { nodes }, target: { ids: ['inv-names'], page: 'inv' } })
  assert.match(blue.say, /: blue\./)
})

test('what is locked stays: another size and taking the page out are refused, and a locked page never says Done', async () => {
  const lock = (ids) => { const w = world({ nodes: invitation({ first: true }) }); for (const id of ids) w.edit(id, { isLocked: true }); return w }
  for (const text of ['make it A5', 'delete it']) {
    const w = lock(['inv-date']), before = structuredClone(w.nodes())
    assert.match((await w.ask(text, ['inv'])).reply, /is locked/, text)
    assert.deepEqual(w.nodes(), before)
  }
  const some = lock(['inv-names']), was = some.by('inv-names')
  assert.match((await some.ask('put it on dark green', ['inv'])).reply, /What is locked stayed as it was\.$/)
  assert.deepEqual(some.by('inv-names'), was)
  const all = lock(optionsOf(invitation({ first: true })).map(({ id }) => id))
  for (const text of ['make it warmer', 'put it on dark green', 'use our colors']) assert.doesNotMatch((await all.ask(text, ['inv']))?.reply ?? 'locked', /Done|now\.$/, text)
})

test('a teammate\'s words typed while other words waited are left', async () => {
  const w = world({ nodes: invitation({ first: true }) })
  await w.talk.take({ action: { id: 'rewrite', input: { how: 'shorter', takes: [{ name: 'Short', words: [{ id: 'inv-line', text: 'marry' }] }, { name: 'Warm', words: [{ id: 'inv-line', text: 'are getting married' }] }] }, target: { ids: ['inv-line'], page: 'inv' } } }, { turn: 't0', message: 'shorter' })
  w.someone()
  const [{ key }] = w.state().choice.items
  assert.match((await w.talk.pick(key)).reply, /^Somebody changed those words meanwhile\. They say “are to marry” now, so I left them/)
  assert.equal(w.by('inv-line').text, 'are to marry')
})

test('new words are on the story beside an invitation too, in the same step, and the reply says so', async () => {
  const w = await madeSlate('invitation', 'reef-knot', 'Wren and Otis are getting married, June 5, 3 pm, in the orchard')
  const before = structuredClone(w.nodes())
  assert.match(w.words('story_page'), /3 pm/)
  assert.match((await w.ask('it starts at 4 pm')).reply, /^3 pm is 4 pm now\. The .*story.* says so too\.$/i)
  for (const id of ['invitation_page', 'story_page']) assert.ok(/4 pm/.test(w.words(id)) && !/3 pm/.test(w.words(id)), w.words(id))
  assert.match((await w.ask('change orchard to barn')).reply, /says so too\.$/)
  assert.ok(/barn/.test(w.words('story_page')))
  await w.talk.undo()
  assert.ok(/orchard/.test(w.words('story_page')) && /orchard/.test(w.words('invitation_page')))
  // (it was put on the invitation only, at its very edge: a line of the design is on every page of it, as its other lines are)
  assert.match((await w.ask('add “Black tie”')).reply, /^Added “Black tie”\. The story has it too\./)
  assert.ok(/Black tie/.test(w.words('story_page')) && /Black tie/.test(w.words('invitation_page')))
  assert.notDeepEqual(w.nodes(), before)
})

test('"Tell me and I will add it": told, it is on every page, where its designer has room for it', async () => {
  for (const starter of ['reef-knot', 'full-bloom', 'two-brushes', 'quiet-frame', 'big-words']) {
    const w = await madeSlate('invitation', starter, 'Wren and Otis are getting married, June 5, 3 pm, in the orchard')
    assert.doesNotMatch(w.words(w.page), /555/)
    const out = await w.ask('reply to 555 0100 by October 1')
    assert.match(out?.reply ?? 'nothing', /“Reply to 555 0100 by October 1” (?:is on it now|and)/i, starter)
    assert.match(w.words(w.page), /555 0100/, starter)
    const page = readPages(w.nodes()).find(({ id }) => id === w.page)
    for (const o of page.parts) assert.ok(o.xPos >= page.box.x - 60 && o.yPos + o.height <= page.box.y + page.box.height + 60, `${starter} ${o.id}`)
    // the same page as if they had said it all at once
    const whole = await madeSlate('invitation', starter, 'Wren and Otis are getting married, June 5, 3 pm, in the orchard. reply to 555 0100 by October 1')
    assert.deepEqual(w.words(w.page).split(' | ').sort(), whole.words(w.page).split(' | ').sort(), starter)
    assert.match((await w.talk.undo()).reply, /Back as it was/)
    assert.doesNotMatch(w.words(w.page), /555/)
  }
})
test('a design opened with its example words takes theirs when they say them, and words about something else are left alone', async () => {
  const w = await madeSlate('invitation', 'reef-knot', '')
  assert.match((await w.ask('Wren and Otis, June 5, 3 pm, Oak Barn')).reply, /on it now/)
  assert.ok(/Wren/.test(w.words(w.page)) && /Oak Barn/.test(w.words(w.page)) && !/June \|/.test(w.words(w.page)), w.words(w.page))
  const full = await madeSlate('invitation', 'reef-knot', 'Wren and Otis are getting married, June 5, 3 pm')
  for (const text of ['what is the weather', 'schedule a call on Friday at 3', 'plan the seating', 'I love it', 'make a retro for the team', 'is it ready for October 1?', 'vote on Friday']) assert.equal(await full.talk.answer(text, { turn: 'x' }).then((out) => /on it now/.test(out?.reply ?? '')), false, text)
  // a note they have changed is left as they have it
  const mine = await madeSlate('invitation', 'quiet-frame', 'Wren and Otis are getting married, June 5')
  const title = optionsOf(mine.nodes()).find((o) => o.pageId === mine.page && /Wren/.test(o.text ?? ''))
  mine.edit(title.id, { text: 'W + O' })
  await mine.ask('reply to 555 0100')
  assert.equal(optionsOf(mine.nodes()).find(({ id }) => id === title.id).text, 'W + O')
  assert.match(mine.words(mine.page), /555 0100/)
})

test('on a phone what changed is brought into view, once it is on the slate', async () => {
  const phone = world({ host: { phone: () => true } }), desk = world()
  for (const w of [phone, desk]) await w.ask('it starts at three', ['inv'])
  assert.equal(phone.looked.length, 1)
  assert.equal(phone.looked[0].width, 480)
  assert.equal(desk.looked.length, 0)
})

test('ready-made designs stand in when the agent is used up, away or not here, and say which it is', async () => {
  const why = async (error) => (await world({ nodes: [] }).talk.refused(error, 'a wedding invitation for Wren and Otis, June 5', { turn: 't0' }))?.reply ?? null
  assert.match(await why({ error: 'ai-today' }), /^Your agent requests are used up for now\. These are ready-made, and cost nothing\./)
  assert.match(await why({ error: 'guest', details: { allowance: 'used-up' } }), /^Your agent requests are used up/)
  assert.match(await why({ error: 'draft-unavailable' }), /^The agent did not make one just now\./)
  assert.match(await why({ error: 'drafting-off' }), /^The agent is not on for you here/)
  assert.equal(await why({ error: 'guest' }), null, 'a guest asked to save their work is asked that alone')
  assert.equal(await why({ error: 'busy' }), null)
  // a change the agent could not make is not told "by hand" when there is an agent
  assert.equal(await world().talk.refused({ error: 'draft-unavailable' }, 'make it feel like autumn', { turn: 't' }), null)
})

// "A board with the jobs until then." stood on all three flyers (walk of 2026-12-31)
test('ready-made designs hold no line about the board asked for beside them, and the reply names it', async () => {
  const asked = 'Make a flyer for our bakery opening on Saturday, May 8 at 9 am, 12 Mill Street. Everything contains nuts. And a board with the jobs until then'
  for (const planned of [false, true]) {
    const { talk } = world({ nodes: [], host: { planned: () => planned } }), { reply } = await talk.refused({ error: 'draft-unavailable' }, asked, { turn: 't0' }), { items } = talk.state().choice
    assert.equal(items.length, 3)
    for (const { nodes } of items) { const words = optionsOf(nodes).map((o) => o.text ?? '').join(' '); assert.doesNotMatch(words, /board|jobs/i); assert.match(words, /nuts/i) }
    // (what the start page planned makes the board itself)
    assert.equal(/ Not made yet: a board with the jobs until then\. Ask for it after this\. /.test(reply), !planned)
  }
})

test('a short ask about what is there is a change, and a thing to make is not', () => {
  for (const text of ['make it pop', 'fix the layout', 'make it warm', 'try it wider', 'change the font', 'tidy it', 'replace it with something warmer', 'give it some air']) assert.equal(asksChange(text), true, text)
  for (const text of ['make a retro', 'add a note', 'make a poster of it', 'change the project', 'connect the cards', 'Launch checklist', 'make a plan for this', 'move the note left', '', null]) assert.equal(asksChange(text), false, String(text))
})

test('a change an agent names that would change nothing is known as one, so it costs nothing', () => {
  const nodes = invitation({ first: true }), target = { ids: ['inv-names'], page: 'inv' }, names = optionsOf(nodes).find(({ id }) => id === 'inv-names')
  assert.equal(comesToNothing({ id: 'textSize', input: { size: Number(names.fontSize) }, target }, nodes), true)
  assert.equal(comesToNothing({ id: 'font', input: { font: names.fontFamily }, target }, nodes), true)
  assert.equal(comesToNothing({ id: 'textSize', input: { by: 'bigger' }, target }, nodes), false)
  assert.equal(comesToNothing({ id: 'colors', input: { feel: 'warm' }, target: { ids: ['inv'], page: 'inv' } }, nodes), false)
  assert.equal(comesToNothing({ id: 'brand', input: {}, target: { ids: ['inv'], page: 'inv' } }, nodes), false, 'the brand is read on the page')
})

test('a page shown smaller has its words where they land: how far they were moved is made smaller too', () => {
  const nodes = invitation({ first: true }).map((node) => (node.options.id === 'inv-names' ? { ...node, options: { ...node.options, textYAlign: 'bottom', textOffset: { x: 3, y: -60 } } } : node))
  const page = readPages(nodes)[0], [take] = takesBeside(nodes, page, [{ id: 'warm', name: 'Warm', ops: runDesignAction('color', { color: '#aa3322' }, { slate: { nodes }, target: { ids: ['inv-names'], page: 'inv' } }).ops }], { scale: 0.5 })
  const shown = take.nodes.map(({ options }) => options).find((o) => o.text === 'Wren & Otis')
  assert.deepEqual([shown.textOffset, shown.fontSize, shown.height], [{ x: 1.5, y: -30 }, 22, 47], 'and its box keeps the 14 px of room the canvas leaves around words')
  assert.equal(take.small.notes.find(({ text }) => text === 'Wren & Otis').style.textOffset.y, -60, 'the small one is scaled whole')
})
test('a square shown before it is kept has every line at the size it lands at', async () => {
  await pageWords()
  const { said, names } = startersFit('invitation', 'A wedding invitation for June and Rafi, October 16 at five, City Hall')
  assert.ok(names.includes('reef-knot'))
  for (const name of ['reef-knot', 'full-bloom', 'two-brushes']) {
    const made = wordStarter(await loadStarter(name), 'invitation', said)
    const nodes = pagedPlans(made.starter, { first: made.page }).plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: true }).slate, { options: {}, nodes: [], associations: [] }).nodes
    const page = readPages(nodes)[0], { ops } = runDesignAction('size', { page: { unit: 'px', w: 1080, h: 1080 } }, { slate: { nodes }, target: { ids: [page.id], page: page.id } })
    const landed = readPages(afterOps(nodes, ops)).find(({ id }) => id === page.id), [shown] = takesBeside(nodes, page, [{ id: 'a', name: 'Square', ops }], { scale: 0.4 })
    const scale = shown.page.width / landed.box.width
    for (const real of landed.parts.filter((o) => String(o.text ?? '').trim())) {
      const small = shown.nodes.map(({ options }) => options).find((o) => o.id.endsWith(real.id))
      const [a, b] = [layoutWords(real), layoutWords(small)]
      assert.ok(Math.abs(a.scale - b.scale) < 0.02, `${name} “${real.text}”: ${b.scale} shown, ${a.scale} landed`)
      assert.equal(b.lines.length, a.lines.length, `${name} “${real.text}” breaks the same`)
    }
  }
})
test('a line that needs two is broken where it is said, so no last word stands alone', async () => {
  await pageWords()
  const { said } = startersFit('invitation', 'A wedding invitation for Wren and Otis, September 18, in the orchard, reply to 555 0100 by October 1')
  const words = async (name) => wordStarter(await loadStarter(name), 'invitation', said).starter.pages[0].notes.map(({ text }) => text).filter((text) => /^Reply/.test(text))
  assert.deepEqual(await words('reef-knot'), ['Reply to 555 0100\nby October 1'])
  assert.deepEqual(await words('full-bloom'), ['Reply to 555 0100 by October 1'], 'where it fits on one line it is left alone')
})
test('a page and a drawing are said by their name, not as "unnamed"', () => {
  const heard = [], engine = Object.create({ announce: (message) => heard.push(message) })
  engine.selectedNodes = [{ options: { page: {}, pageName: 'Invitation' } }]
  sayNames(engine); sayNames(engine); sayNames(null)
  engine.announce('Node selected: (unnamed)')
  assert.deepEqual(heard, ['Node selected: Invitation, page'], 'once, however many ask for it')
  const by = Object.fromEntries(optionsOf(invitation()).map((o) => [o.id, o]))
  assert.equal(saidName('Node selected: (unnamed)', by.inv), 'Node selected: Invitation, page')
  assert.equal(saidName('Node selected: (unnamed)', by['inv-bird']), 'Node selected: A red bird among apples')
  assert.equal(saidName('Node selected: Wren & Otis', by['inv-names']), 'Node selected: Wren & Otis')
  assert.equal(saidName('Node selected: (unnamed)', { id: 'x' }), 'Node selected: (unnamed)')
})
