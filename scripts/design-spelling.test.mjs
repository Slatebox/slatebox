// What is certain is spelled right on a design, and nothing else is changed (web/app/server/design/spelling.mjs), in the way
// people really type. Half of these are words that must NOT be changed. words.mjs holds every page to the same list.
import assert from 'node:assert/strict'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { keptSmall, readsEnglish, spellingOf } from '../web/app/server/design/spelling.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'

const design = (words) => designContext(kindIn(words), words, null, new Date('2026-12-21T12:00:00Z'))
const cut = (texts) => texts.map((text, i) => ({ n: i + 1, text, by: 'them', level: i ? 'small' : 'headline' }))
const page = (request, ...texts) => checkWords(cut(texts), design(request))
const put = (request) => spellingOf(design(request)).repairs.map(({ from, to }) => `${from} > ${to}`)

// what they typed, and every word put right in it
const RIGHT = [
  ['invitation to my moms 70th birthday, saturday january 30 at 5pm', "moms > mom's", 'saturday > Saturday', 'january > January'],
  ['insta post: were closed for inventory jan 11 and 12, back wednesday at 9. Tilde Books', "were > we're", 'jan > Jan', 'wednesday > Wednesday'],
  ['something for linkedin saying were hiring a line cook', "were > we're"],
  ['were hiring!! need a post for facebook', "were > we're"],
  ['WERE CLOSED MONDAY', "WERE > WE'RE"],
  ['sign for the salon: were booked till friday', "were > we're", 'friday > Friday'],
  ['sign: dont lean on the glass', "dont > don't"],
  ['Dont forget your towel, pool opens at 9', "Dont > Don't"],
  ['sign for the door. we cant take cards', "cant > can't"],
  ['poster: you wont believe the pie', "wont > won't"],
  ['flyer. kids under 5 arent allowed on the ramp', "arent > aren't"],
  ['im selling my bike, $80', "im > I'm"],
  ['birthday card for my mum shes 70 and loves gardening', "shes > she's"],
  ['something to invite people to dads retirment lunch', "dads > dad's", 'retirment > retirement'],
  ['flyer for my dads 60th birthday bbq', "dads > dad's"],
  ['party at my grandmas house, noon', "grandmas > grandma's"],
  ['card for my parents 50th anniversary', "parents > parents'"],
  ['invite, my daughters 6th birthday. her name is Mia', "daughters > daughter's"],
  ['flyer for a yard sale this saterday 8 to 2', 'saterday > Saturday'],
  ['book club every tuesday, bring snacks', 'tuesday > Tuesday'],
  ['half price haircuts mondays', 'mondays > Mondays'],
  ['trivia on wensday 7pm', 'wensday > Wednesday'],
  ['bake sale febuary 14', 'febuary > February'],
  ['closed in august, back in september', 'august > August', 'september > September'],
  ['garage sale may 3 at 9', 'may > May'],
  ['race day is march 14th', 'march > March'],
  ['open mon to fri 6am to 8pm', 'mon > Mon', 'fri > Fri'],
  ['open sat 10-2, sun 11-3', 'sat > Sat', 'sun > Sun'],
  ['grand opening sat 9 jan 8am', 'sat > Sat', 'jan > Jan'],
  ['chili cookoff sunday jan 24 noon', 'sunday > Sunday', 'jan > Jan'],
  ['Mothers day brunch, $30', "Mothers > Mother's", 'day > Day'],
  ['new years eve party at the barn', 'new > New', "years > Year's", 'eve > Eve'],
  ['halloween party, wear a costume', 'halloween > Halloween'],
  ['poster for the resturant opening', 'resturant > restaurant'],
  ['buisness card for Marguerite Oyelaran', 'buisness > business'],
  ['flyer: volenteers needed tommorow', 'volenteers > volunteers', 'tommorow > tomorrow'],
  ['sign: todays soup, $6', "todays > today's"],
  ['its in the cafeteria, 6pm', "its > it's"],
  ['flyer for the pool, its free', "its > it's"],
  ['youre invited! june 5', "youre > you're", 'june > June'],
  ['your invited to our open house', "your > you're"],
  ['lets dance, friday 8pm', "lets > let's", 'friday > Friday'],
  ['well be closed friday', "well > we'll", 'friday > Friday'],
  ['card for my wife. i love you', 'i > I'],
  ['learn english with us, thursdays', 'english > English', 'thursdays > Thursdays'],
  ['everything youll need for camp, theres parking', "youll > you'll", "theres > there's"],
]
// what they typed, and nothing in it is changed: two readings, a name, another word, another language
const LEFT = [
  'thank you card for my kids teacher Mr. Abernathy',
  'invite for my sons birthday, 2pm', // one son or two?
  'card for my friends wedding',
  'flyer for the moms diner on Elm Street', // a shop's name
  'moms night out, 8pm',
  'moms and dads welcome',
  'the shops were closed all winter',
  'we were closed for a year',
  'poster: were you there in 1977?',
  'the school and its garden',
  'the gym lets dogs in',
  'its own bakery',
  'flyer for its 5th year',
  'come as well',
  'your welcome packet is inside',
  'as is his wont',
  'you may bring a friend',
  'march for clean water',
  'march 4 miles with us',
  'an august guest',
  'hats for the sun, 10 colors',
  'we sat 3 hours',
  'happily wed 50 years',
  'ice cream sundae 5',
  'jan will be there',
  'post for tilde.books, closed for a week',
  'email moms@were.example',
  'use code saturday20',
  'follow @dont.panic',
  'the cart is called second cup sunday',
  'our band is called were hiring',
  'post that says "were closed monday"',
  'fix your iPhone here',
  'Dont Tell Mama plays at 9',
  'Moms Kitchen, 14 Elm St',
  'domingo 14 de febrero, bautizo de mi hija en casa',
  'Einladung zum Sommerfest im august, bitte Kuchen mitbringen',
  'dimanche 3 avril, repas chez nous avec les enfants',
  'our shop has colour and flavour',
  'nite owl diner',
  'gonna be loud',
  'desert island party',
  'the trail is a trial',
  'story: grandma and grandpas 50 years, 1977 to 2027',
  'part i of the talk',
  'dm @saturday.club',
  'nail polish party',
  'turkey sandwich 8',
  'menu for joes diner: moms pie 5',
]
test(`certain slips are put right, and only those (${RIGHT.length} put right, ${LEFT.length} left alone)`, () => {
  assert.ok(RIGHT.length + LEFT.length >= 80 && LEFT.length >= RIGHT.length)
  const off = [...RIGHT.map(([request, ...want]) => [request, want]), ...LEFT.map((request) => [request, []])].filter(([request, want]) => JSON.stringify(put(request)) !== JSON.stringify(want)).map(([request, want]) => ({ request, want, got: put(request) }))
  assert.deepEqual(off, [])
})

test('a piece comes out with its slips put right, however the agent wrote it, and the page is not called wrong', () => {
  for (const [request, texts, want] of [
    ['invitation to my moms 70th birthday, saturday january 30 at 5pm', ['My moms 70th birthday', 'Saturday january 30', 'at 5pm'], ["My mom's 70th birthday", 'Saturday January 30', 'At 5pm']],
    ['invitation to my moms 70th birthday, saturday january 30 at 5pm', ['MY MOMS 70TH BIRTHDAY', 'SATURDAY JANUARY 30', '5 PM'], ["MY MOM'S 70TH BIRTHDAY", 'SATURDAY JANUARY 30', '5 PM']],
    ['invitation to my moms 70th birthday, saturday january 30 at 5pm', ["My mom’s 70th birthday", 'Saturday, January 30', '5 pm'], ["My mom’s 70th birthday", 'Saturday, January 30', '5 pm']],
    ['insta post: were closed for inventory jan 11 and 12, back wednesday at 9', ['Were closed for inventory', 'jan 11 and 12', 'back wednesday at 9'], ["We're closed for inventory", 'Jan 11 and 12', 'Back Wednesday at 9']],
    ['insta post: were closed for inventory jan 11 and 12, back wednesday at 9', ['We are closed for inventory', 'January 11 and 12', 'Back Wed at 9'], ['We are closed for inventory', 'January 11 and 12', 'Back Wed at 9']],
    ['were closed monday. last year we were closed for a month', ['Were closed monday', 'Last year we were closed for a month'], ["We're closed Monday", 'Last year we were closed for a month']],
    ['sign: dont lean on the glass', ['Do not lean on the glass'], ['Do not lean on the glass']],
    ['poster for a chess night, every tuesday', ['Chess Night', 'Tuesdays'], ['Chess Night', 'Tuesdays']],
    ['story for insta 20% off all candles til sunday nite', ['20% off all candles', 'Until Sunday night'], ['20% off all candles', 'Until Sunday night']],
    // one style of time over the page: theirs when they have one
    ['party 5pm to 9pm, doors at 4pm', ['Party 5 PM to 9 p.m.', 'Doors at 4pm'], ['Party 5pm to 9pm', 'Doors at 4pm']],
    ['party 5pm, bar until 11 PM', ['Party 5pm', 'Bar until 11 PM'], ['Party 5pm', 'Bar until 11pm']],
    // a capital and an apostrophe the agent gave stay (the lead's ruling of 12-25: a right word is never made wrong)
    ['were closed jan 11, back wednesday at 9. tilde books', ['Closed Jan 11', 'Back Wednesday at 9', 'Tilde Books'], ['Closed Jan 11', 'Back Wednesday at 9', 'Tilde Books']],
    ['menu, espresso 3. the cart is called second cup sunday', ['Second Cup Sunday', 'Espresso 3'], ['Second Cup Sunday', 'Espresso 3']],
    ['we fix your iPhone, noon to 6', ['We Fix Your Iphone', 'Noon to 6'], ['We Fix Your iPhone', 'Noon to 6']],
    ['poster: Dvořák, Symphony No. 8', ['Dvorak', 'Symphony No. 8'], ['Dvořák', 'Symphony No. 8']],
    ['poster for jose and ana, june 5', ['José and Ana', 'June 5'], ['José and Ana', 'June 5']],
    ['I do nails at home, dm @nails.by.jo or see nails.example', ['I do nails at home', 'DM @nails.by.jo', 'See nails.example'], ['I do nails at home', 'DM @nails.by.jo', 'See nails.example']],
    ['card for Marguerite Oyelaran, marguerite@oyelaran.example', ['Marguerite Oyelaran', 'marguerite@oyelaran.example'], ['Marguerite Oyelaran', 'marguerite@oyelaran.example']],
    // who he is to them is said to us, not to him (asides.mjs): until 12-26 these three printed it. Off a card it is for the reader
    ['thank you card for my kids teacher, Mr. Abernathy', ["Thank you, my kid's teacher, Mr. Abernathy"], ['Thank you, Mr. Abernathy']],
    ['thank you card for my kids teacher, Mr. Abernathy', ["For my kids' teacher, Mr. Abernathy"], ['Thank you, Mr. Abernathy']],
    ['thank you card for my kids teacher, Mr. Abernathy', ['Thank you, my kids teacher, Mr. Abernathy'], ['Thank you, Mr. Abernathy']],
    // two readings: as typed, on a line of its own
    ['post about my kids teacher, Mr. Abernathy', ["My kid's teacher, Mr. Abernathy"], ["My kid's teacher, Mr. Abernathy"]],
    ['post about my kids teacher, Mr. Abernathy', ["About my kids' teacher, Mr. Abernathy"], ["About my kids' teacher, Mr. Abernathy"]],
    ['post about my kids teacher, Mr. Abernathy', ['My kids teacher, Mr. Abernathy'], ['My kids teacher\nMr. Abernathy']],
    ['post that says "were closed monday"', ['were closed monday'], ['were closed monday']],
    ['domingo 14 de febrero, bautizo de mi hija en casa', ['Bautizo de mi hija', 'domingo 14 de febrero', 'En casa'], ['Bautizo de mi hija', 'domingo 14 de febrero', 'En casa']],
  ]) {
    const got = page(request, ...texts)
    assert.deepEqual([got.words.map(({ text }) => text), got.wrong], [want, []], request)
  }
})

test('any other word, name or number is still not theirs, and a "no" can\'t be dropped', () => {
  for (const [request, ...texts] of [
    ['flyer: Norah Blake sings, May 3', 'Laura Blake sings', 'May 3'],
    ['card for Marie Lund', 'Maria Holt'],
    ['flyer for guitar lessons at 7', 'Guitar lessons', 'At 8'],
    ['flyer for guitar lessons at 7', 'Violin lessons', 'At 7'],
    ['sign: dont lean on the glass', 'Lean on the glass'],
    ['sign: we cant take cards', 'We can take cards'],
    ['flyer: free drink with lunch', 'Free drinks for everyone'],
    ['my moms 70th birthday, january 30', "My mom's 71st birthday", 'January 30'],
    ['my moms 70th birthday, january 30', "My dad's 70th birthday", 'January 30'],
    ['my moms 70th birthday, january 30', "My mom's 70th birthday", 'February 30'],
    ['closed monday', 'Closed Tuesday'],
    ['post: were closed for lunch', "We're open for lunch"],
  ]) assert.ok(page(request, ...texts).wrong.length, `${request} → ${texts.join(' / ')}: ${JSON.stringify(page(request, ...texts))}`)
  // a letter off is their own word again, without asking twice
  assert.deepEqual(page('flyer: Norah Blake sings, May 3', 'Nora Blake sings', 'May 3').words[0].text, 'Norah Blake sings')
  assert.deepEqual(page('closed mondays', 'Closed Monday').words[0].text, 'Closed Mondays')
  assert.deepEqual(page('flyer: free drink with lunch', 'Free drinks with lunch').words[0].text, 'Free drink with lunch')
})

test('the reply says what was put right, in one short sentence, and nothing when nothing was', () => {
  for (const [request, texts, say] of [
    ['invitation to my moms 70th birthday, january 30', ['My moms 70th birthday', 'january 30'], "I wrote mom's and January."],
    ['invitation to my moms 70th birthday, january 30', ["My mom's 70th birthday", 'January 30'], "I wrote mom's and January."],
    ['Yard sale Saturday, May 3', ['Yard sale', 'Saturday, May 3'], ''],
    ['were closed. tilde books', ['Closed', 'Tilde Books'], ''],
    ['were closed. tilde books', ['Closed', 'tilde books'], 'I kept tilde books small, as you typed it.'],
    ['were closed monday tuesday wednesday friday', ["We're closed monday tuesday wednesday friday"], "I wrote we're, Monday, Tuesday and 2 more spellings."],
  ]) assert.equal(page(request, ...texts).say, say, request)
})

test('words are put right in English only', () => {
  for (const text of ['yard sale 9am', 'lunch at La Luna', 'invitation to my moms birthday']) assert.ok(readsEnglish(text), text)
  for (const text of ['invitación para el bautizo de mi hija', 'Einladung zum Sommerfest mit Kuchen', 'カフェのメニュー', 'convite de aniversário do Theo, na casa']) assert.ok(!readsEnglish(text), text)
})

test('odd and very long words are read quickly and never throw', () => {
  const from = Date.now(), long = "my moms, were closed jan 3 i teach my kids teacher its - ".repeat(60)
  for (const text of ['', "'''", '’s', 'i', 'were', 'my my my', 'a'.repeat(3000), "o'".repeat(800), '😀 were 😀', long]) assert.doesNotThrow(() => page(text || 'x', text || 'x', long.slice(0, 200)))
  assert.ok(Date.now() - from < 3000)
})

test('names typed small that the page prints small are said, whoever made the page', () => {
  const said = (words, ...texts) => keptSmall(texts, { words })
  assert.deepEqual(said('a wedding invitation for ana and luis, september 18', 'ana & luis', 'September 18'), ['ana', 'luis'])
  assert.deepEqual(said('birthday for ana and marrta, saturday', 'ana and marrta'), ['ana', 'marrta'])
  assert.deepEqual(said('piano lessons with josé', 'Piano lessons', 'with josé'), ['josé'])
  // written with a capital, not on the page, no name, or not theirs to say
  for (const [words, ...texts] of [['for ana and luis', 'Ana & Luis'], ['for ana and luis', 'You are invited'], ['for Ana and Luis', 'Ana & Luis'], ['a yard sale, max 20 people', 'max 20 people'], ['menu, short stack 6, bottomless joe 3', 'bottomless joe 3'], ['pottery and painting class', 'pottery and painting'], ['menu for the little lantern', 'the little lantern']]) assert.deepEqual(said(words, ...texts), [], words)
  assert.equal(page('a wedding invitation for ana and luis', 'ana & luis').say, 'I kept ana and luis small, as you typed them.')
})
