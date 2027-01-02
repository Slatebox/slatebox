// A number belongs to the words beside it: the number of a house to its street, an age to its birthday, "4 evenings" to what there are four of.
// Before this an invitation in an unmarked sentence lost its street and had a bare "30" and "5" on it (TEST, 2027-01-01).
import './fixtures/studio-on.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { pagesContext } from '../web/app/server/exec/design-draft.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { turnedRound } from '../web/app/server/design/facts.mjs'
import { isBareNumber, numbersWithWords, withItsWords } from '../web/app/server/design/number-words.mjs'
import { billsIn, billsOf, withoutBills } from '../web/app/server/design/ready/bills.mjs'
import { leftOut, placedIn } from '../web/app/server/design/ready/guard.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { checkAnswer } from './fixtures/design-ready/check.mjs'

const NOW = new Date('2027-01-01T12:00:00Z')
/** A page as it is made from what the agent answers. */
async function made(said, label, lang, words, may = false, calls = [], more = {}) {
  const design = pagesContext(designOf(label), said, null, NOW), shown = [], drawn = [], answer = (name, value) => ({ toolCall: { name, arguments: JSON.stringify(value) } })
  await makeReady({
    ask: async (_, request) => { const { name } = request.function_call; calls.push(name); return name === 'design_check' ? answer(name, checkAnswer(request)) : name === 'design_fill' && words ? answer(name, { another: [], keepOff: [], mayPrint: [], occasion: 'day', onlyToUs: [], thing: '', choices: [], lang, words, ...more }) : null },
    picture: async (...asked) => { drawn.push(JSON.stringify(asked)); return null }, pixels: async () => null, publish: async (one) => { shown.push(one) }, remember: async () => {},
  }, { design, config: designConfig(), routes: { idea: { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: servedBy(design, { least: 1 }), count: 1, now: NOW })
  if (may && !shown[0]) return null
  assert.ok(shown[0], `a page is made: ${said}`)
  return { lines: shown[0].words.map(({ text }) => text.replace(/\s+/g, ' ')), left: shown[0].left ?? [], say: shown[0].say ?? '', drawn: drawn.join('\n') }
}
const owed = (said, page) => leftOut(page, pagesContext(designOf('poster'), said, null, NOW)).map((one) => one.said)

test('a street with its number and an age with its word are one thing, in marked and unmarked sentences', () => {
  for (const [said, ...units] of [
    ['invitation pour les 30 ans de Zoé à 20 h chez nous 5 rue des Lilas apporte un dessert', '30 ans', '5 rue des Lilas'],
    ['12 bis avenue Victor Hugo, 75016 Paris', '12 bis avenue Victor Hugo'], ['6 pm our place 7 birch lane bring a salad', '7 birch lane'],
    ['zum 60. Geburtstag um 15 Uhr Gartenweg 3 bringt Kuchen', '60. Geburtstag', 'Gartenweg 3'], ['Lange Straße 12a ab 9 Uhr', 'Lange Straße 12a'],
    ['Calle Mayor 12, a las 5', 'Calle Mayor 12'], ['Via Roma 5, ore 20', 'Via Roma 5'], ['Rua das Flores 21 às 19h', 'Rua das Flores 21'],
    // none of these is a street or an age
    ['bring 3 friends this spring, 5 dollars'], ['Marktplatz 20 Uhr'], ['Sportplatz 9 bis 12 Uhr'], ['2 lane road closed'], ['tickets via email 5 dollars'], ['a 5 mile run on river road'],
  ]) assert.deepEqual(numbersWithWords(said).map((one) => one.said), units, said)
  assert.equal(withItsWords('5', '5'), null)
  // one word beside a number is not its meaning
  for (const said of ['no one under 21', 'kinder unter 6 frei', 'gratuit pour les moins de 12 ans', 'de 6 à 10 ans', 'not at 5 Oak Street', 'ages 16 and up']) assert.equal(withItsWords(/\d+(?=\D*$)/.exec(said)[0], said), null, said)
  assert.equal(withItsWords('14', 'mit einer Übung um 14 Uhr und einem Flohmarkt'), 'Übung um 14 Uhr')
  for (const said of ['es gibt keine Übung um 14 Uhr', 'nicht zur Übung um 14 Uhr']) assert.equal(withItsWords('14', said), null, said)
  // what stands behind it can turn it as well
  assert.equal(withItsWords('5', 'there is a tour at 5 pm and cake'), 'tour at 5 pm')
  for (const said of ['there is a tour at 5 pm only for members', 'there is a tour at 5 pm or later', 'es gibt Kaffee um 5 Uhr gratis']) assert.equal(withItsWords('5', said), null, said)
  // a street that never ends is read in no time
  for (const long of [`calle ${'de '.repeat(6000)}x`, 'Via Roma '.repeat(2000), `5 rue${' '.repeat(20000)}x`]) assert.deepEqual(numbersWithWords(long), [])
  for (const bare of ['40', ' 8.', '7,5']) assert.ok(isBareNumber(bare)); for (const more of ['$40', '40 ans', '18:00', '50%']) assert.ok(!isBareNumber(more), more)
})

test('their own street and date are no swap, and another number in the place of theirs is one', () => {
  const said = 'invitation pour les 30 ans de Zoé le 12 mars à 20 h chez nous 5 rue des Lilas apporte un dessert et préviens Paul au 06 12 55 01 77'
  assert.deepEqual(turnedRound(['30 ans de Zoé', '12 mars', '20 h', 'Chez nous, 5 rue des Lilas'], said), [])
  assert.match(turnedRound(['20 rue des Lilas'], said).join(), /puts 20 in the wrong place/)
  assert.match(turnedRound(['Ben turns 8 years old'], 'Ben is 5 years old, party at 8 pm').join(), /puts 8 in the wrong place/)
})

test('an invitation keeps the street and the age whole, and no number stands on it alone', async () => {
  const fr = 'invitation pour les 30 ans de Zoé le 12 mars à 20 h chez nous 5 rue des Lilas apporte un dessert et préviens Paul au 06 12 55 01 77'
  const words = { title: 'Anniversaire de Zoé', who: 'Zoé', line: 'Apporte un dessert', day: '12 mars', time: '20 h', place: 'Chez nous', address: '', rsvp: 'Préviens Paul au 06 12 55 01 77' }
  for (const [said, lang, given, ...must] of [
    [fr, 'fr', words, '5 rue des Lilas', '30 ans', '12 mars'],
    [fr, 'fr', { ...words, title: '30 ans de Zoé', address: '5 rue des Lilas' }, '5 rue des Lilas', '30 ans de Zoé', '12 mars'],
    ['Einladung zum 60. Geburtstag von Karl am 9. Mai um 15 Uhr bei uns Gartenweg 3 bringt Kuchen mit', 'de', { title: 'Geburtstag', who: 'Karl', line: 'Bringt Kuchen mit', day: '9. Mai', time: '15 Uhr', place: 'Bei uns' }, 'Gartenweg 3', '60. Geburtstag'],
    ["invitation to Mia's 30th birthday june 5 at 6 pm our place 7 birch lane bring a salad", 'en', { title: 'Birthday', who: 'Mia', line: 'Bring a salad', day: 'June 5', time: '6 pm', place: 'Our place' }, '7 birch lane', '30th birthday'],
  ]) {
    const { lines } = await made(said, 'invitation', lang, given), page = lines.join('\n').toLowerCase()
    for (const one of must) assert.ok(page.includes(one.toLowerCase()), `${one} on ${JSON.stringify(lines)}`)
    assert.deepEqual(lines.filter(isBareNumber), [], said)
  }
})

test('a number nobody can read by itself is named in the reply and set on no page', () => {
  for (const family of ['event', 'invite', 'post']) {
    const { content, left } = placedIn({ title: 'Party' }, family, [{ said: '40', why: 'a number of theirs' }])
    assert.deepEqual([content, left], [{ title: 'Party' }, ['40']], family)
  }
})

test('how many there are of something is owed by itself, also when its digit stands in another number', async () => {
  const pottery = 'Locandina: corso di ceramica, 5 incontri: 4 marzo, 11 marzo, 18 marzo, 25 marzo, 1 aprile, ore 18, Studio Terra'
  assert.deepEqual(owed(pottery, ['Corso di ceramica', '4, 11, 18, 25 marzo, 1 aprile', 'ore 18', 'Studio Terra']), ['5 incontri'])
  assert.deepEqual(owed(pottery, ['Corso di ceramica', '5 incontri', '4, 11, 18, 25 marzo, 1 aprile', 'ore 18', 'Studio Terra']), [])
  // in words on the page it is there, and an hour is no count
  assert.deepEqual(owed('Poster: knitting, 3 evenings in March, 7 pm, Wool Shop', ['Knitting', 'Three evenings in March', '7 pm', 'Wool Shop']), [])
  assert.deepEqual(owed('Cartel: taller de barro, a las 8 horas, el 18 de mayo, Casa Luna', ['Taller de barro', '18 de mayo', '8:00', 'Casa Luna']), [])
  const { lines } = await made('Flyer for a knitting course, 3 evenings: March 4, March 11, March 18, 7 pm, Wool Shop, $40', 'flyer', 'en', { title: 'Knitting course', day: 'March 4, 11, 18', time: '7 pm', place: 'Wool Shop', price: '$40' })
  assert.ok(lines.includes('3 evenings'), JSON.stringify(lines))
})

test('the words over the facts are in the language of the page, or are not there', async () => {
  const words = { title: 'Corso di ceramica', day: '4 marzo', time: 'alle 18', place: 'Studio Terra', price: '80 € a persona' }, english = /^(?:Day|Time|Place|Price|When|Where|Contact|Come along)$/
  const it = (await made('Locandina per il corso di ceramica, 4 marzo alle 18, Studio Terra, 80 € a persona', 'poster', 'it', words)).lines
  assert.ok(it.includes('Prezzo'), JSON.stringify(it)); assert.deepEqual(it.filter((line) => english.test(line)), [])
  const pl = (await made('Plakat na warsztaty ceramiki, 4 marca o 18, Studio Terra, 80 zł', 'poster', 'pl', { title: 'Warsztaty ceramiki', day: '4 marca', time: 'o 18', place: 'Studio Terra', price: '80 zł' })).lines
  assert.ok(pl.includes('80 zł')); assert.deepEqual(pl.filter((line) => english.test(line) || !line.trim()), [])
  const de = (await made('Plakat für den Töpferkurs, 4. März, 18 Uhr, Werkstatt, 80 €', 'poster', 'de', { title: 'Töpferkurs', day: '4. März', time: '18 Uhr', place: 'Werkstatt', price: '80 €' })).lines
  assert.deepEqual(de.filter((line) => english.test(line)), [])
})

test('with two numbers of a kind each stays with its own word: a right line is never called wrong', () => {
  for (const [said, ...right] of [
    ['Affiche pour le stage de cirque, 9 mai à 10 h, salle Ravel, pour enfants de 6 à 10 ans', 'Dès 6 ans', 'Dès 6 ans et jusqu’à 10 ans', 'De 6 à 10 ans'],
    ['Zelten, 9. Juli, 9 Uhr, für Kinder von 3 bis 11 Jahren', 'Ab 3 Jahren', 'Bis 11 Jahre', '3 bis 11 Jahre'],
    ['Camp, July 9, ages 3-11, kids of 11 years old get a prize', 'From 3 years old'],
    ['Poster for the camp, July 9, for kids 5 to 12 years old', 'From 5 years old', 'From 5 years old up to 12'],
    ['Locandina per la colonia, 9 luglio, per bambini dai 6 ai 12 anni', 'Dai 6 anni ai 12 anni'],
    ['Cartaz da colônia, 9 de julho, para crianças de 6 a 12 anos', 'A partir de 6 anos, até 12 anos'],
    ['Cartel del taller, 9 de julio, niños entre 7 y 11 años', 'Desde 7 años', 'Hasta 11 años'],
    ['Plakat zum Zelten, 9. Juli, Kinder zwischen 8 und 13 Jahren', 'Ab 8 Jahren', 'Bis 13 Jahre'],
    ['Since 1990, 35 years of Café Lou, 9 Elm Road, open for ages 18 years old and up', '35 years of Café Lou', '35 years old', '18 years old and up'],
    ['Poster for the concert, May 9, 8 pm, 14 Mill Lane, parking at number 20 on Oak Street', 'Parking: 20 Oak Street', '14 Mill Lane'],
    ['Plakat zum Konzert, 9. Mai, 20 Uhr, Hofweg 3, parken in der Lindenstraße 17', 'Lindenstraße 17', 'Hofweg 3'],
    ['concert le 9 mai à 20 h, 14 rue Haute, parking au 6 de la rue des Lilas', 'Parking : 6 rue des Lilas', '14 rue Haute'],
  ]) for (const line of right) assert.deepEqual(turnedRound([line], said), [], `${line} of ${said}`)
  for (const [said, wrong] of [
    ['Poster for the concert, May 9, 8 pm, 14 Mill Lane, parking at number 20 on Oak Street', 'Parking: 14 Oak Street'],
    ['concert le 9 mai à 20 h, 14 rue Haute, parking au 6 de la rue des Lilas', 'Parking : 14 rue des Lilas'],
    ['Plakat zum Konzert, 9. Mai, 20 Uhr, Hofweg 3, parken in der Lindenstraße 17', 'Lindenstraße 3'],
    ['party for her 6th birthday and their 30th anniversary', 'Her 30th birthday'], ['Fest zum 6. Geburtstag von Ida, 12 Kinder sind da, um 15 Uhr', '15. Geburtstag'],
  ]) assert.equal(turnedRound([wrong], said).length > 0, true, `${wrong} of ${said}`)
})

/** A page whose writer leaves a line out and mends nothing, by lines, with what the reply names. */
const silent = [
  ['poster for the trivia night may 8 7 pm oak pub no more than 6 people to a team no one under 21', 'en', { title: 'Trivia night', day: 'May 8', time: '7 pm', place: 'Oak Pub' }, /(?<!no more than )\b6 people|(?<!no one )under 21/i, /no more than 6 people/, /no one under 21/],
  ['plakat zum hoffest am 8 mai 14 uhr hof lindner kinder unter 6 frei erwachsene 4 euro', 'de', { title: 'Hoffest', day: '8. Mai', time: '14 Uhr', place: 'Hof Lindner', price: 'Erwachsene 4 Euro' }, /(?<!unter )\b6 frei/i, /kinder unter 6 frei/],
  ['cartel del baile 8 de mayo a las 20 h casa luna menores de 6 gratis máximo 40 personas', 'es', { title: 'Baile', day: '8 de mayo', time: '20 h', place: 'Casa Luna' }, /(?<!menores de )\b6 gratis|(?<!máximo )40 personas/i, /menores de 6 gratis/, /máximo 40 personas/],
  ['poster for the barn dance may 8 at 7 pm miller barn kids under 6 free adults 10 dollars ages 16 and up after 9 pm', 'en', { title: 'Barn dance', day: 'May 8', time: '7 pm', place: 'Miller barn', price: 'Adults $10' }, /(?<!under )\b6 free|\b16 and$|^up after/im, /kids under 6 free/, /ages 16 and up/],
  ['affiche pour le bal du 8 mai à 20 h salle Ravel gratuit pour les moins de 12 ans réservations Ana 06 12 34 56 78', 'fr', { title: 'Bal', day: '8 mai', time: '20 h', place: 'Salle Ravel' }, /(?<!moins de )\b12 ans|Ana 06$/im, /moins de 12 ans/],
  ['cartaz do baile dia 8 de maio às 20h no clube menores de 12 não pagam reservas com Ana 21 91234 5678', 'pt', { title: 'Baile', day: '8 de maio', time: '20h', place: 'Clube' }, /\b12 não|Ana 21$/im, /menores de 12 não pagam/],
  ['plakat für den tanzabend am 8 mai 20 uhr stadthalle ab 16 jahren anmeldung bei ana 0171 2345678', 'de', { title: 'Tanzabend', day: '8. Mai', time: '20 Uhr', place: 'Stadthalle' }, /(?<!ab )\b16 jahren|ana 0171$/im, /ab 16 jahren/],
  // others of the same kind
  ['flyer for the lake swim may 8 9 am north dock do not park within 20 feet of the gate', 'en', { title: 'Lake swim', day: 'May 8', time: '9 am', place: 'North Dock' }, /(?<!within )\b20 feet/i, /within 20 feet/],
  ['locandina per il ballo 8 maggio ore 21 sala blu vietato ai minori di 14 anni fino a 50 posti', 'it', { title: 'Ballo', day: '8 maggio', time: 'ore 21', place: 'Sala Blu' }, /(?<!minori di )\b14 anni|(?<!fino a )50 posti/i, /minori di 14 anni/, /fino a 50 posti/],
  ['poster for the swap meet may 8 10 am gym everything free except 3 bikes doors not open before 9 am', 'en', { title: 'Swap meet', day: 'May 8', time: '10 am', place: 'Gym' }, /(?<!except )\b3 bikes|(?<!before )\b9 am/i, /except 3 bikes/, /before 9 am/],
  ['poster voor het feest 8 mei 20 uur de kade niet onder de 18 jaar maximaal 2 kaarten', 'nl', { title: 'Feest', day: '8 mei', time: '20 uur', place: 'De Kade' }, /(?<!onder de )\b18 jaar|(?<!maximaal )2 kaarten/i, /onder de 18 jaar/, /maximaal 2 kaarten/],
]
test('no number changes what it means: its whole clause stands on the page, or the reply names it', async () => {
  let pages = 0
  for (const [said, lang, words, shortened, ...clauses] of silent) {
    // (a sentence with a day, an hour and a price in one: no finished page is made of it, and it is drawn the usual way)
    const one = await made(said, /^flyer/.test(said) ? 'flyer' : 'poster', lang, words, true)
    if (!one) continue
    pages += 1
    const page = one.lines.join('\n'), reply = one.left.join('\n')
    assert.doesNotMatch(page, shortened, `${said}\n${page}`); assert.deepEqual(one.lines.filter(isBareNumber), [], said)
    for (const clause of clauses) assert.ok(new RegExp(clause.source, 'i').test(page) || new RegExp(clause.source, 'i').test(reply), `${clause} of ${said}\nPAGE ${page}\nLEFT ${reply}`)
  }
  assert.ok(pages >= 6, `${pages} pages`)
  // the clause is named, and the phone number in it stands on the page all the same
  const dance = silent.find(([said]) => /tanzabend/.test(said)), phone = await made(dance[0], 'poster', 'de', dance[2])
  assert.ok(phone.lines.join('\n').includes('0171 2345678'), phone.lines.join('\n'))
  // between marks the clause is whole, and stands on the page as they wrote it
  for (const [said, lang, words, clause] of [
    ['Plakat zum Hoffest am 8. Mai, 14 Uhr, Hof Lindner, Kinder unter 6 frei, Erwachsene 4 Euro', 'de', { title: 'Hoffest', day: '8. Mai', time: '14 Uhr', place: 'Hof Lindner', price: 'Erwachsene 4 Euro' }, /Kinder unter 6 frei/],
    ['Poster for the trivia night, May 8, 7 pm, Oak Pub, no one under 21, no more than 6 people to a team', 'en', { title: 'Trivia night', day: 'May 8', time: '7 pm', place: 'Oak Pub' }, /no one under 21/i],
    ['Cartel del baile, 8 de mayo, 20 h, Casa Luna, menores de 6 gratis', 'es', { title: 'Baile', day: '8 de mayo', time: '20 h', place: 'Casa Luna' }, /menores de 6 gratis/i],
  ]) assert.match((await made(said, 'poster', lang, words)).lines.join('\n'), clause, said)
})

test('what is told to the one who draws is no fact for the guests', async () => {
  for (const [said, lang, words, direction] of [
    ['Poster with 3 photos of our garden, open garden June 5, 2 pm, 14 Mill Lane', 'en', { title: 'Open garden', day: 'June 5', time: '2 pm', place: '14 Mill Lane' }, /3 photos/],
    ['Affiche avec 2 couleurs seulement, concert le 9 mai à 20 h, salle Ravel', 'fr', { title: 'Concert', day: '9 mai', time: '20 h', place: 'Salle Ravel' }, /2 couleurs/],
    ['Poster for the chess day, May 9, 1 pm, Library, leave 2 lines free for the sponsor', 'en', { title: 'Chess day', day: 'May 9', time: '1 pm', place: 'Library' }, /2 lines/],
    ['Plakat in 2 Farben, Sommerfest am 9. Mai, 15 Uhr, Stadtpark', 'de', { title: 'Sommerfest', day: '9. Mai', time: '15 Uhr', place: 'Stadtpark' }, /2 Farben/],
    ['Cartel con 2 colores, feria del libro, 9 de mayo, 10 h, plaza Mayor', 'es', { title: 'Feria del libro', day: '9 de mayo', time: '10 h', place: 'Plaza Mayor' }, /2 colores/],
    ['Cartel con 2 colores y 3 globos, feria del libro, 9 de mayo, 10 h, plaza Mayor', 'es', { title: 'Feria del libro', day: '9 de mayo', time: '10 h', place: 'Plaza Mayor' }, /2 colores|3 globos/],
    ['Poster for the chess day, May 9, 1 pm, Library, draw 6 pawns along the bottom, make the numbers 8 inches tall', 'en', { title: 'Chess day', day: 'May 9', time: '1 pm', place: 'Library' }, /6 pawns|8 inches/i],
    ['Make me 4 versions of a poster for the dog wash, May 9, 10 am, Pine Park', 'en', { title: 'Dog wash', day: 'May 9', time: '10 am', place: 'Pine Park' }, /4 versions/],
    ['Locandina in 2 pagine, sagra del paese, 9 maggio, ore 18, Piazza Verdi', 'it', { title: 'Sagra del paese', day: '9 maggio', time: 'ore 18', place: 'Piazza Verdi' }, /2 pagine/],
    ['Poster for the spring fair, May 9, noon, Elm Park, 50 copies, 3 sizes', 'en', { title: 'Spring fair', day: 'May 9', time: 'Noon', place: 'Elm Park' }, /50 copies|3 sizes/],
  ]) assert.doesNotMatch((await made(said, 'poster', lang, words)).lines.join('\n'), direction, said)
  // nobody is asked to print it either
  const calls = []
  const { left } = await made('Plakat in 2 Farben, Sommerfest am 9. Mai, 15 Uhr, Stadtpark', 'poster', 'de', { title: 'Sommerfest', day: '9. Mai', time: '15 Uhr', place: 'Stadtpark' }, false, calls)
  assert.ok(!calls.includes('design_mend'), calls.join()); assert.deepEqual(left, ['in 2 Farben'])
})

test('a count in the middle of a sentence is only named, with its clause', () => {
  const said = 'poster for the quiz on may 8 at 7 pm in the oak pub with no more than 6 people to a team and one joker for everybody', one = leftOut(['Quiz', 'May 8', '7 pm', 'Oak Pub'], pagesContext(designOf('poster'), said, null, NOW)).find((some) => /6 people/.test(some.said))
  assert.match(one.said, /no more than 6 people/); assert.ok(one.told && !one.whole, JSON.stringify(one))
  // also where so many numbers are missing that the count is not among the first six
  const many = leftOut(['Quiz'], pagesContext(designOf('poster'), 'poster for the quiz, rounds at 12:05, 13:10, 14:20, 15:30, 16:40, 17:50, 18:55, 19:45, in the oak pub with no more than 6 people to a team and one joker', null, NOW)).find((some) => /6 people/.test(some.said))
  assert.ok(many?.told && !many.whole && /no more than 6 people/.test(many.said), JSON.stringify(many))
  assert.ok(leftOut(['Knitting', 'March 4, 11, 13', '7 pm'], pagesContext(designOf('poster'), 'Poster: knitting, 3 evenings: March 4, 11, 13, 7 pm', null, NOW)).find((some) => some.said === '3 evenings')?.whole)
})

test('a street is the address only where the place of the page stands directly before it: no page sends anybody to another door', async () => {
  const en = { title: 'Book swap', day: 'May 8', time: '7 pm', place: 'Town Hall' }, de = { title: 'Büchertausch', day: '8. Mai', time: '19 Uhr', place: 'Rathaus' }, fr = { title: 'Troc de livres', day: '8 mai', time: '19 h', place: 'Mairie' }, es = { title: 'Trueque de libros', day: '8 de mayo', time: '19 h', place: 'Ayuntamiento' }, pt = { title: 'Troca de livros', day: '8 de maio', time: '19h', place: 'Prefeitura' }, it = { title: 'Scambio di libri', day: '8 maggio', time: 'ore 19', place: 'Municipio' }
  for (const [said, lang, words, street] of [
    ['poster for the book swap may 8 at 7 pm this time at the town hall instead of 12 mill lane', 'en', en, '12 mill lane'], ['poster for the book swap may 8 at 7 pm town hall tickets at 12 mill lane', 'en', en, '12 mill lane'],
    ['poster for the book swap may 8 at 7 pm town hall you can park behind 12 mill lane', 'en', en, '12 mill lane'], ['poster for the book swap may 8 at 7 pm town hall last year it was 12 mill lane', 'en', en, '12 mill lane'],
    ['poster for the book swap may 8 at 7 pm town hall tickets at the bakery, 12 mill lane', 'en', en, '12 mill lane'], ['Poster for the book swap, May 8, 7 pm, Town Hall, tickets at 12 Mill Lane', 'en', en, '12 mill lane'],
    ['plakat büchertausch am 8 mai um 19 uhr diesmal im rathaus statt gartenweg 3', 'de', de, 'gartenweg 3'], ['plakat büchertausch am 8 mai um 19 uhr im rathaus karten gibt es in der lindenstraße 8', 'de', de, 'lindenstraße 8'],
    ['plakat büchertausch am 8 mai um 19 uhr im rathaus gegenüber gartenweg 3', 'de', de, 'gartenweg 3'], ['Plakat Büchertausch am 8. Mai, 19 Uhr, Rathaus, Karten in der Lindenstraße 8', 'de', de, 'lindenstraße 8'],
    ['affiche du troc de livres le 8 mai à 19 h à la mairie au lieu du 8 rue du Port', 'fr', fr, '8 rue du port'], ['affiche du troc de livres le 8 mai à 19 h à la mairie billets en vente 8 rue du Port', 'fr', fr, '8 rue du port'],
    ['cartel del trueque de libros 8 de mayo a las 19 h en el ayuntamiento en vez de calle Mayor 12', 'es', es, 'calle mayor 12'], ['cartel del trueque de libros 8 de mayo a las 19 h en el ayuntamiento entradas en calle Mayor 12', 'es', es, 'calle mayor 12'],
    ['cartaz da troca de livros 8 de maio às 19h na prefeitura em vez da rua das Flores 21', 'pt', pt, 'rua das flores 21'], ['locandina per lo scambio di libri 8 maggio ore 19 municipio biglietti in Via Roma 5', 'it', it, 'via roma 5'],
    // directly behind the place, and still of something else
    ['Poster for the book swap, May 8, 7 pm, Town Hall, 12 Mill Lane for tickets', 'en', en, '12 mill lane'], ['Poster for the book swap, May 8, 7 pm, Town Hall, 12 Mill Lane (tickets only)', 'en', en, '12 mill lane'], ['Poster for the book swap, May 8, 7 pm, Town Hall. 12 Mill Lane sells the tickets', 'en', en, '12 mill lane'],
    // no place on the page, and the street is of the tickets
    ['Poster for the book swap, May 8, 7 pm, tickets at the bakery, 12 Mill Lane', 'en', { ...en, place: '' }, '12 mill lane'], ['poster for the book swap may 8 at 7 pm tickets 12 mill lane', 'en', { ...en, place: '' }, '12 mill lane'],
    // two streets: nobody knows which is which
    ['poster for the book swap may 8 at 7 pm tickets 30 oak street town hall 12 mill lane', 'en', en, '12 mill lane'],
  ]) {
    const one = await made(said, 'poster', lang, words, true)
    if (!one) continue
    const on = one.lines.map((line) => line.toLowerCase()).filter((line) => line.includes(street)), place = words.place.toLowerCase()
    for (const line of on) assert.ok(line.replace(street, '').replace(place, '').match(/\p{L}{3}/u), `${line} of ${said}`)
    if (!on.length) assert.ok(one.left.join('\n').toLowerCase().includes(street) && !one.left.some((text) => text.toLowerCase() === street), `named with the words before it: ${JSON.stringify(one.left)} of ${said}`)
  }
  for (const [said, lang, words, street] of [
    ['poster for the book swap may 8 at 7 pm town hall 12 mill lane bring a book', 'en', en, '12 mill lane'], ['Plakat Büchertausch am 8. Mai, 19 Uhr, Rathaus, Gartenweg 3', 'de', de, 'gartenweg 3'],
    ['Poster for the book swap, May 8, 7 pm, 12 Mill Lane, bring a book', 'en', { ...en, place: '' }, '12 mill lane'],
    ['affiche du troc de livres le 8 mai à 19 h à la mairie 8 rue du Port', 'fr', fr, '8 rue du port'], ['cartel del trueque de libros 8 de mayo a las 19 h en el ayuntamiento, calle Mayor 12', 'es', es, 'calle mayor 12'],
  ]) { const one = await made(said, 'poster', lang, words); assert.ok(one.lines.join('\n').toLowerCase().includes(street), `${street} of ${said}: ${one.lines.join(' / ')}`); assert.ok(!one.left.join().toLowerCase().includes(street), 'and it is not named as missing') }
})

test('a page with no place keeps the street that stands between two marks, wherever in the request it is', async () => {
  for (const [said, label, lang, words, street] of [
    ['Poster: garage sale, 48 Birch Street, May 9, 8 am to noon', 'poster', 'en', { title: 'Garage sale', day: 'May 9', time: '8 am to noon' }, '48 Birch Street'],
    ['Flyer: Lou’s Bakery, fresh bread every day from 7 am, 48 Birch Street', 'flyer', 'en', { title: 'Lou’s Bakery', line: 'Fresh bread every day from 7 am' }, '48 Birch Street'],
    ['Volante para mi taller de bicicletas, calle Mayor 12, lunes a viernes de 9 a 18 h, 600 555 019', 'flyer', 'es', { title: 'Taller de bicicletas', day: 'Lunes a viernes', time: '9 a 18 h', reach: '600 555 019' }, 'calle Mayor 12'],
    ['Business card for Dana Reed, florist, Fern & Fig, 210 Main Street, 555-0148', 'business card', 'en', { who: 'Dana Reed', role: 'Florist', host: 'Fern & Fig', phone: '555-0148' }, '210 Main Street'],
  ]) {
    const { lines, left } = await made(said, label, lang, words)
    assert.ok(lines.join('\n').toLowerCase().includes(street.toLowerCase()), `${street} of ${said}: ${lines.join(' / ')}`); assert.ok(!left.join('\n').toLowerCase().includes(street.toLowerCase()), `it is not named as missing: ${JSON.stringify(left)}`)
  }
})

const SWAP = { en: { title: 'Seed swap', day: 'June 6', time: '4 pm' }, de: { title: 'Hoffest', day: '6. Juni', time: '16 Uhr' }, fr: { title: 'Kermesse', day: '6 juin', time: '16 h' }, es: { title: 'Feria de plantas', day: '6 de junio', time: '16 h' }, pt: { title: 'Feira de plantas', day: '6 de junho', time: '16 h' }, it: { title: 'Festa di quartiere', day: '6 giugno', time: 'ore 16' } }
const HEAD = { en: 'Poster for the seed swap, June 6, 4 pm, ', de: 'Plakat Hoffest, 6. Juni, 16 Uhr, ', fr: 'Affiche kermesse, 6 juin, 16 h, ', es: 'Cartel feria de plantas, 6 de junio, 16 h, ', pt: 'Cartaz feira de plantas, 6 de junho, 16 h, ', it: 'Locandina festa di quartiere, 6 giugno, ore 16, ' }
const onPage = ({ lines }, text) => lines.some((line) => line.toLowerCase().includes(text.toLowerCase()))

const alone = ({ lines }, street) => lines.some((line) => line.trim().toLowerCase() === street.toLowerCase())

test('on a page with no place a street behind a label or a service stands there with those words, or is named with them', async () => {
  for (const [lang, clause, words = {}] of [
    // nobody of them is on the page
    ['en', 'Tickets: the bakery, 12 Mill Lane'], ['en', 'parking, 12 Mill Lane'], ['en', 'drop off, 12 Mill Lane'], ['en', 'after party, 12 Mill Lane'], ['en', 'Questions: Ann Lee, 9 Quarry Road'], ['en', 'sign-up sheet: the pharmacy, 9 Quarry Road'], ['en', 'lost and found: Mrs. Kim, 9 Quarry Road'],
    ['de', 'Vorverkauf: Buchladen Seitenweise, Ahornweg 5'], ['de', 'Parkplätze, Ahornweg 5'], ['fr', 'inscriptions : Mme Morel, 14 rue des Lilas'], ['fr', 'billets au bar, 14 rue des Lilas'],
    ['es', 'entradas: papelería Sol, calle Luna 22'], ['es', 'entradas en el bar, calle Luna 22'], ['pt', 'inscrições: Dona Rosa, rua das Flores 31'], ['pt', 'estacionamento, rua das Flores 31'],
    // the page has them too
    ['en', 'questions: Ann Lee, 9 Quarry Road', { who: 'Ann Lee' }], ['en', 'questions: Ann Lee, 9 Quarry Road', { host: 'Ann Lee' }], ['en', 'questions: Ann Lee, 9 Quarry Road', { line: 'Questions: Ann Lee' }], ['en', 'free parking, 12 Mill Lane', { line: 'Free parking' }], ['en', 'free parking, 12 Mill Lane', { what: [{ text: 'Free parking' }] }],
    ['en', 'tickets: $5, 9 Quarry Road', { price: '$5' }], ['en', 'tickets $5, 9 Quarry Road', { price: '$5' }], ['de', 'Anmeldung: Familie Brandt, Ahornweg 5', { who: 'Familie Brandt' }], ['fr', 'inscriptions : Mme Morel, 14 rue des Lilas', { who: 'Mme Morel' }], ['es', 'entradas: papelería Sol, calle Luna 22', { who: 'Papelería Sol' }],
  ]) {
    const one = await made(HEAD[lang] + clause, 'poster', lang, { ...SWAP[lang], ...words }), piece = clause.slice(0, clause.lastIndexOf(','))
    assert.ok(onPage(one, clause), `${clause}: ${one.lines.join(' / ')} | ${one.left}`); assert.ok(!alone(one, clause.slice(piece.length + 2)), `by itself: ${one.lines}`)
    // a line that stands there already is lengthened, not said twice, and what stands there is not named as missing
    assert.equal(one.lines.filter((line) => line.toLowerCase().includes(piece.toLowerCase())).length, 1, one.lines.join(' / ')); assert.ok(!one.left.some((text) => clause.toLowerCase().includes(text.toLowerCase())), `${clause}: ${one.left}`)
  }
  // the dot of "4 p.m." ends its sentence
  const hour = await made('Poster for the seed swap, June 6, 4 p.m. Tickets: the bakery, 9 Quarry Road', 'poster', 'en', { ...SWAP.en, time: '4 p.m.' }); assert.ok(hour.lines.includes('Tickets: the bakery, 9 Quarry Road'), hour.lines.join(' / '))
  const gifts = await made('Invitation: seed swap dinner, June 6, 4 pm, questions: Ann Lee, 9 Quarry Road', 'invitation', 'en', { title: 'Seed swap dinner', day: 'June 6', time: '4 pm', host: 'Ann Lee' }); assert.ok(onPage(gifts, 'questions: Ann Lee, 9 Quarry Road'), JSON.stringify(gifts))
  // a card has the same rule
  const bill = await made('Business card for Ann Lee, florist, 555-0148, bill to: Ann Lee, 12 Mill Lane', 'business card', 'en', { who: 'Ann Lee', role: 'Florist', phone: '555-0148' }); assert.ok(!alone(bill, '12 Mill Lane') && (onPage(bill, 'bill to: Ann Lee, 12 Mill Lane') || bill.left.includes('bill to: Ann Lee, 12 Mill Lane')), JSON.stringify(bill))
  // what has no room is named with its words
  const long = 'tickets for the whole week and for the evening with the singers from next door, 9 Quarry Road', named = await made(HEAD.en + long, 'poster', 'en', SWAP.en); assert.ok(!onPage(named, '9 Quarry Road') && named.left.some((text) => /singers from next door, 9 Quarry Road/.test(text)), JSON.stringify(named))
})

test('every other street is on the page that has no place by itself, and the words before it are named where the page has not got them', async () => {
  for (const [said, lang, words, street, label = 'poster', unsaid = null] of [
    ['Poster: seed swap, June 6, 4 pm, free coffee, 9 Quarry Road', 'en', { what: [{ text: 'Free coffee' }] }, '9 Quarry Road'], ['Poster: seed swap, June 6, 4 pm, hosted by the Garden Club, 9 Quarry Road', 'en', { host: 'Garden Club' }, '9 Quarry Road'],
    ['Poster for the garage sale of the Kim family, 9 Quarry Road, June 6, 4 pm', 'en', { title: 'Kim family garage sale' }, '9 Quarry Road'], ['Poster for the grand opening of my bakery, 9 Quarry Road, June 6, 4 pm', 'en', { title: 'Grand opening' }, '9 Quarry Road'],
    ['Invitation to dinner with Ann Lee, 9 Quarry Road, June 6, 4 pm', 'en', { title: 'Dinner with Ann', host: 'Ann Lee' }, '9 Quarry Road', 'invitation'], ['Invitation: dinner with Ann Lee, 9 Quarry Road, June 6, 4 pm', 'en', { title: 'Dinner', host: 'Ann Lee' }, '9 Quarry Road', 'invitation'],
    ['Flyer: Lou’s Bakery, fresh bread and coffee, 9 Quarry Road', 'en', { title: 'Lou’s Bakery', line: 'Coffee and fresh bread', day: '', time: '' }, '9 Quarry Road', 'flyer'], ['Poster: seed swap by the Garden Club, 9 Quarry Road, June 6, 4 pm', 'en', { host: 'Garden Club' }, '9 Quarry Road'],
    ['Poster for the after party, 9 Quarry Road, June 6, 4 pm', 'en', { title: 'After party' }, '9 Quarry Road'],
    [`${HEAD.de}Kaffee und Kuchen, Ahornweg 5`, 'de', { what: [{ text: 'Kaffee und Kuchen' }] }, 'Ahornweg 5'], [`${HEAD.fr}entrée libre, 14 rue des Lilas`, 'fr', { what: [{ text: 'Entrée libre' }] }, '14 rue des Lilas'], [`${HEAD.es}entrada gratis, calle Luna 22`, 'es', { what: [{ text: 'Entrada gratis' }] }, 'calle Luna 22'], [`${HEAD.pt}entrada livre, rua das Flores 31`, 'pt', { what: [{ text: 'Entrada livre' }] }, 'rua das Flores 31'],
    ['Business card: Ann Lee, tailor, 9 Quarry Road, 555-0142', 'en', { who: 'Ann Lee', role: 'Tailor', phone: '555-0142', title: '', day: '', time: '' }, '9 Quarry Road', 'business card'],
    // the agent left the words before it out: they are named, and the street stands
    ['Poster: seed swap, June 6, 4 pm, wheelchair access, 9 Quarry Road', 'en', {}, '9 Quarry Road', 'poster', 'wheelchair access'], ['Poster: seed swap, June 6, 4 pm, sign up, 9 Quarry Road', 'en', {}, '9 Quarry Road', 'poster', 'sign up'], ['Poster: seed swap, June 6, 4 pm, set up from 4 pm, 9 Quarry Road', 'en', {}, '9 Quarry Road', 'poster', 'set up from 4 pm'], ['Instagram post: seed swap, June 6, 4 pm, bring a chair, 9 Quarry Road', 'en', {}, '9 Quarry Road', 'instagram post', 'bring a chair'], [`${HEAD.de}Kaffee und Kuchen, Ahornweg 5`, 'de', {}, 'Ahornweg 5', 'poster', 'Kaffee und Kuchen'],
    ['Business card: Ann Lee, tailor, repairs and alterations for all ages, 9 Quarry Road, 555-0142', 'en', { who: 'Ann Lee', role: 'Tailor', phone: '555-0142', title: '', day: '', time: '' }, '9 Quarry Road', 'business card', 'repairs and alterations for all ages'],
  ]) {
    const one = await made(said, label, lang, Object.fromEntries(Object.entries({ ...SWAP[lang], ...words }).filter(([, value]) => value !== '')))
    assert.ok(alone(one, street), `${said}: ${one.lines.join(' / ')} | ${one.left}`); assert.ok(!one.left.some((text) => text.includes(street)), `${said}: ${one.left}`)
    if (unsaid) assert.ok(one.left.includes(unsaid) && !onPage(one, unsaid), `${said}: ${JSON.stringify(one)}`); else assert.deepEqual(one.left.filter((text) => !/^(?:Lee|Ann Lee)$/.test(text)), [], said)
  }
})

test('what they only say to us stands on no page, and the street stands as it would without it', async () => {
  for (const [lang, aside, street, named] of [
    ['en', 'please use blue', '9 Quarry Road', 'named'], ['en', 'use green and white', '9 Quarry Road'], ['en', 'use the big font', '9 Quarry Road'], ['en', 'keep it simple', '9 Quarry Road'], ['en', 'call me if unclear', '9 Quarry Road'], ['en', 'same style as last year', '9 Quarry Road'], ['de', 'bitte in Blau', 'Ahornweg 5', 'named'], ['de', 'nicht zu bunt', 'Ahornweg 5', 'named'],
    ['es', 'en azul por favor', 'calle Luna 22', 'named'], ['es', 'usa letras grandes', 'calle Luna 22'], ['fr', 'en bleu si possible', '14 rue des Lilas'], ['pt', 'em azul por favor', 'rua das Flores 31', 'named'],
  ]) for (const more of [{ onlyToUs: [aside] }, {}]) {
    // (the agent says that it is for us, and it forgets to. named: the reply names it all the same, as it does with a place)
    const one = await made(`${HEAD[lang]}${aside}, ${street}`, 'poster', lang, SWAP[lang], false, [], more)
    assert.ok(alone(one, street), `${street} behind "${aside}": ${one.lines.join(' / ')} | ${one.left}`); assert.ok(!onPage(one, aside), one.lines.join(' / ')); if (more.onlyToUs && !named) assert.ok(!one.left.some((text) => text.includes(aside)), one.left.join(' / '))
  }
  // words to us between a label and its street leave the label where it is
  const sheet = await made(`${HEAD.en}tickets: the bakery, please use blue, 9 Quarry Road`, 'poster', 'en', SWAP.en, false, [], { onlyToUs: ['please use blue'] }); assert.ok(onPage(sheet, 'tickets: the bakery, 9 Quarry Road') && !onPage(sheet, 'blue'), sheet.lines.join(' / '))
  // a label that speaks to us is on no page, and its street stands nowhere by itself
  // (a street they may want on no page is not put back beside the question)
  for (const [lang, clause, street] of [['en', 'strictly confidential, 9 Quarry Road', '9 Quarry Road'], ['de', 'streng vertraulich, Ahornweg 5', 'Ahornweg 5']]) { const one = await made(HEAD[lang] + clause, 'poster', lang, SWAP[lang]); assert.ok(!onPage(one, street), JSON.stringify(one)) }
  for (const [lang, clause, street] of [['de', 'bitte nicht drucken: Joe Park, Ahornweg 5', 'Ahornweg 5'], ['es', 'no imprimir: Joe Park, calle Luna 22', 'calle Luna 22'], ['fr', 'ne pas imprimer : Joe Park, 14 rue des Lilas', '14 rue des Lilas'], ['en', 'do not print: Joe Park, 9 Quarry Road', '9 Quarry Road']]) { const one = await made(HEAD[lang] + clause, 'poster', lang, SWAP[lang]); assert.ok(!onPage(one, street) && !onPage(one, 'Joe Park'), JSON.stringify(one)) }
  for (const [clause, more] of [['keep this off the poster: Joe Park, 9 Quarry Road', {}], ['bill to: Joe Park, 9 Quarry Road', { onlyToUs: ['bill to: Joe Park, 9 Quarry Road'] }]]) { const one = await made(HEAD.en + clause, 'poster', 'en', SWAP.en, false, [], more); assert.ok(!onPage(one, '9 Quarry Road') && !onPage(one, 'Joe Park'), JSON.stringify(one)) }
})

test('a private address is on no page, and the reply says that they asked for it', async () => {
  for (const [lang, said, street] of [
    ['en', 'my address is private, 9 Quarry Road', '9 Quarry Road'], ['en', '9 Quarry Road, my address is private', '9 Quarry Road'], ['en', 'do not print my address, 9 Quarry Road', '9 Quarry Road'], ['en', '9 Quarry Road, please do not print the address', '9 Quarry Road'],
    ['de', 'meine Adresse ist privat, Ahornweg 5', 'Ahornweg 5'], ['de', 'Ahornweg 5, die Adresse bitte nicht drucken', 'Ahornweg 5'], ['es', 'mi dirección es privada, Calle Luna 22', 'Calle Luna 22'], ['es', 'Calle Luna 22, no publiques mi dirección', 'Calle Luna 22'], ['fr', 'mon adresse est privée, 14 rue des Lilas', '14 rue des Lilas'],
  ]) for (const words of [SWAP[lang], { ...SWAP[lang], address: street }, { ...SWAP[lang], place: lang === 'de' ? 'Ahornweg' : 'Home', address: street }]) {
    const one = await made(HEAD[lang] + said, 'poster', lang, words)
    assert.ok(!onPage(one, street), `${said}: ${one.lines.join(' / ')}`); assert.match(one.say, { en: /as you asked/i, de: /wie gewünscht/i, es: /como pediste/i, fr: /comme demandé/i }[lang], `${said}: ${JSON.stringify(one)}`); assert.ok(one.say.includes(street), one.say)
    assert.ok(!one.left.some((text) => text.includes(street)) && one.say.split(street).length === 2 && !one.drawn.includes(street), `named as missing, or drawn: ${JSON.stringify(one)}`)
  }
  // the address of a home is none that is kept off, and a word against it keeps it on
  for (const said of ['the address is a private home, 9 Quarry Road', 'my address is not private, 9 Quarry Road']) { const one = await made(HEAD.en + said, 'poster', 'en', { ...SWAP.en, address: '9 Quarry Road' }); assert.ok(onPage(one, '9 Quarry Road'), `${said}: ${one.lines.join(' / ')}`) }
})

test('where the bill or the finished prints go is on no page, and the reply names it', async () => {
  const WHO = { en: ['Ann Lee', '9 Quarry Road'], de: ['Familie Brandt', 'Ahornweg 5'], fr: ['Mme Morel', '14 rue des Lilas'], es: ['Ana Ruiz', 'calle Luna 22'], pt: ['Dona Rosa', 'rua das Flores 31'], it: ['Anna Conti', 'Via Verdi 17'] }
  for (const [lang, labels] of [
    ['en', ['Invoice to:', 'Invoice to', 'Bill to:', 'Billing address:', 'Send the prints to:', 'Send the finished posters to', 'Please send the invoice to']],
    ['de', ['Rechnung an:', 'Rechnung an', 'Rechnung bitte an', 'Rechnungsadresse:', 'Bitte schickt die fertigen Plakate an']], ['fr', ['Facture à :', 'Facture à', 'Adresse de facturation :', 'Envoyez les affiches imprimées à']],
    ['es', ['Factura a:', 'Factura a nombre de', 'Dirección de facturación:', 'Enviar los carteles impresos a']], ['pt', ['Fatura para:', 'Fatura em nome de', 'Endereço de cobrança:', 'Enviar os cartazes impressos para']],
    ['it', ['Fattura a:', 'Fattura intestata a', 'Indirizzo di fatturazione:', 'Spedire le locandine stampate a']],
  ]) for (const label of labels) for (const [head, tail] of [[HEAD[lang], ''], [HEAD[lang].replace(/, $/, '. '), '.'], [HEAD[lang], lang === 'de' ? ', Eintritt frei' : lang === 'en' ? ', free coffee' : '']]) {
    const [name, street] = WHO[lang], said = `${head}${label} ${name}, ${street}${tail}`
    // the writer leaves it out, and it sets all of it
    for (const more of [{}, { host: name, address: street }, { line: `${label} ${name}, ${street}` }, { what: [{ text: `${label} ${name}` }, { text: street }] }]) {
      const one = await made(said, 'poster', lang, { ...SWAP[lang], ...more }), page = one.lines.join(' / ')
      assert.ok(!onPage(one, street) && !onPage(one, name) && !onPage(one, label.replace(/ ?:$/, '')), `${said}: ${page}`); assert.ok(onPage(one, SWAP[lang].day), page)
      assert.ok(one.left.some((text) => text.includes(label.replace(/ ?:$/, '')) && text.includes(name) && text.includes(street)), `${said}: ${JSON.stringify(one.left)}`)
    }
  }
  const mail = await made(`${HEAD.en}free coffee, invoice to: accounts@oak.example`, 'poster', 'en', { ...SWAP.en, reach: 'accounts@oak.example' }); assert.ok(!onPage(mail, 'accounts@') && mail.left.some((text) => text.includes('accounts@oak.example')), JSON.stringify(mail))
  // with a place, and by rule, where no writer answers
  const hall = await made('Poster for the seed swap, June 6, 4 pm, Union Hall, Invoice to: Ann Lee, 9 Quarry Road', 'poster', 'en', { ...SWAP.en, place: 'Union Hall' }); assert.ok(onPage(hall, 'Union Hall') && !onPage(hall, 'Quarry') && !onPage(hall, 'Ann Lee'), hall.lines.join(' / '))
  for (const said of ['Invoice to: Ann Lee, 9 Quarry Road', 'Send the prints to Ann Lee, 9 Quarry Road']) { const rule = await made(`Poster for the seed swap, June 6, 4 pm, Union Hall, ${said}`, 'poster', 'en', null); assert.ok(onPage(rule, 'Union Hall') && !onPage(rule, 'Quarry') && !onPage(rule, 'Ann Lee') && rule.left.some((text) => text.includes(said)), JSON.stringify(rule)) }
  // who is named elsewhere too stays there
  const both = await made('Poster for the seed swap, June 6, 4 pm, hosted by Ann Lee. Invoice to: Ann Lee, 9 Quarry Road', 'poster', 'en', { ...SWAP.en, host: 'Ann Lee' }); assert.ok(onPage(both, 'Ann Lee') && !onPage(both, 'Quarry') && !onPage(both, 'Invoice'), both.lines.join(' / '))
})
test('the street of a delivery stands on the page, and the reply names who is before it', async () => {
  for (const [lang, street, all] of [
    ['en', '9 Quarry Road', ['deliver to: Fire Station', 'deliver to Union Hall', 'delivery address: Ann Lee', 'ship to: Ann Lee', 'delivery to: Oak Hill and Springfield', 'send the cards to Ann Lee', 'send the posters to Ann Lee']],
    ['de', 'Ahornweg 5', ['Lieferung an Jan Brandt', 'Lieferung an: Feuerwehr', 'Lieferung an Firmen', 'Lieferung an Sonn- und Feiertagen', 'Lieferadresse: Jan Brandt', 'schickt die Plakate an Jan Brandt']], ['fr', '14 rue des Lilas', ['livrer à : Mairie', 'livraison à : Mme Morel']],
    ['es', 'calle Luna 22', ['entregar a: Cruz Roja', 'dirección de entrega: Ana Ruiz', 'enviar los carteles a Ana Ruiz']], ['pt', 'rua das Flores 31', ['entregar em: Igreja São José', 'endereço de entrega: Igreja São José', 'enviar os cartazes para Dona Rosa']], ['it', 'Via Verdi 17', ['consegnare a: Parrocchia San Paolo', 'indirizzo di consegna: Anna Conti', 'spedire le locandine a Anna Conti']],
  ]) for (const before of all) for (const more of [{}, { address: street }]) {
    const said = `${HEAD[lang]}${before}, ${street}`, one = await made(said, 'poster', lang, { ...SWAP[lang], ...more }), page = one.lines.join(' / ')
    assert.ok(onPage(one, street) && !onPage(one, before), `${said}: ${page}`); assert.ok(one.left.some((text) => before.endsWith(text)), `${said}: ${JSON.stringify(one.left)}`)
    // in a sentence of its own it stands there as they wrote it
    const own = await made(`${HEAD[lang].replace(/, $/, '. ')}${before[0].toUpperCase()}${before.slice(1)}, ${street}.`, 'poster', lang, { ...SWAP[lang], ...more }); assert.ok(onPage(own, street) && (more.address || onPage(own, before.slice(1))), `${said}: ${own.lines.join(' / ')}`)
  }
  // and so behind every label that is not for the guests, also one that nobody has heard of: no name of a person is printed there
  for (const [lang, who, street, labels] of [
    ['en', 'Ann Lee', '9 Quarry Road', ['deliver at:', 'delivery at:', 'delivery:', 'hand in to:', 'drop off at:', 'leave with:', 'bring to:', 'return to:', 'pick up at:', 'send to:', 'send the tickets to:', 'tickets to:', 'attn:', 'parcel for:', 'key with:', 'gifts:', 'zorble:', 'zorble the blim:', 'drop off with']], ['de', 'Jan Brandt', 'Ahornweg 5', ['liefern bei:', 'Lieferung bei:', 'Anlieferung:', 'abgeben bei:', 'Abgabe:', 'schicken an:', 'die Karten bitte an', 'zu Händen von:', 'Paket an:', 'Kuchenspenden:', 'Blimwurz bei:']],
    ['es', 'Ana López', 'calle Luna 22', ['entregar en:', 'entrega en:', 'entregas:', 'dejar en:', 'recoger en:', 'a la atención de:', 'premios:']], ['pt', 'Rosa Lima', 'rua das Flores 31', ['entregar na casa de:', 'entrega em:', 'entregas:', 'deixar em:']],
    ['fr', 'Claire Morel', '14 rue des Lilas', ['livrer chez :', 'livraison :', 'à déposer chez :', 'remettre à :', 'colis pour :', 'lots à déposer :']], ['it', 'Anna Conti', 'Via Verdi 17', ['consegnare presso:', 'consegna presso:', 'consegna presso', 'lasciare da:', 'pacco per:']],
  ]) for (const label of labels) { const said = `${HEAD[lang]}${label} ${who}, ${street}`, one = await made(said, 'poster', lang, SWAP[lang]); assert.ok(onPage(one, street) && !onPage(one, who) && one.left.some((text) => text.includes(who)), `${said}: ${JSON.stringify(one)}`) }
  const own = await made(`${HEAD.en.replace(/, $/, '. ')}Zorble: Ann Lee, 9 Quarry Road.`, 'poster', 'en', SWAP.en); assert.ok(onPage(own, 'Zorble: Ann Lee, 9 Quarry Road'), own.lines.join(' / '))
  // what speaks to the guests stands there whole
  for (const [lang, said] of [['en', 'send your photos to: Ann Lee, 9 Quarry Road'], ['en', 'for questions: Ann Lee, 9 Quarry Road'], ['en', 'contact: Ann Lee, 9 Quarry Road'], ['en', 'tickets: the bakery, 9 Quarry Road']]) { const one = await made(HEAD[lang] + said, 'poster', lang, SWAP[lang]); assert.ok(onPage(one, said), one.lines.join(' / ')) }
  // a title is no bill
  const title = await made(`${HEAD.en}Bill to Ban Plastic, 9 Quarry Road`, 'poster', 'en', SWAP.en); assert.ok(onPage(title, '9 Quarry Road'), title.lines.join(' / '))
})
test('what is brought or sent by the guests or to them stays as it was', () => {
  for (const said of ['Flyer: pizza, delivery to your door, 9 Quarry Road', 'We deliver to Oak Hill, 9 Quarry Road', 'Delivery to Oak Hill and Springfield, 12 Mill Lane', 'Free delivery to homes near 12 Mill Lane', 'Send your photos to: Ann Lee, 9 Quarry Road', 'Send your posters to Ann Lee, 9 Quarry Road', 'Send cards to Mia, 9 Quarry Road', 'Toy drive, deliver to: Fire Station, 9 Quarry Road', 'Lieferung an Firmen, Ahornweg 5', 'Send all cards to: Ann Lee, 9 Quarry Road', 'Entregar em: Igreja São José, rua das Flores 31', 'Bill to Ban Plastic, 9 Quarry Road', 'Poster: Bill to Ban Plastic, June 6', 'Bill to Ban Plastic, June 6', 'bill to follow, 9 Quarry Road', 'Pay your bill at 9 Quarry Road', 'Bills due June 6, 9 Quarry Road', 'Invoice templates, 9 Quarry Road',
    'Lieferung an die Haustür, Ahornweg 5', 'Wir liefern nach Oberau, Ahornweg 5', 'Schickt eure Fotos an: Ann Lee, Ahornweg 5', 'Karten an der Abendkasse, Ahornweg 5', 'Livraison à domicile, 14 rue des Lilas', 'Envoyez vos photos à : Mme Morel, 14 rue des Lilas', 'Entrega a domicilio, calle Luna 22', 'Envía tus fotos a: Ana Ruiz, calle Luna 22', 'Entrega para toda a cidade, rua das Flores 31', 'Envie suas fotos para: Dona Rosa, rua das Flores 31', 'Consegna a domicilio, Via Verdi 17', 'Inviate le vostre foto a: Anna Conti, Via Verdi 17']) assert.deepEqual(billsIn(said), [], said)
  const design = { words: 'Poster for the seed swap, June 6' }; assert.equal(withoutBills(design, { id: 'poster' }), design); assert.deepEqual(billsOf(design.words, { id: 'poster' }), [])
  assert.equal(billsOf('Invoice for hedges, $40. Bill to: Ann Lee, 9 Quarry Road', { id: 'invoice' }).length, 0)
  const text = 'Seed swap, June 6. Invoice to: Ann Lee, 9 Quarry Road, 55437 Springfield. Bring a chair'; assert.equal(withoutBills({ words: text }, { id: 'poster' }).words, 'Seed swap, June 6. Bring a chair')
})
