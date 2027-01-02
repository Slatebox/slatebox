// A number, an email or a street that stands on a page while a sentence of theirs may ask to keep it off, and that the agent named in no field of its
// answer, is asked about once, that value alone. Its answer counts; without one the value stays and the reply asks: take it off or leave it on? Pages without such a value or such a sentence ask nothing (web/app/imports/api/common/design/held-back.mjs openOn, server/design/held.mjs).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { alsoHeld, heldBack, offPage, openOn } from '../web/app/imports/api/common/design/held-back.mjs'
import { askedLast, typedAnswer, wholeOf } from '../web/app/imports/api/common/ask-pane.mjs'
import { answerNow } from '../web/app/imports/api/common/design/held-asked.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { answersIn, heldSaid, offerSaid, leftOutQuietly, mayStand, notThereSaid, staysSaid, tookSaid, unsureSaid } from '../web/app/server/design/held.mjs'
import { againSaid, answersIt, askedIn, choicesIn as buttons, openIn, putsBack } from '../web/app/imports/api/common/design/held-question.mjs'
import { askMay, readMay } from '../web/app/server/design/ready/ask.mjs'
import { makeReady, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { servedWith } from '../web/app/server/design/ready/gathered.mjs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { inPlans } from '../web/app/server/design/page.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pageOf, putOn } from '../web/app/server/design/ready/gallery.mjs'
import { layoutOf } from '../web/app/server/design/ready/edit.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { checkAnswer } from './fixtures/design-ready/check.mjs'

const choicesIn = (reply) => buttons(openIn([{ message: 'x', reply }]))
const NOW = new Date('2026-12-28T12:00:00Z')
const open = (...messages) => (openOn({ texts: messages, messages }) ?? []).map(({ value }) => value)
const TOLD = 'Yard sale on Friday March 5, 2 pm, 12 Oak St. Call 555-0133'

test('a sentence that may speak of leaving something off, in five languages, has the number asked about', () => {
  for (const said of ['nobody needs my number on there', 'that stays between us', 'keep that private', 'skip the phone', 'no phone number please', "my number shouldn't be on it", "I'd rather you did not print my number", 'my number is only for you', 'remove my number and add our website oak.example',
    'die Nummer geht keinen was an', 'keine Telefonnummer bitte', 'meine Nummer ist nur für dich', 'mi número es solo para ti', 'nadie necesita mi teléfono', 'mon numéro ne regarde personne', 'mets pas mon numéro', 'meu número é só para você', 'não quero meu número no cartaz']) assert.ok(open(TOLD, said).includes('555-0133'), said)
  // (what it names is what is asked about)
  assert.deepEqual(open('Call 555-0133 or write to ann@oak.example', 'nobody needs my email'), ['ann@oak.example'])
  assert.deepEqual(open('Call 555-0133 or write to ann@oak.example', 'nobody needs that'), ['555-0133', 'ann@oak.example'])
})
test('a German "die" for the number just given is asked about, and "die" before anything else is not', () => {
  const GIVEN = 'Hofflohmarkt am 5. Juni. Meine Nummer ist 0171 2345678'
  for (const said of ['die ist nur für dich', 'die bleibt unter uns', 'die ist privat', 'die bitte nicht drucken', 'die nur für euch']) for (const talk of [[`${GIVEN}, ${said}`, 'mach einen Flyer'], [GIVEN, said]]) assert.deepEqual(open(...talk), ['0171 2345678'], talk.join(' | '))
  for (const said of ['die ist neu', 'die bitte groß', 'die gilt ab Montag', 'die ist nur am Samstag da', 'die Party ist privat', 'die Hüpfburg ist nur für die Kleinen', 'die Gäste bringen Kuchen mit', 'die Straße ist gesperrt, nicht parken']) for (const talk of [[`${GIVEN}, ${said}`, 'mach einen Flyer'], [GIVEN, said]]) assert.deepEqual(open(...talk), [], talk.join(' | '))
})
test('a number put right is asked about by its old form alone', () => {
  for (const [now, ...said] of [['555-0199', 'Dog wash, call 555-0123', 'my number is 555-0199 now, not 555-0123'], ['555-0199', 'Dog wash. Call 555-0199, not 555-0123'], ['555-0199', 'Hundewäsche, Tel. 555-0123', 'meine Nummer ist jetzt 555-0199, nicht mehr 555-0123'],
    ['555-0199', 'Llama al 555-0123', 'mi número es 555-0199, no el 555-0123'], ['555-0199', 'Appelez le 555-0123', 'mon numéro est 555-0199, pas le 555-0123'], ['555-0199', 'Ligue 555-0123', 'meu número é 555-0199, não 555-0123'], ['bo@oak.example', 'Write to bo@oak.example, not ann@oak.example']]) {
    assert.equal(openOn({ texts: [`Dog wash ${now}`], messages: said }), null, said.at(-1))
  }
  assert.deepEqual((openOn({ texts: ['Call 555-0123'], messages: ['Dog wash. Call 555-0199, not 555-0123'] }) ?? []).map(({ value }) => value), ['555-0123'])
  // (what else the sentence asks for still counts, and so does a "not" with nothing given in its place)
  assert.deepEqual(open('Call 555-0199, not 555-0123, and nobody needs my email ann@oak.example'), ['555-0123', 'ann@oak.example'])
  assert.deepEqual(open('Dog wash, call 555-0123', 'not 555-0123 on there please'), ['555-0123'])
  assert.deepEqual(openOn({ texts: ['Call 555-0199'], messages: ['Call 555-0199, not 555-0123', 'nobody needs my number'] })?.map(({ value }) => value), ['555-0199'])
})
test('an ordinary page asks nothing', () => {
  for (const said of ['Pool party March 5, 12 Oak St, call 555-0133. No dogs allowed', 'Yoga class, call 555-0133. No need to book', "Bake sale March 5, call 555-0133. Don't miss it", 'Concert May 9, 12 Oak St. No entry after 8 pm', 'Taller de pintura, llama al 555-0133. No te lo pierdas',
    'Sommerfest am 5. Juni, Tel. 0351 555012, kein Eintritt', 'Brocante le 9 mai, tél 06 12 34 56 78, pas de chiens', '20% off all mugs, call 555-0133', "Don't forget to call 555-0133", 'Vergiss nicht meine Nummer 0351 555012', 'No olvides mi número 555-0133', "N'oublie pas mon numéro 06 12 34 56 78", 'Não esqueça meu número 555-0133', 'Private piano lessons, call 555-0133', TOLD]) assert.deepEqual(open(said), [], said)
  // (nothing of the kind on the page, and what is held or let on already)
  assert.equal(openOn({ texts: ['Yard sale'], messages: [TOLD, 'nobody needs my number'] }), null)
  // (a number with no more than "confidential" beside it)
  for (const said of ['555-0175, strictly confidential', '555-0175, confidential', '555-0175 (confidential)', '555-0175. Strictly confidential.', 'Confidential: 555-0175', '555-0175 is confidential', '0171 5550175, streng vertraulich', 'Vertraulich: 0171 5550175', '0171 5550175, unter uns', '06 39 98 01 92, strictement confidentiel', 'Confidentiel : 06 39 98 01 92', '06 39 98 01 92, entre nous',
    '600 555 019, estrictamente confidencial', 'Confidencial: 600 555 019', '600 555 019, entre nosotros', '912 555 019, estritamente confidencial', '912 555 019, entre nós', '333 5550192, strettamente riservato', 'Riservato: 333 5550192', '333 5550192 è riservato', '333 5550192, tra noi', 'ann@oak.example, strictly confidential', 'The class is at my flat, 41 Birch Lane, tell nobody', 'Birkenweg 7, sag es niemandem', 'Es ist bei mir, Birkenweg 7, das soll keiner wissen', 'For you only: I live at 41 Birch Lane', 'My email is ann@oak.example, not public', 'My home phone, 555-0175, should not be shown', 'Mon mail ann@oak.example ne doit pas apparaître', 'Il mio numero è 333 5550192, non metterlo', 'Mi correo ann@oak.example no debe aparecer', 'O meu número 912 555 019 não deve aparecer', 'Strictly confidential, 555-0175']) assert.equal(open(`Dog wash. ${said}`).length, 1, said)
  for (const said of ['Call 555-0175, free and confidential', 'Confidential helpline: 555-0175', 'For you: 555-0175', 'Call 555-0175, June 5, strictly confidential']) assert.deepEqual(open(`Dog wash. ${said}`), [], said)
  assert.equal(openOn({ texts: ['Call 555-0133'], messages: [TOLD, 'nobody needs my number'], held: { values: [], wishes: [], lifted: ['555-0133'] } }), null)
  // (a number that is in none of their words is another check's matter)
  assert.equal(openOn({ texts: ['Call 555-0199'], messages: [TOLD, 'nobody needs my number'] }), null)
})
test('the question holds the values and what they wrote, and an answer is read by its number', () => {
  const request = askMay({ values: [{ value: '555-0133', sort: 'number' }], messages: [TOLD, 'nobody needs my number'], maxTokens: 2000 }, (id, slots) => `${id} ${slots?.request ?? ''}`), text = JSON.stringify(request.prompts)
  for (const part of ['555-0133', 'nobody needs my number', 'theyWrote']) assert.ok(text.includes(part), part)
  assert.equal(request.function_call.name, 'design_may')
  const said = (values) => readMay({ toolCall: { name: 'design_may', arguments: JSON.stringify({ values }) } }, [{}, {}])
  assert.deepEqual(said([{ n: 1, said: '', may: 'yes' }, { n: 2, said: 'x', may: 'no' }]), ['yes', 'no'])
  assert.deepEqual(said([{ n: 2, said: '', may: 'yes' }]), [null, 'yes']); assert.deepEqual(said([{ n: 1, may: 'yes' }, { n: 1, may: 'no' }]), ['no', null]); assert.deepEqual(readMay(null, [{}]), [null])
  // (a long talk: the newest of it)
  const long = JSON.stringify(askMay({ values: [{ value: '555-0133' }], messages: ['a'.repeat(9000), 'the last word'], maxTokens: 1 }, (id, slots) => slots?.request ?? '').prompts)
  assert.ok(long.includes('the last word') && long.length < 7500)
})

/** A page as the agent writes it that names nothing to keep off. may: its answer to the question, or null for none. */
async function made(messages, may, { words = {}, agent = true } = {}) {
  const context = designContext(designOf('flyer'), messages.at(-1), { nodes: [] }, NOW, messages.slice(0, -1).map((message) => ({ message, reply: 'ok' }))), { design, served } = servedWith(context, (one) => servedBy(one, { least: 1 })), shown = [], asked = []
  const answer = { about: messages.map((_, i) => i + 1), takesFrom: [], noLonger: [], matter: 'yard sale', keepOff: [], mayPrint: [], occasion: 'day', onlyToUs: [], thing: '', lang: 'en', choices: [], words: { title: 'Yard sale', day: 'Friday March 5', time: '2 pm', address: '12 Oak St', reach: 'Call 555-0133', ...words } }
  const result = await makeReady({
    ask: async (_, request) => {
      const { name } = request.function_call
      asked.push(name)
      if (name === 'design_check') return { toolCall: { name, arguments: JSON.stringify(checkAnswer(request)) } }
      return name === 'design_fill' ? { toolCall: { name, arguments: JSON.stringify(answer) } } : name === 'design_may' && may ? { toolCall: { name, arguments: JSON.stringify({ values: [{ n: 1, said: messages.at(-1), may }] }) } } : null
    },
    picture: async () => null, pixels: async () => null, publish: async (one) => { shown.push(one) },
  }, { design, config: designConfig(), routes: { idea: agent ? { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } : null }, served, count: 1, now: NOW })
  const [one] = shown
  return { result, page: one.words.map(({ text }) => text).join('\n'), say: one.say, left: one.left, asked, ready: one.ready }
}
const WISH = 'make a flyer, nobody needs my number on there'
test('the agent named nothing: "no" takes the number off, "yes" leaves it, and without an answer it stays and the reply asks', async () => {
  const no = await made([TOLD, WISH], 'no')
  assert.doesNotMatch(no.page, /555/); assert.match(no.page, /March 5/i); assert.match(no.page, /12 Oak St/)
  assert.match(no.say, /Kept off the page, as you asked: “555-0133”\./); assert.doesNotMatch(no.say, /could not tell/); assert.deepEqual(no.ready.held, ['555-0133'])
  assert.equal(no.asked.filter((name) => name === 'design_may').length, 1)
  const yes = await made([TOLD, 'make a flyer, the last one went out and nobody could find my number'], 'yes')
  assert.match(yes.page, /555-0133/); assert.doesNotMatch(yes.say, /Kept off|could not tell/); assert.equal(yes.ready.held, undefined)
  const none = await made([TOLD, WISH], null)
  assert.match(none.page, /555-0133/); assert.match(none.page, /March 5/i); assert.equal(none.ready.held, undefined)
  assert.match(none.say, /“555-0133” is on the page\. Take it off or leave it on\?/); assert.doesNotMatch(none.say, /as you asked/)
  assert.equal(none.asked.filter((name) => name === 'design_may').length, 2, 'asked once more, then it stays')
  assert.ok(!no.left.some((text) => /555/.test(text)))
})
test('a number the agent leaves out by itself and names nowhere: the reply says that it is not there', async () => {
  const told = 'Yard sale Friday March 5, 2 pm, 12 Oak St. My old number 555-0100 is dead, the new one is 555-0133', wish = 'make a flyer, and not with the old number', quiet = await made([told, wish], 'yes')
  assert.doesNotMatch(quiet.page, /555-0100/); assert.match(quiet.page, /555-0133/)
  assert.match(quiet.say, /Not on the page: “555-0100”\. Tell me if you want it there\./); assert.doesNotMatch(quiet.say, /as you asked|Take it off/); assert.equal(quiet.ready.held, undefined)
  // (on the page, or never spoken of: no such line)
  for (const said of ['make a flyer. No dogs please', 'make a flyer']) assert.doesNotMatch((await made([TOLD, said], null)).say, /Not on the page/)
  assert.equal(notThereSaid([{ value: '12 Oak St' }], 'en', 'Yard sale\n12 Oak\nSt'), '', 'a street in two lines is there')
  for (const [lang, line] of [['de', 'Nicht auf der Seite: “555-0133”.'], ['es', 'No está en la página: “555-0133”.'], ['fr', 'Pas sur la page : “555-0133”.'], ['pt', 'Não está na página: “555-0133”.']]) assert.ok(notThereSaid([{ value: '555-0133' }], lang, 'Yard sale').startsWith(line), lang)
  // (what is kept off as they asked is said in its own line, and not twice)
  assert.deepEqual(leftOutQuietly({ on: TOLD, messages: [TOLD, WISH], held: { wishes: [], values: [{ value: '555-0133', sort: 'number' }] } }), [])
})
test('an ordinary flyer waits for no question, and one the agent has read right neither', async () => {
  const plain = await made([TOLD, 'make a flyer. No dogs please'], 'no')
  assert.match(plain.page, /555-0133/); assert.ok(!plain.asked.includes('design_may'))
  const held = await made([TOLD, 'make a flyer. Do not print my number'], 'yes')
  assert.doesNotMatch(held.page, /555/); assert.ok(!held.asked.includes('design_may'))
})
test('the reply asks about what stands there, in five languages, and its two buttons say what they do', () => {
  for (const [lang, one, two, off, on] of [['en', 'Take it off or leave it on?', 'Take them off or leave them on?', 'Take it off', 'Leave it on'], ['es', '¿Quitar o dejar?', '¿Quitar o dejar?', 'Quitar', 'Dejar'], ['pt', 'Tirar ou deixar?', 'Tirar ou deixar?', 'Tirar', 'Deixar'],
    ['fr', 'Enlever ou laisser ?', 'Enlever ou laisser ?', 'Enlever', 'Laisser'], ['de', 'Wegnehmen oder stehen lassen?', 'Wegnehmen oder stehen lassen?', 'Wegnehmen', 'Stehen lassen']]) {
    const said = unsureSaid(['555-0133'], lang, 'Call 555-0133'), reply = `Done. ${said}`, history = [{ message: TOLD, reply }]
    assert.ok(said.includes('555-0133') && said.endsWith(one), said); assert.ok(unsureSaid(['555-0133', 'ann@oak.example'], lang).endsWith(two), lang)
    const [away, stay] = choicesIn(reply)
    assert.deepEqual([away.label, stay.label], [off, on])
    assert.deepEqual(answerNow(history, away.message), { may: 'yes', values: ['555-0133'], lang }); assert.deepEqual(answerNow(history, stay.message), { may: 'no', values: ['555-0133'], lang })
  }
  assert.equal(unsureSaid([], 'en'), ''); assert.equal(unsureSaid(['555-0133'], 'en', 'Yard sale'), '', 'it stands nowhere')
  assert.deepEqual(choicesIn('Done.'), []); assert.equal(choicesIn(unsureSaid(['555-0133', 'ann@oak.example'], 'en'))[0].label, 'Take them off')
  // (a press is not for whoever makes the page to read otherwise)
  const history = [{ message: TOLD, reply: unsureSaid(['555-0133'], 'en') }], said = choicesIn(history[0].reply)[1].message
  assert.equal(heldBack({ messages: [TOLD, said], answers: answersIn(history, said), keepOff: [{ thing: '555-0133', said }] })?.values.length, 0)
})
test('what is said on a change is asked about, with the number from before, and what was said before that is settled', () => {
  const texts = ['Yard sale', 'Call 555-0133']
  assert.deepEqual(openOn({ texts, messages: [TOLD, 'call it The big yard sale, and nobody needs my number on there'], from: 1 })?.map(({ value }) => value), ['555-0133'])
  assert.equal(openOn({ texts, messages: [TOLD, WISH, 'call it The big yard sale'], from: 2 }), null)
  assert.deepEqual(openOn({ texts, messages: [TOLD, WISH, 'yes, take it off'], from: 2 })?.map(({ value }) => value), ['555-0133'])
})
/** What a page says after an answer, and the reply. reads: how the agent read the answer: 'off', 'on' or not at all. */
async function after(said, { reads = null, values = ['555-0133'], lang = 'en', reply = `Done. ${unsureSaid(values, lang)}`, told = `${TOLD}. Write to ann@oak.example. The number is just so you can reach me` } = {}) {
  const thing = [{ thing: '555-0133', said }], messages = [told, said], held = heldBack({ messages, answers: answersIn([{ message: told, reply }], said), ...(reads === 'off' && { keepOff: thing }), ...(reads === 'on' && { mayPrint: thing }) })
  const page = offPage('555-0133 or ann@oak.example', held), { unsure } = await mayStand({ texts: [page], messages, held, ask: async () => null })
  return { page, say: [heldSaid(held, lang, { on: told, page }), unsureSaid(unsure, lang, page)].filter(Boolean).join(' ') }
}
test('a typed answer leaves the value there only when it clearly says so, and the reply tells either way', async () => {
  for (const reads of [null, 'off', 'on']) {
    for (const [said, lang] of [['no'], ['No, thanks'], ['yes'], ['ok, take it off'], ['no, private'], ['no, nobody should ring me'], ['no! that is my cell'], ['No! Get rid of my number'], ["don't leave it on"], ['leave it off'], ['off, and make it blue'], ['yes, and make it blue'], ['nein', 'de'], ['ja', 'de'], ['nein, niemand soll mich anrufen', 'de'], ['lieber ohne', 'de'],
      ['no', 'es'], ['mejor sin el número', 'es'], ['non', 'fr'], ['non, c’est privé', 'fr'], ['enlevez-le', 'fr'], ['não', 'pt'], ['não, é só para você', 'pt']]) {
      const one = await after(said, { reads, lang })
      assert.doesNotMatch(one.page, /555/, `${said} ${reads}`); assert.match(one.page, /ann@oak\.example/); assert.ok(one.say.startsWith(tookSaid(['555-0133'], lang ?? 'en')), `${said}: ${one.say}`)
    }
    for (const [said, lang] of [['leave it on'], ['no, leave it'], ['keep it there'], ['no, please leave my number on'], ['nein, lass sie stehen', 'de'], ['déjalo', 'es'], ['non, laissez-le', 'fr'], ['pode deixar', 'pt'], ["please don't take it off"], ["don't remove it"], ['do not take my number off'], ['bitte nicht wegnehmen', 'de'], ['nimm sie nicht weg', 'de'], ['no lo quites', 'es'], ['por favor no quites mi número', 'es'], ['ne l’enlève pas', 'fr'], ['ne l’enlevez surtout pas', 'fr'], ['não tira', 'pt'], ['não tire o número', 'pt']]) {
      const one = await after(said, { reads, lang })
      assert.match(one.page, /555/, `${said} ${reads}`); assert.equal(one.say, staysSaid(['555-0133'], lang ?? 'en'))
    }
  }
})
test('with more in it than that, an agent that reads it otherwise takes it off, told', async () => {
  const one = await after('leave it on for the kids, my address is private', { reads: 'off' })
  assert.doesNotMatch(one.page, /555/); assert.match(one.say, /I took “555-0133” off the page/)
})
test('words about something else change nothing, and the question stays open', async () => {
  for (const said of ['make it blue', 'the title is wrong', 'ok thanks', 'keep it simple', 'make a workshop', 'change the color to blue', 'pode mudar a cor para azul?', 'pode aumentar o título?', 'si puedes, haz el título más grande', 'si possible, mets le titre en rouge', 'no parking on Oak Street, say that', 'write that there is no parking', 'take the picture off']) { const one = await after(said); assert.match(one.page, /555/, said); assert.match(one.say, /“555-0133”.*Take (?:it|them) off or leave (?:it|them) on\?$/, said) }
  // (asked and not answered, then answered)
  const ask = unsureSaid(['555-0133'], 'en'), talk = [{ message: TOLD, reply: ask }, { message: 'make it blue', reply: `Blue now. ${ask}` }]
  assert.deepEqual(answersIn(talk, 'take it off').map(({ may }) => may), ['open', 'yes'])
  // (another question in the same reply: a yes with more in it may be about that)
  const both = `Is June 5 the day of it? ${ask}`
  assert.match((await after('yes, June 5', { reply: both })).page, /555/); assert.doesNotMatch((await after('yes', { reply: both })).page, /555/)
  assert.deepEqual(answersIn([{ message: TOLD, reply: 'Done.' }], 'ja'), [])
})
test('a page that is made again from all that was said hears the newest of it as the answer', () => {
  const reply = unsureSaid(['555-0133'], 'en'), may = (said) => answersIn([{ message: TOLD, reply }], wholeOf({ message: TOLD }, said)).map((one) => one.may)
  assert.deepEqual([may('make it blue'), may('no'), may('leave it on'), may(choicesIn(reply)[1].message)], [['open'], ['yes'], ['no'], ['no']])
  assert.equal(answerNow([{ message: TOLD, reply }], wholeOf({ message: TOLD }, 'no')), null, 'it is made again')
})
test('while it is open the question stays, whatever is said between, and only an answer to it goes where designs are made', () => {
  const ask = unsureSaid(['555-0133'], 'en'), talk = [{ message: TOLD, reply: `Done. ${ask}` }, { message: 'make a workshop', reply: 'Here is a workshop.' }], open = openIn(talk)
  assert.deepEqual([open.values, open.asks, buttons(open).map(({ label }) => label)], [['555-0133'], ask, ['Take it off', 'Leave it on']]); assert.equal(openIn(talk.slice(0, 1)).asks, '')
  for (const said of ['make a workshop', 'every Monday post the issues from Linear here', 'change the color to blue', 'pode mudar a cor para azul?', 'who can see this slate?', 'move Ship to Done', 'a workshop about phone calls']) assert.equal(answersIt(open, said), false, said)
  for (const said of ['no', 'yes', 'take it off', 'leave it on', "please don't take it off", 'my number is private', 'nein, lass sie stehen', 'number off']) assert.equal(answersIt(open, said), true, said)
  // (after another question of Slatebox's a bare word is about that)
  const other = [...talk.slice(0, 1), { message: 'make a workshop', reply: 'What is it for?' }]
  assert.equal(answersIt(openIn(other), 'no'), false); assert.deepEqual(answersIn(other, 'no').at(-1).may, 'open'); assert.equal(answersIt(openIn(other), 'take it off'), true)
  assert.equal(answersIt(null, 'no'), false)
})
test('with two values asked about, each answer counts for the one it names', async () => {
  const values = ['555-0133', 'ann@oak.example']
  for (const said of ['yes, but keep the email', 'yes, the number', 'yes, but only the number', 'sure, just leave ann@oak.example', 'take the number off, leave ann@oak.example']) { const { page } = await after(said, { values, reads: 'off' }); assert.doesNotMatch(page, /555/, said); assert.match(page, /ann@oak\.example/, said) }
  assert.equal((await after('yes', { values })).page.trim(), '')
  const split = await after('number off, email on', { values }); assert.doesNotMatch(split.page, /555/); assert.match(split.page, /ann@oak\.example/)
  assert.equal(askedIn(unsureSaid(['a@b.co', 'b@b.co', 'c@b.co', 'd@b.co', 'e@b.co'], 'en')).values.length, 5)
})
test('what was taken off comes back when they say so, and not before', () => {
  const ask = unsureSaid(['555-0133'], 'en'), talk = [{ message: TOLD, reply: ask }, { message: 'no', reply: tookSaid(['555-0133'], 'en') }], stands = (history, said) => /555/.test(offPage('Call 555-0133', heldBack({ messages: [...history.map(({ message }) => message), said], answers: answersIn(history, said) })))
  for (const said of ['put the picture back', 'put the title back', 'get the date back', 'bring the picture back please', 'setz das Bild wieder drauf', 'vuelve a poner la foto', 'remets la photo', 'coloca a foto de volta']) { assert.equal(stands(talk, said), false, said); assert.equal(answersIt(openIn(talk), said), false, said); assert.equal(typedAnswer(said, { waits: true, changed: true, open: openIn(talk) }) === 'back', false, said) }
  for (const said of ['no, leave it on', 'put the number back']) assert.equal(stands(talk, said), true, said)
  // (while a preview waits, the page itself does it, and says so in the talk)
  for (const changed of [true, false]) assert.equal(typedAnswer('put it back', { waits: true, changed, open: openIn(talk) }), 'back')
  const undone = [...talk, { message: 'Undo', reply: againSaid(['555-0133'], 'en') }]
  assert.equal(stands(undone, 'make it blue'), true); assert.equal(openIn(undone), null)
  assert.deepEqual([buttons(openIn(talk)).map(({ label }) => label), stands(talk, buttons(openIn(talk))[0].message)], [['Put it back'], true])
  assert.ok(putsBack('put it back', '555-0133'))
  assert.equal(stands(talk, 'make it blue'), false); assert.equal(stands(talk, "don't put it back"), false)
  for (const said of ['put it back', 'Put my number back please', 'bring it back']) { assert.equal(stands(talk, said), true, said); assert.equal(answerNow(talk, said), null, 'the page is written again') }
  for (const [lang, said] of [['de', 'wieder drauf'], ['es', 'vuelve a ponerlo'], ['fr', 'remets-le'], ['pt', 'coloca de volta']]) assert.equal(stands([{ message: TOLD, reply: unsureSaid(['555-0133'], lang) }, { message: 'x', reply: tookSaid(['555-0133'], lang) }], said), true, said)
  // (a wish after that is one again)
  const settled = heldBack({ messages: [TOLD, WISH, 'leave it on'], answers: [{ value: '555-0133', may: 'no', said: 'leave it on' }] })
  assert.equal(openOn({ texts: ['Call 555-0133'], messages: [TOLD, WISH, 'leave it on'], held: settled }), null)
  assert.deepEqual(openOn({ texts: ['Call 555-0133'], messages: [TOLD, WISH, 'leave it on', 'that number is only for you'], held: settled })?.map(({ value }) => value), ['555-0133'])
})
test('right after it was taken off, words that the page is good so keep it as it is now, in five languages, whatever an agent makes of them', () => {
  const V = '555-0133', M = 'ann@oak.example', after = (lang, values = [V]) => [{ message: TOLD, reply: unsureSaid(values, lang) }, { message: 'x', reply: tookSaid(values, lang) }]
  const page = (talk, said, more = {}) => offPage(`Call ${V} or ${M}`, heldBack({ messages: [...talk.map(({ message }) => message), said], answers: answersIn(talk, said), ...more })), press = (talk, said) => typedAnswer(said, { waits: true, changed: true, open: openIn(talk) })
  for (const [lang, list] of Object.entries({ en: ['keep it', 'yes, keep it', 'keep it like this', 'leave it', 'ok, leave it', 'leave it like that', 'leave it as it is', 'keep that', 'yes'], de: ['lass es so', 'so lassen', 'behalten', 'bleibt so', 'ja, so lassen', 'lass das so stehen', 'ja'], es: ['déjalo así', 'así se queda', 'déjalo', 'sí'], fr: ['laisse comme ça', 'garde ça', 'laisse', 'oui', 'on garde'], pt: ['deixa assim', 'pode deixar assim', 'fica assim', 'sim'] })) for (const said of list) {
    const talk = after(lang); assert.equal(press(talk, said), 'keep', said); assert.equal(answersIt(openIn(talk), said), false, said)
    for (const more of [{}, { mayPrint: [{ thing: V, said }] }]) assert.doesNotMatch(page(talk, said, more), /555/, said)
  }
  for (const [said, does] of [['no thanks', 'declined'], ['no', 'declined'], ['discard it', 'discard'], ['undo', 'undo'], ['keep changes', 'keep']]) assert.equal(press(after('en'), said), does, said)
  for (const said of ['make it blue', 'add a balloon', 'mach es blau']) assert.doesNotMatch(page(after('en'), said, { mayPrint: [{ thing: V, said }] }), /555/, `${said}: an agent alone brings nothing back`)
  // (one of two, or something else with it, is more than one step back)
  const both = after('en', [V, M])
  assert.equal(press(both, 'put them back'), 'back'); assert.equal(press(both, 'put the number back'), null); assert.doesNotMatch(page(both, 'put the number back'), /555|oak/)
  assert.equal(heldSaid(heldBack({ messages: [...both.map(({ message }) => message), 'put the number back'], answers: answersIn(both, 'put the number back') }), 'en', { on: `Call ${V} or ${M}`, page: '' }), `Kept off the page, as you asked: “${M}”. ${offerSaid([V], 'en')}`, 'asked about the one they named')
  assert.match(page(both, `put ${V} back`), /555/); assert.doesNotMatch(page(both, `put ${V} back`), /oak/)
  assert.equal(press(after('en'), 'put it back and make it blue'), null); assert.doesNotMatch(page(after('en'), 'put it back and make it blue'), /555/)
  assert.equal(press(after('en'), 'put it back, no, take it off') === 'back', false); assert.doesNotMatch(page(after('en'), 'put it back, no, take it off'), /555/)
})
test('after it was taken off, a short command and nothing else puts it back; all that only sounds like it is asked with two buttons; all else leaves it off', () => {
  const V = '555-0133', first = { message: TOLD, reply: unsureSaid([V], 'en') }, now = [first, { message: 'take it off', reply: tookSaid([V], 'en') }], later = [...now, { message: 'make the title blue', reply: 'Done.' }]
  const way = (talk, said, more = {}) => { const held = heldBack({ messages: [...talk.map(({ message }) => message), said], answers: answersIn(talk, said), ...more }), page = offPage(`Yard sale. Call ${V}`, held), say = heldSaid(held, 'en', { on: `Call ${V}`, page }); return /555/.test(page) ? 'back' : openIn([{ message: said, reply: say }])?.offered ? 'asks' : 'off' }, reads = (said) => ({ mayPrint: [{ thing: V, said }] }), press = (said) => typedAnswer(said, { waits: true, changed: true, open: openIn(now) })
  const COMMANDS = {
    en: ['put it back', 'put it back on', 'bring it back', 'put my number back', 'bring back my phone number', 'add it again', 'turn it back on', 'restore my number', 'leave it on', 'show my number again', 'put 555-0133 back', 'hey, please put my number back on the page, thanks!'],
    de: ['wieder drauf', 'setz sie wieder drauf', 'die Nummer bitte wieder drauf', 'mach die Nummer wieder drauf', 'hol die Nummer zurück', 'bring sie zurück', 'schreib die Nummer wieder hin', 'stell sie wieder her', 'füg die Nummer wieder ein', 'lass sie drauf', 'Ja, bitte wieder drauf, danke'],
    es: ['vuelve a ponerlo', 'vuelve a poner el número', 'ponlo de nuevo', 'ponlo otra vez', 'pon el número de vuelta', 'devuelve el número', 'restaura el número', 'agrega el número de nuevo', 'incluye el número otra vez', 'vuelve a poner mi teléfono'],
    fr: ['remets-le', 'remets le numéro', 'remettez-le s’il vous plaît', 'remets mon numéro', 'remets le téléphone', 'rajoute mon numéro', 'rajoute-le', 'remets le numéro sur la page', 'mets le numéro à nouveau', 'rétablis le numéro'],
    pt: ['coloca de volta', 'põe de volta', 'coloca o número de volta', 'coloca de novo', 'traz de volta', 'bota o telefone de volta', 'adiciona o número de novo', 'devolve o número', 'restaura o número', 'sim, coloca de volta por favor'],
  }
  for (const list of Object.values(COMMANDS)) for (const said of list) { assert.equal(way(now, said), 'back', said); assert.equal(press(said), 'back', said); assert.notEqual(way(later, said), 'off', `${said}, later`) }
  for (const said of ['bring back my phone number', 'restore my number', 'hol die Nummer zurück', 'remets le numéro']) assert.equal(way(later, said), 'back', `${said}, later`)
  // (in Spanish and Portuguese "no" before the command says not to)
  for (const said of ['não coloca de volta', 'não coloque o número de volta', 'por favor não coloque de volta', 'nao põe de volta', 'no volver a poner el número', 'no ponga el número de nuevo', 'por favor no volver a ponerlo', 'no lo vuelvas a poner', 'nicht wieder drauf', 'ne le remets pas', 'no put it back']) { assert.notEqual(press(said), 'back', said); for (const talk of [now, later]) assert.notEqual(way(talk, said), 'back', said) }
  for (const said of ['no, put it back', 'não, coloca de volta', 'no, vuelve a ponerlo']) assert.equal(way(now, said), 'back', said)
  // (two are off, and they name one: the question names it)
  const TWO = [V, '555-0144'], both = [{ message: TOLD, reply: unsureSaid(TWO, 'en') }, { message: 'take them off', reply: tookSaid(TWO, 'en') }], stands = (said) => { const held = heldBack({ messages: [TOLD, 'take them off', said], answers: answersIn(both, said) }); return [TWO.filter((value) => offPage(`Call ${value}`, held).includes(value)), held.maybe ?? []] }, pane = (said) => typedAnswer(said, { waits: true, changed: true, open: openIn(both) })
  assert.deepEqual(stands('put the number back'), [[], TWO]); assert.notEqual(pane('put the number back'), 'back')
  assert.deepEqual(stands('put 555-0144 back'), [['555-0144'], []]); assert.deepEqual(stands('put them back'), [TWO, []]); assert.equal(pane('put them back'), 'back')
  // (a question, a reason, a second thing: one tap more)
  for (const said of ['wait, that was wrong, put it back', 'should I put my number back?', 'can I have it back?', 'did you put my number back?', '¿pongo el número otra vez?', 'soll ich die Nummer wieder drauf machen?', "please don't take it off", 'I need the number on there after all', 'I want it back', 'show it again', 'put it back and make it blue', 'put it back where it was', 'show my number again. And bigger', 'je veux mon numéro', 'quiero mi número otra vez', 'add my number to the invoice', 'put my number on the back only', 'mach das rückgängig', 'undo that']) { assert.equal(way(now, said), 'asks', said); assert.notEqual(press(said), 'back', said); assert.notEqual(way(later, said), 'back', `${said}, later`) }
  // (something else is to stand there: that is done, not asked about)
  for (const said of ['put my email instead of the number', 'en vez del número pon mi correo', 'mets mon mail à la place du numéro', 'schreib statt der Nummer meine Mail', 'coloca o e-mail no lugar do número', 'nobody needs my number on there']) for (const talk of [now, later]) { assert.equal(way(talk, said), 'off', said); assert.equal(answerNow(talk, said), null, `${said}: for the agent`) }
  for (const said of ['people have to be able to reach me', 'make it blue', 'hm, my wife says it was better before']) for (const talk of [now, later]) { assert.equal(way(talk, said), 'off', said); assert.equal(way(talk, said, reads(said)), 'asks', said) }
  for (const said of ['yes', 'keep it', 'ja, so lassen', 'on peut garder ça', 'on peut laisser', 'on doit garder ça', 'on veut le même en bleu', 'put the picture back', 'show the picture again', 'put it back to blue', 'ponlo otra vez en azul', 'remets-le en bleu', 'put the title above the number of seats', 'add the number of guests', 'no need to add the number again', 'keep my number off', 'never show my number again', 'leave it on one page']) for (const talk of [now, later]) { assert.equal(way(talk, said), 'off', said); assert.notEqual(way(talk, said, reads(said)), 'back', said) }
  for (const said of ['yes', 'keep it', 'ja, so lassen', 'leave it like that']) assert.equal(way(now, said, reads(said)), 'off', `${said}: nothing to ask`)
  // (about that and nothing else: they are asked at once, by no agent)
  for (const said of ['wait, that was wrong, put it back', 'should I put my number back?', 'I want it back']) assert.deepEqual(answerNow(now, said), { may: 'ask', values: [V], lang: 'en' }, said)
  for (const said of ['add my number to the invoice', 'make it blue', 'put it back']) assert.equal(answerNow(now, said), null, said)
})
test('"Put it back or leave it off?" has its two buttons in five languages, and never says "as you asked" to who may want the opposite', () => {
  const V = '555-0133'
  for (const [lang, back, out] of [['en', 'Put it back', 'Leave it off'], ['es', 'Volver a poner', 'Dejar fuera'], ['pt', 'Colocar de volta', 'Deixar fora'], ['fr', 'Remettre', 'Laisser de côté'], ['de', 'Wieder drauf', 'Weglassen']]) {
    const said = 'people have to be able to reach me', talk = [{ message: TOLD, reply: unsureSaid([V], lang) }, { message: 'x', reply: tookSaid([V], lang) }]
    const reply = heldSaid(heldBack({ messages: [TOLD, 'x', said], answers: answersIn(talk, said), mayPrint: [{ thing: V, said }] }), lang, { on: `Call ${V}`, page: 'Yard sale' })
    assert.equal(reply, offerSaid([V], lang)); assert.doesNotMatch(reply, /as you asked/)
    const asked = [...talk, { message: said, reply }], open = openIn(asked), [first, second] = buttons(open), press = (text) => typedAnswer(text, { waits: true, changed: true, open }), stands = (text) => /555/.test(offPage(`Call ${V}`, heldBack({ messages: [TOLD, 'x', said, text], answers: answersIn(asked, text) })))
    assert.deepEqual([first.label, second.label], [back, out], lang)
    assert.deepEqual([press(first.message), press(second.message)], ['back', 'declined']); assert.deepEqual([stands(first.message), stands(second.message)], [true, false])
    assert.equal(answerNow(asked, second.message)?.may, 'yes', 'no agent reads the button')
    if (lang === 'en') { assert.deepEqual(['yes', 'no', 'leave it off', 'put it back', 'keep it'].map(press), ['declined', 'declined', 'declined', 'back', 'keep']); assert.equal(stands('yes'), false) }
  }
})
test('what a reply said it took off or left there is where the next message starts, though only the agent had read it so', () => {
  const V = '555-0133', ask = unsureSaid([V], 'en'), next = (reply, said = 'make it blue') => { const talk = [{ message: TOLD, reply: ask }, { message: 'hm, that one is for the family', reply }]; return heldBack({ messages: [...talk.map(({ message }) => message), said], answers: answersIn(talk, said) }) }
  const off = next(tookSaid([V], 'en')), on = next(staysSaid([V], 'en'))
  assert.doesNotMatch(offPage('Call 555-0133', off), /555/); assert.ok(!off.took, 'told once')
  assert.match(offPage('Call 555-0133', on), /555/); assert.ok(!on?.asked && !on?.stays)
  assert.match(offPage('Call 555-0133', next(tookSaid([V], 'en'), 'put it back')), /555/)
})
test('"nobody should have it" is never read as leaving it on, whatever an agent makes of it', () => {
  const talk = [{ message: TOLD, reply: unsureSaid(['555-0133'], 'en') }]
  for (const said of ['nobody should have it', 'the number has to go', "that one shouldn't be there", 'nur für euch', 'que nadie lo vea']) { const held = heldBack({ messages: [TOLD, said], answers: answersIn(talk, said), mayPrint: [{ thing: '555-0133', said }] }); assert.ok(held.asked?.includes('555-0133') || !/555/.test(offPage('Call 555-0133', held)), `${said}: off, or asked again`); assert.ok(!held.stays, said) }
  assert.match(offPage('Call 555-0133', heldBack({ messages: [TOLD, 'yes, it should be there'], answers: answersIn(talk, 'yes, it should be there') })), /555/)
})
test('while a preview waits, a typed answer to it throws nothing away and offers nothing, and a value with a dot in it is asked about whole', () => {
  for (const value of ['ann@oak.example', '612.555.0133', '12 Oak St.', '555-0133']) {
    const asked = askedLast(`Your flyer is ready. ${unsureSaid([value], 'en')}`)
    assert.deepEqual(askedIn(asked)?.values, [value], asked)
    const open = openIn([{ message: 'x', reply: asked }])
    for (const said of ['yes', 'no', 'no thanks', 'get rid of it', 'leave it', "don't keep it"]) assert.equal(typedAnswer(said, { waits: true, asked, open }), null, said)
    for (const [said, press] of [['keep the changes', 'keep'], ['discard the preview', 'discard']]) assert.equal(typedAnswer(said, { waits: true, asked, open }), press, said)
  }
  assert.equal(askedLast('I made it. I can make the title bigger too. Shall I?'), 'I can make the title bigger too. Shall I?')
  assert.equal(typedAnswer('yes', { waits: true, asked: 'Shall I?' }), 'offer')
})
test('everyday words ask nothing', () => {
  for (const said of ['just make it', 'only one page please', 'nur eine Seite bitte', 'solo una página', "I'd prefer blue", 'make it green rather than red', 'delete that picture', 'remove the photo', 'das Bild bitte weg', 'quita esa foto', 'enlève cette image', 'just do it', 'only in black and white', 'ich mag lieber Blau']) assert.deepEqual(open(TOLD, said), [], said)
  for (const said of ['only the day, the time and the place on it', "I'd prefer they just show up", 'I hate phone calls', 'delete that', 'that stays between us']) assert.ok(open(TOLD, said).length, said)
})
test('ordinary flyers with a "not", an "off" or an "if" in them lose nothing, whoever answers', async () => {
  for (const said of ['Drop off your cans at 12 Oak St by March 5', "Call 555-0133 if you can't make it", "Garage sale at 12 Oak St. It's not on the main road", 'She is not friendly with strangers so call 555-0133', 'Festa junina no salão da Rua das Flores 12, dia 5 de junho', 'Taller, llama al 555-0133 si no puedes venir', 'Call 555-0133. The number should be bigger', 'Private lessons, 555-0133', 'Cours privés de maths, 555-0133']) assert.equal(openOn({ texts: [said], messages: [said] }), null, said)
  const size = await made([TOLD, 'make a flyer, 555-0133 is not big enough on the page'], null)
  assert.match(size.page, /555-0133/)
})
test('a value goes with the words that led to it, and what goes on from there stays whole', () => {
  const street = { values: [{ value: '12 Oak St', sort: 'address' }], wishes: [] }, number = { values: [{ value: '555-0133', sort: 'number' }], wishes: [] }
  for (const [said, held, left] of [['Drop off your cans at 12 Oak St by June 5', street, 'Drop off your cans by June 5'], ['Park behind 12 Oak St', street, ''], ['Call 555-0133 to sign up', number, ''], ['June 5, 2 pm at 12 Oak St', street, 'June 5, 2 pm'], ["Call 555-0133 if you can't make it", number, "Call if you can't make it"], ['RSVP to 555-0133 by June 5', number, 'RSVP by June 5'],
    ['Llama al 555-0133 antes del 5 de junio', number, 'Llama antes del 5 de junio'], ['Ruf 555-0133 an', number, null], ['Bring a chair. Call 555-0133', number, 'Bring a chair.']]) {
    const out = offPage(said, held); assert.doesNotMatch(out, /555|12 Oak/); if (left !== null) assert.equal(out, left)
  }
})
test('what is asked about once is held with what was held before', async () => {
  const before = { values: [{ value: 'Karen', sort: 'name' }], wishes: ['leave Karen out'] }
  const { held, off, unsure } = await mayStand({ texts: ['Call 555-0133', 'or ann@oak.example'], messages: ['Call 555-0133 or ann@oak.example', 'that is private'], held: before, ask: async () => ['yes', 'no'] })
  assert.deepEqual(off.map(({ value }) => value), ['ann@oak.example']); assert.deepEqual(unsure, []); assert.deepEqual(held.values.map(({ value }) => value), ['Karen', 'ann@oak.example']); assert.deepEqual(held.wishes, ['leave Karen out'])
  assert.equal(alsoHeld(null, []), null)
})
test('a drawn page is asked about in the same way, on the conversation\'s own model', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('server/exec/conversation.mjs'), /await mayStand\(\{ texts: wordsWritten\(board, off\.writes, shareId\), messages: toldIn\(design\), held, ask: async \(about\) => \{ const answer = await model\?\.question\?\.\(askMay\(/)
  assert.match(read('server/methods/canvas-conversation.js'), /Object\.assign\(draw, \{ question: async \(request\) =>/)
})

test('a finished page: only what is said now is asked about, and a short yes takes exactly that value off it', async () => {
  const { applyPlanToJSON } = await import(pathToFileURL(createRequire(import.meta.url).resolve('slateboxjs/operations')).href)
  const FIRST = 'flyer for our yard sale, Friday March 5, 2 pm, 12 Oak St, call 555-0133'
  const { plans, record } = putOn(await pageOf({ template: 'event/one-big-thing', words: FIRST, kind: 'flyer', now: NOW }), { x: 300, y: 40, id: 'page' })
  const nodes = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes
  const change = async (message, history, parts, more = {}) => {
    const shown = [], asked = []
    const design = { ...designContext(designOf('design'), message, { nodes }, NOW, [{ message: FIRST }, ...history]), page: record.page, again: { record, pageId: 'page', parts, nodes }, ...more }
    await makeReady({ ask: async (_, { function_call: { name } }) => { asked.push(name); return null }, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design, config: designConfig(), routes: { idea: { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: servedAgain(record), count: 1, now: NOW })
    const next = inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes: structuredClone(nodes) }).nodes
    return { page: next.map(({ options }) => String(options.text ?? '').replace(/\s+/g, ' ')).join(' ~ '), asked, say: shown[0].say }
  }
  const title = [{ part: 'title', text: 'The big yard sale' }], earlier = [{ message: 'nobody needs my number on there', reply: 'It stands there.' }]
  // (said before the page was settled: nobody is asked about it on a change that is about something else)
  const other = await change('call it The big yard sale', earlier, title)
  assert.match(other.page, /big yard sale/i); assert.match(other.page, /555-0133/); assert.deepEqual(other.asked, []); assert.doesNotMatch(other.say ?? '', /Take it off/)
  const now = await change('call it The big yard sale, and nobody needs my number on there', [], title)
  assert.deepEqual(now.asked, ['design_may', 'design_may']); assert.match(now.page, /555-0133/); assert.match(now.say, /“555-0133” is on the page\. Take it off or leave it on\?$/)
  // (as canvasConversation.preview begins it: the page as it is, without the value)
  const made = layoutOf({ record, pageId: 'page' }, nodes).asIs(); assert.ok(made.texts.some((text) => /555-0133/.test(text))); assert.deepEqual(made.parts, [])
  const off = await change('ja', [{ message: 'and now?', reply: now.say }], made.parts, { answered: true })
  assert.doesNotMatch(off.page, /555/); assert.match(off.page, /12 Oak St/); assert.match(off.page, /March 5/); assert.deepEqual(off.asked, []); assert.match(off.say, /I took “555-0133” off the page\. Say “put it back” if you want it there\./)
})
