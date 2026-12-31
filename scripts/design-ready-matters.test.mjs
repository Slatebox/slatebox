// Which of their messages a finished page is made of (server/design/ready/gathered.mjs). The agent names them; here a stand-in does, rightly,
// wrongly or not at all, by pairs: every occasion beside every other one, in every way people ask. A message that was not named is in
// nothing the page is made of: not in its words and not in what passes as given.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { askFill, fillRequest } from '../web/app/server/design/ready/ask.mjs'
import { about, behind, notOn, numbered, lostOf, owedOf, remarksIn } from '../web/app/server/design/ready/gathered.mjs'
import { apartSaid } from '../web/app/server/design/ready/reply.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

const NOW = new Date('2026-12-28T18:00:00Z')
// [what it is, how it is told, its facts], each with facts no other one has
const OCCASIONS = [
  ['birthday party', 'Our daughter Mia turns 6 on June 5, birthday party at 2pm, 12 Elm St. RSVP to Jen 555-0101', ['Mia', 'June 5', '2pm', '12 Elm St', 'Jen', '555-0101']],
  ['garage sale', 'We have a garage sale Saturday 8am, 40 Oak Ave. Cash only, ask for Burt 555-0102', ['Saturday', '8am', '40 Oak Ave', 'Burt', '555-0102']],
  ['bake sale', 'The PTA bake sale is Friday at 3:15, Hollis Hall. Email tara@pta.example', ['Friday', '3:15', 'Hollis Hall', 'tara@pta.example']],
  ['choir concert', 'Choir concert March 3 at 7pm in St. Brendan Church, $12 at the door', ['March 3', '7pm', 'Brendan', '$12']],
  ['chili cook-off', 'Our chili cook-off is January 30, noon at VFW Lodge 246, 18 Mill Road. Call Dana 555-0119', ['January 30', 'Lodge 246', '18 Mill Road', 'Dana', '555-0119']],
  ['book club', 'Book club meets Tuesdays at 6:30 in the Alder Room. Ask Priya, 555-0133', ['Tuesdays', '6:30', 'Alder Room', 'Priya', '555-0133']],
  ['lost dog', 'Lost dog! Brown lab named Biscuit, last seen May 9 on Pine Loop, call 555-0144', ['Biscuit', 'May 9', 'Pine Loop', '555-0144']],
  ['soccer tryouts', 'Soccer tryouts April 11, 9:45am, Field 7. Bring shin guards. Coach Okafor 555-0155', ['April 11', '9:45am', 'Field 7', 'Okafor', '555-0155']],
  ['yoga class', 'Yoga class Wednesdays 5:30pm at Willow Studio, $15 a class, Lena teaches', ['Wednesdays', '5:30pm', 'Willow Studio', '$15', 'Lena']],
  ['retirement dinner', 'Retirement dinner for Harold on October 17 at 6pm, The Ivy Grill, RSVP by October 1 to Sue', ['Harold', 'October 17', 'Ivy Grill', 'Sue']],
  ['venta de garaje', 'Venta de garaje el 14 de agosto a las 10h, Calle Sol 22, llamar a Rosa 555-0166', ['14 de agosto', '10h', 'Calle Sol 22', 'Rosa', '555-0166']],
  ['Flohmarkt', 'Flohmarkt am 21. Juli um 11 Uhr, Lindenplatz 9, Fragen an Jochen 0170 5550177', ['21. Juli', '11 Uhr', 'Lindenplatz 9', 'Jochen', '0170 5550177']],
]
const NEW = [
  (x) => `Make a flyer for this: ${x}`, (x) => `Can you make a flyer for this? ${x}`, (x) => `Thanks for that! Now a flyer: ${x}`, (x) => `Thanks! Now make a flyer for it: ${x}`, (x) => `${x}. Make a flyer for it`,
  (x) => `Now a poster. ${x}`, (x) => `Also a flyer, ${x}`, (x) => `Another flyer please: ${x}`, (x) => `flyer: ${x}`, (x) => `Use this for a flyer: ${x}`, (x) => `Turn this into a flyer: ${x}`, (x) => `Make a flyer with this info: ${x}`,
  (x) => `Make a flyer. ${x}. Make it colorful`, (x) => `Love it, thank you for that. Next, a poster. ${x}`, (x) => `the same for this one: ${x}`, (x) => `Make a flyer for it, but for this: ${x}`,
  (x) => `Gracias por eso. Ahora un cartel: ${x}`, (x) => `Haz un cartel con esto: ${x}`, (x) => `Danke dafür! Jetzt ein Flyer: ${x}`, (x) => `Mach daraus einen Flyer: ${x}`, (x) => `Noch ein Plakat bitte: ${x}`, (x) => `Fais une affiche avec ça : ${x}`,
]
// the other matter by its name alone
const NAMED = [(x) => `Now a flyer for our ${x}`, (x) => `Make a flyer for the ${x}. Make it colorful`, (x) => `Thanks for that! Also a poster for the ${x}, it is free`, (x) => `Ahora un cartel para ${x}`, (x) => `Jetzt ein Flyer für ${x}`]
const SAME = [
  () => 'Make a flyer for it', () => 'make a flyer', () => 'now as a poster', () => 'Now a poster please', () => 'the same for Instagram', () => 'Thanks! Now make a flyer for it', () => 'Make a flyer for it, in blue', () => 'Make a flyer for it and add balloons', () => 'Turn that into a flyer',
  () => 'make it a flyer', () => 'Make a flyer for this, please', () => 'Make an elegant flyer', () => 'another flyer, bigger', () => 'Can you make a flyer with that?', () => 'Use this for a flyer', () => 'Make a flyer with this info',
  (x) => `Make a flyer for the ${x}`, (x) => `${x} flyer`, () => 'Haz un cartel para eso', () => 'Ahora un cartel', () => 'Mach einen Flyer dafür', () => 'Mach daraus ein Plakat', () => 'Fais une affiche pour ça', () => 'Faça um cartaz para isso',
]
const slateOf = (text) => text.split(/(?<=[.!,]) /).map((line, i) => ({ options: { id: `n${i}`, text: line } }))
const asked = (message, earlier, { board = [], made = [] } = {}) => behind(designContext(designOf('flyer'), message, { nodes: board }, NOW, earlier.map((one) => ({ message: one, reply: 'Done.' }))), made)
const passes = (design) => [design.words, ...design.turns, design.known, design.gave.files, ...design.gave.earlier].join('\n')
const kinds = (facts, text) => facts.filter((fact) => text.includes(fact))
/** Told in so many messages, the way people do: cut where a sentence or a comma ends. */
function cut(told, count) {
  const bits = told.split(/(?<=(?<!\d)[.!]|,) /), out = Array.from({ length: Math.min(count, bits.length) }, () => [])
  bits.forEach((bit, i) => out[Math.min(out.length - 1, Math.floor(i * out.length / bits.length))].push(bit))
  return out.map((list) => list.join(' '))
}
// (the name stands in the first, the rest comes in any order)
const orders = ([first, ...rest]) => [[first, ...rest], ...(rest.length > 1 ? [[first, ...[...rest].reverse()], [first, ...rest.slice(1), rest[0]]] : [])]

test('a message that was not named: none of it is on the page, nor read as given, whatever the request says', () => {
  const seen = new Set(), wrong = []
  for (const [name, told, facts] of OCCASIONS) for (const [other, text] of OCCASIONS) {
    if (name === other) continue
    for (const [ways, say] of [[NEW, text], [NAMED, other]]) for (const way of ways) for (const board of [[], slateOf(told)]) {
      const message = way(say), design = asked(message, [`${told}. Make an invitation`], { board }), carried = kinds(facts, passes(about(design, { about: [numbered(design).n] }, NOW)))
      seen.add(`${told}|${message}|${board.length > 0}`)
      if (carried.length) wrong.push(`${name} → ${message}: ${carried.join(', ')}`)
    }
  }
  assert.ok(seen.size > 6500, `${seen.size} different cases`)
  assert.deepEqual([wrong.length, wrong.slice(0, 12)], [0, []], `of ${seen.size}`)
})

test('told in 1, 2, 3 and 5 messages, in any order: every fact of the matter that was named, none of the one beside it', () => {
  const seen = new Set(), wrong = []
  for (const [name, told, facts] of OCCASIONS) for (const [other, text, own] of OCCASIONS) for (const count of [1, 2, 3, 5]) for (const parts of orders(cut(told, count))) for (const before of [true, false]) for (const way of SAME) {
    if (name === other) continue
    const message = way(name), beside = cut(text, count), earlier = before ? [...beside, ...parts] : [...parts, ...beside], from = before ? beside.length : 0
    const design = about(asked(message, earlier), { about: [...parts.map((_, i) => from + i + 1), earlier.length + 1] }, NOW), kept = kinds(facts, design.words), carried = kinds(own, passes(design))
    seen.add(`${earlier.join('|')}|${message}`)
    if (kept.length < facts.length || carried.length) wrong.push(`${earlier.join(' / ')} → ${message}: lost ${facts.filter((one) => !kept.includes(one)).join(', ')}, of the other ${carried.join(', ')}`)
  }
  assert.ok(seen.size > 25000, `${seen.size} different cases`)
  assert.deepEqual([wrong.length, wrong.slice(0, 8)], [0, []], `of ${seen.size}`)
})

test('an agent that names nothing, or a number there is not: the request, and what came after the last finished page', () => {
  const [[, party, partyFacts], [, sale, saleFacts]] = OCCASIONS, wish = `${party}. Make an invitation`, parts = cut(sale, 5)
  for (const answer of [undefined, null, {}, { about: [] }, { about: 'all' }, { about: [99] }, { about: [1, 99] }, { about: ['1'] }, { about: [1.5] }, { about: [0] }, { about: [1, 7], takesFrom: [12] }]) {
    const design = about(asked('make a flyer please', [wish, ...parts], { made: [wish] }), answer, NOW), said = JSON.stringify(answer)
    assert.deepEqual([kinds(saleFacts, design.words), kinds(partyFacts, passes(design)), design.apart], [saleFacts, [], []], said)
    // right behind the page: what it was made of
    assert.deepEqual(kinds(partyFacts, about(asked('now as a poster', [wish], { made: [wish] }), answer, NOW).words), partyFacts, said)
    // a request with facts of its own stands alone, and what they told and has no page yet is named to them
    const own = about(asked(`Make a flyer for this: ${sale}`, [party]), answer, NOW)
    assert.deepEqual([kinds(partyFacts, passes(own)), own.apart], [[], [party]], said)
  }
})

test('what they told and is not on the page is said, but not what has its page already', () => {
  const [[, party], [, sale]] = OCCASIONS, four = cut(sale, 5)
  assert.deepEqual(about(asked('make a flyer please', four), { about: [1, 3, 4, 5] }, NOW).apart, [four[1]])
  assert.deepEqual(about(asked('make a flyer please', four), { about: [five(four)] }, NOW).apart, four.filter((one) => /\d|Saturday/.test(one)))
  assert.deepEqual(about(asked(`Now a flyer: ${sale}`, [party], { made: [party] }), { about: [2] }, NOW).apart, [])
  assert.deepEqual(about(asked('make a flyer please', [party], { made: [party] }), { about: [2] }, NOW).apart, [party], 'a page with nothing of theirs on it')
  assert.equal(apartSaid([party, sale], 'de'), 'Das habe ich weggelassen: “Our daughter Mia turns…”. Gehört es auf diese Seite, sag es mir.')
  assert.equal(apartSaid(['555-0133', 'cash only'], 'en'), 'I left this out: “cash only”. If it belongs on this page, tell me.')
  assert.equal(apartSaid([], 'en'), '')
})
const five = (list) => list.length + 1

test('one thing taken over from another matter counts as given and is owed by nobody', () => {
  const [[, party]] = OCCASIONS, design = about(asked('Make a flyer for our bake sale on February 6 at the same place', [party]), { about: [2], takesFrom: [1] }, NOW)
  assert.match(design.known, /12 Elm St/); assert.doesNotMatch(design.words, /Elm|Mia/); assert.deepEqual(design.apart, [])
})

test('the agent reads the messages numbered, the request last, and an ordinary request is asked as before', () => {
  const kind = { id: 'flyer', name: 'Flyer' }, ask = (design) => askFill({ family: 'event', design, kind, offered: [], now: NOW, maxTokens: 7000 })
  const design = asked('make a flyer please', ['Garage sale on Saturday', 'Starts 8am'], { made: ['Garage sale on Saturday'] }), read = fillRequest({ design: about(design, null, NOW), kind, offered: [], now: NOW }), fill = ask(design)
  assert.deepEqual([read.earlierMessages, read.request, read.requestNumber, read.saidBefore], [[{ n: 1, text: 'Garage sale on Saturday' }, { n: 2, text: 'Starts 8am' }], 'make a flyer please', 3, undefined])
  assert.deepEqual([fill.functions[0].parameters.properties.about.items.enum, fill.functions[0].parameters.properties.takesFrom.items.enum], [[1, 2, 3], [1, 2]])
  assert.match(fill.system, /row of matters/)
  const plain = ask(asked('make a flyer for our garage sale', []))
  assert.equal(plain.functions[0].parameters.properties.about, undefined); assert.doesNotMatch(plain.system, /row of matters/)
})

test('only a number or a day that something later put right is taken out of what they told', () => {
  const before = ['Garage sale June 12, 8am', 'cash only', 'no, 9am'], put = (noLonger, earlier = before, message = 'make a flyer please') => { const design = asked(message, earlier); return about(design, { about: [1, 2, 3, 4].slice(0, earlier.length + 1), noLonger }, NOW).words.split('\n')[1] }
  assert.equal(put(['8am']), 'Garage sale June 12,')
  // nothing said after it, said again after it, no number, not theirs, or no list at all: it stays
  for (const [old, earlier, message] of [[['9am']], [['cash only']], [['Garage sale']], [['10am']], [[null, {}, '']], ['8am'], [['8am'], ['Garage sale June 12, 8am'], 'make a flyer please'], [['8am'], ['Garage sale June 12, 8am', 'not 9am, 8am']]]) assert.equal(put(old, earlier, message), 'Garage sale June 12, 8am', JSON.stringify(old))
  assert.equal(put(['8am'], ['Garage sale June 12, 8am'], 'a flyer for it, but at 9am'), 'Garage sale June 12,')
  // of its kind: an hour by an hour or a number that stands alone, an address by no hour
  for (const [later, gone] of [['no, at 9', true], ['from 10 to 2', true], ['19:30', true], ['ab 9 Uhr', true], ['à 17h', true], ['no, 9', true], ['kids under 6', false], ['we are 9', false], ['kids under 6 get a balloon', false], ['it moved to 40 Oak Ave', false], ['tickets are $9', false], ['on June 14', false], ['call 555-0119', false]]) assert.equal(put(['8am'], ['Garage sale June 12, 8am', later]), gone ? 'Garage sale June 12,' : 'Garage sale June 12, 8am', later)
  // where the kind of the later one is not clear, both stay and they are asked; where it is plainly another kind, nobody is
  const unsure = (old, later) => about(asked('make a flyer please', ['Garage sale June 12, 8am, 40 Oak Ave', later]), { about: [1, 2, 3], noLonger: [old] }, NOW).unsure
  assert.deepEqual([unsure('8am', 'kids under 6'), unsure('8am', 'we are 9'), unsure('8am', 'tickets are $9'), unsure('8am', 'no, 9am'), unsure('40 Oak Ave', 'from 8 to 2')], [['8am'], ['8am'], undefined, undefined, undefined])
  for (const [later, gone] of [['from 8 to 2', false], ['8 am', false], ['sorry, 42 Oak Ave', true]]) assert.equal(put(['40 Oak Ave'], ['Garage sale at 40 Oak Ave', later]), gone ? 'Garage sale at' : 'Garage sale at 40 Oak Ave', later)
})

test('what is only said to us is owed to nobody, but never a number, a day, an address, a name or a condition, nor a whole message', () => {
  const page = 'Garage Sale\nSaturday\n9 to 2\n48 Birch Lane', said = (piece, toUs, lang = 'en', message = 'make a flyer please', earlier = []) => { const design = about(asked(message, earlier), null, NOW); return owedOf(piece, remarksIn(toUs, page, design, lang)).trim() }
  assert.deepEqual([said('Hi there', ['Hi there! Hope you can help.']), said('loud music and make it cheerful', ['make it cheerful']), said('es soll fröhlich aussehen', ['Es soll fröhlich aussehen.'], 'de'), said('I am worried nobody will come', ['I am worried nobody will come'])], ['', 'loud music and', '', ''])
  // whatever the agent says of these, in all five languages
  for (const [piece, lang = 'en'] of [['call Lou 555-0142'], ['on Saturday'], ['am Samstag', 'de'], ['lou@example.org'], ['$5'], ['RSVP to Jen'], ['cash only'], ['bring a chair'], ['no dogs'], ['free entry'], ['nur Barzahlung', 'de'], ['Eintritt frei', 'de'], ['Anmeldung bei Jana', 'de'], ['solo efectivo', 'es'], ['entrée libre', 'fr'], ['só dinheiro', 'pt']]) assert.notEqual(said(piece, [piece], lang), '', piece)
  // the request read back, one message that is all of it, and words they did not say
  assert.equal(said('loud music', ['Garage sale flyer, Saturday, 48 Birch Lane, loud music, keep it simple']), 'loud music')
  assert.equal(said('loud music', ['flyer for the garage sale, loud music, keep it simple']), 'loud music')
  assert.notEqual(said('Make a flyer for the garage sale and say loud music', ['Make a flyer for the garage sale and say loud music'], 'en', 'Make a flyer for the garage sale and say loud music'), '')
  assert.equal(said('loud music', ['loud music'], 'en', 'make a flyer please', ['Garage sale', 'loud music']), 'loud music')
  assert.deepEqual([said('loud music', ['loud and clear']), said('loud music', ['usic']), said('loud music', ['', '!']), said('loud music', [])], ['loud music', 'loud music', 'loud music', 'loud music'])
})

test('long texts of one kind of sign are read at once: letters, numbers, spaces, remarks', () => {
  const from = performance.now()
  for (const long of ['a'.repeat(20_000), '1 '.repeat(10_000), ' '.repeat(20_000), 'no wait '.repeat(2500), '9-'.repeat(10_000)]) {
    const design = asked('make a flyer please', ['Garage sale June 12, 8am', long, 'no, 9am'])
    about(design, { about: [1, 2, 3, 4], noLonger: ['8am'] }, NOW); owedOf(long, remarksIn([long], long, design)); lostOf(design, 'Garage sale', [long])
  }
  assert.ok(performance.now() - from < 10_000, `${Math.round(performance.now() - from)} ms`)
})
