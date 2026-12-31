// The pictures of a design made in steps (web/app/server/design), and that there are three of them: answers cut off at their cap,
// drawings nobody knows or that can hardly be seen, a place for a photo of theirs, lines of one kind, low and narrow pages. The
// model is a stand-in and the painter is the server's own.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON, validatePlan } from 'slateboxjs/operations'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import * as settings from '../web/app/server/design/config.mjs'
import * as measures from '../web/app/server/design/measure.mjs'
import * as looks from '../web/app/server/design/look.mjs'
import { makeDesign } from '../web/app/server/design/steps.mjs'
import { oldWay } from '../web/app/server/design/route.mjs'
import { setWords, smallest } from '../web/app/server/design/layout.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { readDrawing } from '../web/app/server/design/drawing.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pictureChange } from '../web/app/server/actions/photos.mjs'
import { photosPlan, replacePackages } from '../web/app/imports/api/common/photos/photos.mjs'
import { REQUESTS, answers, standIn } from './design-steps-model.mjs'

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
const ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const design = (words, page) => { const at = designContext(kindIn(words), words, null, new Date('2026-12-21T12:00:00Z')); return page ? { ...at, page: { ...at.page, ...page } } : at }
const CUT = { abort: true, cut: true, shape: true, failure: 'shape' }

/** A run in which a person would choose. took: which of them they take, or null. */
async function choose(which, overrides = {}, { at = design(REQUESTS[which]), config = {}, took = null, deps = {} } = {}) {
  const model = standIn(which, overrides), shown = []
  const result = await makeDesign({ ask: model.ask, picture: pictureOf, pixels: pixelsOf, publish: (version) => { shown.push(version); return shown.length }, choose: async () => (took ? { n: took } : null), ...deps }, { design: at, config: settings.designConfig({ design: { steps: config } }, null, () => {}), routes: ROUTES })
  return { model, result, shown, takes: shown.filter(({ stage }) => stage === 'take') }
}
const three = ({ takes }, at) => {
  assert.equal(takes.length, 3, at)
  assert.equal(new Set(takes.map(({ take }) => take.name)).size, 3, `${at}: a name each`)
  assert.equal(new Set(takes.map(({ notes }) => notes[0].style.backgroundColor)).size, 3, `${at}: a page color each`)
}
const tool = (name, args) => ({ toolCall: { name, arguments: args }, usage: { inputTokens: 10, outputTokens: 5 } })
const seenAs = (more) => tool('design_seen', { first: 'x', next: '', drawn: 'a clear thing', known: 'anyone', wrong: '', purpose: 'x', hard: '', broken: '', ...more })

test('each cap leaves room for the thinking beside the answer, and the usual design stays inside what one may cost', () => {
  for (const [key, answer] of Object.entries(settings.ANSWERS)) assert.ok(settings.DEFAULTS[key] >= answer * 1.7, `${key}: ${settings.DEFAULTS[key]} for ${answer}`)
  assert.equal(settings.DEFAULTS.ceilingMicros, 40_000)
})

test('a drawing cut off with nothing written is asked for once more, with less thinking, and is on show', async () => {
  const made = await choose('bakery', { draw: (_info, n) => (n === 1 ? CUT : undefined) })
  three(made, 'one cut')
  const again = made.model.sent.filter(({ kind }) => kind === 'draw')
  assert.equal(again.length, 3)
  assert.equal(again.filter(({ request }) => request.thinkLess).length, 1)
  assert.ok(made.takes.every(({ take }) => !['Shapes', 'Stripes'].includes(take.name)), 'both are the drawings that were asked for')
})

test('one cut off in the middle of its drawing is asked for with less thinking too', async () => {
  const made = await choose('bakery', { draw: (_info, n) => (n === 1 ? { message: { content: '<svg viewBox="0 0 1080 1350"><g id="main"><path d="M0 0L9' }, usage: { inputTokens: 1, outputTokens: 9 } } : undefined) })
  three(made, 'cut in the middle')
  assert.equal(made.model.sent.filter(({ request }) => request.thinkLess).length, 1)
})

test('ideas cut off at their cap are asked for again the same way: the run does not come to nothing', async () => {
  const made = await choose('bakery', { idea: (_info, n) => (n === 1 ? CUT : undefined) })
  three(made, 'ideas cut')
  assert.equal(made.model.sent[1].request.thinkLess, true)
})

test('whatever happens to the drawings there are three to choose from, and the first is there before any drawing', async () => {
  const letters = { message: { content: '<svg viewBox="0 0 1080 1350"><g id="main"><rect x="0" y="0" width="400" height="400" fill="main"/><text x="9" y="90">OPEN</text></g></svg>' }, usage: { inputTokens: 1, outputTokens: 9 } }
  for (const [name, draw] of [['always cut', () => CUT], ['letters in both', () => letters], ['no connection', () => ({ abort: true, failure: 'busy' })], ['one of the two', (info) => (/oven/.test(info.known.picture) ? CUT : undefined)]]) {
    const made = await choose('bakery', { draw })
    three(made, name)
    assert.equal(made.takes[0].take.name, 'Bread', `${name}: one of ours, for which nothing is asked`)
  }
  // while every drawing is still being made there is one to look at, and both drawings are offered when they come
  let answered = 0
  const at = [], slow = await choose('bakery', { draw: async () => { await new Promise((resolve) => { setTimeout(resolve, 3000) }); answered += 1; return undefined } }, { deps: { publish: (version) => { if (version.stage === 'take') at.push([version.take.name, answered]); return at.length } } })
  assert.deepEqual(at[0], ['Bread', 0])
  assert.deepEqual([at.length, slow.model.count.draw, at.some(([name]) => name === 'Loaves')], [3, 2, true])
})

test('an answer with one idea in it still gives three, with pictures and without', async () => {
  for (const which of ['bakery', 'wedding']) {
    const one = answers.IDEAS[which][0]
    const made = await choose(which, { idea: () => tool('design_ideas', { question: '', words: answers.WORDS[which], ideas: [one] }) })
    three(made, which)
    assert.ok(!made.model.count.draw)
    if (which === 'wedding') for (const { notes } of made.takes) assert.ok(notes.every((note) => !note.artwork), 'they wanted no pictures')
  }
})

test('nobody waits longer for one of ours: a drawing that took long is not asked for again', async () => {
  let clock = 1_000_000
  const made = await choose('bakery', { draw: () => { clock += 40_000; return CUT } }, { deps: { now: () => clock } })
  three(made, 'slow')
  assert.ok(made.model.count.draw < 4, String(made.model.count.draw))
})

test('a stranger says what is drawn: what nobody knows, what looks like another thing and what has a wrong part is never offered', async () => {
  for (const [name, seen, same] of [['nobody', { known: 'nobody', drawn: 'a shape' }], ['unclear', { drawn: 'unclear' }], ['another thing', { drawn: 'a bird' }, 'no'], ['a wrong part', { drawn: 'a chess piece', wrong: 'an eye on the chess piece' }]]) {
    const made = await choose('bakery', { seen: () => seenAs(seen), ...(same && { same: () => tool('design_same', { same }) }) })
    three(made, name)
    assert.equal(made.result.log.filter((line) => line.name === 'drawing dropped').length, 2, name)
    // (more of ours are made than are offered: the best three of up to six)
    assert.ok(made.result.log.filter((line) => line.name === 'ours').length >= 2, name)
    assert.ok(!made.takes.some(({ take }) => take.name === 'Loaves'), `${name}: the drawing that fell out is not among them`)
    assert.ok(!made.model.count.pick)
  }
  const kept = await choose('bakery', { seen: () => seenAs({ drawn: 'a crescent moon' }) })
  assert.ok(!kept.result.log.some((line) => line.name === 'drawing dropped'), 'a plain name for the thing is right')
  const silent = await choose('bakery', { seen: () => ({ abort: true, failure: 'busy' }) })
  assert.ok(!silent.result.log.some((line) => line.name === 'drawing dropped') && silent.takes.some(({ take }) => take.name === 'Loaves'), 'no answer is no complaint')
})

test('a part the finishing drew wrong leaves the rough they chose', async () => {
  const made = await choose('bakery', { seen: (_info, n) => (n > 2 ? seenAs({ wrong: 'a handle in the air beside its cup' }) : undefined) }, { took: 2, config: { rounds: 0 } })
  assert.equal(made.result.state, 'made')
  assert.ok(!made.shown.some(({ stage }) => stage === 'finished'))
})

test('the look asks what is drawn, who would know it, and what is wrong with it', () => {
  assert.equal(looks.namedIt('three loaves of bread', 'Loaf'), null)
  assert.equal(looks.namedIt('two pencils', 'Pencil'), true)
  assert.equal(looks.drawingWrong(null), null)
  assert.equal(looks.drawingWrong({ known: 'nothing', drawn: 'stripes', wrong: '' }), null)
  assert.equal(looks.drawingWrong({ known: 'anyone', drawn: 'a cup', wrong: 'nothing' }), null)
  assert.match(looks.drawingWrong({ known: 'some', drawn: 'a cup', wrong: 'the handle is in the air' }), /handle/)
})

// ---- a drawing that can hardly be seen ------------------------------------------------------------------------------------
const NIGHT = { move: 'close', idea: 'x', picture: 'a black horse', touch: '', empty: '', pair: 'block', colors: { page: '#1e4a35', words: '#fff4df', main: '#2c6b4d', second: '#7a4a1e', loud: '#d9a441' }, art: { left: 45, top: 0, width: 60, height: 110, off: [] }, places: new Map() }
const seenOn = async (notes, page, hide) => { const draw = await pictureOf(notes, page); return measures.hardToSee(await pixelsOf(await draw({ width: 300 })), await pixelsOf(await draw({ width: 300, hide }))) }

test('a dark horse on dark green is a fault found by numbers; a dark logo on a dark area too; tan on cream is not', async () => {
  const at = design('poster for a chess night, Tuesdays, 7 to 10, Hollis Street Library')
  const { width: W, height: H } = at.page, words = [{ n: 1, text: 'Chess night', by: 'them', level: 'headline' }]
  const horse = (fill) => readDrawing(`<svg viewBox="0 0 ${W} ${H}"><g id="main"><path d="M${W * 0.5} ${H * 0.35}L${W * 0.9} ${H * 0.02}V${H}H${W * 0.75}Z" fill="${fill}"/></g></svg>`, at.page)
  const dark = composeDesign({ idea: NIGHT, words, design: at, drawing: horse('#111111') }), light = composeDesign({ idea: NIGHT, words, design: at, drawing: horse('loud') })
  assert.ok((await seenOn(dark.notes, at.page, ['main'])).hard)
  assert.ok(!(await seenOn(light.notes, at.page, ['main'])).hard)
  const board = (page, logo) => [{ width: 100, height: 100, data: Uint8Array.from({ length: 30_000 }, (_, i) => page[i % 3]) }, { width: 100, height: 100, data: Uint8Array.from({ length: 30_000 }, (_, i) => { const at3 = Math.floor(i / 3), x = at3 % 100, y = Math.floor(at3 / 100); return (x > 70 && x < 90 && y > 70 && y < 90 ? logo : page)[i % 3] }) }]
  const logoOn = (page, logo) => { const [off, on] = board(page, logo); return measures.hardToSee(on, off, 1, { x: 70, y: 70, w: 20, h: 20 }).hard }
  assert.equal(logoOn([20, 33, 61], [30, 30, 30]), true)
  assert.equal(logoOn([20, 33, 61], [255, 255, 255]), false)
  assert.equal(logoOn([255, 244, 223], [217, 164, 65]), false)
})

test('a drawing that can hardly be seen is given a color of the design\'s, and is on show', async () => {
  const at = design('poster for a chess night, Tuesdays, 7 to 10, Hollis Street Library'), { width: W, height: H } = at.page
  const words = [{ n: 1, text: 'Chess night', by: 'them', level: 'headline' }, { n: 2, text: 'Tuesdays, 7 to 10', by: 'them', level: 'second' }, { n: 3, text: 'Hollis Street Library', by: 'them', level: 'second' }]
  const ideas = [{ move: 'type', idea: 'x', picture: '', touch: '', empty: '', type: 'poster', colors: { ...NIGHT.colors, page: '#14213d' }, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: [] },
    { ...NIGHT, type: 'block', places: [{ n: 1, left: 6, top: 6, width: 40, height: 14, align: 'left', on: 'page' }, { n: 2, left: 6, top: 70, width: 40, height: 6, align: 'left', on: 'page' }, { n: 3, left: 6, top: 80, width: 40, height: 6, align: 'left', on: 'page' }] }]
  const svg = `<svg viewBox="0 0 ${W} ${H}"><title>A black knight</title><g id="main"><path d="M${W * 0.6} ${H * 0.35}L${W * 0.9} ${H * 0.02}V${H}H${W * 0.75}Z" fill="#111111"/></g></svg>`
  const made = await choose('bakery', { idea: () => tool('design_ideas', { question: '', words, ideas }), draw: () => ({ message: { content: svg }, usage: { inputTokens: 1, outputTokens: 9 } }) }, { at })
  const night = made.takes.find(({ take }) => take.name === 'Knight')
  assert.ok(night, made.takes.map(({ take }) => take.name).join())
  assert.equal((await seenOn(night.notes, at.page, night.notes.flatMap(({ ids }) => ids).filter((id) => /-(main|back)$/.test(id)))).hard, false)
})

// ---- a photo of theirs --------------------------------------------------------------------------------------------------------
test('a page about one real thing or being is known by its words, and one about such things in general is not', async () => {
  const { aboutOne } = await import('../web/app/server/design/photo-place.mjs')
  for (const ask of ['Flyer for a lost cat. Biscuit, orange tabby, missing since January 8', 'LOST DOG flyer, answers to Rex, call 555-0142', 'poster: missing bike, red Trek, stolen from Mill Lane', 'house for sale, 14 Elm Road, 3 bedrooms', 'for sale sign for my 2014 Honda car', 'memorial card for Walter Finch, 1941 to 2026', 'flyer: Celebration of life for Ana Webb, Sunday at 2', 'poster, Rufus is up for adoption, 555-0142', 'folleto: gato perdido, se llama Milo, 555-0142']) assert.ok(aboutOne(design(ask)), ask)
  for (const ask of [...Object.values(REQUESTS), 'flyer for our yard sale, Saturday 9 to 12', 'sign for the lost and found box', 'Memorial Day cookout flyer, Monday at noon, Alder Green', 'flyer: dog walking for busy neighbors, 555-0142', 'poster for the bike repair shop, open Saturday', 'winter coats for sale sign, 40% off', 'poster for the cat cafe, open daily']) assert.ok(!aboutOne(design(ask)), ask)
})

test('a lost thing and one for sale are found behind hyphens and dashes as before, and long rows of signs are read at once', async () => {
  const { aboutOne } = await import('../web/app/server/design/photo-place.mjs'), found = (words) => aboutOne({ words })
  for (const words of ['Lost push-bike, red', 'Lost: grey-white cat', 'Missing - our two-year-old dog', 'Found -- small brown dog', "Lost: Anna's cat", 'For sale: 3-bedroom house', 'for sale - nice, clean, low-mileage car', 'House, 3-bed, for sale', 'Mini-van for sale', 'Kayak - for rent', 'Lost ---------------- cat']) assert.equal(found(words), true, words)
  for (const words of ['Lost a b c d e cat', 'Lost catalog', 'For sale: one two three four five six car', 'Bake sale - Friday - gym']) assert.equal(found(words), false, words)
  for (const start of ['', 'lost ', 'for sale ', 'house ', 'my cat ']) for (const sign of ['-', '- ', ' - ', '-- ', "'", "' - ", '’-', ', - ', ',-', '!-', ':- ', 'a-', 'a--', 'a - ', "a'-", '3-', 'cats-', 'x-catx-', '\n-', ' ']) {
    const words = `${start}${sign.repeat(1200)}`.slice(0, 1200), began = performance.now()
    found(words)
    const took = performance.now() - began
    assert.ok(took < 200, `${JSON.stringify(words.slice(0, 24))}: ${Math.round(took)} ms`)
  }
})

const CAT = { ask: 'Flyer for a lost cat. Biscuit, orange tabby, white front paws, missing since January 8 near Fenwick Park. Call 555-0142', words: [['Lost cat', 'headline'], ['Biscuit', 'second'], ['orange tabby', 'small'], ['white front paws', 'small'], ['Missing since January 8 near Fenwick Park', 'second'], ['Call 555-0142', 'second']].map(([text, level], i) => ({ n: i + 1, text, level, by: 'them' })) }
test('its first design is a large empty place for their photo, no drawing stands in for it, and three are there at once', async () => {
  for (const page of [null, { width: 1080, height: 1080 }, { width: 1200, height: 628 }, { width: 400, height: 600 }]) {
    const at = design(CAT.ask, page)
    const made = await choose('bakery', { idea: () => tool('design_ideas', { question: '', words: CAT.words, ideas: answers.IDEAS.bakery }) }, { at })
    three(made, JSON.stringify(page))
    assert.equal(made.takes[0].take.name, page?.width > page?.height ? 'Photo on the right' : 'Photo on top')
    assert.ok(!made.model.count.draw && !made.model.count.seen)
    assert.equal(made.model.sent[0].info.known.photoPlace, true, 'the model is told')
    const { notes } = made.takes[0], [paper, place] = notes, words = notes.slice(2)
    assert.equal(place.text, 'Put your photo here')
    assert.ok((place.width * place.height) / (paper.width * paper.height) > 0.28, 'it is large')
    // (a note's box is a little larger than its letters)
    for (const word of words) { const over = word.style.fontSize * 0.3; assert.ok(word.y >= place.y + place.height - over || word.y + word.height <= place.y + over || word.x >= place.x + place.width - over || word.x + word.width <= place.x + over, `${word.text} is beside it: ${JSON.stringify([page, word.x, word.y, word.width, word.height, word.style.fontSize, place.x, place.y, place.width, place.height])}`) }
  }
})

test('with nobody to choose it is the one with the place', async () => {
  const model = standIn('bakery', { idea: () => tool('design_ideas', { question: '', words: CAT.words, ideas: answers.IDEAS.bakery }) })
  const { version } = await makeDesign({ ask: model.ask, picture: pictureOf, pixels: pixelsOf }, { design: design(CAT.ask), config: settings.designConfig({}, null, () => {}), routes: ROUTES })
  assert.ok(version.made.notes.some(({ text }) => text === 'Put your photo here'))
})

test('a photo they ask a place for is made in steps too; pages with several still go the older way', () => {
  const why = (words) => oldWay(design(words))
  assert.equal(why('LOST CAT poster. answers to Biscuit. call 555-0142. leave space for his photo'), null)
  assert.equal(why('A birthday invitation with a photo of my daughter. Mia turns 6, Saturday May 9 at 2 pm, 4 Elm Road'), null)
  assert.match(why('square post for our dog groomer, before and after photos side by side'), /photo|several/)
})

test('the place is kept as one a photo goes into, and its waiting words go when one comes', async () => {
  const { photoNote } = await import('../web/app/server/design/photo-place.mjs')
  const at = design(CAT.ask), note = photoNote({ left: 0, top: 0, width: 100, height: 54, says: 'Put your photo here' }, NIGHT.colors, at, 'p-photo')
  const waiting = { id: 'p-photo', slot: 'picture', text: note.text }, photo = { url: 'https://slatebox.com/files/a.jpg', width: 40, height: 30 }
  assert.equal(pictureChange(waiting, photo).changes.text, '')
  assert.ok(replacePackages(photo, waiting).some(({ type, data }) => type === 'onNodeTextChanged' && data.text === ''))
  const plan = photosPlan([photo], { boxes: [], into: ['p-photo'], said: ['p-photo'] })
  assert.equal(plan.operations[0].changes.text, '')
  assert.deepEqual(validatePlan({ message: 'x', operations: plan.operations }).errors, [])
  // a picture that is there, or a place with no words, keeps what it has
  assert.equal(pictureChange({ ...waiting, image: 'https://slatebox.com/files/b.jpg' }, photo).changes.text, undefined)
  assert.equal(pictureChange({ ...waiting, slot: 'logo' }, photo).changes.text, undefined)
  const made = await choose('bakery', { idea: () => tool('design_ideas', { question: '', words: CAT.words, ideas: answers.IDEAS.bakery }) }, { at })
  const kept = writesFor({ label: 'flyer', message: 'x', design: at }, made.takes[0].notes, { nodes: [] }, 's1', { pages: true })[0].input.plan
  assert.deepEqual(validatePlan(kept).errors, [])
  const { slate } = applyPlanToJSON({ options: {}, nodes: [] }, kept), place = slate.nodes.find(({ options }) => options.slot === 'picture')
  assert.equal(place?.options.text, 'Put your photo here', 'kept on the slate it is a place of the page')
})

// ---- how the words are set ----------------------------------------------------------------------------------------------------
const typeIdea = (more = {}) => ({ move: 'type', idea: 'x', picture: '', touch: '', empty: '', pair: 'poster', colors: NIGHT.colors, art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map(), ...more })
test('lines of one kind are one size, whatever level each was given', () => {
  const kinds = ['headline', 'about', 'about', 'about', 'fact', 'fact']
  const set = setWords(typeIdea(), CAT.words.map((word, i) => ({ ...word, kind: kinds[i] })), design(CAT.ask))
  const sizes = (kind) => new Set(set.items.filter((item) => kinds[item.n - 1] === kind).map(({ size }) => size))
  assert.equal(sizes('about').size, 1)
  assert.equal(sizes('fact').size, 1)
})

test('low and narrow pages: no word under the smallest size, none on another, and beside each other where the page is low', () => {
  const words = [['The Paper Moon', 'headline'], ['March 6 at 7 pm', 'second'], ['Alder School gym', 'small'], ['Adults $8, kids $3', 'small']].map(([text, level], i) => ({ n: i + 1, text, level, by: 'them' }))
  for (const [width, height, said] of [[1584, 396, '1584 x 396 px'], [528, 192, '5.5 x 2 in'], [192, 576, '2 x 6 in'], [1500, 500, '1500 x 500 px'], [600, 160, '600 x 160 px']]) {
    const at = design('ticket for the school play, The Paper Moon, March 6 at 7 pm, Alder School gym, adults $8, kids $3', { width, height, said })
    const set = setWords(typeIdea(), words, at), { least } = smallest(at)
    assert.ok(set, said)
    const [head, ...rest] = set.items
    for (const item of set.items) {
      assert.ok(item.size >= least - 0.05, `${said}: ${item.text} at ${item.size}, least ${least}`)
      assert.ok(item.ink.x >= -0.5 && item.ink.x + item.ink.w <= width + 0.5 && item.ink.y >= -0.5 && item.ink.y + item.ink.h <= height + 0.5, `${said}: ${item.text} is on the page`)
      for (const other of set.items) if (other !== item) assert.ok(item.ink.x + item.ink.w <= other.ink.x + 0.5 || other.ink.x + other.ink.w <= item.ink.x + 0.5 || item.ink.y + item.ink.h <= other.ink.y + 0.5 || other.ink.y + other.ink.h <= item.ink.y + 0.5, `${said}: ${item.text} / ${other.text}`)
    }
    if (width > height * 2.6) assert.ok(rest.every((item) => item.ink.x >= head.ink.x + head.ink.w), `${said}: the facts stand beside the headline`)
  }
})
