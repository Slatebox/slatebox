// What a sentence asks for, read by rule in the page as someone types: which of the list's things (list.mjs), at what size, on
// what day, and whether anything is there to put on it. No agent, no request, nothing kept. It only lights a choice up and
// says back what it understood: a sentence it cannot place goes to Ask Slatebox as it stands.
//
//   readMake(text, { tag, now })  → { kinds, size, page, day, noDay, who, brand, ofThis, line }
//   gap(row, read)                → the one thing that is still missing, or null
//   toAsk(row, read)              → what is asked before anything is made, or null
//
// A thing is only named when the sentence asks for it: "a flyer for our open day" is a flyer, "a flyer distribution plan"
// is a plan, and "invite the team to the retro" is a retro. scripts/make-read.test.mjs holds the sentences.
import { datesAsked, sizeAsked } from '../design/request.mjs'
import { SIZES, boxOf, saidSize, sizeOf } from '../design/sizes.mjs'
import { DAYS, MONTHS, daysIn } from './days.mjs'
import { DOOR, MAKE, makeOf } from './list.mjs'
import { namesNoTopic, ordersOther, spelledOut } from './topic-first.mjs'
import { WORDS_MAX } from '../words-limit.mjs'

const escaped = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ -]')
const NAMES = MAKE.flatMap((row) => row.words.map((words) => ({ row, words }))).sort((a, b) => b.words.length - a.words.length)
const NAMED = new RegExp(`(?<![\\p{L}\\d-])(?:${NAMES.map(({ words }, i) => `(?<n${i}>${escaped(words)}(?:e?s)?)`).join('|')})(?![\\p{L}\\d-])`, 'giu')

// What may follow a design's name when the design is the thing asked for: the end, a mark, or a small word. Another noun means
// it only describes that noun ("a poster session", "the invitation list"). In Hebrew and Arabic the small word is the next word's first letter.
const AFTER = /^\s*(?:$|[.,;:!?()"“”&+\n–—]|(?:for|of|with|on|in|at|to|from|about|that|which|saying|says|showing|announcing|using|and|or|plus|by|like|as|please|we|so|para|für|pour|per|zur?|zum|am|von|vom|de|del|di|du|des|der|do|da|dos|das|d['’]\p{L}+|au|avec|con|mit|und|über|sobre|sur|voor|van|today|tonight|tomorrow|next|this)(?!\p{L})|[לשبل]\p{L}|\d)/iu
// or a day, or a name: "party invitation Dec 20", "birthday invitation Maya turns 6". "Flyer Distribution Plan" is a plan.
const AFTER_DAY = /^\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)(?!\p{L})|(?:sun|mon|tues|wednes|thurs|fri|satur)days?(?!\p{L}))/iu
const AFTER_NAME = /^\s+\p{Lu}[\p{L}'’.-]*/u
const NOUN_AFTER = /^\s+(?:[\p{L}'’-]+\s+){0,3}(?:plans?|lists?|sessions?|campaigns?|boards?|trackers?|ideas?|reviews?|templates?|makers?|tasks?|distribution|budgets?|timelines?|schedules?|checklists?|studio|workflow|process)(?!\p{L})/iu
const follows = (after, words) => AFTER.test(after) || AFTER_DAY.test(after) || (!LOOSE.has(words) && AFTER_NAME.test(after) && !NOUN_AFTER.test(after))
// Words that are often something else: one counts as a design only with an article, a number or a word for it before it, or first.
const LOOSE = new Set(['post', 'story', 'card', 'ad', 'sign', 'cover', 'label', 'labels', 'banner', 'badge', 'announcement', 'award', 'menu', 'ticket', 'program'])
const BEFORE_LOOSE = /(?:^|(?<!\p{L})(?:an?|one|two|three|some|new|social|\d+|our|my|the)(?:\s+(?!blog|forum|epic)[\p{L}\d-]+){0,2}\s*|(?<!\p{L})(?:holiday|jar|wedding|birthday|thank[ -]you|social|valentine['’]?s?(?: day)?|get[ -]well(?: soon)?|(?:mother|father)['’]?s['’]? day|sympathy|condolence|anniversary|christmas|xmas|easter|hanukkah|diwali|eid|new year['’]?s?|congratulations?|congrats|graduation|farewell|goodbye|retirement|greeting|welcome|engagement|new baby|thinking of you|good luck|sorry)\s*)$/iu
// Before a design's name, a word for doing something else with it: sending, tracking or talking about invitations makes none.
// "open late Friday, post for instagram": where it goes says that it is one
const TO_POST = /^\s*(?:for|on|to)\s+(?:(?:our|my|the)\s+)?(?:insta(?:gram)?|ig|facebook|fb|linkedin|whatsapp|tiktok|threads|socials?|social media)(?!\p{L})/iu
// "Harbor Cafe menu. Soup $6, pie $4": two prices after it say that it is one
const PRICED = /(?:[$€£]\s?\d|\d\s?[$€£])[\s\S]*?\p{L}[\s\S]*?(?:[$€£]\s?\d|\d\s?[$€£])/u
// "ice cream menu for Scoop Dreams": what is on it says which menu; and three things with a number each are a price list without a sign
const FOOD = /(?<!\p{L})(?:ice[ -]?cream|gelato|coffee|caf[eé]|tea|juice|cocktail|drinks?|beer|wine|bar|restaurant|diner|food(?: \p{L}+)?|taco|burrito|pizza|pasta|burger|sandwich|soup|salad|sushi|ramen|bbq|bakery|cake|donut|cookie|snack|catering|take-?out|breakfast|weekend|specials?)\s*$/iu
const LISTED = /(?:\p{L}[\p{L}\d'’ -]* \d{0,3}(?:[.,]\d{2})?(?=\s*(?:[,.;\n]|$))[^\d\n]*?){3}/u
// "add a cover slide, agenda and summary to the deck" is about the talk, not a slide by itself
const OF_A_DECK = /(?<!\p{L})(?:add|change|replace|remove|update|fix|edit|move|check|review|redo|swap)(?!\p{L})[^.!?\n]*$/iu
// "ig story: we are out of oysters": the network says that it is one
const NETWORK = /(?<!\p{L})(?:ig|insta(?:gram)?|fb|facebook|whatsapp|snapchat|tiktok)\s*$/iu
const OTHER_WORK = /(?<!\p{L})(?:שלח(?:תי|נו)?|לשלוח|أرسل\p{L}*|send|sent|sending|track|tracking|plan|planning|review|reviewing|schedule|organi[sz]e|collect|sort|count|approve|discuss|distribute|compare|update|fix|manage|who|how|why|user|customer|job|success|back|support|process|run|open|close|assign|feature|epic|about|for|of|to|into|from|on|with|at)(?!\p{L})/iu
// ("a back to school night flyer", "an open mic poster": these words are part of what it is for)
const PART_OF_IT = /(?<!\p{L})(?:back[ -]to[ -]school|open (?:house|day|mic|studio|night|evening|doors)|job fair|support group|(?:run|running) club|(?:fun|color|charity|\d+k) run|meet the \p{L}+|(?:end|start) of (?:the )?(?:year|term|season|school)|welcome back|celebration of life)(?!\p{L})/giu
const NOT_THIS = { menu: /^\s*of\s+(?:options|choices|services|features|ideas)/i, card: /^\s*for\s+each/i, story: /^\s*(?:points?|map)/i, week: /^\s*ahead/i }
// "how our services talk to each other", "we talk with the parents first": to talk, not a talk
const TALKS = /^\s*(?:to|with)\s+(?:each|one)[ -]?(?:other|another)(?!\p{L})/iu
const WHO_TALKS = /(?<!\p{L})(?:they|we|you|i|it|these|those|to|can|will|should|must|not|never|n['’]t|services?|systems?|servers?|apps?|parts?|teams?|tools?|agents?|components?|machines?|people|clients?)\s+$/iu
const onlyTalks = (words, before, after) => words === 'talk' && (TALKS.test(after) || (/^\s*(?:to|with)(?!\p{L})/iu.test(after) && WHO_TALKS.test(before)))
const JOINED = /^(?=.*(?:[,&+/]|(?<!\p{L})(?:and|or|plus|also|then|y|und|et)(?!\p{L})))(?:[\s,&+/]|(?:and|or|plus|also|then|an?|the|one|matching|with|y|und|et)(?!\p{L}))*$/iu

/** The rows a sentence asks for, in the order it names them. */
function kindsIn(text) {
  const found = [...text.matchAll(NAMED)].map((match) => {
    const { row, words } = NAMES[Number(Object.entries(match.groups).find(([, value]) => value !== undefined)[0].slice(1))]
    const start = match.index, end = start + match[0].length, before = text.slice(0, start), after = text.slice(end)
    const design = row.group === 'designs'
    const named = !onlyTalks(words, before, after) && !(NOT_THIS[words] ?? NOT_THIS[row.id])?.test(after) && (!design || (follows(after, words) && !(words === 'invite' && /^\s*(?:for|to)\s+(?:review|comment)/i.test(after))))
    const posts = ['post', 'story', 'ad'].includes(words) && TO_POST.test(after)
    const asked = !design || !(/ slide$/.test(words) && OF_A_DECK.test(before)) && ((!LOOSE.has(words) || BEFORE_LOOSE.test(before) || posts || (words === 'story' && NETWORK.test(before)) || (words === 'menu' && (PRICED.test(after) || FOOD.test(before) || LISTED.test(after)))) && !OTHER_WORK.test(before.split(posts ? /[.!?\n;,:]/ : /[.!?\n;]/).at(-1).replace(PART_OF_IT, ' ')))
    return { row, start, end, named, asked, design }
  })
  const first = found.find(({ named, asked }) => named && asked)
  if (!first) return []
  const kinds = [first.row]
  let last = first
  // "a post, a story and a poster": each one named right after the last. What the first is about is not a second thing.
  for (const next of found.slice(found.indexOf(first) + 1)) {
    if (!JOINED.test(text.slice(last.end, next.start)) || !next.named) break
    if (!kinds.includes(next.row)) kinds.push(next.row)
    last = next
  }
  return kinds
}

/**
 * The day they gave: { line: "Friday, September 18", print, iso, said }, or { line: "Saturday", iso: null } for a weekday alone
 * (days.mjs). A day something is due by ("reply by May 1") is only taken when there is no other.
 * other: the weekday they said, when the date falls on another one.
 */
export function dayIn(text, now = new Date()) {
  const words = String(text ?? ''), days = daysIn(words, now)
  return days.find(({ start }) => !/(?<!\p{L})(?:by|until|till|before|after|since)\s*$/iu.test(words.slice(Math.max(0, start - 12), start))) ?? days[0] ?? null
}
/** What to say of a day that does not add up, "September 18 is a Saturday, not a Friday.", or null. */
export const dayDoubt = (day) => (day?.other ? `${day.line.replace(/^\w+, /, '')} is a ${day.line.split(',')[0]}, not a ${day.other}.` : null)
/** A day no calendar has, "September 31", or null. */
export function noDay(text) {
  const said = new RegExp(`(?<!\\p{L})(${MONTHS.join('|')}) (\\d{1,2})(?!\\d|[:.]\\d)`, 'iu').exec(String(text ?? ''))
  if (!said) return null
  const month = MONTHS.findIndex((name) => name.toLowerCase() === said[1].toLowerCase())
  return Number(said[2]) > new Date(Date.UTC(2028, month + 1, 0)).getUTCDate() || said[2] === '0' ? `${MONTHS[month]} ${said[2]}` : null
}

// Words that tell which language a request is in, where its own words must not stand beside ours.
const TONGUES = Object.freeze({
  de: [/(?<!\p{L})(?:einladung|hochzeit|geburtstag|speisekarte|heiraten|herzlich|uhr)(?!\p{L})/iu, 'und'], es: [/(?<!\p{L})(?:invitaci[oó]n|boda|cumpleaños|casamos|menú)(?!\p{L})/iu, 'y'],
  fr: [/(?<!\p{L})(?:faire-part|mariage|anniversaire|marions)(?!\p{L})/iu, 'et'], it: [/(?<!\p{L})(?:matrimonio|compleanno|invito|biglietto|locandina|volantino|attestato)(?!\p{L})/iu, 'e'], pt: [/(?<!\p{L})(?:casamento|aniversário|convite)(?!\p{L})/iu, 'e'], nl: [/(?<!\p{L})(?:uitnodiging|bruiloft|verjaardag)(?!\p{L})/iu, 'en'],
})
/** The language a request is in: { id, and } for one that is not English ("other" for another alphabet), or null. */
export function tongueOf(text) {
  const words = String(text ?? ''), id = Object.keys(TONGUES).find((key) => TONGUES[key][0].test(words))
  if (id) return { id, and: TONGUES[id][1] }
  return (words.match(/(?!\p{Script=Latin})\p{L}/gu) ?? []).length >= 3 ? { id: 'other', and: '&' } : null
}

const WEEKDAY = new RegExp(`(?<!\\p{L})(${DAYS.join('|')})(s?)(?!\\p{L})`, 'iu')
const LEAD = /(?<!\p{L})(?:please|can you|could you|i(?:['’]d like| need| want)|we need|we want|make|create|design|draw|build|write|print|me|us|our|my|an?|the|new|some|for|of|with|on|in|at|to|by|and|about|that|quick|simple|nice|beautiful|wedding|birthday|printed?|x|we(?:['’]re)?|are|is|have|hochzeit|geburtstag|boda|cumpleaños|mariage|anniversaire|für|zur|zum|de|una?|einen?)(?!\p{L})/giu
/** Whether they said anything to put on it: what is left once its name, the day, its size and the small words are gone. */
function saysWho(text, kinds, day) {
  const rest = text.replace(NAMED, (name, ...more) => (kinds.includes(NAMES[Number(Object.entries(more.at(-1)).find(([, value]) => value !== undefined)[0].slice(1))].row) ? ' ' : name)).replace(day?.said ?? ' ', ' ').replace(WEEKDAY, ' ').replace(/\d+(?:[.,]\d+)?\s*(?:x|×|by)\s*\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|cm|mm|px)?/gi, ' ').replace(/(?<!\p{L})(?:our|my) (?:brand|logo|colou?rs)(?!\p{L})/giu, ' ').replace(LEAD, ' ')
  return /\p{L}{2,}/u.test(rest)
}

// "a newsletter for my church": whose it is, and nothing of what is in it. ("for our neighborhood, the new dog park opened" says it)
const ONLY_WHOSE = /^\s*(?:(?!newsletters?|bolet|rundbrief|gemeindebrief)[\p{L}’']+\s+){0,6}(?:newsletters?|news letter|bolet[ií][nm]|rundbrief|gemeindebrief)\s+(?:for|from|of|para|de|pour|für)\s+(?:(?!about|with|on|sobre|con|mit|über)[\p{L}\d'’&-]+\s*){1,5}[.!]?\s*$/iu

const inUnits = ({ width, height, said }) => {
  const unit = /px$/.test(said) ? 'px' : /mm$/.test(said) ? 'mm' : 'in', per = { px: 1, in: 96, mm: 96 / 25.4 }[unit]
  const [w, h] = [width, height].map((n) => Math.round((n / per) * 100) / 100)
  return { w, h, unit }
}

export function readMake(text, { tag = null, now = new Date() } = {}) {
  const words = spelledOut(String(text ?? '').slice(0, WORDS_MAX))
  const tagged = makeOf(tag)
  // ("Launch party for Falcon, Friday 29 January, 16:30" is a party with a day, and no plan of a launch)
  const plain = kindsIn(words), party = !tagged && plain.length === 1 && plain[0].id === 'ship' && /(?<!\p{L})launch party(?!\p{L})/iu.test(words) && dayIn(words, now) ? announced(words, now) : []
  // ("flyer swim lessons Mon & Wed 4pm, YMCA" is a flyer: it is named first, and the lessons are what it is about)
  const lead = !tagged && plain.length === 1 && plain[0].id === 'course' ? kindFirst(words) : null
  const named = party.length ? party : lead ? [firstKind(lead)] : plain
  const kinds = [...new Set([...(tagged ? [tagged] : []), ...(tagged || named.length ? named : announced(words, now))])]
  // ("a talk about our retro", asked for as a talk: the retro is what it is about)
  const itself = tagged ? kinds.filter((row) => row === tagged || (row.group === tagged.group && row.opens === tagged.opens && tagged.opens === 'design')) : kinds
  const [first] = kinds
  const isDesign = first?.group === 'designs'
  const asked = isDesign ? sizeAsked(words) : null
  const near = asked && SIZES.filter((one) => { const box = boxOf(one); return Math.abs(box.width - asked.width) < 2 && Math.abs(box.height - asked.height) < 2 })
  const size = near?.find(({ id }) => id === first.page) ?? near?.[0] ?? (asked ? null : sizeOf(first?.page))
  const day = dayIn(words, now)
  const page = asked && !size ? inUnits(asked) : null
  const said = size ?? page
  return {
    said: words, kinds: kinds.map(({ id }) => id), size: isDesign ? size?.id ?? null : null, page: isDesign ? page : null, day,
    // ("investor pitch deck", "5 minute presentation": what kind of one it is, and not what it is about)
    who: (saysWho(words, itself, day) && !namesNoTopic(words, first?.id)) || (first?.opens === 'topic' && ordersOther(words, first.id)),
    ...(first?.id === 'newsletter' && !eventful(words) && ONLY_WHOSE.test(words) && { noStory: true }),
    // a date in letters this does not read (Hebrew, Arabic) is there all the same: nobody is asked for it again
    ...(!day && /[\u0590-\u06ff]/.test(words) && /\d/.test(words) && { dated: true }),
    brand: /(?<!\p{L})(?:our|my|the company['’]?s?) (?:brand|logo|colou?rs|style)(?!\p{L})/iu.test(words),
    ofThis: /(?<!\p{L})(?:of|from|out of) (?:this|these|it|that)(?!\p{L})(?!\s+\p{L}{4,})/iu.test(words),
    noDay: day ? null : noDay(words), dayless: !eventful(words) && first?.id !== 'invitation',
    line: first && words.trim() ? [`${first.label}${isDesign && said ? `, ${saidSize(said)}` : ''}.`, ...(day ? [dayDoubt(day) ?? `${day.line}.`] : [])].join(' ') : null,
  }
}

// What has a day to ask for: people come together for it. A lost dog, a job, a room to rent, the class rules and "Wash your hands" have none.
const COMES_TOGETHER = /(?<!\p{L})(?:part(?:y|ies)|sale|fair|fest(?:ival)?|concert|gig|shows?|nights?|dinner|supper|lunch|brunch|breakfast|picnic|barbecue|bbq|cookout|potluck|reunion|shower|meetings?|meet-?up|workshops?|wedding|ceremony|celebration|opening|open (?:day|house|studio|mic|doors)|event|tournament|race|run|walkathon|marathon|recital|the play|school play|rehearsal|storytime|story time|screening|tastings?|market|drive|clean-?up|vigil|memorial|retreat|camp|exhibition|swap|raffle|auction|bazaar|carnival|parade|graduation|get-?together|bingo|karaoke|trivia|quiz|bake-?off|gala|fundraiser|benefit|performance|premiere|seminar|conference|webinar|hackathon|fiesta|feria|boda|cumpleaños|konzert|feier|flohmarkt|fête|vide-grenier)(?!\p{L})/iu
const NO_DAY = /(?<!\p{L})(?:lost|missing|found|stolen|hiring|hire|help wanted|for (?:rent|sale|hire)|to rent|to let|apprentice|tutoring|rules)(?!\p{L})/iu
/** Whether what they say is something people come to, on a day. */
export const eventful = (words) => (COMES_TOGETHER.test(words) && !NO_DAY.test(words)) || (words.match(/(?!\p{Script=Latin})\p{L}/gu) ?? []).length >= 3
// ---- a sentence that is the thing itself: "Wedding of Ana and Luis, June 5 at 4 pm, St Mary's Church" names no kind and is an invitation
const WORKS = /^\s*(?:(?:please|hi|hello|can|could|would|let['’]?s|we (?:need|have|want)|i (?:need|have|want)|help)(?!\p{L}).{0,20}?)?(?:plan|organi[sz]e|track|list|schedule|arrange|prepare|discuss|brainstorm|assign|review|compare|book|collect|remind|move|add|change|delete|find|show|tell|what|when|where|who|why|how|is|are|do|does|can|could|should|budget|tasks?|todo|agenda|notes?|ideas?|steps?|checklist)(?!\p{L})/iu
const WORK = /(?<!\p{L})(?:tasks?|to-?dos?|agenda|budget|checklist|vendors?|deadline|assign(?:ed)?|owner|status|sprint|milestones?|stakeholders?|roles?|planning|timeline|follow-?up|action items?|kpis?|okrs?|logistics|suppliers?)(?!\p{L})|\?\s*$/iu
const PRIVATE = /^\s*(?:(?:the|our|my|a|an|come to|join us (?:for|at)|please join us (?:for|at|in celebrating)|you['’]re invited to|you are invited to|come celebrate|celebrate|help us celebrate)(?!\p{L}) *)*(?:[\p{L}\d'’&.-]+ ){0,5}?(?:wedding|marriage|birthday|bday|baby shower|bridal shower|anniversary|housewarming|graduation(?: party)?|retirement(?: party)?|engagement(?: party)?|dinner party|birthday party|party|(?:bar|bat) mitzvah|christening|baptism|quincea[nñ]era|reunion|celebration of life|memorial(?: service)?|funeral|farewell|turn(?:s|ing) (?:\d{1,3}|\p{L}+)|(?:are |is )?getting married|invite you to)(?!\p{L})/iu
// "Together with their families, Hannah Cole and Marcus Webb invite you to celebrate their marriage on ..."
const INVITES = /(?<!\p{L})(?:(?:joyfully |warmly |cordially |lovingly )?invites? you to (?:celebrate|join|share|attend|witness|the|a|an|their|our|my|his|her)|requests? the (?:pleasure|hono[u]?r) of your (?:company|presence)|you are (?:cordially |warmly )?invited to)(?!\p{L})/iu
const PUBLIC = /^\s*(?:(?:the|our|a|an|annual|big|huge|community|neighborhood|multi-family|come to|join us (?:for|at)|free)(?!\p{L}) *)*(?:[\p{L}\d'’&.-]+ ){0,4}?(?:(?:yard|garage|bake|book|rummage|plant|tag|estate|jumble|sidewalk|moving) sale|fair|festival|concert|open (?:day|house|mic|studio)|grand opening|bake-?off|car wash|food drive|blood drive|clean-?up day|farmers['’]? market|flea market|craft market|book swap|clothing swap|fun run|5k|trivia night|bingo night|movie night|game night|pub quiz|recital|bazaar|carnival|fundraiser|potluck|yoga(?: class)?|storytime|story time)(?!\p{L})/iu
const PET = /^\s*(?:(?:help!?|please help,?) )?(?:lost|missing|found|stolen)[: ]+(?:[\p{L}'’-]+ ){0,4}?(?:dog|cat|puppy|kitten|bird|parrot|rabbit|bunny|tortoise|turtle|bike|bicycle|keys|wallet|ring|phone|backpack|teddy|toy)(?!\p{L})/iu
const HIRES = /^\s*(?:(?:[Ww]e['’]?re|[Ww]e are|[Nn]ow|[\p{Lu}][^,.;]{1,50} is) (?:now )?hiring|[Hh]elp wanted|[Ss]taff wanted)(?!\p{L})/u
const REACHED = /\d{3}[ .-]?\d{4}|@|(?<!\p{L})(?:apply|call|text|email|reward|last seen|answers to)(?!\p{L})/iu
const HAS_TIME = /\d{1,2}(?:[:.]\d{2})? ?(?:[ap]\.?m|h(?!\p{L}))|\d:\d\d|(?<!\p{L})(?:at|from|noon|midnight)(?!\p{L})|\d ?(?:to|-|–) ?\d|,/iu
const AT_OURS = /(?<!\p{L})(?:dinner|supper|lunch|brunch|drinks|bbq|barbecue|cookout|party|picnic|game night|movie night) (?:with us )?at (?:our|my) (?:place|house|home|flat|apartment|garden|backyard)(?!\p{L})/iu
const KIND_FIRST = /^\s*(?:(?:(?:we |i )?(?:need|want)|make|create)\s+)?(?:an?\s+)?(?:flyer|flier|poster|invitation)\s+(?=\p{Ll})(?!(?:for|of|about|to|saying|says|that|which|with|in|on|at|from|and|or|is|are|was|has)(?!\p{L}))(?!(?:child|only|wording|text|letters?|cards?|envelopes?|etiquette|links?|emails?)(?!\p{L}))(?!(?:\p{Ll}+ )?(?:sessions?|contests?|competitions?|exhibitions?|shows?|displays?|designs?|making|makers?|workshops?|art(?! (?:class|lesson|camp|fair|night|club|sale|walk)(?:es|s)?(?!\p{L}))|paint|boards?|paper|print(?:ing|er|s)?|sizes?|costs?|routes?|delivery|drops?|tubes?|frames?|plans?|lists?|campaigns?|ideas?|reviews?|templates?|tasks?|distribution|budgets?|timelines?|schedules?|checklists?)(?!\p{L}))/iu
/** "flyer room for rent, 650 a month": the kind first and what it says right after it. → the words that ask for it, or null */
export const kindFirst = (text) => KIND_FIRST.exec(text)?.[0] ?? null
const firstKind = (first) => makeOf(/(poster|invitation)\s+$/iu.exec(first)?.[1].toLowerCase() ?? 'flyer')
function announced(words, now) {
  if (words.length < 12 || WORKS.test(words) || WORK.test(words)) return []
  const first = kindFirst(words)
  // (or with enough behind it to print: "flyer yoga studio first class free")
  if (first && (REACHED.test(words) || dayIn(words, now) || words.slice(first.length).trim().split(/\s+/).length > 4)) return [firstKind(first)]
  if (PET.test(words) && REACHED.test(words) || HIRES.test(words) && REACHED.test(words)) return [makeOf('flyer')]
  if (!HAS_TIME.test(words) || !dayIn(words, now)) return []
  if (INVITES.test(words)) return [makeOf('invitation')]
  return PUBLIC.test(words) ? [makeOf('flyer')] : PRIVATE.test(words) || AT_OURS.test(words) || /^\s*(?:come |join us to )?celebrate \p{Lu}/iu.test(words) ? [makeOf('invitation')] : []
}
/**
 * What is asked before anything is made, or null. A design never waits for an answer: it is made at once, with samples where only
 * they know what goes there, and what is missing is said beside it, so their next line fills it in. A talk, a course or an
 * infographic is about something, and that is asked when they have not said it.
 */
export const toAsk = (row, read) => {
  // ("any size" with nothing said names no thing)
  const missing = row?.group === 'designs' && (row.id !== 'size' || read.said) ? null : gap(row, read), own = missing?.need === 'who' && ABOUT_IN.find(([words]) => words.test(read.said))
  return own ? { ...missing, question: own[1], lang: own[2] } : missing
}
// (nobody who wrote in another language is asked in English)
const ABOUT_IN = [[/präsentation|vortrag|infografik|(?<!\p{L})kurs(?!\p{L})/iu, 'Worum geht es?', 'de'], [/presentaci[oó]n|diapositivas|infografía|(?<!\p{L})(?:haz|necesito) /iu, '¿De qué trata?', 'es'], [/apresenta[cç][aã]o|infográfico/iu, 'Sobre o que é?', 'pt'],
  [/présentation|exposé|infographie/iu, 'De quoi s’agit-il ?', 'fr'], [/presentazione|infografica|(?<!\p{L})corso(?!\p{L})/iu, 'Di che cosa parla?', 'it'], [/(?<!\p{L})curso(?!\p{L})/iu, '¿De qué trata?', 'es']]
/** The one thing still missing, with the words that go on without it, or null. */
export function gap(row, read) {
  if (!row || row.opens === 'job' || row.opens === 'empty' || read.ofThis) return null
  if (row.needs.includes('who') && !read.who) return { need: 'who', question: row.ask }
  if (read.noStory) return { need: 'story', question: 'What is the big story this time?' }
  if (row.needs.includes('day') && !read.day && !read.dated && !read.dayless) return { need: 'day', question: read.noDay ? `There is no ${read.noDay}. When is it?` : 'When is it?' }
  return null
}
