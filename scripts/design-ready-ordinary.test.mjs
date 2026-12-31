// Ordinary requests for kinds in use, in five languages, each with an answer that holds every fact: every one of them is a page. And a name that
// is not on it never refuses the page: the reply names it. Numbers, prices, days, hours, phones and addresses do refuse one (design-ready-held).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'

await loadContent()
const NOW = new Date('2026-12-30T12:00:00Z'), E = { host: '', title: '', line: '', day: '', time: '', place: '', address: '', price: '', what: [], act: '', reach: '' }, what = (...list) => list.map((text) => ({ text }))
const menu = (title, ...rows) => ({ host: title, title: 'Menu', line: '', sections: [{ name: '', items: rows.map(([name, price, more = '']) => ({ name, price, more })) }], notes: '', reach: '' })
const CASES = [
  // English
  ['flyer', 'Hey, can you make a flyer for our spring plant sale on Saturday, April 10 from 9 to 1 at Alder Grange? Cash only. Thanks, Mom said it has to be green', { title: 'Spring plant sale', day: 'Saturday, April 10', time: '9 to 1', place: 'Alder Grange', what: what('Cash only') }],
  ['flyer', 'Lost cat flyer. Name is Biscuit, orange tabby, last seen on Tuesday near Cobb Road. Call 555-0163', { title: 'Lost cat', line: 'Biscuit, orange tabby', place: 'Last seen Tuesday near Cobb Road', reach: 'Call 555-0163' }],
  ['flyer', 'Please make a flyer. Guitar lessons, all ages. $30 a lesson. Text Dario at 555-0171. My wife Nadia will print it', { title: 'Guitar lessons', what: what('All ages'), price: '$30 a lesson', reach: 'Text Dario at 555-0171' }],
  ['poster', 'poster for the PTA Book Fair Nov 8 to Nov 12 in the Library. Kids can come at recess', { title: 'PTA Book Fair', day: 'Nov 8 to Nov 12', place: 'In the Library', what: what('Kids can come at recess') }],
  ['invitation', 'Invitation for my daughter Wren turning 5! Party at our house, 18 Birch Lane, June 12 at 2pm. RSVP to Tess 555-0129', { title: 'Wren is turning 5', day: 'June 12', time: '2pm', place: 'Our house, 18 Birch Lane', rsvp: 'RSVP to Tess 555-0129', who: 'Wren', notes: [] }],
  ['menu', 'menu for Juniper Cafe: Latte $4, Mocha $5, Bagel $3, Avocado toast $9. I like the Starbucks look', menu('Juniper Cafe', ['Latte', '$4'], ['Mocha', '$5'], ['Bagel', '$3'], ['Avocado toast', '$9'])],
  ['flyer', 'Need a Flyer For My Car Wash. Every Sunday 8-12, $10 Per Car, Behind The Shell Station', { title: 'Car wash', day: 'Every Sunday', time: '8-12', price: '$10 per car', place: 'Behind the Shell Station' }],
  ['flyer', 'flyer for tutoring in Math and English, ages 8 to 12, Mondays at 4, $25/hr, email ana.tutor@example.com', { title: 'Tutoring in Math and English', what: what('Ages 8 to 12'), day: 'Mondays', time: '4', price: '$25/hr', reach: 'ana.tutor@example.com' }],
  // German
  ['flyer', 'Bitte einen Flyer für unser Sommerfest am Samstag, 12. Juni ab 14 Uhr im Garten der Kita. Es gibt Kuchen, Kaffee und eine Hüpfburg. Eintritt frei', { title: 'Sommerfest', day: 'Samstag, 12. Juni', time: 'Ab 14 Uhr', place: 'Im Garten der Kita', what: what('Kuchen, Kaffee und Hüpfburg'), price: 'Eintritt frei' }],
  ['flyer', 'Flyer für den Wasserrohrbruch-Notdienst Hahn, Tag und Nacht erreichbar, Tel. 030 5550142', { host: 'Notdienst Hahn', title: 'Wasserrohrbruch?', line: 'Tag und Nacht erreichbar', reach: 'Tel. 030 5550142' }],
  ['poster', 'Plakat für das Herbstkonzert vom Musikverein Eichenau, Sonntag 18 Uhr, Turnhalle, Eintritt 8 Euro', { host: 'Musikverein Eichenau', title: 'Herbstkonzert', day: 'Sonntag', time: '18 Uhr', place: 'Turnhalle', price: 'Eintritt 8 Euro' }],
  ['invitation', 'Einladung zum 60. Geburtstag von Renate, Samstag 3. Juli um 15 Uhr, Gasthof Lindenhof. Bitte Bescheid geben bis 20. Juni', { title: '60. Geburtstag', who: 'Renate', day: 'Samstag, 3. Juli', time: '15 Uhr', place: 'Gasthof Lindenhof', rsvp: 'Bitte Bescheid geben bis 20. Juni', notes: [] }],
  ['menu', 'Speisekarte für unser Bistro Anker: Flammkuchen 9 €, Kürbissuppe 6 €, Apfelstrudel 5 €. Schrift bitte groß, die Gäste sind älter', menu('Bistro Anker', ['Flammkuchen', '9 €'], ['Kürbissuppe', '6 €'], ['Apfelstrudel', '5 €'])],
  ['flyer', 'Ich brauche einen Flyer für meine Nachhilfe in Mathe und Physik, 20 Euro die Stunde, Handy 0151 5550142. Der Hintergrund soll blau sein', { title: 'Nachhilfe in Mathe und Physik', price: '20 Euro die Stunde', reach: 'Handy 0151 5550142' }],
  // Spanish
  ['flyer', 'Hazme un volante para la kermés de la Escuela Benito Juárez, sábado 12 de junio de 10 a 16 h. Habrá tacos y juegos. Entrada libre', { host: 'Escuela Benito Juárez', title: 'Kermés', day: 'Sábado 12 de junio', time: '10 a 16 h', what: what('Tacos y juegos'), price: 'Entrada libre' }],
  ['poster', 'Cartel: se vende leña seca, 80 € la tonelada, reparto a domicilio. Llamar a Paco 600 555 014', { title: 'Se vende leña seca', price: '80 € la tonelada', what: what('Reparto a domicilio'), reach: 'Llamar a Paco 600 555 014' }],
  ['invitation', 'Invitación para los XV años de Ximena, 14 de agosto a las 7 pm en el Salón Las Palmas. Confirmar con Lupita 555-0188', { title: 'XV años', who: 'Ximena', day: '14 de agosto', time: '7 pm', place: 'Salón Las Palmas', rsvp: 'Confirmar con Lupita 555-0188', notes: [] }],
  ['menu', 'Menú del día para el Bar Goya: lentejas o ensalada, pollo asado o merluza, postre y café, 13 €. Ponlo bonito, a Marisa le gusta el azul', { host: 'Bar Goya', title: 'Menú del día', line: '13 €', sections: [{ name: 'Primero', items: [{ name: 'Lentejas o ensalada' }] }, { name: 'Segundo', items: [{ name: 'Pollo asado o merluza' }] }, { name: 'Postre', items: [{ name: 'Postre y café' }] }], notes: '', reach: '' }],
  // Portuguese
  ['flyer', 'Faz um panfleto da minha faxina: limpo casas e escritórios, R$ 150 a diária, WhatsApp 11 95555-0142. Pode ser Rosa ou Lilás', { title: 'Faxina', what: what('Limpo casas e escritórios'), price: 'R$ 150 a diária', reach: 'WhatsApp 11 95555-0142' }],
  ['invitation', 'Convite para o chá de bebê da Lívia, domingo 9 de maio às 15h, Rua das Flores 40. Confirmar até 1 de maio', { title: 'Chá de bebê', who: 'Lívia', day: 'Domingo, 9 de maio', time: '15h', place: 'Rua das Flores 40', rsvp: 'Confirmar até 1 de maio', notes: [] }],
  ['poster', 'Cartaz para a Festa Junina da Paróquia, dia 20 de junho a partir das 17h. Traga um prato de doce', { host: 'Paróquia', title: 'Festa Junina', day: '20 de junho', time: 'A partir das 17h', what: what('Traga um prato de doce') }],
  // French
  ['flyer', 'Fais-moi un flyer pour le vide-grenier du dimanche 6 juin, de 8h à 17h, place du Marché. Buvette sur place. Merci à Julien pour la photo', { title: 'Vide-grenier', day: 'Dimanche 6 juin', time: '8h à 17h', place: 'Place du Marché', what: what('Buvette sur place') }],
  ['poster', 'Affiche pour les Portes ouvertes du Lycée Pasteur, samedi 13 mars de 9h à 12h', { host: 'Lycée Pasteur', title: 'Portes ouvertes', day: 'Samedi 13 mars', time: '9h à 12h' }],
  ['menu', 'Carte pour la Crêperie du Port : Complète 9 €, Beurre sucre 4 €, Cidre 3 €', menu('Crêperie du Port', ['Complète', '9 €'], ['Beurre sucre', '4 €'], ['Cidre', '3 €'])],
]
async function made(kind, words, some, { count = 1, real = false } = {}) {
  const design = designContext(designOf(kind), words, { nodes: [] }, NOW, []), served = servedBy(design), shown = []
  assert.ok(served, `not served: ${words}`)
  const answer = (request) => (isCheck(request) ? checkAnswer(request) : { words: { ...(served.family === 'event' ? E : {}), ...some }, parts: [], thing: '', lang: served.lang, choices: [] })
  const out = await makeReady({ ask: async (step, request) => ({ toolCall: { name: request.function_call.name, arguments: JSON.stringify(answer(request)) }, usage: { inputTokens: 100, outputTokens: 100 } }), picture: real ? pictureOf : async () => { throw new Error('none') }, pixels: real ? pixelsOf : async () => null, publish: async (one) => { shown.push(one) } },
    { design: { ...design, page: { ...design.page, ...served.page } }, served, config: designConfig(), routes: { idea: { price: { inPerMillion: 0.1, outPerMillion: 0.4 } } }, count, now: NOW })
  const last = shown.at(-1)
  return { state: out.state, reason: out.reason, unfit: out.log.filter((one) => one.unfit).map(({ name, unfit }) => `${name}: ${unfit.join('; ')}`), left: last?.left ?? [], page: last?.notes.map(({ text }) => text ?? '').join(' ').replace(/\s+/g, ' ') ?? null, say: last?.say ?? '', shown }
}
for (const [i, name] of ['the first eight', 'the next eight', 'the last eight'].entries()) test(`an ordinary request with a whole answer is a page, whatever name was said to us beside it: ${name}`, async () => {
  assert.equal(CASES.length, 24)
  for (const [kind, words, some] of CASES.slice(i * 8, i * 8 + 8)) {
    const out = await made(kind, words, some, { count: 3, real: true })
    assert.equal(out.state, 'made', `${words}\n${JSON.stringify(out.unfit)}`)
  }
})
// what an agent forgets of names: [request, what it gave, the names]
const FORGOTTEN = [
  ['flyer for open mic, March 6\nPriya\nMarco\nImani', { title: 'Open mic', day: 'March 6' }, ['Priya', 'Marco', 'Imani']],
  ['flyer for open mic, March 6, music: Imani', { title: 'Open mic', day: 'March 6' }, ['Imani']],
  ['flyer for a pottery talk by Osei at MIT, March 6', { title: 'Pottery talk', day: 'March 6', place: 'MIT' }, ['Osei']],
  ['Flyer für einen Vortrag von Weber am 6. Juni', { title: 'Vortrag', day: '6. Juni' }, ['Weber']],
  ['Flyer für das Konzert am 6. Juni. Lena Brandt singt', { title: 'Konzert', day: '6. Juni' }, ['Lena Brandt']],
  ['volante para la feria, 6 de junio. Lugar: Zacatlán', { title: 'Feria', day: '6 de junio' }, ['Zacatlán']],
  ['panfleto para a festa das crianças com Iracema, 6 de junho', { title: 'Festa das crianças', day: '6 de junho' }, ['Iracema']],
]
test('a name that is not on the page never refuses it, and the reply names it', async () => {
  for (const [words, some, names] of FORGOTTEN) {
    const out = await made('flyer', words, some)
    assert.equal(out.state, 'made', `${words}\n${JSON.stringify(out.unfit)}`)
    for (const name of names) assert.ok(out.left.some((one) => one.includes(name)), `${name} of ${words}: ${JSON.stringify(out.left)}`)
  }
})
// (behind a title with a full stop, or as the first word of a sentence)
const UNHEARD = [
  ['flyer for a pottery talk by Dr. Okafor, March 6 at 7 pm', { title: 'Pottery talk', day: 'March 6', time: '7 pm' }, 'Okafor'],
  ['Flyer für einen Vortrag von Dr. Weber am 6. Juni', { title: 'Vortrag', day: '6. Juni' }, 'Weber'],
  ['volante para la charla del Dr. Quiroga, 6 de junio', { title: 'Charla', day: '6 de junio' }, 'Quiroga'],
  ['flyer for a lecture with Prof. Lindqvist on March 6', { title: 'Lecture', day: 'March 6' }, 'Lindqvist'],
  ['flyer for yoga, March 6. Priya teaches it', { title: 'Yoga', day: 'March 6' }, 'Priya'],
  ['volante para clase de salsa, 6 de junio. Yesenia da la clase', { title: 'Clase de salsa', day: '6 de junio' }, 'Yesenia'],
  ['panfleto para aula de samba, 6 de junho. Jurema ensina', { title: 'Aula de samba', day: '6 de junho' }, 'Jurema'],
  ['flyer pour un cours de danse, 6 juin. Solène donne le cours', { title: 'Cours de danse', day: '6 juin' }, 'Solène'],
  ['Flyer für Yoga am 6. Juni. Aylin unterrichtet', { title: 'Yoga', day: '6. Juni' }, 'Aylin'],
]
test('a name behind "Dr." and one that opens a sentence are named as well', async () => {
  const lost = []
  for (const [words, some, name] of UNHEARD) { const out = await made('flyer', words, some); if (out.state !== 'made' || !out.left.some((one) => one.includes(name))) lost.push(`${words}: ${out.state} ${JSON.stringify(out.left)}`) }
  assert.deepEqual(lost, [])
})
test('a street, a word for everybody and what is only said to us are no such names', async () => {
  for (const [words, some] of [
    ['flyer for open mic, March 6 at 12 Cedar Dr. Call 555-0142', { title: 'Open mic', day: 'March 6', address: '12 Cedar Dr.', reach: 'Call 555-0142' }],
    ['flyer for open mic, March 6 at 9 Main St. Bring a friend', { title: 'Open mic', day: 'March 6', address: '9 Main St.', act: 'Bring a friend' }],
    ['flyer for open mic, March 6. Everyone plays one song. Kids sing first', { title: 'Open mic', day: 'March 6', what: what('Everyone plays one song', 'Kids sing first') }],
    ['panfleto: Festa da Paróquia, 6 de junho', { title: 'Paróquia em festa', day: '6 de junho' }],
    ['flyer for open mic, March 6. Mom reads to the kids', { title: 'Open mic', day: 'March 6' }],
    ['flyer for open mic, March 6\nThanks\nTobias', { title: 'Open mic', day: 'March 6', what: what('Tobias') }],
    ['flyer for open mic, March 6. Mom will print it. Nadia likes green. Thanks a lot', { title: 'Open mic', day: 'March 6' }],
  ]) { const out = await made('flyer', words, some); assert.deepEqual([out.state, out.left], ['made', []], words) }
})
test('a day in a sentence that opens with a name stands on the page, and the name is not lost', async () => {
  const lost = []
  for (const [words, title, day, name] of [
    ['flyer for watercolor evenings. Ines teaches it on Thursday', 'Watercolor evenings', /thursday/i, 'Ines'], ['flyer for watercolor evenings. Ines teaches it every Thursday', 'Watercolor evenings', /thursday/i, 'Ines'], ['flyer for the garden stage. Tobias sings on Sunday', 'Garden stage', /sunday/i, 'Tobias'],
    ['volante para clases de acuarela. Marisol da la clase el jueves', 'Clases de acuarela', /jueves/i, 'Marisol'], ['Flyer für Aquarellabende. Henrike unterrichtet am Donnerstag', 'Aquarellabende', /donnerstag/i, 'Henrike'],
  ]) { const out = await made('flyer', words, { title }); if (out.state !== 'made' || !day.test(out.page) || !(out.page.includes(name) || out.left.some((one) => one.includes(name)))) lost.push(`${words}: ${out.state} ${out.page} ${JSON.stringify(out.left)}`) }
  assert.deepEqual(lost, [])
})
test('names in a numbered list are named, and the number before a line is no number of theirs', async () => {
  const out = await made('flyer', 'flyer for open mic, March 6\n1. Ines\n2. Tobias\n3. Marisol', { title: 'Open mic', day: 'March 6' })
  assert.equal(out.state, 'made', JSON.stringify(out.unfit))
  for (const name of ['Ines', 'Tobias', 'Marisol']) assert.ok(out.page.includes(name) || out.left.some((one) => one.includes(name)), `${name}: ${out.page} ${JSON.stringify(out.left)}`)
  assert.doesNotMatch(out.page, /(?:^|\s)[123](?=\s|$)/)
})
test('a number before a line that is no counted list of names is a number of theirs', async () => {
  const { owedOn } = await import('../web/app/server/design/ready/held.mjs')
  for (const [words, on, numbers] of [
    ['Flyer Nachhilfe\n7. Klasse Deutsch\n8. Klasse Englisch', ['Nachhilfe'], [7, 8]], ['Flyer Nachhilfe\n1. Klasse Deutsch\n2. Klasse Englisch', ['Nachhilfe'], [1, 2]], ['Flyer Tombola\n1. Preis\n2. Preis', ['Tombola'], [1, 2]],
    ['Flyer Bootshaus\n4. bis 9. Juni zu\n11. Juni offen', ['Bootshaus'], [4, 9, 11]], ['flyer for the lake run\n5. mile run\n10. mile run', ['Lake run'], [5, 10]],
  ]) { const owed = owedOn(on, designContext(designOf('flyer'), words, { nodes: [] }, NOW, [])).join(' | '); for (const number of numbers) assert.match(owed, new RegExp(`(?<!\\d)${number}(?!\\d)`), `${words}: ${owed}`) }
})
test('a day typed without its accent is a day', async () => {
  for (const [words, some, day] of [['volante para el club de ajedrez, miercoles 15:15 a 16:30', { title: 'Club de ajedrez', time: '15:15 a 16:30' }, /mi[eé]rcoles/i], ['panfleto para o clube de xadrez, terça-feira 15:15 às 16:30', { title: 'Clube de xadrez', time: '15:15 às 16:30' }, /terça/i], ['panfleto para o clube de xadrez, terca-feira 15:15 às 16:30', { title: 'Clube de xadrez', time: '15:15 às 16:30' }, /ter[cç]a/i], ['Flyer für den Schachclub, mitwoch 15:15 bis 16:30', { title: 'Schachclub', time: '15:15 bis 16:30' }, /mitt?woch/i]]) {
    const out = await made('flyer', words, some)
    assert.equal(out.state, 'made', words)
    assert.match(`${out.page} ${out.left.join(' ')}`, day, words)
  }
})
test('what is still ours on a certificate stands in brackets, and the reply names it', async () => {
  const empty = { host: '', title: '', who: '', why: '', more: '', day: '', signs: [] }
  for (const [words, some, own, says] of [
    ['certificate for Best Swimmer, Noor Haddad', { title: 'Best Swimmer', who: 'Noor Haddad' }, ['[Your name or group]', '[What it is for, in a sentence]'], /your name or group/i],
    ['Urkunde für Jonas Weber', { who: 'Jonas Weber' }, ['[Dein Name oder deine Gruppe]', '[Wofür es ist, in einem Satz]'], /dein Name|deine Gruppe/i],
  ]) {
    const out = await made('certificate', words, { ...empty, ...some })
    assert.equal(out.state, 'made', words)
    for (const text of own) assert.ok(out.page.includes(text) && !out.page.replaceAll(text, '').includes(text.slice(1, -1)), `${text}: ${out.page}`)
    assert.match(out.say, says, words)
  }
})
test('a set menu with one price for all says what it is called and what it costs on one line, as large as a dish, in every look', async () => {
  const courses = (...rows) => rows.map(([name, dish]) => ({ name, items: [{ name: dish }] }))
  for (const [words, answer, line] of [
    ['Menú del día para la Taberna Olmo: crema de calabaza, bacalao al horno, flan, 14 €', { host: 'Taberna Olmo', title: 'Menú del día', line: '14 €', sections: courses(['Primero', 'Crema de calabaza'], ['Segundo', 'Bacalao al horno'], ['Postre', 'Flan']) }, 'Menú del día · 14 €'],
    ['Mittagsmenü für den Gasthof Ulme: Linsensuppe, Schweinebraten, Pudding, 12 €', { host: 'Gasthof Ulme', title: 'Mittagsmenü', line: '12 €', sections: courses(['Vorspeise', 'Linsensuppe'], ['Hauptgang', 'Schweinebraten'], ['Nachtisch', 'Pudding']) }, 'Mittagsmenü · 12 €'],
    ['set lunch menu for the Elm Tavern: barley soup, roast trout, plum cake, $16', { host: 'Elm Tavern', title: 'Set lunch', line: '$16', sections: courses(['Starter', 'Barley soup'], ['Main', 'Roast trout'], ['Dessert', 'Plum cake']) }, 'Set lunch · $16'],
  ]) {
    const { shown } = await made('menu', words, answer, { count: 3 })
    assert.ok(shown.length >= 2, words)
    for (const { notes, take } of shown) {
      const sizeOf = (note) => Number(note.style.fontSize), said = notes.find((note) => note.text?.replace(/\s+/g, ' ') === line), dishes = notes.filter((note) => answer.sections.some(({ items }) => items[0].name === note.text?.replace(/\s+/g, ' '))), host = notes.find((note) => note.text?.replace(/\s+/g, ' ') === answer.host)
      assert.ok(said, `${take.name}: ${notes.map(({ text }) => text).filter(Boolean).join(' | ')}`)
      assert.equal(dishes.length, 3, take.name)
      assert.ok(sizeOf(said) >= Math.max(...dishes.map(sizeOf)) * 0.98 && sizeOf(said) < sizeOf(host), `${take.name}: ${sizeOf(said)} for dishes of ${dishes.map(sizeOf)}`)
    }
  }
})
test('what the delivery costs is no price of the menu', async () => {
  const { shown } = await made('menu', 'menu for the Elm Tavern: barley soup, roast trout, plum cake. Delivery $4', { host: 'Elm Tavern', title: 'Menu', line: 'Delivery $4', sections: [{ name: '', items: ['Barley soup', 'Roast trout', 'Plum cake'].map((name) => ({ name })) }] }, { count: 3 })
  assert.ok(shown.length >= 2)
  for (const { notes, take } of shown) { const sizeOf = (text) => Number(notes.find((note) => note.text?.replace(/\s+/g, ' ') === text)?.style.fontSize); assert.ok(sizeOf('Delivery $4') < sizeOf('Barley soup'), `${take.name}: ${sizeOf('Delivery $4')} and ${sizeOf('Barley soup')}`) }
})
test('the name of whoever a certificate is for is no picture on it', async () => {
  const { shown } = await made('certificate', 'certificate for Star Reader, Daisy Moon', { title: 'Star Reader', who: 'Daisy Moon' }, { count: 3 }), prize = shown.find(({ take }) => take.name === 'First prize')
  assert.ok(prize)
  const bare = (await made('certificate', 'certificate for Star Reader, Noor Haddad', { title: 'Star Reader', who: 'Noor Haddad' }, { count: 3 })).shown.find(({ take }) => take.name === 'First prize'), marks = ({ notes }) => JSON.stringify(notes.filter((note) => note.style?.role === 'art'))
  assert.equal(marks(prize), marks(bare))
})
test('a number, a day, an hour, a price and a phone still refuse it', async () => {
  for (const [words, some, gone] of [
    ['flyer for open mic, March 6 at 7 pm with Imani', { title: 'Open mic', day: 'March 6' }, /7/],
    ['flyer for open mic, March 6 with Imani, tickets $12', { title: 'Open mic', day: 'March 6' }, /12/],
    ['flyer for open mic, March 6 with Imani, call 555-0142', { title: 'Open mic', day: 'March 6' }, /555-0142/],
  ]) {
    const design = designContext(designOf('flyer'), words, { nodes: [] }, NOW, []), { owedOn } = await import('../web/app/server/design/ready/held.mjs')
    assert.match(owedOn([some.title, some.day], design).join(' | '), gone, words)
    assert.ok(!owedOn([some.title, some.day], design).includes('Imani'), words)
  }
})
test('a wish for large letters as a sentence of its own makes the whole page large, in five languages, and the reply does not call it undone', async () => {
  const DISHES = [['Forelle', '19 €'], ['Suppe', '6 €'], ['Brot', '3 €'], ['Salat', '7 €'], ['Kuchen', '5 €'], ['Tee', '2 €'], ['Saft', '4 €'], ['Kaffee', '3 €']], said = DISHES.map((one) => one.join(' ')).join(', ')
  const sizes = (one) => one.shown.at(-1).notes.filter(({ text }) => DISHES.some(([name]) => name === text)).map(({ style }) => Number(style.fontSize))
  for (const [ask, wish] of [['menu for Harbor Kitchen', 'Big letters please'], ['Speisekarte für die Hafenküche', 'Große Schrift bitte'], ['menú para la Casa Aliso', 'Letra grande por favor'], ['cardápio para a Casa Aliso', 'Letras grandes por favor'], ['menu pour la Maison Aulne', 'Gros caractères s’il vous plaît']]) {
    const host = ask.replace(/^.*? (?:for|für die|para la|para a|pour la) /, ''), usual = await made('menu', `${ask}: ${said}`, menu(host, ...DISHES)), large = await made('menu', `${ask}: ${said}. ${wish}`, menu(host, ...DISHES))
    assert.equal(sizes(usual).length, DISHES.length, ask)
    assert.ok(Math.min(...sizes(large)) > Math.min(...sizes(usual)) * 1.15, `${wish}: ${sizes(usual)} and ${sizes(large)}`)
    assert.deepEqual(large.left, [], wish)
    assert.doesNotMatch(large.say, /letter|schrift|buchstab|letra|caract|umgesetzt/i, `${wish}: ${large.say}`)
  }
})
