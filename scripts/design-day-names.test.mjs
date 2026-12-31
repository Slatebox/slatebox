// The short names of days in seven languages (server/design/when-said.mjs). In an English request every "mon", "sat" and "wed" is the day,
// whatever else it could mean: a page that lacks it owes it, and may say it. In French "mon" is no Monday ("chez mon frère"), and the short
// names of the other languages count where they surely are a day ("mar. 5 juin", not "el mar"). Days are numbers here, 0 is Sunday.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { daysLeftOut, turnedRound } from '../web/app/server/design/facts.mjs'
import { daysMeant, designFaults, surelyDays, weekdaysIn } from '../web/app/server/design/given.mjs'
import { leftOut, writtenFault } from '../web/app/server/design/ready/guard.mjs'
import { daysAt, isEnglish, tongueSaid } from '../web/app/server/design/when-said.mjs'
import { strangers } from '../web/app/server/design/words.mjs'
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

// Whole requests: a day of theirs that the page lacks is owed, in full or in their own words, and the page may say it
const REQUESTS = `Make a flyer for my daughter's piano recital *Sat* at Grace Hall|Saturday
flyer for a garage sale *sat* 12 oak st, lots of toys|sat
Flyer: car wash *Sat* $5 per car|Saturday
Make a poster for our bake sale *Wed* in the gym|Wednesday
Create a sign: no school *Mon*|Monday
Make a flyer: open mic *Wed* at the Fox, free entry|Wednesday
Practice moved to *Wed*, make a sign|Wednesday
Class switched to *mon*, make a sign|Monday
Rehearsal moved to *sat* for us, make a sign|Saturday
Make a flyer. The market moves to *Sat* from now on|Saturday
Make a menu for the week: *Mon* chili, *Tue* tacos, *Wed* pasta|Monday,Tuesday,Wednesday
Make an invitation, dinner at my place *Sat*!|Saturday
Make a poster for story time *wed* at 10 in the library|Wednesday
Make a flyer: yard sale *sat* next to the church|Saturday
Make a flyer: car wash *sat* so we can fund the band trip|Saturday
Make a flyer: open house *sat* to mark 10 years in business|Saturday
Make a flyer: bring your kids *sat* to the park|Saturday
Flyer: come meet our baby *sat* at the park|Saturday
Flyer: bring friends *wed* to the gym|Wednesday
Flyer: our bingo *wed* Grace Hall|Wednesday
Flyer: prayer night *wed* so come early|Wednesday
Flyer: mass *wed* 12 noon|Wednesday
Flyer: come meet the team *sat* at the park|Saturday
Flyer: watch the kids *wed* in the gym|Wednesday
Flyer: bike show *sat* test rides for all|Saturday
Flyer: fish fry *sat* same as last year|Saturday
Make a flyer: fish fry *sat* down by the river|Saturday
Make a flyer: picnic *wed* still on, rain or shine|Wednesday
Make an invite to *sat* brunch at our place|Saturday
Make a flyer, you are invited to *wed* supper|Wednesday
Let's do it *sat*, make a flyer for the swap|Saturday
Flyer: shop open, just *sat* mornings|Saturday
Flyer: we have *wed* yoga and *sat* pilates|Wednesday,Saturday
Flyer: there will be *sat* parking on Elm St|Saturday
Chess club *mon* free entry|Monday
Fais une affiche : brocante *lun* place du marché|lun
See you *Sat*! Make me a flyer for the car show|Saturday
invite for poker *sat* at mine|Saturday
make a poster for the chess club *wed* after school|Wednesday
Make a flyer: Bake Sale *Sat* In The Gym|Saturday
Haz un volante: Mercado *dom* 9 a 14 h|domingo
Faz um cartaz: Fechado *seg*|seg
Fai una locandina: Orari: Lun 9-18, Mar 9-18, *Mer* chiuso|Mer
Mach ein Plakat: Chorprobe jeden *Do*|Do
Mach ein Plakat: *Mo* geschlossen, Di-So 11-22 Uhr|Mo
Fais une affiche : yoga *mar* et *jeu* 18 h|mar
Fais une affiche : yoga le *mar.* et le *jeu.* à 18 h|jeu
Maak een poster: Yogales *do* 20:00 bij Anna|do`.split('\n').map((line) => line.split('|'))
test('a day in a whole request never goes in silence, and a page may say it', () => {
  for (const [marked, days] of REQUESTS) {
    const words = marked.replace(/\*/g, ''), marks = [...marked.matchAll(/\*([^*]+)\*/g)].map(([, one]) => one), design = flyer(words), page = marked.replace(/\*[^*]+\*/g, ' ').replace(/\s+/g, ' ')
    const there = leftOut([words], design).map(({ said }) => said), owed = leftOut([page], design).map(({ said }) => said).filter((one) => !there.includes(one)).join(' / ').toLowerCase()
    for (const day of days.split(',')) assert.ok(owed.includes(day === 'domingo' ? 'dom' : day.toLowerCase()), `${words}: ${owed}`)
    for (const one of daysAt(words).filter(({ word }) => marks.includes(word))) assert.doesNotMatch(writtenFault(`Join us ${WEEK[one.day]}`, { design, lang: 'en' }) ?? '', /weekday/, `${words}: ${one.word}`)
  }
})

test('an ordinary word of another language in a whole request lets no page say a day', () => {
  for (const [words, day] of [['Fais une affiche pour mon 5e anniversaire, samedi à 15 h', 1], ['Cherche mon chien, 2 ans, brun', 1], ['Carte de visite pour mon père, plombier', 1], ['Un flyer pour mon food truck', 1], ['mon mariage 6 juin', 1], ["hmm, let's do Friday so nobody has school", 4],
    ['Haz un cartel: vistas al mar, piso en venta', 2], ['Haz una tarjeta para mi madre', 3], ['Vortrag von Fr. Müller am 12. Juni', 5], ['Maak een poster: zo fris als een hoentje, 6 juni', 0]]) assert.ok(!daysMeant(words).has(day), words)
})

// ---- English: the new reading only adds ----

const { fronts, days: SHORTS, backs, not, lists } = JSON.parse(readFileSync(new URL('./fixtures/english-days-noticed.json', import.meta.url), 'utf8'))
const FULL = { sat: 'Saturday', wed: 'Wednesday', mon: 'Monday', tue: 'Tuesday', thu: 'Thursday', fri: 'Friday', sun: 'Sunday' }
/** 'silent' when a page without the day owes nothing for it, 'refused' when a page may not say it. */
const answer = (words, page, full) => {
  const design = designContext(designOf('flyer'), words, { nodes: [] }, new Date('2026-12-20T12:00:00Z')), own = new Set(leftOut([words], design).map(({ said }) => said))
  return `${leftOut([page], design).some(({ said }) => !own.has(said)) ? '' : 'silent'} ${/weekday/.test(writtenFault(`Join us ${full}`, { design, lang: 'en' }) ?? '') ? 'refused' : ''}`
}
// (what release 2de9246bb5 answered to every one of these is written down in the fixture: a day it noticed is never lost again)
test('no English day that was noticed before is lost: every opening with every day and every ending', () => {
  const lost = []
  let tried = 0
  for (const day of SHORTS) for (const back of backs) for (const [i, front] of fronts.entries()) {
    const words = `${front} ${day}${/^[!,.]/.test(back) || !back ? back : ` ${back}`}`, before = Object.entries(not).filter(([, those]) => those[`${day}|${back}`]?.includes(i)).map(([was]) => was).join(' '), now = answer(words, words.replace(` ${day}`, ''), FULL[day.toLowerCase()])
    tried += 1
    if ((now.includes('silent') && !before.includes('silent')) || (now.includes('refused') && !before.includes('refused'))) lost.push(words)
  }
  assert.ok(tried > 17200)
  assert.deepEqual(lost.slice(0, 5), [], `${lost.length} lost`)
})
test('no English day that was noticed before is lost: requests as people write them', () => {
  assert.ok(lists.length > 90)
  for (const [words, page, full, before] of lists) { const now = answer(words, page, full); for (const bad of ['silent', 'refused']) assert.ok(!now.includes(bad) || before.includes(bad), `${words}: ${bad}`) }
})
test('in an English request "wed", "sat" and "mon" are the day, whatever else they could mean', () => {
  for (const [words, days] of [['we wed at noon', '3'], ['Make a poster: my grandparents wed in 1964', '3'], ['Invitation: Nora and Sam wed in June', '3'], ['the cat sat on the mat', '6'], ['our cat sat here two years ago', '6'], ['The Hen Who Sat, a play', '6'], ['yeah mon, jerk chicken for all', '1'], ['Flyer for my shop Mon Amour, 12 Oak St', '1'], ['SAT prep class for our kids', '6']]) {
    assert.equal(asked(words), days, words)
    assert.ok(daysMeant(words).has(Number(days)), words)
  }
  // (each of them, wherever it stands: never only a word that might be a day)
  for (const [words] of lists) for (const { word, is } of daysAt(words)) if (/^(?:sat|wed|mon)$/i.test(word)) assert.equal(is, 'day', `${words}: ${word}`)
  // (a short name of another language on the page that only may be the day does not stand for theirs)
  assert.equal(asked('closed Wednesday', ['pizzas mié bar']), '3')
})
test('a request that is English in part is read as English, and French needs proof', () => {
  for (const words of ['Make a flyer: fête chez mon frère', 'Résumé workshop mon at the library', 'Café Luna mon trivia', 'pop-up café mon oyster bar', 'Beyoncé night mon at 9', 'bingo mon grand hall', 'Bistro du Marché mon trivia', 'Mon 5 pm', 'soccer mon', 'open mon à la carte', 'Crème brûlée tasting mon']) { assert.ok(isEnglish(words), words); assert.equal(asked(words), '1', words) }
  // (a French name, and a "mon" that no French sentence has: "mon oysters")
  for (const words of ['Le Marché mon oysters', 'Chez Paul mon à la carte', 'Vin et fromage mon chez Paul', 'Fête au jardin, mon 5 pm', 'Dinner at Chez Mon Ami, June 5']) assert.equal(asked(words), '1', words)
  for (const words of ['Un vélo rouge', 'Mon anniversaire', 'Donne mon canapé', "l'atelier de mon père", 'Vends mon vélo', 'Mon coiffeur préféré']) assert.ok(!isEnglish(words), words)
})

test('what may be a day is owed as the word they wrote, never as a day and never as a piece of their sentence', () => {
  for (const [words, page, owed] of [['pizzas mié bar', 'pizzas', 'mié'], ['yard sale sat 12 oak st', 'yard sale 12 oak st', 'sat'], ['Feria jue, comida y baile', 'Feria, comida y baile', 'jue']]) {
    assert.ok(leftOut([page], flyer(words)).some(({ said }) => said === owed), words)
    assert.ok(!leftOut([`${page} ${owed}`], flyer(words)).some(({ said }) => said === owed), words)
  }
  assert.ok(!leftOut(['Pizza night'], flyer('why not Friday? Pizza night')).some(({ said }) => /not/.test(said)))
})

test('the language of some words', () => {
  for (const [words, lang] of [['The gym is open in town', 'en'], ['Clase de baile', 'es'], ['Aula de yoga às 18h', 'pt'], ['Cherche mon chien', 'fr'], ['Chorprobe jeden Do', 'de'], ['Yogales bij Anna', 'nl'], ['Orari: Lun 9-18', 'it'], ['Mercado', null], ['5 pm', null]]) assert.equal(tongueSaid(words), lang, words)
})

test('two short days before an hour are both asked for, and a day they are shut', () => {
  for (const [words, days] of [['Corso lun e gio ore 20', '1,4'], ['Les di en do 20 uur', '2,4'], ['Probe Di und Do 19 Uhr', '2,4'], ['Clase mar y jue 18 h', '2,4'], ['Restaurant fermé lun.', '1']]) assert.equal(asked(words), days, words)
})

test('a page may say every day they may have meant, and none that surely was no day', () => {
  for (const [words, days] of [...DAYS, ...DATED]) for (const day of days.split(',')) assert.ok(daysMeant(words).has(Number(day)), `${words}: ${WEEK[day]}`)
  // (unsure: allowed)
  for (const [words, day] of [['Rehearsal wed at noon', 3], ['Le Bistro opens mon morning', 1], ['Chez Paul et Le Bistro closed mon for repairs', 1], ['Arts and crafts wed June 9', 3], ['yard sale sat in the park', 6]]) assert.ok(daysMeant(words).has(day), words)
  for (const [words, day] of [['Fête chez mon frère, samedi 5 juin', 1], ['Fiesta cerca del mar 5 de junio', 2]]) {
    const design = flyer(words)
    assert.ok(!daysMeant(words).has(day), words)
    assert.match(designFaults([{ options: { text: WEEK[day] } }], design).join(), /weekday they did not give/, words)
    assert.match(writtenFault(`Come on ${WEEK[day]}`, { design }), /weekday they never gave/, words)
    assert.ok(strangers(WEEK[day], design).length, words)
  }
})

test('their own words are never taken for a day nobody gave', () => {
  for (const words of ['Mon anniversaire, samedi 5 juin à 15 h', 'Fête chez mon frère, samedi 5 juin', 'Saturday June 5 we wed at noon', 'we sat down with the band', 'Mon 5 pm yoga']) for (const text of [words, words.split(',')[0], words.split(' ').slice(0, 2).join(' ')]) {
    assert.doesNotMatch(designFaults([{ options: { text } }], flyer(words)).join(), /weekday/, text)
    assert.ok(!/weekday/.test(writtenFault(text, { design: flyer(words) }) ?? ''), text)
  }
})

test('a day is asked for in their own words where they did not write English', () => {
  const owed = (words) => leftOut(['Zz qq'], flyer(words)).map(({ said }) => said)
  for (const [words, own] of [['ouvert lun-ven', 'lun-ven'], ['Unser Fest, So, 20 Uhr', 'So, 20 Uhr'], ['Unser Laden hat am Mo zu', 'Mo'], ['aberto seg a sex', 'seg a sex']]) assert.ok(owed(words).includes(own), `${words}: ${JSON.stringify(owed(words))}`)
  for (const [words] of [...DAYS, ...DATED]) if (!/[a-z] (?:mon|sat|wed|sun|fri|tue)|^(?:mon|sat)/i.test(words)) assert.ok(!owed(words).some((one) => WEEK.includes(one)), `${words}: ${JSON.stringify(owed(words))}`)
})
