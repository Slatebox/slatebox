// Which page a sentence is about when a design has several, where the view rests once a choice is over, and what is said then:
// "print it", "is it ready to print?", "make the words bigger", "make it blue", "keep it" (design/say.mjs, act.mjs, components/design/talk.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { matchDesignAction, runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { optionsOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { starterNames } from '../web/app/imports/api/common/make/starters.mjs'
import { KINDS, SAID, designOn, drawnAs } from './design-resized.mjs'
import { lettersBox, pageWords } from './design-starters-still.mjs'
import { wordFaults } from './make-pages.mjs'
import { world } from './fixtures/design-world.mjs'

/** A ready-made design on a slate, Ask Slatebox over it, and the page in view. */
async function open(kind, name, { view = 0, phone = false } = {}) {
  const { nodes, pages } = await designOn(kind, name, '')
  const see = { page: typeof view === 'number' ? pages[view].id : view }
  const w = world({ nodes, host: { pageInView: () => see.page, phone: () => phone } })
  return { w, see, pages, named: (name_) => readPages(w.nodes()).find((page) => page.name === name_) }
}
const about = (out) => out.attach.intent.args.page

test('after a post and a story are kept, printing is about the page made for paper, and the reply says so and names its size', async () => {
  const { w, see, pages, named } = await open('flyer', 'unzipped')
  assert.match((await w.ask('a post and a story of this')).reply, /^A post and a story of “Open day”, beside yours\./)
  await w.ask('keep it')
  const post = named('Post')
  assert.equal(w.chosen.at(-1), post.id, 'the page that came is selected')
  see.page = post.id
  for (const text of ['get it ready to print', 'print it', 'is it ready to print?', 'will it print well?']) {
    const out = await w.ask(text, [post.id])
    assert.equal(about(out), pages[0].id, text)
    assert.match(out.reply, /^I took the Letter page, 8\.5 x 11 in, the page made for paper\./, text)
  }
  assert.match((await w.ask('get it ready to print', [post.id])).reply, /real size/)
  // selected by the person after something else, it is the post they mean: nothing says it is sharp on paper
  await w.ask('is it ready?', [pages[1].id])
  const own = await w.ask('print it', [post.id])
  assert.equal(about(own), post.id)
  assert.match(own.reply, /^This is the post, 1080 x 1350 px\. It is a size for a screen/)
  assert.doesNotMatch(own.reply, /sharp/)
})
test('asked while new sizes or colors still wait, it is about the page they were made from, not the one that shows beside them', async () => {
  for (const [text, over] of [['a post and a story of this', 'get it ready to print'], ['try some other colors', 'is it ready to print?']]) {
    const { w, see, pages } = await open('flyer', 'big-words')
    await w.ask(text)
    see.page = pages[1].id // the A4 stands between the Letter page and what waits
    const out = await w.ask(over)
    assert.equal(about(out), pages[0].id, over)
    assert.match(out.reply, /^I took the Letter page, 8\.5 x 11 in, the page we were on\./, over)
    assert.equal(w.state().choice, null)
    assert.deepEqual(w.looked.at(-1), pages[0].box, 'and the view is on it')
  }
})
test('a page that is named is the one, then the one selected, then the one in view', async () => {
  const { w, see, pages } = await open('poster', 'gym-planets'), of = (name) => pages.find((page) => page.name === name).id
  see.page = of('Poster')
  for (const [text, name, says] of [['print the A4', 'A4', /^This is the A4\. A PDF/], ['is the letter ready to print?', 'Letter', /^I looked at the Letter page, 8\.5 x 11 in\./], ['check the poster', 'Poster', /^I looked at the poster, 18 x 24 in\.$/], ['download the A4 as a png', 'A4', /^Here is the file of the A4\.$/], ['get the poster print-ready', 'Poster', /^This is the poster, 18 x 24 in\./]]) {
    const out = await w.ask(text)
    assert.equal(about(out), of(name), text); assert.match(out.reply, says)
  }
  const chosen = await w.ask('print it', [of('A4')])
  assert.equal(about(chosen), of('A4')); assert.match(chosen.reply, /^This is the A4\./)
  // nothing selected, nothing named
  const seen = await w.ask('is it ready to print?')
  assert.equal(about(seen), of('Poster')); assert.match(seen.reply, /^I took the poster, 18 x 24 in, the page in view\. Bleed and cut lines are not here yet, so tell your printer it has none\. For another one, say “check the (?:A4|Letter)”\.$/)
  // the view on empty canvas: a page made for paper of the design, and no question
  see.page = null
  const none = await w.ask('print it')
  assert.equal(about(none), pages[0].id); assert.match(none.reply, /^I took the /)
  // words that only sound like a page are read by the agent
  for (const text of ['print the date on the card', 'check the spelling', 'download the photo']) assert.equal(matchDesignAction(text, { pages, page: pages[0].id }), null, text)
})
test('a design with one page is not chosen from', async () => {
  const { w, pages } = await open('flyer', 'unzipped')
  const one = world({ nodes: w.nodes().filter(({ options: o }) => o.id === pages[0].id || o.pageId === pages[0].id), host: { pageInView: () => pages[0].id } })
  assert.match((await one.ask('print it')).reply, /^This is the Letter page, 8\.5 x 11 in\. A PDF at its real size/)
  assert.equal((await one.ask('download it as a PDF')).reply, 'Here is the file.')
})

test('a set of three dropped or kept, on a phone and at a desk: the view rests on the design', async () => {
  for (const phone of [false, true]) {
    const { w, see, pages } = await open('poster', 'gym-planets', { phone }), box = pages[0].box, rests = (what) => assert.deepEqual(w.looked.at(-1), box, `${what}${phone ? ', on a phone' : ''}`)
    for (const [what, end] of [
      ['never mind', () => w.ask('never mind')], ['none of them', () => w.ask('none')], ['Discard', () => w.talk.drop()], ['another question', () => w.ask('is it ready to print?')],
      ['a change to the page', () => w.ask('make it blue')], ['one of them', () => w.ask('the second one')], ['a press', () => w.talk.pick(w.state().choice.items[0].key)],
    ]) {
      see.page = pages[0].id
      await w.ask('try other colors')
      assert.equal(w.state().choice?.items.length, 3, what)
      see.page = null; w.looked.length = 0
      await end()
      assert.equal(w.state().choice, null, what)
      rests(what)
    }
    // sizes: put away, the first page; kept, the first of the new ones; taken back, the first page again
    see.page = pages[0].id
    await w.ask('a post and a story of this'); see.page = null; w.looked.length = 0
    await w.ask('no'); rests('sizes put away')
    see.page = pages[0].id
    await w.ask('a post and a story of this'); await w.ask('keep it')
    assert.deepEqual(w.looked.at(-1), readPages(w.nodes()).find((page) => page.name === 'Post').box)
    see.page = null
    await w.ask('undo'); rests('sizes taken back')
    // ... also when a strip of the page before them still shows at the edge of the empty place
    see.page = pages[0].id
    await w.ask('a post and a story of this'); await w.ask('keep it'); see.page = pages.at(-1).id
    await w.ask('undo'); rests('sizes taken back, a strip of the last page still in view')
    // a page taken out: one that goes with it
    see.page = pages[1].id; w.looked.length = 0
    await w.ask('delete this page')
    assert.equal(readPages(w.nodes()).length, pages.length - 1); rests('a page taken out')
  }
})

test('“keep it” while there are three to choose from says how to choose', async () => {
  const { w } = await open('flyer', 'unzipped')
  await w.ask('try other colors')
  assert.equal((await w.ask('keep it')).reply, 'Which one do you want to keep? Say “the first one”, “the second one” or “the third one”, or press it. “None” leaves your slate as it is.')
  assert.equal(w.state().choice.items.length, 3, 'they are still there')
  assert.equal((await w.ask('none')).reply, 'Gone. Nothing on your slate changed.')
})
test('a color asked for is said back', async () => {
  const { w } = await open('flyer', 'unzipped')
  assert.equal((await w.ask('make it green')).reply, 'Green now. So are the A4 and the poster. Photos keep their own.')
  assert.equal((await w.ask('make it navy and cream')).reply, 'Navy and cream now. So are the A4 and the poster. Photos keep their own.')
  const { nodes, pages } = await designOn('flyer', 'unzipped', '')
  assert.match(runDesignAction('colors', { colors: ['#2b62b8'] }, { slate: { nodes }, target: { ids: [pages[0].id], page: pages[0].id } }).say, /^Blue now\./, 'an agent names no word')
})
test('a kind of page the design has already is not made twice, and the others are', async () => {
  const { w } = await open('invitation', 'reef-knot')
  assert.equal((await w.ask('a story of this')).reply, 'There is a story of it already. Say “copy the story” for another one.')
  assert.equal(w.state().choice, null)
  const { reply } = await w.ask('a post, a story and a poster of this')
  assert.match(reply, /^A post and a poster of “Nell & Idris”, beside yours\. There is a story of it already, so I left that\./)
  assert.deepEqual(w.state().choice.items.map(({ name }) => name), ['Post', 'Poster'])
  await w.ask('keep it')
  assert.deepEqual(readPages(w.nodes()).map(({ name }) => name).sort(), ['Invitation', 'Post', 'Poster', 'Story'])
  assert.match((await w.ask('a post, a story and a poster of this')).reply, /^There is a post, a story and a poster of it already\./)
})
test('a menu of many lines gets a post, a story and a poster too, as one step to undo', async () => {
  const { w, pages } = await open('menu', 'one-skewer'), before = w.nodes().length
  assert.match((await w.ask('a post, a story and a poster of this')).reply, /^A post, a story and a poster of “Ember Row”, beside yours\./)
  assert.equal(w.state().choice.items.length, 3)
  await w.ask('keep it')
  const now = readPages(w.nodes())
  assert.equal(now.length, pages.length + 3)
  for (const name of ['Post', 'Story', 'Poster']) assert.ok(now.find((page) => page.name === name).parts.length >= pages[0].parts.length, name)
  await w.ask('undo')
  assert.equal(w.nodes().length, before)
})

test('on a page so large that the largest line would pass the largest letters there are, the lines keep their shares', async () => {
  const { w, pages } = await open('post', 'a-lot'), shares = (page) => { const sizes = page.parts.filter((o) => o.text).map((o) => o.fontSize), most = Math.max(...sizes); return { most, each: sizes.map((size) => size / most) } }
  await w.ask('a poster of this'); await w.ask('keep it')
  const was = shares(pages[0]), now = shares(readPages(w.nodes()).find((page) => page.name === 'Poster'))
  assert.ok(now.most <= 500 && now.most > 350, String(now.most))
  now.each.forEach((share, i) => assert.ok(Math.abs(share - was.each[i]) < 0.03, `${share} and ${was.each[i]}`))
})
test('a headline leaves no number alone on its last line', async () => {
  const { pages } = await designOn('post', 'quiet-frame', '')
  const title = pages[0].parts.filter((o) => o.text).sort((a, b) => b.fontSize - a.fontSize)[0]
  assert.match(title.text, /from May 2$/)
})

for (const kind of KINDS) test(`“make the words bigger”, on every ready-made ${kind}: every page of it, inside its margin, and the reply says which`, async () => {
  await pageWords()
  const problems = []
  let grew = 0
  for (const name of starterNames(kind)) for (const text of SAID[kind] ?? ['']) for (const ask of ['make the words bigger', 'make all the text a lot bigger']) {
    const { nodes, pages } = await designOn(kind, name, text), at = `${kind} ${name} “${text.slice(0, 12)}” ${ask}`
    const found = matchDesignAction(ask, { pages, page: pages[0].id }), out = runDesignAction(found.id, found.input, { slate: { nodes }, pages, target: found.target })
    if (!out.ops) { assert.match(out.say, /^They are as big as (?:this page has|these pages have) room for\./, at); continue }
    let slate = { options: {}, nodes: structuredClone(nodes), associations: [] }
    for (const operations of out.plans ?? [out.ops]) { assert.ok(operations.length <= 50); slate = applyPlanToJSON(slate, { message: 'Bigger', operations }).slate }
    const [bigger, stays = ''] = out.say.split(/(?<=\.) (?=The )/)
    for (const page of pages) {
      const now = readPages(slate.nodes).find(({ id }) => id === page.id), [a, b] = [drawnAs(nodes, page), drawnAs(slate.nodes, now)]
      const sizes = (one) => optionsOf(one.parts.map((options) => ({ options }))).filter((o) => o.text).map((o) => o.fontSize), more = sizes(now).some((size, i) => size > sizes(page)[i])
      if (more) grew += 1
      if (sizes(page).length && pages.filter((one) => sizes(one).length).length > 1 && !(more ? bigger : stays).toLowerCase().includes(page.name.toLowerCase().replace(', ', ' for '))) problems.push(`${at}: ${page.name} ${more ? 'grew' : 'did not grow'}, and it says “${out.say}”`)
      if (sizes(now).some((size, i) => size < sizes(page)[i])) problems.push(`${at} ${page.name}: smaller words`)
      const faults = wordFaults(b)
      if (faults.length > wordFaults(a).length) problems.push(`${at} ${page.name}: ${faults.join('; ')}`)
      const margin = (page.options.page.margin ?? 0) * ({ in: 96, mm: 96 / 25.4 }[page.size.unit] ?? 1), near = (one) => one.notes.filter((o) => String(o.text ?? '').trim()).map((o) => { const box = lettersBox(o, one.at); return Math.min(box.left, box.top, one.at.width - box.right, one.at.height - box.bottom) })
      const was = near(a)
      // (2 of 816 is the thickness of a line)
      near(b).forEach((gap, i) => { if (gap < margin - page.box.width * 0.0025 && gap < was[i] - 1) problems.push(`${at} ${page.name}: ${gap.toFixed(1)} from the edge, with a margin of ${margin}`) })
    }
  }
  assert.ok(grew > 0)
  assert.deepEqual(problems, [])
})
test('asked about a print, the answer says there is no bleed; asked anything else, or of a size for a screen, it does not', async () => {
  const NONE = /Bleed and cut lines are not here yet, so tell your printer it has none\./
  const { w, pages } = await open('flyer', 'unzipped'), paper = [pages[0].id]
  for (const text of ['is it ready to print?', 'will it print well?', 'is the letter ready to print?', 'get it ready to print', 'print it']) assert.equal((await w.ask(text, paper)).reply.match(new RegExp(NONE, 'g'))?.length, 1, text)
  for (const text of ['is it ready to post?', 'check it', 'does everything fit', 'download it']) assert.doesNotMatch((await w.ask(text, paper)).reply, NONE, text)
  await w.ask('a post and a story of this'); await w.ask('keep it')
  const post = readPages(w.nodes()).find((page) => page.name === 'Post')
  assert.doesNotMatch((await w.ask('is the post ready to print?', [post.id])).reply, NONE)
})
test('the reply over found pictures does not say whose they are: nobody knows before they are found', async () => {
  const { w } = await open('flyer', 'unzipped')
  const { reply, attach } = await w.ask('find a picture of an orchard')
  assert.equal(attach.intent.card, 'pictures'); assert.equal(reply, 'Choose a picture.')
})
