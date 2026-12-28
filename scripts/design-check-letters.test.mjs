// "Day and Time are on top of each other", said in Download and by designs.check of lines whose letters stand clear: the engine's check compares the
// room a line takes. Such a finding is left out, and every true one stays (web/app/imports/api/common/design/letters-clear.mjs).
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as design from 'slateboxjs/design'
import * as content from 'slateboxjs/design/content'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boxOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { lettersOf, trulyFound } from '../web/app/imports/api/common/design/letters-clear.mjs'
import { loadStarter, pagedPlans, starterNames, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { designMeasure, designReach } from '../web/app/server/design/words-width.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const { checkPage, loadContent } = design, HOW = { design, content, measure: designMeasure, reach: designReach }
process.env.SLATEBOX_DESIGN = '1' // (the studio's fonts are read only while it is on)
await loadContent()
await pageWords()
const NOW = new Date('2026-12-26T12:00:00Z'), WEDDING = 'Wedding of Ana and Ben, Saturday, September 25 at 4 pm, The Old Mill, 12 Mill Lane, reply by August 1'
async function made(kind, name, text = WEDDING) {
  const one = wordStarter(await loadStarter(name), kind, startersFit(kind, text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  return slate.nodes
}
const inkOf = (o, nodes) => lettersOf(o, byId(nodes), HOW)
const byId = (nodes) => new Map(nodes.map(({ options }) => [options.id, options]))
const over = (nodes, page, true_ = true) => { const { issues } = checkPage({ nodes }, page.id, { measure: designMeasure }); return (true_ ? trulyFound(issues, byId(nodes), HOW) : issues).filter(({ code }) => code === 'overlap') }

test('the day and the time of a wedding story stand clear, and nothing is said of them', async () => {
  const nodes = await made('invitation', 'ruin-the-cloth'), page = readPages(nodes).find(({ name }) => name === 'Story')
  const [found] = over(nodes, page, false), [a, b] = found.noteIds.map((id) => inkOf(byId(nodes).get(id), nodes)).sort((one, two) => one.top - two.top)
  assert.ok(b.top - a.bottom > 5, 'the letters are apart')
  assert.deepEqual(over(nodes, page), [])
})
test('nor of a post and a poster made from a wedding invitation by asking', async () => {
  const text = 'A wedding invitation for Wren and Otis, September 25 at 4 pm, in the orchard at Hill Farm'
  let said = 0
  for (const name of ['reef-knot', 'full-bloom', 'ruin-the-cloth']) {
    const nodes = await made('invitation', name, text), front = readPages(nodes)[0].id, w = world({ nodes, host: { pageInView: () => front, made: () => ({ make: 'invitation', starter: name, text, told: '' }), now: () => NOW } })
    await w.ask('a post and a poster of this')
    await w.ask('keep it')
    const now = w.nodes(), post = readPages(now).find((page) => page.name === 'Post')
    said += over(now, post, false).length
    for (const page of readPages(now)) assert.deepEqual(over(now, page), [], `${name}, ${page.name}`)
  }
  assert.equal(said, 3, 'the check does say it of each post')
})
test('no ready design says it of itself, on any size', async () => {
  for (const kind of ['invitation', 'flyer', 'poster', 'post', 'story', 'card', 'menu']) for (const name of starterNames(kind)) {
    const nodes = await made(kind, name)
    for (const page of readPages(nodes)) assert.deepEqual(over(nodes, page).map(({ message }) => `${name}, ${page.name}: ${message}`), [])
  }
})
test('lines that do run into each other are said, however little', async () => {
  const nodes = await made('invitation', 'ruin-the-cloth'), page = readPages(nodes).find(({ name }) => name === 'Story'), [found] = over(nodes, page, false)
  const [upper, lower] = found.noteIds.map((id) => byId(nodes).get(id)).sort((a, b) => inkOf(a, nodes).top - inkOf(b, nodes).top), gap = inkOf(lower, nodes).top - inkOf(upper, nodes).bottom
  for (const into of [0, 2, 10, 25]) {
    const moved = nodes.map((node) => (node.options.id === lower.id ? { ...node, options: { ...node.options, yPos: boxOf(lower).y - gap - into } } : node))
    assert.equal(over(moved, page).length, 1, `${into} into each other`)
  }
})
// Two lines of their own, the first over the second: the letters' own height decides, never a usual one.
const FONTS = ['Fraunces', 'Roboto', 'Abril Fatface', 'Great Vibes', 'Playfair Display', 'Dancing Script']
const line = (id, text, yPos, more = {}) => ({ options: { id, pageId: 'p', text, xPos: 0, yPos, width: 900, height: 100, fontSize: 60, lineHeight: 1.1, fontColor: '#111111', backgroundColor: 'transparent', shape: 'rectangle', ...more } })
const PAGE = { options: { id: 'p', page: { width: 1080, height: 1080, unit: 'px' }, xPos: 0, yPos: 0, width: 1080, height: 1080 } }
const reads = (a, b) => { const nodes = [PAGE, a, b]; return trulyFound([{ code: 'overlap', noteIds: [a.options.id, b.options.id] }], byId(nodes), HOW).length }
/** How far up the second line can come before it is said. */
const nearest = (upper, lower) => { for (let y = 200; y > -100; y -= 1) if (reads(line('a', ...upper), line('b', lower[0], y, lower[1]))) return y; return null }

test('accents on capitals and tails take the room they have', () => {
  for (const fontFamily of FONTS) {
    assert.ok(designReach('HANNA', { fontFamily }, 60), `${fontFamily} is here`)
    const at = (up, low) => nearest([up, 0, { fontFamily }], [low, { fontFamily }])
    assert.ok(at('HANNA', '\u00c2\u00c9\u0147A') > at('HANNA', 'xenon') + 10, `${fontFamily}: an accent reaches higher`)
    assert.ok(at('gypsy', 'HANNA') > at('HANNA', 'HANNA') + 5, `${fontFamily}: a tail reaches lower`)
  }
})
test('words are read where they are set and at the size they are drawn, not at the size they have', () => {
  const f = { fontFamily: 'Fraunces' }, plain = nearest(['HANNA', 0, f], ['HANNA', f])
  assert.ok(nearest(['HANNA', 0, { ...f, textYAlign: 'bottom' }], ['HANNA', f]) > plain + 10, 'at the foot of its box')
  assert.ok(nearest(['HANNA', 0, { ...f, textInset: { top: 0.4 } }], ['HANNA', f]) > plain + 10, 'under an inset')
  assert.ok(nearest(['HANNA', 0, { ...f, textFit: 'fill', height: 160 }], ['HANNA', f]) > nearest(['HANNA', 0, { ...f, height: 160 }], ['HANNA', f]) + 10, 'grown to fill its box')
  const set = { ...line('a', 'HANNA', 0, { ...f, textFit: 'fill', height: 160 }).options }
  set.textSet = { k: design.wordsKey(set), size: 30, lines: ['HANNA'] }
  assert.ok(nearest(['HANNA', 0, set], ['HANNA', f]) < nearest(['HANNA', 0, { ...f, textFit: 'fill', height: 160 }], ['HANNA', f]) - 10, 'as it was laid out on the canvas')
})
test('what is not known is left as the check has it: turned, filled, in a font or a letter that is not here, or with more drawn than its letters', async () => {
  const nodes = await made('invitation', 'ruin-the-cloth'), page = readPages(nodes).find(({ name }) => name === 'Story'), [found] = over(nodes, page, false)
  for (const changes of [{ rotate: { rotationAngle: 3 } }, { backgroundColor: '#ffffff' }, { fontFamily: 'Arial' }, { fontFamily: 'Nobody Has This' }, { text: 'Saturday, 25 年' }, { filters: { text: 'outline' } }, { svgContent: '<svg/>' }, { svgString: '<svg/>' }, { image: 'a.png' }, { backgroundImage: 'a.png' }, { vectorPath: 'M0 0L9 9' }]) {
    const by = byId(nodes.map((node) => (node.options.id === found.noteIds[0] ? { ...node, options: { ...node.options, ...changes } } : node)))
    assert.deepEqual(trulyFound([found], by, HOW), [found], JSON.stringify(changes))
  }
  const other = [{ code: 'cut_off', noteIds: found.noteIds }, { code: 'overlap', noteIds: ['gone', found.noteIds[1]] }]
  assert.deepEqual(trulyFound(other, byId(nodes), HOW), other)
})
test('Download and designs.check both ask it', () => {
  for (const file of ['imports/ui/components/design/findings.mjs', 'server/actions/designs.mjs']) assert.match(readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8'), /trulyFound\(issues, by, \{ design, content, measure/, file)
})
