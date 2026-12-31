// What is certain is spelled right on a design, and nothing else is changed. People type "my moms 70th birthday, saturday
// january 30"; the page says "My mom's 70th birthday, Saturday, January 30".
//
// Code decides, never the model: a word is put right only when it stands on a list here AND the words beside it leave one
// reading ("were closed" opens its clause, so it is "we're"; "we were closed" is not touched). What could be read two ways
// ("my kids teacher": one kid or two?) stays as they or the model wrote it: a word that is right is never made wrong. So a
// capital or an apostrophe the model gave ("Ruben", "St Anne's") stays, and two apostrophes too few are better than one
// name changed. Handles, addresses, codes and everything in quotation marks stay to the letter. words.mjs holds the page
// to the request with the same list, so a word put right counts as said and any other word, number or name does not.
//
//   spellingOf(design)          { repairs: [{ from, to }], doubts: [their words], english }
//   putRight(text, design)      a piece of words as it goes on the page
//   saidWords(design)           every word that counts as said, the ones put right with them
//   sameClock(texts, design)    "5pm" and "6 PM" written one way over the whole page
//   keptSmall(texts, design)    names typed small that the page prints small
//   spellingTold(texts, design) what the reply says about it: "I wrote mom's and January."
//
// Only English is put right: "domingo 14 de febrero" is right as it is. Pure.

import { FIRST_NAMES } from '../../imports/api/common/chat-intents/pictures.mjs'

const set = (words) => new Set(words.trim().split(/\s+/))
const straight = (text) => String(text ?? '').replace(/[’‘`´]/g, "'")
export const fold = (text) => straight(text).normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[đĐ]/g, 'd').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').toLowerCase()
/** A word with what belongs to it: mom's, don't, O'Brien. */
export const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘`´][\p{L}\p{M}]+)*/gu
const capital = (word) => word.replace(/^./u, (letter) => letter.toUpperCase())

// ---- the lists -------------------------------------------------------------------------------------------------------

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
// (a table asked with a word of theirs has no prototype: "constructor" stands on none of them)
const DAY_WRONG = { __proto__: null, sundy: 'sunday', mondy: 'monday', munday: 'monday', tuseday: 'tuesday', teusday: 'tuesday', tuesdy: 'tuesday', wensday: 'wednesday', wendsday: 'wednesday', wednsday: 'wednesday', wednesdy: 'wednesday', wendesday: 'wednesday', wedensday: 'wednesday', thrusday: 'thursday', thurday: 'thursday', thursdy: 'thursday', thersday: 'thursday', thrs: 'thursday', firday: 'friday', fridy: 'friday', saterday: 'saturday', satuday: 'saturday', saturdy: 'saturday', satruday: 'saturday' }
const DAY_SHORT = { __proto__: null, sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 }
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTH_WRONG = { __proto__: null, januray: 'january', janurary: 'january', janaury: 'january', janury: 'january', febuary: 'february', feburary: 'february', febraury: 'february', agust: 'august', augst: 'august', septmber: 'september', setpember: 'september', ocotber: 'october', octber: 'october', novmber: 'november', novemeber: 'november', decmber: 'december', decemeber: 'december' }
const MONTH_SHORT = { __proto__: null, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 }
// also a verb or an ordinary word: a month only beside a day, a year, or after "in" and the like
const MONTH_OR_WORD = set('march may august')
const HOLIDAYS = [['mothers day', "Mother's Day"], ["mother's day", "Mother's Day"], ['fathers day', "Father's Day"], ["father's day", "Father's Day"], ['valentines day', "Valentine's Day"], ["valentine's day", "Valentine's Day"], ['new years eve', "New Year's Eve"], ["new year's eve", "New Year's Eve"], ['new years day', "New Year's Day"], ["new year's day", "New Year's Day"], ['st patricks day', "St Patrick's Day"], ['christmas eve', 'Christmas Eve'], ['christmas', 'Christmas'], ['halloween', 'Halloween'], ['thanksgiving', 'Thanksgiving'], ['easter', 'Easter'], ['hanukkah', 'Hanukkah'], ['ramadan', 'Ramadan'], ['juneteenth', 'Juneteenth'], ['memorial day', 'Memorial Day'], ['labor day', 'Labor Day']]
  .map(([from, to]) => ({ from: from.split(' '), to: to.split(' ') }))

// a language or a people: always with a capital ("polish" and "turkey" are words as well)
const PEOPLES = set('english spanish french german italian portuguese japanese chinese korean russian arabic hindi mexican american canadian indian irish greek thai vietnamese ukrainian african asian european latin')
// one reading wherever they stand
const SLIPS = { __proto__: null, dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't", hasnt: "hasn't", havent: "haven't", hadnt: "hadn't", couldnt: "couldn't", wouldnt: "wouldn't", shouldnt: "shouldn't", cant: "can't", wont: "won't", im: "I'm", ive: "I've", youre: "you're", youve: "you've", youll: "you'll", theyre: "they're", theyll: "they'll", theyve: "they've", weve: "we've", thats: "that's", whats: "what's", heres: "here's", theres: "there's", wheres: "where's", shes: "she's", hes: "he's", todays: "today's", tomorrows: "tomorrow's", tonights: "tonight's", oclock: "o'clock", i: 'I', "i'm": "I'm", "i'll": "I'll", "i've": "I've", "i'd": "I'd" }
const MISSPELLED = { __proto__: null, ...Object.fromEntries(`frist first|buisness business|buisnesses businesses|bussiness business|busness business|resturant restaurant|resturants restaurants|restaraunt restaurant|restaurent restaurant|restarant restaurant|recieve receive|recieved received|reciept receipt|reciepts receipts|definately definitely|definitly definitely|seperate separate|seperately separately|accomodate accommodate|accomodation accommodation|accomodations accommodations|adress address|tommorow tomorrow|tommorrow tomorrow|tomorow tomorrow|thier their|teh the|adn and|freind friend|freinds friends|freindly friendly|becuase because|beacuse because|untill until|occassion occasion|begining beginning|comming coming|togther together|toghether together|libary library|libarary library|apointment appointment|apointments appointments|appointmant appointment|aniversary anniversary|anniversery anniversary|birtday birthday|brithday birthday|birhtday birthday|bithday birthday|birthdya birthday|calander calendar|choclate chocolate|cofee coffee|coffe coffee|enterance entrance|excercise exercise|experiance experience|garantee guarantee|gaurantee guarantee|independant independent|intrested interested|jewelery jewelry|maintainance maintenance|neccessary necessary|necesary necessary|nieghbor neighbor|nieghbors neighbors|neigborhood neighborhood|oppurtunity opportunity|profesional professional|proffesional professional|refridgerator refrigerator|refreshements refreshments|registraton registration|retirment retirement|retirememt retirement|sandwhich sandwich|sandwhiches sandwiches|specail special|speacial special|suprise surprise|surprize surprise|tradional traditional|vegtables vegetables|vegitables vegetables|vegatarian vegetarian|volenteer volunteer|volenteers volunteers|volunter volunteer|volunters volunteers|voluneers volunteers|welcom welcome|wierd weird|writting writing|cappucino cappuccino|bannana banana|bannanas bananas|tomatos tomatoes|potatos potatoes|brocolli broccoli|mozarella mozzarella|beleive believe|acheive achieve|foward forward|minature miniature|rythm rhythm|speach speech|truely truly|awsome awesome|beatiful beautiful|beautifull beautiful|noticable noticeable|scheduel schedule|saftey safety|liesure leisure|alot a_lot`.split('|').map((pair) => pair.split(' ')).map(([from, to]) => [from, to.replace('_', ' ')])) }
// how a word is typed in a hurry, and how it is printed: the page may say either, and neither is a repair by code
export const IN_FULL = { __proto__: null, st: ['street', 'saint'], ln: ['lane'], dr: ['drive', 'doctor'], hwy: ['highway'], sq: ['square'], ct: ['court'], lrg: ['large'], sml: ['small'], wkly: ['weekly'], wkdy: ['weekday'], wkdys: ['weekdays'], doz: ['dozen'], flr: ['floor'], til: ['until'], till: ['until'], nite: ['night'], tonite: ['tonight'], thru: ['through'], u: ['you'], pls: ['please'], plz: ['please'], thx: ['thanks', 'thank', 'you'], w: ['with'], bday: ['birthday'], xmas: ['christmas'], r: ['are'], ur: ['your', "you're"], urs: ['yours'], n: ['and'], btwn: ['between'], yr: ['your', 'year'], yrs: ['years'], hr: ['hour'], hrs: ['hours'], min: ['minutes'], mins: ['minutes'], appt: ['appointment'], appts: ['appointments'], ppl: ['people'], b4: ['before'], tmrw: ['tomorrow'], info: ['information'], bball: ['basketball'], sm: ['small'], med: ['medium'], lg: ['large'], ea: ['each'], mkt: ['market'], eve: ['evening'], eves: ['evenings'], tix: ['tickets'], wk: ['week'], wks: ['weeks'], mo: ['month'], ave: ['avenue'], rd: ['road'], blvd: ['boulevard'], apt: ['apartment'], intl: ['international'], natl: ['national'], dept: ['department'], pkg: ['package'], reqd: ['required'], temp: ['temporary'], txt: ['text'] }

// "were closed": what follows "were" when it is "we're", at the start of a clause
const WERE = set('closed closing open opening hiring moving getting having back expecting engaged pregnant looking celebrating turning throwing hosting launching starting selling giving sorry here going doing growing collecting raising building finally still not now all so just also making bringing booked full sold excited thrilled proud happy')
const LETS = set('go party celebrate dance eat get meet play have make talk do cook sing paint build start walk run bring give be see drink read learn')
const ITS = set('a an the on in at for not going happening here my our gonna always never time almost finally')
const LL = set('be')
const SAYING = set('saying says say because cause since')
// what they ask for stands right before what it says: "flyer were moving", "post were hiring"
const KIND = set('flyer flier poster post sign card story invite invitation invites notice banner ad announcement leaflet')
// after "its", only where it opens what is said: "its free" is, "celebrates its open house" is not
const ITS_OPENS = set('gonna always never almost finally time')
// "im" and "ive" are other words as well (im Weinkeller, Jony Ive): only before what "I'm" and "I've" go with
const IM = set('a an the not so in at on here home back free open selling sorry done new now just also happy available only your')
const IVE = set('been got had made done moved lost found started opened sold never always just also')
// what follows names them: "my band the lost dogs", "our cafe coffe & co"
const NAMES_FOLLOW = /\b(?:my|our|the|his|her|their|a)\s+(?:new\s+)?(?:band|duo|trio|choir|caf[eé]|bar|pub|shop|store|bakery|diner|restaurant|food truck|truck|stall|cart|studio|salon|label|team|brand|company|dj|bistro|deli)\s+(?!(?:is|are|was|were|has|will|opens?|closes?|sells?|needs?|on|at|in|for|and|with|to|dont|cant|wont)\b)([^.,;:!?\n"“”]+)/giu
// one of each: "my moms birthday" is one mom's
const ONE_OF = set('moms mums dads grandmas grandpas grannys nanas papas wifes husbands')
const HERS = set('birthday bday house place party retirement retirment wedding funeral memorial')
const ALONE_HERS = set('birthday bday retirement retirment funeral')
// may be one or more: only when they speak of one ("her name is Mia")
const SOME_OF = set('sons daughters sisters brothers nieces nephews cousins friends boyfriends girlfriends babys kids neighbors')
const PLURALS = set('sons daughters sisters brothers nieces nephews cousins friends boyfriends girlfriends kids neighbors teachers students girls boys parents grandparents moms mums dads grandmas grandpas wifes husbands babys players members guests')
const OWNERS = set('my our your his her their')
const PRONOUNS = set('i we you he she they it who guests kids people everyone')
const BEFORE_MONTH = set('in until till til since by early late mid through thru before after')
const UNITS = set('miles mile km k blocks times people years year yrs days day hours hour hrs minutes min mins weeks months guests kids spots seats abreast')
const BY_NAME = set('for at by with from and to with meet ask near dear hi hello')
const JOINERS = set('to and or through thru')

const ENGLISH = set('the my our your his her their at on for from with and or is are we i you she he it to of by in this that no not free call open closed back every please bring come join make need want flyer poster post invitation invite card menu sign story birthday sale party night day am pm were its')
const OTHER = set('el los las un una para por del con que y mi su nos les des une et pour avec dans chez sur vous nous est sont le der die das und ein eine einen zum zur mit von uhr für bei wir het een van voor met naar op bij wij og och med för til på em um uma dos da do no na nos com seu sua il lo gli di della nel per una uno è alle ore ai')
const EITHER = set('la de da do im')

/** Whether some words read as English: what is put right here is put right in English only. */
export function readsEnglish(text) {
  if (/[\u0370-\u1fff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text)) return false
  const words = String(text ?? '').toLowerCase().match(/\p{L}+/gu) ?? []
  const count = (list) => words.filter((word) => list.has(word)).length
  const en = count(ENGLISH), other = count(OTHER) + (en ? 0 : count(EITHER))
  return other === 0 || en > other
}

// words that may open a line: with a capital, whatever they were typed with. Never one a name is likely to begin with alone
const OPENS = set(`my our your his her the a an we we're you you're i i'm it's it this these there there's no not free call text email come join bring meet open closed closes closing opening back end ends start starts starting from to for at on in by near with every all only please thank thanks happy welcome save stop buy get give learn see now until till til through since missing lost found rsvp reply doors tickets cash dinner lunch breakfast brunch drinks food kids dogs pets beginners everyone nobody don't can't won't it'll she he she's he's they they're
  boots coats shoes hats tools toys furniture records books clothes plants orange white black brown gray big small new old fresh hot cold winter summer spring fall first last next yard garage bake book closing today tomorrow tonight weekends weekdays noon half two three four five six ten starters mains sweet dessert desserts coffee tea what who when where why how if and or but so rain about pick drop ask wear parking beer wine line cook`)
// and what designs are about: with these a line in small letters is a line, not a name
const COMMON = new Set([...OPENS, ...set(`baby bridal shower birthday wedding anniversary graduation retirement reunion party barbecue bbq picnic potluck concert recital show play film movie game trivia bingo karaoke raffle auction fair festival market swap exchange fundraiser drive clean cleanup meeting workshop class classes course lesson lessons talk reading launch tour
  piano guitar violin drum singing dance yoga pilates swim swimming running soccer football basketball tennis chess math art music pottery knitting sewing painting cooking baking photography gardening language science history book club school summer camp
  tuner teacher tutor tutoring coach trainer groomer plumber plumbing painter carpenter electrician cleaner cleaning sitter walker baker barber hair haircut haircuts nails massage repair repairs lawn mowing moving hauling
  puppy dog cat kitten bird bunny horse tabby bike car truck van boat kayak house home apartment room rooms rental office shop store sale deals discount special specials price prices half double single
  espresso latte cappuccino americano filter flat iced juice smoothie soda lemonade cider water milk toast bagel bagels muffin muffins croissant croissants cookie cookies cake cakes pie pies pizza pasta soup soups salad salads sandwich sandwiches burger burgers fries taco tacos burrito burritos veggie vegan eggs pancakes waffles chicken beef pork fish shrimp salmon steak rice beans cheese chocolate vanilla strawberry honey lemon apple
  fresh homemade handmade local organic live local hiring wanted needed help volunteers volunteer donations donate limited light heavy heated indoor outdoor family friendly easy beginner beginners advanced adults adult seniors students teens children toddlers ages age weekly monthly daily nightly evening morning afternoon night day noon midnight doors entry admission bring gifts costumes prizes snacks refreshments music dancing dinner questions reply respond thanks thursdays grand annual`)])

// ordinary words people slip in, which no list above has. The model's is right where theirs is a letter off
const ORDINARY = new Set([...COMMON, ...set(`women men people person customer customers guest guests neighbor neighbors child parent parents driver drivers member members staff employees team kitchen bathroom restroom elevator stairs entrance exit door gate buzzer bell window floor pool garden library church museum theater hospital pharmacy laundry garage basement
  stopped broken working stuck locked paint enter pull push knock ring please beware smoking parking permitted allowed private public restricted caution danger careful
  tomato tomatoes potato potatoes broccoli carrot carrots onion onions lettuce spinach mushroom mushrooms pepper peppers sausage bacon caesar turkey vegetable vegetables fruit fruits strawberries blueberry banana orange pumpkin pumpkins peanut butter cinnamon
  engagement ceremony reception celebration surprise talent jazz blues comedy magic costume parade contest tournament championship exhibition gallery opening carpet furniture mattress refrigerator bicycle bicycles guitars necklace jewelry reward missing appointment appointments schedule available professional certified experienced reliable affordable quality service services business company together tomorrow beautiful favorite special`)])

// ---- what they typed ---------------------------------------------------------------------------------------------------

const MARKED = /\b(?:called|named|names? (?:is|are)|known as|titled|entitled)\s+([^.,;:!?\n"“”]+)/giu
const QUOTED = /"[^"\n]{1,200}"|“[^”\n]{1,200}”|„[^“”\n]{1,200}[“”]|«[^»\n]{1,200}»/gu
const ADDRESS = /\S*[@#/_]\S*|[\p{L}\p{N}][\p{L}\p{N}-]*(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?=$|[\s,;:!?)]|\.(?:\s|$))/gu
const CODE = /\bcode:?\s+(\S+)/giu
const STOP = /[.,;:!?\n()"“”•·|]|\s[-–—]\s/u

/** The parts of a text nobody changes: [{ from, to, name, link }]. name: words typed as a name; link: an address, a handle or a code. */
function untouched(text) {
  const out = []
  const add = (pattern, link, group = 0) => { for (const match of text.matchAll(pattern)) { const from = match.index + match[0].lastIndexOf(match[group]); out.push({ from, to: from + match[group].length, link }) } }
  add(QUOTED, false); add(ADDRESS, true); add(CODE, true, 1)
  // "the cart is called second cup sunday and we…": the name ends where the sentence goes on
  for (const match of text.matchAll(MARKED)) {
    const from = match.index + match[0].length - match[1].length
    const end = /\s+(?:and|at|on|in|is|for|from|she|he|we|it|who|with|to|please|no|not)\s/iu.exec(` ${match[1]} `.slice(1))
    out.push({ from, to: from + (end && end.index ? end.index : match[1].trimEnd().length), name: true })
  }
  for (const match of text.matchAll(NAMES_FOLLOW)) {
    const from = match.index + match[0].length - match[1].length, end = /\s+(?:and|at|on|in|is|for|from|with|to|this|every|plays?|playing)\s/iu.exec(`${match[1]} `)
    out.push({ from, to: from + (end ? end.index : match[1].trimEnd().length), maybe: true })
  }
  // a few words by themselves at the end are who it is from: "… back wednesday at 9. tilde books"
  const last = /(?:[.!?\n]\s*)([^.!?\n]+)[.!?\s]*$/u.exec(text)
  if (last) {
    const words = (last[1].match(WORD) ?? []).map(fold)
    const from = last.index + last[0].indexOf(last[1]), day = (word) => DAYS.includes(word.replace(/s$/, ''))
    if (words.length && words.length <= 4 && !/[\d+]/.test(last[1]) && !/^\s*(?:has|have|is|are|was|were|will|can|gets?|brings?|needs?|comes?)\s/i.test(last[1]) && !/(?:^|\s)(?:provided|included|required|needed|allowed|available|welcome|only|sharp|after|afterwards?)$/i.test(last[1].trimEnd()) && !/[,;:]/.test(last[1]) && !words.some((word) => OPENS.has(word) && word !== 'the' && word !== 'and' && word !== 'book' && word !== 'books') && !day(words.at(-1)) && !MONTHS.includes(words.at(-1)) && !words.some((word) => SLIPS[word] || MISSPELLED[word] || word === 'were')) out.push({ from, to: from + last[1].trimEnd().length, name: true })
  }
  return out
}

/** The words of a text with where they stand: { raw, low, at, end, held, name, opens (its clause), first (its sentence) }. */
function tokensIn(text) {
  const spans = untouched(text), out = []
  for (const match of text.matchAll(WORD)) {
    const raw = match[0], at = match.index, end = at + raw.length, before = text.slice(out.at(-1)?.end ?? 0, at)
    const over = spans.filter(({ from, to }) => at < to && end > from), span = over.find(({ maybe }) => !maybe)
    // iPhone, McKay, H&M's own letters, GLOW20
    const odd = /\p{Ll}\p{Lu}/u.test(raw) || (/\p{L}/u.test(raw) && /^(?=.*\d)(?!\d+(?:st|nd|rd|th|am|pm|a|p|h|k|hrs?|mins?|oz|lbs?|x)$)/iu.test(raw))
    out.push({ raw, low: fold(raw), at, end, before, held: Boolean(span) || odd, name: Boolean(span?.name) || odd, link: Boolean(span?.link), maybe: over.some(({ maybe }) => maybe), exact: odd || Boolean(span && !span.name), opens: !out.length || STOP.test(before), first: !out.length || (/[.!?\n]/.test(before) && !(/^\p{Ll}/u.test(raw) && /(?:\d ?[ap]\.m|(?:^|[\s(])(?:mrs?|ms|dr|prof|rev|jr|sr|st|mt|ft|[bm]\.[as]|[bm]\.sc|ph\.d))\. +$/i.test(text.slice(0, at)))) })
  }
  return out
}

const cased = (raw, to) => (raw.length > 1 && raw === raw.toUpperCase() && raw !== raw.toLowerCase() ? to.toUpperCase() : /^\p{Lu}/u.test(raw) ? capital(to) : to)
const isDay = (token) => Boolean(token) && (DAYS.includes(token.low.replace(/s$/, '')) || token.low in DAY_SHORT || token.low in DAY_WRONG)
const isMonth = (token) => Boolean(token) && (MONTHS.includes(token.low) || token.low in MONTH_SHORT || token.low in MONTH_WRONG)
const dayNumber = (token) => { const n = Number(/^(\d{1,2})(?:st|nd|rd|th)?$/.exec(token?.low ?? '')?.[1]); return n >= 1 && n <= 31 }
const numeric = (token) => /^\d/.test(token?.low ?? '')

const proud = (token) => Boolean(token) && /^\p{Lu}\p{Ll}/u.test(token.raw) && !OPENS.has(token.low) && !isDay(token) && !isMonth(token)
/** Whether a word stands in a title: it and the one beside it with a capital. */
const titledIn = (t, i) => /^\p{Lu}\p{Ll}/u.test(t[i].raw) && ((proud(t[i + 1]) && !t[i + 1].opens) || (proud(t[i - 1]) && !t[i].opens))
/** What a token is put right to, or null. t: all of them. */
function rightOf(t, i, ofOne) {
  const at = t[i], next = t[i + 1], prev = t[i - 1], { low } = at
  const beside = (token) => token && !(token === next ? token.opens : at.opens)
  // a word with a capital in the middle of a line, beside another such word, is a name: "Dont Tell Mama"
  const titled = titledIn(t, i)
  const single = low.replace(/s$/, '')
  if (DAYS.includes(single) && low !== single + single) return capital(low)
  if (DAY_WRONG[low] || DAY_WRONG[single]) return capital(DAY_WRONG[low] ?? `${DAY_WRONG[single]}s`)
  if (MONTH_WRONG[low]) return capital(MONTH_WRONG[low])
  if (MONTHS.includes(low) && !MONTH_OR_WORD.has(low)) return capital(low)
  const counted = (token, after) => dayNumber(token) && !UNITS.has(after?.low)
  const dated = (counted(next, t[i + 2]) && beside(next)) || (/^(?:19|20)\d\d$/.test(next?.low ?? '') && beside(next)) || (dayNumber(prev) && beside(prev)) || (prev?.low === 'of' && dayNumber(t[i - 2]))
  if (MONTH_OR_WORD.has(low) || low in MONTH_SHORT) {
    if (['del', 'el', 'la', 'al'].includes(prev?.low)) return null
    const word = low in MONTH_SHORT && !['feb', 'apr', 'aug', 'sept', 'oct', 'nov'].includes(low)
    if ((dated && !(PRONOUNS.has(prev?.low) && beside(prev) && !dayNumber(prev))) || (!word && BEFORE_MONTH.has(prev?.low) && beside(prev)) || (low in MONTH_SHORT && ((JOINERS.has(next?.low) && isMonth(t[i + 2])) || (JOINERS.has(prev?.low) && isMonth(t[i - 2]))))) return capital(low)
    return null
  }
  if (low in DAY_SHORT) {
    // ("happily wed 1977", "just got wed june 5", "factor sun 50 cream")
    if (low === 'wed' && ['got', 'getting', 'be', 'were', 'newly', 'happily', 'was', 'just', 'to', 'and'].includes(prev?.low) && beside(prev) || (numeric(next) && Number(/^\d+$/.exec(next.low)?.[0] ?? 1) > 31)) return null
    const [after, then] = [next, t[i + 2]], dash = (token) => /^\s*[-–—/&+]\s*$/.test(token?.before ?? '')
    if (['the', 'a', 'our', 'some', 'full', 'get', 'more'].includes(prev?.low) || PRONOUNS.has(prev?.low)) return null
    if ((numeric(after) && !UNITS.has(then?.low)) || (isMonth(after) && low !== 'sun') || (isMonth(after) && numeric(then)) || (isDay(after) && beside(after)) || (isDay(prev) && beside(prev)) || (JOINERS.has(after?.low) && isDay(then)) || (JOINERS.has(prev?.low) && isDay(t[i - 2])) || (dash(after) && isDay(after)) || (dash(at) && isDay(prev))) return capital(low)
    return ['on', 'every', 'this', 'next', 'by', 'until', 'til', 'till'].includes(prev?.low) && beside(prev) && !['sun', 'wed'].includes(low) ? capital(low) : null
  }
  if (titled) return null
  if (PEOPLES.has(low)) return capital(low)
  if (low === 'i') return ['an', 'part', 'chapter', 'vol', 'volume', 'act', 'level', 'phase', 'world', 'war'].includes(prev?.low) || /^[.)]/.test(at.after ?? '') ? null : 'I'
  // (what may be a name of theirs is left: "my band seperate ways", "coffe & co", "teh tarik")
  if (at.maybe || /&/.test(at.before) || /^\s?&/.test(at.after ?? '')) return null
  // ("as is his wont", and "cant" by itself)
  if (low === 'wont' && OWNERS.has(prev?.low) || ['wont', 'cant'].includes(low) && !beside(next)) return null
  const starts = at.opens || SAYING.has(prev?.low) || KIND.has(prev?.low)
  if (low === 'im' && !(next && beside(next) && (IM.has(next.low) || /ing$|^\d/.test(next.low))) || low === 'ive' && !(next && beside(next) && IVE.has(next.low)) || low === 'teh' && !(next && beside(next) && COMMON.has(MISSPELLED[next.low] ?? next.low))) return null
  if (low === 'seperate' && next && beside(next) && next.low === 'ways') return null
  if (SLIPS[low]) return SLIPS[low]
  if (MISSPELLED[low] && !(proud(at) && !at.first)) return MISSPELLED[low]
  // ("my brothers, sam and joe, were getting married": the comma closes what stands between)
  const between = low === 'were' && /,/.test(at.before) && /(?:^|[.!?\n]\s*)(?:my|our|the|his|her|their|your)\s[^.!?\n]*,?$/iu.test(at.lead ?? '')
  if (low === 'were' && starts && !between && next && beside(next) && WERE.has(next.low)) return "we're"
  if (low === 'well' && starts && next && beside(next) && LL.has(next.low)) return "we'll"
  if (low === 'ill' && (starts || ['and', 'so'].includes(prev?.low)) && next && beside(next) && LL.has(next.low)) return "I'll"
  if (low === 'lets' && at.opens && next && beside(next) && LETS.has(next.low)) return "let's"
  if (low === 'your' && next && beside(next) && (next.low === 'invited' && (!t[i + 2] || t[i + 2].opens || ['to', 'for', 'on', 'this', 'over', 'and'].includes(t[i + 2].low)) || (next.low === 'all' && t[i + 2]?.low === 'invited'))) return "you're"
  if (low === 'its' && next && ((beside(next) && ITS.has(next.low) && (starts || !ITS_OPENS.has(next.low))) || (['free', 'open', 'back', 'official', 'over'].includes(next.low) && beside(next) && (starts || next.low === 'free') && (!t[i + 2] || t[i + 2].opens || ['and', 'on', 'at', 'to', 'for', 'until'].includes(t[i + 2].low))))) return "it's"
  // the noun it owns, over an age and a word or two: "my moms (big) 70th birthday"
  let j = i + 1
  while (j < i + 4 && t[j] && !t[j].opens && (/^\d+(?:st|nd|rd|th)?$/.test(t[j].low) || ['big', 'surprise', 'first'].includes(t[j].low))) j += 1
  const noun = t[j] && !t[j].opens ? MISSPELLED[t[j].low] ?? t[j].low : null, owned = beside(prev) && OWNERS.has(prev.low)
  if (ONE_OF.has(low) && noun && (owned ? HERS.has(noun) : ALONE_HERS.has(noun)) && prev?.low !== 'and') return `${low === 'wifes' ? 'wife' : low.slice(0, -1)}'s`
  if (SOME_OF.has(low) && owned && ofOne && ['birthday', 'bday'].includes(noun)) return `${low === 'babys' ? 'baby' : low.slice(0, -1)}'s`
  if (['parents', 'grandparents'].includes(low) && owned && ['anniversary'].includes(noun) && !at.after?.startsWith("'")) return `${low}'`
  return null
}

/** Words of theirs with two readings: "my kids teacher". They stay as they are, on a line of their own. */
function doubtsIn(t, text) {
  const out = []
  t.forEach((at, i) => {
    const [prev, next] = [t[i - 1], t[i + 1]]
    if (at.held || at.right || !PLURALS.has(at.low) || !OWNERS.has(prev?.low) || at.opens || !next || next.opens || next.held && !next.name) return
    if (/^['’]/.test(text.slice(at.end)) || numeric(next) || OPENS.has(next.low) || /^(?:is|are|was|were|will|can|who|that|have|has|had|of|as|do|did|love|want|need|like|play|playing|turn|turning|turned|made|make|over|under|out|up)$/.test(next.low)) return
    out.push(text.slice(prev.at, next.end))
  })
  return out
}

/**
 * The words of the request by what they say, so that a word of the page is looked up and not searched for: { by, pairs, shouted }. by: the word, as
 * typed or put right → [{ token, k }]; of words that are the same in everything, their neighbors too, the first stands for all. pairs: two in one.
 */
function foundBy(t) {
  const by = new Map(), had = new Set(), lows = new Set(t.map(({ low }) => low)), pairs = new Set(t.slice(1).map(({ low }, i) => `${t[i].low}${low}`))
  t.forEach((token, k) => {
    const beside = [t[k - 1], t[k + 1]].flatMap((one) => [one?.low, one?.right, one?.name]), { low, raw, right, opens, first, name, exact, link, held } = token, same = JSON.stringify([low, raw, right, opens, first, name, exact, link, held, ...beside])
    if (had.has(same)) return
    had.add(same)
    for (const word of new Set([low, ...(right ? [fold(right)] : [])])) { if (!by.has(word)) by.set(word, []); by.get(word).push({ token, k }) }
  })
  return { by, lows, pairs, shouted: t.filter(({ raw }) => /^\p{Lu}{3,}$/u.test(raw)).length }
}
const reading = new WeakMap()
/** Their request read once: its words, the ones put right, the doubtful ones, and the names typed small. */
function readRequest(design) {
  if (reading.has(design)) return reading.get(design)
  const text = straight(design.words), t = tokensIn(text), english = readsEnglish(text)
  t.forEach((token) => { token.after = text.slice(token.end, token.end + 2); if (token.low === 'were') token.lead = text.slice(0, token.at).trimEnd() })
  if (english) {
    const ofOne = /\b(?:she|he|she's|he's|shes|hes|her|his)\b/i.test(text) && !/\b(?:they|their|twins|both|them)\b/i.test(text)
    for (let i = 0; i < t.length; i += 1) {
      const day = HOLIDAYS.find(({ from }) => from.every((word, k) => t[i + k] && t[i + k].low === word && !t[i + k].held && (!k || !t[i + k].opens)))
      if (day) { day.to.forEach((word, k) => { t[i + k].right = word }); i += day.to.length - 1; continue }
      if (!t[i].held) t[i].right = rightOf(t, i, ofOne)
    }
    for (const token of t) if (token.right) { token.right = cased(token.raw, token.right); if (token.right === token.raw) token.right = null }
  }
  const out = { english, tokens: t, ...foundBy(t), doubts: english ? [...new Set(doubtsIn(t, text))] : [], names: t.filter(({ name }) => name) }
  reading.set(design, out)
  return out
}

/** Whether a piece is a name they typed small, or one said to be a name. */
export const isNamed = (text, design) => { const { names } = readRequest(design), words = (straight(text).match(WORD) ?? []).map(fold); return words.length > 0 && words.every((word) => names.some(({ low }) => low === word)) }

/** Whether a piece reads as a name: one said to be, or one to three words they typed with a capital, none of them an ordinary word ("Reward"). */
export function looksNamed(text, design) {
  if (isNamed(text, design)) return true
  const { tokens } = readRequest(design), words = (straight(text).match(WORD) ?? []).map(fold)
  return words.length > 0 && words.length < 4 && words.every((word) => !ORDINARY.has(word) && !OPENS.has(word) && tokens.some((token) => token.low === word && /^\p{Lu}\p{Ll}/u.test(token.raw)))
}

/** What was put right, each once, and what was left because it has two readings. */
export function spellingOf(design) {
  const { tokens, doubts, english } = readRequest(design), repairs = []
  for (const { raw, right } of tokens) if (right && !repairs.some((one) => one.from === raw && one.to === right)) repairs.push({ from: raw, to: right })
  return { repairs, doubts, english }
}

// ---- the page ----------------------------------------------------------------------------------------------------------

// a word typed large to stress it ("sorry, PARENT night"), where nothing else is: on the page it is a word like the others. Never one that is also a short name
const LETTERS = set('bbq who may act sat ice aids led ram pet cat ace app bed all')
const stressed = (raw, low, shouted, said) => /^\p{Lu}{3,}$/u.test(raw) && ORDINARY.has(low) && !LETTERS.has(low) && shouted * 3 <= said.length

const PARTS = { "'re": 'are', "'ll": 'will', "'ve": 'have', "'m": 'am', "n't": 'not' }
const IS = set("it's she's he's that's what's there's here's who's where's how's let's")
/** The two words a short form stands for: we're → we are. */
export function inTwo(word) {
  const cut = /^(.+?)('re|'ll|'ve|'m|n't)$/.exec(word)
  if (cut) return [{ ca: 'can', wo: 'will' }[cut[1]] ?? cut[1], PARTS[cut[2]]]
  return IS.has(word) ? [word.slice(0, -2), word === "let's" ? 'us' : 'is'] : null
}

const saying = new WeakMap()
/** Every word that counts as said, folded: theirs, the ones put right, and the same word written short or in full. */
export function saidWords(design) {
  if (saying.has(design)) return saying.get(design)
  const out = new Set()
  const add = (word) => {
    out.add(word)
    for (const half of inTwo(word) ?? []) out.add(half)
    for (const part of word.split(/[' ]/)) if (part) out.add(part)
    for (const full of IN_FULL[word] ?? []) out.add(full)
  }
  for (const { low, right } of readRequest(design).tokens) { add(low); if (right) add(fold(right)) }
  // (what they told in an earlier message, or in a file with this one, is said as much)
  for (const text of [design.gave?.files, ...(design.gave?.earlier ?? [])]) for (const word of straight(String(text ?? '')).match(WORD) ?? []) add(fold(word))
  saying.set(design, out)
  return out
}

/** One letter added, missing, changed or swapped. */
export function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}
const bare = (word) => word.replace(/'/g, '')
/** A long ordinary word typed with two slips, or with other vowels: begginers, ceaser. */
function twoOff(a, b) {
  if (Math.min(a.length, b.length) < 6 || a[0] !== b[0] || Math.abs(a.length - b.length) > 2) return false
  if (a.replace(/[aeiou]/g, '') === b.replace(/[aeiou]/g, '')) return true
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next }
  return row[b.length] === 2
}
const tight = (text) => fold(text).replace(/[^\p{L}\p{N}]+/gu, '')

/** The same letters, one of them with a mark the other lacks: "annes" and "Anne's", "were" and "we're". */
const samePlain = (a, b) => bare(a) === bare(b)
// a word of theirs with another ending says the same: groomer, grooming; babysits, babysitting; retirement, retiring; drummer, drummers.
// Not where the ending is the fact: closed and closing, late and later, a Monday and Mondays
const ENDING_IS_FACT = set('open opens opening close closes closing sell sells selling sale sales free late later early earlier small smaller big bigger old older new newer long longer short shorter high higher low lower cheap cheaper great greater young younger number cancel cancels day days week weeks month months year years hour hours minute minutes')
const root = (word) => { const cut = word.replace(/'s?$/, '').replace(/(?:ies)$/, 'y').replace(/(?:ments?|ings?|ers?|es|s)$/, '').replace(/e$/, ''); return cut.length > 3 && /([^aeiouls])\1$/.test(cut) ? cut.slice(0, -1) : cut }
export function sameWord(a, b) {
  if (a === b) return true
  if (ENDING_IS_FACT.has(a) || ENDING_IS_FACT.has(b) || /\d/.test(a + b) || isDay({ low: a }) || isDay({ low: b }) || isMonth({ low: a }) || isMonth({ low: b })) return false
  const [x, y] = [root(a), root(b)]
  return x.length > 2 && x === y
}

/**
 * A piece of the model's, with what is certain put right and the rest as the model wrote it → { text, kept, fine }. known(word):
 * whether a word may be on the page as it is. kept: names they said are written small, and are. fine: words of the model's
 * that are theirs spelled better, or with another ending. What it can't decide it leaves: words.mjs sends that back.
 */
export function putRight(text, design, known = () => true) {
  const { tokens: said, english, doubts, by, lows, pairs, shouted } = readRequest(design), own = design.quoted?.length ? tight(text) : null
  // their exact words, between their own quotation marks
  if (design.quoted?.some((words) => tight(words) === own)) return { text, kept: [], fine: [] }
  const source = straight(text) === text ? text : text.replace(/[’‘`´]/g, "'")
  const curly = /’/.test(text) || /’/.test(design.words)
  const kept = [], fine = [], asTyped = [], righted = [], t = tokensIn(source)
  const capitals = t.filter(({ raw }) => /\p{L}{2}/u.test(raw)), loud = capitals.length > 0 && capitals.every(({ raw }) => raw === raw.toUpperCase())
  let out = '', from = 0
  t.forEach((at, i) => {
    let word = at.raw
    const low = at.low, near = [t[i - 1]?.low, t[i + 1]?.low]
    // how many of the words beside it are the ones beside it in the request
    const same = (k) => [said[k - 1], said[k + 1]].filter((one, side) => one && near[side] && [one.low, one.right && fold(one.right)].includes(near[side])).length
    let theirs = by.get(low) ?? []
    // ("Walk-ins" and "T-shirts" for "walkins" and "tshirts", "Dropoff" for "drop off")
    const joins = (a, b) => lows.has(`${a}${b}`)
    const whole = (t[i + 1] && !t[i + 1].opens && joins(low, t[i + 1].low)) || (t[i - 1] && !at.opens && joins(t[i - 1].low, low)) || pairs.has(low)
    if (whole && !theirs.length) fine.push(low)
    else if (!theirs.length && !known(at.raw)) {
      const others = said.map((token, k) => ({ token, k })).filter(({ token }) => token.low.length > 2 && !numeric(token) && !numeric(at))
      // the model's apostrophe stays: "We're moving!" for "were moving", "St Anne's" for "st annes". Not "We're closed" for "we were closed"
      const marked = others.filter(({ token }) => samePlain(token.low, low)), ofPast = low === "we're" && marked.length && marked.every(({ token }) => !token.right && !token.opens && !KIND.has(said[said.indexOf(token) - 1]?.low))
      // another ending of an ordinary word, beside nothing that counts it: "Lawnmower repair" for "i fix lawnmowers"
      const ending = !marked.length && others.filter(({ token }) => sameWord(token.low, low)), counted = near.some((one) => one === 'free' || /^\d/.test(one ?? '') || one === 'one' || one === 'a')
      // a letter off: their name spelled another way ("Nora" for "Norah") is theirs; a slip of theirs that the model wrote right stays right
      const off = !marked.length && others.filter(({ token, k }) => same(k) && ((low.length > 3 && token.low.length > 3) || (ORDINARY.has(low) && !COMMON.has(token.low))) && (oneOff(low, token.low) || (ORDINARY.has(low) && !ORDINARY.has(token.low) && twoOff(low, token.low))))
      const plural = off && off.some(({ token }) => token.low === `${low}s` || low === `${token.low}s`)
      if (marked.length && !ofPast) { if (/'/.test(low) || !marked.some(({ token }) => /'/.test(token.low))) fine.push(low); else theirs = marked }
      else if (ending?.length && !(plural && counted) && ending.every(({ token }) => !/^\p{Lu}/u.test(token.raw) || token.first)) {
        fine.push(low)
        // ("Baker" for "bakker": it may be a name)
        for (const { token } of ending) if (oneOff(low, token.low) && low.at(-1) === token.low.at(-1) && !COMMON.has(token.low) && !ORDINARY.has(token.low)) righted.push({ wrote: at.raw, typed: token.raw, sure: false })
      }
      else if (off?.length) {
        // theirs only where it can be a name: after "called", with a capital in the middle of what they typed, where the model has
        // one in the middle of its line, or after "for" and "by". An ordinary word of the model's never gives way to a slip
        const [{ token }] = off, given = said[said.indexOf(token) - 1]?.low, slip = ORDINARY.has(low) && !ORDINARY.has(token.low)
        const name = (/^\p{Lu}/u.test(token.raw) && !token.first) || (!loud && /^\p{Lu}/u.test(at.raw) && !at.first && !titledIn(t, i)) || ((at.first || loud || titledIn(t, i)) && (BY_NAME.has(given) || given === 'called' || given === 'named'))
        if (token.name || plural || isDay(at) || (name && !slip)) { theirs = off; if (!plural && !isDay(at)) asTyped.push(token.raw) } else { fine.push(low); righted.push({ wrote: at.raw, typed: token.raw, sure: slip }) }
      }
      if (new Set(theirs.map(({ token }) => token.right ?? token.low)).size > 1) theirs = []
      if (theirs.length) word = cased(at.raw, theirs[0].token.right ?? theirs[0].token.raw)
    }
    // "Marguerite" is not the marguerite of her address
    if (at.link) { out += source.slice(from, at.at) + (theirs.find(({ token }) => token.link)?.token.raw ?? word); from = at.end; return }
    theirs = theirs.filter(({ token }) => !token.link)
    // "february 20" where they typed "feb 20"
    if (!theirs.length && english && (isDay(at) || isMonth(at))) word = cased(word, rightOf(t, i, false) ?? word)
    if (theirs.length) {
      const fits = theirs.map(({ token, k }) => same(k) + (token.opens && at.opens ? 0.5 : 0)), one = theirs.filter((_, n) => fits[n] === Math.max(...fits)).map(({ token }) => token)
      const [first] = one, right = one.every((token) => token.right) ? first.right : null
      // (a title of the model's own, "Dont Tell Mama", is a name to it)
      const asTitle = !loud && /'/.test(right ?? '') && !/'/.test(low) && titledIn(t, i)
      if (right && !asTitle) word = loud ? right.toUpperCase() : /^\p{Lu}/u.test(at.raw) || (at.first && !i) ? capital(right) : right
      else if (first.exact && /\p{Lu}/u.test(first.raw) && one.every((token) => token.raw === first.raw)) { if (!loud || /\p{Ll}\p{Lu}/u.test(first.raw)) word = first.raw }
      else if (one.every((token) => token.low === fold(word)) && one.every((token) => token.raw.toLowerCase() !== word.toLowerCase()) && new Set(one.map((token) => token.raw.toLowerCase())).size === 1 && /\P{ASCII}/u.test(first.raw)) {
        // Dvořák, never Dvorak. A mark the model gave (José for "jose") stays
        word = cased(word, first.raw.toLowerCase())
      }
      if (first.name && !first.exact && !loud && /^\p{Ll}/u.test(word) && /^\p{Ll}/u.test(first.raw)) kept.push(first)
    }
    if (!loud && english && stressed(word, fold(word), shouted, said) && theirs.length && theirs.every(({ token }) => token.raw === at.raw && !token.name && !token.exact)) word = at.first ? capital(word.toLowerCase()) : word.toLowerCase()
    if (/^Rsvp$/.test(word)) word = 'RSVP'
    // a line begins with a capital when its first word is an ordinary one
    if (english && at.first && /^\p{Ll}/u.test(word) && COMMON.has(fold(word)) && !(theirs.length && theirs.every(({ token }) => token.name || token.exact)) && !nameHere(t, i, said, by)) word = word === 'rsvp' ? 'RSVP' : capital(word)
    out += source.slice(from, at.at) + word
    from = at.end
  })
  out += source.slice(from)
  // what has two readings stands on a line of its own
  for (const doubt of doubts) {
    const at = out.toLowerCase().indexOf(doubt.toLowerCase())
    if (at < 0) continue
    const before = out.slice(0, at).replace(/\s*[,;–—-]\s*$/u, '\n'), rest = out.slice(at + doubt.length)
    out = before + out.slice(at, at + doubt.length) + rest.replace(/^\s*[,;–—]\s*|^\s+-\s+/u, '\n')
  }
  return { text: curly ? out.replace(/(?<=[\p{L}])'(?=\p{L}|\s|$)/gu, '’') : out, kept: phrases(kept, said), fine, asTyped, righted }
}
/** Whether a line opens with a name they typed small: "the alder room" after "called". */
const nameHere = (t, i, said, by) => (by.get(t[i].low) ?? []).some(({ token, k }) => token.name && /^\p{Ll}/u.test(token.raw) && token.low === t[i].low && (!said[k + 1]?.name || said[k + 1].low === t[i + 1]?.low))
/** Words that stood side by side, as one: tilde books. */
function phrases(kept, said) {
  const out = []
  for (const token of kept) {
    const last = out.at(-1)
    if (last && said.indexOf(token) === said.indexOf(last.at(-1)) + 1) last.push(token)
    else out.push([token])
  }
  return out.filter((list) => list.some(({ low }) => !COMMON.has(low))).map((list) => list.map(({ raw }) => raw).join(' '))
}

// where a first name is somebody ("bottomless joe 3" is coffee, "max 20 people" a number)
const BEFORE_NAME = set('for and with by from to dear meet miss mr mrs ms dr mom mum dad mother father sister brother son daughter wife husband friend cousin aunt uncle grandma grandpa nephew niece baby coach chef dj teacher neighbor called named')
/** Names they typed small that a page prints small too, for the reply to say ("ana and luis"). texts: the page's words as they are read. */
export function keptSmall(texts, design) {
  const { tokens: said, english } = readRequest(design), page = texts.flatMap((text) => straight(text).match(WORD) ?? [])
  const isFirst = (token) => Boolean(token) && FIRST_NAMES.has(token.low.replace(/'s$/, ''))
  const person = said.map((token, i) => Boolean(token.name) || english && isFirst(token) && (/'s$/.test(token.low) || BEFORE_NAME.has(said[i - 1]?.low) || said[i + 1]?.low === 'and' && isFirst(said[i + 2])))
  // ("ana and marrta": who stands beside a name is one too)
  said.forEach(({ low }, i) => { if (english && !person[i] && !ORDINARY.has(low) && !OPENS.has(low) && /^\p{L}{3,}$/u.test(low) && ((said[i - 1]?.low === 'and' && person[i - 2]) || (said[i + 1]?.low === 'and' && person[i + 2]))) person[i] = true })
  const small = said.filter(({ raw, exact, low }, i) => person[i] && !exact && raw.length > 1 && /^\p{Ll}/u.test(raw) && page.includes(raw) && !page.some((word) => word !== raw && fold(word) === low))
  return [...new Set(phrases(small, said))]
}

const CLOCK = /(?<![\d:.])(\d{1,2}(?::\d\d)?)(\s?)(a\.m\.|p\.m\.|am|pm)(?![\p{L}])/giu
/** Every "5pm", "6 PM" and "7 p.m." of a page written the way they typed theirs, or the first one on it. Never their exact words. */
export function sameClock(texts, design) {
  const exact = (text) => design.quoted?.some((words) => tight(text).includes(tight(words)) && /\d/.test(words))
  const styles = (list) => [...new Set(list.flatMap((text) => [...String(text).matchAll(CLOCK)].map(([, , gap, half]) => JSON.stringify([gap ? ' ' : '', /\./.test(half), half === half.toUpperCase()]))))]
  const on = styles(texts)
  if (on.length < 2) return texts
  const typed = styles([design.words]), [gap, dots, upper] = JSON.parse(typed.length === 1 ? typed[0] : on[0])
  return texts.map((text) => (exact(text) ? text : text.replace(CLOCK, (all, hour, _gap, half) => { const letter = half[0].toLowerCase(), word = dots ? `${letter}.m.` : `${letter}m`; return `${hour}${gap}${upper ? word.toUpperCase() : word}` })))
}

// first names people slip in, beside the common ones; and words and rarer names that only look like such a slip
const HARD_NAMES = ['siobhan', 'niamh', 'saoirse', 'sinead', 'aoife', 'ciara']
const NO_SLIP = set('barbra bret carlo carline charleen christian ernst garth jeffery kirstin kristian lelia lias maire mian nael petre sharn shelly stanly tory amla anan anay billa bard brain brat dense dian gray great irian lean leno lima loir macro martian micheal miek moan')
/** Whether a name is nearly a common one, as fingers slip: two letters turned round, a vowel lost, a letter twice. Another vowel or ending is another name: Norah, Kristyn. */
function slippedName(word) {
  if (word.length < 4 || !/^[a-z]+$/.test(word) || FIRST_NAMES.has(word) || HARD_NAMES.includes(word) || NO_SLIP.has(word) || ORDINARY.has(word) || OPENS.has(word)) return false
  const is = (name) => FIRST_NAMES.has(name) || HARD_NAMES.includes(name)
  for (let i = 1; i < word.length; i += 1) {
    if (i < word.length - 1 && word[i] !== word[i + 1] && is(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2))) return true
    if (word.length > 4 && !/[aeiou]/.test(word[i - 1] + word[i]) && [...'aeiou'].some((vowel) => is(word.slice(0, i) + vowel + word.slice(i)))) return true
    if (word.length > 4 && word[i] === word[i - 1] && /[^aeiou]/.test(word[i]) && /[^aeiouyh]/.test(word[i + 1] ?? 'a') && is(word.slice(0, i) + word.slice(i + 1))) return true
  }
  return false
}
/** The names of theirs that look like a slip, as they typed them: with a capital, or after "for", "with", "call" and the like. */
const slippedNames = (design) => { const { tokens } = readRequest(design); return tokens.filter((token, i) => !token.link && !token.right && (/^\p{Lu}\p{Ll}/u.test(token.raw) || token.name || BY_NAME.has(tokens[i - 1]?.low) || tokens[i - 1]?.low === 'call') && slippedName(token.low)).map(({ raw }) => raw) }

/** Whether the reply may still say of a name that it was kept: once, so not of a name they wrote twice, one said before or on their slate, and not with "three more". */
const unsaid = (design) => {
  const words = (text) => (straight(String(text ?? '')).match(WORD) ?? []).map(fold), now = words(design.words), before = new Set(words(design.known))
  return (name) => !design.again && !design.another && !before.has(fold(name)) && now.filter((word) => word === fold(name)).length < 2
}

const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
/** "I kept ana and luis small, as you typed them." */
export const smallTold = (names) => `I kept ${listed(names.slice(0, 2))} small, as you typed ${names.length > 1 ? 'them' : 'it'}.`
/** What the reply says of the spelling: one short sentence, or two. kept: names left small, as putRight gave them. */
export function spellingTold(texts, design, kept = [], { asTyped = [], righted = [] } = {}) {
  const typed = new Set(readRequest(design).tokens.map(({ raw }) => raw)), low = new Set([...typed].map(fold))
  const page = texts.flatMap((text) => straight(text).match(WORD) ?? [])
  const put = []
  for (const { right } of readRequest(design).tokens) {
    if (!right || right === 'I' || put.includes(right)) continue
    const parts = right.split(' ')
    if (parts.every((part) => page.some((word) => fold(word) === fold(part))) && !typed.has(right)) { put.push(right); continue }
    // "jan" that the page writes in full, or the other way round
    const names = [DAYS, MONTHS].find((list) => list.some((name) => name.startsWith(fold(right)))) ?? [], full = names.find((name) => name.startsWith(fold(right)))
    const on = full && page.find((word) => /^\p{Lu}/u.test(word) && fold(word).length > 2 && full.startsWith(fold(word).replace(/s$/, '')))
    if (on && !typed.has(on) && !put.includes(on)) put.push(capital(fold(on)))
  }
  // and the ones the page writes in full: until, birthday
  for (const { low: word } of readRequest(design).tokens) for (const full of IN_FULL[word] ?? []) { const on = page.find((one) => fold(one) === full); if (on && !low.has(full) && !put.some((one) => fold(one) === full) && !['thank', 'you', 'thanks', 'and', 'with', 'are'].includes(full)) put.push(on.toLowerCase() === 'christmas' ? 'Christmas' : on.toLowerCase()) }
  const small = [...new Set([...kept, ...keptSmall(texts, design)])].filter((word) => word.length > 1), page_ = new Set(page.map(fold)), sure = righted.filter((one) => one.sure && page_.has(fold(one.wrote)) && !put.some((word) => fold(word) === fold(one.wrote)))
  for (const { wrote } of sure) if (!put.includes(wrote.toLowerCase())) put.push(wrote.toLowerCase())
  const open = righted.filter((one, i) => !one.sure && page_.has(fold(one.wrote)) && righted.findIndex(({ typed: other }) => other === one.typed) === i).slice(0, 3), own = [...new Set([...asTyped, ...slippedNames(design)])].filter((word) => page_.has(fold(word))).filter(unsaid(design)).slice(0, 3).map((word) => `“${word}”`)
  return [
    put.length ? `I wrote ${listed(put.length > 4 ? [...put.slice(0, 3), `${put.length - 3} more spellings`] : put)}.` : '',
    small.length && readRequest(design).english ? smallTold(small) : '',
    open.length ? `I wrote ${listed(open.map((one) => `“${one.wrote}” where you typed “${one.typed}”`))}${own.length ? `, and kept ${listed(own)} as you typed ${own.length > 1 ? 'them' : 'it'}` : ''}.` : own.length ? `I kept ${listed(own)} as you typed ${own.length > 1 ? 'them' : 'it'}.` : '',
  ].filter(Boolean).join(' ')
}
