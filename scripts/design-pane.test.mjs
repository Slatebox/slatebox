// Designs by talking, whole: a sentence, what is offered, what lands, Undo, the slider and the way back, on a slate that is only
// notes in memory and a server that is a stand-in. The operations are applied by the engine's own code (imports/ui/components/design/talk.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { optionsOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { previewArtwork } from '../web/app/imports/api/common/conversation-preview.mjs'
import { inTheirWords } from '../web/app/imports/ui/components/design/findings.mjs'
import { composePagesDeck, asksForPages } from '../web/app/imports/ui/components/presentations/presentationPages.mjs'
import { placeArt } from '../web/app/imports/api/common/design-art/plan.mjs'
import { world } from './fixtures/design-world.mjs'
import { back, birdSvg, board, invitation, story } from './fixtures/design-page.mjs'

test('an exact change lands at once, as one step, and Undo takes it back', async () => {
  const w = world(), before = structuredClone(w.nodes())
  const out = await w.ask('it starts at three', ['inv'])
  assert.equal(out.reply, '2 pm is 3 pm now.')
  assert.equal(w.by('inv-date').text, 'Saturday, June 12 at 3 pm')
  assert.equal(w.state().last.undo, true)
  assert.equal((await w.talk.undo()).reply, 'Back as it was.')
  assert.deepEqual(w.nodes(), before)
  assert.equal(w.calls.length, 0, 'no agent, no server')
})

test('Undo under a reply never takes back something else', async () => {
  const w = world()
  await w.ask('bigger', ['inv-names'])
  w.mine()
  assert.match((await w.talk.undo()).reply, /has changed since/)
  assert.notEqual(w.by('inv-names').fontSize, 44)
})

test('the slider makes the same change again with another amount, still one step', async () => {
  const w = world(), before = structuredClone(w.nodes())
  await w.ask('crop it closer', ['sto-photo'])
  const { slider } = w.state().last
  assert.deepEqual(slider.label, ['Wider', 'Closer'])
  const tight = w.by('sto-photo').imageCrop.w
  await w.talk.slide(slider.value + 1)
  assert.ok(w.by('sto-photo').imageCrop.w < tight)
  assert.equal((await w.talk.undo()).reply, 'Back as it was.')
  assert.deepEqual(w.nodes(), before)
  await w.ask('bigger', ['inv-names'])
  assert.ok(w.state().last.slider)
  await w.ask('what is the weather', ['inv-names'])
  assert.equal(w.state().last.slider, null, 'it goes with the next message')
})

test('a matter of taste is three beside the page, smaller, and nothing on the slate moves until one is chosen', async () => {
  const w = world(), before = structuredClone(w.nodes())
  const out = await w.ask('try some other colors', ['inv'])
  assert.match(out.reply, /beside yours\. Yours stays as it is until you choose/)
  const { choice } = w.state(), page = readPages(w.nodes())[0]
  assert.equal(choice.items.length, 3)
  assert.deepEqual(w.nodes(), before)
  for (const { page: box, nodes } of choice.items) {
    assert.ok(Math.abs(box.width / page.box.width - 2 / 3) < 0.01)
    for (const o of optionsOf(w.nodes())) assert.ok(o.xPos + o.width <= box.x || o.xPos >= box.x + box.width || o.yPos >= box.y + box.height || o.yPos + o.height <= box.y, `it lies on ${o.id}`)
    assert.ok(nodes.length > 4)
  }
  const drawn = previewArtwork(w.talk.canvas())
  assert.equal(drawn.notes.filter(({ options }) => options.borderStyle === 'dashed').length, 3)
  assert.deepEqual([drawn.caption, ...drawn.notes.filter(({ options }) => String(options.id).startsWith('preview-caption'))].map(({ options }) => options.text).sort(), [...choice.items.map(({ name }) => name), 'Yours'].sort())
  assert.equal(new Set(drawn.notes.map(({ options }) => options.id)).size, drawn.notes.length)

  const second = choice.items[1]
  const picked = await w.ask('the second one', ['inv'])
  assert.match(picked.reply, new RegExp(`^${second.name}\\. Done, and on your slate`))
  assert.notEqual(w.by('inv').backgroundColor, '#f7efe2')
  assert.equal(w.state().choice, null)
  assert.equal(w.talk.others().reply, 'Here are the others again. Yours stays.')
  assert.equal(w.state().choice.items.length, 2)
  assert.equal((await w.ask('no')).reply, 'Gone. Nothing on your slate changed.')
})

test('three more are three others, and a color says which one', async () => {
  const w = world()
  await w.ask('try some other colors', ['inv'])
  const first = w.state().choice.items.map(({ key }) => key)
  await w.ask('three more', ['inv'])
  const next = w.state().choice.items
  assert.ok(next.length && next.every(({ key }) => !first.includes(key)))
  const one = next.find(({ also }) => also.length)
  assert.match((await w.ask(`the ${one.also[0]} one`, ['inv'])).reply, new RegExp(`^${one.name}`))
})

test('"Three more" and "Another one", pressed: they stand under the same words', async () => {
  const w = world()
  await w.ask('try some other colors', ['inv'])
  const { turn } = w.state().choice
  assert.ok(turn)
  await w.talk.more()
  assert.equal(w.state().choice.turn, turn)
})

test('new pages, and what was only named, wait for Keep', async () => {
  const w = world(), before = structuredClone(w.nodes())
  const out = await w.ask('a post, a story and a poster of this', ['inv'])
  assert.match(out.reply, /waits for your Keep/)
  assert.equal(w.state().choice.items.length, 3)
  assert.deepEqual(w.nodes(), before)
  await w.ask('just do it', ['inv'])
  assert.equal(readPages(w.nodes()).length, readPages(before).length + 3)
  assert.equal((await w.talk.undo()).reply, 'Back as it was.')

  const gone = await w.ask('take out the bird')
  assert.match(gone.reply, /take that out\?/)
  assert.ok(w.by('inv-bird'))
  await w.ask('yes')
  assert.equal(w.by('inv-bird'), undefined)
})

test('somebody changed the page while it waited: what lands is worked out on the page as it is', async () => {
  const w = world()
  await w.ask('another font', ['inv-line'])
  w.someone()
  await w.ask('the first one', ['inv-line'])
  assert.equal(w.by('inv-line').text, 'are to marry')
  assert.notEqual(w.by('inv-line').fontFamily, 'Lora')
})

test('the brand: read once, asked for when there is none', async () => {
  assert.match((await world().ask('use our brand', ['inv'])).reply, /I do not have your brand yet/)
  const w = world({ kit: { hasKit: true, style: { background: '#fff8e7', heading: { backgroundColor: '#1b3a5c', foregroundColor: '#ffffff' }, note: { backgroundColor: '#ffd23f', foregroundColor: '#1b3a5c' } } } })
  await w.ask('use our brand', ['inv'])
  assert.equal(w.by('inv').backgroundColor, '#fff8e7')
})

test('what goes outside is a card, and what is not a design is nobody\'s', async () => {
  const w = world()
  const file = await w.ask('download it as a PDF', ['inv'])
  assert.deepEqual(file.attach.intent, { intent: 'design.download', card: 'design-file', args: { page: 'inv', format: 'pdf' } })
  assert.equal((await w.ask('is it ready to print?', ['inv'])).attach.intent.card, 'design-check')
  for (const said of ['cut out the background', 'Remove the background from this photo', 'remove the background of my picture']) assert.match((await w.ask(said, ['sto-photo'])).reply, /not on this Slatebox yet/, said)
  await w.ask('swap it for another', ['sto-photo'])
  assert.deepEqual(w.photos, [{ noteId: 'sto-photo' }])
  for (const text of ['start a retro', 'poster campaign tasks', 'make a flyer for the bake sale']) assert.equal(await w.ask(text, null), null, text)
  assert.deepEqual(await w.ask('friendlier', ['inv-line']), { does: 'rewrite' })
  const look = await w.ask('more formal', ['inv'])
  assert.match(look.send, /^Make an? invitation, 5 x 7 in, more formal\. It says exactly “Wren & Otis”/i)
})

// ---- made by the agent: three to choose from ---------------------------------------------------------------------------

const runTake = (n, name, more = {}) => {
  const nodes = invitation({ id: `d${n}`, x: 4000 + n * 600 }), page = nodes[0].options
  return { n, name, also: [], ours: 'are getting married', left: [], labels: [], canvas: { nodes, links: [], design: { x: page.xPos, y: page.yPos, width: page.width, height: page.height } }, ...more }
}
function kitchen({ finish = false } = {}) {
  const takes = [runTake(1, 'Under the tree'), runTake(2, 'Big letters', { also: ['green'] }), runTake(3, 'Rows from above')]
  let picked = null, after = 0
  return { takes, async call(method, _share, _id, seen) {
    if (method === 'designPick') { picked = arguments[3]; return finish ? 'finish' : 'made' }
    if (method === 'designMore') return { id: 'run2', run: true, title: 'invitation' }
    if (method !== 'designProgress') return null
    if (picked && finish) { after += 1; return after < 2 ? { state: 'running', step: 'finish', n: 3 } : { state: 'made', n: 4, canvas: takes[picked - 1].canvas, labels: [], ours: null, left: [] } }
    return seen >= 3 ? { state: 'choose', step: 'look', n: 3 } : { state: seen >= 2 ? 'choose' : 'running', step: 'draw', n: seen + 1, takes: [takes[seen]] }
  } }
}
const until = async (done) => { for (let i = 0; i < 400; i += 1) { if (done()) return; await new Promise((resolve) => { setTimeout(resolve, 2) }) } assert.fail('it never came') }

test('one that could not be saved says so, and nothing is left hanging over the slate', async () => {
  const server = { ...kitchen(), refuses: true }, w = world({ server }), pages = readPages(w.nodes()).length
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  await until(() => w.state().choice?.phase === 'choose')
  await assert.rejects(w.ask('big letters'), /No room/)
  assert.equal(w.state().choice, null)
  assert.deepEqual([w.looked.length, readPages(w.nodes()).length], [0, pages])
})

test('a design asked for: three side by side as they come, one chosen, the others kept to bring back', async () => {
  const server = kitchen(), w = world({ server })
  const out = await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  assert.match(out.reply, /Here is the first/)
  await until(() => w.state().choice?.phase === 'choose')
  assert.match(w.said.t0, /^Three ways to do it\. Which one\? I added “are getting married”\. The rest is yours\./)
  assert.equal((await w.ask('make the names red')).reply, '“Wren & Otis”: red. That is on “Under the tree”. Use it, or say what else.')
  assert.equal(readPages(w.nodes()).length, 2, 'and nothing of it is on the slate')
  const pages = readPages(w.nodes()).length, waiting = []
  const choose = w.host.choose
  w.host.choose = (id) => { waiting.push(Boolean(w.state().choice)); choose(id) }
  const kept = await w.ask('big letters')
  assert.deepEqual(waiting, [true], 'the one that came is selected before the choice goes, so the pane never falls back to its starters in between')
  assert.match(kept.reply, /^Done, and on your slate\. “are getting married” is mine/)
  assert.deepEqual(w.calls.find(([name]) => name === 'keep'), ['keep', 'run1', 2])
  assert.deepEqual([w.atKeep[0]?.phase, w.atKeep[0]?.items.map(({ n }) => n)], ['finishing', [2]], 'the one chosen is in sight until it is on the slate')
  assert.equal(w.state().choice, null)
  assert.equal(readPages(w.nodes()).length, pages + 1)
  assert.equal(w.looked.length, 1)
  assert.deepEqual(w.chosen, w.state().last.ids, 'the one that came is what is spoken about next')
  w.talk.others()
  assert.deepEqual(w.state().choice.items.map(({ name }) => name), ['Under the tree', 'Rows from above'])
  w.talk.close()
})

// "A flyer and a board with the jobs until then" on an open slate: the flyers alone, and the board by itself after the one that is used.
const PAIR = 'Make a flyer for our bakery opening on Saturday, May 8 at 9 am. And a board with the jobs until then'
async function pairKitchen(host = {}) {
  const { besideOf } = await import('../web/app/imports/api/common/make/pair.mjs'), { notMadeYet } = await import('../web/app/imports/api/common/chat-words.mjs')
  const server = kitchen(), boards = [], part = besideOf(PAIR).part
  for (const take of server.takes) take.say = notMadeYet(part, 'en')
  const w = world({ server, host: { board: (...asked) => { boards.push(asked) }, ...host } })
  await w.talk.take({ run: true, id: 'run1', title: 'flyer' }, { turn: 't0', message: PAIR })
  await until(() => w.state().choice?.phase === 'choose')
  return { w, boards, part }
}
test('a board asked for with a design: named while they choose, asked for once as one of them is used, with all they said', async () => {
  const { w, boards, part } = await pairKitchen()
  assert.match(w.said.t0, /Next, once one is on your slate: a board with the jobs until then\./)
  assert.doesNotMatch(w.said.t0, /Not made yet|Ask for it after this/)
  assert.deepEqual(boards, [], 'nothing is made before a design is there')
  const kept = await w.ask('big letters')
  assert.deepEqual(boards, [[part, PAIR]])
  assert.match(kept.reply, /^Done, and on your slate\..* Next: a board with the jobs until then\.$/)
  assert.doesNotMatch(kept.reply, /once one is|Not made yet/)
  // another of them is used as well: there is no second board
  w.talk.others()
  const other = await w.ask('under the tree')
  assert.match(other.reply, /^Done, and on your slate\./)
  assert.doesNotMatch(other.reply, /Next|Not made yet/)
  assert.equal(boards.length, 1)
  w.talk.close()
})
test('the board stays named as not made where this page cannot make it, and the start page makes its own', async () => {
  const none = await pairKitchen({ board: null })
  assert.match(none.w.said.t0, /Not made yet: a board with the jobs until then/)
  assert.match((await none.w.ask('big letters')).reply, /Not made yet: a board with the jobs until then/)
  none.w.talk.close()
  const gone = await pairKitchen()
  gone.w.host.board = null
  assert.match((await gone.w.ask('big letters')).reply, /Not made yet: a board with the jobs until then/)
  assert.deepEqual(gone.boards, [])
  gone.w.talk.close()
  const planned = await pairKitchen({ planned: () => true })
  await planned.w.ask('big letters')
  assert.deepEqual(planned.boards, [])
  planned.w.talk.close()
})
test('a design that could not be saved brings no board', async () => {
  const { w, boards } = await pairKitchen({ keep: async () => { throw new Error('No room') } })
  await assert.rejects(w.ask('big letters'))
  assert.deepEqual(boards, [])
})

test('three takes say once what is still to fill in, and the one that is kept has a way to each of them', async () => {
  const server = kitchen()
  for (const [i, take] of server.takes.entries()) {
    take.say = `Lighter words are still yours to fill in: the day${i ? ' and the time' : ''}.`
    const [one, two] = optionsOf(take.canvas.nodes).filter((o) => o.text && !o.page)
    Object.assign(one, { slot: 'words', text: 'Day and date' })
    Object.assign(two, { slot: 'words', text: '0.00' })
  }
  const w = world({ server })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  await until(() => w.state().choice?.phase === 'choose')
  assert.equal(w.said.t0.match(/Lighter words/g).length, 1)
  assert.match(w.said.t0, /the day and the time\.$/)
  await w.ask('big letters')
  const { fill } = w.state().last
  assert.deepEqual(fill.map(({ label }) => label), ['Day and date'], 'a price of 0.00 is no name for a button')
  assert.equal(w.by(fill[0].id).text, 'Day and date')
  w.talk.close()
})

test('a phone closes Ask Slatebox as a design is kept: opened again, its Undo and the others are there', async () => {
  const memory = { last: null }, server = kitchen(), w = world({ server, host: { memory } })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  await until(() => w.state().choice?.phase === 'choose')
  let woken = 0
  memory.wake = () => { woken += 1 }
  const kept = w.ask('big letters')
  w.talk.close() // before the step is written down
  const shown = w.seen.length
  await kept
  assert.equal(w.seen.length, shown, 'the closed one draws nothing more')
  assert.ok(woken > 0 && memory.last.undo, 'the open one is told')
  const again = world({ server, nodes: w.nodes(), host: { memory, mark: () => memory.last?.at } })
  again.talk.recall()
  assert.deepEqual([again.seen.at(-1).last.turn, again.seen.at(-1).last.undo], ['t1', true])
  assert.equal(again.talk.others().reply, 'Here are the others again. Yours stays.')
  assert.deepEqual(again.state().choice.items.map(({ name }) => name), ['Under the tree', 'Rows from above'])
  again.talk.close()
})

test('"the second one, in green": chosen, finished, and then the rest of the sentence', async () => {
  const server = kitchen({ finish: true })
  const w = world({ server })
  server.takes.push({ ...server.takes[1], n: 4 })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  await until(() => w.state().choice?.phase === 'choose')
  const out = await w.ask('the second one, in green')
  assert.match(out.reply, /Big letters it is\. I am finishing it now/)
  await until(() => w.state().last)
  await until(() => /^Done/.test(w.said.t1 ?? ''))
  assert.deepEqual(w.calls.find(([name]) => name === 'keep'), ['keep', 'run1', 4])
  assert.notEqual(w.by('d2').backgroundColor, '#f7efe2')
  w.talk.close()
})

// (a fact is true of all three, a look is about the marked one: seen on them at once, and done again on the one that lands)
test('what is said while the agent\'s three wait is done on them, and on the one they choose when it lands', async () => {
  for (const finish of [false, true]) {
    const server = kitchen({ finish }), w = world({ server, nodes: board() }), before = structuredClone(w.nodes()), wordsOn = () => readPages(w.nodes()).flatMap(({ parts }) => parts.map((o) => String(o.text ?? '')))
    server.takes.push({ ...server.takes[1], n: 4 })
    await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
    await until(() => w.state().choice?.phase === 'choose')
    assert.equal((await w.ask('3 pm')).reply, '2 pm is 3 pm now. All three have it. Which one?')
    assert.equal((await w.ask('add Black tie')).reply, 'Added “Black tie”. All three have it. Which one?')
    assert.equal((await w.ask('add No gifts')).reply, 'Added “No gifts”. All three have it. Which one?')
    assert.equal((await w.ask('undo')).reply, '“add No gifts” is off again. Which one?')
    assert.equal((await w.ask('make it warmer')).reply, 'Done. That is on “Under the tree”. Use it, or say what else.')
    // nothing of it is on the slate, and the three are still there to choose from
    assert.deepEqual(w.nodes(), before)
    assert.equal(w.state().choice.items.length, 3)
    // what is no change of a design goes on as it did
    // ... but nothing else is started over them
    assert.match((await w.ask('make a retro for our sprint')).reply, /^One thing at a time, so nothing changed\. The three still wait: say “you choose”/)
    assert.equal(await w.ask('what time is it?'), null)
    const kept = await w.ask('big letters'), turn = 't8'
    if (finish) { assert.match(kept.reply, /I am finishing it now/); await until(() => /^Done/.test(w.said[turn] ?? '')) }
    const told = finish ? w.said[turn] : kept.reply
    assert.equal(told, `Done, and on your slate.${finish ? '' : ' “are getting married” is mine. The rest is yours.'} 2 pm is 3 pm now. Added “Black tie”.`)
    assert.ok(!wordsOn().some((text) => /No gifts/.test(text)) && wordsOn().some((text) => /3 pm/.test(text)) && wordsOn().some((text) => /Black tie/.test(text)), wordsOn().join(' | '))
    assert.equal(w.talk.others().reply, 'Here are the others again. Yours stays.')
    w.talk.close()
  }
})

test('a place an agent wrote, "In the orchard" or "The orchard", is the place when they say another', async () => {
  for (const place of ['In the orchard', 'The orchard', 'At the lake house']) {
    const w = world({ nodes: invitation({ first: true }).map((node) => (node.options.id === 'inv-place' ? { ...node, options: { ...node.options, text: place } } : node)) })
    assert.equal((await w.ask("it's at The Mill", ['inv'])).reply, `“${place}” is “The Mill” now.`)
    assert.equal(w.by('inv-place').text, 'The Mill')
  }
  // the biggest words are what it is about, wherever they are
  const w = world({ nodes: invitation({ first: true }).map((node) => (node.options.id === 'inv-names' ? { ...node, options: { ...node.options, text: 'At the zoo' } } : node)) })
  await w.ask("it's at The Mill", ['inv'])
  assert.equal(w.by('inv-names').text, 'At the zoo')
})

test('nobody to make one: finished designs in their words, and by hand', async () => {
  const w = world({ nodes: [...board()] }), before = structuredClone(w.nodes())
  const refusal = { error: 'drafting-off' }
  const out = await w.talk.refused(refusal, 'a birthday invitation for Mina, turning six, on Saturday at 2', { turn: 't0' })
  assert.match(out.reply, /^The agent is not on for you here, so these are ready-made\. Change anything by hand\./)
  const { items } = w.state().choice
  assert.ok(items.length >= 1 && items.length <= 3 && items.every(({ nodes, small }) => nodes.length > 2 && small.notes.length > 2))
  await w.talk.pick(items[0].key)
  assert.equal(readPages(w.nodes()).length, 1)
  assert.deepEqual(optionsOf(w.nodes()).filter(({ id }) => ['n1', 'n2'].includes(id)), optionsOf(before))
  assert.ok(optionsOf(w.nodes()).some((o) => /Mina/.test(o.text ?? '')))
  assert.equal(await w.talk.refused({ error: 'guest' }, 'a poster for the fair', { turn: 't1' }), null, 'a guest is asked to save as before')
  assert.equal(await w.talk.refused(refusal, 'draw a flow of our checkout', { turn: 't1' }), null)
  // with a page selected: a change to it is told how by hand, a board asked for beside it is not
  const paged = world()
  await paged.ask('make it warmer', ['inv'])
  assert.match((await paged.talk.refused(refusal, 'make it feel like autumn', { turn: 't2' })).reply, /not on for you here\. By hand: Size/)
  assert.equal(await paged.talk.refused(refusal, 'make a retro board for our sprint', { turn: 't3' }), null)
  // a kind with finished pages and no drawn starter: the pages, and a press puts what they wrote on one
  for (const [words, family, called] of [['make me a resume:\nMina Park\nNurse\n\nExperience\nNurse, City Hospital\n2019 - Present', 'resume', 'resumes'], ['make a newsletter for our church', 'news', 'newsletters']]) {
    const { reply, attach } = await world({ nodes: [] }).talk.refused(refusal, words, { turn: 't4' })
    assert.equal(reply, `The agent is not on for you here, so these are ready-made. Press one of the ${called} to put it on this slate with your own words on it.`)
    assert.deepEqual([attach.type, attach.intent.card, attach.intent.args], ['intent', 'ready', { family, words }])
  }
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/chat-cards/ReadyCard.jsx', import.meta.url), 'utf8'), /putReady\(\{ shareId, name, make, words: intent\?\.args\?\.words \?\? '' \}\)/)
})

test('a picture found by words goes into the photo it was asked for, else the page\'s empty place for one, else beside', async () => {
  const w = world(), args = async (...said) => (await w.ask(...said)).attach.intent.args
  assert.deepEqual(await args('find a photo of the sea', ['sto-photo']), { query: 'the sea', note: 'sto-photo' })
  assert.deepEqual(await args('find a photo of the sea', ['inv']), { query: 'the sea' }, 'no place for one on the invitation')
  const empty = world({ nodes: story().map((node) => (node.options.id === 'sto-photo' ? { options: { ...node.options, image: '' } } : node)) })
  assert.deepEqual((await empty.ask('find a photo of the sea', ['sto-title'])).attach.intent.args, { query: 'the sea', note: 'sto-photo' })
})

// ---- found by looking at every picture (2026-12-23) ------------------------------------------------------------------------

test('what waited for Keep and was kept whole has no others to bring back', async () => {
  const w = world()
  await w.ask('a post, a story and a poster of this', ['inv'])
  await w.ask('do it', ['inv'])
  assert.equal(w.state().last.others, null)
})

test('a slate nobody named is called what was made on it is for', async () => {
  const server = kitchen(), w = world({ server })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'A wedding invitation for Wren and Otis, September 18' })
  await until(() => w.state().choice?.phase === 'choose')
  await w.ask('the second one')
  await until(() => w.called.length)
  assert.deepEqual(w.called, ['Wren and Otis, invitation'])
})

test('other words are offered as words, to be read', async () => {
  const w = world(), line = w.by('inv-line')
  await w.talk.take({ action: { id: 'rewrite', target: { ids: [line.id], page: 'inv' }, input: { how: 'shorter', takes: [{ name: 'Short', words: [{ id: line.id, text: 'say yes' }] }, { name: 'Warm', words: [{ id: line.id, text: 'are getting married, with love' }] }] } } }, { turn: 't0', message: 'shorter' })
  assert.deepEqual(w.state().choice.items.map(({ words }) => words), [['say yes'], ['are getting married, with love']])
})

/** What the server answers for a drawing asked for on a page. */
const drawnFor = (nodes, titles, picked = 'c1') => {
  const candidates = titles.map((title, i) => ({ candidateId: `c${i + 1}`, title, svg: birdSvg, width: 100, height: 80 }))
  return { id: 'draw1', drawing: { change: false, picked, candidates, on: { pageId: 'inv', placed: candidates.map((one) => ({ candidateId: one.candidateId, operations: placeArt(nodes, one, { pageId: 'inv' }).plan.operations })) } } }
}
test('a drawing for a page is shown on that page beside it, changed in words, and kept as a step to undo', async () => {
  const pages = invitation({ first: true }), kept = []
  const server = { takes: [{ n: null, canvas: { nodes: [] } }], call(method, ...args) {
    if (method === 'redraw') return drawnFor(pages, ['Two chairs', 'Two blue chairs'], 'c2')
    kept.push([method, ...args])
    return null
  } }
  const w = world({ nodes: pages, server }), before = structuredClone(w.nodes())
  const out = await w.talk.take(drawnFor(pages, ['Two chairs']), { turn: 't0', message: 'draw two chairs' })
  assert.match(out.reply, /^Here it is, on your page, beside yours/)
  const [one] = w.state().choice.items
  assert.equal(one.nodes.length, pages.length + 1, 'the whole page, with the drawing on it')
  assert.deepEqual(w.nodes(), before)
  assert.match((await w.ask('make them blue', ['inv'])).reply, /^Here they are/)
  assert.deepEqual(w.calls.at(-1), ['canvasConversation.redraw', 's1', 'draw1', 'make them blue'])
  assert.equal((await w.ask('the first one', ['inv'])).reply, 'Two chairs. Done, and on your page.')
  assert.deepEqual(kept, [['pickDrawing', 's1', 'draw1', 'c1']])
  assert.deepEqual(w.calls.find(([name]) => name === 'keep'), ['keep', 'draw1', null])
  assert.equal(w.state().choice, null)
})
test('"make the names bigger" is about the page, also while a drawing waits; "never mind" puts it away', async () => {
  const pages = invitation({ first: true }), w = world({ nodes: pages, server: { call: () => assert.fail('nothing is drawn') } })
  await w.talk.take(drawnFor(pages, ['Two chairs']), { turn: 't0', message: 'draw two chairs' })
  const was = w.by('inv-names').fontSize
  await w.ask('make the names bigger', ['inv'])
  assert.ok(w.by('inv-names').fontSize > was)
  await w.talk.take(drawnFor(w.nodes(), ['Two chairs']), { turn: 't0', message: 'draw two chairs' })
  assert.equal((await w.ask('never mind')).reply, 'Gone. Nothing on your slate changed.')
})
test('a drawing that lies over words on a full page leaves them in front', () => {
  const full = [...invitation({ first: true }), { options: { id: 'inv-menu', text: 'Dinner, dancing, breakfast', pageId: 'inv', xPos: 130, yPos: 120, width: 420, height: 620, backgroundColor: 'transparent' } }]
  const { plan } = placeArt(full, { svg: birdSvg, title: 'A bird', width: 300, height: 600 }, { pageId: 'inv' })
  const drawn = plan.operations.find(({ kind }) => kind === 'add_nodes')
  const front = plan.operations.find(({ changes }) => changes?.order === 'front')
  assert.ok(drawn)
  assert.ok(front.target.ids.includes('inv-menu'))
})

test('the pages as slides: one for each, in their order, by rule', async () => {
  const w = world(), said = await w.ask('show the pages as slides', ['inv'])
  assert.equal(asksForPages(said.attach.match.params.brief), true)
  assert.equal(asksForPages('make it playful'), false)
  const nodes = [...invitation({ first: true, set: 'set' }), ...back(), ...board()], deck = composePagesDeck({ nodes }), pages = readPages(nodes)
  assert.ok(deck.steps.length > 1)
  for (const step of deck.steps) assert.ok(pages.some(({ box }) => box.x === step.box.x && box.y === step.box.y))
  assert.ok(deck.steps.every(({ nodeIds }) => !nodeIds.includes('n1')), 'the board beside them is no slide')
  assert.equal(composePagesDeck({ nodes: board() }), null)
})

test('what is wrong is said in the words on the page', () => {
  const by = new Map([['a', { partName: 'Second', text: '& Otis' }], ['b', { partName: 'Ropes', text: '' }]])
  const names = (id) => `“${by.get(id).text}”`
  assert.equal(inTheirWords({ message: 'A picture covers part of Second.', noteIds: ['a', 'x'] }, by, names), 'A picture covers part of “& Otis”.')
  assert.equal(inTheirWords({ message: 'Ropes covers part of Second.', noteIds: ['a', 'b'] }, by, names), 'Ropes covers part of “& Otis”.')
})

test('a turn about a design is still one when the conversation is read back, or its Undo and the others have no place', async () => {
  const source = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const read = source.slice(source.indexOf('.map(({id,message,sent,reply,attach,'), source.indexOf('.slice(-6) : []'))
  const kinds = new Set([...read.matchAll(/attach\?\.type==='(\w+)'/g)].map(([, kind]) => kind))
  for (const kind of ['design', 'catalog', 'feedback', 'intent', 'card']) assert.ok(kinds.has(kind), kind)
})
