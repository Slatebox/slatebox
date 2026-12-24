// What a person said, sorted into the parts a finished design needs (library-designs/kit.mjs `part`): who, the day, the time,
// the place, who to reply to, and everything else they want on it. By rule, in the page and on the server alike, as they type.
// A part it cannot find is left out, never guessed: the design then goes without it, and Slatebox says what is missing
// (starters.mjs toldOf). scripts/make-starters.test.mjs holds the sentences.
import { dayIn, tongueOf } from './read.mjs'

const NUMBER = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|\\d{1,2}(?:[:.]\\d{2})?)'
const CLOCK = `(?:(?:half past|quarter past|quarter to|about) )?${NUMBER}(?: ?(?:[ap]\\.?m\\.?(?!\\p{L})|o['’]clock))?(?: (?:in the (?:morning|afternoon|evening)|at night))?`
const RANGE = new RegExp(`(?<![\\p{L}\\d])(?:from )?${CLOCK} ?(?:to|until|till|-|–) ?(?:about |late(?!\\p{L})|${CLOCK})(?![\\p{L}\\d])`, 'giu')
const AT = new RegExp(`(?<!\\p{L})(?:at|from|starts at|starting at) (${CLOCK})(?![\\p{L}\\d]|[- ]?(?:x|by) )`, 'giu')
const BARE = /(?<![\p{L}\d])\d{1,2}(?:[:.]\d{2})? ?[ap]\.?m\.?(?!\p{L})/giu
const REPLY = /(?<!\p{L})(?:rsvp|reply|say yes|let (?:me|us) know|answer (?:to|by)|apply|sign up|register|book (?:at|by|with))(?!\p{L})[^.;\n]*(?:\.(?=\p{L})[^.;\n]*)*/iu
const EMAIL = /[^\s,;:<>()]+@[^\s,;<>()]+\.[a-z]{2,}/i
const PHONE = /(?<![\d/])(?:\+?\d{1,2}[ .-]?)?(?:\(?\d{3}\)?[ .-]?)?\d{3}[ .-]\d{4}(?!\d)/
const SITE = /(?<![\p{L}\d@.-])(?:https?:\/\/)?(?:[a-z\d-]+\.)+(?:com|org|net|shop|co|io|studio|art|cafe|de|es|fr|uk|us|edu)(?:\/[^\s,;]*)?(?![\p{L}\d-])/iu
const CALL = new RegExp(`(?<!\\p{L})(?:please )?(?:call|text|email|ring|phone|contact|write to|visit)(?: (?:me|us|\\p{Lu}\\p{L}+))?(?: (?:at|on))?:? *(?:${PHONE.source}|${EMAIL.source}|${SITE.source})`, 'iu')
const tidy = (words) => String(words ?? '').replace(/[^\S\n]+/g, ' ').replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '').replace(/\.$/, '')
const capital = (words) => words.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
const flat = (words) => String(words).toLowerCase().replace(/[’']/g, '')

// ---- names -----------------------------------------------------------------------------------------------------------------
const PIECE = "\\p{Lu}(?:[\\p{L}-]|['’](?!s(?!\\p{L})))*\\.?"
const NAME = `(?:(?:Mr|Mrs|Ms|Dr|Prof|St)\\.? )?${PIECE}(?: (?:(?:of|de|del|la|van|von|der|den|bin|al|&) )*${PIECE}){0,4}`
const FIRMS = `(?:The )?${NAME}(?: (?:&|and) ${NAME})?`
// words with a capital that are nobody's name: a sentence starts with one, or a day, or what the page is
const NOBODY = new Set('a an the we our my i it its he she they this that you your join come please save help open grand free happy merry baby bridal birthday wedding engagement anniversary party dinner supper lunch brunch lost found missing wanted hiring now new back spring summer fall autumn winter christmas halloween easter thanksgiving yoga bake yard garage book film space parent school quarterly annual weekly monthly welcome thank thanks congratulations congrats dear get sorry reply rsvp call black bring no all live love every everyone celebrate celebrating celebration photographer dentist housewarming retirement graduation tutoring math piano guitar music dance art open today tonight tomorrow with and for year years eve valentine valentines mothers fathers hochzeit boda mariage matrimonio einladung invitación me us'.split(' '))
/** A name as they wrote it, without a capital that only starts the sentence, or null. */
function nameIn(words) {
  let said = tidy(words)
  while (said && (NOBODY.has(flat(said.split(' ')[0])) || /^(?:of|de|del|la|van|von|der|den|bin|al|&) /u.test(said)) && !/^The \p{Lu}/u.test(said)) said = tidy(said.split(' ').slice(1).join(' '))
  if (!/^(?:The )?\p{Lu}/u.test(said)) return null
  const bits = said.split(' ')
  while (bits.length > 1 && NOBODY.has(flat(bits.at(-1)))) bits.pop()
  return bits.join(' ').replace(/ (?:and|&|of|de)$/u, '') || null
}
const RELATIVE = '(?:my|our)(?: (?!own|new|big|open)\\p{Ll}+){1,2}'
const PERSON = `(?:${RELATIVE} )?(${NAME})|(${RELATIVE})`
const personOf = (match) => (match ? nameIn(match[1]) ?? (match[2] ? capital(tidy(match[2])) : null) : null)

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth']
const COUNTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen']
const TENS = { sixteenth: 'sixteen', eighteenth: 'eighteen', twentieth: 'twenty', 'twenty-first': 'twenty-one', thirtieth: 'thirty', fortieth: 'forty', fiftieth: 'fifty', sixtieth: 'sixty', seventieth: 'seventy', eightieth: 'eighty', ninetieth: 'ninety' }
const AGES = [...COUNTS, ...Object.values(TENS)].sort((a, b) => b.length - a.length).join('|')
const AGE = `(?:\\d{1,3}(?!\\d|[:.]\\d|\\s*(?:[ap]\\.?m|%|x))|(?:${AGES})(?!\\p{L}))`
const TURNS = new RegExp(`(?:(?:is |are |will be )?(?:turning|turns)|is) (${AGE})`, 'iu')
function ageIn(text) {
  const plain = new RegExp(`(?<!\\p{L})(?:(?:turning|turns) (${AGE})|(?:is|will be) (${AGE})(?=\\s*(?:years?(?: old)?(?!\\p{L})|$|[,.!;\\n]|on )))`, 'iu').exec(text)
  if (plain) return plain[1] ?? plain[2]
  const number = /(?<!\d)(\d{1,3})(?:st|nd|rd|th)(?= (?:birthday|bday))/i.exec(text)?.[1]
  if (number) return number
  const ordinal = /(?<!\p{L})([a-z]+(?:-[a-z]+)?)(?= birthday)/iu.exec(text)?.[1]?.toLowerCase()
  return ORDINALS.includes(ordinal) ? COUNTS[ORDINALS.indexOf(ordinal)] : TENS[ordinal] ?? null
}

// ---- what it is for --------------------------------------------------------------------------------------------------------
const word = (words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu')
/**
 * What a page is for, so the designs made for it come first. 'memorial' and 'other' have none of their own here: a page that is
 * neither a wedding nor a birthday is never given one's picture (starters.mjs shows it designs made of their own words).
 */
export const OCCASIONS = Object.freeze({
  memorial: word('memorial|funeral|celebration of (?:life|the life)|in (?:loving )?memory|remembering|remembrance|condolences?|sorry for your loss|passed away|rest in peace|scattering|obituary|vigil'),
  other: word('retire(?:s|d|ment)?|retiring|anniversary|graduat(?:es?|ed|ing|ion)|housewarming|house warming|engagement|engaged|bridal shower|bachelor(?:ette)?|christening|baptism|(?:bar|bat|b[’\']nai) mitzvah|quincea[nñ]era|reunion|farewell|goodbye|going away|christmas|holiday|halloween|thanksgiving|easter|hanukkah|chanukah|diwali|eid|new year(?:[’\']?s)?|book club|baby[’\']?s first|gender reveal'),
  wedding: word('weddings?|marry|marries|married|marrying|marriage|getting hitched|save the dates?|bride|groom|hochzeit|heiraten|boda|casamos|mariage|marions|matrimonio|casamento|bruiloft'),
  shower: word('baby shower|baby sprinkle|shower for'),
  birthday: new RegExp(`(?<!\\p{L})(?:birthday|bday|(?:turning|turns) ${AGE}|geburtstag|cumpleaños|anniversaire|compleanno|aniversário|verjaardag)(?!\\p{L})`, 'iu'),
  hiring: word('hiring|hire|help wanted|apprentice|job opening|we need an?|join our team'),
  open: word('open (?:day|house|studio|doors)|grand opening'),
  school: word('space night|star(?:gazing| party|s)|planets?|planetarium|telescopes?|astronomy|solar system|outer space|night sky'),
  dinner: word('dinner|supper|potluck'),
})
export function occasionIn(text) {
  return Object.keys(OCCASIONS).find((id) => OCCASIONS[id].test(text)) ?? null
}

const MARK = '\u0001' // where a day, a time or an address was: what was before it and after it are two things
// ---- what is asked for, taken off the front --------------------------------------------------------------------------------
const ASKS = /^\s*(?:(?:please|hi|hello|can you|could you|make|create|design|draw|print|build|write|we need|i need|i want|i['’]d like|we want|we['’]d like|let['’]s make)(?!\p{L})[\s,]*)*(?:(?:me|us)(?!\p{L}) *)?/iu
const LEAD = /^\s*(?:(?:please|hi|hello|can you|could you|make|create|design|draw|print|build|write|we need|i need|i want|i['’]d like|we want|we['’]d like|let['’]s make)(?!\p{L})[\s,]*)*(?:(?:me|us)(?!\p{L}) *)?(?:(?:an?|the|some|one|our|my)(?!\p{L}) *(?=(?:[\p{L}\d'’-]+ ){0,5}?(?:invit|save the|flyer|flier|poster|card|menu|leaflet|handout|sign|logo|post|stor|announce|ad(?!\p{L})|plakat|affiche|einladung|faire)))?/iu
const KIND = /^((?:[\p{L}\d'’&-]+ ){0,5}?)((?:invitations?|invitaci[oó]n|invites?|einladung|faire-part|convite|invito|uitnodiging|save the dates?|announcements?|flyers?|fliers?|leaflets?|handouts?|posters?|plakat|affiche|business cards?|visiting cards?|cards?|menus?|speisekarte|price lists?|signs?|logos?|posts?|stor(?:y|ies)|ads?)(?!\p{L}))[,:.]?\s*/iu
const JOIN = /^(?:(?:for|of|about|to|saying|that says|which says|zur?|zum|de|del|para|pour|per|voor|für)(?!\p{L})\s*)+/iu
// how it should look or where it goes, not what it says
const LOOKS = /(?<!\p{L})(?:a[3-6]|letter|small|large|big|tall|wide|square|printed?|printable|simple|nice|beautiful|pretty|cute|fun|elegant|modern|new|quick|instagram|facebook|linkedin|social(?: media)?|wall|folded|greeting|\d+|x|by|inch(?:es)?|in|cm|mm|an?|the|our|my|double-sided)(?!\p{L})/giu
/** "a yard sale flyer Saturday 9 to 2" → { what: "yard sale", rest: "Saturday 9 to 2" }. */
function unasked(text, card = false) {
  const led = text.replace(LEAD, ''), match = KIND.exec(led), after = match ? led.slice(match[0].length) : ''
  // "Story time at the library", "Post office picnic": the word is part of what it says
  if (!match || !(!after || /[,:.]\s*$/.test(match[0]) || JOIN.test(after) || /^(?:\u0001|\p{Lu}|\d|we |i |at |in |on |from |with |by |that |my |our )/u.test(after))) return { what: '', rest: text.replace(ASKS, '') }
  const what = /^(?:save the|announce)/i.test(match[2]) ? tidy(`${match[1].replace(LOOKS, ' ')} ${/^save/i.test(match[2]) ? 'save the date' : ''}`) : tidy(match[1].replace(LOOKS, ' '))
  // ("Lost dog flyer, brown, answers to Biscuit": what the flyer is of is the first thing they said)
  if (what && !card && (!after || /[,:.]\s*$/.test(match[0]) || after.startsWith(MARK))) return { what: '', rest: `${what}, ${after}` }
  return { what, rest: after.replace(JOIN, '') }
}

// ---- where it is -----------------------------------------------------------------------------------------------------------
const PLACE_NOUN = 'Church|Chapel|Cathedral|Temple|Synagogue|Mosque|Hall|House|Barn|Park|School|Studios?|Room(?: \\w+)?|Hotel|Gardens?|Farm|Library|Cent(?:er|re)|Club|Museum|Gallery|Beach|Inn|Restaurant|Caf[eé]|Bar|Pub|Theat(?:er|re)|Vineyard|Winery|Mill|Yard|Court|Square|Pier|Lodge|Ranch|Estate|Orchard|Market|Shop|Store|Gym|Pool|Lake|Island|Bridge|Plaza|Building|Office|Kitchen|Bakery|Street|Road|Lane|Avenue|Ave|St|Rd|Hill|Row|Drive|Way|Place'
const NAMED_PLACE = new RegExp(`^(?:(?:The|St\\.?|Saint) )?(?:(?:\\p{Lu}|\\d)[\\p{L}\\d'’.-]* |of |the |de |la |& |and )*(?:${PLACE_NOUN})(?: \\d+[A-Z]?)?$`, 'u')
const HOME = /^(?:our|my|the|his|her|their) (?:(?:back|front|old|new|big|usual|town|village|community|city|school|church) ?){0,2}(?:house|home|place|garden|yard|office|gym|park|library|school|church|beach|farm|barn|orchard|lake|hall|flat|apartment|studio|shop|caf[eé]|cafeteria|classroom|pool|roof(?:top)?|terrace|square|field)$/iu
const ADDRESS = /^\d{1,5}[a-z]? \p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*)*(?: \d+)?$/u
const NOT_PLACE = /^(?:(?:the|a|an|my|our) )?(?:morning|afternoon|evening|night|front|back|style|color|colors|mood|same|blue|green|red|pink|black|white|gold|english|spanish|french|german|size|row|hurry|way|house style|door|\d+(?:st|nd|rd|th)?)(?!\p{L}|['’])/iu
const TOWN = /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}(?: \d{5})?$/u
const PREP = /^(?:in|at|on|near|by|under|behind|inside|outside|am|auf|en|em|à|au|chez|im)\s+(?=\S)/iu
/** Where a clause of its own is: "in the orchard", "St Mary's Church", "12 Mill Lane", or null. */
function whereIs(clause) {
  if (ADDRESS.test(clause)) return { address: clause }
  const bare = tidy(clause.replace(PREP, ''))
  if (ADDRESS.test(bare)) return { address: bare }
  if (!bare || bare.length > 60 || NOT_PLACE.test(bare)) return null
  if (bare !== tidy(clause)) return /^(?:(?:the|our|my|a|an|his|her|their|la|el|le|los|las|les|der|den|dem|die|nuestra|notre)(?!\p{L})|\p{Lu}|\d)/u.test(bare) || new RegExp(`(?<!\\p{L})(?:${PLACE_NOUN})$`, 'iu').test(bare) ? { name: capital(bare) } : null
  return NAMED_PLACE.test(clause) || HOME.test(clause) ? { name: capital(clause) } : null
}
/** The place at the end of what it is: "open day at Alder & Finch" → ["open day", "Alder & Finch"], or null. */
function placeAtEnd(head) {
  for (const { 0: prep, index } of [...head.matchAll(/ (?:at|in|on|near) (?=(?:the|our|my|\p{Lu}|\d|(?:\p{Ll}+ ){1,2}(?:barn|church|hall|house|park|school|studio|farm|beach|hotel|club|library|gym)$))/gu)].reverse()) {
    const place = tidy(head.slice(index + prep.length))
    if (!NOT_PLACE.test(place) && place.length <= 60 && (prep !== ' on ' || new RegExp(`(?:${PLACE_NOUN}|farm|roof|beach|pier|lake|square)$`, 'u').test(place)) && !/ (?:is|are|has|have|will|needs?) /u.test(place)) return [tidy(head.slice(0, index)), place]
  }
  return null
}

// ---- the clauses ------------------------------------------------------------------------------------------------------------
// a dot ends a sentence, but not after "St", "Dr", an initial, or inside a number
const CLAUSES = /\s*(?:[,;:\n\u0001]|(?<!(?<!\p{L})(?:St|Dr|Mr|Mrs|Ms|Jr|Sr|Prof|No|Ave|Rd|vs|\p{Lu}))\.(?=\s|$)|[!?](?=\s|$))\s*/u
const clausesOf = (words) => words.split(CLAUSES).map((clause) => tidy(clause).replace(/^(?:and|but|also|plus)\s+(?=\S)/iu, '')).filter(Boolean)
const spanOut = (words, said) => (said ? words.replace(said, ` ${MARK} `) : words)
// ("at 44 Alder Street", "at 24 x 36": no time)
const PROGRAM = new RegExp(`(?<!\\p{L})(?:the )?(?:doors?|ceremony|reception|show|music|drinks|dinner|lunch|kick-?off|games)(?: opens?| starts?| begins?)? (?:at|from) ${CLOCK}(?:,? (?:and )?(?:the )?\\p{Ll}+(?: \\p{Ll}+)? (?:at |from )?${CLOCK})+(?![\\p{L}\\d])`, 'iu')
const timeIn = (words) => PROGRAM.exec(words)?.[0] ?? [RANGE, AT, BARE].map((pattern) => [...words.matchAll(pattern)].find((match) => {
  const said = match[0], next = words.slice(match.index + said.length)
  if (/(?:grades?|ages?|aged|class(?:es)?|years?|pages?|rooms?|under|over|numbers?|\p{Sc})\s*$/iu.test(words.slice(0, match.index))) return false
  return !(/\d$/.test(said) && /^ (?:\p{Lu}\p{Ll}|\p{Ll}+ (?:st|street|road|lane)(?!\p{L}))/u.test(next)) && !/^\s*(?:people|guests|%|x\s*\d|dollars|years|euros)/iu.test(next) && !/(?:^|\D)(?:1[3-9]|[2-9]\d)$/.test(/\d+$/.exec(said)?.[0] ?? '')
})?.[0]).find(Boolean) ?? null
const PRICED = /^(?:[-•*]\s*)?(.*\p{L}.*?)\s*[-–:.…]*\s+(\p{Sc}?\d{1,4}(?:[.,]\d{1,2})?\s?\p{Sc}?)$/u
const dishOf = (clause) => { const [, name, price] = PRICED.exec(clause) ?? []; return name && name.length <= 60 ? { name: capital(tidy(name)), price: price.trim() } : null }

const GREETS = [[/birthday/i, 'Happy birthday'], [/get well/i, 'Get well soon'], [/thank/i, 'Thank you'], [/congrat|graduat/i, 'Congratulations'], [/christmas/i, 'Merry Christmas'], [/anniversary/i, 'Happy anniversary'], [/valentine/i, 'Happy Valentine’s Day'], [/holiday/i, 'Happy holidays'], [/new year/i, 'Happy New Year'], [/mother['’]?s/i, 'Happy Mother’s Day'], [/father['’]?s/i, 'Happy Father’s Day'], [/sympathy|condolence/i, 'With you in this'], [/welcome/i, 'Welcome']]
const greetingOf = (what) => GREETS.find(([asked]) => asked.test(what))?.[1] ?? null
const SENTENCE = /(?<=[.!?])\s+|\n+/u
/** Words that stand as they were said: the first sentence large, the rest under it. A long first one breaks at its first comma. */
function spoken(words) {
  const [first = '', ...rest] = words.split(SENTENCE).map((line) => line.trim()).filter(Boolean)
  const cut = first.length > 64 ? /^(.{12,64}?)[,:;]\s+(.+)$/su.exec(first) : null
  return [(cut ? cut[1] : first).replace(/\.$/, ''), [...(cut ? [capital(cut[2])] : []), ...rest].join(' ')].map((line) => line.trim())
}
const headline = (words) => {
  const said = tidy(words)
  // "the spring concert" is what it is called without its small first word; "our bakery is hiring" is a sentence
  return capital(/^(?:our|my|the|an?) .*(?<!\p{L})(?:is|are|has|have|needs?|turns|will|opens|starts)(?!\p{L})/u.test(said) || /^(?:my|our) (?:\S+ )?\S+['’]s/u.test(said) || HOME.test(said) ? said : said.replace(/^(?:our|the|[Aa]n?) (?=\S)/u, ''))
}
const GENERIC = /^(?:(?:our|my|the|an?|come to our) )?(?:wedding|wedding day|birthday|birthday party|party|surprise party|dinner|dinner party|baby shower|memorial|funeral|big day|celebration)$/iu

/**
 * text → { parts, occasion, tongue, day, text }. parts: { names, name, host, to, team, school, day, time, place, reply, … }, every
 * reading of who it is for under each name a design may use, with `title` (what the page says largest), `what` ("Yard sale") and
 * `about` (everything they said that is none of the others) for a design made of their own words (your-words.mjs).
 * Two names and nothing else it could be: a wedding. kind: what is being made (list.mjs), when it is known.
 */
export function saidOf(text, now = new Date(), kind = null) {
  const whole = String(text ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').slice(0, 1200)
  const tongue = tongueOf(whole)
  const speaks = kind === 'post' || kind === 'story', isCard = kind === 'card' || (!kind && /(?<!\p{L}|business |visiting )cards?(?!\p{L})/iu.test(whole)), trade = kind === 'business-card' || (!kind && /(?:business|visiting|calling) cards?/iu.test(whole)), eats = kind === 'menu' || (!kind && /(?<!\p{L})menu(?!\p{L})/iu.test(whole))

  // ---- what is written one way only: how to reply, a phone, an address on the web, the day, the time
  let words = whole
  let reply = trade || speaks || isCard ? null : replyIn(words)
  words = spanOut(words, reply)
  const email = EMAIL.exec(words)?.[0] ?? null
  words = spanOut(words, email)
  const phone = PHONE.exec(words)?.[0] ?? null
  words = spanOut(words, phone)
  const site = SITE.exec(words)?.[0] ?? null
  words = spanOut(words, site)
  const day = speaks || isCard || trade ? null : dayIn(words, now)
  if (day && !day.holiday) words = spanOut(words, day.said)
  if (day && (day.iso || day.other)) words = words.replace(/(?<!\p{L})(?:on )?(?:sun|mon|tues|wednes|thurs|fri|satur)day,?\s*(?=\u0001)/giu, ' ')
  const time = speaks || isCard || trade ? null : timeIn(words)
  words = spanOut(words, time).replace(/(?<!\p{L})(?:on|at|by|from|der|am|el|le|um)\s+(?=\u0001)/giu, '').replace(/(?<=\u0001) (?:sharp|onwards|o['’]clock)(?!\p{L})/giu, ' ')
  if (reply && !PHONE.test(reply) && !EMAIL.test(reply) && !SITE.test(reply) && (phone || email || site)) reply = `${reply}, ${phone ?? email ?? site}`

  // ---- what it is, and everything they said about it
  const { what, rest } = unasked(words, isCard)
  const signed = isCard || kind === null ? /(?:^|[\s,.;–-])(?:(?:(?:[Ww]ith )?(?:(?:[Aa]ll )?(?:our|my) )?[Ll]ove,? |[Aa]ll our love,? )(?:from )?|[Ff]rom |[Ss]igned,? )((?:\p{Lu}|the \p{Lu}|all of|your )[^,.;\n]*)\.?\s*$/u.exec(rest) : null
  const from = signed ? tidy(signed[1]) : null
  const said = signed ? rest.slice(0, signed.index) : rest
  const clauses = clausesOf(said), occasion = occasionIn(whole)
  const [first_, ...more_] = clauses
  let head = first_ ?? ''
  const others = more_.filter((clause) => !((day || time) && /^(?:we(?:['’]re| are) )?(?:open|daily|opening hours|hours|when|where|time|date)$/iu.test(clause)))

  // ---- where: a clause of its own first, then the end of what it is
  const places = { name: null, address: null, town: null }, left = []
  let after = false
  for (const clause of others) {
    const later = /^(?:then|afterwards|followed by|after that)(?!\p{L})/iu.test(clause), where = later || eats && PRICED.test(clause) ? null : whereIs(clause)
    if (where?.name && !places.name) { places.name = where.name; after = true }
    else if (where?.address && !places.address) { places.address = where.address; after = true }
    else if (after && !places.town && (TOWN.test(clause) || NAMED_PLACE.test(clause)) && !dishOf(clause)) { places.town = clause; after = false }
    else { left.push(clause); after = false }
  }
  let ended = null
  if (!eats && whereIs(head) && !new RegExp(`^${FIRMS}$`, 'u').test(head)) { const where = whereIs(head); if (!places.name && !places.address) { Object.assign(places, where); head = '' } } else ended = placeAtEnd(head)
  const poss = ended ? new RegExp(`^(${NAME})['’]s?$`, 'u').exec(ended[1])?.[1] ?? null : null
  const isSchool = ended ? /(?:School|Elementary|Academy|College|University|High)$/u.test(ended[1]) : false
  if (ended && !(poss && occasion === 'dinner') && !(isSchool && places.name)) {
    if (/^\d/.test(ended[1])) places.address ??= ended[1]
    else if (!places.name) places.name = ended[1]
    if (places.name === ended[1] || places.address === ended[1]) [head] = ended
  }
  // "The Boathouse" with no word before it: the last thing they said, when it is a name and not who it is for
  if (!places.name && !places.address && !isCard && !eats) {
    const last = left.at(-1)
    if (last && /^(?:[Tt]he \p{Lu}|\p{Lu}[\p{L}'’.-]* \p{Lu})/u.test(last) && last.length <= 40 && !new RegExp(`(?:and|&) ${NAME}$`, 'u').test(last) && !TURNS.test(last) && !(kind && left.length === 1 && GENERIC.test(head))) { places.name = last; left.pop() }
  }
  const [near, far] = places.name && places.address ? [places.name, [places.address, places.town].filter(Boolean).join(', ')] : [places.name ?? places.address, places.town]
  const place = near ? [capital(near), far].filter(Boolean).join('\n') : null

  // ---- who
  const spots = [head, ...left], where = [what, ...spots].join(', ')
  const turning = spots.map((clause) => personOf(new RegExp(`(?:${PERSON}) ${TURNS.source}`, 'u').exec(clause))).find(Boolean) ?? null
  const theirs = personOf(new RegExp(`(?:${PERSON})['’]s? (?:(?:\\p{L}|\\d|-)+ ){0,2}(?:birthday|bday|party|shower|graduation|retirement|housewarming|wedding|bar mitzvah|bat mitzvah|quincea|memorial|funeral)`, 'u').exec(where))
  const pair = tongue?.id === 'other' || occasion === 'hiring' || occasion === 'open' || trade || eats ? null : pairIn(spots, occasion, tongue)
  const four = spots.map((clause) => personOf(new RegExp(`(?<!\\p{L})(?:for|honou?ring|celebrating|remembering|named|called|dear|of|[Tt]hank you,?|[Tt]hanks,?|[Cc]ongratulations,?|[Hh]appy birthday,?|[Dd]ear) (?:${PERSON})(?!\\p{L}|['’]s)`, 'u').exec(clause) ?? null)).find(Boolean) ?? null
  const first = nameIn(new RegExp(`^(${FIRMS})(?=\\s*(?:$|is(?!\\p{L})|are(?!\\p{L})|has(?!\\p{L})|will(?!\\p{L})|for (?!\\p{Lu})))`, 'u').exec(head)?.[1] ?? '')
  const kin = new RegExp(`^${RELATIVE}$`, 'u').test(head) && !HOME.test(head) && !eats && !trade ? capital(head) : null
  const alone = isCard || occasion === 'birthday' || occasion === 'shower' || occasion === 'memorial' ? left.map((clause) => (new RegExp(`^${NAME}$`, 'u').test(clause) ? nameIn(clause) : null)).find(Boolean) ?? null : null
  const two = pair && `${pair[0]} and ${pair[1]}`
  const name = turning ?? (occasion === 'wedding' || (theirs && two?.endsWith(` ${theirs}`)) ? two : theirs) ?? four ?? two ?? first ?? kin ?? alone ?? null
  const host = poss ?? new RegExp(`(?<!\\p{L})(?:at|by|chez) (${NAME})['’]s(?!\\p{L})`, 'u').exec(whole)?.[1] ?? null
  const inside = ended && !poss && !HOME.test(ended[1]) && /^(?:The )?\p{Lu}/u.test(ended[1]) ? ended[1] : null
  const maker = nameIn(new RegExp(`^(${FIRMS})['’]?s? (?:is |are )?(?:now )?(?:hiring|open|grand)`, 'u').exec(head)?.[1] ?? '') ?? inside ?? (/^(?:the|our|my) \p{Ll}/u.test(head) && occasion === 'hiring' ? capital(head.replace(/ (?:is|are) hiring.*$/iu, '')) : null) ?? nameIn(new RegExp(`(?<!\\p{L})(?:for|by|at) (${FIRMS})`, 'u').exec(where)?.[1] ?? '')
  const school = new RegExp(`(${NAME} (?:School|Elementary|Academy|College|University|High))(?!\\p{L})`, 'u').exec(whole)?.[1] ?? null
  const job = occasion === 'hiring' ? tidy(/(?:hiring|hire|wanted:?|looking for|need|needs) ((?:an? |two |three |some )?(?!for|at|in|on)[^,.\n\u0001]+)/iu.exec([head, ...left].join(', '))?.[1] ?? (head && !/hir|wanted/iu.test(head) && !maker ? head : '')).replace(/ (?:at|in|for) .*$/u, '') : ''

  // ---- a menu, a card, a trade
  const priced = eats || (!day && !phone && !isCard && !trade) ? clausesOf(said.replace(/ and (?=\p{L}[^,;\n]* \p{Sc}?\d)/gu, ', ')).map(dishOf) : []
  const named = clausesOf(said)
  let dishes = priced.filter(Boolean)
  if (eats && !dishes.length && left.length > 1) dishes = left.map((clause) => ({ name: capital(clause), price: '' }))
  if (!eats && dishes.length < 2) dishes = []
  const thanks = isCard || kind === null ? /(?<!\p{L})thank/iu.test(whole) : false
  const why = thanks ? tidy(/(?:^|[\s,])(for (?!\p{Lu}|me(?!\p{L})|my|our)[^.\n\u0001]+)/u.exec(said)?.[1] ?? '') : ''
  const greeting = isCard ? greetingOf(what) : null
  const work = trade || (!kind && !dishes.length && !day) ? left.find((clause) => (trade || /^\p{Ll}/u.test(clause)) && clause !== place && !/^(?:on|at|in) /u.test(clause)) ?? null : null
  if (work && trade && !left.includes(work)) left.push(work)

  // ---- what it says largest, and what is left to say
  let title, about
  if (speaks) [title, about] = spoken(capital(rest.replaceAll(MARK, ' ').trim() || what))
  else if (isCard) {
    const for_ = name && /^(?:My|Our) /u.test(name) ? capital(name.split(' ').at(-1)) : name
    ;[title, about] = greeting ? [for_ ? `${greeting}, ${for_}` : greeting, ''] : spoken(capital(tidy(said.replaceAll(MARK, ' ')) || what))
  } else {
    const used = new Set([dishes.length ? null : work])
    let top = /^(?:me|us|yes|no|ok|you)$/iu.test(head) ? '' : headline(head) || headline(what)
    if (occasion === 'hiring' && maker && !/hiring|wanted/iu.test(top)) top = `${maker} is hiring`
    if (pair && flat(top) === flat(pair.join(' and '))) top = pair.join(tongue ? ` ${tongue.and} ` : ' and ')
    // "our wedding, Sam and Alex": who it is says more than what it is
    const who = spots.slice(1).find((clause) => pair && clause.includes(pair[0]) || turning && clause.includes(turning) || name && tidy(clause) === name)
    if (who && GENERIC.test(head)) { top = capital(who); used.add(who) }
    if (/^me and /iu.test(top) && what) top = headline(what)
    if (GENERIC.test(top) && !left.length) top = ''
    title = top
    const kicker = used.size > 1 && GENERIC.test(head) ? headline(head) : ''
    about = left.filter((clause) => !used.has(clause) && !(dishes.length && (dishOf(clause) || dishes.some((dish) => dish.name === capital(clause))))).map(capital)
    if (eats && dishes.length && named.length && !dishOf(named[0])) title = capital(tidy(head || what || named[0]))
    if (kicker) places.kicker = kicker
    about = about.join('. ')
  }
  const kicker = places.kicker ?? (what && headline(what) !== title ? headline(what) : '')
  if (/^[^.]*\p{L}[^.]*\. ./u.test(about ?? '') && !/[.!?]$/.test(about)) about += '.'

  const on = day ? (day.other ? day.line.replace(/^\w+, /, '') : tongue ? tidy(day.said) : day.line) : null
  const at = time && tidy(time).replace(/^from /i, '')
  const team = occasion === 'hiring' ? (maker ? `${maker} is hiring` : /(?<!\p{L})we(?:['’]re| are)?(?!\p{L})/iu.test(whole) ? 'We are hiring' : null) : maker ?? name
  const facts = {
    names: pair ? [...pair, ...(tongue ? [tongue.and] : [])] : null, name: eats || kind === 'menu' ? title : name, age: ageIn(where), host: host ? `${host}’s` : name && `${name}’s`, to: name, from, sign: from && /love/i.test(signed[0]) ? `Love, ${from}` : null,
    team, school, jobs: job && !/^(?:now|soon|people)$/iu.test(job) ? capital(job) : null,
    day: on, time: at, hours: [on, at].filter(Boolean).join(', '), place: trade ? [place, phone ? email ?? site : phone || email ? site : null].filter(Boolean).join('\n') : place,
    reply: reply ? capital(tidy(reply)) : !trade && !isCard && !speaks && (phone || email || site) ? `${kind === 'invitation' || !kind ? 'Reply to ' : ''}${phone ?? email ?? site}` : null, phone: trade ? phone ?? email ?? site : phone, work, why: why && `${capital(why)}.`,
    number: /(?<!\d)(\d{1,5}) \p{Lu}/u.exec(place ?? '')?.[1] ?? null, dishes: dishes.length ? dishes : null,
    title: title || null, what: kicker || null, about: about || null,
  }
  return {
    parts: Object.fromEntries(Object.entries(facts).filter(([, value]) => value)), tongue, day, text: whole,
    occasion: occasion ?? (pair && !isCard && !speaks && (!kind || kind === 'invitation') && (!head || pair.every((one) => head.includes(one) || left.some((clause) => clause.includes(one)))) && !/['’]s? \p{L}/u.test(head) ? 'wedding' : null),
  }
}

/** How to reply, as they said it: up to the end of the sentence, or to a comma after which another thing is said. */
function replyIn(words) {
  const found = REPLY.exec(words)?.[0] ?? CALL.exec(words)?.[0] ?? null
  if (!found) return null
  const [first, ...rest] = found.split(',')
  let said = first
  for (const more of rest) { if (!/^\s*(?:by|before|to|at|or|call|text|email|on|\+?\d|[^\s,]+@|no later)(?!\p{Ll}*ing)/iu.test(more)) break; said += `,${more}` }
  return said.trim()
}
const LOWER = /(?:^|(?<!\p{L})(?:for|of|between) )((?!me|my|our|us|the|a|an)[\p{L}'’-]{2,}) (?:and|&) ((?!me|my|our|us|the|a|an)[\p{L}'’-]{2,})(?!\p{L})/iu
/** The two it is for: "Wren and Otis", "the wedding of Priya Shah to Tom Lee", "Anna und Ben". */
function pairIn(clauses, occasion, tongue) {
  const and = tongue ? 'and|\\+|&|y|und|et|e|en|и' : 'and|\\+|&'
  for (const clause of clauses) {
    const match = new RegExp(`(${NAME}) (?:${and}) (${NAME})`, 'u').exec(clause) ?? (occasion === 'wedding' ? new RegExp(`(${NAME}) (?:to|is marrying|marries|weds|will marry) (${NAME})`, 'u').exec(clause) : null)
    // (a name never holds the "&" between the two)
    const [one, other] = match ? (/ & /.test(match[1]) ? match[1].split(' & ').slice(0, 2) : [match[1], match[2]]).map((one_) => nameIn(one_)) : []
    if (one && other) return [one, other]
  }
  const match = occasion === 'wedding' ? LOWER.exec(clauses.join(', ')) : null
  return match ? [capital(match[1]), capital(match[2])] : null
}
