// What a request says to the reader, what it says to us, and what a page of its kind says of itself (web/app/server/design/{asides,sayings,
// lines,words}.mjs). fixtures/design-copy.json holds 52 real requests, each with words written by hand as a good answer (good), and for
// the first 40 what was on the design on 2026-12-26, when judges found the request read back (was). # is the headline, + is second.
// No model is called.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import designPrompts from '../web/app/server/ai-control/prompts/design.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { asidesOf, offThePage } from '../web/app/server/design/asides.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { ideaRequest } from '../web/app/server/design/idea.mjs'
import { asList, eventOf, listsOf, plainMarks, priceIn } from '../web/app/server/design/lines.mjs'
import { greetingFor, greetingTold } from '../web/app/server/design/sayings.mjs'
import { checkWords, factProblem } from '../web/app/server/design/words.mjs'

const ALL = JSON.parse(readFileSync(new URL('./fixtures/design-copy.json', import.meta.url), 'utf8'))
const askOf = (id) => ALL.find((each) => each.id === id).ask
const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-26T12:00:00Z'))
const cut = (lines) => lines.map((line, i) => ({ n: i + 1, text: line.replace(/^(?:[#+]|ours:) /, ''), by: line.startsWith('ours: ') ? 'ours' : 'them', level: line.startsWith('# ') ? 'headline' : line.startsWith('+ ') ? 'second' : 'small' }))
const show = ({ words }) => words.map(({ text, level }) => ({ headline: '# ', second: '+ ' }[level] ?? '') + text)
const read = (ask, lines) => checkWords(cut(lines), design(ask))

test('good words for 52 requests are taken as they are: none changed, none sent back, no fact missed', () => {
  assert.equal(ALL.length, 52)
  for (const { id, ask, good } of ALL) {
    const answer = read(ask, good)
    assert.deepEqual([show(answer), answer.wrong, answer.soft, answer.left, factProblem(answer.words, design(ask))], [good, [], [], [], null], id)
    // and what comes out goes through again unchanged
    assert.deepEqual(show(checkWords(answer.words, design(ask))), good, `${id}, again`)
  }
})

test('what was on the designs of 12-26 is put right, or sent back', () => {
  const was = (id) => read(askOf(id), ALL.find((each) => each.id === id).was)
  for (const [id, want] of Object.entries({
    // the request read back
    o01: ['# Gloria', "+ Mom's 70th birthday", 'Saturday January 30 at 5pm', 'Our house 418 Larch Street', 'No gifts please'],
    o10: ['# Thank you Mr. Abernathy', 'From Theo and Junie'],
    s04: ['# Happy birthday, Emeka', '+ 40'],
    s11: ['# Walt Sorensen', '+ In loving memory', 'Sunday March 7, 3 pm', 'The boat shed at Cutter Point', 'Wear a loud shirt'],
    s13: ['# Harold & Winifred', '+ Happy 50th anniversary', '1977 to 2027'],
    // the wrong line as the headline
    o11: ['# Yard sale', '+ Too many mugs', '+ Saturday and Sunday Feb 6 and 7, 8am to 2pm', '77 Quail Run Rd, Bend', 'Furniture, records, a kayak, toys', 'Cash only'],
    s07: ['# Parent night', '+ Meet the new principal, Ms. Dolores Quintanilla-Hargreaves', 'Oakes Middle School', 'Tuesday January 26, 6 pm', 'Library', 'Pizza + childcare provided'],
    s17: ['# Team offsite!', '+ Feb 17-19 Cannon Beach', 'Bus leaves 8:30 from the office', 'Bring boots'],
    s20: ['# Winter Raffle', '+ First prize a hand made quilt', "St. Brendan's Parish Hall", 'Draw on January 31 at 4pm', '$5 each'],
    // what it is, last and smallest
    s03: ['# The Iron Giant', '+ Movie night', 'Friday February 12', 'Doors 6:30', 'Film 7', 'Projected on the wall behind Ruiz Hardware', 'Bring a chair and a blanket'],
    // one person in three lines
    s16: ['# Babysitting', 'Noor, 16, has first aid', '$15/hr', 'Evenings and weekends', 'Text 555-0163'],
    // a heading glued to its first dish
    s05: ['# Taqueria La Güera', 'Tacos', 'Al pastor $4', 'Carnitas $4', 'Lengua $5', 'Nopales $3.50', 'Burrito $11', 'Elote $5', 'Horchata $4', 'Jamaica $4', 'Open til 2 Fri and Sat'],
  })) assert.deepEqual([show(was(id)), was(id).wrong], [want, []], id)
  assert.equal(show(was('o13'))[1], '+ Spring concert')
  assert.ok(show(was('o14')).includes('RSVP to Nadia 555-0177 by Feb 10'))
  // code can't say it better: asked once more
  assert.deepEqual(was('s02').soft, ['"Free" is a detail: the headline says what this is', '"Teaching older people to use their phones" tells what they do: write it for the reader, what there is and for whom'])
  // a fact nobody gave
  for (const id of ['o03', 'o18']) assert.ok(was(id).wrong.length, id)
  // the ones that were right are left as they were
  for (const id of ['o02', 'o04', 'o05', 'o06', 'o07', 'o08', 'o09', 'o12', 'o16', 'o17', 'o19', 's01', 's06', 's09', 's10', 's12', 's14', 's15', 's18', 's19']) assert.deepEqual([show(was(id)), was(id).wrong], [ALL.find((each) => each.id === id).was, []], id)
})

test('a note to us is on no line, and what is for the reader stays', () => {
  const off = (ask, text) => offThePage(text, design(ask)).text
  for (const [ask, text, want] of [
    ['birthday card for my brother Emeka, 40, he sails', 'He sails', ''],
    ['thank you card for my kids teacher Mr. Abernathy', 'My kids teacher', ''],
    ['card for my aunt Odile', 'For my aunt Odile', 'For Odile'],
    ['party invite, no presents please we mean it', 'No presents please we mean it', 'No presents please'],
    ['baby shower invite for Priya. ducks but tasteful', 'Ducks but tasteful', ''],
    // for the reader
    ['sign for our gate. he is nice but he jumps', 'He is nice but he jumps', 'He is nice but he jumps'],
    ['post about my kids teacher Mr. Abernathy', "My kid's teacher", "My kid's teacher"],
    ["invitation to my mom's 70th birthday", "My mom's 70th birthday", "My mom's 70th birthday"],
    ['ig story: we are OUT of oysters. sorry!!', 'Sorry!!', 'Sorry!!'],
    ['This month we fed 1,284 families. Thank you. Eastlake Pantry', 'Thank you.', 'Thank you.'],
    ['card that says "she means it"', 'She means it', 'She means it'],
  ]) assert.equal(off(ask, text), want, `${ask} → ${text}`)
  assert.deepEqual(asidesOf(design(askOf('s04'))), [{ said: 'my brother', sort: 'relation' }, { said: 'he sails', sort: 'about' }])
  // said only where it could be missed
  assert.equal(read(askOf('s04'), ['# Happy birthday, Emeka', '40', 'He sails']).say, 'I took “he sails” as a note for me, so it is not a line on it.')
  assert.equal(read(askOf('o10'), ['# Thank you, Mr. Abernathy', 'My kids teacher', 'From Theo and Junie']).say, '')
  // told of somebody to us, said to them
  assert.deepEqual(read(askOf('w07'), ['# Thank you', 'You looked after my dad', 'The night nurses on 4 West', 'The Adeyemi family']).wrong, [])
  assert.ok(read(askOf('w07'), ['# Thank you', 'You looked after my mom', 'The night nurses on 4 West', 'The Adeyemi family']).wrong.length)
  // the age of the ones it is for is no number of the page
  assert.deepEqual(read(askOf('w10'), ['# 25 meters', 'Swim certificate', 'Otter Swim Club']).wrong, [])
})

test('a page of a kind says what it is, in their language, from our own lists, once', () => {
  for (const [ask, lines, want] of [
    ['birthday card for my brother Emeka, 40', ['# Emeka'], '# Happy birthday, Emeka'],
    ['tarjeta de cumpleaños para mi hermana Rosa', ['# Rosa'], '# Feliz cumpleaños, Rosa'],
    ['cartão de aniversário para minha amiga Joana', ['# Joana'], '# Feliz aniversário, Joana'],
    ["carte d'anniversaire pour mon ami Luc", ['# Luc'], '# Joyeux anniversaire, Luc'],
    ['Geburtstagskarte für meine Oma Hilde', ['# Hilde'], '# Alles Gute zum Geburtstag, Hilde'],
    ['thank you card for Dr. Osei', ['# Dr. Osei'], '# Thank you, Dr. Osei'],
    ['card for my grandparents 50th anniversary. Harold & Winifred', ["# Grandparents'' 50th anniversary", 'Harold & Winifred'], '# Happy 50th anniversary'],
  ]) assert.equal(show(read(ask, lines))[0], want, ask)
  assert.deepEqual(show(read('invitation. Lena and Tom, June 5, the old mill', ['# Lena and Tom', 'June 5', 'The old mill']))[1], "+ You're invited")
  // it is said already, by them or by the model: nothing is added
  for (const [ask, ...lines] of [
    ['birthday card for Emeka, 40', '# Happy 40th birthday, Emeka'], ['invitación al cumpleaños de Mateo, cumple 6, en casa', '# Mateo cumple 6', 'En casa'], ['baby shower invite for Priya, feb 20', '# Baby shower for Priya', 'Feb 20'], ['card for Ana that says "You did it"', '# You did it', 'Ana'],
    ['birthday card for Emeka. nothing else on it, only "Emeka"', '# Emeka'], ['yard sale flyer, May 3', '# Yard sale', 'May 3'], ['Memorial Day sale sign, 20% off', '# Memorial Day sale', '20% off'],
    ['birthday card, just the name Emeka, nothing else', '# Emeka'],
    ['business card for Ana Ruiz, plumber', '# Ana Ruiz', 'Plumber'],
  ]) assert.deepEqual(show(read(ask, lines)), lines, ask)
  assert.equal(greetingFor(design('syntymäpäiväkortti ystävälleni Aino')), null, 'another language has their words and no others')
  // held by code: a name in it is theirs or nobody's
  assert.ok(read('birthday card for Emeka, 40', ['# Happy birthday, Daniel', 'Emeka', '40']).wrong.length)
  assert.ok(read('birthday card for Emeka, 40', ['# Happy 50th birthday, Emeka', '40']).wrong.length)
})

test('a kind sentence of ours may be on a card, and holds no fact', () => {
  assert.deepEqual(read(askOf('s04'), ['# Happy birthday, Emeka', '40', 'ours: Wishing you fair winds and smooth sailing ahead']).wrong, [])
  for (const line of ['Free cake at 6', 'Your friends at the Harbor Club', 'Call Daniel for the gifts']) assert.ok(read(askOf('s04'), ['# Happy birthday, Emeka', '40', `ours: ${line}`]).wrong.length, line)
})

test('a plain word may join theirs, a fact, a name or an offer never', () => {
  const ask = askOf('s02'), rest = ['Wednesdays 10 to 11:30', 'Community center, room 4', 'Free', 'Just turn up']
  assert.deepEqual(read(ask, ['# Phone help for older people', ...rest]).wrong, [])
  assert.deepEqual(read(askOf('s13'), ['# Happy anniversary', 'Harold & Winifred', '50 years together', '1977 to 2027']).wrong, [])
  assert.deepEqual(read('supper at the grange, May 3', ['# Join us for supper', 'At the grange', 'May 3']).wrong, [])
  for (const line of ['Phone help for older people at home', 'Best phone help for older people', 'Phone help for veterans', 'Join us for coffee', 'Help, every Friday']) assert.ok(read(ask, ['# Phone lessons for older people', ...rest, line]).wrong.length, line)
  assert.ok(read('card that says "Supper", nothing else on it', ['# Join us for supper']).wrong.length, 'their words alone are theirs alone')
})

test('the event, the offer or the thing leads, and a title of theirs stays where it is', () => {
  for (const [ask, lines, want] of [
    ['bake sale poster thursday at lunch, too much fudge', ['# Too much fudge', 'Bake sale', 'Thursday at lunch'], ['# Bake sale', '+ Too much fudge', 'Thursday at lunch']],
    ['poster for a talk, why bees matter, room b12', ['# Why bees matter', 'Room B12'], ['# Why bees matter', 'Room B12']],
    ['Movie night poster. The Iron Giant. Friday', ['# The Iron Giant', '+ Movie night', 'Friday'], ['# The Iron Giant', '+ Movie night', 'Friday']],
    ['sale sign! Winter coats 40% off, ends Sunday', ['# Winter coats 40% off', 'Sale ends Sunday'], ['# Winter coats 40% off', 'Sale ends Sunday']],
  ]) assert.deepEqual(show(read(ask, lines)), want, ask)
  assert.ok(read('poster for a chess night, may 3 at 7, the library', ['# The library', 'May 3 at 7']).soft.includes('nowhere does it say what it is: "chess night"'))
  assert.deepEqual(eventOf(design('Yard sale flyer, May 3')), { phrase: 'Yard sale', head: 'sale' })
  assert.equal(eventOf(design('flyer for guitar repairs')), null)
  assert.match(read('flyer for our book fair, May 3', ['# May 3', 'Lots of books']).soft.join(), /is a detail/)
})

test('a list is a heading and one piece for each thing, with its price apart, and what is no list is left alone', () => {
  const menu = 'menu for Kettle & Spoon. Soups: leek 6, red lentil 5. Bread 2'
  const { words } = read(menu, ['# Kettle & Spoon', 'Soups: leek 6, red lentil 5', 'Bread 2'])
  assert.deepEqual(words.slice(1).map(({ kind, text, group, item, price }) => ({ kind, text, group, item, price })), [
    { kind: 'heading', text: 'Soups', group: 'Soups', item: undefined, price: undefined },
    { kind: 'item', text: 'Leek 6', group: 'Soups', item: 'Leek', price: '6' }, { kind: 'item', text: 'Red lentil 5', group: 'Soups', item: 'Red lentil', price: '5' },
    { kind: 'item', text: 'Bread 2', group: '', item: 'Bread', price: '2' }])
  assert.deepEqual(show(read('wine list: Reds: Malbec 9, Rioja 11. Whites: Riesling 8, Pinot Grigio 9', ['# Wine list', 'Reds: Malbec 9, Rioja 11', 'Whites: Riesling 8, Pinot Grigio 9'])), ['# Wine list', 'Reds', 'Malbec 9', 'Rioja 11', 'Whites', 'Riesling 8', 'Pinot Grigio 9'])
  // the heading the model left out comes back
  assert.deepEqual(show(read(menu, ['# Kettle & Spoon', 'Leek 6', 'Red lentil 5', 'Bread 2'])), ['# Kettle & Spoon', 'Soups', 'Leek 6', 'Red lentil 5', 'Bread 2'])
  const w03 = read(askOf('w03'), ['# Scoop Dreams', 'Scoops: one 3.25, two 5, three 6.50', 'Sundaes: Hot fudge 7.50, Banana split 8.75, The Regret 11', 'Extras: sprinkles .50, waffle cone 1'])
  assert.deepEqual([show(w03), w03.moved], [ALL.find(({ id }) => id === 'w03').good, true])
  assert.deepEqual([priceIn('Al pastor $4'), priceIn('Doors 6'), priceIn('Room 4'), priceIn('Friday 7'), priceIn('May 3')], [{ item: 'Al pastor', price: '$4' }, null, null, null, null])
  assert.deepEqual(listsOf(design('flyer. When: May 3, 6pm. Where: Union Hall')), [])
  const plain = [{ n: 1, text: 'Furniture, records, a kayak, toys', by: 'them', level: 'small' }]
  assert.deepEqual(asList(plain, design(askOf('o11'))), { words: plain, moved: false })
})

test('one mark where two were set, and theirs as they typed them', () => {
  const at = design('card for my grandparents 50th')
  assert.deepEqual([plainMarks("Grandparents'' 50th", at), plainMarks('Come,, now', at), plainMarks('Housewarming!!', at), plainMarks('Wait...', at)], ["Grandparents' 50th", 'Come, now', 'Housewarming!!', 'Wait...'])
  assert.equal(show(read('poster?? sorry, PARENT night. May 3', ['# PARENT night', 'May 3']))[0], '# Parent night')
  assert.equal(show(read('sign: YARD SALE, May 3', ['# YARD SALE', 'May 3']))[0], '# YARD SALE', 'a whole line in capitals is a choice')
})

test('the model is told what is for it and what the page says, and nothing when there is nothing', () => {
  const told = (ask) => { const { notForThePage, greeting } = ideaRequest(design(ask), { count: 3, ownLine: true }); return { notForThePage, greeting } }
  assert.deepEqual(told(askOf('s04')), { notForThePage: ['my brother', 'he sails'], greeting: 'Happy birthday' })
  assert.deepEqual(told(askOf('o11')), { notForThePage: undefined, greeting: undefined })
  assert.equal(greetingTold(design(askOf('o14'))), '', 'a baby shower invites by its name')
})

test('the examples in the instructions are words code takes as they are, and are none of the requests', () => {
  const { body } = designPrompts.find(({ id }) => id === 'design.idea')
  const examples = [...body.matchAll(/^- "([^\n]+)": (# .+?)\.(?: Notes: .*)?$/gm)].map(([, ask, good]) => [ask, good.split(' / ')])
  assert.equal(examples.length, 4)
  for (const [ask, good] of examples) {
    const answer = read(ask, good)
    assert.deepEqual([show(answer), answer.wrong, answer.soft], [good, [], []], ask)
    assert.ok(!ALL.some((each) => each.ask.includes(ask)))
  }
})
