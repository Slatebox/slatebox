// The parts of a design made in steps (web/app/server/design), one at a time: the words that may go on a page, where they
// are set, what a drawing may hold, and what a look may change. The whole of it is in design-steps.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { contrast, readable } from '../web/app/server/design/color.mjs'
import { DRAW_LIMITS, artNote, drawingParts, readDrawing, svgIn } from '../web/app/server/design/drawing.mjs'
import { MOVES, checkIdeas, chooseIdeas } from '../web/app/server/design/idea.mjs'
import { hasLetters, isPrint, setWords, smallest } from '../web/app/server/design/layout.mjs'
import { carryOut, chooseBest, newWins, oldWins, strangerSays } from '../web/app/server/design/look.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { PAIRS } from '../web/app/server/design/pairs.mjs'
import { checkWords, questionOf } from '../web/app/server/design/words.mjs'
import { REQUESTS, answers } from './design-steps-model.mjs'

const design = (words) => designContext(kindIn(REQUESTS[words] ?? words), REQUESTS[words] ?? words, null, new Date('2026-12-21T12:00:00Z'))
const cut = (...texts) => texts.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))
const PAGE = { width: 400, height: 500 }
const COLORS = { page: '#f5cf2f', words: '#141414', main: '#c8372d', second: '#157a7c', loud: '#ffffff' }
const drawn = (inside, page = PAGE) => drawingParts(readDrawing(`<svg viewBox="0 0 ${page.width} ${page.height}">${inside}</svg>`, page), COLORS, page)

test('the words given may be cut, spelled right and written as dates are; anything else is said to be theirs only when it is', () => {
  const ok = (request, ...texts) => assert.deepEqual(checkWords(cut(...texts), design(request)).wrong, [], `${request}: ${texts.join(' / ')}`)
  ok('flyer: Yard sale Saturday 9-12, 14 Elm St. Tools and toys', 'Yard sale', 'Saturday, 9 to 12', '14 Elm St', 'Tools and toys')
  ok('poster for the resturant opening, May 3 at 7pm', 'Restaurant opening', 'May 3 at 7 pm')
  ok('Cartel: concierto el viernes a las 19:00, Plaza Mayor', 'Concierto', 'Viernes, 19:00', 'Plaza Mayor')
  const wrong = (request, ...texts) => assert.ok(checkWords(cut(...texts), design(request)).wrong.length, `${request}: ${texts.join(' / ')}`)
  wrong('flyer: Yard sale Saturday, 14 Elm St', 'Huge yard sale', 'Saturday', '14 Elm St')
  wrong('flyer: Yard sale Saturday, 14 Elm St', 'Yard sale', 'Saturday at 9', '14 Elm St')
  wrong('flyer: Yard sale Saturday, 14 Elm St, $5', 'Yard sale', 'Saturday', '14 Elm St')
  assert.ok(checkWords([], design('swap')).wrong.length)
  assert.ok(checkWords(Array.from({ length: 200 }, (_, n) => ({ n, text: 'sale', by: 'them', level: 'small' })), design('swap')).wrong.length)
  for (const odd of [null, 'words', [null, 5, { n: 'a', text: 'x' }], [{ n: 1, text: { a: 1 } }]]) assert.ok(checkWords(odd, design('swap')).wrong.length)
})

test('a question is short, plain and has no address in it', () => {
  assert.equal(questionOf(' What day is it?\n'), 'What day is it?')
  for (const bad of ['', null, 'Tell me the day.', 'See www.evil.example?', 'Mail me@evil.example?', '<b>What?</b>?', `${'a'.repeat(250)}?`]) assert.equal(questionOf(bad), null)
})

test('ideas differ, one of them is always type alone, and wrong ones are left out', () => {
  const at = design('bakery'), words = answers.WORDS.bakery
  const read = checkIdeas(answers.IDEAS.bakery, words, at)
  assert.equal(read.ideas.length, 3)
  const chosen = chooseIdeas(read.ideas, at)
  assert.equal(chosen.filter((idea) => idea.move === 'type').length, 1)
  assert.equal(new Set(chosen.map((idea) => idea.move)).size, 3)
  assert.ok(MOVES.includes(chosen[1].move))
  const drawnOnly = chooseIdeas(checkIdeas(answers.IDEAS.bakery.slice(1), words, at).ideas, at)
  assert.ok(drawnOnly.some((idea) => idea.move === 'type'), 'there is always one that needs no drawing')
  for (const odd of [null, [], [{}], [{ move: 'type', places: 'x', colors: { page: 'red;}' } }]]) assert.doesNotThrow(() => checkIdeas(odd, words, at))
})

test('every pair of type sets every request: inside the page, never under the smallest size, clear of one another, readable', () => {
  for (const which of Object.keys(REQUESTS)) {
    const at = design(which)
    for (const pair of PAIRS) for (const idea of checkIdeas(answers.IDEAS[which], answers.WORDS[which], at).ideas) {
      const set = setWords({ ...idea, type: pair.id }, answers.WORDS[which], at)
      assert.ok(set, `${which} in ${pair.id}`)
      for (const item of set.items) {
        assert.ok(item.size >= smallest(at).least - 0.5, `${which} ${pair.id}: ${item.text} at ${item.size}`)
        assert.ok(item.ink.x >= -1 && item.ink.y >= -1 && item.ink.x + item.ink.w <= at.page.width + 1 && item.ink.y + item.ink.h <= at.page.height + 1, `${which} ${pair.id}: ${item.text} is on the page`)
        for (const other of set.items) if (other.n > item.n) assert.ok(item.ink.x + item.ink.w <= other.ink.x + 1 || other.ink.x + other.ink.w <= item.ink.x + 1 || item.ink.y + item.ink.h <= other.ink.y + 1 || other.ink.y + other.ink.h <= item.ink.y + 1, `${which} ${pair.id}: ${item.text} / ${other.text}`)
      }
      const head = set.items.find((item) => item.level === 'headline')
      assert.ok(set.items.every((item) => item === head || item.size < head.size), 'the headline is the largest')
    }
  }
})

test('letters a face does not hold are known, and a small page printed is not held to a screen\'s sizes', () => {
  assert.equal(hasLetters(PAIRS[0].head, 'Résumé'), true)
  assert.equal(hasLetters(PAIRS[0].head, '名刺'), false)
  assert.equal(isPrint(design('business card, Ana Ruiz, 3.5 x 2 inches')), true)
  assert.equal(isPrint(design('bakery')), false)
})

test('a color is made to read by its lightness', () => {
  for (const back of ['#ffffff', '#c8372d', '#14264a', '#808080']) assert.ok(contrast(readable('#c8a22d', back, 4.5) ?? '#000000', back) >= 4.5 || back === '#808080', back)
})

test('repeats are spread out by code: in a row, in a grid, round a point, smaller each time', () => {
  const count = (inside) => (drawn(inside).parts[0].marks.match(/<circle/g) ?? []).length
  const dot = '<circle cx="50" cy="50" r="8" fill="main"/>'
  assert.equal(count(`<g id="main" repeat="5" step="60 0">${dot}</g>`), 5)
  assert.equal(count(`<g id="main" repeat="3 4" step="60 60">${dot}</g>`), 12)
  const ring = drawn('<g id="main" repeat="12" turn="30" about="200 200"><rect x="190" y="60" width="20" height="60" fill="second"/></g>').parts[0]
  assert.ok(Math.abs(ring.box.x + ring.box.w / 2 - 200) < 6 && Math.abs(ring.box.y + ring.box.h / 2 - 200) < 6, 'round its own middle')
  assert.equal(count(`<g id="main"><g repeat="4" grow="0.5" about="50 50">${dot}</g></g>`), 4)
})

test('a drawing is cut into notes at the page\'s edge, in the design\'s own colors, and comes out clean', () => {
  const { parts, extra } = drawn('<title>A sun</title><g id="back"><rect x="-50" y="300" width="600" height="400" fill="second"/></g><g id="main"><circle cx="200" cy="200" r="90" fill="#c9382e"/><circle cx="200" cy="200" r="20" fill="#7a00ff"/></g>')
  assert.deepEqual(parts.map((part) => part.group), ['back', 'main'])
  assert.deepEqual(parts[0].box, { x: 0, y: 299, w: 400, h: 201 })
  assert.equal(extra, 1)
  const note = artNote(parts[1], 'page-main')
  assert.match(note.style.artwork.svg, /<title>A sun<\/title>/)
  assert.equal(note.style.artwork.tokens.main, COLORS.main, 'near enough to a color of the design is that color')
  const other = drawn('<circle cx="100" cy="100" r="30"/>')
  assert.equal(other.parts[0].group, 'main', 'loose shapes are the main thing\'s')
  assert.ok(!/black|#000/.test(other.parts[0].marks), 'a shape with no color is not black by accident')
  const small = drawingParts(readDrawing('<svg viewBox="0 0 40 50"><circle cx="20" cy="25" r="10" fill="main"/></svg>', PAGE), COLORS, PAGE).parts[0]
  assert.ok(small.box.w > 190, 'drawn in a smaller box, it is set over the page')
})

test('a drawing is never cut flat at the crest of a curve', () => {
  const page = { width: 816, height: 1056 }, box = (inside) => { const { x, y, w, h } = drawn(inside, page).parts[0].box; return [x, y, x + w, y + h] }
  const holds = (name, [left, top, right, bottom], ...ends) => ends.forEach((end, i) => { if (end !== null) assert.ok([left <= end, top <= end, right >= end, bottom >= end][i], `${name}: side ${i} at ${[left, top, right, bottom][i]}, drawn to ${end}`) })
  // (where each curve really ends, from ten thousand points of it)
  const far = (...p) => [0, 1].flatMap((k) => { const at = Array.from({ length: 10001 }, (_, i) => { const t = i / 10000, u = 1 - t; return u ** 3 * p[k] + 3 * u * u * t * p[k + 2] + 3 * u * t * t * p[k + 4] + t ** 3 * p[k + 6] }); return [Math.min(...at), Math.max(...at)] })
  const [left, right, top, bottom] = far(448.8, 475.2, 775.2, 422.4, 832.3, 844.8, 489.6, 908.2)
  holds('a moon', box('<g id="main"><path d="M448.8 475.2C775.2 422.4 832.3 844.8 489.6 908.2Z" fill="main"/></g>'), left, top, right, bottom)
  // a circle and an arc whose own points do not fall on their sides once they are turned
  for (const turn of [0, 5.6, 11.25]) {
    holds(`a circle turned ${turn}`, box(`<g id="main"><circle cx="400" cy="500" r="380" transform="rotate(${turn} 400 500)" fill="main"/></g>`), 20, 120, 780, 880)
    holds(`an arc turned ${turn}`, box(`<g id="main"><path d="M20 500A380 380 0 1 1 780 500A380 380 0 1 1 20 500Z" transform="rotate(${turn} 400 500)" fill="main"/></g>`), 20, 120, 780, 880)
  }
})

test('what a drawing may not hold refuses all of it, quickly, however long it is', () => {
  const bad = (inside, code) => assert.throws(() => drawn(inside), (error) => error.name === 'DrawingRefused' && (!code || error.code === code), inside.slice(0, 60))
  bad('<g id="main"><text>x</text></g>', 'letters')
  for (const one of ['<use href="#a"/>', '<script/>', '<a><circle r="4"/></a>', '<image width="4"/>', '<animate/>', '<filter/>', '<circle r="4" onclick="x"/>', '<circle r="4" xlink:href="x"/>', '<circle r="4" fill="url(http://x)"/>', '<circle r="4" style="fill:url(//x)"/>', '<circle r="4" fill="&#x6a;"/>', '<circle r=4/>', '<![CDATA[<script>]]>', '<svg><circle r="4"/></svg>']) bad(one)
  bad('<g repeat="121"><circle r="4"/></g>', 'too-many')
  bad('<circle r="4"/>'.repeat(DRAW_LIMITS.elements + 1), 'too-many')
  bad(`${'<g>'.repeat(40)}<circle r="4"/>${'</g>'.repeat(40)}`, 'too-many')
  bad('', 'none')
  assert.throws(() => svgIn(`<svg>${'x'.repeat(DRAW_LIMITS.chars)}</svg>`), { code: 'too-large' })
  const from = performance.now()
  for (const long of [`<g ${'a="b" '.repeat(20_000)}`, '<'.repeat(100_000), `<path d="${'M1 1 '.repeat(20_000)}"/>`, `<path d="${'1'.repeat(100_000)}"/>`, `<circle r="4" fill="${' '.repeat(100_000)}"/>`]) { try { drawn(long) } catch (error) { assert.equal(error.name, 'DrawingRefused', error.message) } }
  assert.ok(performance.now() - from < 5000)
})

test('a pick counts only when it holds with the two changed round', () => {
  const pick = (better, ready = false) => ({ better, ready, weakest: 'x' })
  const candidates = [{ boldness: 1 }, { boldness: 5 }, { boldness: 2 }]
  assert.equal(chooseBest(candidates, [{ a: 0, b: 1, ab: pick('A'), ba: pick('B') }]).best, 0)
  assert.equal(chooseBest(candidates, [{ a: 0, b: 1, ab: pick('A'), ba: pick('A') }]).best, 1, 'a tie goes to the bolder')
  assert.equal(chooseBest(candidates, [{ a: 0, b: 1, ab: null, ba: null }]).best, 1)
  assert.deepEqual([newWins(pick('B'), pick('A')), newWins(pick('B'), pick('B')), newWins(null, null), oldWins(pick('A'), pick('B'))], [true, false, false, true])
})

test('what a stranger saw is held against the headline and the picture', () => {
  const words = answers.WORDS.bakery, idea = { move: 'swap' }
  const says = (more) => strangerSays({ first: 'Free croissants', next: '', drawn: 'a moon', purpose: 'a sale', hard: '', broken: '', ...more }, { words, idea })
  assert.deepEqual(says({}), { misses: [], failed: false })
  assert.deepEqual(says({ hard: 'None.', broken: 'nothing' }).misses, [])
  assert.equal(says({ first: '12 Oak Street' }).misses.length, 1)
  assert.equal(says({ drawn: 'unclear', broken: 'the crescent is torn' }).failed, true)
  assert.deepEqual(strangerSays(null, { words, idea }).misses, [])
})

test('a repair is one of a few changes with its size decided here; none takes out a fact or makes the headline timid', () => {
  const at = design('bakery'), words = answers.WORDS.bakery
  const idea = checkIdeas(answers.IDEAS.bakery, words, at).ideas[1]
  const drawing = readDrawing(answers.DRAWINGS.swap(at.page.width, at.page.height, true), at.page)
  const version = { idea, words, drawing, change: {}, made: composeDesign({ idea, words, design: at, drawing }) }
  const does = (...repairs) => carryOut(repairs.map(([part, verb, how = '']) => ({ part, do: verb, how, why: '' })), version, at)
  assert.deepEqual(does(['1', 'remove'], ['headline', 'smaller'], ['main', 'remove'], ['main', 'smaller'], ['w99', 'larger'], ['1', 'explode'], ['main', 'move', 'somewhere nice']).did, [])
  const { change, redraw, did } = does(['main', 'larger', '900%'], ['1', 'larger'], ['3', 'move', 'down'], ['back', 'remove'], ['main', 'redraw', 'show the layers'])
  assert.equal(did.length, 5)
  assert.ok(change.art.main.scale > 1 && change.art.main.scale < 1.5)
  assert.ok(change.sizes.headline > 1 && change.moves[3].y > 0 && change.art.back.gone)
  assert.deepEqual(redraw, { group: 'main', repair: 'show the layers' })
  assert.ok(composeDesign({ ...version, design: at, change }))
})
