// "Make a post, a story and an 18 x 24 poster of this too" (2026-12-28): the same design in other sizes, by words, as the page
// bar's button makes one. Before, that sentence was nobody's, and an agent drew three plain pages beside the design.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { cleanRequest } from '../web/app/imports/api/common/chat-intents/words.mjs'
import { runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { optionsOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { readAsk } from '../web/app/imports/api/common/design/say.mjs'
import { oneSize, sizesSaid } from '../web/app/imports/api/common/design/sizes-said.mjs'
import { PALETTES } from '../web/app/imports/api/common/design/palettes.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { createDesignActions } from '../web/app/server/exec/design-action.mjs'
import { drawnAs, placeFaults } from './design-resized.mjs'
import { pageWords } from './design-starters-still.mjs'
import { wordFaults } from './make-pages.mjs'
import { board, invitation, story } from './fixtures/design-page.mjs'
import { world } from './fixtures/design-world.mjs'

const LETTER = { size: { unit: 'in', w: 8.5, h: 11 } }, A5 = { size: { unit: 'mm', w: 148, h: 210 } }
const read = (text, page = LETTER) => sizesSaid(cleanRequest(text), page), brief = (found) => found && [...found.sizes.map(({ as, said }) => `${as}, ${said}`), ...(found.unknown ? [`? ${found.unknown}`] : [])]
const OPEN_DAY = 'Open day, Alder & Finch Furniture, Thursday October 8, four to eight, Dock 3, 22 Canal Street, tell us by October 1 555 0154'
/** A slate as "What should we make?" makes one, and the talk over it. */
async function made(make, text) {
  const { names, said } = startersFit(make, text), one = wordStarter(await loadStarter(names[0]), make, said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const w = world({ nodes: slate.nodes, host: { pageInView: () => `${one.page}_page`, made: () => ({ make, starter: names[0], text }) } }), pages = () => readPages(w.nodes())
  return { ...w, pages, names: () => pages().map(({ name }) => name), first: () => pages().find(({ id }) => id === `${one.page}_page`) }
}
const words = (page) => page.parts.map(({ text }) => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).sort()

test('sizes as people say them, two or more in one sentence and in any order', () => {
  for (const [text, ...is] of [
    ['Make a post, a story and an 18 x 24 poster of this too', 'a post, 1080 x 1350 px', 'a story, 1080 x 1920 px', 'an 18 x 24 poster, 18 x 24 in'],
    ['I need this as a story, a post and an A3', 'a story, 1080 x 1920 px', 'a post, 1080 x 1350 px', 'an A3, 297 x 420 mm'],
    ['18x24 poster, story and post', 'an 18 x 24 poster, 18 x 24 in', 'a story, 1080 x 1920 px', 'a post, 1080 x 1350 px'],
    ['a poster, 18 x 24, of this', 'an 18 x 24 poster, 18 x 24 in'],
    ['give me a reel cover and a business card of it', 'a reel cover, 1080 x 1920 px', 'a business card, 3.5 x 2 in'],
    ['Can you make this for Instagram and LinkedIn?', 'an Instagram post, 1080 x 1350 px', 'a LinkedIn post, 1200 x 627 px'],
    ['also for Instagram, Facebook and LinkedIn', 'a post for Instagram and Facebook, 1080 x 1350 px', 'a LinkedIn post, 1200 x 627 px'],
    ['a poster in A3 of this', 'an A3 poster, 297 x 420 mm'], ['a story too', 'a story, 1080 x 1920 px'], ['make a story and a post', 'a story, 1080 x 1920 px', 'a post, 1080 x 1350 px'],
    ['a 1080 x 1350 px and a 1200 x 627 px of this', 'a 1080 x 1350 px, 1080 x 1350 px', 'a 1200 x 627 px, 1200 x 627 px'],
    ['a landscape A4 and a story of this', 'an A4, 297 x 210 mm', 'a story, 1080 x 1920 px'],
    ['all the usual sizes', 'a post, 1080 x 1350 px', 'a story, 1080 x 1920 px', 'a square, 1080 x 1080 px', 'a poster, 18 x 24 in'],
  ]) assert.deepEqual(brief(read(text)), is, text)
  // (a page in millimeters is somebody's who prints on A4 and hands out European cards)
  assert.deepEqual(brief(read('all the usual sizes', A5)).slice(3, 4), ['an A4, 210 x 297 mm'])
  assert.deepEqual(brief(read('a business card of this', A5)), ['a business card, 85 x 55 mm'])
})

test('in German and in Spanish', () => {
  const POST = 'a post, 1080 x 1350 px', STORY = 'a story, 1080 x 1920 px'
  for (const [text, ...is] of [
    ['mach daraus auch einen Post und eine Story', POST, STORY], ['kannst du daraus einen Post und eine Story machen?', POST, STORY],
    ['Mach bitte auch eine Story, einen Post und ein A3-Plakat davon', STORY, POST, 'an A3 poster, 297 x 420 mm'], ['Ich brauche das auch als Story und als Post', STORY, POST],
    ['auch für Instagram und LinkedIn', 'an Instagram post, 1080 x 1350 px', 'a LinkedIn post, 1200 x 627 px'],
    ['haz también una historia y un póster de esto', STORY, 'a poster, 18 x 24 in'], ['Haz una publicación, una historia y un cartel A3 de esto', POST, STORY, 'an A3 poster, 297 x 420 mm'],
    ['conviértelo en una historia y un post', STORY, POST], ['lo necesito para Instagram y LinkedIn', 'an Instagram post, 1080 x 1350 px', 'a LinkedIn post, 1200 x 627 px'],
  ]) assert.deepEqual(brief(read(text)), is, text)
  for (const text of ['in allen üblichen Größen', 'todos los tamaños habituales']) assert.equal(read(text)?.sizes.length, 4, text)
})

test('what is no wish for other sizes stays what it was', () => {
  for (const text of ['make it A5', 'make it a story', 'make it square', 'make it landscape', 'change it to 1080 x 1920 px', 'make a poster', 'Instagram', 'make a flyer for our bake sale and a poster for the fair', 'a poster and a plan for the launch',
    'make a menu and a ticket', 'add a story and a post it note', 'a copy of this', 'a presentation and a video of this', 'make a summary of this', 'the story and the post are too dark', 'make the poster and the story green', 'compare the story and the post',
    'delete the story and the post', 'in Spanish', 'in red and blue', 'for Sam and Mia', 'for Friday and Saturday', 'make it red and bigger', 'it starts at 5 and ends at 7', 'post this to Slack and Teams', 'epics and stories for the ticket system', 'cards for each interview', 'all the tasks', 'as a story map', 'make it 30% off and bigger'])
    assert.equal(read(text), null, text)
  // ... and the page itself still takes a size of its own
  const pages = readPages(invitation({ first: true }))
  assert.equal(readAsk('make it a story', { pages, page: 'inv', selected: null })?.id, 'size')
})

test('the sentence does what the button does: the same design for each size, one Keep, one step to undo', async () => {
  const w = await made('flyer', OPEN_DAY), was = w.names(), before = JSON.stringify(w.nodes()), from = w.first()
  const { reply } = await w.ask('Make a post, a story and an 18 x 24 poster of this too')
  assert.equal(reply, 'A post and a story of “Open day”, beside yours. There is an 18 x 24 poster of it already, so I left that. The first page stays as it is. It waits for your Keep.')
  assert.equal(JSON.stringify(w.nodes()), before, 'nothing is on the slate before Keep')
  assert.deepEqual(w.state().choice.items.map(({ name }) => name), ['Post', 'Story'])
  await w.ask('yes')
  assert.deepEqual(w.names(), [...was, 'Post', 'Story'])
  const fresh = w.pages().filter(({ name }) => ['Post', 'Story'].includes(name))
  for (const page of fresh) { assert.deepEqual(words(page), words(from), page.name); assert.equal(page.options.backgroundColor, from.options.backgroundColor); assert.equal(page.set, from.set ?? from.id) }
  // (each as the button makes it, note for note)
  const button = runDesignAction('sizes', { sizes: [{ kind: 'story', name: 'Story', width: 1080, height: 1920, said: '1080 x 1920 px' }] }, { slate: { nodes: JSON.parse(before) }, pages: readPages(JSON.parse(before)), target: { ids: [from.id], page: from.id } })
  const pressed = readPages(applyPlanToJSON({ options: {}, nodes: JSON.parse(before) }, { message: 'Story', operations: button.ops }).slate.nodes).find(({ name }) => name === 'Story'), told = fresh.find(({ name }) => name === 'Story')
  const placed = (page) => page.parts.map((o) => [o.partName, o.text, o.fontSize, Math.round(o.width), Math.round(o.yPos - page.box.y)])
  assert.deepEqual(placed(told), placed(pressed))
  await w.ask('undo that')
  assert.deepEqual(w.names(), was)
  assert.equal((await w.ask('an 18 x 24 poster too')).reply.startsWith('There is an 18 x 24 poster of it already'), true)
})

test('five subjects by five mixes: every size once, every word on its page', async () => {
  await pageWords()
  for (const [make, text] of [['flyer', OPEN_DAY], ['invitation', 'Wren and Otis, wedding, September 18, 6 to 8 pm, in the orchard, reply to 555 0142 by May 1'], ['poster', 'Science fair, Thursday February 11, 6 to 8 pm, Maple Hill School gym'], ['menu', 'Rosie: soup 9, bread 4, lamb 22'], ['post', 'We open Saturday, March 6, at 9 am, Fern Cafe']])
    for (const mix of ['Make a post, a story and an 18 x 24 poster of this too', 'also for Instagram and LinkedIn', 'make this into a reel cover, a business card and an A3', 'all the usual sizes', 'mach daraus auch ein Banner, eine Postkarte und ein quadratisches Bild']) {
      const w = await made(make, text), had = new Set(w.pages().map(({ id }) => id)), from = w.first()
      assert.match((await w.ask(mix)).reply, /waits for your Keep/, `${make}: ${mix}`)
      await w.ask('keep it')
      const pages = w.pages(), fresh = pages.filter(({ id }) => !had.has(id)), sizes = pages.map(({ box }) => `${Math.round(box.width)} ${Math.round(box.height)}`)
      assert.ok(fresh.length, mix)
      assert.equal(new Set(sizes).size, sizes.length, `${make}: ${mix}: a size stands there twice`)
      for (const page of fresh) { assert.deepEqual(words(page), words(from)); assert.deepEqual(placeFaults(from, page, wordFaults(drawnAs(w.nodes(), page))), [], `${make}, ${mix}, ${page.name}`) }
    }
})

test('a size nobody knows is asked for once, and the answer makes all of them', async () => {
  const w = await made('flyer', OPEN_DAY), was = w.names()
  assert.equal((await w.ask('a banner and a tote bag of this')).reply, 'How big is a tote bag? Say its size, like 5 x 7 in, and I make it with the rest.')
  assert.match((await w.ask('15 x 16 in')).reply, /^A banner and a tote bag of “Open day”, beside yours\./)
  await w.ask('ja')
  assert.deepEqual(w.names(), [...was, 'Banner', 'Tote bag'])
  await w.ask('a banner and a zeppelin of this')
  assert.equal((await w.ask('never mind')).reply, 'All right. Nothing changed.')
  assert.equal(oneSize('about 10 by 20 cm').said, '100 x 200 mm')
})

test('with a design selected among several, the sizes are of that one', async () => {
  const w = world({ nodes: [...invitation({ first: true }), ...board(), ...story()] })
  const { reply } = await w.ask('a square and a banner of this', ['sto'])
  assert.match(reply, /waits for your Keep/)
  await w.ask('yes')
  const pages = readPages(w.nodes()), square = pages.find(({ name }) => name === 'Square')
  assert.deepEqual(words(square), words(pages.find(({ id }) => id === 'sto')))
  assert.equal(optionsOf(w.nodes()).filter(({ page }) => page).length, pages.length)
})

test('three things in one sentence: the changes first, then the story of the page as it is by then, one Keep and one undo', async () => {
  const w = await made('flyer', OPEN_DAY), was = w.names(), before = JSON.stringify(w.nodes())
  const { reply } = await w.ask('make it green, move it to October 9 and give me a story')
  assert.match(reply, /^Green now\..*October 8 is October 9 now\..*A story of “Open day”, beside yours\..*waits for your Keep\.$/)
  assert.equal(JSON.stringify(w.nodes()), before)
  await w.ask('keep it')
  assert.deepEqual(w.names(), [...was, 'Story'])
  const now = w.pages().find(({ name }) => name === 'Story')
  assert.ok(words(now).some((text) => /October 9/.test(text)))
  assert.equal(now.options.backgroundColor, w.first().options.backgroundColor)
  await w.ask('undo that')
  assert.deepEqual(w.names(), was)
  assert.ok(w.pages().every((page) => !words(page).some((text) => /October 9/.test(text))))
})

test('a sentence only the agent can read comes back as the same action, never as drawn pages', () => {
  const nodes = invitation({ first: true }), actions = createDesignActions({ board: { nodes }, pageId: 'inv' })
  assert.match(actions.place.how, /sizes \(/)
  const found = actions.read({ id: 'sizes', target: ['inv'], input: { sizes: ['story', '18 x 24 in poster', 'LinkedIn post'] } })
  assert.deepEqual([found.id, found.input.sizes.map(({ name }) => name), found.target.page], ['sizes', ['Story', 'Poster', 'LinkedIn post'], 'inv'])
  assert.equal(actions.read({ id: 'sizes', target: ['inv'], input: { sizes: ['story', 'huge'] } }), null)
  assert.equal(actions.read({ id: 'sizes', target: ['inv'], input: {} }), null)
})

test('what else a sentence asks for is never printed on the page', async () => {
  const w = await made('flyer', OPEN_DAY), before = JSON.stringify(w.nodes())
  assert.equal(await w.ask('change Open day to Open house, make it blue and bigger'), null, 'the agent reads it')
  assert.equal(JSON.stringify(w.nodes()), before)
  // (words that only hold a comma or an "and" are still words)
  assert.match((await w.ask('change Open day to Open house, all day')).reply, /“Open day” is “Open house, all day” now/)
})

test('a palette by the name on its button, and a place that is never printed', async () => {
  const pages = readPages(invitation({ first: true })), said = (text) => readAsk(text, { pages, page: 'inv', selected: null })
  for (const { id, name } of PALETTES) for (const text of [`use the ${name.toLowerCase()} colors`, `${name} colors`, `try the ${name} palette`]) assert.deepEqual([said(text)?.id, said(text)?.input], ['colors', { palette: id }], text)
  const w = await made('flyer', OPEN_DAY)
  // (a place on the page names no page: the design's other sizes have the words too)
  assert.match((await w.ask('add free parking at the bottom')).reply, /The A4 and the poster have it too\./)
  for (const page of w.pages()) assert.deepEqual(page.parts.map(({ text }) => text).filter((text) => /parking/i.test(text)), ['Free parking'], page.name)
})
