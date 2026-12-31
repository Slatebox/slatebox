// What a person said, sorted into the parts a finished design needs (library-designs/kit.mjs `part`): who, the day, the time,
// the place, who to reply to, and everything else they want on it. By rule, in the page and on the server alike, as they type.
//
// The rule that decides every case: what is printed is what they said. So a sentence is read in one order only:
//   1. what is certain is cut out whole, with its exact place (facts.mjs): a time, a day, a phone, "Ms.", a price;
//   2. what is left is parted at its own marks, and a piece is a day, a time, a place or a reply only when it is nothing else;
//   3. every piece that is none of these stands on the page as a line of its own, in their words ("Dancing from 8 to 11 pm").
// Nothing is moved from one piece to another, and who a design is for is only read from words that say so. A part it cannot find
// is left out, never guessed: Slatebox says what is missing (starters.mjs toldOf). scripts/make-corpus.test.mjs holds it to that.
import { FACT, cleaned, factsIn, piecesOf, signs } from './facts.mjs'
import { kindFirst, tongueOf } from './read.mjs'
import { cardOfResume } from './resume-card.mjs'
import { heldBack, unheld } from '../design/held-back.mjs'

const [D, T, P, WEB, STREET, PRICE] = [signs('day'), signs('time'), signs('phone'), signs('email', 'site'), signs('street'), signs('price')]
const CONTACT = signs('phone', 'email', 'site')
const re = (source, flags = 'iu') => new RegExp(source, flags)
const word = (words) => re(`(?<!\\p{L})(?:${words})(?!\\p{L})`)
const tidy = (words) => String(words ?? '').replace(/[^\S\n]+/g, ' ').replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '').replace(/(?<!\b\p{L}|[ap]\.m|St|Ave|Rd|Jr|Sr|Inc|Co|Ltd|etc)\.$/iu, '')
// (an address on the web is never written another way)
const capital = (words) => (/^\S*(?:@|\p{L}\.\p{L}{2}|\/)/u.test(words) ? words : words.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()))
const flat = (words) => String(words).toLowerCase().replace(/[’']/g, '')

// ---- names -----------------------------------------------------------------------------------------------------------------
const PIECE = "\\p{Lu}(?:[\\p{L}-]|['’](?!s(?!\\p{L}))){0,30}(?:\\.(?=\\s|,|$))?"
const LINK = '(?:(?:of|de|del|la|van|von|der|den|bin|al|da|dos|di|el) )?'
const NAME = `(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev)\\.? (?:and|&) (?=(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev)\\.? ))?(?:(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|St)\\.? )?${PIECE}(?: ${LINK}${PIECE}){0,4}`
const FIRMS = `(?:The )?${PIECE}(?: (?:(?:&|and) )?${LINK}${PIECE}){0,5}`
// words with a capital that are nobody's name: a sentence starts with one, or a day, or what the page is (June, May, April, Summer
// and Eve are people too, and a month in a date has been cut out before)
const NOBODY = new Set('to from tell ask see meet a an the we our my i it its he she they this that you your join come please save help open grand free happy merry baby bridal birthday wedding engagement anniversary party dinner supper lunch brunch lost found missing wanted hiring now new back spring fall winter christmas halloween easter thanksgiving yoga bake yard garage book film space parent school quarterly annual weekly monthly welcome thank thanks congratulations congrats dear get sorry reply rsvp call black white cocktail bring no all live love every everyone celebrate celebrating celebration photographer dentist housewarming retirement graduation tutoring math piano guitar music dance art today tonight tomorrow with and for year years valentine valentines mothers fathers hochzeit boda mariage matrimonio einladung invitación me us room grade class together sunday monday tuesday wednesday thursday friday saturday january february march july september october november december mr mrs ms mx dr'.split(' '))
/** A name as they wrote it, without a capital that only starts the sentence, or null. */
function nameIn(words) {
  let said = tidy(words)
  const titled = () => /^(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|St)\.? (?:(?:and|&) )?\p{Lu}/u.test(said)
  while (!titled() && said && (NOBODY.has(flat(said.split(' ')[0]).replace(/\.$/, '')) || /^(?:of|de|del|la|van|von|der|den|bin|al|&) /u.test(said)) && !/^The \p{Lu}/u.test(said)) said = tidy(said.split(' ').slice(1).join(' '))
  if (!/^(?:The )?\p{Lu}/u.test(said)) return null
  const bits = said.split(' ')
  while (bits.length > 1 && NOBODY.has(flat(bits.at(-1)))) bits.pop()
  return bits.join(' ').replace(/ (?:and|&|of|de)$/u, '') || null
}
const RELATIVE = '(?:my|our)(?: (?!(?:own|new|big|open|wedding|birthday|house|place|home|who|is|that|turns?|turning|and|on|at|in|for|will|has|are)(?!\\p{L}))\\p{Ll}{2,16}(?!\\p{L})){1,2}'
const PERSON = `(?:${RELATIVE} )?(${NAME}(?: (?:and|&) ${NAME})?)|(${RELATIVE})`
const personOf = (match) => (match ? nameIn(match[1]) ?? (match[2] ? capital(tidy(match[2])) : null) : null)

const COUNTS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen']
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth']
const TENS = { sixteenth: 'sixteen', eighteenth: 'eighteen', twentieth: 'twenty', 'twenty-first': 'twenty-one', thirtieth: 'thirty', fortieth: 'forty', fiftieth: 'fifty', sixtieth: 'sixty', seventieth: 'seventy', eightieth: 'eighty', ninetieth: 'ninety' }
const AGES = [...COUNTS, ...Object.values(TENS)].sort((a, b) => b.length - a.length).join('|')
const AGE = `(?:\\d{1,3}(?!\\d|[:.]\\d|\\s*(?:[ap]\\.?m|%|x))|(?:${AGES})(?!\\p{L}))`
const TURNS = `(?:(?:is |are |will be )?(?:turning|turns?)|is) (${AGE})`
function ageIn(text) {
  const plain = re(`(?<!\\p{L})(?:(?:turning|turns?) (${AGE})|(?:is|will be) (${AGE})(?=\\s*(?:years?(?: old)?(?!\\p{L})|$|[,.!;\\n]|on |${D})))`).exec(text)
  if (plain) return plain[1] ?? plain[2]
  const number = /(?<!\d)(\d{1,3})(?:st|nd|rd|th)(?= (?:birthday|bday))/i.exec(text)?.[1]
  if (number) return number
  const ordinal = /(?<!\p{L})([a-z]{4,12}(?:-[a-z]{4,8})?)(?= birthday)/iu.exec(text)?.[1]?.toLowerCase()
  return ORDINALS.includes(ordinal) ? COUNTS[ORDINALS.indexOf(ordinal)] : TENS[ordinal] ?? null
}

// ---- what it is for --------------------------------------------------------------------------------------------------------
/**
 * What a page is for, so the designs made for it come first. 'memorial' and 'other' have none of their own here: a page that is
 * neither a wedding nor a birthday is never given one's picture (starters.mjs shows it designs made of their own words).
 */
export const OCCASIONS = Object.freeze({
  memorial: word('memorial|funeral|celebration of (?:life|the life)|in (?:loving )?memory|remembering|remembrance|condolences?|sorry for your loss|passed away|rest in peace|scattering|obituary|vigil'),
  other: word('retire(?:s|d|ment)?|retiring|anniversary|graduat(?:es?|ed|ing|ion)|housewarming|house warming|engagement|engaged|rehearsal|vow renewal|renew(?:al|ing)? (?:of )?(?:our |their )?vows|(?:welcome|bridal) (?:dinner|shower|brunch|breakfast|drinks)|wedding (?:shower|brunch|breakfast|drinks)|morning[- ]after brunch|bachelor(?:ette)?|christening|baptism|naming ceremony|(?:bar|bat|b[’\']nai) mitzvah|quincea[nñ]era|reunion|farewell|goodbye|going away|christmas|holiday|halloween|thanksgiving|easter|passover|seder|ramadan|iftar|hanukkah|chanukah|diwali|nowruz|holi|lunar new year|eid|new year(?:[’\']?s)?|book club|baby[’\']?s first|gender reveal|nikk?aa?h|walima|valima|(?:house |baby )?blessing|commitment ceremony|civil (?:union|ceremony|partnership)'),
  wedding: word('weddings?|marry|marries|married|marrying|marriage|getting hitched|tie the knot|tying the knot|save the dates?|bride|groom|hochzeit|heiraten|boda|casamos|mariage|marions|matrimonio|casamento|bruiloft'),
  shower: word('baby shower|baby sprinkle|shower for'),
  birthday: re(`(?<!\\p{L})(?:birthday|bday|(?:turning|turns?) ${AGE}|sweet sixteen|sweet 16|geburtstag|cumpleaños|anniversaire|compleanno|aniversário|verjaardag)(?!\\p{L})`),
  hiring: word('hiring|hire|help wanted|staff wanted|apprentice|job opening|we need an?|join our team'),
  open: word('open (?:day|house|studio|doors)|grand opening'),
  school: word('space night|star(?:gazing| party|s)|planets?|planetarium|telescopes?|astronomy|solar system|outer space|night sky'),
  dinner: word('dinner|supper|potluck'),
})
export function occasionIn(text) {
  return Object.keys(OCCASIONS).find((id) => OCCASIONS[id].test(text)) ?? null
}

// ---- what is asked for, taken off the front --------------------------------------------------------------------------------
const NEEDS = "(?:need|want|looking for)(?= (?:an?|some|one) (?:[\\p{L}\\d'’-]{1,24} ){0,5}?(?:invit|save the|flyer|flier|poster|card|menu|leaflet|handout|sign|logo|post|story|announcement|ad)(?!\\p{L}{3}))"
const PLEASE = `^\\s*(?:(?:please|hi|hello|can you|could you|make|create|design|draw|print|build|write|we need|i need|i want|i['’]d like|we want|we['’]d like|let['’]s make|${NEEDS})(?!\\p{L})[\\s,]*){0,5}(?:(?:me|us)(?!\\p{L}) *)?`
// with no kind named, only what cannot be meant for the page: "can you make me something for our bake sale"
const ASKS = /^\s*(?:(?:(?:please|hi|hello|can you|could you)[\s,]+){1,3}(?:make|create|design|draw|print|build|write)|(?:make|create|design|draw|build|write) (?=(?:me|us)(?!\p{L})))(?!\p{L}) *(?:(?:me|us)(?!\p{L}) *)?(?:(?:something|one)(?!\p{L}) *)?(?:(?:for|about|that says)(?!\p{L}) *)?/iu
const LEAD = re(`${PLEASE}(?:(?:an?|the|some|one|our|my)(?![\\p{L}\\d]) *(?=(?:[\\p{L}\\d'’\\ue000-\\uf8fe-]{1,24} ){0,5}?(?:invit|save the|flyer|flier|poster|card|menu|leaflet|handout|sign|logo|post|stor|announce|ad(?!\\p{L})|plakat|affiche|einladung|faire)))?`)
const KIND = /^((?:[\p{L}\d'’&\ue000-\uf8fe-]{1,24} ){0,6}?)((?:invitations?|invitaci[oó]n|invites?|einladung|faire-part|convite|invito|uitnodiging|save the dates?|announcements?|flyers?|fliers?|leaflets?|handouts?|posters?|plakat|affiche|business cards?|visiting cards?|cards?|menus?(?! (?:del|du) )|speisekarte|price lists?|signs?|logos?|posts?|stor(?:y|ies)|ads?)(?!\p{L}))[,:.]?\s*/iu
const JOIN = /^(?:(?:for|of|about|to|saying|that says|which says|(?:announcing|announces|advertising|promoting|that reads|reading)(?: that)?|with (?:just |only )?(?:the |these |this )?(?:words?|text|message|title|headline|wording)(?: saying| reading| that says?)?:?|zur?|zum|von|de|del|para|pour|per|voor|für)(?!\p{L})\s*){1,3}/iu
// how it should look or where it goes, not what it says: only in front, before the first word of anything else
const LOOKS = /^(?:(?:a[3-6]|us letter|letter|simple|nice|beautiful|pretty|cute|elegant|modern|quick|printed|printable|folded|greeting|double-sided|instagram|insta|facebook|fb|linkedin|whatsapp|social(?: media)?|\d+(?:\.\d+)? ?(?:x|by) ?\d+(?:\.\d+)?(?: ?(?:inch(?:es)?|in|cm|mm|px))?|wall|square|an?|the|our|my)(?!\p{L})[\s,]*)+/iu
const ONLY_LOOKS = /^(?:(?:fun|new|small|large|big|tall|wide|cool|colorful|great|quick|matching)(?!\p{L})[\s,]*)+$/iu
/** "a yard sale flyer Saturday 9 to 2" → { what: "yard sale", rest: "Saturday 9 to 2" }. */
function unasked(text, card = false) {
  const front = kindFirst(text)
  if (front) return { what: '', rest: text.slice(front.length) }
  const led = text.replace(LEAD, ''), match = KIND.exec(led), after = match ? led.slice(match[0].length) : ''
  // "Story time at the library", "Post office picnic": the word is part of what it says
  if (!match || (/^signs?$/iu.test(match[2]) && /^(?:in|up|off|out|here|by|at|on)(?!\p{L})/iu.test(after) && !/^\s*(?:make|create|a|an|the|we need|i need|design) /iu.test(text)) || !(!after || /[,:.]\s*$/.test(match[0]) || JOIN.test(after) || re(`^(?:${FACT}|\\p{Lu}|\\d|we |i |at |in |on |from |with |by |that |my |our )`, 'u').test(after))) return { what: '', rest: text.replace(ASKS, '') }
  const own = tidy(match[1].replace(LOOKS, '')), what = /^save/i.test(match[2]) ? tidy(`${own} ${match[2]}`) : ONLY_LOOKS.test(own) ? '' : own
  // ("Lost dog flyer, brown, answers to Biscuit": what the flyer is of is the first thing they said)
  if (what && !card && (!after || /[,:.]\s*$/.test(match[0]) || re(`^${FACT}`, 'u').test(after))) { const own = /^(?:menus?|speisekarte|price lists?)$/iu.test(match[2]) ? `${what} ${match[2].toLowerCase()}` : what; return { what: '', rest: after ? `${own}${/:\s*$/.test(match[0]) ? ':' : ','} ${after}` : own } }
  // ("poster with classroom rules", "flyer with our new hours": "with" is how they asked for it, unless it is "with love")
  return { what, rest: after.replace(JOIN, '').replace(what ? /^$/ : /^with (?!love|thanks|gratitude|deep|great|a heavy|heavy)(?=\S)/iu, '') }
}
const COLOR = '(?:red|crimson|burgundy|pink|coral|peach|orange|terracotta|yellow|mustard|gold|green|sage|olive|mint|teal|turquoise|blue|navy|purple|lavender|lilac|brown|beige|cream|ivory|white|black|gr[ae]y|silver|pastels?|earth tones|our colou?rs)'
const STYLE = '(?:simple|elegant|modern|fun|playful|colou?rful|minimal(?:ist)?|classy|bold|bright|rustic|vintage|clean|fancy|formal|warm|cozy|cute|pretty|floral)'
/** A piece that says how it should look, not what it should say: "in navy and gold", "make it simple". */
const LOOK = re(`^(?:please )?(?:(?:make|keep) it .{1,60}|use (?:our|my) (?:brand|logo|colou?rs?|photo|picture|font).{0,40}|in (?:(?:shades of|light|dark|pale|bright|soft|deep) )?${COLOR}(?:(?:, | and | or |/)(?:(?:light|dark|pale|bright|soft|deep) )?${COLOR}){0,3}(?: colou?rs)?|(?:with|add) (?:an? |some |our |my )?(?:picture|photo|drawing|illustration|image|logo)s?(?: of .{1,60})?|${STYLE}(?:,? (?:and |but )?${STYLE}){0,2}(?: style| look| design)?(?: please)?|(?:letter|a[3-6]) size)$`)

// ---- where it is -----------------------------------------------------------------------------------------------------------
const PLACE_NOUN = 'Playhouse|Playground|Lanes|Zone|Cinema|Zoo|Aquarium|Planetarium|Pavilion|Rink|Taqueria|Cantina|Steakhouse|Deli|Salon|Boutique|Preschool|YMCA|YWCA|Clinic|Hospital|Chambers|Elementary|Academy|College|University|High|Trattoria|Osteria|Ristorante|Pizzeria|Station|Factory|Hub|Loft|Room|Congregation|Terrace|Green|Meadow|Harbou?r|Marina|Church|Chapel|Cathedral|Temple|Synagogue|Mosque|Hall|House|Barn|Park|School|Studios?|Hotel|Gardens?|Farm|Library|Cent(?:er|re)|Club|Museum|Gallery|Beach|Inn|Restaurant|Caf[eé]|Bar|Pub|Theat(?:er|re)|Vineyard|Winery|Brewery|Mill|Yard|Court|Square|Pier|Lodge|Ranch|Estate|Orchard|Market|Shop|Store|Gym|Pool|Lake|Island|Bridge|Plaza|Building|Office|Kitchen|Bakery|Diner|Street|Road|Lane|Avenue|Ave|St|Rd|Hill|Row|Drive|Way|Place|Rooftop|Arena|Stadium|Field|Grounds?|Tavern|Bistro|Bookstore|Bookshop|Manor|Castle|Campground|Greenhouse|Clubhouse|Boathouse|Warehouse|Auditorium|Ballroom'
const VENUE = 'gym(?:nasium)?|cafeteria|canteen|mill|inn|hotel|lodge|tavern|loft|lighthouse|village green|common room|staff room|community room|back room|living room|break room|library|church|chapel|hall|park|gardens?|yard|backyard|lawn|field|classroom|auditorium|lobby|courtyard|patio|roof(?:top)?|terrace|deck|basement|barn|beach|pool|studio|clubhouse|playground|parking lot|steps|entrance|stage|office|kitchen|school|cent(?:er|re)|farm|pier|lake|campground|mosque|temple|synagogue|museum|theat(?:er|re)|house|home|place|orchard|square|shop|store|caf[eé]|bakery|restaurant|pub|garage|driveway|barnyard|vineyard|winery|brewery|marina|docks?|bookstore|firehouse|fire station|court|rink|arena|stadium|track|chapel|pavilion|gazebo|shelter|trailhead|cabin|boathouse|greenhouse|ballroom|foyer|flat|apartment|bar'
const NO_VENUE = /^(?:after|before|during|until|since|this|next|every|each|cash|open|taco|salad|candy|snack|dessert|photo|juice|merch|gift|bake|first|second|third|free|no|new|bring|wear|best|raw|tapas|coffee) /iu
const NAMED_PLACE = re(`^(?:(?:The|St\\.?|Saint) )?(?:(?:(?:\\p{Lu}|\\d)[\\p{L}\\d'’.-]{0,30}|of|the|de|la|&|and) ){0,6}(?:${PLACE_NOUN})(?: (?:\\d{1,4}[A-Z]?|[A-Z]))?$`, 'u')
const PLACE_FIRST = re(`^(?:Temple|Congregation|Salle|Sala|Place|(?:place|parc|jardin|salle)(?= (?:des|du|de) )|Piazza|Church|Casa|Caf[eé]|Hotel|Villa|Camp|Lake|Fort|Ch[aâ]teau|Palazzo|Iglesia|Parque|Sal[oó]n|Schloss|Bar|Club|Plaza|Hacienda|Finca|Trattoria|Osteria|Restaurante|Gasthaus|Masjid|Gurdwara|Shri|Our Lady|Holy|Sacred|First (?:Baptist|Presbyterian|Methodist|Lutheran|United)) (?:(?:of|de|del|la|the|du|des) )*\\p{Lu}[\\p{L}'’.-]{0,30}(?: (?:(?:of|de|del|la|the|du|des) )?\\p{Lu}[\\p{L}'’.-]{0,30}){0,3}$|^(?:St\\.?|Saint) \\p{Lu}[\\p{L}'’.-]{1,30}$|^\\p{Lu}\\p{Ll}*(?:platz|haus|kirche|halle|saal|schule|garten|hof)$|^(?:Room|Hall|Gate|Dock|Pier|Court|Studio|Building|Suite|Field) [\\dA-Z][\\dA-Za-z]{0,3}$`, 'u')
const HOME = re(`^(?:our|my|the|his|her|their) (?:(?:back|front|old|new|big|usual|town|village|community|city|school|church|public|main|local|town hall|neighborhood) ?){0,2}(?:${VENUE})$`)
const LOWER_PLACE = re(`^(?:(?:the|our|my|his|her|their) )?(?:\\p{L}[\\p{L}'’-]{1,20} ){0,3}(?:${VENUE})(?: \\d{1,3})?$`)
const LOOSE_ADDRESS = /^\d{1,5}[a-z]? \p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,3}(?: \d+)?$/u
const NOT_PLACE = /^(?:(?:the|a|an|my|our) )?(?:morning|afternoon|evening|night|(?:front|back)$|style|colou?rs?|mood|same|blue|green|red|pink|black|white|gold|english|spanish|french|german|italian|size|row|hurry|way|house style|house wine|house band|door|person|advance|cash|case|(?:january|february|march|april|may|june|july|august|september|october|november|december)(?= \d|$)|stock|sale|fire$|time|life|love|\d+(?:st|nd|rd|th)?$)(?!\p{L}|['’])/iu
const UNIT = /^(?:apt|apartment|suite|ste|unit|floor|flat|room)\.? ?#?[\dA-Z][\dA-Za-z]{0,3}$|^\d{1,2}(?:st|nd|rd|th) floor$|^#\d{1,4}$/iu
const STATE = /^(?:(?!AM|PM|DJ|TV|MC|ID|OK)\p{Lu}{2}|(?:North|South) (?:Carolina|Dakota)|New (?:York|Jersey|Mexico|Hampshire)|West Virginia|Rhode Island|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|Ohio|Oklahoma|Oregon|Pennsylvania|Tennessee|Texas|Utah|Vermont|Virginia|Washington|Wisconsin|Wyoming)(?: \d{5})?$/u
const TOWN = /^\p{Lu}[\p{L}'’.-]{1,30}(?: \p{Lu}[\p{L}'’.-]{1,30}){0,2}(?:,? \d{5})?$/u
// a town with its code, in every way one is written: "Leeds LS1 4AB", "10827 Berlin", "1012 LG Amsterdam", "Newtown NSW 2042", "ON M5H 2N2", "NY 10014"
const CODE = '(?:\\p{Lu}{1,2}\\d[\\p{Lu}\\d]? ?\\d\\p{Lu}{2}|\\p{Lu}\\d\\p{Lu} ?\\d\\p{Lu}\\d|(?:NSW|VIC|Vic|QLD|Qld|SA|WA|TAS|Tas|ACT|NT) \\d{4}|\\p{Lu}{2} \\d{5}(?:-\\d{4})?|\\d{5}(?:-\\d{4})?)'
const CITY = "\\p{Lu}[\\p{L}'’.-]{1,30}(?:(?: (?:am|an der|upon|under|on|de|la|le|sur|der|den|in|im|ob der))? \\p{Lu}[\\p{L}'’.-]{1,30}){0,3}"
const POSTED = re(`^(?:(?:${CITY},? )?(?:\\p{Lu}{2} )?${CODE}|(?:\\p{Lu}{1,2}[- ])?(?:\\d{5}|\\d{3} \\d{2}|\\d{2}-\\d{3}|\\d{4}-\\d{3}|(?!19|20)\\d{4}|\\d{4} ?\\p{Lu}{2}) ${CITY})$`, 'u')
// the county, the province or the country behind a town
const REGION = /^(?:\p{Lu}\p{Ll}+(?:shire|sex)|(?:North|South|East|West|Greater|Co\.?|County) \p{Lu}\p{L}+|Norfolk|Suffolk|Kent|Surrey|Devon|Cornwall|Dorset|Somerset|Cumbria|Merseyside|Rutland|Ontario|Quebec|Québec|British Columbia|Alberta|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Newfoundland|ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|NSW|VIC|QLD|TAS|Victoria|Queensland|Tasmania|New South Wales|England|Scotland|Wales|Ireland|Northern Ireland|UK|U\.K\.?|USA|US|U\.S\.A?\.?|United (?:Kingdom|States)|Canada|Australia|New Zealand|Germany|Deutschland|France|Spain|España|Portugal|Italy|Italia|Netherlands|The Netherlands|Belgium|Austria|Switzerland|Denmark|Sweden|Norway|Finland|Poland|India|Mexico|México|Brazil|Brasil|Japan|Singapore|South Africa)$/u
const COUNTRY = /^(?:England|Scotland|Wales|Ireland|Northern Ireland|UK|USA|United (?:Kingdom|States)|Canada|Australia|New Zealand|Germany|Deutschland|France|Spain|España|Portugal|Italy|Italia|(?:The )?Netherlands|Belgium|Austria|Switzerland|Denmark|Sweden|Norway|Finland|Poland|Greece|Croatia|India|Mexico|México|Brazil|Brasil|Japan|Singapore|South Africa)$/u
const AT = /^(?:in|at|on|am|auf|en|em|à|au|im|no|na|bei|beim|in der|bij|op)\s+(?=\S)/iu
const NEAR = /^(?:near|by(?= (?:the|our|my) )|under|behind|inside|outside|next to|beside|across from|opposite|above|below|upstairs|downstairs)(?: (?:at|in|from))?\s+(?=\S)/iu
const DETERMINED = /^(?:(?:chez|the|our|my|a|an|his|her|their|la|el|le|los|las|les|der|den|dem|die|nuestra|notre|unser(?:em|er)?|casa)(?!\p{L})|\p{Lu}|\d)/u
const ROOF = re(`^(?:rooftop|patio|garden|courtyard|terrace|upstairs|downstairs|back room|main hall|gym|ballroom|lobby|library|chapel) (?:at|of|in) \\S.{0,50}$`)
/** Where a piece of its own is: "in the orchard", "St Mary's Church", "12 Mill Lane", or null when it is not plainly a place. */
function whereIs(piece, full) {
  const only = re(`^(?:(?:in|at|on|near|by) )?(${STREET})$`).exec(piece)?.[1]
  if (only) return { address: full(only) }
  // "14 High Street Leeds LS1 4AB", "42 Elm St Austin TX 78701": the street and its town with no mark between them
  const [, street, town] = re(`^(?:(?:in|at|on|near|by) )?(${STREET}),? (\\P{Lo}+)$`).exec(piece) ?? []
  if (street && POSTED.test(tidy(full(town)))) return { address: `${full(street)}, ${tidy(full(town))}`, whole: true }
  // "our place 42 Elm St", "The Crown 12 Mill Road": what it is called and where it stands
  const [, called, at] = re(`^((?:\\p{L}|[ '’.-]){3,40}?),? (${STREET})$`, 'u').exec(piece) ?? [], named = at && !re(FACT, 'u').test(called) ? whereIs(called, full) : null
  if (named?.name) return { name: named.name, address: full(at) }
  if (re(FACT, 'u').test(piece) && !re(`^[^${FACT.slice(1, -1)}]*, ?${STREET}$`, 'u').test(piece)) return null
  const said = tidy(full(piece)), bare = tidy(said.replace(AT, '')), near = NEAR.test(said)
  if (/^(?:online|on zoom|virtual)$/i.test(said)) return { name: capital(said) }
  if (LOOSE_ADDRESS.test(bare)) return { address: bare }
  if (!bare || said.length > 70 || NOT_PLACE.test(bare) || /(?<!\p{L})(?:is|are|has|have|will|needs?|you|we|I|please|bring|come|wear|with|for)(?!\p{L})/u.test(bare)) return null
  // ("in the cafeteria all proceeds to the library": it goes on about something else, so the line stands as it was said)
  if (re(`^(?:the|our|my) (?:\\p{Ll}+ ){0,2}?(?:${VENUE}) (?!(?:at|in|on|of|behind|near|by|and|next|across|under|above|below|upstairs|downstairs|entrance|steps|lobby|room|roof|lawn|garden|patio|annex|building|parking|gym|hall|(?:${VENUE}))(?!\\p{L}))\\p{Ll}+ \\p{Ll}`, 'u').test(bare)) return null
  if (bare !== said) return DETERMINED.test(bare) || LOWER_PLACE.test(bare) ? { name: capital(bare) } : null
  if (near) return DETERMINED.test(tidy(said.replace(NEAR, ''))) ? { name: capital(said) } : null
  if (NO_VENUE.test(said)) return null
  return NAMED_PLACE.test(said) || PLACE_FIRST.test(said) || HOME.test(said) || LOWER_PLACE.test(said) || ROOF.test(said) ? { name: capital(said) } : null
}
const GATHERING = '(?:part(?:y|ies)|sale|fair|festival|concert|gig|show|class(?:es)?|night|day|evening|morning|afternoon|dinner|supper|lunch|brunch|breakfast|picnic|barbecue|bbq|cookout|potluck|reunion|shower|meeting|meetup|workshop|yoga|pilates|wedding|married|ceremony|celebration|birthday|opening|event|games?|tournament|race|run|walk|hike|swim|dance|recital|play|practice|rehearsal|club|storytime|story time|screening|tasting|market|drive|cleanup|clean-up|clean up|service|vigil|memorial|mass|retreat|camp|lesson|lessons|tour|talk|reading|exhibition|swap|raffle|auction|carnival|parade|mitzvah|christening|baptism|housewarming|graduation|drinks|tea|coffee|together|turning \\S+|turns \\S+|retiring|open house|open studio|open mic|house|sings?|plays|movie|film|bingo|karaoke|trivia|quiz)'
/** The place at the end of what it is: "open day at Alder & Finch" → ["open day", "Alder & Finch"], or null. */
function placeAtEnd(head, full) {
  for (const { 0: prep, index } of [...head.matchAll(/ (?:at|in|on|near|behind|by|outside|inside) (?=\S)/gu)].reverse()) {
    if (re(`[${D.slice(1, -1)}${T.slice(1, -1)}]`, 'u').test(head.slice(index))) continue
    const left = tidy(full(head.slice(0, index))), place = tidy(full(head.slice(index + prep.length))), said = `${prep.trim()} ${place}`
    if (!left || !place || place.length > 60 || NOT_PLACE.test(place) || re(`(?<!\\p{L})(?:${WED}|birthday|party|dinner|ceremony)(?!\\p{L})`).test(place) || / (?:is|are|has|have|will|needs?|for|with|and (?:bring|get|help)) /u.test(place)) continue
    const noun = re(`(?:${PLACE_NOUN}|farm|roof|beach|pier|lake|square)(?: \\d{1,4}[A-Z]?)?$`, 'u').test(place) || HOME.test(place) || LOWER_PLACE.test(place)
    if (prep === ' at ' ? DETERMINED.test(place) || noun : noun && re(`(?:^|[^\\p{L}])${GATHERING}$`).test(left)) return [left, / (?:at|in|on) /.test(prep) ? place : said]
  }
  return null
}

// ---- the pieces -------------------------------------------------------------------------------------------------------------
const REPLY = /^(?:(?:please|kindly|to (?:help|join|come|enter|register|apply|book|sign up|order|volunteer)|questions?|for (?:tickets|info(?:rmation)?|details|more(?: info(?:rmation)?)?|questions|bookings|orders)|interested|and|or)(?: ?[,:?]| (?!\p{L}{0,9}ing))\s*){0,2}(?:rsvp|r\.s\.v\.p|reply|regrets (?:only|to|by)|respond|say yes|let (?:me|us) know|answer (?:to|by)|apply|sign up|signup|register|book (?:at|by|with|now|online|your|a)|contact|write to|respuesta|antwort|réponse|confirmar?|u\.a\.w\.g)(?!\p{L})/iu
const CALL = re(`(?<!\\p{L})(?:please )?(?:call|text|email|e-mail|mail|ring|phone|whatsapp|contact|write|dm|message|visit|see|tel|tel\\.|order at|tickets at|tickets:?|info at|info:?|more at|send (?:\\p{L}+ ){1,4}to)(?: or (?:call|text|email|phone))?(?: \\p{L}[\\p{L}.'’]{0,20}){0,3}?(?: (?:at|on|to))?:? ?${CONTACT}`)
const GOES_WITH_REPLY = re(`^(?:(?:by|before|no later than|or|to|at|call|text|email|on|with|until)(?!\\p{L})(?!\\p{L}{0,12}ing)|${CONTACT}|(?:\\p{Lu}\\p{L}+ )?${CONTACT}$)`)
// ways to reach them and nothing else: what stands before the first, between two and behind the last is asked each by itself
const EACH_CONTACT = re(CONTACT, 'u'), REACH_LEAD = re('^(?:(?:tel|phone|ph|cell|mobile|email|e-mail|web|site|contact|info|or|and|at|on|ig|insta|instagram|facebook)[.:]? ?)*$')
const REACH_JOIN = re('^(?:,| or| and| \\/)? ?(?:(?:tel|phone|email|or|and) )?$')
const contactOnly = (words) => {
  const [lead, ...rest] = words.split(EACH_CONTACT)
  return rest.pop() === '' && REACH_LEAD.test(lead) && rest.every((join) => REACH_JOIN.test(join))
}
// words a piece may hold beside a day or a time and be nothing else: what they say is said by the day and the time
const LABEL = word("on|at|from|the|when|where|time|date|day|place|location|address|venue|it|it['’]s|its|is|will be|starts?|starting|start|begins?|beginning|in|and|hours|open|opens|we|are|we['’]re|every|each|happening|event|held|come|join us|party|am|um|le|el|la|los|der|den|dem|à|a las|uhr").source
const FACTS_ONLY = (piece, kinds) => re(`^${kinds}$`, 'u').test(piece.replace(re(LABEL, 'giu'), ' ').replace(/[\s,.;:–&()-]+/gu, '')) && re(kinds, 'u').test(piece)
// a piece that ends so has lost the day it was about when the day is taken from it
const HANGS = /(?:^|\s)(?:by|until|till|til|thru|thro|before|after|since|from|to|than|between|starts?|starting|begins?|beginning|opens?|opening|closes?|closing|ends?|ending|is|are|was|were|be|been|and|or|of|for|with|the|an?|on|at|in|about|every|each|due|seen|born|died|as|if|when|while|our|my|your|their|this|next|last|only|except|not|through|now|should|can|may|must|will|please|just|run|runs|running|arrives?|leaves?|returns?|back|moved|moves|changed|changes|expires?|deadline|date|meets?|we|they|he|she|it|I|come|join|see you|re|avail\.?|available|valid|moved in)$/iu
const DOINGS = 'doors?|ceremony|reception|show|music|drinks|cocktails?|dinner|lunch|kick-?off|games?|gates?|service|speeches|cake|dancing|party|first act|headliner|registration|check-in|warm-?up'
const DOING = re(`^(?:the )?(?:${DOINGS})(?: opens?| starts?| begins?)?,? ?(?:at |from |by )?${T}(?:(?:,| and|,? then)? (?:the )?(?:${DOINGS})(?: opens?| starts?| begins?)?,? ?(?:at |from )?${T})*$`)
const LATER = /^(?:then|afterwards?|followed by|after that|later)(?!\p{L})/iu
const RUN = `(?:(?:on|at|the|this|am|um|le|el) )*[${D.slice(1, -1)}${T.slice(1, -1)}](?:[ ,]*(?:(?:on|at|and|from) )?[${D.slice(1, -1)}${T.slice(1, -1)}])*`
const AT_END = re(`^(.*?)(?:^|[\\s,]+)(${RUN})$`, 'iu'), AMID = re(`^(.+?)[\\s,]+(${RUN})[\\s,]+(.+)$`, 'iu'), IN_FRONT = re(`^(?:on )?(${D}(?:[ ,]*(?:at |from )?${T})?)[\\s,]+(.+)$`, 'iu')

// "Lentil soup ... 6.50": the price a line ends with, and what is before it without a bullet or the dots between them
const LAST_PRICE = re(`\\s(${PRICE}|\\d{1,4}(?:[.,]\\d{1,2})?(?: ?\\/ ?\\d{1,4}(?:[.,]\\d{1,2})?)?)$`, 'u')
function pricedIn(piece) {
  const found = LAST_PRICE.exec(piece)
  if (!found) return []
  let name = piece.slice(0, found.index).trimEnd(), end = name.length
  while (end && '-–:.…'.includes(name[end - 1])) end--
  name = name.slice(0, end).trimEnd().replace(/^[-•*]\s*/u, '')
  return /\p{L}/u.test(name) && !/[\n\r\u2028\u2029]/.test(name) ? [name, found[1]] : []
}
function dishOf(piece, full) {
  const [name, price] = pricedIn(piece)
  if (!name || name.length > 80 || /(?:^|\s)(?:for|to|of|at|no|number|table|grade|room|ages?|and|x|or|than|from|until|by|serves|aged|since|est)$/iu.test(name) || re(`[${D.slice(1, -1)}${T.slice(1, -1)}]`, 'u').test(name)) return null
  // "coffee 3 tea 2.50": which number is whose is not for us to say
  if (/\p{L} \d+(?:[.,]\d+)? \p{L}/u.test(full(name))) return { name: capital(tidy(full(piece))), price: '' }
  return { name: capital(tidy(full(name))), price: full(price).trim() }
}

const GREETS = [[/birthday/i, 'Happy birthday'], [/get[ -]well/i, 'Get well soon'], [/thank/i, 'Thank you'], [/congrat|graduat/i, 'Congratulations'], [/christmas/i, 'Merry Christmas'], [/anniversary/i, 'Happy anniversary'], [/valentine/i, 'Happy Valentine’s Day'], [/holiday/i, 'Happy holidays'], [/new year/i, 'Happy New Year'], [/mother['’]?s/i, 'Happy Mother’s Day'], [/father['’]?s/i, 'Happy Father’s Day'], [/sympathy|condolence/i, 'With you in this'], [/welcome/i, 'Welcome']]
const greetingOf = (what) => GREETS.find(([asked]) => asked.test(what))?.[1] ?? null
/** Every greeting a card may open with when they only named the kind of card: words of ours, and the only ones. */
export const GREETINGS = Object.freeze(GREETS.map(([, words]) => words))
const SENTENCE = /(?<=[.!?\uf8ff])\s+|\n+|\uf8ff/u
/** Words that stand as they were said: the first sentence large, the rest under it. A long first one breaks at its first comma. */
function spoken(words, full) {
  const [first = '', ...rest] = words.split(SENTENCE).map((line) => line.trim()).filter(Boolean)
  const cut = full(first).length > 64 ? /^([^,:;]{6,64}?)[,:;]\s+(.+)$/su.exec(first) : null
  return [full(cut ? cut[1] : first).replace(/(?<!\b\p{L}|[ap]\.m|St|etc)\.$/iu, ''), full([...(cut ? [capital(cut[2])] : []), ...rest].join(' '))].map((line) => line.trim())
}
const headline = (words) => {
  const said = tidy(words)
  // "the spring concert" is what it is called without its small first word; "our bakery is hiring" is a sentence
  return capital(/^(?:our|my|the|an?) .*(?<!\p{L})(?:is|are|has|have|needs?|turns|will|opens|starts)(?!\p{L})/u.test(said) || /^(?:my|our) (?:\S+ )?\S+['’]s/u.test(said) || HOME.test(said) || /^The \p{Lu}/u.test(said) ? said : said.replace(/^(?:our|the|[Aa]n?) (?=\S)/u, ''))
}
const GENERIC = /^(?:(?:our|my|the|an?|come to our) )?(?:wedding|wedding day|birthday|birthday party|party|surprise party|dinner|dinner party|baby shower|memorial|funeral|big day|celebration|save the date|(?:we are|we['’]re) getting married)$/iu
/** Pieces as lines of their own: each starts large and ends where it ended. */
function linesOf(pieces, full) {
  let out = ''
  // "rice, dates and oil" is one list and stays one line
  const listed = (i) => pieces[i].stop === ',' && pieces[i + 1]?.n === pieces[i].n + 1 && /^\p{Ll}/u.test(pieces[i + 1].t) && /^\p{Ll}\S*(?: \S+){0,2} (?:and|or|&) \S+(?: \S+){0,2}$/u.test(pieces[i + 1].t)
  pieces.forEach((piece, i) => {
    if (i && listed(i - 1)) { out += `, ${tidy(full(piece.t))}${/^[!?]/.test(piece.stop) ? piece.stop[0] : ''}`; return }
    const before = pieces[i - 1], said = tidy(full(piece.t)), joined = before?.stop === ':' && before.n + 1 === piece.n
    const ended = !out || /[.!?:]$/.test(out)
    out += `${out ? (joined ? ': ' : ended ? ' ' : '. ') : ''}${joined ? said : capital(said)}${/^[!?]/.test(piece.stop) ? piece.stop[0] : ''}`
  })
  return pieces.length > 1 && !/[.!?]$/.test(out) ? `${out}.` : out
}

// ---- who --------------------------------------------------------------------------------------------------------------------
const WED = '(?:[Ww]edding|[Mm]arriage|[Nn]uptials|[Hh]ochzeit|[Bb]oda|[Mm]ariage|[Mm]atrimonio|[Cc]asamento|[Bb]ruiloft|[Vv]ows)'
const KIN = "(?:(?:their|our|his|her|the|my) (?:(?!of )[\\p{Ll}-]{2,16},? ){1,3})?"
const MARRYING = "(?:,? (?:are |is |will be |will )?(?:getting married|getting hitched|to be married|be married|get married|getting wed|tying the knot|tie the knot|say(?:ing)? I do|marrying|wed|exchange vows)|['’]s? wedding| (?:joyfully |warmly |lovingly )?(?:invite you|request|would love|would be|ask you|hope you|will celebrate|together with)|\\s+heiraten|\\s+se casan)"
const LOWER = re(`(?:(?:^|(?<!\\p{L})(?:for|of|between) ))((?!(?:me|my|our|us|the|a|an|family|friends|bride|two|all|their|his|her)(?!\\p{L}))[\\p{L}'’-]{2,20}) (?:and|&|to) ((?!(?:me|my|our|us|the|a|an|family|friends|groom|all|their|his|her)(?!\\p{L}))[\\p{L}'’-]{2,20})(?=\\s*(?:$|[,.\\n]|at |in |on |${FACT}))`)
/** The two who marry: only from words that say so, or two names with nothing else beside them. Never their parents. */
function pairIn({ lines, pieces, whole, occasion, tongue, may }) {
  const and = tongue ? '(?:and|\\+|&|y|und|et|e|en|и)' : '(?:and|\\+|&)', found = []
  const put = (match) => {
    // ("Union of Yusuf and Mariam": what stands before "of" is no part of a name, so it is not certain who they are)
    const two = match && !/\p{L}{3} of /u.test(`${match[1]} ${match[2]}`) ? [match[1], match[2]].map(nameIn) : []
    if (two[0] && two[1] && !two.some((one) => /^(?:Mr|Mrs|Ms|Mx|Dr)\.?$/u.test(one)) && !found.some((one) => one.join() === two.join())) found.push(two)
  }
  for (const line of lines) put(re(`${WED}(?: ceremony| celebration| day)? (?:of|between|for|von|de|para|di|entre)(?: the)? ${KIN}(${NAME}),? (?:and|&|\\+|to|with|y|und|et|e|en) ${KIN}(${NAME})`, 'u').exec(line))
  if (!found.length) for (const line of lines) {
    if (re(`(?:${WED}|married) (?:of|for|between) (?:their|our|his|her) `, 'u').test(line)) continue
    put(re(`(${NAME}) ${and} (${NAME})(?=${MARRYING})`, 'u').exec(line))
    put(re(`(${NAME}) (?:is marrying|marries|weds|to marry|will marry|is getting married to) (${NAME})`, 'u').exec(line))
  }
  if (!found.length && (occasion === 'wedding' || (!occasion && may))) for (const piece of pieces) put(re(`^(?:for |of |with |we, |the )?(${NAME}) ${and} (${NAME})$`, 'u').exec(piece))
  if (!found.length && occasion === 'wedding') { const match = LOWER.exec(whole); if (match) found.push([capital(match[1]), capital(match[2])]) }
  return found.length === 1 ? found[0] : null
}
/** Whose day it is: "Leo is turning 5", "Leo's birthday", "a party for Leo". Two answers are none. */
function honoredIn(texts, occasion) {
  const found = [], put = (said) => { if (said && !found.some((one) => one.includes(said))) { for (let i = found.length - 1; i >= 0; i -= 1) if (said.includes(found[i])) found.splice(i, 1); found.push(said) } }
  for (const text of texts) {
    put(personOf(re(`(?:${PERSON}) ${TURNS}`, 'u').exec(text)))
    put(personOf(re(`(?:${PERSON})['’]s? (?:(?:\\p{L}|\\d|-){1,16} ){0,2}(?:birthday|bday|party|shower|graduation|retirement|housewarming|sweet sixteen|sweet 16|quincea[nñ]era|bar mitzvah|bat mitzvah|quincea|memorial|funeral)`, 'u').exec(text)))
    put(personOf(re(`(?<!\\p{L})(?:(?:[Bb]irthday|[Pp]arty|[Ss]hower|[Ss]prinkle|[Dd]inner|[Ll]unch|[Bb]runch|[Tt]ea|[Cc]elebration|[Cc]elebration of life|[Mm]emorial|[Ff]uneral|[Ss]ervice|[Mm]itzvah|[Qq]uincea[nñ]era|[Hh]osted by [^,]{2,60})(?: \\p{Ll}+){0,2} (?:for|of)(?: (?:baby|little))?|honou?ring|celebrating|[Rr]emembering|[Hh]appy birthday,?) (?:${PERSON})(?!\\p{L}|['’]s)`, 'u').exec(text)))
  }
  if (!found.length && ['birthday', 'shower', 'memorial'].includes(occasion)) for (const text of texts) put(re(`^(?:for )?(?:${NAME})(?: (?:and|&) ${NAME})?$`, 'u').test(text) ? nameIn(text.replace(/^for /u, '')) : null)
  if (!found.length && ['birthday', 'shower'].includes(occasion) && re(`^${RELATIVE}$`, 'u').test(texts[0] ?? '') && !HOME.test(texts[0])) put(capital(texts[0]))
  return found.length === 1 ? found[0] : null
}

// "What: bake sale. When: Friday, 9 to 2. Where: the gym": what stands behind a label is that, and the label is not printed
const LABELED = /(^|[\n.,;!?•·|]\s*|\s[-–—]\s)(?:(what|event|title)|(when|date|day|(?:date|day) (?:and|&) time)|(time)|(where|place|location|venue|address)) ?:\s*(?=[^\s,.;:])/giu
// ("WHO: the Lees WHAT: Housewarming WHEN: May 2": each on a line of its own, and what it is before who is behind it)
const LABELS_ON = /\s+(?=(?:WHO|WHAT|WHEN|WHERE|DATE|TIME|PLACE|LOCATION|VENUE|ADDRESS|EVENT|RSVP|Who|What|When|Where|Date|Time|Place|Location|Venue|Address|Event) ?: ?\S)/gu
const WHO_FIRST = /^\s*(who ?:[^\n.;]+)[\n.;]+\s*/iu, SAYS_WHAT = /(?:what|event|title) ?: ?[^\n.;]/iu
function inLines(words) {
  const said = words.match(LABELS_ON)?.length > 1 ? words.replace(LABELS_ON, '\n') : words
  const [first, who] = WHO_FIRST.exec(said) ?? [], after = said.slice(first?.length ?? 0)
  return who && SAYS_WHAT.test(after) ? `${after}\n${who}` : said
}
const unlabeled = (words) => inLines(words).replace(LABELED, (all, before, what, when, time, where, at) => {
  const value = words.slice(at + all.length)
  return before + (time && /^\d{1,2}(?=\s*(?:$|[,.;\n]))/.test(value) || where && !/^(?:(?:[Aa]t|[Ii]n|[Oo]n|[Bb]y|[Nn]ear|[Bb]ehind|[Oo]utside|[Ii]nside|[Oo]nline|[Zz]oom)(?!\p{L})|\p{Lu}[\p{L} .'’-]+, \p{Lu}{2}(?!\p{L}))/u.test(value) ? 'at ' : '')
})
// What they tell Slatebox to do is no line of the page: "add our website, maple.org" is maple.org, "please mention that kids are welcome" is
// "kids are welcome", and "put our logo on it" is a picture they have, said again once the design is open.
const OPENS = '(?<=^|[\\n,.;!?] ?|(?<!\\p{L})(?:and|also) )'
const TO_ADD = new RegExp(`${OPENS}(?:(?:please|also|and) )*(?:(?:can|could|would) you (?:please )?)?(?:add|include|mention|write|say|put|show|print)(?: in)? (?:(?:our|my|the|a) )?(?:web ?site|web address|site|e-?mail(?: address)?|phone(?: number)?|number|insta(?:gram)?)(?: (?:is|on it|at the bottom))?[:,]? (?=\\S*[\\d@.]\\S)`, 'giu')
const TO_SAY = new RegExp(`${OPENS}(?:(?:(?:please|also) )+(?:(?:can|could) you )?(?:add|include|mention|write|say|note)(?: that)?|(?:(?:can|could) you )?(?:mention|say|write|note|add) that) (?=\\p{L}+ \\S)`, 'giu')
const LOGO = new RegExp(`(?:,? *(?:(?:please|also|and) )*(?:with|put|place|use|add|include|plus) (?:our|my) logo(?: (?:on|in|at) (?:it|there|top|(?:the|a|one) (?:top|bottom|corner|middle|front|back)(?: (?:left|right)?(?: ?corner)?)?))?)(?= *(?:$|[,.;!?\\n]| and ))(?: and(?= ))?`, 'giu')
function untold(words) {
  const logos = []
  return { words: words.replace(LOGO, (all, at) => { logos.push(all.replace(/^[, ]*(?:(?:please|also|and) )*| and$/giu, '').trim()); return at + all.length < words.length && !/^[\s,.;!?]*$/.test(words.slice(at + all.length)) ? ',' : '' }).replace(/,(?=,)/g, '').replace(TO_ADD, '\u0001').replace(/ (?:and|also) \u0001/giu, ', ').replaceAll('\u0001', '').replace(TO_SAY, '')
    .replace(/((?:^|[,;\n]) *)(?:(?:our|the) )?address (?=\d)/giu, '$1'), logos }
}
// a word that only says what the number or the address behind its colon is for, and lines whose place or day is not the event's
const CALLS = /^(?:please )?(?:call|text|e-?mail|mail|phone|tel|telephone|mobile|cell|whatsapp|(?:more )?info(?:rmation)?|tickets|bookings|orders|website|web|online|contact)(?: or (?:call|text|e-?mail))?$/iu
const OF_ITS_OWN = /^(?:who|last seen|parking|rain (?:date|location)|pick ?-?up|drop ?-?off|after ?-?party|next (?:one|time|date|meeting))$/iu

/**
 * text → { parts, occasion, tongue, day, text, … }. parts: { names, name, host, to, team, school, day, time, place, reply, … },
 * every reading of who it is for under each name a design may use, with `title` (what the page says largest), `what` ("Yard sale")
 * and `about` (everything they said that is none of the others) for a design made of their own words (your-words.mjs).
 * kind: what is being made (list.mjs), when it is known. Beside them, for what Slatebox says (starters.mjs toldOf):
 *   own: the parts that already stand in a line of the page; loose: whether a line is left that may hold what was not found;
 *   looks: what they said of how it should look; cut: whether the text was longer than is read; content: the words to account for.
 */
export function saidOf(typed, now = new Date(), kind = null) {
  // ("do not print my number": the starters are filled by rule)
  const text = unheld(typed, heldBack({ messages: [typed] }))
  // (a whole resume where a business card is asked for: who, what and how to reach them, and no school or year of it)
  const resume = kind === 'business-card' ? cardOfResume(text) : null
  if (resume) { const said = saidOf(resume.text, now, kind); return { ...said, resume: resume.resume } }
  const { whole: all, cut } = cleaned(text), { words: given, logos } = untold(all.replace(/^\s*make an? (?:[\p{L}-]+ ){0,3}[\p{L}-]+: (?=\S)/iu, '')), whole = ['post', 'story', 'card', 'menu', 'business-card'].includes(kind) ? given : unlabeled(given), read = factsIn(whole, now, { listed: kind === 'menu' || /(?<!\p{L})(?:menu|wine list|price list)(?!\p{L})/iu.test(whole) }), { full, of } = read
  const tongue = tongueOf(whole)
  const speaks = kind === 'post' || kind === 'story', isCard = kind === 'card' || (!kind && /(?<!\p{L}|business |visiting )cards?(?!\p{L})/iu.test(whole)), trade = kind === 'business-card' || (!kind && /(?:business|visiting|calling) cards?/iu.test(whole)), eats = kind === 'menu' || (!kind && /(?<!\p{L})menu(?!\p{L})/iu.test(whole))
  const works = !kind && re(`^\\s*${NAME}, \\p{Ll}[^,${D.slice(1, -1)}${T.slice(1, -1)}]+, ?${P}`, 'u').test(read.t)
  const asked = unasked(read.t, isCard)
  // "Make a flyer: back to school night flyer, September 9": the kind may be named twice
  const { what, rest } = asked.what || !KIND.test(asked.rest) || isCard ? asked : (({ what: more, rest: left }) => ({ what: more, rest: left }))(unasked(asked.rest, isCard))
  // (a mehndi is no wedding when it is what they ask for; beside the wedding day it is one of its lines)
  const about_ = word('mehn?di|mehendi|sangeet|henna (?:night|party)').test(full(what || rest.split(/[,.\n]/)[0])) ? 'other' : occasionIn(full(read.t))
  // ("Emma and Noah, June 5, ceremony at 3, dinner at 5" is no dinner party)
  const occasion = about_ === 'dinner' && re(`^\\s*${NAME} (?:and|&) ${NAME}[,.]`, 'u').test(rest) && word('ceremony|vows').test(rest) ? 'wedding' : about_
  const done = (parts, more = {}) => ({
    parts: Object.fromEntries(Object.entries(parts).filter(([, value]) => value)), tongue, day: null, text: whole, occasion, own: [], loose: false, cut, ...more, looks: [...logos, ...(more.looks ?? [])],
    content: { t: [what, rest].filter(Boolean).join(', '), full, of },
  })
  if (speaks) { const [title, about] = spoken(capital(rest.trim() || what), full); return done({ title, about, what: what && headline(full(what)) !== title ? headline(full(what)) : null }) }
  if (isCard) return cardOf({ what, rest, full, whole, done, tongue })

  // ---- the pieces, each what it plainly is
  const WHEN = `[${D.slice(1, -1)}${T.slice(1, -1)}]`
  // (where it is, by its own label: a place whatever it is called)
  const labeled = given === whole ? null : /(?:^|[\n.,;!?•·|]|\s)(?:where|place|location|venue) ?:\s*([^\n.,;]{2,60})/iu.exec(given)?.[1].trim() ?? null
  // the town behind a street, in one piece or two: "Leeds LS1 4AB", "Minneapolis", "Dayton" and "OH 45402". → how many pieces it is
  const townAfter = (piece, next, far) => {
    if (trade || next?.line !== piece.line) return 0
    const said = tidy(full(next.t)), more = far?.line === piece.line ? tidy(full(far.t)) : ''
    if (POSTED.test(said)) return 1
    return !TOWN.test(said) || NOBODY.has(flat(said.split(' ')[0])) || NO_VENUE.test(said) ? 0 : more && (POSTED.test(more) || STATE.test(more) || COUNTRY.test(more)) ? 2
      // ("14 Oak St, Ana Ruiz Trio" is no town, as far as anyone can tell)
      : !said.includes(' ') || /^(?:New|San|Santa|Saint|St\.?|Los|Las|El|Fort|Ft\.?|Salt Lake|Des|Grand|Long|Palm|North|South|East|West) \p{Lu}/u.test(said) ? 1 : 0
  }
  const pieces = piecesOf(rest).flatMap((piece) => {
    // ("Leeds LS1 4AB by May 5": the day is no part of the town)
    const [, where, when] = trade ? [] : re(`^(\\P{Lo}*?) ((?:(?:by|on|at|from) )?${WHEN}.*)$`, 'u').exec(piece.t) ?? []
    return where && POSTED.test(tidy(full(where))) ? [{ ...piece, t: where, stop: ',' }, { ...piece, t: when }] : [piece]
  }).flatMap((piece, i, all) => {
    // ("yoga studio first class free 12 Rue de Rivoli, 75001 Paris": the street goes with its town, not with the words before it;
    // "bring your books to 14 High Street, Leeds LS1 4AB" stays whole)
    const many = townAfter(piece, all[i + 1], all[i + 2]), [, before, street] = many ? re(`^(.*?),? (${STREET})$`, 'u').exec(piece.t) ?? [] : [], left = before?.replace(/[\s,]+(?:at|in|on)$/iu, '')
    if (!left || !/\p{L}/u.test(full(left)) || UNIT.test(full(left)) || /^(?:at|in|on|near|by)$/iu.test(left)) return [piece]
    if (!HANGS.test(left)) return [{ ...piece, t: left, stop: ',' }, { ...piece, t: street }]
    const towns = all.slice(i + 1, i + 1 + many)
    for (const one of towns) one.gone = true
    return [{ ...piece, t: [piece, ...towns].map((one) => one.t).join(', '), stop: towns.at(-1).stop }]
  }).filter((piece) => !piece.gone).flatMap((piece, i, all) => {
    // ("moving sale Sat 9-1, Sun 10-12": the first day stands with the second, not in the headline)
    const next = all[i + 1], hours = (words) => re(D, 'u').test(words) && re(T, 'u').test(words)
    const number = next && /^\d{1,2}$/.test(full(next.t)) // ("hike May 6, 7, 8 am")
    if (trade || next?.line !== piece.line || !number && (!hours(next.t) || !FACTS_ONLY(next.t, `${WHEN}+`))) return [piece]
    const [, before, run] = AT_END.exec(piece.t) ?? []
    if (!before?.trim() || !(number ? re(`^${D}$`, 'u').test(run) : hours(run)) || re(WHEN, 'u').test(before)) return [piece]
    if (!HANGS.test(before.trim())) return [{ ...piece, t: before.trim(), stop: ',' }, { ...piece, t: run }]
    // ("practice moved to Sat 9-1, Sun 10-12" stays whole)
    next.gone = true
    return [{ ...piece, t: `${piece.t}, ${next.t}`, stop: next.stop }]
  }).filter((piece) => !piece.gone).flatMap((piece) => {
    const at = CALL.exec(piece.t)?.index ?? 0, left = piece.t.slice(0, at).trim()
    const reach = trade ? re(`^(.*[^,:]) (${CONTACT})$`, 'u').exec(piece.t) : null
    if (reach && !/^(?:fax|office|home|work|direct|main|whatsapp|signal|[a-z])[.:]?$/iu.test(reach[1]) && !contactOnly(piece.t) && !CALL.test(piece.t)) return [{ ...piece, t: reach[1], stop: ',' }, { ...piece, t: reach[2] }]
    return at && left && !HANGS.test(left) && !REPLY.test(piece.t) && !trade ? [{ ...piece, t: left, stop: ',' }, { ...piece, t: piece.t.slice(at).trim() }] : [piece]
  }).map((piece, n) => ({ ...piece, n, t: piece.t.replace(/^(?:and|but|also|plus(?! ones?(?!\p{L})))\s+(?=\S)/iu, '').replace(re(signs('short', 'number', 'quote'), 'gu'), (sign) => full(sign)), is: null })).slice(0, 160)
  for (let i = pieces.length - 2; i > 0; i -= 1) if (pieces[i].stop === ':' && pieces[i].line === pieces[i + 1].line && OF_ITS_OWN.test(full(pieces[i].t))) { pieces[i].t = full(`${pieces[i].t}: ${pieces[i + 1].t}`); pieces[i].stop = pieces[i + 1].stop; pieces.splice(i + 1, 1) }
  for (const [n, piece] of pieces.entries()) piece.n = n
  const looks = pieces.filter((piece) => LOOK.test(full(piece.t)))
  for (const piece of looks) piece.is = 'look'
  if (trade || works) return tradeOf({ what, pieces, full, of, occasion, done })

  const replies = []
  for (const [i, piece] of pieces.entries()) {
    if (piece.is || eats && dishOf(piece.t, full)) continue
    // ("call the Ortiz brothers, 555 0190")
    const calls = /^(?:please )?(?:call|text|email|ring|phone|contact|ask for|see) \S/iu.test(piece.t) && pieces[i + 1]?.line === piece.line && contactOnly(pieces[i + 1].t)
    if (!calls && !REPLY.test(piece.t) && !CALL.test(piece.t) && !contactOnly(piece.t)) continue
    piece.is = 'reply'
    const said = [piece]
    const lead = pieces[i - 1]
    if (lead && !lead.is && lead.stop === ':' && lead.line === piece.line && CALLS.test(full(lead.t)) && (contactOnly(piece.t) || CALL.test(piece.t))) { lead.is = 'reply'; said.unshift(lead) }
    else if (lead && !lead.is && (lead.line === piece.line || lead.stop === '?' && /^(?:any )?questions$/iu.test(lead.t)) && /^(?:to (?:help|join|come|enter|register|apply|book|sign up|order|volunteer|get)(?!\p{L})|for (?:tickets|info|information|details|more|questions|bookings|orders)|(?:any )?questions|if )/iu.test(lead.t)) { lead.is = 'reply'; said.unshift(lead) }
    for (let k = i + 1; k < pieces.length && !pieces[k].is; k += 1) {
      const next = pieces[k], place = re(`^${STREET}$`, 'u').test(next.t) && / at \S[^,]*$/iu.test(said.at(-1).t)
      if (next.line !== said.at(-1).line || !(k === i + 1 && (calls || piece.stop === ':') || GOES_WITH_REPLY.test(next.t) || place) || CALL.test(next.t) && REPLY.test(next.t)) break
      next.is = 'reply'; said.push(next)
    }
    replies.push({ only: contactOnly(piece.t) && said.length === 1, text: full(said.map(({ t, stop }, k) => (k < said.length - 1 ? `${t}${stop === ':' || stop === '?' ? stop : ','} ` : t)).join('')), said })
  }
  // one line says how to reply; a phone or an address with no word beside it goes with it; any other is a line of its own
  const main = replies.find(({ only }) => !only) ?? replies[0] ?? null
  const reply = main ? [main, ...replies.filter((one) => one !== main && one.only)].map((one) => one.text).join(', ') : null
  for (const one of replies) if (one !== main && !one.only) for (const piece of one.said) piece.is = null
  const shut = new Set(replies.filter((one) => one !== main && !one.only).flatMap(({ said }) => said))

  // ---- when
  let day = null, dayText = null, time = null, combined = false
  const holds = (piece) => { const facts = of(piece); return { days: facts.filter(({ kind: is }) => is === 'day'), times: facts.filter(({ kind: is }) => is === 'time') } }
  const free = ({ days, times }) => days.length <= 1 && times.length <= 1 && (!days.length || !dayText) && (!times.length || !time)
  const take = ({ days, times }) => { if (days[0]) { day = days[0].day; dayText = day.named ?? day.print } if (times[0]) time = times[0].said }
  const open = () => pieces.filter((piece) => !piece.is && !shut.has(piece))
  for (const [i, piece] of pieces.entries()) {
    if (piece.is || shut.has(piece) || (occasion === 'hiring' && /\p{L}{3,}/u.test(piece.t)) || !FACTS_ONLY(piece.t, `(?:${WHEN}|${STREET})+`) || !re(WHEN, 'u').test(piece.t)) continue
    if (re(STREET, 'u').test(piece.t) && !pieces.some(({ is }) => is === 'street')) piece.street = of(piece.t).find(({ kind: is }) => is === 'street').said
    else if (re(STREET, 'u').test(piece.t)) continue
    const has = holds(piece.t), next = pieces[i + 1], after = next && !next.is && next.line === piece.line && FACTS_ONLY(next.t, `${WHEN}+`) ? holds(next.t) : null
    // ("May 6, 7, 8 am": is the 7 a day or an hour? Nobody can tell, so it is one line, as they wrote it)
    const bare = (one) => one && !one.is && one.line === piece.line && /^\d{1,2}$/.test(full(one.t))
    if (!dayText && !time && has.days.length === 1 && !has.times.length && bare(next)) {
      const said = [piece]
      for (let k = i + 1; bare(pieces[k]) || said.length > 1 && pieces[k] && !pieces[k].is && pieces[k].line === piece.line && re(`^${T}$`, 'u').test(pieces[k].t); k += 1) said.push(pieces[k])
      for (const one of said) one.is = 'when'
      day = has.days[0].day; dayText = capital(said.map(({ t }) => tidy(full(t))).join(', ')); combined = true
      continue
    }
    // "Sat 9 to 5, Sun 10 to 2": two days with hours of their own are one line, as they wrote it
    if (!dayText && !time && has.days.length && has.times.length && (has.days.length > 1 || has.times.length > 1 || after?.days.length && after.times.length)) {
      const said = [piece]
      for (let k = i + 1; k < pieces.length && !pieces[k].is && pieces[k].line === piece.line && FACTS_ONLY(pieces[k].t, `${WHEN}+`) && holds(pieces[k].t).days.length; k += 1) said.push(pieces[k])
      for (const one of said) one.is = 'when'
      day = has.days[0].day; dayText = said.map(({ t }) => capital(tidy(full(t)))).join('\n'); combined = true
    } else if (free(has) && !combined) {
      take(has); piece.is = 'when'
      // ("7:15, 9:30": every showing)
      if (has.times.length && !has.days.length) for (let k = i + 1; k < pieces.length && !pieces[k].is && pieces[k].line === piece.line && FACTS_ONLY(pieces[k].t, `${T}+`) && holds(pieces[k].t).times.length === 1; k += 1) { time += `, ${tidy(full(pieces[k].t))}`; pieces[k].is = 'when' }
    } else delete piece.street
  }
  const rests = () => open().filter((piece) => !LATER.test(piece.t))
  let head = rests().find((piece) => !re(`^${STREET}$`, 'u').test(piece.t)) ?? null
  const extra = []
  // "Vaccines A, B and C": the list is one thing and stays with its beginning
  const second = head && pieces[head.n + 1]
  // ("dinner party with Mom, Dad and Aunt Jo": so is everybody it is with)
  if (second && !second.is && head.stop === ',' && second.line === head.line && re(`(?:^| )(?:with|from|by|for) ${NAME}$`, 'u').test(head.t) && re(`^${NAME} (?:and|&) ${NAME}$`, 'u').test(second.t) && head.t.length + second.t.length < 70 && !['wedding', 'hiring'].includes(occasion)) { head.t += `, ${second.t}`; head.stop = second.stop; second.is = 'head' }
  if (second && !second.is && head.stop === ',' && /^(?:\p{L}|\p{Ll}\S*) (?:and|or|&) (?:\p{L}|\p{Ll}\S*)$/u.test(second.t) && head.t.length + second.t.length < 44 && !eats) { head.t += `, ${second.t}`; head.stop = second.stop; second.is = 'head' }
  /** The day and time at the end, the front or the middle of what it is, when what is left of it still says the same. */
  function peel(piece) {
    for (let n = 0; n < 4; n += 1) {
      const end = AT_END.exec(piece.t), mid = end ? null : AMID.exec(piece.t), front = end || mid ? null : IN_FRONT.exec(piece.t)
      const [left, run, right = ''] = end ? [end[1], end[2]] : mid ? [mid[1], mid[2], mid[3]] : front ? [front[2], front[1]] : []
      // "New Year's Eve party" is what it is called, and the day it is on
      if (front && holds(run).days[0]?.day.holiday) { if (!dayText && holds(run).days[0].day.iso) { day = holds(run).days[0].day; dayText = day.print } return }
      // "Taco Tuesday", "Soup Sunday", and what heads a menu: a name with its day in it
      const weekday = (end || mid) && /^\s*(?:mon|tues|wednes|thurs|fri|satur|sun)day(?=\s*$|[\s,]+\D?\d)/iu.exec(full(run))?.[0].trim(), dated = weekday && re(D, 'u').exec(run)?.[0]
      if (dated && !holds(run).days[0]?.day.iso && holds(run).days.length === 1 && (!/\s/.test(left.trim()) && flat(left.trim())[0] === flat(weekday)[0] || eats && piece.stop === ':')) {
        const where = right && !places.name && !places.address ? whereIs(right, full) : null
        if (where) Object.assign(places, where)
        else if (right) return
        if (free(holds(run))) { take(holds(run)); piece.t = `${left.trim()} ${dated}` }
        return
      }
      // ("5/8 8-2 & 5/9 9-12": two days are one thing they said)
      if (run && re(D, 'u').test(`${left}${right}`)) return
      if (!run || !left?.trim() || !re('[\\p{L}\\p{N}]', 'u').test(left)) return
      const has = holds(run), before = left.trim().replace(/[\s,–-]+$/u, '')
      if (!free(has) || combined || (front ? !has.days[0].day.iso || /^(?:is|was|are|and|or|at|to|we|through|will|has)(?!\p{L})/iu.test(left) : HANGS.test(before))) return
      if (right) {
        const where = whereIs(right, full)
        if (where && !places.name && !places.address) Object.assign(places, where)
        else if (/^(?:with|hosted by|featuring) \S/iu.test(right)) extra.push({ ...piece, t: right, n: piece.n + 0.5, is: null })
        // "bake sale fri from 11:30 to 1 in the cafeteria all proceeds to the library", "garage sale this saturday 8am to 2pm 1420 Maple Ave rain or
        // shine", with no mark in it: what it is, when, and the rest of their words as a line of their own
        else if (!front && re(`(?:^|[^\\p{L}])${GATHERING}$`).test(before) && re(`^(?:${STREET}|(?:in|at|on|near|behind|outside|all|free|rain|bring|no|proceeds|tickets|everyone|kids)(?!\\p{L}))`).test(right)) {
          const [, street, more] = re(`^(${STREET})[\\s,]*(.*)$`, 'su').exec(right) ?? []
          if (street && !places.name && !places.address) places.address = full(street)
          const line = street && places.address === full(street) ? more : right
          if (line) extra.push({ ...piece, t: line, n: piece.n + 0.5, is: null })
        }
        else return
      }
      take(has); piece.t = before
    }
  }
  const places = { name: null, address: null, town: null }
  for (const piece of pieces) if (piece.street) places.address = piece.street
  if (head && !(eats && re(PRICE, 'u').test(head.t))) peel(head)
  if (head && GENERIC.test(full(head.t)) && !dayText) { const next = rests()[rests().indexOf(head) + 1]; if (next) peel(next) }
  // ("Together with their families, Hannah and Marcus invite you to celebrate their marriage on Saturday, May 22 at 4": the line that asks people to come says when)
  if (!dayText && !time) { const asks = rests().find((piece) => piece !== head && /(?<!\p{L})(?:invites? you to|requests? the (?:pleasure|hono[u]?r) of your)(?!\p{L})/iu.test(piece.t)); if (asks) peel(asks) }
  // "April 18 at our house": a day and a place, and nothing else
  for (const piece of open()) {
    if (piece === head || combined) continue
    const front = re(`^(${RUN})[\\s,]+(.+)$`).exec(piece.t), end = front ? null : AT_END.exec(piece.t), [run, left] = front ? [front[1], front[2]] : end ? [end[2], end[1]] : []
    const where = run && left?.trim() && whereIs(left.trim(), full)
    if (!where || places.name || places.address || !free(holds(run)) || LATER.test(piece.t)) continue
    take(holds(run)); Object.assign(places, where); piece.is = 'when'
  }
  // no time of its own, but right after the day when the doors open or the show starts: that is said as they said it
  if (!time && !combined) {
    const run = []
    for (const piece of open()) if (piece !== head && DOING.test(piece.t) && (run.length ? piece.n === run.at(-1).n + 1 : pieces[piece.n - 1]?.is || (dayText && pieces[piece.n - 1] === head))) run.push(piece); else if (run.length) break
    if (run.length) { time = full(run.map(({ t }) => t).join(', ')); for (const piece of run) piece.is = 'when' }
  }

  // ---- where: a piece of its own first, then the end of what it is
  let after = null
  const next_ = (piece) => after && piece.n === after.n + 1 && piece.line === after.line
  const state = (piece) => { const next = pieces[piece.n + 1]; return next && !next.is && next.line === piece.line && (STATE.test(tidy(full(next.t))) || COUNTRY.test(tidy(full(next.t)))) }
  for (const piece of open()) {
    if (piece === head && !AT.test(full(piece.t)) || LATER.test(piece.t) || (eats && dishOf(piece.t, full))) { after = null; continue }
    // "Asheville, NC": a town and its state are one place
    if (piece !== head && state(piece) && (places.address || places.name ? next_(piece) && !places.town : true) && TOWN.test(tidy(full(piece.t))) && (/^New \p{Lu}/u.test(full(piece.t).trim()) || !NOBODY.has(flat(full(piece.t).trim().split(' ')[0])))) { places[places.address || places.name ? 'town' : 'name'] = `${tidy(full(piece.t))}, ${tidy(full(pieces[piece.n + 1].t))}`; pieces[piece.n + 1].is = 'where'; piece.is = 'where'; after = pieces[piece.n + 1]; continue }
    const where = whereIs(piece.t, full) ?? (labeled && !places.name && !places.address && flat(tidy(full(piece.t))) === flat(`at ${labeled}`) ? { name: capital(labeled) } : null), follows = next_(piece)
    const said = tidy(full(piece.t)), next = pieces[piece.n + 1]
    // "Apt. 4, 9 King St.", "88 Lake Street, Suite 4": one address
    if (UNIT.test(said) && (follows && (places.address || places.name) || next && !next.is && re(`^${STREET}$`, 'u').test(next.t) && !places.address)) {
      if (follows) places.address = [places.address, said].filter(Boolean).join(', '); else { places.address = `${said}, ${full(next.t)}`; next.is = 'where' }
      piece.is = 'where'; after = follows ? piece : next; continue
    }
    if (piece.is) { after = piece; continue }
    // what stands right before a town and its code is the address, whatever it is called: "Damrak 1, 1012 LG Amsterdam"
    if (piece !== head && !where && !places.address && !places.name && next && !next.is && next.line === piece.line && re(`^${STREET}$`, 'u').test(next.t) && /^The \p{Lu}[\p{L}'’-]+(?: (?:(?:and|&|of|the) )?\p{Lu}[\p{L}'’-]+){0,3}$/u.test(said)) { places.name = said; piece.is = 'where'; after = piece; continue }
    if (piece !== head && !where && !places.address && next && !next.is && next.line === piece.line && POSTED.test(tidy(full(next.t))) && /^(?:\d|\p{Lu})/u.test(said) && said.split(' ').length < 7 && !re(FACT, 'u').test(piece.t)) { places.address = said; piece.is = 'where'; after = piece; continue }
    if (follows && (places.address || places.name) && (POSTED.test(said) || places.town && REGION.test(said))) { places.town = [places.town, said].filter(Boolean).join(', '); piece.is = 'where'; after = piece; continue }
    if (where?.name && !places.name && !(places.address && !follows && piece.n > (after?.n ?? 0) + 3)) { places.name = where.name; if (where.address) places.address ??= where.address; piece.is = 'where'; after = piece } else if (where?.address && !places.address) { places.address = where.address; piece.is = 'where'; after = piece } else if (follows && !places.town && (TOWN.test(said) || re(`^\\p{Lu}[\\p{L}'’.-]{1,24} \\d{5}$|^\\p{Lu}{2} \\d{5}$`, 'u').test(said)) && !NOBODY.has(flat(said.split(' ')[0])) && !NO_VENUE.test(said)) { places.town = said; piece.is = 'where'; after = piece } else after = null
    if (piece.is && piece === head) head = rests().find((one) => !one.is) ?? null
  }
  const theirs = head ? tidy(full(head.t)) : ''
  const ended = !eats && head ? placeAtEnd(head.t, full) : null
  const poss = ended ? re(`^(${NAME})['’]s?$`, 'u').exec(ended[1])?.[1] ?? null : null
  const isSchool = ended ? /(?:School|Elementary|Academy|College|University|High)$/u.test(ended[1]) : false
  let title_ = theirs
  if (ended && !(poss && occasion === 'dinner') && !(isSchool && places.name) && occasion !== 'hiring') {
    if (/^\d/.test(ended[1])) places.address ??= ended[1]
    else if (!places.name) places.name = ended[1]
    if (places.name === ended[1] || places.address === ended[1]) [title_] = ended
  }
  // "The Boathouse", "Nonna's" with no word before it: the last thing they said, when a day or a time stands before it
  if (!places.name && !places.address && !eats && (dayText || time)) {
    const others = open().filter((piece) => piece !== head), last = others.at(-1)
    const named = (piece) => {
      const said = tidy(full(piece.t)), free = said.length <= 40 && !piece.stop.startsWith('!') && !re(TURNS).test(said) && !/ (?:is|are|speaks|plays|sings|only|welcome|free)$/iu.test(said)
      if (!free) return false
      if (/^[Tt]he \p{Lu}[^.]*$/u.test(said) && !/^the \p{Lu}\p{L}+s$/u.test(said)) return !/^The (?:End|Best|Big|Same|Whole|More|First|Last|New)(?!\p{L})/u.test(said) || piece === last
      if (piece !== last && pieces[piece.n - 1]?.is !== 'when') return false
      if (NOBODY.has(flat(said.split(' ')[0]).replace(/s$/, '')) || (re(`(?:and|&) ${NAME}$`, 'u').test(said) && !/ & (?:Co|Sons|Daughters)\.?$/u.test(said))) return false
      if (re(`^${PIECE}(?: ${PIECE}){0,2}['’]s$`, 'u').test(said)) return true
      return / & (?:Co|Sons)\.?$/u.test(said) || (piece === last && /^\p{Lu}[\p{L}'’.-]* \p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*)?$/u.test(said) && !(head && GENERIC.test(theirs)) && !['birthday', 'shower', 'memorial'].includes(occasion))
    }
    const found = others.find(named)
    if (found) { places.name = tidy(full(found.t)); found.is = 'where' }
  }
  const near = places.name ?? places.address, far = places.name && places.address ? [places.address, places.town].filter(Boolean).join(', ') : places.town
  const place = near ? [capital(near), far].filter(Boolean).join('\n') : null

  // ---- who
  const lines = open(), texts = [title_, ...lines.filter((piece) => piece !== head).map((piece) => full(piece.t).trim())].filter(Boolean)
  const sentence = (n) => pieces.filter((piece) => piece.line === n && piece.is !== 'reply').map(({ t }) => t).join(', ')
  const spoke = [...new Set(pieces.map(({ line }) => line))].map((n, i) => [i ? '' : what, sentence(n)].filter(Boolean).join(i ? '' : ' of '))
  const pair = tongue?.id === 'other' || ['hiring', 'open', 'memorial', 'other', 'birthday', 'shower', 'dinner', 'school'].includes(occasion) || eats ? null
    : pairIn({ lines: spoke, pieces: lines.map((piece) => full(piece.t).trim()), whole: [what, rest].filter(Boolean).join(' for '), occasion, tongue, may: (!kind || kind === 'invitation') && lines[0] === head })
  const honored = honoredIn([[what, title_].filter(Boolean).join(what && !/^(?:turning|is)/u.test(title_) ? ' for ' : ' '), ...texts], occasion)
  const name = pair ? pair.join(' and ') : honored
  const wholeSaid = full([what, rest].filter(Boolean).join(', '))
  const host = poss ?? re(`(?<!\\p{L})(?:at|by|chez) (${NAME})['’]s(?! \\p{Lu})(?!\\p{L})`, 'u').exec(wholeSaid)?.[1] ?? null
  const inside = ended && !poss && !HOME.test(ended[1]) && /^(?:The )?\p{Lu}/u.test(ended[1]) ? ended[1] : null
  const maker = nameIn(re(`^(${FIRMS}(?:['’]s)?(?: \\p{Lu}[\\p{L}'’-]*)*) (?:is |are )?(?:now )?(?:hiring|open|grand)`, 'u').exec(theirs)?.[1] ?? '') ?? inside
  const school = re(`(${NAME} (?:School|Elementary|Academy|College|University|High))(?!\\p{L})`, 'u').exec(wholeSaid)?.[1] ?? null
  const hires = occasion === 'hiring' ? hiringOf({ theirs, lines, head, full, inside }) : {}

  // ---- a menu, or a list with prices
  const isDish = (piece) => piece.stop !== ':' && dishOf(piece.t, full)
  // "Mains: lasagna 15": what stands before a second colon heads the dishes under it, and so does the first one then
  const heads = eats ? lines.filter((piece) => piece.stop === ':' && !holds(piece.t).times.length) : []
  const priced = eats || re(PRICE, 'u').test(rest) ? lines.flatMap((piece) => (piece === head && !eats ? [] : [[piece, heads.length > 1 && heads.includes(piece) ? { name: capital(tidy(full(piece.t))), price: '' } : isDish(piece)]])).filter(([, dish]) => dish && (eats || !/\d$/.test(dish.price) || /^\D/.test(dish.price))) : []
  let dishes = priced.map(([, dish]) => dish)
  if (eats && !dishes.length) { const list = lines.filter((piece) => piece !== head); if (list.length > 1) { dishes = list.map((piece) => ({ name: capital(full(piece.t)), price: '' })); for (const piece of list) piece.is = 'dish' } }
  if (!eats && (dishes.length < 2 || !dishes.every(({ price }) => /\D/.test(price)))) dishes = []
  else for (const [piece] of priced) piece.is = 'dish'
  // ("menu: soup 5, salad 8" does not say what the place is called)
  if (head?.is === 'dish') { head = null; title_ = '' }

  // ---- what it says largest, and what is left to say
  const bang = head && title_ === theirs && /^[!?]/.test(head.stop) ? head.stop[0] : ''
  let title = /^(?:me|us|yes|no|ok|you)$/iu.test(title_) ? '' : headline(title_), kicker = what ? headline(full(what)) : ''
  if (/^me and /iu.test(title) && kicker) title = ''
  if (!title) { title = kicker; kicker = '' }
  if (occasion === 'hiring' && hires.team && !/hiring|wanted|hire|need|looking|join/iu.test(title)) title = hires.team
  let left = [...open().filter((piece) => piece !== head), ...extra].sort((a, b) => a.n - b.n)
  // "our wedding, Sam and Alex": who it is says more than what it is
  const who = GENERIC.test(title) ? left.find((piece) => { const said = tidy(full(piece.t)); if (/^(?:hosted|given|thrown|organi[sz]ed|by|with|from|love)(?!\p{L})/iu.test(said)) return false; return pair ? pair.every((one) => said.includes(one)) && said.length < 60 : name && said.includes(name) && said.length < 60 }) : null
  if (who) { kicker ||= title; title = capital(tidy(full(who.t))); left = left.filter((piece) => piece !== who) }
  if (eats && !title) title = /(?<!\p{L})menu(?!\p{L})/iu.test(whole) ? capital(tidy([full(what), 'menu'].filter(Boolean).join(' '))) : ''
  if (eats && dishes.length && !title_ && what) title = capital(tidy(`${full(what)} menu`))
  if (!title && left.length && !(eats && (left[0].n > 0 || /\d/.test(full(left[0].t))))) { const [first] = left; title = capital(tidy(full(first.t))); left = left.slice(1) }
  if (title && GENERIC.test(title) && !left.length && !kicker && !dayText && !time && !place && !reply) title = ''
  if (title === kicker) kicker = ''
  if (title && !/[!?.]$/.test(title)) title += bang
  const about = linesOf(left, full) || null
  // the day or the time that stands inside a line and nowhere else: a design with a place for it may use it
  const inLines = holds([head?.t ?? '', ...left.map(({ t }) => t)].join(' ')), own = []
  const deadline = (sign) => re(`(?<!\\p{L})(?:by|until|till|before|after|since|ends?|closes?|due|deadline|last seen|found|lost|rain date|from)(?: on| at)? ?(?:${T} ?)?${sign}`).test([head?.t ?? '', ...left.map(({ t }) => t)].join(' ; '))
  if (!dayText && inLines.days.length === 1 && !deadline(inLines.days[0].sign)) { day = inLines.days[0].day; dayText = day.print; own.push('day') }
  if (!time && !combined && inLines.times.length === 1 && head && holds(head.t).times.length === 1 && !deadline(inLines.times[0].sign)) { time = inLines.times[0].said; own.push('time') }

  // the place that stands inside a line of theirs and nowhere else ("apply at Rosie's Diner", "1420 Maple Ave rain or shine"): nobody is told it was not found
  if (!place && re(`${STREET}|(?:\\p{Lu}[\\p{L}'’.-]+ ){1,3}(?:${PLACE_NOUN})(?!\\p{L})|(?<!\\p{L})(?:in|at) (?:the|our|my) (?:${VENUE})(?!\\p{L})`, 'u').test([title_, reply ?? '', ...left.map(({ t }) => t)].join(' ; '))) own.push('place')
  const at = time && (/^from .*(?:to|-|–|until|till)/iu.test(time) ? time.replace(/^from /i, '') : time)
  const work = !kind && !dishes.length && !dayText ? left.find((piece) => /^\p{Ll}/u.test(piece.t) && !/^(?:on|at|in) /u.test(piece.t)) : null
  const phone = read.facts.find(({ kind: is }) => is === 'phone')?.said ?? null
  const pairTold = pair && !what && !(kind && kind !== 'invitation') && occasion === null
  const answer = done({
    names: pair ? [...pair, ...(tongue ? [tongue.and] : [])] : null, name: eats ? title : name, age: ageIn([what, ...texts].map((one) => full(one)).join(', ')), host: host ? `${host}’s` : null, to: name,
    team: occasion === 'hiring' ? hires.team : maker, school, jobs: hires.jobs, day: dayText, time: at, hours: [dayText, at].filter(Boolean).join(', '), place,
    reply: reply && capital(tidy(reply)), phone, work: work && full(work.t), number: /^(\d{1,5}) \p{Lu}/mu.exec(place ?? '')?.[1] ?? null, dishes: dishes.length ? dishes : null,
    title: title || null, what: kicker || null, about,
  }, {
    day, own, looks: looks.map((piece) => full(piece.t)), occasion: occasion ?? (pairTold ? 'wedding' : null),
    // a line that may hold what was not found: then it is never said that they did not say it
    loose: left.length > 0 || Boolean(ended && !place) || / (?:at|in|on|near|by) /iu.test(title), timed: combined || inLines.times.length > 0 || Boolean(time), dated: Boolean(dayText) || inLines.days.length > 0,
    reached: of([head?.t ?? '', ...left.map(({ t }) => t)].join(' ')).some(({ kind: is }) => ['phone', 'email', 'site'].includes(is)), many: / (?:and|&) /.test(name ?? ''), lines: left.length,
  })
  return answer
}

/** Who is hiring, as they said it ("We're hiring", "Alder & Finch is hiring"), and for what. */
function hiringOf({ theirs, lines, head, full, inside }) {
  const said = re("^(.{1,60}?(?:(?: is| are|['’]re|['’]s) (?:now )?|(?:^|\\s)now )hiring)(?!\\p{L})").exec(theirs)?.[1] ?? null
  const team = said ? (/^(?:we|they)(?:\s|['’])/iu.test(said) && inside ? `${inside} is hiring` : capital(said)) : re(`^(${FIRMS}(?:['’]s)?(?: \\p{Lu}[\\p{L}'’-]*)*) (?:needs?|wants?|is looking|seeks?)`, 'u').exec(theirs)?.[1] ?? null
  const next = lines[lines.indexOf(head) + 1], listed = next && /^(?:an? |one |two |three |four |five |\d+ |some |part-time |full-time |experienced )?[\p{Ll}][\p{L} &,-]{2,60}$/u.test(full(next.t).replace(/^(?:A|An|One|Two|Three|Four|Five|Some|Part|Full|Experienced)(?=[ -])/u, (one) => one.toLowerCase())) && !/^(?:apply|call|send|no|must|we|you|good|great|flexible|paid|tips|start|come|bring|weekends|nights|mornings|full training)(?!\p{L})/iu.test(full(next.t)) ? tidy(full(next.t)) : null
  const job = /(?:hiring|hire|wanted:?|looking for|needs?|seeks?|seeking) (?:for )?((?:an? |one |two |three |some |\d+ )?(?!for|at|in|on|now|people|staff$)[^,.\n]+)/iu.exec(theirs)?.[1] ?? null
  return { team: /^(?:We|They|I|You|He|She|It)$/u.test(team ?? '') ? null : team, jobs: job ? capital(tidy(job.replace(/ (?:at|in|for|on|near) (?=\p{Lu}|the |our |\d).*$/u, ''))) : listed ? capital(listed) : null }
}

/** A greeting card: its greeting, everything else they want to say, and how they sign it. */
function cardOf({ what, rest, full, whole, done }) {
  const signed = /(?:^|[\s,.;–-])(?:(?:(?:[Ww]ith )?(?:(?:[Aa]ll )?(?:our|my) )?[Ll]ove,? |[Aa]ll our love,? )(?:from )?|[Ff]rom |[Ss]igned,? )((?:\p{Lu}|the [\p{Lu}\ue000-\uf8fe]|all of|your |class |\p{Ll}+ \d)[^,.;\n]{0,80})[.!]?\s*$/u.exec(rest)
  const dash = signed ? null : /(?:[.!?,]\s*|\s)[-–—] ?(\p{Lu}[^,.;\n]{0,60})\s*$/u.exec(rest)
  const closed = signed || dash ? null : /(?:^|[.!,;\n]\s*)((?:[Ww]armly|[Yy]ours(?: truly| sincerely)?|[Ss]incerely|(?:[Bb]est|[Kk]ind|[Ww]arm)(?: wishes| regards)|[Cc]heers|[Hh]ugs(?: and kisses)?|[Ww]ith (?:thanks|gratitude|love and thanks)),? (?:from )?)((?:\p{Lu}|the \p{Lu}|all of|your )[^,.;\n]{0,80})[.!]?\s*$/u.exec(rest)
  const from = signed ?? dash ? tidy(full((signed ?? dash)[1])) : closed ? tidy(full(closed[2])) : null
  const ends = signed ?? dash ?? closed, said = ends ? rest.slice(0, ends.index + (/^[.!?]/.test(ends[0]) ? 1 : 0)) : rest, words = full(said).trim()
  const signature = closed ? `${capital(tidy(closed[1].replace(/ from $/u, '')))}, ${from}` : signed && /love/i.test(signed[0]) ? `Love, ${from}` : null
  const greeting = greetingOf(full(what))
  const found = re(`^(?:[Ff]or |[Tt]o )?(?:${PERSON})(?=\\s*(?:$|[,.;!\\n]| for | on ))`, 'u').exec(tidy(words)), person = personOf(found)
  const to = person && !/^(?:My|Our) \p{Ll}+ (?:is|are)/u.test(person) ? person : null
  const thanked = personOf(re(`(?<!\\p{L})(?:[Tt]hank you,?(?: so much,?)?|[Tt]hanks,?|[Cc]ongratulations,?|[Dd]ear|[Hh]appy birthday,?|for) (?:${PERSON})(?!\\p{L}|['’]s)`, 'u').exec(words))
  const why = /(?<!\p{L})thank/iu.test(whole) ? tidy(/(?:^|[\s,])(for (?!\p{Lu}|me(?!\p{L})|my \p{L}+(?:$|[,.;\n])|our \p{L}+(?:$|[,.;\n]))[^.;\n]+)/u.exec(words)?.[1] ?? '') : ''
  let title, about
  if (greeting) {
    // ("my mom" is Mom; "my neighbors downstairs" stand as they were said)
    const mine = to && /^(?:My|Our) \p{Ll}/u.test(to), called = mine ? (to.split(' ').length === 2 ? capital(to.split(' ')[1]) : null) : to
    const after = called ? tidy(tidy(words).slice(found[0].length)) : tidy(words)
    title = called ? `${greeting}, ${called}` : greeting
    about = after ? capital(after) : ''
  } else [title, about] = spoken(capital(said.trim().replace(/\s*[,;]$/, '') || what), full)
  return done({ title, about, to: (to ?? thanked)?.replace(/^(?:My|Our) (\p{Ll})/u, (all, letter) => letter.toUpperCase()), name: to ?? thanked, why: why && `${capital(why)}.`, from: signature ?? (from && capital(from)), sign: signature }, { loose: Boolean(about), greeted: Boolean(greeting) })
}

/** A business card: whose it is, what they do, and every way to reach them. */
function tradeOf({ what, pieces, full, of, occasion, done }) {
  const plain = pieces.filter((piece) => !piece.is), reach = plain.filter((piece) => re(CONTACT, 'u').test(piece.t)), others = plain.filter((piece) => !reach.includes(piece))
  const streets = others.filter((piece) => re(STREET, 'u').test(piece.t) || LOOSE_ADDRESS.test(full(piece.t)))
  const words = others.filter((piece) => !streets.includes(piece))
  // "Smith, Lee & Park" is one name
  if (words[1] && re(`^${NAME} (?:&|and) ${NAME}$`, 'u').test(full(words[1].t)) && /^\p{Lu}[\p{L}'’-]+$/u.test(full(words[0].t))) words.splice(0, 2, { ...words[0], t: `${words[0].t}, ${words[1].t}` })
  const [first, ...more] = words, name = first ? capital(tidy(full(first.t))) : what ? headline(full(what)) : null
  const work = more[0] ? tidy(full(more[0].t)) : null
  // a phone goes where a phone goes; what else reaches them, and every other line, stands under where they work
  const facts = reach.flatMap((piece) => of(piece.t).filter(({ kind: is }) => ['phone', 'email', 'site'].includes(is))), bare = reach.every((piece) => contactOnly(piece.t))
  const first_ = facts.find(({ kind: is }) => is === 'phone') ?? facts[0], phone = bare ? first_?.said ?? null : null
  const town = [...streets, ...more.slice(1)].sort((a, b) => a.n - b.n).map((piece) => tidy(full(piece.t)))
  const place = [...town, ...(bare ? facts.filter((fact) => fact !== first_).map(({ said }) => said) : reach.map((piece) => tidy(full(piece.t))))].filter(Boolean).join('\n')
  return done({ name, title: name, work, phone, place, reply: null, number: /^(\d{1,5}) \p{Lu}/mu.exec(place)?.[1] ?? null }, { occasion, loose: more.length > 1, reached: facts.length > 0 })
}
