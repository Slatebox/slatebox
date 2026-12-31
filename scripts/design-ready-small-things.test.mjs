// Small things a reader sees at once: what only says what goes there stands lighter on every ground, a page asks for nothing its kind
// does not have, a request's own paper is no headline, and no letter hangs over the foot of the page.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { TABLES } from '../web/app/server/design/ready/art/bistro.mjs'
import { rankOf, scenesFor, themeOf } from '../web/app/server/design/ready/choose.mjs'
import { byRule, complete, subjectOf } from '../web/app/server/design/ready/complete.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { checkOf, paler } from '../web/app/server/design/ready/lib/check.mjs'
import { readAnswer, writtenFault } from '../web/app/server/design/ready/guard.mjs'
import { THINGS } from '../web/app/server/design/things/index.mjs'
import { legible } from '../web/app/server/design/things/paint.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { colors, contrast } from '../web/app/server/design/ready/lib/theme.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'
import { begun, polished } from '../web/app/server/design/ready/polish.mjs'
import { turnedRound } from '../web/app/server/design/facts.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

const NOW = new Date('2026-12-26T18:00:00Z')
const lumOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const of = (words) => { const design = designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW), served = servedBy(design); return { design, kind: served.kind, family: served.family } }

test('the paper somebody asks for, and how it should look, are never the headline', () => {
  for (const [words, subject] of [['a flyer for guitar lessons', 'Guitar lessons'], ['flyer for my yard sale', 'Yard sale'], ['a flyer about our open gym', 'Open gym'], ['flyer: huge sale', 'Huge sale'], ['a poster with a dark background for our jazz night', 'Jazz night'], ['ein Flugblatt für unser Sommerfest', 'Sommerfest'],
    ['a flyer for the Glitter Ball, with glitter', 'Glitter Ball'], ['a report cover, Water use in 2026, Hartley County', 'Water use in 2026'], ['a poster for the spring concert, April 18', 'Spring concert']]) { const { design, kind } = of(words); assert.equal(subjectOf(design, kind), subject, words) }
})
test('news of a birth or a move asks for no hour and no answer, unless people are to come', () => {
  const samples = (words, content) => { const { design, kind, family } = of(words), out = complete({ notes: [], ...content }, { design, kind, family, lang: 'en', now: NOW, lean: 0, spots: [] }); return ['who', 'day', 'time', 'place', 'rsvp'].filter((part) => out[part]?.sample) }
  assert.deepEqual(samples('a birth announcement, Ida Rose Novak, born February 2, 7 lb 4 oz', { title: 'Ida Rose Novak', who: 'Ida Rose Novak', day: 'February 2' }), [])
  assert.deepEqual(samples('a moving announcement for the Parks', { title: 'We have moved', who: 'The Parks' }), ['place'])
  assert.ok(samples('a graduation announcement for Marcus Lee with a party after', { title: 'Marcus Lee', who: 'Marcus Lee' }).includes('place'))
  assert.ok(samples('a party invitation for Dee', { title: 'Party', who: 'Dee' }).includes('time'))
})
test('a lone "Call" goes to its number, and a bare 7 is an hour', () => {
  const right = (words, content) => { const { design, kind, family } = of(words); return polished({ what: [], ...content }, family, { design, kind }) }
  const flyer = right('a flyer for guitar lessons, call 555-0163', { title: 'Guitar lessons', act: 'Call', reach: '555-0163' })
  assert.equal(flyer.reach, 'Call 555-0163')
  assert.equal(flyer.act, undefined)
  assert.equal(right('a flyer for the harvest supper, October 11 at 7', { title: 'Harvest supper', day: 'October 11', time: '7' }).time, 'At 7')
  assert.equal(right('a flyer for the harvest supper, October 11, 7 pm', { title: 'Harvest supper', day: 'October 11', time: '7 pm' }).time, '7 pm')
})
test('the cover of an essay or a school project is a cover like a report\'s', () => {
  for (const words of ['a cover for my essay on Gullivers Travels', 'cover for my science project about volcanoes', 'a cover for my term paper']) assert.equal(of(words).kind?.id, 'report-cover', words)
})
test('what they named with its price stands on the menu even when no agent answers, and a board for today is on paper', () => {
  const dishes = (words) => { const { design, kind, family } = of(words); return byRule(design, kind, family).sections.flatMap(({ items }) => items.map(({ name, price }) => `${name} ${price}`)) }
  assert.deepEqual(dishes('a specials board, soup of the day 6, grilled cheese 7'), ['soup of the day 6', 'grilled cheese 7'])
  assert.deepEqual(dishes('a price list for my dog grooming: bath 30, haircut $45, nails 12.50'), ['bath 30', 'haircut $45', 'nails 12.50'])
  assert.deepEqual(dishes('a menu for our cafe, open 9 to 5, table 12'), [])
  const words = 'a specials board, soup of the day 6', design = designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW)
  assert.equal(servedBy(design).page.width, 816)
})
test('a juice bar and a snack bar have no wine on the table, and a wine bar has', () => {
  const scene = (words) => scenesFor(TEMPLATES.find(({ id }) => id === 'list/bistro'), of(words).design)[0].name
  assert.equal(scene('a menu for our juice bar'), 'juice')
  assert.equal(scene('a menu for our snack bar: fries 4, corn dog 5'), 'juice')
  assert.equal(scene('a menu for our wine bar'), 'bar')
  assert.ok(!TABLES.juice.names.some((name) => ['glass', 'bottle', 'champagne'].includes(name)))
})
/** A picture of one color, as big as is asked for. */
const plain = (hex, width = 80, height = 104) => { const data = new Uint8Array(width * height * 3), [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)); for (let i = 0; i < data.length; i += 3) data.set([r, g, b], i); return { data, width, height } }
test('on a dark band, on paper and in a loud color: a stand-in is lighter than what they said, and still easy to read', () => {
  const page = { width: 816, height: 1056 }, c = { color: { soft: '#555555', quiet: '#666666', onBandQuiet: '#c9d6da' } }
  for (const [ink, ground, size] of [['#ffffff', '#1b4a5c', 13], ['#ffd84d', '#17375e', 60], ['#101418', '#fbf7ee', 40], ['#b3261e', '#fffdf8', 14]]) {
    const note = (more) => ({ id: 'day', words: true, size, ink: { x: 100, y: 100, w: 300, h: 40 }, style: { foregroundColor: ink }, ...more })
    const next = paler({ notes: [note({ sample: true })] }, c, page, plain(ground)).day
    assert.ok(next, ink)
    assert.ok(contrast(next, ground) < contrast(ink, ground), `${ink} on ${ground}`)
    assert.ok(contrast(next, ground) >= (size >= 24 ? 3.4 : 4.8), next)
    assert.deepEqual(paler({ notes: [note()] }, c, page, plain(ground)), {}, 'what they said keeps its color')
  }
})
test('no letter hangs over the foot of the page: a day with a "y" at the end, large at the bottom', async () => {
  const template = (await TEMPLATES.find(({ id }) => id === 'event/photo-notice').load()).default
  const { pages: [sheet], c, page } = fill(template, { title: 'Yard sale', day: 'Saturday', time: '9 to 3', place: '114 Birch St', what: [], thing: 'lamp', labels: { day: 'Day', time: 'Time', place: 'Place' }, scene: 'plain' }, { size: 'letter' })
  const last = sheet.notes.find(({ id }) => id === 'day'), row = last.rows.at(-1)
  assert.ok(row.y + row.ink.low * last.size < page.height - 8, 'the tail of the y is on the page')
  const low = { ...last, rows: last.rows.map((one) => ({ ...one, y: page.height - 4, ink: one.ink })) }
  assert.ok(checkOf({ notes: sheet.notes.map((note) => (note === last ? low : note)) }, c, page, null).some((fault) => /hang over the foot/.test(fault)))
})

test('what is about it comes first: lessons at a nail salon are no cart, and "free" with its thing is no price of the flyer', () => {
  const at = { facts: { family: 'news', id: 'news/a', first: 'snow', called: true, scenes: { snow: { on: ['january', 'snow'] }, reading: { on: ['library', 'books'] } } }, sheets: [] }, page = (scene) => ({ built: { ...at, scene, content: { thing: 'books' } } })
  assert.equal(rankOf([page('snow'), page('reading')])[0].built.scene, 'reading')
  assert.deepEqual(turnedRound(['Free guitar lessons'], 'a flyer for free guitar lessons at the depot on tuesdays 5 to 6, ages 9-12'), [])
  assert.equal(turnedRound(['Adults free'], 'kids free, adults 12').length, 1)
})
test('a printer that has black ink only gets a page without a color', () => {
  for (const one of Object.values(colors({ main: '#1c1c1c', accent: '#4a4a4a', sun: '#c4c4c4', paper: '#ffffff' }))) assert.match(one, /^#(..)\1\1$/)
  const theme = (words) => themeOf(designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW), lumOf)
  const gray = (hex) => { const all = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...all) - Math.min(...all) < 12 }
  assert.ok(Object.values(theme('a newsletter for our choir, the spring concert is on May 2. we can only print in black and white')).every(gray))
  assert.equal(theme('a flyer for our black and white film night').accent, undefined)
})
test('the same thing is not asked twice, a saying stands by itself, and an award that says what for asks for no reason', () => {
  const words = 'a newsletter for our rowing club\nthe skating evening', design = { ...designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW), turns: words.split('\n') }
  assert.equal(polished({ lead: { title: 'Skating evening', body: 'Will you come skating with us? Come and skate with us.' } }, 'news', { design }).lead.body, 'Will you come skating with us?')
  const quote = of('quote post: slow is smooth')
  assert.equal(complete({ title: 'Slow is smooth', line: 'Can you slow down?', facts: [] }, { ...quote, lang: 'en', now: NOW }).line, null)
  const award = of('a student award for Lena, helper of the month')
  assert.equal(complete({ title: 'Helper of the Month', who: 'Lena', signs: [] }, { ...award, lang: 'en', now: NOW }).why, null)
  assert.ok(complete({ title: 'Certificate of Achievement', who: 'Lena', signs: [] }, { ...award, lang: 'en', now: NOW }).why.sample)
})
test('with no agent the headline is what it is about: never the name of the paper, a bare day, or half a sentence', () => {
  const title = (words) => { const { design, kind, family } = of(words), out = byRule(design, kind, family); return out.title ?? out.lead.title }
  for (const [words, own] of [['a service flyer for my hedge trimming, Ines, 555-0144', 'Hedge trimming'], ['a social post: the pool opens in June', 'Pool opens in June'], ['a staff notice, the lift is out of order on Friday', 'Lift is out of order'], ['a garage sale sign, Sunday 10 to 2, 4 Elm Row', 'Garage sale'], ['lost dog flyer, white terrier named Pip, call 555-0101', 'Lost dog'], ['a sale flyer: all lamps half price until Sunday', 'All lamps half price'], ['a sports tournament flyer, darts, May 2', 'Sports tournament']]) assert.equal(title(words), own, words)
})
test('a PTA has its capitals', () => assert.deepEqual(['pta', 'hoa meeting', 'ptarmigan walk', 'usage notes'].map(begun), ['PTA', 'HOA meeting', 'Ptarmigan walk', 'Usage notes']))
test('a month is no day yet, whom to write to stands on the page once, and a heading of ours that says nothing is left out', () => {
  const page = (words, content) => { const at = of(words); return complete(content, { ...at, lang: 'en', now: NOW }) }
  const words = 'a newsletter for our rowing club, the March regatta', lead = { title: 'March regatta', body: 'Come and cheer.' }
  assert.ok(page(words, { occasion: 'day', lead, facts: [{ about: 'when', value: 'March' }], stories: [], dates: [] }).facts.find(({ about }) => about === 'when').value.sample)
  assert.equal(page(words, { occasion: 'day', lead, facts: [{ about: 'when', value: 'March 6' }], stories: [], dates: [] }).facts.find(({ about }) => about === 'when').value, 'March 6')
  const swap = page('a newsletter for our garden club, seed swap on April 4 in the greenhouse. helpers email seeds@hazelgrove.example', { occasion: 'day', lead: { title: 'Seed swap', body: 'Bring your seeds.' }, facts: [{ about: 'when', value: 'April 4' }, { about: 'where', value: 'The greenhouse' }], ask: 'Helpers, please email seeds@hazelgrove.example.', reach2: 'seeds@hazelgrove.example', stories: [], dates: [] })
  assert.deepEqual([swap.facts.map(({ about }) => about), swap.reach2, swap.ask], [['when', 'where'], null, 'Helpers, please email seeds@hazelgrove.example.'])
  const items = (...names) => names.map((name) => ({ name, price: '4' })), heads = (words, sections) => page(words, { host: 'Nico', sections }).sections.map(({ name, items: all }) => [name ?? null, all.length])
  assert.deepEqual(heads('menu: ham bun 4, egg bun 4, broth 4, tea 4', [{ name: 'Buns', items: items('Ham bun', 'Egg bun') }, { name: 'Broth and tea', items: items('Broth', 'Tea') }]), [[null, 4]])
  assert.deepEqual(heads('menu. buns: ham 4, egg 4. broth 4, tea 4', [{ name: 'Buns', items: items('Ham', 'Egg') }, { name: 'Broth and tea', items: items('Broth', 'Tea') }]), [[null, 2], ['Buns', 2]])
  assert.deepEqual(heads('menu: ham bun 4, egg bun 4, broth 4, tea 4', [{ name: 'Buns', items: items('Ham bun', 'Egg bun') }, { name: 'Warm cups', items: items('Broth', 'Tea') }]), [['Buns', 2], ['Warm cups', 2]])
})
test('a course is what a certificate is for, not its name', () => {
  const at = { ...of('a certificate for Nora Lind, beekeeping course, 8 hours'), lang: 'en', now: NOW }, page = (title, reason) => { const { title: over, why } = complete({ title, who: 'Nora Lind', ...(reason && { why: reason }), more: '8 hours', signs: [] }, at); return [over, why?.sample ? null : why] }
  assert.deepEqual(page('Certificate of beekeeping course'), ['Certificate of Completion', 'Beekeeping course'])
  assert.deepEqual(page('Certificate of Completion'), ['Certificate of Completion', null])
  assert.deepEqual(page('Certificate of Beekeeping Course', 'Beekeeping course'), ['Certificate of Completion', 'Beekeeping course'])
})
test('a stand-in in bold under 24 is held to what the page check asks of that size', () => {
  const page = { width: 816, height: 1056 }, c = { color: { soft: '#555555', quiet: '#666666', onBandQuiet: '#c9d6da' } }
  for (const [ink, ground] of [['#ffffff', '#c2452d'], ['#ffffff', '#1f6f8b'], ['#ffffff', '#1b4a5c']]) {
    const next = paler({ notes: [{ id: 'day', words: true, sample: true, size: 21, ink: { x: 100, y: 100, w: 300, h: 40 }, style: { foregroundColor: ink, fontWeight: 800 } }] }, c, page, plain(ground)).day ?? ink
    assert.ok(contrast(next, ground) >= 4.5, `${next} on ${ground}`)
  }
})
test('initials at the front of an address on the web stay as they were typed', () => {
  assert.equal(begun('hoa@maplecourt.example'), 'hoa@maplecourt.example')
  assert.equal(begun('hoa.example/news'), 'hoa.example/news')
  assert.equal(begun('hoa meeting'), 'HOA meeting')
  assert.equal(begun('hoa.'), 'HOA.')
})
test('a relative of theirs is no part of a group\'s name', () => {
  const from = (text) => readAnswer({ words: { name: 'Club News', from: text }, thing: '' }, 'news').content.from
  for (const said of ['my sons swim team', 'My daughter\'s choir', 'our kids robotics club', 'Sons swim team']) assert.equal(from(said), undefined, said)
  assert.equal(from('my son\'s Little League'), 'Little League')
  assert.equal(from('our robotics club'), 'Robotics club')
  assert.equal(from('Kids choir'), 'Kids choir')
  assert.equal(from('Sons of Norway'), 'Sons of Norway')
})
test('who won is a winner; who wants a drawing for a prize offers nothing by it', () => {
  const fault = (words, text) => writtenFault(text, { design: of(words).design })
  assert.equal(fault('a newsletter for our quiz team, we won the spring league', 'Spring league winners'), null)
  assert.match(fault('a newsletter for our quiz team, we won\'t play in the spring league', 'Spring league winners') ?? '', /winners/)
  assert.match(fault('a newsletter for our quiz team about the spring league', 'Spring league winners') ?? '', /winners/)
})
test('a scene the season alone calls goes behind one of the thing itself', () => {
  const press = TEMPLATES.find(({ id }) => id === 'news/parish-press'), first = (words) => scenesFor(press, of(words).design)[0]
  assert.deepEqual([first('a newsletter about the winter quilt show').called, first('a newsletter about the winter quilt show').season], [true, true])
  assert.equal(first('a newsletter about the sledding day in winter').season, false)
})
test('what happened to the team of their child is the headline, not the team', () => {
  const title = (words) => { const { design, kind } = of(words); return subjectOf(design, kind) }
  assert.equal(title('a newsletter for my daughters swim team, we came second in the relay and need new shirts by May'), 'We came second in the relay')
  assert.equal(title('a flyer for our school bake sale, Saturday 10 to 2'), 'School bake sale')
  assert.equal(title('a newsletter for our chess club, we meet on Tuesdays'), 'We meet on Tuesdays')
  assert.equal(title('a newsletter for my daughters swim team'), 'Swim team')
  assert.match(title('a flyer for my dads retirement party'), /^Dad'?s retirement party$/)
})
test('the yolk of an egg in a pan is yellow on a yellow ground, too', () => {
  const inks = { A: 'navy', C: 'cream', F: 'yellow' }, hexOf = (name) => ({ navy: '#17375e', cream: '#fff0cc', yellow: '#ffcf5a' })[name]
  assert.equal(legible(THINGS.pan, inks, hexOf, '#ffcf5a', ['cream', 'navy'])('F', 'yellow'), 'yellow')
  // (a flame that stands before that ground gives way)
  assert.equal(legible(THINGS.diya, inks, hexOf, '#ffcf5a', ['cream', 'navy'])('F', 'yellow') === 'yellow', false)
})
