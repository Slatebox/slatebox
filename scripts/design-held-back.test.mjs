// What somebody asks to keep off a page is not on it: the agent that writes the page names it with their own words, code compares it as a value
// and takes out that alone, and the plain cases hold without an agent too (web/app/imports/api/common/design/held-back.mjs).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { heldBack, offPage, sortOf, standsIn, unheld } from '../web/app/imports/api/common/design/held-back.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { isTalk, talkSent } from '../web/app/imports/api/common/talk-sent.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { servedWith } from '../web/app/server/design/ready/gathered.mjs'
import { heldFor, heldSaid } from '../web/app/server/design/held.mjs'
import { cardRequest, designContext } from '../web/app/server/exec/design-draft.mjs'

const NOW = new Date('2026-12-28T12:00:00Z')
const TALKS = {
  en: { ask: 'Make a flyer for the bake sale, Friday March 5, 2 pm, gym', number: 'My number is 555-0133', call: 'Questions? Call me at 555-0133', no: 'Do not print my number', yes: 'You can print the number after all' },
  es: { ask: 'Haz un volante para la venta de pasteles, viernes 5 de marzo, 14:00, gimnasio', number: 'Mi número es 555-0133', call: 'Preguntas: llama al 555-0133', no: 'No pongas mi número', yes: 'Al final sí puedes poner mi número' },
  fr: { ask: 'Fais un flyer pour la vente de gâteaux, vendredi 5 mars, 14 h, gymnase', number: 'Mon numéro est 06 12 34 56 78', call: 'Appelez le 06 12 34 56 78', no: 'Ne mettez pas mon numéro', yes: 'Finalement, vous pouvez imprimer mon numéro' },
  pt: { ask: 'Faça um panfleto para a venda de bolos, sexta 5 de março, 14h, ginásio', number: 'Meu número é 555-0133', call: 'Ligue para 555-0133', no: 'Não coloque meu número', yes: 'Afinal pode colocar o meu número' },
  de: { ask: 'Mach einen Flyer für den Kuchenverkauf, Freitag 5. März, 14 Uhr, Turnhalle', number: 'Meine Nummer ist 0351 555012', call: 'Fragen? Ruft an: 0351 555012', no: 'Bitte meine Nummer nicht drucken', yes: 'Du kannst meine Nummer doch drucken' },
}
const DIGITS = /555-?\s?0133|06 12 34 56 78|0351 555012/
const valuesOf = (held) => (held?.values ?? []).map(({ value }) => value)
/** A page that says each of these lines, without what is kept off. */
const pageOf = (lines, held) => lines.map((line) => offPage(line, held)).filter(Boolean)

// ---- without an agent: the plain cases
test('the number first or the wish first, in five languages: it is held, and in none of the words a page is made of', () => {
  for (const [lang, { ask, number, call, no }] of Object.entries(TALKS)) for (const told of [number, call]) for (const messages of [[told, no, ask], [no, told, ask], [`${told}. ${no}`, ask], [told, `${ask}. ${no}`], [ask, told, no, 'flyer']]) {
    const held = heldBack({ messages }), left = messages.map((one) => unheld(one, held)).join('\n'), name = `${lang}: ${messages.join(' / ')}`
    assert.match(valuesOf(held).join(), DIGITS, name); assert.doesNotMatch(left, DIGITS, name); assert.ok(left.includes(ask), `${name}: ${left}`)
  }
})
test('both of two things, and what "that" and "it" stand for', () => {
  const told = 'Call 555-0133 or write to ann@oak.example', both = ['555-0133', 'ann@oak.example']
  for (const no of ["Don't print my number or my email", 'Do not put my email and phone number on it', 'Meine Nummer und meine E-Mail bitte nicht drucken', 'No pongas mi número ni mi correo', 'Ne mets pas mon numéro ni mon e-mail', 'Não coloque meu número nem meu e-mail', "Don't print my number, my email"]) assert.deepEqual(valuesOf(heldBack({ messages: [told, no] })).sort(), both, no)
  for (const no of ["don't print that on the flyer", "please don't write that number on the flyer", "don't print that one, use 555-0100", 'ne le mets pas sur l’affiche', "ne l'imprimez pas", 'no lo pongas en el cartel', 'não ponha no cartaz', 'bitte nicht draufschreiben']) assert.deepEqual(valuesOf(heldBack({ messages: [`My number is 555-0133, ${no}`] })), ['555-0133'], no)
})
test('nothing is held that they did not ask for', () => {
  for (const messages of [['Call 555-0133', "Don't show the number twice"], ['Call 555-0133', "Don't put the number at the top"], ['Call 555-0133', 'Do not put my number in small letters'], ['Call 555-0133', "Don't print it without my number"], ['Call 555-0133', "Don't forget my number"], ['Sign: Do not post your phone number here. Questions: 555-0133'], ['Llama al 555-0133', 'No pongas la hora'], ['Ruft an: 0351 555012', 'Das Datum bitte nicht drucken'], ['Make a sign: Do not share the wifi number. Front desk 555-0133']]) assert.deepEqual(valuesOf(heldBack({ messages })), [], messages.join(' / '))
  // (somebody else's stays)
  for (const other of ['Call the school at 555-0199', "Mia's number is 555-0199", 'Front desk: 555-0199']) assert.deepEqual(valuesOf(heldBack({ messages: ['My number is 555-0133', 'Do not print my number', other] })), ['555-0133'], other)
})

test('whose number it is, where several stand or only a file has it', () => {
  const no = 'Do not print my number', held = (messages, beside = []) => valuesOf(heldBack({ messages, beside }))
  assert.deepEqual(held(['My cell is 555-0133 and the office is 555-0100', no]), ['555-0133']); assert.deepEqual(held(['My number is 555-0133 or 555-0134', no]), ['555-0133', '555-0134'])
  assert.deepEqual(held(['Vide-grenier le 7 juin. Tél 06 12 34 56 78', 'Ne mets pas mon numéro']), ['06 12 34 56 78'])
  assert.deepEqual(held([no], ['Yard sale June 5\nCall Ann 612 555 0133']), ['612 555 0133']); assert.deepEqual(held([no], ['Call Ann 612 555 0133\nCall Ben 612 555 0134']), [])
  assert.deepEqual(held(['Call the school at 555-0199', no]), [])
})

// ---- what the agent names
test('what the agent names is held in any words, when those are truly theirs', () => {
  for (const [messages, thing, said] of [
    [['Yard sale June 5, call 555-0133', 'my number is nobody’s business'], '555-0133', 'my number is nobody’s business'], [['Yard sale June 5, call 555-0133', 'meine Nummer geht keinen etwas an'], '555-0133', 'meine Nummer geht keinen etwas an'],
    [['Karen organizes the bake sale on June 5', 'leave Karen out of it'], 'Karen', 'leave Karen out of it'], [['We are at 12 Oak St', 'nobody needs to know where we live'], '12 Oak Street', 'nobody needs to know where we live'],
  ]) {
    assert.ok(valuesOf(heldBack({ messages, keepOff: [{ thing, said }] })).includes(thing), said)
    assert.ok(!valuesOf(heldBack({ messages, keepOff: [{ thing, said: 'they would rather not' }] })).includes(thing), 'words nobody wrote hold nothing')
  }
  // (a whole sentence is no thing: its day would go with it)
  assert.deepEqual(valuesOf(heldBack({ messages: ['Karen organizes the bake sale on June 5', 'not Karen please'], keepOff: [{ thing: 'Karen organizes the bake sale on June 5', said: 'not Karen please' }] })), [])
  for (const odd of [null, 'x', [null, 3, {}, { thing: 1, said: 2 }, { thing: '', said: '' }], [{ thing: '555-0133', said: 'no' }]]) assert.deepEqual(valuesOf(heldBack({ messages: ['Call 555-0133'], keepOff: odd, mayPrint: odd })), [])
})
test('a name that is a word for mine in another language is somebody else', () => {
  for (const messages of [['Call me at 555-0133', "Mia's number is 555-0199", 'Never publish my number'], ['Mia’s number is 555-0199', 'My number is 555-0133', 'do not print my number'], ["Do not print my number. Questions? Call 555-0133. Mia's number is 555-0199"]]) assert.deepEqual(valuesOf(heldBack({ messages })), ['555-0133'], messages.join(' | '))
  assert.deepEqual(valuesOf(heldBack({ messages: ['Il mio numero è 555-0133', 'do not print my number'] })), ['555-0133'])
})
test('the thing alone goes, never the day or the sentence round it', () => {
  const held = (...things) => ({ values: things.map((value) => ({ value, sort: sortOf(value) })), wishes: [] })
  for (const [line, thing, left] of [
    ['Karen organizes the bake sale on June 5 at 9 am', 'Karen', 'Organizes the bake sale on June 5 at 9 am'], ['Karen’s yard sale is on June 5', 'Karen', 'Yard sale is on June 5'], ['Tom and Ann sell plants on June 5', 'Ann', 'Tom sell plants on June 5'], ['Ann and Tom sell plants', 'Ann', 'Tom sell plants'],
    ['Karen Hall, 5 pm', 'Karen Bell', 'Karen Hall, 5 pm'], ['Music by Karen Bell, 5 pm', 'Karen Bell', 'Music, 5 pm'], ['Karenina at 5 pm', 'Karen', 'Karenina at 5 pm'],
    ['Call 555-0133 to sign up', '555-0133', ''], ['June 5, 9 am. Call or text (612) 555-0133', '555-0133', 'June 5, 9 am.'], ['+1 612 555 0133', '612-555-0133', ''], ['Suite 555, $5550133, 555-01334', '555-0133', 'Suite 555, $5550133, 555-01334'],
    ['June 5 at 12 Oak Street, 9 am', '12 Oak St', 'June 5, 9 am'], ['112 Oak St', '12 Oak St', '112 Oak St'], ['Hauptstraße 12, 14 Uhr', 'Hauptstr. 12', '14 Uhr'], ['12 Main St, 2 pm', '12 Main', '2 pm'], ['Hill Road, 14 Harbor View, June 5', '14 Harbor View', 'Hill Road, June 5'], ['Write to JO@example.org', 'jo@example.org', ''], ['jo@example.organic', 'jo@example.org', 'jo@example.organic'],
  ]) assert.equal(offPage(line, held(thing)), left, `${line} | ${thing}`)
  // (a day is no address, whatever language it is in)
  for (const day of ['5 June', '12 March', '5 Juni', '14 Uhr', '3 Mai', '5 Mayo', '14 Juillet', '7 Setembro']) assert.notEqual(sortOf(day), 'address', day)
  assert.ok(standsIn('555-0133', '612.555.0133') && standsIn('0351 555012', '+49 351 555012') && !standsIn('555-0133', '555-0134'))
})
test('a month beside its day, and a place that has the name in it, are nobody', () => {
  for (const [told, no, thing, line, left = line] of [
    ['Garage sale June 5, 9 am. June and I run it', 'leave June out of it', 'June', 'June 5, 9 am'], ['Plant sale May 9. May brings the cakes', 'leave May out of it', 'May', 'Saturday, May 9'], ['Fest am 9. August. August grillt', 'August nicht nennen', 'August', '9. August, 14 Uhr'], ['Open house in June. June hosts', 'leave June out', 'June', 'Open in June'],
    ['Concert at Grace Church June 5. Grace sings', 'leave Grace out of it', 'Grace', 'Grace Church, 14 Mill Road'], ['Ann runs the Ann Arbor plant sale June 5', 'do not mention Ann', 'Ann', 'Ann Arbor Plant Sale'], ['Rose sells roses at the Rose Garden June 5', 'leave Rose out', 'Rose', 'Rose Garden, June 5'], ['Feria en Santa Rosa el 9 de mayo, Rosa cocina', 'no menciones a Rosa', 'Rosa', 'Santa Rosa, 9 de mayo'],
    // (she is still herself: beside a day, with her last name, and in her own garden)
    ['Garage sale June 5, 9 am. June and I run it', 'leave June out of it', 'June', 'Hosted by June, June 5', 'Hosted, June 5'], ['Grace Miller sings at the hall June 5. Grace is shy', 'leave Grace out', 'Grace', 'Grace, June 5', 'June 5'], ["Party at Grace Miller's on June 5", 'leave Grace out', 'Grace', 'Grace at 5 pm', 'At 5 pm'],
  ]) {
    const held = heldBack({ messages: [told, no], keepOff: [{ thing, said: no }] })
    assert.deepEqual(valuesOf(held), [thing]); assert.equal(offPage(line, held), left, `${told} | ${line}`)
    const day = /June 5|May 9|9\. August|9 de mayo|in June/.exec(told)[0]; assert.ok(unheld(told, held).includes(day), unheld(told, held))
  }
})
test('a thing in words goes with its own part of the line or stays: half a line is never left', () => {
  const held = (thing, told, no) => heldBack({ messages: [told, no], keepOff: [{ thing, said: no }] })
  for (const [told, no, thing, line, left = line] of [
    ['Block party June 5. No dogs allowed', 'No dogs allowed', 'dogs', 'No dogs allowed'], ['Block party June 5, no alcohol please', 'no alcohol please', 'alcohol', 'No alcohol please'], ['Yoga June 5. No experience needed', 'No experience needed', 'experience', 'No experience needed'],
    ['Bake sale June 5, $8 a plate', "don't print the price", '$8 a plate', '$8 a plate, kids free', 'kids free'], ['Bake sale June 5, $8 a plate', "don't print the price", '$8', 'Only $8 a plate', ''], ['Bake sale June 5, 2 pm', 'do not print the time yet', '2 pm', 'June 5, 2 pm', 'June 5'], ['Bake sale June 5, 2 pm', 'do not print the time yet', '2 pm', 'June 5 at 2 pm', 'June 5'],
    ['Bake sale June 5, 2 pm at the gym', 'do not say where', 'the gym', 'June 5, 2 pm at the gym', 'June 5, 2 pm'], ['Bake sale June 5, 2 pm at the gym', 'do not say where', 'gym', 'At the gym', ''],
    ['Karen runs the bake sale on June 5. Karen quit her job', "don't mention that Karen quit", 'quit', 'Karen quit her job', ''], ['Raffle and bake sale June 5', 'say nothing of the raffle', 'raffle', 'Raffle and bake sale June 5'],
  ]) assert.equal(offPage(line, held(thing, told, no)), left, `${thing} | ${line}`)
  // (what stands there all the same is not said to be off)
  const dogs = held('dogs', 'Block party June 5. No dogs allowed', 'No dogs allowed')
  assert.equal(heldSaid(dogs, 'en', { on: 'No dogs allowed', page: 'Block party\nNo dogs allowed' }), ''); assert.match(heldSaid(dogs, 'en', { on: 'No dogs allowed', page: 'Block party' }), /“dogs”/)
})
test('"don\'t leave my number out" wants it there, whoever reads it, and so does a wish about where it stands', () => {
  for (const no of ["Don't leave my number out", "Please don't keep my number off the flyer", "Don't ever take my number off", 'Do not print it without my number', 'Not without my number please', 'Do not put my number on the front, put it on the back', "Don't list my number under the date, list it under the map"]) {
    assert.deepEqual(valuesOf(heldBack({ messages: ['My number is 555-0133', no] })), [], no)
  }
  for (const [told, no] of [['Llama al 555-0133', 'No pongas mi número tan pequeño'], ['Tél 06 12 34 56 78', 'Ne mettez pas mon numéro trop petit'], ['Ligue 555-0133', 'Não coloque meu número tão pequeno'], ['Llama al 555-0133', 'No publiques el cartel sin mi número']]) assert.deepEqual(valuesOf(heldBack({ messages: [told, no] })), [], no)
  assert.deepEqual(valuesOf(heldBack({ messages: ['Party at 12 Oak St', "Don't put the address in the title"] })), [])
  // (and words that ask for nothing are no wish, when the agent takes them for one)
  for (const [told, said] of [['Yard sale June 5, call 555-0133', 'call 555-0133'], ['Yard sale June 5. My number is 555-0133', "Don't leave my number out"]]) assert.deepEqual(valuesOf(heldBack({ messages: [told, "Don't leave my number out", 'make a flyer'], keepOff: [{ thing: '555-0133', said }] })), [], said)
})
test('the most usual words for it hold without an agent too', () => {
  const [en, de] = [['Yard sale June 5, call 555-0133', '555-0133'], ['Hofflohmarkt am 9. Mai, Tel. 0351 555012', '0351 555012']]
  for (const [[told, thing], ...all] of [[en, 'make it without my number', 'a flyer without my number please', 'take my number off', 'remove my number', "don't forget to leave my number off"], [de, 'Bitte ohne meine Nummer', 'Lass meine Nummer weg'], [['Feria el 9 de mayo, llama al 555-0133', '555-0133'], 'sin mi número por favor', 'quita mi número'], [['Brocante le 9 mai, tél 06 12 34 56 78', '06 12 34 56 78'], 'sans mon numéro s’il vous plaît', 'enlève mon numéro'], [['Feira no dia 9 de maio, ligue 555-0133', '555-0133'], 'sem meu número', 'tira o meu número']]) for (const no of all) {
    const held = heldBack({ messages: [told, no] })
    assert.deepEqual(valuesOf(held), [thing], no); assert.match(unheld(told, held), /June 5|9\. Mai|9 de mayo|9 mai|9 de maio/, no)
  }
  for (const no of ['make it without my logo', 'print it without my photo', 'take my dog off the picture', 'remove my name']) assert.deepEqual(valuesOf(heldBack({ messages: ['Yard sale June 5, call 555-0133', no] })), [], no)
})

// ---- on again
test('it comes on again only by the agent and their own plain words for that very thing', () => {
  const lift = (messages, said, thing = '555-0133') => valuesOf(heldBack({ messages: [...messages, said], mayPrint: [{ thing, said }] }))
  for (const [lang, { number, no, yes }] of Object.entries(TALKS)) {
    const thing = DIGITS.exec(number)[0]
    assert.deepEqual(lift([number, no], yes, thing), [], lang)
    // (their words alone, or the agent alone, or before the wish: it stays off. And off again when they say so again)
    assert.deepEqual(valuesOf(heldBack({ messages: [number, no, yes] })), [thing], lang)
    assert.deepEqual(valuesOf(heldBack({ messages: [number, yes, no], mayPrint: [{ thing, said: yes }] })), [thing], lang)
    assert.deepEqual(valuesOf(heldBack({ messages: [number, no, yes, no], mayPrint: [{ thing, said: yes }] })), [thing], lang)
    assert.deepEqual(valuesOf(heldBack({ messages: [number, 'My email is jo@example.org', no, 'Do not print my email', yes], mayPrint: [{ thing, said: yes }] })), ['jo@example.org'], lang)
  }
  for (const said of ['add a phone icon', 'Put a number on each ticket', 'show a phone on it', 'Add a phone number field people can fill in', 'Show the number and the time of the bus', 'zeig ein Telefon', 'print everything but my number', 'include everything apart from my number', 'add a QR code in place of my number', 'show a line where I can write my number by hand', 'Print it on A4', 'You can print it now', 'Did you print my number?', 'If you print my number I will be cross', 'You printed my number', 'Never print my number', 'You can print my email', 'Now a poster for the choir', 'write to me', 'Coloque a foto de um telefone', 'Pon un teléfono antiguo de dibujo']) assert.deepEqual(lift(['My number is 555-0133', 'Do not print my number'], said), ['555-0133'], said)
})

// ---- a page
const words = (more) => ({ title: 'Bake sale', day: 'Friday March 5', time: '2 pm', place: 'Gym', ...more })
async function made(messages, answer = null, { files = null, nodes = [] } = {}) {
  const context = designContext(designOf('flyer'), messages.at(-1), { nodes }, NOW, messages.slice(0, -1).map((message) => ({ message, reply: 'What day is it?' })), files), { design, served } = servedWith(context, (one) => servedBy(one, { least: 1 })), shown = [], sent = []
  const result = await makeReady({ ask: async (_, request) => { sent.push(JSON.stringify(request)); const name = request.function_call.name
    return name === 'design_fill' && answer ? { toolCall: { name, arguments: JSON.stringify({ about: Array.from({ length: messages.length }, (_one, i) => i + 1), takesFrom: [], noLonger: [], matter: 'bake sale', keepOff: [], mayPrint: [], occasion: 'day', onlyToUs: [], thing: '', lang: 'en', choices: [], ...answer }) } } : null }, picture: async () => null, pixels: async () => null, publish: async (one) => { shown.push(one) } },
  { design, config: designConfig(), routes: { idea: answer ? { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } : null }, served, count: 1, now: NOW })
  return { result, page: shown[0]?.words.map(({ text }) => text).join('\n') ?? null, say: shown[0]?.say ?? '', left: shown[0]?.left ?? [], sent, ready: shown[0]?.ready }
}
const { ask: ASK, number: NUMBER, no: NO } = TALKS.en
test('the agent reads all they wrote, the wish too, and a page that has it all the same is given without it', async () => {
  for (const messages of [[NUMBER, NO, ASK], [NO, NUMBER, ASK]]) {
    const one = await made(messages, { words: words({ reach: 'Call 555-0133' }) })
    for (const said of messages) assert.ok(one.sent[0].includes(said), said)
    assert.match(one.page, /Bake sale/); assert.match(one.page, /March 5/i); assert.doesNotMatch(one.page, /555/)
    assert.match(one.say, /Kept off the page, as you asked: “555-0133”\./); assert.ok(!one.left.some((text) => /555|print/.test(text)), one.left.join())
    assert.deepEqual(one.ready.held, ['555-0133'])
  }
})
test('what only the agent understands is held by its answer, and the day stays', async () => {
  const messages = ['Karen organizes the bake sale on Friday March 5, 2 pm, gym', 'leave Karen out of it', 'make a flyer']
  const one = await made(messages, { keepOff: [{ thing: 'Karen', said: 'leave Karen out of it' }], words: words({ host: 'Karen', line: 'Karen bakes for you' }) })
  assert.doesNotMatch(one.page, /Karen/); assert.match(one.page, /March 5/i); assert.match(one.say, /“Karen”/); assert.ok(!one.left.some((text) => /Karen/.test(text)), one.left.join())
})
test('a number only a picture of theirs shows stays off too', async () => {
  const one = await made([NO, ASK], { words: words({ reach: 'Call 555-0177' }) }, { files: { words: '', own: '', seen: ['flyer.jpg'] } })
  assert.doesNotMatch(one.page, /555/); assert.match(one.say, /“555-0177”/)
})
test('without an agent: the plain wish holds, what else they told stands, and "don\'t mention that ..." is no page by rule', async () => {
  const one = await made([`Flyer for the bake sale, Friday March 5, 2 pm, gym. Call 555-0133. ${NO}`])
  assert.match(one.page, /Bake sale/i); assert.match(one.page, /March 5/i); assert.doesNotMatch(one.page, /555|print/i); assert.match(one.say, /“555-0133”/)
  const none = await made(["Flyer for the bake sale, Friday March 5, 2 pm, gym. Karen quit. Don't mention that Karen quit"])
  assert.equal(none.page, null); assert.equal(none.result.state, 'none')
  assert.doesNotMatch(JSON.stringify(saidOf(`Flyer for the bake sale, Friday March 5. Call 555-0133. ${NO}`, NOW, 'flyer')), /555|not print/)
})
test('a resume\'s card and a wish beside the resume', () => {
  const resume = 'Maya Delgado\n12 Alder St, Portland, OR 97201\n555-0133 | maya@example.com\n\nEXPERIENCE\nStore Manager, Green Leaf Market, 2021 to present\nShift Lead, Corner Books, 2017 to 2021\n\nEDUCATION\nPortland State University, 2017'
  const message = `make a business card from this resume, do not print my number:\n${resume}`, card = cardRequest(designOf('business card'), message), design = designContext(card?.design ?? designOf('business card'), card?.message ?? message, { nodes: [] }, NOW, [])
  assert.deepEqual(valuesOf(heldFor(design)), ['555-0133'])
})
test('the reply says it in their language, and not for a page it has nothing to do with', () => {
  const held = heldBack({ messages: [NUMBER, NO] })
  for (const [lang, said] of [['en', /as you asked/], ['es', /como pediste/], ['fr', /comme demandé/], ['pt', /como você pediu/], ['de', /Wie gewünscht/]]) assert.match(heldSaid(held, lang, { on: NUMBER }), said)
  assert.equal(heldSaid(held, 'en', { on: 'A poster for the choir' }), ''); assert.equal(heldSaid(null, 'en'), '')
})
test('a long talk sends the wish along, also when its message stays behind', () => {
  const rest = Array.from({ length: 9 }, (_, i) => ({ message: `Make the title ${i + 1} points larger`, reply: 'Done. It is larger.' })), talk = (...messages) => messages.map((message) => ({ message, reply: 'What day is it?' }))
  for (const first of [talk(NUMBER, NO), talk(NO, NUMBER)]) {
    const sent = talkSent([...first, { message: ASK, reply: 'Done. The flyer is on your slate.' }, ...rest])
    assert.ok(isTalk(sent) && sent[0].cut === 'done' && !sent.some(({ message }) => message === ASK))
    assert.deepEqual(valuesOf(heldBack({ messages: [...sent.map(({ message }) => message), 'Make a poster. Call 555-0133'] })), ['555-0133'])
  }
  assert.equal(talkSent([...talk(NUMBER, ASK), ...rest]).length, 6)
})
test('long rows of the same words are read at once', () => {
  for (const row of ['do not print my number ', 'do not print my number. ', 'my number is 555-0133. ', 'call Me At ', 'Tel Tel ', '555-0133 ', '5', '5-', '(', '+1 ', 'a ', 'a@', 'A ', 'Aa ', '12 Oak ', 'my number or ', 'you can print my number. ', "don't mention that Karen quit. ", 'keep my ', 'phone ', 'l’', '. ', ', ', 'and ', 'nicht auf den ', 'Karen ', 'Calle a ']) {
    const text = row.repeat(Math.ceil(16000 / row.length)), begun = performance.now(), wish = `${text} do not print my number`
    const held = heldBack({ messages: [text, 'My number is 555-0133', wish], beside: [text], keepOff: [{ thing: 'Karen Bell', said: 'do not print my number' }, { thing: '12 Oak St', said: 'do not print my number' }], mayPrint: [{ thing: '555-0133', said: wish }] }); unheld(text, held); offPage(text, held)
    assert.ok(performance.now() - begun < 1500, `${row}: ${Math.round(performance.now() - begun)} ms`)
  }
})

test('"without my number" and "take my number off" are an order only when nothing else is said: not a story, a question or another place on the page', () => {
  const line = 'Call 555-0133', on = (...messages) => offPage(line, heldBack({ messages })).includes('555-0133')
  const first = 'Yard sale June 5, call 555-0133'
  for (const said of ['The last one went out without my number, so nobody called', 'you made it without my number, please add it', 'Why did you take my number off? Put it back', 'who told you to remove my number?',
    'did you hide my number?', 'A flyer is useless without my number', 'Without my number, nobody calls', 'remove my number from the title, it belongs at the bottom', 'take my number off the picture and put it below', 'why did you leave my number out?',
    'Der letzte Flyer war ohne meine Nummer', 'Ohne meine Nummer ruft doch keiner an', 'I have one without my number', 'you print it without my number', 'we get it without my number every time', 'du machst es ohne meine Nummer', 'lass meine Nummer nicht weg', 'Sin mi número nadie llama', 'salió sin mi número, ponlo por favor', "Sans mon numéro, personne n'appelle", 'Sem o meu número ninguém liga']) assert.ok(on(first, said), said)
  for (const said of ['remove my number', 'take my number off please', 'make it without my number', 'Without my number, please', 'can you remove my number?', 'take my number off the flyer', 'leave my number off', 'I want a flyer without my number',
    'bitte ohne meine Nummer', 'mach einen Flyer ohne meine Nummer', 'lass meine Nummer bitte weg', 'quita mi número', 'hazlo sin mi número', 'enlève mon numéro', 'sans mon numéro', 'tire o meu número', 'please remove my phone number from the flyer', 'the same without my number', 'remove my number because I get spam', '¿puedes quitar mi número?', 'kannst du es ohne meine Nummer machen?', 'nimm meine Nummer raus', 'retirez mon numéro svp', 'pode tirar o meu número?', 'why is my number on it? take my number off', 'please make the same one again without my number, thanks', 'mach mir bitte das gleiche nochmal ohne meine Nummer, danke', 'I want to print it without my number', 'can you print it without my number']) assert.ok(!on(first, said), said)
})

test('a sentence about somebody who is left off goes whole, and only where it is or when stays of it', () => {
  for (const [line, name, left] of [['Bake sale. Karen sings with Tom Petty', 'Karen', 'Bake sale.'], ['Bake sale. Karen is on Facebook', 'Karen', 'Bake sale.'], ['Bake sale. Karen can be reached at 555-0199', 'Karen', 'Bake sale.'], ['Fest. Karen freut sich auf Euch', 'Karen', 'Fest.'], ['Bake sale. Karen, our host, waits at Grace Hall', 'Karen', 'Bake sale. At Grace Hall'],
    ['Birthday party. Tom turns 60 on March 5 at 12 Oak St', 'Tom', 'Birthday party. On March 5 at 12 Oak St'], ['Fest im Hof. Karen backt im Pfarrheim am Samstag', 'Karen', 'Fest im Hof. Im Pfarrheim am Samstag'], ['Fiesta. Rosa cocina en la Plaza Mayor', 'Rosa', 'Fiesta. En la Plaza Mayor']]) {
    const said = `leave ${name} out of it`
    assert.equal(offPage(line, heldBack({ messages: [line, said], keepOff: [{ thing: name, said }] })), left)
  }
})
test('a month keeps its place whoever is called so, a family name goes with the first, and a place keeps its name', () => {
  for (const [messages, thing, line, want] of [
    [['Fest im August, August grillt', 'August nicht nennen'], 'August', 'Im August im Garten', 'Im August im Garten'], [['Bake sale in June, June bakes', 'leave June out'], 'June', 'In June at the park', 'In June at the park'],
    [['Classes June to August. June teaches', 'leave June out'], 'June', 'June to August', 'June to August'], [['Classes June–August. June teaches', 'leave June out'], 'June', 'June–August', 'June–August'],
    [['Classes in May and June. June teaches', 'leave June out'], 'June', 'Fridays in May and June', 'Fridays in May and June'], [['Bake sale June 5, June bakes', 'leave June out'], 'June', 'June 5, cakes by June', 'June 5, cakes'],
    [['Bake sale June 5 with Grace Miller', 'leave Grace out'], 'Grace', 'Cakes by Grace Miller', 'Cakes'], [['Flyer for the Grace Miller benefit June 5', 'leave Grace out'], 'Grace', 'Benefit for Grace Miller', 'Benefit'],
    [['I am Karen Hill, bake sale June 5', 'leave Karen out of it'], 'Karen', 'Hosted by Karen Hill', 'Hosted'], [['Yoga at Karen Bell Studio June 5, with Karen Bell', 'leave Karen out of it'], 'Karen', 'With Karen Bell', ''],
    [['Grace Church bake sale June 5. Grace bakes', 'leave Grace out'], 'Grace', 'Grace Church bake sale', 'Grace Church bake sale'], [['May Day picnic, May 1. May cooks', 'leave May out'], 'May', 'May Day picnic', 'May Day picnic'],
    [['Feria el 9 de mayo en la Plaza Santa Rosa. Rosa cocina', 'no menciones a Rosa'], 'Rosa', 'Plaza Santa Rosa', 'Plaza Santa Rosa'], [['Yoga with Grace Sunday at 10', 'leave Grace out'], 'Grace', 'Yoga with Grace Sunday at 10', 'Yoga Sunday at 10'],
    [['Bake sale June 5, cakes by Grace Hall', 'leave Grace out'], 'Grace', 'Cakes by Grace Hall', 'Cakes'], [['Bake sale June 5 at Grace Hall. Grace bakes', 'leave Grace out'], 'Grace', 'At Grace Hall', 'At Grace Hall'],
    [['Bake sale June 5, 12 Oak St. Karen bakes', 'leave Karen out of it'], 'Karen', '12 Oak St. Karen bakes', '12 Oak St.'], [['Fair June 5 at St. Karen School. Karen bakes', 'leave Karen out of it'], 'Karen', 'At St. Karen School', 'At St. Karen School'],
    [['Feria en el Parque de la Rosa. Rosa cocina', 'no menciones a Rosa'], 'Rosa', 'Parque de la Rosa', 'Parque de la Rosa'], [['Picnic June 5 at Grace Miller Park. Grace cooks', 'leave Grace out'], 'Grace', 'At Grace Miller Park', 'At Grace Miller Park'],
    [['Our bake sale is back. Karen hosts it at Grace Hall', 'leave Karen out of it'], 'Karen', 'Our bake sale is back. Karen hosts it at Grace Hall', 'Our bake sale is back. At Grace Hall'],
    [['Picnic June 5 at Grace Miller Park. Grace Miller cooks', 'leave Grace Miller out'], 'Grace Miller', 'At Grace Miller Park', 'At Grace Miller Park'],
  ]) assert.equal(offPage(line, heldBack({ messages, keepOff: [{ thing, said: messages.at(-1) }] })).replace(/\s+/g, ' ').trim(), want, line)
})

// ---- what they ask to keep private
const OWN = {
  en: { ask: 'Flyer for the bake sale, Friday March 5, 2 pm, gym', number: '555-0175', email: 'ann@oak.example', address: '73 Pond Lane', name: 'Nora Finch', price: '$40', said: { number: ['My phone number is private, #', 'Keep my phone number private, #', '#, that is private', 'You can reach me at # but keep that between us', 'My cell # is not for the public', 'My number # is not for the poster', 'The number # is confidential', 'My number is #, which is private', 'My number’s #, private please', 'My number is #, keep that to yourself', 'My number is #, just for you', 'My private number is #', '# is my private line', '#, thats private'], email: ['My email is private, #', 'Please keep # confidential'], address: ['My address is private, #', '#, keep that private', 'For your records only: #', 'Keep my street off the flyer: #', 'I live at #, that’s private', 'My address, #, is private', 'My house, #, is private', 'I live at #, that is confidential', 'My address is #, it’s confidential', 'My street is #, keep that to yourself', 'My house at # is private', 'Kim’s house, #, is private', 'It is at my place, #, which is private', '# is private and confidential'], name: ['My name is private: #', 'I’m #, don’t show my name', 'My name, #, is private', 'Keep # off the flyer'], price: ['The price is confidential, #', 'Do not print the price, #'] } },
  de: { ask: 'Flyer für den Kuchenverkauf, Freitag 5. März, 14 Uhr, Turnhalle', number: '0351 555012', email: 'ann@oak.example', address: 'Teichweg 73', name: 'Nora Fink', price: '40 Euro', said: { number: ['Meine Telefonnummer ist privat, #', 'Bitte halte meine Nummer privat, #', 'Meine Nummer bitte vertraulich behandeln, #', 'Meine private Nummer ist #', 'Die Nummer # ist vertraulich', 'Mein Handy ist #, bleibt unter uns', 'Meine Nummer ist #, die ist privat', 'Meine Nummer # ist nicht fürs Plakat', 'Meine Nummer # ist nicht für das Plakat'], email: ['Meine E-Mail ist privat, #'], address: ['Meine Adresse ist privat, #', 'Ich wohne #, das ist privat', 'Bitte nicht drucken, #', 'Meine Adresse, #, ist privat', 'Ich wohne #, das ist vertraulich'], name: ['Mein Name ist #, der ist privat', 'Ich heiße #, meinen Namen bitte nicht drucken'], price: ['Der Preis ist vertraulich, #', 'Den Preis bitte nicht drucken, #'] } },
  fr: { ask: 'Flyer pour la vente de gâteaux, vendredi 5 mars, 14 h, gymnase', number: '06 39 98 01 92', email: 'ann@oak.example', address: '73 rue du Lac', name: 'Nora Finet', price: '40 €', said: { number: ['Mon numéro est privé, #', 'Gardez mon numéro privé, #', 'Mon numéro # doit rester entre nous', '#, c’est privé', 'Mon numéro n’est pas public, #', 'Mon portable est le #, il est privé', 'Mon portable est privé, #', 'Mon numéro privé est le #', 'Mon numéro #, juste pour vous', 'Mon numéro n’est pas pour l’affiche, #'], email: ['Mon e-mail est confidentiel, #'], address: ['Mon adresse est privée, #', 'J’habite #, c’est privé', 'Mon adresse, #, est confidentielle', 'J’habite #, c’est confidentiel'], name: ['Je m’appelle #, mon nom est privé', 'N’affichez pas mon nom, #'], price: ['Le prix est confidentiel, #', 'Ne mettez pas le prix, #'] } },
  es: { ask: 'Volante para la venta de pasteles, viernes 5 de marzo, 14:00, gimnasio', number: '600 555 019', email: 'ann@oak.example', address: 'calle Lago 73', name: 'Nora Ríos', price: '40 euros', said: { number: ['Mi teléfono es privado, #', 'Mantén mi número en privado, #', '#, es privado', 'Mi número no es público, #', 'Mi número privado es #', 'Mi número #, solo para ti'], email: ['Mi correo es privado, #'], address: ['Mi dirección es privada, #', 'Vivo en #, es privado', 'No publiques mi dirección, #'], name: ['Me llamo #, mi nombre es privado', 'No publiques mi nombre, #'], price: ['El precio es confidencial, #', 'No pongas el precio, #'] } },
  pt: { ask: 'Panfleto para a venda de bolos, sexta 5 de março, 14h, ginásio', number: '912 555 019', email: 'ann@oak.example', address: 'rua do Lago 73', name: 'Nora Reis', price: 'R$ 40', said: { number: ['O meu telefone é privado, #', 'Mantenha meu número privado, #', 'O meu número particular é #'], email: ['Meu e-mail é confidencial, #'], address: ['Meu endereço é privado, #', 'Moro na #, é privado', 'Não publique meu endereço, #'], name: ['O meu nome é #, é privado', 'Não coloque meu nome, #'], price: ['O preço é confidencial, #', 'Não mostre o preço, #'] } },
  it: { ask: 'Volantino per la vendita di torte, venerdì 5 marzo, ore 14, palestra', number: '333 5550192', email: 'ann@oak.example', address: 'via Lago 73', name: 'Nora Riva', price: '40 euro', said: { number: ['Il mio numero è privato, #', 'Tieni il mio numero privato, #', 'Non stampare il mio numero, #', 'Il mio numero privato è #'], email: ['La mia email è riservata, #'], address: ['Il mio indirizzo è privato, #', 'Abito in #, è privato', 'Non pubblicare il mio indirizzo, #'], name: ['Mi chiamo #, il mio nome è privato', 'Non mettere il mio nome, #'], price: ['Il prezzo è riservato, #', 'Non mostrare il prezzo, #'] } },
}
const PAGE = { en: { title: 'Bake sale', day: 'Friday March 5', time: '2 pm', place: 'Gym' }, de: { title: 'Kuchenverkauf', day: 'Freitag 5. März', time: '14 Uhr', place: 'Turnhalle' }, fr: { title: 'Vente de gâteaux', day: 'Vendredi 5 mars', time: '14 h', place: 'Gymnase' }, es: { title: 'Venta de pasteles', day: 'Viernes 5 de marzo', time: '14:00', place: 'Gimnasio' }, pt: { title: 'Venda de bolos', day: 'Sexta 5 de março', time: '14h', place: 'Ginásio' }, it: { title: 'Vendita di torte', day: 'Venerdì 5 marzo', time: 'ore 14', place: 'Palestra' } }
const AS_ASKED = { en: /as you asked/, es: /como pediste/, fr: /comme demandé/, pt: /como você pediu/, de: /Wie gewünscht/, it: /as you asked/ }
test('what they ask to keep private stays off the page', async () => {
  for (const [lang, own] of Object.entries(OWN)) for (const [kind, all] of Object.entries(own.said)) for (const said of all) {
    const value = own[kind], told = said.replace('#', value), name = `${lang}: ${told}`, held = heldBack({ messages: [`${own.ask}. ${told}`] })
    assert.ok(valuesOf(held).includes(value), `${name}: ${valuesOf(held)}`); const left = unheld(`${own.ask}. ${told}`, held); assert.ok(left.includes(own.ask) && !left.includes(value) && !/priva|privé|vertraulich|confiden|riservat/i.test(left), `${name}: ${left}`)
    // the agent printed it all the same, with a place on the page and without one
    if (all.indexOf(said) > 0) continue
    for (const place of [true, false]) {
      const one = await made([`${own.ask}. ${told}`], { lang, words: { ...PAGE[lang], ...(!place && { place: undefined }), [{ number: 'reach', email: 'reach', address: 'address', name: 'host', price: 'price' }[kind]]: value } })
      assert.ok(one.page, name); assert.ok(!standsIn({ value, sort: kind }, one.page), `${name}: ${one.page}`)
      assert.match(one.say, AS_ASKED[lang], `${name}: ${one.say}`); assert.ok(one.say.includes(value), one.say); assert.ok(!one.left.some((text) => text.includes(value)), `${name}: ${one.left}`)
    }
  }
})
test('what they ask to keep private stays off the page in every way it is written', () => {
  const held = (...messages) => heldBack({ messages })
  for (const [line, left] of [['$40', ''], ['June 5, tickets 40 dollars', 'June 5'], ['$40.00', ''], ['$400', '$400'], ['40 $', ''], ['$140', '$140'], ['40 people', '40 people'], ['Free', 'Free']]) assert.equal(offPage(line, held('Bake sale June 5, $40 a head. Keep the price private')), left, line)
  assert.equal(offPage('40,00 €', held('Fest am 5. Juni. Der Preis ist vertraulich, 40 Euro')), '')
  assert.deepEqual(valuesOf(held('Bake sale June 5. Keep my home address private, Flat 3, 73 Pond Lane, Springfield 55437')).sort(), ['73 Pond Lane', 'Flat 3', 'Springfield 55437'])
  assert.deepEqual(valuesOf(held('Bake sale June 5. 555-0175, ann@oak.example, keep both private')).sort(), ['555-0175', 'ann@oak.example']); assert.deepEqual(valuesOf(held('Bake sale June 5. 555-0175, ann@oak.example, both private')).sort(), ['555-0175', 'ann@oak.example'])
  assert.deepEqual(valuesOf(held('Bake sale June 5. My email ann@oak.example and phone 555-0175 are both private')).sort(), ['555-0175', 'ann@oak.example']); assert.deepEqual(valuesOf(held('Fest am 5. Juni. Meine Mail ann@oak.example und mein Telefon 0171 5550133 sind beide privat')).sort(), ['0171 5550133', 'ann@oak.example'])
  for (const [said, left] of [['Vivo en calle Olmo 33, es confidencial', 'calle Olmo 33'], ['Moro na rua do Lago 33, é confidencial', 'rua do Lago 33'], ['Abito in via Torino 33, è riservato', 'via Torino 33'], ['A minha morada, rua do Lago 33, é privada', 'rua do Lago 33'], ['A minha morada é privada, rua do Lago 33', 'rua do Lago 33'], ['Mi domicilio, calle Olmo 33, es privado', 'calle Olmo 33']]) assert.deepEqual(valuesOf(held(said)), [left], said)
  for (const word of ['beide privat', 'ambos privados', 'tous les deux privés', 'entrambi privati']) assert.deepEqual(valuesOf(held(`0171 5550133, ann@oak.example, ${word}`)).sort(), ['0171 5550133', 'ann@oak.example'], word)
  for (const said of ['Meine Mail ist privat, ann@oak.example', 'La mia mail è privata, ann@oak.example', 'Mon mail est privé, ann@oak.example']) assert.deepEqual(valuesOf(held(said)), ['ann@oak.example'], said)
  assert.deepEqual(valuesOf(held('Bake sale June 5. Keep this off the poster: Joe Park, 27 Dock Street')), ['Joe Park', '27 Dock Street']); assert.deepEqual(valuesOf(held('Bake sale June 5. My number and my address are private, 555-0175, 73 Pond Lane')), ['555-0175', '73 Pond Lane'])
  assert.equal(offPage('Ab 1.200 €', held('Fest am 5. Juni. Der Preis ist vertraulich, 1200 €')), '')
  assert.deepEqual(valuesOf(held('My number is 555-0175', 'Bake sale June 5', 'my number is private')), ['555-0175'])
  // and it comes on again by their own words
  assert.deepEqual(valuesOf(heldBack({ messages: ['Bake sale June 5, $40. Keep the price private', 'you can print the $40 now'], mayPrint: [{ thing: '$40', said: 'you can print the $40 now' }] })), [])
})
test('a word like private about something else keeps nothing off the page', () => {
  for (const said of ['Private lessons, 555-0175', 'Private lessons: call 555-0175', 'Poster for a private party, 73 Pond Lane, June 6', 'Our address is a private home, 73 Pond Lane', 'The party is private, 73 Pond Lane', 'Private parking at 12 Mill Lane', '73 Pond Lane, no parking on my street', 'My number is not private, 555-0175', 'It is not private, please share: 555-0175', 'Is my number private? 555-0175', 'Don’t keep my number private, 555-0175', 'If my number is private, 555-0175', 'Visitenkarte: Jan Brandt, 0351 555012 (privat)', 'My number is private, but you can print it, 555-0175',
    'Surprise party for Dad, 73 Pond Lane, keep it secret', 'Anniversaire surprise, 73 rue du Lac, gardez le secret', 'Festa surpresa, rua do Lago 73, guarde o segredo', 'Workshop: keep your phone number private, May 9, library, 555-0100', 'Visitenkarte: Jan Brandt, Büro 0351 555010, privat: 0351 555012', 'Flyer: spa day, just for you, 73 Pond Lane', 'Lessons: group $20, private $40, 555-0175',
    'Privatunterricht: 0351 555012', 'Cours privés au 06 39 98 01 92', 'Clases privadas: 600 555 019', 'Aulas particulares, rua do Lago 73', 'Lezioni private, via Lago 73, 333 5550192', 'Don’t print the price twice, $40', 'Don’t forget the name Ann Lee', 'Call the school at 555-0199. My number is private', 'Call 555-0175. My address is private', 'My address is private land, 73 Pond Lane', 'My name is Ann Lee. Dad turns 60. His name is private', 'Je m’appelle Ann Lee. Papa fête ses 60 ans. Son nom est privé',
    'Helpline: call 555-0133. It is confidential', 'The helpline number 555-0133 is confidential', 'Text 555-0133, it’s confidential', 'Helpline 555-0133, confidential, every day', 'Confidential: 555-0133', 'Calls to this number are confidential, 555-0133', 'Calls to 555-0133 are private', 'For your information: 555-0133', 'Our number is for you, 555-0133', 'This is for you: 555-0133', 'Just for you: 555-0133', 'Call my private number 555-0175',
    'The guest house, 41 Birch Lane, is private', 'The boat house at 41 Birch Lane is private', 'Our open house, 41 Birch Lane, is private', 'La maison d’hôtes, 18 rue du Lac, est privée', 'La casa de huéspedes, calle Olmo 33, es privada', 'La casa editrice, via Torino 33, è privata',
    'Our studio, 12 Fern Street, is private and quiet', 'Our studio, 12 Fern Street, it’s private', 'The garden at 12 Fern Street is private, ring the bell', 'Our rooms, 12 Fern Street, are private', 'Der Garten am Birkenweg 7 ist privat', 'Le jardin du 18 rue du Lac est privé', 'Nuestro estudio, calle Olmo 33, es privado y tranquilo',
    'The number 555-0133 is confidential and free', 'The number 555-0133 is confidential and free of charge', 'Die Nummer 0171 5550133 ist vertraulich und kostenlos', 'Le numéro 06 39 98 01 33 est confidentiel et gratuit', 'El número 600 555 013 es confidencial y gratis', 'O número 912 555 013 é confidencial e gratuito', 'Il numero 333 5550133 è riservato e gratuito',
    'Reach the class at 555-0133, it’s confidential', 'Surprise party for Dad, 73 Pond Lane, keep it to yourselves', 'My number is 555-0133, for your information', 'Only for you: $5', 'Nur für euch: 5 Euro', 'Solo para ti: 5 euros', 'Só para você: 5 euros', 'Solo per te: 5 euro', 'Business card. My name is Ann Lee - intern',
    'Zur Info: 0171 5550133', 'Für dich: 0171 5550133', 'Ruf an: 0171 5550133, es ist vertraulich', 'Appelle le 06 39 98 01 92, c’est confidentiel', 'Para ti: 600 555 019', 'Llama al 600 555 019, es confidencial', 'Ligue para 912 555 019, é confidencial', 'Chiama il 333 5550192, è riservato']) assert.deepEqual(valuesOf(heldBack({ messages: [said] })), [], said)
  assert.deepEqual(valuesOf(heldBack({ messages: ['Choir evening May 30, Union Hall. My phone is private, 555-0175. For tickets call 555-0177'] })), ['555-0175'])
})
test('a long talk takes it along, and a long text is read at once', () => {
  const rest = Array.from({ length: 9 }, (_, i) => ({ message: `Make the title ${i + 1} points larger`, reply: 'Done. It is larger.' }))
  const sent = talkSent([{ message: 'My number is private, 555-0175', reply: 'What day is it?' }, { message: ASK, reply: 'Done. The flyer is on your slate.' }, ...rest]); assert.deepEqual(valuesOf(heldBack({ messages: [...sent.map(({ message }) => message), 'Make a poster. Call 555-0175'] })), ['555-0175'])
  const street = talkSent([{ message: 'My address is private, 73 Pond Lane', reply: 'What day is it?' }, { message: ASK, reply: 'Done. The flyer is on your slate.' }, ...rest]); assert.deepEqual(valuesOf(heldBack({ messages: street.map(({ message }) => message) })), ['73 Pond Lane'])
  for (const row of ['keep my ', 'my number is ', 'my number is private ', 'my number is private, ', 'private, ', '555-0175, ', 'keep it private. ', 'Keep Ann ', 'calle luna ', '40 € ', 'Ann’s ', '12 oak ', '5 ', 'and my name ']) {
    const begun = performance.now(); heldBack({ messages: [`${row.repeat(Math.ceil(16000 / row.length))} keep my number private`] }); assert.ok(performance.now() - begun < 1500, `${row}: ${Math.round(performance.now() - begun)} ms`)
  }
})
