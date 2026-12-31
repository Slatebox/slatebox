// The words given to Design Studio decide which weekdays a design can add or leave out.
import assert from 'node:assert/strict'
import test from 'node:test'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { daysLeftOut } from '../web/app/server/design/facts.mjs'
import { daysMeant, designFaults, surelyDays, weekdaysIn } from '../web/app/server/design/given.mjs'
import { daysAt, isEnglish, tongueSaid } from '../web/app/server/design/when-said.mjs'
import { checkWords, strangers } from '../web/app/server/design/words.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], NOW = new Date('2026-12-28T18:00:00Z')
const flyer = (words) => designContext(designOf('flyer'), words, { nodes: [] }, NOW), asked = (words, page = ['Zz qq']) => daysLeftOut(page, words).map((day) => WEEK.indexOf(day)).join(',')
const NONE = [
  'Fête chez mon frère', 'Mon anniversaire, on fait la fête', 'mon 1er concert, venez', 'mon 5 à 7 au café', 'Sam et mon frère jouent pour vous',
  'avec Sam 20 h, au bar', 'Fête à la mer, 12 mai', 'le jeu 3 juin, pour tous', 'sa fête au jardin', 'Fiesta cerca del mar 5 de junio',
  'frente al mar, 5 de junio', 'Fiesta cerca del mar. Ven con tus amigos', 'mi 5 de mayo, una fiesta', 'ven a la feria', 'Fiesta en mi casa',
  'vai ter uma festa', 'vai ter 5 horas de música no bar', 'Escola Dom Pedro, festa junina', 'so kommt alle zum Fest', 'so 20 Leute kommen zu uns',
  'Mein Laden, so schön wie nie', 'wir laden alle in die Mitte ein, do re mi', 'zo leuk, een feest voor ons', "op zo'n dag een feest",
  'sun hats for sale', 'do 10 laps with us', 'Festa al mare con mio padre', 'vieni con gli amici di Gio',
  'Un volantino per il mio negozio, di fronte al bar', 'Menu de mon café', 'Dom and Sam play for you',
]
const DAYS = [
  'Mon 5 pm=1', 'See you mon at the shop=1', 'setup mon 4 pm=1', 'yard sale sat 9-2=6', 'yard sale, closed sun=0', 'open on wed=3',
  'music sat night=6', 'the show will be sat 5 pm=6', 'the band sat 8 pm, the choir sun 5 pm=0,6', 'the party is sat 5 pm=6', 'mon 6pm and wed 7pm=1,3', 'sat june 5, mon yoga, tue pilates=1,2,6', 'drop and shop sat 9-2=6',
  'ouvert lun-ven=1,5', 'aberto seg a sex=1,5', 'Mo-Fr 9-18 Uhr=1,5', 'Unser Fest, So, 20 Uhr=0', 'Unser Laden hat am Mo zu=1',
  'Unser Fest ist Sa 10-14 Uhr=6', 'aperto lun-ven=1,5', 'di, do, za open=2,4,6',
].map((one) => one.split('='))
// (beside a date the date is asked for, and the page may say the day in full)
const DATED = [
  'le salon ouvre lun. 5=1', 'Fête mer. 12 mai=3', 'Concert mar 5 juin=2', 'La fiesta es vie. 5 de junio=5', 'A festa é sex 5 de junho=5',
  'Feest za 6 juni=6', 'Ons feest is op zo 7 juni=0', 'La festa è sab 5 giugno=6', 'Il concerto è gio. 3 giugno=4', 'Fiesta sáb 5 de junio=6',
  'Mi. 12. Mai=3', 'dim. 6 juin=0', 'sat june 5=6',
].map((one) => one.split('='))

test('an ordinary word of another language that looks like a short day is never asked for', () => {
  for (const words of NONE) { assert.equal(asked(words), '', words); assert.deepEqual(surelyDays(words).short, [], words) }
  for (const words of ['do 5 pm at the pier', 'We do 5 pm and 7 pm shows', 'Fête dom 5 juin chez nous', 'La fiesta so 5 de junio',
    'el mar 5 de junio, una fiesta', 'el mar ven con tus amigos', 'la vie mar et le soleil', 'so do we on the pier', 'Fête chez mon frère', 'mon 40e, soirée disco', 'Donne mon canapé', 'Aidez mon association', 'Mon coiffeur préféré', 'Vends mon vélo 80 €', 'Mon premier spectacle', 'Fête @mar 5 juin', 'Einladung, wir machen das so um 20 Uhr']) assert.deepEqual([...new Set(daysAt(words).map(({ is }) => is))], ['no'], words)
  for (const words of ['Fri up to 5 pm', 'Mon test at 5 pm', 'closed on sat for repairs', 'on wed we meet', 'every wed with Jo', 'party for the kids sat, bring cake', 'Mercado de flores dom 9 h', 'Openingstijden: di 9-18', 'cerrado los lun', 'fechado aos dom', 'gesloten op ma', 'pizzas mié', 'samba toda qui', 'dicht op zo', 'trash mon at the curb', 'yoga le mar et le jeu à 18 h']) assert.equal(daysAt(words)[0].is, 'day', words)
})

test('a day that surely is one is asked for when the page lacks it, and never when it is there', () => {
  for (const [words, days] of DAYS) {
    assert.equal(asked(words), days, words)
    assert.equal(asked(words, [words]), '', `there already: ${words}`)
  }
  for (const [words, day] of DATED) { const sure = surelyDays(words); assert.ok(sure.short.some((one) => one.day === Number(day)) || weekdaysIn(sure.words).has(Number(day)), words) }
})

test('a word is no day because a day in another language stands beside it', () => {
  for (const words of ["Movie night invite, Thursday 7:30. hmm, let's do Friday so nobody has school", 'We do Saturday so all can come', 'Do Friday, not Saturday']) assert.deepEqual(daysAt(words).filter(({ is }) => is === 'day'), [], words)
  for (const [words, day] of [['Lun, martes 18 h', 'Lun'], ['Do und Freitag', 'Do'], ['Do Freitag 19 Uhr', 'Do'], ['mer et jeudi', 'mer'], ['di en donderdag', 'di'], ['Mon and Tuesday', 'Mon'], ['Mi, Samstag', 'Mi'], ['gio e venerdì', 'gio'], ['qua e sexta-feira', 'qua']]) assert.ok(daysAt(words).some((one) => one.word === day && one.is === 'day'), words)
})

test('an ordinary word of another language in a whole request lets no page say a day', () => {
  for (const [words, day] of [['Fais une affiche pour mon 5e anniversaire, samedi à 15 h', 1], ['Cherche mon chien, 2 ans, brun', 1], ['Carte de visite pour mon père, plombier', 1], ['Un flyer pour mon food truck', 1], ['mon mariage 6 juin', 1], ["hmm, let's do Friday so nobody has school", 4],
    ['Haz un cartel: vistas al mar, piso en venta', 2], ['Haz una tarjeta para mi madre', 3], ['Vortrag von Fr. Müller am 12. Juni', 5], ['Maak een poster: zo fris als een hoentje, 6 juni', 0]]) assert.ok(!daysMeant(words).has(day), words)
})

test('a request that is English in part is read as English, and French needs proof', () => {
  for (const words of ['Make a flyer: fête chez mon frère', 'Résumé workshop mon at the library', 'Café Luna mon trivia', 'pop-up café mon oyster bar', 'Beyoncé night mon at 9', 'bingo mon grand hall', 'Bistro du Marché mon trivia', 'Mon 5 pm', 'soccer mon', 'open mon à la carte', 'Crème brûlée tasting mon']) { assert.ok(isEnglish(words), words); assert.equal(asked(words), '1', words) }
  // (a French name, and a "mon" that no French sentence has: "mon oysters")
  for (const words of ['Le Marché mon oysters', 'Chez Paul mon à la carte', 'Vin et fromage mon chez Paul', 'Fête au jardin, mon 5 pm', 'Dinner at Chez Mon Ami, June 5']) assert.equal(asked(words), '1', words)
  for (const words of ['Un vélo rouge', 'Mon anniversaire', 'Donne mon canapé', "l'atelier de mon père", 'Vends mon vélo', 'Mon coiffeur préféré']) assert.ok(!isEnglish(words), words)
})

test('the language of some words', () => {
  for (const [words, lang] of [['The gym is open in town', 'en'], ['Clase de baile', 'es'], ['Aula de yoga às 18h', 'pt'], ['Cherche mon chien', 'fr'], ['Chorprobe jeden Do', 'de'], ['Yogales bij Anna', 'nl'], ['Orari: Lun 9-18', 'it'], ['Mercado', null], ['5 pm', null]]) assert.equal(tongueSaid(words), lang, words)
})

test('two short days before an hour are both asked for, and a day they are shut', () => {
  for (const [words, days] of [['Corso lun e gio ore 20', '1,4'], ['Les di en do 20 uur', '2,4'], ['Probe Di und Do 19 Uhr', '2,4'], ['Clase mar y jue 18 h', '2,4'], ['Restaurant fermé lun.', '1']]) assert.equal(asked(words), days, words)
})

test('an invitation keeps the French possessive and cannot add Monday', () => {
  const words = 'Fête chez mon frère, samedi 5 juin'
  const request = flyer(words)
  assert.deepEqual(daysLeftOut([], words), ['Saturday'])
  assert.equal(daysMeant(words).has(1), false)
  assert.ok(strangers('Monday', request).length)
  const check = text => designFaults([{ options: { text } }], request).join()
  assert.doesNotMatch(check('Chez mon frère'), /weekday/)
  assert.match(check('Monday'), /weekday they did not give/)
})

// Check the result the design draft actually receives. The same French request can include
// both a possessive and genuine opening days, even in text copied with decomposed accents.
function review(words, lines) {
  const pieces = lines.map((text, index) => ({ n: index + 1, text, level: index ? 'small' : 'headline', by: 'them' }))
  return checkWords(pieces, flyer(words))
}
test('a café menu can use mon and still has to include its stated opening days', () => {
  for (const normalize of ['NFC', 'NFD']) {
    const title = 'Menu de mon café'.normalize(normalize)
    const open = 'Ouvert lun-ven'
    const request = `${title}, ${open}`
    const days = result => result.left.filter(item => /day$/.test(item))
    assert.deepEqual(days(review(title, [title])), [])
    assert.match(review(title, [title, 'Monday']).wrong.join(), /weekday they did not give/)
    assert.deepEqual(days(review(request, [title])), ['Monday', 'Friday'])
    const complete = review(request, [title, open])
    assert.deepEqual(days(complete), [])
    assert.doesNotMatch(complete.wrong.join(), /weekday/)
  }
})

test('a date can cover a weekday, but an omitted date or a time alone cannot', () => {
  for (const [request, words, expected] of [
    ['Bake sale Mon 5 pm', ['Bake sale', '5 pm'], ['Monday']],
    ['Bake sale Mon 5 pm', ['Bake sale', 'Mon 5 pm'], []],
    ['Unser Fest, So, 20 Uhr', ['Unser Fest', '20 Uhr'], ['Sunday']],
    ['Meet on Sat May 2', ['Meet'], ['Saturday']],
    ['Meet on Sat May 2', ['Meet', 'May 2'], []],
    ['Open house Thu 9-12', ['Open house', '9-12'], ['Thursday']],
  ]) {
    assert.deepEqual(review(request, words).left.filter(item => /day$/.test(item)), expected, request)
  }
})

test('a delivery deadline and a printed date never stand in for a different event day', () => {
  for (const [request, page, missing] of [
    ['Please have it ready by Mon. Sale sat evening.', 'Sale sat evening', []],
    ['Please have it ready by Mon. Sale sat evening.', 'Sale', ['Saturday']],
    ['Yoga class. Need it by Thu. Sat from 7.', 'Yoga class. Sat from 7.', []],
    ['Mon July 6, Wed at 5', 'July 6', ['Wednesday']],
    ['Bingo on Wed, games in the sun', 'Bingo on Wed', []],
    ['Concert on Wednesday, need the flyer by Wed', 'Concert', ['Wednesday']],
  ]) assert.deepEqual(daysLeftOut([page], request), missing, request)
})

test('both ends of an opening range are dates, and design can be a French noun', () => {
  for (const [words, days] of [
    ['Open Mon-Fri 9-5', [1, 5]], ['Sun-Fri 10–2', [0, 5]],
    ['Sun-dried tomatoes', []], ['Fais un design pour mon anniversaire', []],
    ['Le design de mon café', []], ['Design a poster for Mon 5 pm', [1]],
  ]) {
    assert.deepEqual(daysLeftOut([], words), days.map(day => WEEK[day]), words)
    assert.deepEqual(daysLeftOut([words], words), [], words)
    assert.deepEqual(daysMeant(words), new Set(days), words)
  }
})
