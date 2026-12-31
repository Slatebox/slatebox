// A finished page fits what was asked (server/design/ready): no circus for a science fair, no birthday table for a baptism, three to
// choose from although only one layout fits, every fact of theirs on the page whole and once. Each rule stands beside a request it
// must leave as it was.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { plainMarks } from '../web/app/server/design/lines.mjs'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { askedThing, scenesFor, themeOf, wantsBig } from '../web/app/server/design/ready/choose.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { checkContent, leftOut, placedIn, writtenFault } from '../web/app/server/design/ready/guard.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { kindFor, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { letterSheet } from '../web/app/server/design/ready/art/post-office.mjs'
import { lay, T } from '../web/app/server/design/ready/lib/flow.mjs'
import { colors, contrast } from '../web/app/server/design/ready/lib/theme.mjs'
import { langOf, looksOf, makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { asWritten, polished } from '../web/app/server/design/ready/polish.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z')
const asked = (words, label = null) => designContext(label ? designOf(label) : readyAsk(words, { open: true }), words, { nodes: [] }, NOW)
const offered = (words, label) => servedBy(asked(words, label), { least: 1 }).offered
const ids = (words, label) => offered(words, label).map(({ id }) => id)
const scenesIn = (id, words, label) => scenesFor(TEMPLATES.find((one) => one.id === id), asked(words, label)).map(({ name }) => name)

// ---- the picture -----------------------------------------------------------------------------------------------------------------

test('a tent and a wheel are for a fair, and a science fair is none of those', () => {
  assert.deepEqual(scenesIn('event/fairground', 'flyer for the school science fair'), [])
  assert.deepEqual(scenesIn('event/fairground', 'flyer: I teach older people to use their phones, room 4'), [])
  assert.equal(scenesIn('event/fairground', 'flyer for our county fair')[0], 'fair')
  assert.equal(scenesIn('event/fairground', 'flyer for a yard sale on Saturday')[0], 'sale')
  assert.equal(scenesIn('event/fairground', 'volante para la venta de tamales de la escuela')[0], 'market')
})
test('a thing as large as the page is one their words name', () => {
  assert.deepEqual(scenesIn('post/cut-shapes', 'instagram story, new hours at the swim school'), [])
  assert.equal(scenesIn('post/cut-shapes', 'instagram post: new hours at the library')[0], 'book')
  assert.deepEqual(scenesIn('post/night', 'post saying we are hiring a cook', 'post'), [])
  assert.equal(scenesIn('post/night', 'post about our new album', 'post')[0], 'note')
  assert.deepEqual(scenesIn('card/window', 'card for their anniversary', 'card'), [])
  assert.equal(scenesIn('card/window', 'card for the holidays', 'card')[0], 'candles')
})
test('a name says what it is by its last word', () => {
  assert.equal(scenesIn('event/over-the-hill', 'flyer for picture day at Orchard View School')[0], 'school')
  assert.equal(scenesIn('event/over-the-hill', 'flyer for a day in the orchard')[0], 'fields')
})
test('a white dove is seen on its stamp; a dark boot keeps the light behind it', () => {
  const color = { wood: '#a07040', ...colors() }
  const seen = (thing, body) => {
    const { svg, tokens } = letterSheet({ thing, at: [0.655, 0.075, 0.255] })(0, 0, 480, 640, { u: 1, color, page: { unit: 'pt' } }).style.artwork, drawn = svg.slice(svg.indexOf('clip-path'))
    const behind = /<circle[^>]*data-sb-token-fill="([^"]+)"/.exec(drawn)[1], first = drawn.slice(drawn.indexOf('<circle')).match(/<path[^>]*data-sb-token-fill="([^"]+)"/)[1]
    return [first === body && contrast(tokens[first], tokens[behind]) > 3, behind]
  }
  assert.deepEqual(seen('dove', 'white'), [true, 'land4'])
  assert.deepEqual(seen('boot', 'land4'), [true, 'glow'])
})
test('no birthday table for a baptism, and none that is loud for somebody who wants it tasteful', () => {
  assert.ok(!ids('invitación para el bautizo de mi hija Lucía, domingo 14 de febrero').includes('invite/party-table'))
  assert.ok(ids('birthday party invitation for Leo turning 7').includes('invite/party-table'))
  assert.ok(!ids('baby shower invitation for Priya, elegant please').includes('invite/party-table'))
  assert.ok(ids('baby shower invitation for Priya').includes('invite/party-table'))
})
test('wedding flowers are not for the team, hills not for a concert in a hall', () => {
  const team = ids('invitation: team offsite, Feb 17-19, bring boots')
  assert.ok(!team.includes('invite/sprig') && !team.includes('invite/deco') && team.includes('invite/typed'), team.join())
  assert.ok(ids('invitation: team holiday party, Dec 12').includes('invite/deco'))
  assert.ok(!ids('poster for the spring concert of our orchestra').includes('event/over-the-hill'))
  assert.ok(ids('poster for the spring concert in the park').includes('event/over-the-hill'))
})
test('a letter edged in black is for a memorial; a housewarming is neither that nor a wedding', () => {
  const HOUSE = 'invitation', house = 'Housewarming!! Friday Jan 22, 7ish, 14 Elm Row. Priya + Tom have a kitchen at last. bring a chair'
  assert.ok(!scenesIn('invite/typed', house, HOUSE).includes('sill') && !ids(house, HOUSE).includes('invite/sprig') && ids(house, HOUSE).includes('invite/typed'), ids(house, HOUSE).join())
  assert.equal(scenesIn('invite/typed', 'invitation for a memorial for our friend Ida Moss, Sunday March 7', HOUSE)[0], 'sill')
  assert.ok(ids('Wedding invitation. Priya and Tom, June 19', 'invitation').includes('invite/sprig'))
})
test('what they asked to see by its name is on every one that is offered', () => {
  const card = 'thank you card for my kids teacher Mr. Abernathy. something with pencils'
  assert.equal(askedThing(asked(card)), 'pencils')
  assert.deepEqual(ids(card), ['card/the-thing'])
  assert.equal(askedThing(asked('thank you card for Mr. Abernathy')), null)
  assert.ok(ids('thank you card for Mr. Abernathy').length > 2)
  assert.deepEqual(ids('menu for our coffee cart, chalky and simple: Espresso 3, Flat white 4.50'), ['list/chalk-cart'])
  assert.ok(ids('menu for our coffee cart, simple: Espresso 3, Flat white 4.50').length > 2)
})

test('a yard is no shop; a small elegant menu is set down the middle, a long one keeps its choice', () => {
  assert.ok(!ids('Yard sale flyer, Saturday 8 to 2, 77 Quail Run Rd').includes('event/sale-window'))
  assert.ok(ids('sale flyer for our shop, coats 40% off').includes('event/sale-window'))
  assert.deepEqual(ids('Dessert menu, evening, small, elegant. Vesper. Olive oil cake 11, Affogato 9'), ['list/set-menu'])
  assert.ok(ids(`elegant menu for Vesper. ${Array.from({ length: 20 }, (_, i) => `Dish ${i + 1} ${i + 9}`).join(', ')}`).length > 2)
})
test('gold by itself is what shines on the page, not its dark; navy still is', () => {
  const lum = (hex) => parseInt(hex.slice(3, 5), 16) / 255
  assert.equal(themeOf(asked('card for their anniversary, gold', 'card'), lum).sun, '#c39a3a')
  assert.notEqual(themeOf(asked('card for their anniversary, gold', 'card'), lum).main, '#c39a3a')
  assert.equal(themeOf(asked('card for their anniversary, navy', 'card'), lum).main, '#14264a')
})

// ---- three to choose from ----------------------------------------------------------------------------------------------------------

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
async function make(words, answer, label) {
  const design = asked(words, label), served = servedBy(design, { least: 1 }), shown = []
  await makeReady({ ask: async (_, request) => ({ toolCall: { name: request.function_call.name, arguments: JSON.stringify(isCheck(request) ? checkAnswer(request) : answer) }, usage: { inputTokens: 3000, outputTokens: 900 } }), picture: pictureOf, pixels: pixelsOf, publish: async (version) => { shown.push(version) } }, { design, anyKind: true, config: designConfig(), routes: { idea: { price: PRICE } }, served, now: NOW })
  return shown
}
test('one layout that fits is given three times, each in type and colors of its own, and every fact is on each', async () => {
  const shown = await make('use our photo! post for our puppy class. Good Dog Academy, starts Feb 2, six Tuesdays, $140', { words: { title: 'Puppy class', line: '', facts: [{ label: '', value: 'Starts Feb 2' }, { label: '', value: 'Six Tuesdays' }, { label: '', value: '$140' }], act: 'Save a spot', host: 'Good Dog Academy' }, thing: 'dog', lang: 'en', choices: [] }, 'post')
  assert.equal(shown.length, 3)
  assert.equal(new Set(shown.map(({ ready }) => JSON.stringify(ready.look ?? null))).size, 3)
  for (const { words } of shown) assert.ok(['Starts Feb 2', 'Six Tuesdays', '$140', 'Good Dog Academy'].every((fact) => words.some(({ text }) => text.replace(/\n/g, ' ') === fact)), JSON.stringify(words))
})
test('the looks of a layout: other colors by turns, and in colors of theirs only other type', () => {
  const template = { id: 'a', themes: ['red', 'navy', 'green'], pairs: ['x', 'y'], scenes: { one: { theme: 'navy' } } }
  assert.deepEqual(looksOf([{ template, scene: 'one' }]).map(({ look }) => look), [{ theme: 'red', pair: 'y' }, { theme: 'green' }])
  assert.deepEqual(looksOf([{ template, scene: 'one' }], { main: '#112233' }).map(({ look }) => look), [{ pair: 'y' }])
})

test('big letters: what is small on the page is as large as there is room for, and it stays so', async () => {
  const words = 'Flyer: chair yoga at the library, Mondays 9 to 10, room 2, free.', answer = { words: { title: 'Chair yoga', line: '', day: 'Mondays', time: '9 to 10', place: 'The library, room 2', address: '', price: 'Free', what: [], act: '', reach: '', host: '' }, thing: 'chair', lang: 'en', choices: [{ template: 'event/one-big-thing', scene: '' }] }
  const place = (shown) => shown.find(({ ready }) => ready.template === 'event/one-big-thing').notes.find(({ text }) => /library/.test(text ?? '')).style.fontSize
  const [as, large] = [await make(words, answer), await make(`${words} Big letters!`, answer)]
  assert.ok(place(large) > place(as) * 1.25, `${place(as)} → ${place(large)}`)
  assert.equal(large[0].ready.big, true)
  assert.equal(as[0].ready.big, undefined)
  assert.ok(!ids(`${words} Big letters!`).includes('event/photo-notice'))
  assert.equal(wantsBig(asked('flyer for our shop: we print big letters for signs, from $12')), false)
})

// ---- the words ---------------------------------------------------------------------------------------------------------------------

test('a dish, what is in it and its price are one line, with slashes between the dishes as well', () => {
  const words = 'Dessert menu for Vesper. Olive oil cake 11 / Poached quince, bay cream 12 / Three cheeses, oatcakes 16', at = (price) => checkContent({ host: 'Vesper', sections: [{ name: 'Dessert', items: [{ name: 'Olive oil cake', price: '11' }, { name: 'Poached quince', more: 'bay cream', price }, { name: 'Three cheeses', more: 'oatcakes', price: '16' }] }] }, 'list', { design: asked(words), lang: 'en', kind: 'Menu' })
  assert.deepEqual(at('12').bad, [])
  assert.deepEqual(at('11').bad.map(({ part }) => part), ['sections.0.items.1.price'])
})
test('a number in words is the number they gave', () => {
  const design = asked('card for my grandparents 50th anniversary', 'card')
  assert.equal(writtenFault('Fifty years together', { design }), null)
  assert.match(writtenFault('Forty years together', { design }), /a number/)
})
test('the size of the page is no word for it', () => {
  const said = (words, ...texts) => leftOut(texts, asked(words)).map((one) => one.said)
  assert.ok(!said('Title slide for my presentation "What the Tide Tables Knew". 16:9, navy', 'What the Tide Tables Knew').some((one) => /16/.test(one)))
  assert.ok(said('flyer for the race, start 10:45', 'The race').some((one) => /10:45/.test(one)))
})
test('a phone goes with what there is to do, and what is told of their own family is not printed', () => {
  assert.equal(placedIn({ title: 'Fresh paint', facts: [], act: 'Call for an estimate' }, 'post', [{ said: '555-0147', why: 'a phone of theirs' }]).content.act, 'Call for an estimate: 555-0147')
  const card = placedIn({ front: 'Happy 50th anniversary', inside: 'We love you both.' }, 'card', [{ said: 'my grandparents 50th anniversary', why: 'a number of theirs' }])
  assert.equal(card.content.inside, 'We love you both.')
  assert.deepEqual(card.left, ['my grandparents 50th anniversary'])
  assert.equal(placedIn({ line: 'A story of the sea.' }, 'cover', [{ said: 'room 4', why: 'a number of theirs' }]).content.line, 'A story of the sea. Room 4.')
})
test('the small words that fell out of a fact come back, and nothing else changes', () => {
  const words = 'Yard sale flyer, Saturday and Sunday Feb 6 and 7, 8am to 2pm, 77 Quail Run Rd, Bend. Cash only'
  assert.equal(asWritten('Saturday Sunday Feb 6 and 7', words), 'Saturday and Sunday Feb 6 and 7')
  assert.equal(asWritten('Saturday Feb 6', words), null)
  assert.equal(asWritten('Saturday and Sunday Feb 6 and 7', words), null)
  const out = polished({ title: 'Yard sale', day: 'Saturday Sunday Feb 6 and 7', place: 'Bend', address: '77 Quail Run Rd', what: [] }, 'event', { design: asked(words) })
  assert.deepEqual([out.day, out.place, out.address], ['Saturday and Sunday Feb 6 and 7', '77 Quail Run Rd, Bend', undefined])
  const hall = polished({ title: 'Swap', place: 'Union Hall', address: '40 Mill Lane', what: [] }, 'event', { design: asked('flyer for a swap at Union Hall, 40 Mill Lane') })
  assert.deepEqual([hall.place, hall.address], ['Union Hall', '40 Mill Lane'])
})
test('a warning half in capitals is set as one, and letters that stand for words stay', () => {
  const notes = polished({ title: 'Surprise', notes: [{ text: 'DO NOT tell him' }, { text: 'BYOB please' }] }, 'invite', { design: asked('surprise party for Ivo, DO NOT tell him. BYOB please', 'invitation') }).notes
  assert.deepEqual(notes.map(({ text }) => text), ['Do not tell him', 'BYOB please'])
})
test('the language is read from small words of each: an English "a" is no French one', () => {
  assert.equal(langOf('Housewarming! Priya + Tom have a kitchen. bring a plant'), 'en')
  assert.equal(langOf('Pendaison de crémaillère à Lyon, samedi à 19 h, apportez une plante'), 'fr')
  assert.equal(langOf('Fiesta de la escuela, sábado a las 5 en el patio'), 'es')
})
test('a workshop has no hills behind it', () => {
  assert.ok(!ids('flyer pour un atelier de reliure, mercredi 17 mars').includes('event/over-the-hill'))
  assert.ok(ids('flyer for a day at the farm').includes('event/over-the-hill'))
})
test('what the title says stands once', () => {
  const post = polished({ title: 'Closed for inventory', facts: [{ value: 'Closed for inventory Jan 11 and 12' }, { value: 'Back Wednesday at 9' }] }, 'post', { design: asked('insta post: closed for inventory jan 11 and 12, back wednesday at 9') })
  assert.deepEqual(post.facts.map(({ value }) => value), ['Jan 11 and 12', 'Back Wednesday at 9'])
  const event = polished({ title: 'Open mic night', what: [{ text: 'Open mic' }, { text: 'No open mic fee' }] }, 'event', { design: asked('poster for open mic night. no open mic fee') })
  assert.deepEqual(event.what.map(({ text }) => text), ['No open mic fee'])
})
test('two people who marry are one line, and an age is said to a stranger', () => {
  const words = 'Wedding invitation. Bartholomew Featherstonehaugh and Alexandria Papadimitriou-Vandenberg, June 19, 2027'
  const both = polished({ lead: 'You are invited', title: 'Bartholomew Featherstonehaugh', line: 'And Alexandria Papadimitriou-Vandenberg', day: 'June 19, 2027' }, 'invite', { design: asked(words) })
  assert.equal(both.title, 'Bartholomew Featherstonehaugh and Alexandria Papadimitriou-Vandenberg')
  assert.equal(both.line, undefined)
  assert.equal(polished({ title: 'Our wedding', line: 'And dancing after' }, 'invite', { design: asked('Wedding invitation, and dancing after') }).line, 'And dancing after')
  const noor = polished({ title: 'Babysitting', what: [{ text: 'She is 16' }, { text: 'Has first aid' }] }, 'event', { design: asked('babysitting flyer for my daughter Noor she is 16, has first aid') })
  assert.deepEqual(noor.what.map(({ text }) => text), ['16 years old', 'Has first aid'])
})
test('a cat is missing since a day, a fair is on it', () => {
  const day = (words, content) => { const design = asked(words), kind = kindFor(design); return complete({ what: [], ...content }, { design, kind, family: 'event', lang: 'en', now: NOW }).labels.day }
  assert.equal(day('Flyer for a lost cat. Biscuit, missing since January 8. Call 555-0142', { title: 'Lost cat', day: 'January 8', reach: '555-0142' }), 'Missing since')
  assert.equal(day('Flyer for a lost cat. Biscuit, missing since January 8. Call 555-0142', { title: 'Lost cat', day: 'Missing since January 8', reach: '555-0142' }), 'When')
  assert.equal(day('flyer for the county fair, January 8, Hollis Park', { title: 'County fair', day: 'January 8', place: 'Hollis Park' }), 'Day')
})
test('what there is counts when nobody gave more, and a page with nothing still asks', () => {
  const whole = (words, content, label) => { const design = asked(words, label), kind = kindFor(design); return complete(content, { design, kind, family: 'event', lang: 'en', now: NOW }) }
  const sale = whole('sale sign for the shop window! Winter coats 40% off, ends Sunday January 24', { title: 'Winter coats 40% off', day: 'Ends Sunday January 24', what: [{ text: 'Winter coats 40% off' }] }, 'sign')
  assert.deepEqual([sale.reach, sale.place], [null, null])
  assert.ok(whole('poster for a chess night', { title: 'Chess night', what: [] }).day.sample)
})
test('capitals with a mark over them keep clear of the line above, and others stand as close as they did', () => {
  const tall = (text) => { const c = { page: { width: 816, height: 1056 }, u: 1, color: { ink: '#000000' }, type: { head: { family: 'Anton', weight: 400, size: [60, 80, 100], tall: 0.98, caps: true, balance: true, spacing: 0 } } }; return lay([{ name: 'a', tree: T('title', text, 'head') }], c).notes[0].style.lineHeight }
  assert.equal(tall('Spring music by Dvorak and Price for everybody'), 0.98)
  assert.ok(tall('Spring music by Dvořák and Price for everybody') > 1.05)
})

// ---- a sentence, an hour and a phone where they belong -------------------------------------------------------------------------------

const right = (words, content, family = 'invite', lang = 'en') => polished(content, family, { design: asked(words, family === 'invite' ? 'invitation' : 'flyer'), lang })
test('a first line that waits for the event is whole over a name; one that ends in its own word stays', () => {
  const words = 'Invitation for the wedding of Ana Ruiz and Marc Bell, May 8', lead = (text, lang) => right(words, { lead: text, who: 'Ana Ruiz and Marc Bell', title: 'Wedding', notes: [] }, 'invite', lang).lead
  assert.equal(lead('With joy, you are invited to'), 'With joy, you are invited')
  assert.equal(lead('Please join us for the'), 'Please join us')
  assert.equal(lead('Con alegría invitamos al', 'es'), 'Con alegría les invitamos')
  assert.equal(lead('Con alegría te invitamos a', 'es'), 'Con alegría te invitamos')
  assert.equal(lead('You are invited to celebrate with'), 'You are invited to celebrate with')
  assert.equal(lead('You are invited'), 'You are invited')
})
test('the hour of the bus stays the hour of the bus; the hour of the dinner stays the dinner\'s', () => {
  const trip = right('invitation: choir trip! March 5-7, Lake Arrow. van leaves 7:15 from the church. bring a coat', { title: 'Choir trip', day: 'March 5-7', time: '7:15', place: 'Lake Arrow', notes: [{ text: 'Van leaves from the church' }, { text: 'Bring a coat' }] })
  assert.deepEqual([trip.time, trip.notes.map(({ text }) => text)], [undefined, ['Van leaves 7:15 from the church', 'Bring a coat']])
  const dinner = right('invitation: supper for the choir, March 5 at 7:15 in the garden. shuttle from the church', { title: 'Supper', day: 'March 5', time: '7:15', notes: [{ text: 'Shuttle from the church' }] })
  assert.deepEqual([dinner.time, dinner.notes[0].text], ['7:15', 'Shuttle from the church'])
})
test('where the bus leaves from is no address of the place; the address of the place stays', () => {
  const words = 'invitation: choir trip! March 5-7, Lake Arrow. van leaves 7:15 from the church. bring a coat', base = { title: 'Choir trip', day: 'March 5-7', place: 'Lake Arrow', address: 'The church' }
  const said = right(words, { ...base, time: 'van leaves 7:15', notes: [{ text: 'Bring a coat' }] }), bare = right(words, { ...base, time: '7:15', notes: [{ text: 'Bring a coat' }] })
  assert.deepEqual([said.time, said.address, said.notes.length], ['Van leaves 7:15 from the church', undefined, 1])
  assert.deepEqual([bare.time, bare.address, bare.notes.map(({ text }) => text)], [undefined, undefined, ['Van leaves 7:15 from the church', 'Bring a coat']])
  const lodge = right('invitation: choir trip! March 5-7 at 7:15, Lake Arrow, 12 Shore Road. van from the church', { ...base, time: '7:15', address: '12 Shore Road', notes: [{ text: 'Van from the church' }] })
  assert.deepEqual([lodge.time, lodge.address], ['7:15', '12 Shore Road'])
})
test('what they said stands once: a line of ours that says it again goes, one that says something else stays', () => {
  const words = 'Invitation, our wedding, May 8. Dinner and dancing after', of = (line) => right(words, { title: 'Our wedding', line, notes: [{ text: 'Dinner and dancing after' }] }).line
  assert.equal(of('Dinner and dancing will follow the ceremony'), undefined)
  assert.equal(of('We cannot wait to see you'), 'We cannot wait to see you')
})
test('"send a text" beside the phone to text goes; "call for an estimate" stays', () => {
  const words = 'flyer: dog walking, $12 a walk, text 555-0163', of = (act, reach = 'Text 555-0163') => right(words, { title: 'Dog walking', what: [], act, reach }, 'event').act
  assert.equal(of('Send a text'), undefined)
  assert.equal(of('Book a first walk'), 'Book a first walk')
  assert.equal(of('Call for an estimate', 'Call 555-0163'), 'Call for an estimate')
})
test('over "Ends Sunday" stands when, over a day the day', () => {
  const label = (day) => { const design = asked('flyer for our shop sale, ends Sunday January 24', 'flyer'); return complete({ title: 'Sale', day, what: [] }, { design, kind: kindFor(design), family: 'event', lang: 'en', now: NOW }).labels.day }
  assert.equal(label('Ends Sunday January 24'), 'When')
  assert.equal(label('Sunday January 24'), 'Day')
})
test('lanterns are for the evening, a shop window for a shop, hills not for a lesson indoors', () => {
  const school = ids('flyer for health day at Maple School, Tuesday March 2'), show = ids('flyer for the talent show at Maple School, Friday 7pm')
  assert.ok(!school.includes('event/lantern-night') && !school.includes('event/sale-window') && school.includes('event/one-big-thing'), school.join())
  assert.ok(show.includes('event/lantern-night'), show.join())
  assert.ok(ids('flyer for the opening of our bakery, Saturday').includes('event/sale-window'))
  assert.ok(!ids('I help people with computers. Need a flyer for the community center, Tuesdays 10 to 12, room 3').includes('event/over-the-hill'))
  assert.ok(ids('I help people with kites. Need a flyer for the park, Tuesdays 10 to 12').includes('event/over-the-hill'))
})
test('nobody comes to a dog walker: the phone is what is large; where there is a day and a place they are', async () => {
  const size = async (words, more, id) => (await make(words, { words: { title: 'Dog walking', line: '', price: '$12 a walk', what: [], act: '', reach: 'Text 555-0163', ...more }, thing: 'dog', lang: 'en', choices: [] })).find(({ ready }) => ready.template === id).notes.find(({ text }) => /555-0163/.test(text ?? '')).style.fontSize
  for (const id of ['event/one-big-thing', 'event/pattern-night']) {
    const [alone, beside] = [await size('Dog walking flyer, $12 a walk, text 555-0163', {}, id), await size('Dog walking flyer, $12 a walk, Saturday, Elm Park, text 555-0163', { day: 'Saturday', place: 'Elm Park' }, id)]
    assert.ok(alone > beside * 1.3, `${id}: ${beside} → ${alone}`)
  }
})
test('a menu without prices stands in the middle as its names do, one with prices on both sides', async () => {
  const { fill } = await import('../web/app/server/design/ready/lib/fill.mjs'), template = (await TEMPLATES.find(({ id }) => id === 'list/diner').load()).default
  const at = (price) => fill(template, { labels: {}, thing: 'cup', host: 'Fern', sections: [{ name: 'Mains', items: [{ name: 'Leek pie', price }, { name: 'Bean soup' }] }, { name: 'Sweet', items: [{ name: 'Plum tart' }] }] }, { size: 'letter' }).pages[0].notes.find(({ text }) => text === 'Leek pie').style.textXAlign
  assert.equal(at(undefined), 'middle')
  assert.equal(at('9'), 'left')
})
test('a line to write on is drawn once; a row of strokes nobody asked us to draw stays', () => {
  const design = asked('swim badge for the kids. leave lines for the name and the date', 'certificate')
  assert.equal(plainMarks('Name ________', design), 'Name')
  assert.equal(plainMarks('Coach ________', design), 'Coach ________')
  assert.equal(plainMarks('Name ________', asked('badge for the kids', 'certificate')), 'Name ________')
})
