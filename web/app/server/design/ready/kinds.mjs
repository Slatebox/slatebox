// What a person asks to have made, by name: "a newsletter for my church" is a newsletter, never an "announcement". The words are
// read by code in five languages (kinds-list.mjs); the agent's own short label (request.mjs DESIGNS) is read as a hint, and the
// words make it exact: "card" and "for my dad's 70th birthday" is a birthday card. Pure, server only.
//
//   askedKind(text, { open })     the kind a message asks for and nothing else, or null. open: on an empty slate the name alone is asking
//   readyAsk(text, { open })      the same as a design the other ways know too: { id, label, kindId }, when a family lays it out
//   plainAsk(text, { open })      readyAsk where the words plainly ask to have it made; what only sounds like a design is the agent's to read
//   kindFor(design)               the kind of a design ({ id, label, words, known }), its label and its words together, or null
//   familyOf(kind)                { family, own }: the layouts that hold it; own: false when it is made as its nearest relative
import { OURS, plain } from '../../../imports/api/common/design/lang.mjs'
import { inUse } from './in-use.mjs'
import { LIST, TWO_WAYS } from './kinds-list.mjs'
import { FAMILIES } from './lib/families.mjs'
import { daysSaid, tellsAWeek } from './said.mjs'

export const KINDS = Object.freeze(LIST.map(([id, name, page, words, question, where]) => Object.freeze({ id, name, page: page || null, words, ask: question?.[0] ?? null, quick: question?.[1] ?? [], elsewhere: where === 'elsewhere' })))
const BY_ID = new Map(KINDS.map((kind) => [kind.id, kind]))
export const kindById = (id) => BY_ID.get(id) ?? null

// ---- who is laid out with whose layouts --------------------------------------------------------------------------------

// Only where the relative says everything the kind has to say. A raffle ticket is no flyer, a resume no letter.
const NEAR = { newspaper: 'news', 'grand-opening-flyer': 'event', 'tournament-poster': 'event', 'real-estate-flyer': 'event', 'campaign-flyer': 'event', 'staff-notice': 'event', 'testimonial-post': 'post' }
const OWN = new Map(Object.entries(FAMILIES).flatMap(([family, { kinds }]) => kinds.map((kind) => [kind, family])))
export const familyOf = (kind) => { const id = typeof kind === 'string' ? kind : kind?.id; return OWN.has(id) ? { family: OWN.get(id), own: true } : NEAR[id] ? { family: NEAR[id], own: false } : null }

// ---- reading ------------------------------------------------------------------------------------------------------------

export { plain }
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NAMES = (() => {
  const by = new Map()
  for (const kind of KINDS) for (const word of Object.values(kind.words).flat()) { const name = plain(word); if (!by.has(name)) by.set(name, kind.id) }
  for (const [word, id] of Object.entries(TWO_WAYS)) by.set(plain(word), id)
  return by
})()
const ANY = new RegExp(`(?<![\\p{L}\\p{N}-])(?:${[...NAMES.keys()].sort((a, b) => b.length - a.length).map(escaped).join('|')})(?:s|es|n)?(?![\\p{L}\\p{N}-])`, 'gu')
/** Some words without how they ask for a page: "Please make me a flyer for our bake sale" → "for our bake sale". */
export const unasked = (text) => String(text ?? '').split('\n').map((line) => plain(line).replace(LEAD, '').replace(ANY, ' ')).join('\n')
const named = (match) => NAMES.get(match) ?? NAMES.get(match.replace(/(?:es|s|n)$/, '')) ?? NAMES.get(match.replace(/s$/, ''))
// a name ends where its subject begins: "birthday party flyer for the poster club" is a flyer
const TURN = /[.,;:!?()\n]| (?:for|with|about|to|on|at|in|from|of|by|that|which|saying|says|announcing|and|para|por|con|com|de|del|do|da|dos|das|sobre|que|pour|avec|sur|du|des|fur|mit|uber|von|zum|zur|am) /g
// "resume" is also what classes do on Monday, and an English "curriculum" is what a school teaches: only the paper about a person's work is read
const PAPER = /^(?:$|[.,;:!?()\n]| (?:for|as|of|with|and|that|which|based|using|please|para|como|de|do|pour|comme|fur|als)\b)/, BY_THEM = /(?:^| )(?:an?|my|his|her|their|our|new|first|one[- ]page|this|un|una|mi|um|meu|une|mon|ein|einen|mein|meinen) (?:[\p{L}-]+ ){0,3}$/u
function aboutWork(words, { index, 0: match }, raw) {
  if (/^curriculums?$/.test(match)) return /currículum/iu.test(raw.normalize('NFC')) || /(?:^| )(?:mi|un|el|meu|um|o|tu|su|seu) $/.test(words.slice(0, index))
  if (!/^resumes?$/.test(match)) return true
  const before = words.slice(0, index), after = words.slice(index + match.length), last = before.trim().split(' ').at(-1)
  return PAPER.test(after) && (!before || BY_THEM.test(before) || LEAD.test(before)) && !/^(?:to|will|we|i|they|you|can|and|then|(?!sales$|business$)\p{L}+s)$/u.test(last)
}
/** The kind named first in some words, the last name of its phrase: { id, at, end } or null. */
const PRICES = /^(?:(?:(?:nuestros|mis|los) )?precios(?=.* (?:de|del|para)\b|.*\d)|(?:(?:nossos|os|meus) )?precos(?=.*\d)|(?:(?:unsere|meine) )?preise(?=.*\d)|(?:(?:nos|mes|les) )?prix(?=.*\d)|(?:our |my )?prices(?=.*\d))(?! (?:are|have|went|suben|bajan|sind|steigen))\b/
function firstNamed(text) {
  const words = plain(text), found = [...words.matchAll(ANY)].filter((m) => named(m[0]) !== 'resume' || aboutWork(words, m, String(text ?? ''))).map((m) => ({ id: named(m[0]), at: m.index, end: m.index + m[0].length })).filter(({ id }) => id)
    // ("something for linkedin saying we're hiring" says what is on it; "a saying for the wall" is one)
    .filter(({ at, end }) => words.slice(at, end) !== 'saying' || !/^ (?!(?:for|about|on|in|from|with|by)\b)[\p{L}\p{N}'"]/u.test(words.slice(end)))
  // ("precios arreglo de zapatos", "unsere Preise: ...": what it begins with is what it is, where nothing else is named)
  const prices = found.length ? null : PRICES.exec(words)
  if (prices) return { id: 'price-list', at: 0, end: prices[0].length, words }
  if (!found.length) return null
  const turn = [...words.matchAll(TURN)].map((m) => m.index).find((at) => at >= found[0].end) ?? words.length
  return { ...found.filter(({ end }) => end <= turn).at(-1), words }
}

// "make me", "i need", "can you do": how a message begins that asks for a thing
const LEAD = /^(?:(?:please|pls|hi|hey|hello|ok|okay|hola|ola|bonjour|hallo)[, ]+)*(?:(?:can|could|would|will) (?:you|u) (?:please )?|(?:puedes|podrias|puede|voce pode|pode|peux-tu|pouvez-vous|kannst du|konnen sie) )?(?:help me (?:to )?)?(?:(?:make|create|design|draw|do|write|build|start|prepare|generate|haz(?:me|nos)?|crea(?:me)?|disena(?:me)?|hacer|crear|necesito|quiero|faca|crie|criar|preciso de|quero|fais(?:-moi)?|cree(?:r|z)?(?:-moi)?|je veux|j'ai besoin d'|il me faut|mach(?:e)?|erstell(?:e)?|gestalte|ich brauche|ich mochte|wir brauchen)(?: (?:me|us|mir|uns))? |(?:i|we) (?:need|want|would like|have to make) (?:to (?:make|create|design|do) )?|(?:i|we)'d like |i'm (?:making|looking for) )/
const SMALL = /^(?:(?:an?|the|my|our|some|another|new|simple|nice|beautiful|quick|small|big|fun|cute|modern|elegant|printable|one[- ]page|un|una|uno|el|la|mi|nuestro|nuestra|um|uma|o|meu|minha|nosso|nossa|une|le|mon|ma|notre|l'|ein|eine|einen|unser|unsere|unseren|mein|meine|meinen) )*/
// "a certificate for a free massage", "certificate worth $100": what somebody gets for it, no award. Only while vouchers have pages of their own
const GOOD_FOR = /\b(?:worth|good for|redeem\w*|(?<!\b(?:smoke|drug|alcohol|tobacco|nicotine|sugar|gluten|dairy|nut|cancer|debt|accident|injury|error|screen|stress|pain|seizure)[ -])free|gratis|gratuit\w*|offert|kostenlos\w*|gift(?! (?:from god|of god|of life)\b))\b|[$€£]\s?\d|\d\s?(?:€|euros?\b|dollars?\b)/iu, AWARD = /\b(?:awards?|awarded|winn(?:er|ing)|won|best|achiev\w*|completi?\w*|attendance|participa\w*|graduat\w*|excellen\w*|reader|student|employee|volunteers?|champion\w*|premio|mejor|melhor|meilleure?|gewinner\w*|sieger\w*|honor\w*|most|first place|perfect|sober|sobriety|clean and sober|bapti[sz]\w*|christening|communion|confirmation|bautismo|bautizo|batismo|bapteme|taufe)\b/
const voucherOr = (id, text) => (id === 'certificate' && inUse('gift-certificate') && GOOD_FOR.test(String(text ?? '')) && !AWARD.test(plain(text)) ? 'gift-certificate' : id)
// words that make it work about designs, not one ("newsletter schedule", "flyer distribution plan", "poster campaign tasks")
const WORK = /\b(?:plans?|planning|campaigns?|tasks?|to-?dos?|checklist for|schedule|timeline|roadmap|backlog|kanban|retro(?:spective)?|board|workflow|process|mind ?map|agenda|tracker|pipeline|budget|survey|poll|brainstorm(?:ing)?|ideas?|strategy|strategies|calendar|template list|subscribers?|signups?|editorial)\b/
// and what asks for a table, a list or a chart about them: "table of the newsletters we sent", "which menus sell best", "found items, on a board"
const FORM = '(?:tables?|spreadsheets?|charts?|graphs?|diagrams?|overview|tabla|tabela|quadro|tableau|tabelle|ubersicht|grafico|graphique|diagramme?|diagrama|grafik)'
const SHOWS = new RegExp(`^(?:${FORM}|lists?|lista|liste) (?:of|with|about|showing|de|del|des|du|da|do|das|dos|con|com|avec|der|von|mit|uber)(?: |$)|^(?:track|compare|count|sort|rank|analy[sz]e|list) (?:our|the|my|all|these|how many) (?:[\\p{L}'-]+ ){0,3}$`, 'u')
const SHOWN = new RegExp(`(?:^|[ ,])(?:(?:as|in|on) an? (?:${FORM}|board|list)|als ${FORM}|(?:en|em|como|comme) (?:une? |um |uma )?${FORM}) ?[.!]?$`), FIGURES = /^ (?:[\p{L}'-]+ ){0,2}by (?:hour|day|week|weekday|month|quarter|year)\b|^ (?:of|from) (?:last|this|the last|the past) (?:week|month|quarter|year)(?= ?$|[.!?\n]| (?:with|and) (?:their|its|the)\b)|^ (?:engineering )?matrix\b|^: ?(?:which|welche[rsn]?|quels?|quelles?|cuales?|quais|qual)\b/u
export function askedKind(text, { open = false } = {}) {
  const words = plain(text)
  // (a resume comes with a whole working life pasted after it; anything else this long is no request for a page)
  if (!words || words.length > (firstNamed(words.slice(0, 300))?.id === 'resume' ? 16000 : 4000)) return null
  let lead = LEAD.exec(words)?.[0] ?? ''
  if (!lead && !open) return null
  // a question about one asks for none
  if (!lead && /^(?:who|what|when|where|why|how|which|is|are|do|does|did|has|have|should|quien|que|cuando|donde|como|cuales?|cuant[oa]s?|quais|qual|quant[oa]s?|wer|was|wann|wo|wie|welche[rsnm]?|qui|quand|ou|comment|quels?|quelles?|combien)\b/.test(words)) return null
  const found = firstNamed(words)
  if (!found || BY_ID.get(found.id).elsewhere) return null
  // ("I teach older people to use their phones. Need a flyer for the center.": the sentence it is asked for in)
  const from = open ? Math.max(...['. ', '! ', '? ', '\n'].map((mark) => { const last = words.lastIndexOf(mark, found.at); return last < 0 ? 0 : last + mark.length })) : 0, asks = from ? /^(?:(?:please |we |i )?need |want |looking for )/.exec(words.slice(from))?.[0] ?? LEAD.exec(words.slice(from))?.[0] : null
  if (asks) lead = words.slice(0, from) + asks
  const before = words.slice(lead.length, found.at).replace(SMALL, ''), after = words.slice(found.end)
  // what stands before the name is its own ("chess club", "ana & luis"), never another thought
  if (before && (/[.;!?\n]/.test(before) || before.split(' ').length > 6 || WORK.test(before))) return null
  if (SHOWS.test(before) || SHOWN.test(after.split('\n')[0]) || FIGURES.test(after)) return null
  // and what follows it is its subject, or nothing: "newsletter editor wanted" asks for no newsletter
  if (WORK.test(after.split(/[.,;:!?\n]/)[0].split(' ').slice(0, 4).join(' ')) || /^ (?:is|are|was|were|has|have|did|does|do|looks?|should|needs?)\b/.test(after)) return null
  return kindById(voucherOr(found.id, text))
}

// who a page is from says nothing yet of what it is about: "a newsletter for my church", "a flyer for our club"
const WHO = new Set('church parish congregation temple mosque synagogue ministry school class classroom students parents pta team club group company business office work shop store restaurant cafe bar family friends friend neighborhood neighbors community town city hoa association nonprofit organization org library gym salon studio troop band league league the my our your a an some for of and in at to small little local new big nice simple quick please month monthly weekly week year this january february march april may june july august september october november december'.split(' '))
/** What its kind would be asked when nothing says yet what a page is about (it is made all the same, with samples), or null. */
export function askFirst(text) {
  const kind = askedKind(text, { open: true })
  if (!kind?.ask || !familyOf(kind) || !inUse(kind)) return null
  const words = plain(text), found = firstNamed(words), rest = `${words.slice(LEAD.exec(words)?.[0].length ?? 0, found.at)} ${words.slice(found.end)}`.match(/[\p{L}\p{N}']+/gu) ?? []
  return rest.every((word) => WHO.has(word)) ? { question: kind.ask, quick: kind.quick } : null
}

const LABEL_OF = { news: 'newsletter', event: 'flyer', invite: 'invitation', post: 'post', list: 'menu', cover: 'cover', card: 'card', business: 'business card', resume: 'resume', certificate: 'certificate', program: 'program', week: 'schedule', voucher: 'gift certificate' }
export function readyAsk(text, options) {
  const kind = askedKind(text, options), held = kind && inUse(kind) && familyOf(kind)
  if (!held) return null
  const label = kind.id === 'poster' ? 'poster' : kind.id === 'social-story' ? 'story' : LABEL_OF[held.family], id = held.family === 'voucher' ? 'gift-card' : label.replace(' ', '-')
  // ("we are hiring a barista flyer" names a flyer, and says which)
  const nearer = GENERAL.has(kind.id) || kind.id === 'sale-flyer' ? exact(LABELS[id], plain(text)) : null
  return { id, label, kindId: nearer && familyOf(nearer)?.family === held.family ? nearer : kind.id }
}

// "Open rates of our newsletters", "Menu items nobody ordered", "Os convites que voltaram" are about designs and ask for none, and no list of
// words ends that. So without an agent's word a page is made only for a verb of making ("make me a flyer …") with the thing right behind it,
// or for one thing named first, as what is wanted: "Flyer for our open day", "Speisekarte für unser Restaurant", "A menu: soup 6". "The" and
// "our" name one there is, more than one is a pile of them. Anything else the agent reads, and one it calls a design gets the same page.
const ONE = /^(?:(?:an?|another|new|simple|nice|beautiful|quick|small|big|fun|cute|modern|elegant|printable|one[- ]page|un|una|uno|um|uma|une|ein|eine|einen) )*$/
const JOINS = /(?:^| )(?:of|about|from|with|for|on|by|que|de|del|da|do|das|dos|des|du|sobre|sur|para|pour|von|vom|uber|mit|fur|our|the|all|their|these|those|unsere[rnms]?|alle[rn]?|die|der|den|nuestr[oa]s|los|las|noss[oa]s|os|as|nos|les)(?= |$)/
// ("Flyer, die noch verteilt werden": those that are there)
const AS_WANTED = /^(?:$|[.;:!?(\n]|,(?! (?:die|der|das|den|deren|which|that|who|whose|que|qui|dont|auf die|a los que) )| (?:for|with|to|at|in|on|about|saying|para|con|com|a|pour|avec|fur|furs|mit|zum|zur|zu|am|an|da|do|del|de la|de l'|d')(?= |$))/
function plainlyAsked(text) {
  const words = plain(text), found = firstNamed(words), lead = (LEAD.exec(words) ?? /^j'ai besoin d'/.exec(words))?.[0] ?? ''
  if (!found) return false
  if (lead) return !JOINS.test(words.slice(lead.length, found.at).replace(SMALL, ''))
  return ONE.test(words.slice(0, found.at)) && NAMES.has(words.slice(found.at, found.end)) && AS_WANTED.test(words.slice(found.end))
}
// Italian names of what we have finished pages for. Only these words by themselves are read ("invito a tutti" is a sentence, in Spanish too), and they
// are on the server alone: the start page has no room for them.
const ITALIAN = Object.freeze({
  invito: 'party-invitation', 'invito a una festa': 'party-invitation', 'invito di compleanno': 'birthday-invitation', 'invito di matrimonio': 'wedding-invitation', 'partecipazione di nozze': 'wedding-invitation',
  volantino: 'event-flyer', locandina: 'poster', manifesto: 'poster', 'biglietto da visita': 'business-card', attestato: 'certificate', certificato: 'certificate',
  'biglietto di auguri': 'greeting-card', 'biglietto di compleanno': 'birthday-card', 'biglietto di natale': 'holiday-card', 'biglietto di ringraziamento': 'thank-you-card',
})
const ITS_ASKING = /^(?:(?:per favore|fammi|facci|crea(?:mi)?|fai|prepara(?:mi)?|disegna(?:mi)?|vorrei|voglio|mi serve|ho bisogno di) )*(?:(?:un|uno|una|il|la|lo) )?| (?:per favore|grazie)$/g
/** The kind some words name when they are an Italian name of one and nothing more ("fammi una locandina"), or null. "Menù" is Italian by its accent. */
export function italianName(words) {
  const said = String(words ?? '').replace(OURS, '').trim().replace(/[.!]+$/, '').toLowerCase().normalize('NFC'), bare = plain(said).replace(/\s+/g, ' ').replace(ITS_ASKING, '').trim()
  return kindById(Object.hasOwn(ITALIAN, bare) ? ITALIAN[bare] : bare === 'menu' && said.includes('menù') ? 'menu' : null)
}
const italianAsk = (text) => { const kind = italianName(text), held = kind && inUse(kind) && familyOf(kind); if (!held) return null; const label = kind.id === 'poster' ? 'poster' : LABEL_OF[held.family]; return { id: label.replace(' ', '-'), label, kindId: kind.id } }
export const plainAsk = (text, options) => italianAsk(text) ?? (plainlyAsked(text) ? readyAsk(text, options) : null)

// ---- the agent's label, made exact ----------------------------------------------------------------------------------------

const DEAD = /\b(?:memorial|funeral|in (?:loving )?memory|celebration of life|vigil|remembrance|condolences?|sympathy|en memoria|condolencias|pesames|falecimento|obseques|condoleances|trauer\w*|beileid)\b/
const says = (pattern) => (words) => pattern.test(words)
const DEAD_SAYS = says(DEAD), BIRTHDAY = says(/\b(?:birthday|b-?day|turning \d+|turns \d+|cumple\w*|aniversario de \d+|anniversaire|geburtstag\w*|quinceanera|sweet (?:16|sixteen)|\d+(?:st|nd|rd|th) birthday)\b/), WEDDING = says(/\b(?:wedding|marry|marriage|getting married|boda|casamento|mariage|hochzeit|nozze|we're getting married)\b/)
const THANKS = says(/\b(?:thank(?:s| you)|gracias|obrigad[oa]|merci|danke|agradec\w+)\b/), HOLIDAY = says(/\b(?:christmas|xmas|hanukkah|kwanzaa|diwali|eid|easter|new year|holidays?|navidad|natal|noel|weihnacht\w*|ostern|pascua|paques)\b/)
// label → [[when the words say so, kind], …, the kind when they do not]
const LABELS = {
  newsletter: [[says(/\b(?:class|classroom|school|teacher|grade|kindergarten|clase|escuela|turma|escola|classe|ecole|klasse|schule)\b/), 'class-newsletter'], 'newsletter'],
  flyer: [[says(/\b(?:lost|missing|found)\b.*\b(?:cat|dog|pet|puppy|kitten|parrot|bird|rabbit|tortoise)\b|\b(?:cat|dog|pet)\b.*\b(?:lost|missing)\b|\bperdid[oa]\b|\bentlaufen\b/), 'lost-pet-flyer'], [says(/\b(?:hiring|help wanted|join our team|now hiring|job opening|se busca personal|contratamos|recrut\w+|wir suchen|stellenangebot)\b/), 'hiring-flyer'], [says(/\b(?:fundrais\w+|donat\w+|raise money|benefit for|recaudar|arrecadar|collecte|spenden\w*)\b/), 'fundraiser-flyer'], [says(/\b(?:garage|yard|moving|estate|tag) sale\b/), 'garage-sale-sign'], [says(/(?<!\b(?:bake|book|plant|rummage|jumble|craft|cookie|art|church) )\bsale\b|\b(?:\d+ ?% off|discount|clearance|rebajas|liquidacion|promocao|soldes|rabatt|ausverkauf)\b/), 'sale-flyer'], [says(/\b(?:services?|lessons?|tutor\w*|repairs?|cleaning|lawn|mowing|babysit\w*|dog walking|handyman|clases de|aulas de|cours de|nachhilfe|reparatur\w*)\b/), 'service-flyer'], 'event-flyer'],
  poster: ['poster'], sign: [[says(/\b(?:garage|yard|moving|estate|tag) sale\b/), 'garage-sale-sign'], [says(/\bsale\b|\d ?% off\b/), 'sale-flyer'], [says(/\b(?:lost|missing)\b.*\b(?:cat|dog|pet)\b/), 'lost-pet-flyer'], [says(/\b(?:break ?room|staff|office|please|no (?:parking|dogs|smoking)|out of order|closed)\b/), 'staff-notice'], null],
  invitation: [[BIRTHDAY, 'birthday-invitation'], [WEDDING, 'wedding-invitation'], [says(/\bbaby shower\b|\bgender reveal\b|\bcha de bebe\b/), 'baby-shower-invitation'], [says(/\bgraduat\w+|\bformatura\b|\babschluss\w*/), 'graduation-announcement'], 'party-invitation'],
  announcement: [[says(/\bsave the date\b/), 'save-the-date'], [says(/\b(?:born|birth of|newborn|baby (?:boy|girl)|nacimiento|nascimento|naissance|geburt)\b/), 'birth-announcement'], [says(/\bgraduat\w+|\bclass of \d+/), 'graduation-announcement'], [says(/\b(?:moving|moved|new (?:address|home|house)|relocat\w+|mudanza|nos mudamos|mudanca|demenage\w*|umzug)\b/), 'moving-announcement'], [WEDDING, 'save-the-date'], [says(/\b(?:church|parish|school|club|company|team|month'?s news|this month)\b/), 'newsletter'], [says(/\b(?:wall|door|lobby|print\w*|hang|bulletin board)\b/), 'event-flyer'], 'social-post'],
  menu: [[says(/\b(?:drinks?|cocktails?|wines?|beers?|coffee|bebidas|boissons|getranke)\b(?!.*\b(?:burgers?|tacos?|salads?|pizza|soup|entrees?)\b)/), 'drinks-menu'], [says(/\b(?:specials?|today'?s|chalkboard|especiales|plats? du jour|tageskarte)\b/), 'specials-board'], 'menu'],
  post: [[says(/\b(?:sale|\d+ ?%? off|discount|deal|rebajas|promo\w*|soldes|rabatt)\b/), 'sale-post'], [says(/\b(?:quote|verse|scripture|proverb|frase|citacao|citation|zitat)\b/), 'quote-post'], [HOLIDAY, 'holiday-post'], [says(/\b(?:event|concert|show|workshop|class|meetup|open (?:mic|house|night)|game night|evento|konzert|spectacle)\b/), 'event-post'], 'social-post'],
  story: ['social-story'], ad: ['sale-post'],
  certificate: [[says(/\b(?:student|pupil|school|class|classroom|kindergarten|grade|teacher|spelling|attendance|reader|alumn[oa]|escuela|escola|turma|eleve|ecole|classe|schuler\w*|schule|klasse)\b/), 'student-award'], 'certificate'],
  program: [[DEAD_SAYS, 'funeral-program'], [WEDDING, 'wedding-program'], [says(/\b(?:conference|training|meeting|agenda|schedule|seminar|retreat|conferencia|capacitacion|treinamento|reunion|reuniao|seance|schulung|tagung)\b/), 'event-agenda'], 'concert-program'],
  card: [[BIRTHDAY, 'birthday-card'], [THANKS, 'thank-you-card'], [HOLIDAY, 'holiday-card'], 'greeting-card'],
  cover: [[says(/\b(?:presentation|slides?|deck|keynote|pitch|presentacion|apresentacao|prasentation)\b/), 'presentation-cover'], [says(/\b(?:report|thesis|essay|term paper|science project|school project|homework|proposal|whitepaper|ensayo|informe|relatorio|rapport|bericht)\b/), 'report-cover'], [says(/\bpodcast\b/), 'podcast-cover'], [says(/\b(?:book|novel|cook ?book|libro|livro|livre|buch)\b/), 'book-cover'], null],
}
const BY_LABEL = { ...LABELS, 'gift certificate': ['gift-certificate'], 'photo book page': ['photo-page'], thumbnail: ['youtube-thumbnail'], logo: ['logo'], 't-shirt design': ['t-shirt'], 'business card': ['business-card'], resume: ['resume'], postcard: ['postcard'] }
const exact = (rows, words) => { for (const row of rows ?? []) { if (!Array.isArray(row)) return row; if (row[0](words)) return row[1] } return null }

const WORSHIP = /\b(?:order of (?:worship|service)|(?:church|worship|mass|sunday service) program|(?:hoja|programa) (?:de la misa|del culto)|programa d[ao] (?:missa|culto)|programme (?:de la messe|du culte)|gottesdienst\w*)\b/
// (what goes on in a week, by the names people give it, and when a place is open in it; a season of games, a bus or a payment plan is none)
const WEEKLY = /\b(?:(?:(?:opening|open|business|office|store|shop|library|pool|gym) (?:hours|times)|what(?:'s| is) (?:on|happening))\b[^.;\n]*\b(?:this|next|each|every|the) week\b|(?:practice|training|rehearsal|class(?:es)?|lessons?|courses?|camp|work|shift|staff|cleaning|swim(?:ming)?|workout|fitness|gym|yoga|dance|studio|therapy|volunteer|week(?:ly)?) (?:schedules?|timetables?|times|rota|roster)|(?<!\b(?:bus|train|ferry|shuttle|flight|payments?|billing|delivery|shipping|garbage|trash|meals?|diet|tv|release|posting|content|marathon) )(?:schedule|timetable|times|plan) (?:for|of) (?:(?:our|the|my|a|each|every) )?(?:\w+ ){0,3}week|(?:horarios?|planes?|plan) (?:de |del |da |do )?(?:los |las |la )?(?:entrenamientos?|ensayos?|turnos?|treinos?|ensaios?|semana)|(?:horaires?|planning) (?:des |de la |de )?(?:entrainements?|repetitions?|cours|semaine)|(?:trainings|wochen|proben|kurs|dienst|putz|stunden)plan)\b/
/** design: { label, words, known? } as designContext has it. Their words first, then the agent's label read with them. */
// in which languages a kind has each name
const TONGUES_OF = new Map()
for (const kind of KINDS) for (const [lang, names] of Object.entries(kind.words)) for (const name of new Set(names.flatMap((name) => [name.toLowerCase().normalize('NFC'), plain(name)]))) TONGUES_OF.set(name, new Set([...(TONGUES_OF.get(name) ?? []), lang]))
// ("póster" and "pôster" are told from "poster" by nothing but their accent)
const ACCENTED = [...TONGUES_OF.keys()].filter((name) => name !== plain(name))
/** The one language the kind they name has that name in: "Hochzeitseinladung" → "de". Null for "flyer", which is a word of several. */
export function nameTongue(words) {
  const said = String(words ?? '').replace(OURS, ''), found = firstNamed(said), name = found && found.words.slice(found.at, found.end).trim()
  const typed = said.toLowerCase().normalize('NFC'), its = found && typed !== plain(typed) ? ACCENTED.find((one) => typed.includes(one) && plain(one) === name) : null
  const langs = found && (TONGUES_OF.get(its) ?? TONGUES_OF.get(name) ?? TONGUES_OF.get(name.replace(/(?:es|s|n)$/, '')))
  return langs?.size === 1 ? [...langs][0] : null
}
// "Make an invitation: convite de aniversário": the page puts the button's name before theirs (make/message.mjs), and theirs is the exact one
function theirName(words) {
  const whole = firstNamed(words), rest = String(words ?? '').replace(OURS, ''), its = rest === words ? null : firstNamed(rest)
  return its && whole && familyOf(its.id)?.family === familyOf(whole.id)?.family ? its : whole
}

export function kindFor(design) {
  const italian = italianName(design?.words)
  if (italian && inUse(italian)) return italian
  if (design?.kindId && BY_ID.has(design.kindId)) return kindById(design.kindId)
  const said = plain(`${design?.words ?? ''}\n${design?.known ?? ''}`), label = String(design?.label ?? '').toLowerCase()
  const found = theirName(design?.words)?.id ?? null, read = exact(BY_LABEL[label], said)
  // the name in their words, when it is of the same family as the label or no label says anything
  const own = found && !kindById(found).elsewhere ? found : null
  // (a kind that is off is read as if it had no pages of ours: label and words are weighed as they were before there were any, so "gift
  // certificate" over "a certificate for a massage" is no award. "Program" said nothing before there were programs, and says nothing while they are off)
  const held = (one) => (one && inUse(one) ? familyOf(one)?.family : undefined), same = (a, b) => a && b && held(a) === held(b)
  const program = (one) => familyOf(one)?.family === 'program', byLabel = program(read) && !inUse(read) && !program(own) ? null : read, old = label === 'announcement'
  // (nor does a program take what they asked for by another name: "a flyer for our concert program". And "a gift card" that is labeled a card is a voucher)
  const id = !byLabel || (own && ((program(byLabel) && !program(own)) || (held(own) === 'voucher' && GENERAL.has(byLabel)))) ? own : own && ((same(own, byLabel) || old) && !GENERAL.has(own) || old && program(own)) ? own : byLabel
  // (hymns and readings in their order are no concert)
  if (id === 'concert-program' && inUse(id) && WORSHIP.test(said)) return kindById('church-bulletin')
  if ((!id || (id === 'game-schedule' && !/\b(?:games?|match(?:es)?|season|fixtures?|partidos?|jogos?|matchs|spiel\w*)\b/.test(said))) && inUse('timetable') && WEEKLY.test(said)) return kindById('timetable')
  // ("evening courses for the door: monday 5-6 pottery, wednesday 7-8 chess": nobody called it a schedule, and it is one)
  if (!id && inUse('timetable') && tellsAWeek(design?.words)) return kindById('timetable')
  // ("sign for our fruit cart, open thu to sat 9 to 2, cash only": when they are open and how to pay is a page like a poster's. "No parking" is none)
  if (label === 'sign' ? !id || SIGNS.has(id) : SIGNS.has(id)) { if (tellsHours(design?.words) && !BY_THE_ROAD.test(plain(design?.words))) return { ...kindById('poster'), name: 'Sign' } }
  return id ? kindById(voucherOr(id, design?.words)) : null
}
const SIGNS = new Set(['shop-sign', 'booth-sign'])
// (a rule or a way, for a street, a building or a building site: their hours are no opening hours)
const BY_THE_ROAD = /\b(?:(?:street|road|traffic|warning|construction|wayfinding|directional|building site) signs?|speed limit|wayfinding|no (?:entry|parking|trespassing)|baustelle|(?:betreten|zutritt|parken) verboten|parkverbot|chantier|interdit|prohibido|obras|proibido|vietato|cantiere)\b/
/** Whether a page is a sign: asked for as one, or of a kind that is one. */
export const isSign = (kind, design) => kind?.name === 'Sign' || String(design?.label ?? '').toLowerCase() === 'sign' || /-sign$/.test(kind?.id ?? '')
/** Whether they tell on which days and from when to when something is open. */
const tellsHours = (words) => daysSaid(String(words ?? ''), { whole: true }).size > 0 && HOURS.test(plain(words))
const HOURS = /(?<![\d.,:/-])(?:[01]?\d|2[0-4])(?:[:.h]\d\d)?(?: ?(?:am|pm|uhr|h))? ?(?:-|–|to|till?|until|bis|a|as|à|al|tot) ?(?:las? |les )?(?:[01]?\d|2[0-4])(?:[:.h]\d\d)?(?![\d/])/
// a general name says less than the words around it: "a card for my dad's 70th birthday", "a flyer, lost dog"
const GENERAL = new Set(['certificate', 'concert-program', 'event-flyer', 'social-post', 'greeting-card', 'party-invitation', 'poster'])

/** Whether the page is for somebody who died: nothing festive, no joke, no bright paper. */
export const quietAsk = (design) => DEAD.test(plain(`${design?.words ?? ''}\n${design?.known ?? ''}`))
