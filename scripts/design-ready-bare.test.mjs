// A design asked for by its name and nothing else: the page at once, with nobody asked and nobody paid, and every part only they know says what goes there.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { samplesLeft } from '../web/app/imports/api/common/design/samples.mjs'
import { kindFor, plainAsk } from '../web/app/server/design/ready/kinds.mjs'
import { bareIn } from '../web/app/server/design/ready/bare.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { doorAsk, startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { readMake } from '../web/app/imports/api/common/make/read.mjs'

await loadContent()
const NOW = new Date('2027-01-02T12:00:00Z')
function asked(said, board = { nodes: [] }, history = []) {
  const message = makeMessage(makeOf(readMake(said).kinds[0]), said), design = designContext(plainDesign(message) ?? startAsk(message) ?? doorAsk(message), message, board, NOW, history), served = servedBy(design, { least: 1 })
  return { served, design: bareIn(design, served), was: design }
}
async function made(said) {
  const { design, served } = asked(said), shown = [], calls = []
  const out = await makeReady({ ask: async (...one) => { calls.push(one); return null }, publish: async (one) => { shown.push(one) } }, { design: { ...design, page: { ...served.page, x: 0, y: 0, id: 'p1' } }, config: designConfig(), routes: { idea: null, draw: null, look: null }, served, now: NOW })
  return { state: out.state, calls: calls.length, kind: served.kind.id, say: shown[0]?.say ?? '', words: shown.map(({ notes }) => notes.map((note) => note.text ?? '').join(' ').replace(/\s+/g, ' ')) }
}

test('a bare name is a finished page with no agent asked, and the reply names what only they know', async () => {
  for (const [said, kind, has, asks] of [
    ['birthday invitation', 'birthday-invitation', /Birthday party/i, /the name, the day, the time and the place/], ['make me a flyer', 'event-flyer', /The name of your event/i, /what it is for, the day, the time, the place and your address and phone/],
    ['business card', 'business-card', /Your name/, /your name, what you do/], ['certificate', 'certificate', /Certificate/, /the name, what it is for/], ['newsletter', 'newsletter', /Your main story/, /the main story/], ['menu', 'menu', /Name of the dish/, /the dishes, the prices/],
    ['social post', 'social-post', /Your news in a few words/, /what it is about/], ['wedding invitation', 'wedding-invitation', /getting married/i, /the day/], ['can you make me an invitation please', 'party-invitation', /You’re invited/i, /the day/],
    ['Einladung zum Geburtstag', 'birthday-invitation', /Geburtstagsfeier/i, /den Tag/], ['Speisekarte', 'menu', /Name des Gerichts/, /den Namen eures Geschäfts, die Gerichte/], ['Plakat', 'poster', /Name eurer Veranstaltung/i, /den Tag/], ['cartaz', 'poster', /O nome do seu evento/i, /o dia/], ['carte de visite', 'business-card', /Votre nom/, /votre nom, votre métier/], ['invitación', 'party-invitation', /Te invitamos/i, /el día/],
  ]) {
    const { state, calls, words, say, ...one } = await made(said)
    assert.deepEqual([state, calls, one.kind], ['made', 0, kind], said)
    for (const on of words) assert.match(on, has, said)
    assert.match(say, asks, said)
    // (the paper's own name is no headline, no agent failed here, and nothing is said of whose the words are)
    for (const on of words) assert.doesNotMatch(on, /event flyer|birthday invitation|carte de visite|cartaz|plakat|make an?/i, said)
    assert.doesNotMatch(say, /could not write|konnte gerade|n’a pas pu|wording is mine|1 more|1 mais/i, said)
  }
  for (const [said, has] of [['thank you card', /Thank you/i], ['birthday card', /Happy birthday/i], ['save the date', /Save the date/i]]) { const { state, calls, words } = await made(said); assert.deepEqual([state, calls], ['made', 0], said); assert.match(words[0], has) }
})

test('a bare name in Italian is a finished page in Italian, its samples too, with no agent asked', async () => {
  for (const [said, kind, has, asks] of [
    ['invito di compleanno', 'birthday-invitation', /Festa di compleanno/i, /il nome, il giorno, l’ora e il luogo/], ['invito di matrimonio', 'wedding-invitation', /Ci sposiamo/i, /il giorno/], ['invito', 'party-invitation', /Siete invitati/i, /il giorno/],
    ['volantino', 'event-flyer', /Il nome del tuo evento/i, /il giorno/], ['fammi una locandina', 'poster', /Il nome del tuo evento/i, /il luogo/], ['biglietto da visita', 'business-card', /Il tuo nome/, /il tuo mestiere/],
    ['attestato', 'certificate', /Attestato/i, /il motivo/], ['menù', 'menu', /Nome del piatto/, /i piatti, i prezzi/],
  ]) {
    const { state, calls, words, say, ...one } = await made(said)
    assert.deepEqual([state, calls, one.kind], ['made', 0, kind], said)
    for (const on of words) { assert.match(on, has, said); assert.doesNotMatch(on, /\b(?:name|day|time|place|your|what|the|date|phone|street|presented|signature|thank|nombre|nome do)\b/i, `${said}: ${on}`) }
    assert.match(say, asks, said); assert.match(say, /^Ancora da completare, in un colore più chiaro: .+\. Dimmeli e li inserisco\.$/, said)
  }
  for (const [said, kind, has] of [['biglietto di auguri', 'greeting-card', /Ti penso/i], ['biglietto di compleanno', 'birthday-card', /Buon compleanno/i], ['biglietto di ringraziamento', 'thank-you-card', /Grazie/i], ['certificato', 'certificate', /Attestato/i]]) { const ask = plainAsk(said, { open: true }); assert.equal(ask?.kindId, kind, said); const both = servedBy(designContext(ask, said, { nodes: [] }, NOW), { least: 1 }); assert.equal(both?.lang, 'it', said); const shown = []; await makeReady({ ask: async () => null, publish: async (note) => { shown.push(note) } }, { design: { ...bareIn(designContext(ask, said, { nodes: [] }, NOW), both), page: { ...both.page, x: 0, y: 0, id: 'p1' } }, config: designConfig(), routes: { idea: null, draw: null, look: null }, served: both, now: NOW }); assert.match(shown[0].notes.map((note) => note.text ?? '').join(' ').replace(/\s+/g, ' '), has, said) }
  // (each of these words is known for a sample when the page is saved)
  assert.match(samplesLeft([{ id: 'a', slot: 'words', text: 'Il nome del tuo evento' }, { id: 'b', slot: 'words', text: 'Nome del luogo' }]).message, /are samples/)
})

test('a name that is of one language is answered in it, and the exact name counts behind the button\'s own', () => {
  const lang = (said) => { const ask = plainAsk(said, { open: true }); return servedBy(designContext(ask, said, { nodes: [] }, NOW), { least: 1 })?.lang }
  for (const [want, names] of Object.entries({ de: ['Hochzeitseinladung', 'Geburtstagseinladung', 'Weihnachtskarte', 'Preisliste', 'Getränkekarte', 'Aushang'], es: ['póster', 'tarjeta de agradecimiento', 'carta de bebidas', 'boletín', 'volante'], pt: ['pôster', 'lista de preços', 'folheto', 'cartão de agradecimento'], fr: ['diplôme', 'liste des prix', 'carte de remerciement', 'prospectus'], en: ['flyer', 'menu', 'newsletter', 'diploma', 'leaflet', 'price list', 'Flyer'] }))
    for (const name of names) assert.equal(lang(name), want, name)
  // (a word of theirs beside it still decides)
  assert.equal(lang('a prospectus for our school with the dates'), 'en')
  for (const [said, kind] of [['convite de aniversário', 'birthday-invitation'], ['price list', 'price-list'], ['Hochzeitseinladung', 'wedding-invitation'], ['thank you card', 'thank-you-card'], ['drinks menu', 'drinks-menu'], ['flyer for our menu tasting', 'event-flyer']]) {
    const message = makeMessage(makeOf(readMake(said).kinds[0]) ?? makeOf('invitation'), said)
    assert.equal(kindFor(designContext(plainDesign(message) ?? startAsk(message) ?? doorAsk(message), message, { nodes: [] }, NOW)).id, kind, message)
  }
  // (an hour of something, or money: no award)
  for (const said of ['gift certificate', 'a gift certificate', 'gift certificate for my salon, $50', 'lovely gift certificate']) { const message = makeMessage(makeOf('certificate'), said), design = plainDesign(message) ?? startAsk(message); assert.equal(design?.id, 'gift-card', message) }
  assert.doesNotMatch(makeMessage(makeOf('certificate'), 'certificate of appreciation for our gift shop team'), /gift certificate/)
})

test('whatever says anything more is read by the agent as before', () => {
  for (const said of ['a newsletter for my church', 'flyer for our bake sale', 'birthday invitation for Leo', 'a green poster', 'hiring flyer', 'a flyer in the style of the seventies', 'menu for Chez Lou', 'volantino per la nostra festa', 'locandina del concerto di Marta', 'invito di compleanno per Leo']) { const { design, was } = asked(said); assert.equal(design, was, said) }
  // (what stands on the slate, or was said before, may be what it is about)
  const talked = asked('make me a flyer', { nodes: [] }, [{ message: 'our summer fair is on June 5 at Mill Park' }])
  assert.equal(talked.design, talked.was)
  const notes = asked('make me a flyer', { nodes: [{ options: { id: 'n1', text: 'Summer fair, June 5, Mill Park', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] })
  assert.equal(notes.design, notes.was)
  assert.match(readFileSync(new URL('../web/app/server/design/meteor.js', import.meta.url), 'utf8'), /bareIn\(pastedIn\(whole, served\), served\)/)
})
