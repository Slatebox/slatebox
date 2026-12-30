// Guessing the site a person means when they name a company without its address ("our company Hartwell"
// means hartwell.com): the server finds it before the agent's first turn, so the agent does not have to know it.
//   nameCandidates(words)   at most two short distinctive names from the person's own words (k12, Stripe), never common words
//   guessHosts(name, words) the likely sites for a name: name.com, .io, .ai, .app, .dev (tech words put .io first, .dev before .ai and .app)
//   probeSummary(html)      a homepage's title and description, or null for a parked or for-sale page
//   chipFor(guess)          the chip the person taps: "k12.io (Describe a teaching need)", no dots past the host
// Probing itself runs in site-reader.mjs (createSiteReader().guess), over the same safe fetch, robots rules,
// cache and per-person and per-address caps as a full read. Pure: no Meteor, no network here.
import { tagsOf } from '../../imports/api/common/mermaid/text-scan.mjs'
import { decodeEntities, extractText } from './page-text.mjs'
import { FIRST_NAMES } from './first-names.mjs'
import { ownPart } from './pasted.mjs'

export const GUESS_LIMITS = Object.freeze({ names: 2, sites: 2, name: 30, chip: 40, title: 120, description: 200 })
export const GUESS_TLDS = Object.freeze(['com', 'io', 'ai', 'app', 'dev'])
const TECH_TLDS = Object.freeze(['io', 'com', 'dev', 'ai', 'app'])

// Words that say the person means software, so a .io or .dev is the likelier site.
const TECH = /\b(?:architecture|api|apis|app|apps|platform|software|saas|stack|services?|microservices?|backend|frontend|infra|infrastructure|database|cloud|sdk|devops|system|systems|codebase|repo|integration|integrations|data model|schema|pipeline)\b/i

// Common words that are never a brand, even capitalized at the start of a sentence. Kept short on purpose:
// only capitalized words, all-caps words, words with digits and camel-case words are candidates at all.
const COMMON = new Set(`a about above after again against all also an and any app apps are as at be because been before being below between both but
by can could did do does doing down during each explain explanation explanations few for from further had has have having he her here him his how
i if in into is it its itself just me more most my no nor not now of off on once only or other our out over own please same she should so some such
than that the their them then there these they this those through to too under until up very was we were what when where which while who why will
with would you your yours make build draw map show help track plan plans planning team teams our us new my overview architecture diagram flow process
system systems design product products company project projects customer customers user users data model service services platform website site web
online school schools class classes student students teacher teachers monday tuesday wednesday thursday friday saturday sunday january february
march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun today tonight tomorrow week weeks month months year years quarter roadmap launch
marketing sales hiring pipeline budget meeting meetings review reviews strategy goals okr okrs kpi kpis ai agent agents api ceo cto coo cfo vp hr it
ui ux qa pm faq usa us uk eu nyc sf la mvp b2b b2c saas crm erp pdf csv sql html css json create give write describe compare
list outline summarize summary walk set setup organize run manage get want need like let lets think brainstorm
idea ideas hi hello hey thanks okay ok yes firma firmen unternehmen laden marke marken produkt produkte webseite kunde empresa cliente société entreprise azienda`.split(/\s+/).filter(Boolean))

// Technologies people name as the parts of what they run, not as a company to read about ("Map our web shop: app, API, PostgreSQL, a queue
// and the payment provider" was asked "Did you mean postgresql.app …?", TEST 2026-12-29). A site named outright is still read.
const PARTS = new Set(`postgresql postgres mysql mariadb sqlite nosql redis memcached mongodb dynamodb cassandra elasticsearch opensearch kafka rabbitmq
nginx apache kubernetes k8s docker terraform graphql grpc rest http https oauth oauth2 websocket websockets linux windows ios android java
javascript typescript python golang kotlin swift nodejs react vue angular django rails laravel wordpress aws gcp azure ec2 s3 rds sqs sns ecs eks
lambda cloudfront cdn dns vpn sso smtp etl cicd browser webserver server database datenbank router firewall cache queue gateway frontend backend payment github`.split(/\s+/))
// (some are companies too: "how MongoDB makes money" is about that one; "our pricing service with Redis" is not)
const ABOUT_ITS_COMPANY = /(?<!\b(?:our|my)\s)\b(?:pricing|competitors?|competition|market share|compan(?:y|ies)|business model|makes? money|revenue|investors?|funding|stock price)\b/i

// Cities and countries: where something happens ("a mind map of our team offsite in Lisbon" was asked "Do you mean lisbon.com …, or lisbon.dev?").
const PLACES = new Set(`lisbon porto madrid barcelona seville valencia paris lyon marseille london manchester edinburgh glasgow dublin berlin munich hamburg cologne
frankfurt vienna zurich geneva basel amsterdam rotterdam brussels antwerp copenhagen stockholm oslo helsinki reykjavik prague budapest warsaw krakow athens rome
milan florence venice naples istanbul dubai cairo marrakech nairobi lagos johannesburg delhi mumbai bangalore bengaluru singapore bangkok hanoi jakarta bali manila
tokyo kyoto osaka seoul beijing shanghai taipei sydney melbourne brisbane auckland toronto montreal vancouver ottawa chicago boston seattle portland denver austin
dallas houston atlanta miami orlando nashville minneapolis detroit philadelphia washington baltimore phoenix oakland honolulu hawaii bogota medellin lima santiago
havana spain portugal france germany austria switzerland italy greece turkey ireland scotland wales england britain netherlands belgium denmark sweden norway finland
iceland poland hungary romania bulgaria croatia ukraine india china japan korea thailand vietnam indonesia philippines australia canada mexico brazil argentina chile
colombia peru egypt morocco kenya nigeria ghana israel europe asia africa america texas california florida colorado oregon minnesota
lissabon mailand rom wien prag deutschland spanien italien`.split(/\s+/))

// Places everyone knows, named as where something happens, not as the person's own brand to look up (PH phone walk on
// PROD, 2026-12-06: "A launch plan for our Product Hunt launch next Tuesday" was answered "did you mean hunt.com …, or
// hunt.io (Threat Hunting Platform)?"). Their words are left out before names are found; a site named outright is still read.
const KNOWN_PLACES = /\b(?:product\s+hunt|hacker\s+news|show\s+hn|ask\s+hn|y\s+combinator|indie\s+hackers|app\s+store|play\s+store|google\s+play|chrome\s+web\s+store|kickstarter|indiegogo|reddit|twitter|linkedin|facebook|instagram|tiktok|youtube|threads|bluesky|mastodon|discord|slack|zoom|google\s+meet|microsoft\s+teams)\b/gi

// A street and a person are not brands to look up (sentence test, 2026-12-21: "114 Alder st" and "Ana Ruiz and Tom Okafor"
// were each answered "Did you mean alder.com ...?"). Left out before names are found: a name with a street's or a place's
// word after it, a name after a title, and two plain capitalized words side by side, unless they are a company's: its own last
// word says so (Acme Labs), or the request is about a company ("a competitor map: Home Depot and Best Buy") and the first word is
// no first name.
const STREET = 'st|street|ave|avenue|rd|road|ln|lane|dr|drive|blvd|boulevard|way|court|ct|place|pl|square|terrace|highway|hwy|park|hall|library|church|beach|lake|river|county'
const STREETS = new RegExp(`\\b(?:\\d+[a-z]?\\s+(?:[A-Za-z]+\\s+){0,2}?(?:${STREET})|(?:[A-Z][a-z]+\\s+){1,2}(?:${STREET.replace(/\b[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}))\\b\\.?`, 'g')
const TITLED = /\b(?:mr|mrs|ms|miss|mx|dr|prof|sir|aunt(?:ie)?|uncle|grandma|grandpa|nana|coach|pastor|father|sister|brother|señora?|sra?|herr|frau|mme|madame|monsieur)\.?\s+[A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+)?/gi
const COMPANY = /^(?:inc|corp|corporation|labs?|co|company|llc|ltd|gmbh|cloud|group|studios?|software|systems?|technologies|health|bank|pay|ai|app|api|hq)$/i
const PEOPLE = /(^|[^.!?\s]\s+|^[^.!?]*?[.!?]\s+)([A-Z][a-z]+)\s+(?:(?:de|da|del|van|von|der|la|el|bin|al)\s+)*([A-Z][a-z]+)(?![\w-])/g
const ABOUT_A_COMPANY = /\b(?:pricing|prices|architecture|tech stack|competitors?|competitive|competition|compare|comparison|versus|vs|alternatives?|market|industry|stores?|brands?|compan(?:y|ies)|business(?:es)?|corporat\w+|startups?|vendors?|suppliers?|customers of|acqui\w+|research|swot|case study|supply chain|how (?:does |do |did )?(?:[A-Z][a-z]+ ){2,4}(?:works?|ships?|sells?|makes?|hires?|grows?|grew|scales?|alerts?|operates?|runs?|started)|explain|website|platform|products?)\b/
const blank = (text) => ' '.repeat(text.length)
const withoutPeople = (text) => text.replace(PEOPLE, (all, before, first, last) => (COMPANY.test(last) || COMMON.has(first.toLowerCase()) || COMMON.has(last.toLowerCase()) || (ABOUT_A_COMPANY.test(text) && !FIRST_NAMES.has(first.toLowerCase())) ? all : before + blank(all.slice(before.length))))

// A name is looked up only when their words say in so many words that it is a company, a shop, a product or a website ("our company Hartwell", "the website of
// Adyen", "a startup called Juniper"): owner's rule of 2026-12-30. Any other name is left to the agent, which knows it or asks; an address they write is read
// as before.
const MAKER = "companies|company|firms?|business|startups?|start-ups?|brands?|agency|agencies|shops?|stores?|firma|firmen|unternehmen|laden|onlineshop|webshop|marken?|empresas?|tiendas?|marcas?|sociétés?|entreprises?|boutiques?|marques?|aziend[ae]|negozio"
const SITE = "web ?sites?|sites?|home ?page|web ?page|webseiten?|internetseiten?|sitios? web|sitio|páginas? web|sites? web|sito(?: web)?"
const PRODUCT = "products?|apps?|produkte?|productos?|produits?|prodotto"
const THEIRS = "our|my|unser\\p{L}*|mein\\p{L}*|nuestr[oa]s?|mis?|notre|nos|mon|ma|nostr[oa]"
const THE = "the|this|that|their|these|die|der|das|dem|den|dies\\p{L}*|la|el|los|las|esta|este|l['’]|le|les|il|lo|gli"
const CALLED = "(?:(?:is|ist|es|est)\\s+)?(?:called|named|namens|heißt|genannt|llamad[oa]s?|se llama|appelée?|nommée?|chiamat[oa])|(?:['’]s\\s+)?name is"
// ("the companies Hartwell and Juniper": the second one too)
const FIRST_OF_TWO = "(?:(?:[A-Z][\\w-]*|\\w*\\d[\\w-]*)(?:\\s*,\\s*|\\s+(?:and|or|vs\\.?|versus|und|oder|y|o|et|ou|e)\\s+))*"
const NAMED = [
  // right behind the word for it
  new RegExp(`(?<![\\p{L}-])(?:(?:${THEIRS}|${THE})\\s*(?:\\p{L}+\\s+)?(?:${MAKER})|(?:${THEIRS})\\s+(?:\\p{L}+\\s+)?(?:${SITE}|${PRODUCT}))\\s*,?\\s+["“„«]?${FIRST_OF_TWO}["“„«]?$`, 'u'),
  new RegExp(`(?<![\\p{L}-])(?:Firm[ae]n?|Unternehmen|Laden|Marken?|Webseite|Website|Produkte?)\\s+["“„«]?${FIRST_OF_TWO}["“„«]?$`, 'u'),
]
const NAMED_SO = [
  new RegExp(`(?<![\\p{L}-])(?:${MAKER}|${SITE}|${PRODUCT})\\s*(?:${CALLED})\\s+["“„«]?$`, 'iu'),
  new RegExp(`(?<![\\p{L}-])(?:${SITE}|online shop)\\s+(?:of|von|der|des|de|di|du|d['’])\\s*(?:(?:${THE})\\s+)?(?:(?:${MAKER})\\s+)?["“„«]?$`, 'iu'),
]
const ITS_SITE = new RegExp(`^["”“»]?\\s+(?:${SITE})(?![\\p{L}-])`, 'iu')
const IS_ONE = new RegExp(`^["”“»]?(?:\\s*,|\\s+(?:is|ist|es|est))\\s+(?:our|my|an?|unsere?|eine?|nuestr[oa]|una?|notre|une?)\\s+(?:\\p{L}+\\s+)?(?:${MAKER})(?=\\s*(?:$|[.,;:!?]|that\\b|which\\b|and\\b))`, 'iu')
// what stands behind the word for a company and is no name of one: "our company Christmas party", "wie die Firma Geld verdient"
const NO_NAME = new Set(`christmas halloween thanksgiving easter hanukkah diwali ramadan eid xmas retreat picnic party values handbook manager director owner assistant
geld kunden daten mitarbeiter produkte umsatz gewinn waren leute probleme wachstum personal steuern werbung strom rechnungen preise startseite kontakt`.split(/\s+/))

function namedAsOne(text, start, end, { caps, lower }) {
  const before = text.slice(0, start), after = text.slice(end)
  if (NO_NAME.has(lower)) return false
  if (NAMED_SO.some((words) => words.test(before)) || IS_ONE.test(after) || (/\bthe\s+["“„«]?$/i.test(before) && ITS_SITE.test(after))) return true
  // ("our company BBQ", "our shop SEO": an abbreviation needs plainer words)
  return !caps && NAMED.some((words) => words.test(before))
}

const ORDINAL_OR_UNIT = /^(?:\d+(?:st|nd|rd|th|ish|s|x|k|m|b|d|h|am|pm|px|gb|mb|kb|tb|ms|hz|mm|cm|km|kg|lb|lbs|ft|in|yr|yrs)|[qhv]\d{1,2}|\d+)$/i

/** A token as a domain label ("k12", "acme-labs"), or null. */
export function nameLabel(raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[’']s$/, '').replace(/[^a-z0-9-]/g, '')
  if (name.length < 2 || name.length > GUESS_LIMITS.name || /^-|-$/.test(name)) return null
  return name
}

/**
 * At most `max` names a person's words may mean a brand or product by: a token with letters and digits (k12, s4hana),
 * a camel-case or all-caps token (GitLab, ACME), or a capitalized word that is not a common word. Never a common word, a
 * number, an ordinal, a unit, a version or a quarter, never a person's name, never one inside a text they pasted or quoted, and
 * only when their words say it is a company, a shop, a product or a website (namedAsOne). A sentence that already names a domain is not guessed (the
 * caller reads that site); hyphenated K-12 is a phrase, not a name.
 */
export function nameCandidates(words, max = GUESS_LIMITS.names) {
  const text = withoutPeople(ownPart(String(words ?? '').slice(0, 6000)).slice(0, 1200).replace(KNOWN_PLACES, blank).replace(STREETS, blank).replace(TITLED, blank))
  const found = []
  for (const match of text.matchAll(/(^|[\s(,;:"“‘'])([A-Za-z0-9][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*)(?=$|[\s),;:!?."”’']|’s|'s)/g)) {
    const token = match[2]
    if (token.includes('-') && /\d/.test(token) && !/[a-z]{2}/i.test(token.replace(/\d/g, ''))) continue // K-12, 24-7
    const lower = token.toLowerCase()
    if (ORDINAL_OR_UNIT.test(token)) continue
    const letters = /[a-z]/i.test(token)
    const digits = /\d/.test(token)
    const camel = /[a-z][A-Z]/.test(token)
    const caps = /^[A-Z]{3,8}$/.test(token)
    const capitalized = /^[A-Z][a-z]{2,}$/.test(token)
    // a plain capitalized word that starts a sentence is just a sentence ("Compare our plans"): not a name
    const start = match.index + match[1].length
    const initial = !text.slice(0, start).trim() || /[.!?]\s*$/.test(text.slice(0, start))
    let distinctive = false
    if (letters && digits && token.length >= 3) distinctive = true
    else if (camel) distinctive = !COMMON.has(lower)
    else if (caps) distinctive = !COMMON.has(lower)
    else if (capitalized) distinctive = (!initial || IS_ONE.test(text.slice(start + token.length))) && !COMMON.has(lower)
    // (asked of the one name found, never while people's and companies' names are told: Sydney Miller is a person, Air France no place)
    if (!distinctive || PLACES.has(lower) || (PARTS.has(lower) && !ABOUT_ITS_COMPANY.test(text))) continue
    const end = start + token.length
    // a first name is a person's, unless a company's own word follows it (Oscar Health)
    if ((capitalized || caps) && FIRST_NAMES.has(lower) && !COMPANY.test(/^\s+([A-Z][a-z]+)/.exec(text.slice(end))?.[1] ?? '')) continue
    if (COMPANY.test(token) && found.length && /[A-Z][a-z]+\s+$/.test(text.slice(0, start))) continue // the Health of Oscar Health
    if (!namedAsOne(text, start, end, { caps, lower })) continue
    const label = nameLabel(token)
    if (label && !found.includes(label)) found.push(label)
    if (found.length >= max) break
  }
  return found
}

// "BBQ at ours Saturday, 5pm, 18 Birch Lane": an evening, a sale or an opening says when, and what it costs or where. The names in
// it are its people and its place, never a site to look up.
const DAY = /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:days?)?\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b|\b(?:tonight|today|tomorrow|this weekend)\b/i
const CLOCK = /\b\d{1,2}(?::\d\d)?\s?(?:[ap]\.?m\b|ish\b)|\b\d{1,2}:\d\d\b|\bat (?:\d{1,2}|noon)\b|\b\d{1,2}\s?(?:to|-|–)\s?\d{1,2}\b/i
const COSTS = /[$€£]\s?\d|\d\s?% off|\bhalf (?:price|off)\b|\bfree (?:entry|admission)\b/i
const WORK = /\b(?:plan(?:ning)?|roadmap|timeline|schedule|agenda|chart|diagram|map|board|deck|launch)\b/i
/** Whether their words tell of an occasion: two of a day, a time, a price and a street. Not about a company or its software, nor work to plan. */
export function occasion(words) {
  const text = String(words ?? '').slice(0, 1200)
  if (TECH.test(text) || ABOUT_A_COMPANY.test(text) || WORK.test(text)) return false
  return [DAY, CLOCK, COSTS].filter((one) => one.test(text)).length + (new RegExp(`\\b\\d+[a-z]?\\s+(?:[A-Za-z]+\\s+){1,2}(?:${STREET})\\b`, 'i').test(text) ? 1 : 0) >= 2
}

/** Whether the person's words are about software, so .io and .dev come before .com. */
export const techWords = (words) => TECH.test(String(words ?? ''))

/** The likely sites for a name, in the order to offer them. */
export function guessHosts(name, words = '') {
  const label = nameLabel(name)
  if (!label) return []
  return (techWords(words) ? TECH_TLDS : GUESS_TLDS).map((tld) => `${label}.${tld}`)
}

// A page that is a parked domain, a for-sale page or a registrar's placeholder: never offered.
const PARKED = /\b(?:for sale|is for sale|buy this domain|domain (?:is )?(?:for sale|parked|available)|parked (?:domain|free)|this domain|domain name|coming soon|under construction|hugedomains|sedo|afternic|dan\.com|godaddy|namecheap|spaceship|porkbun|squarespace domains|default web site page|welcome to nginx|apache2? (?:default|ubuntu)|it works!?|index of \/|account suspended)\b/i

/** A homepage's title and description, as plain one-line text, or null when it says nothing or is parked. */
export function probeSummary(html) {
  const page = extractText(html)
  const title = page.title.replace(/\s+/g, ' ').trim().slice(0, GUESS_LIMITS.title)
  // its own description only (meta description, else og:description): never body text
  const tags = tagsOf(String(html ?? '').slice(0, 200000), 'meta')
  let description = ''
  for (const name of ['description', 'og:description']) {
    for (const tag of tags) {
      const key = /\s(?:name|property)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase()
      const content = /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag)
      if (key === name && content && !description) description = decodeEntities(content[1] ?? content[2] ?? '')
    }
  }
  description = description.replace(/\s+/g, ' ').trim().slice(0, GUESS_LIMITS.description)
  if (!title && !description) return null
  if (PARKED.test(title) || PARKED.test(description)) return null
  return { title, description }
}

const TRAILING = /(?<!\s)\s+(?:a|an|and|the|of|for|to|with|in|on|by|or|at|your|our)$/i

/**
 * The chip for a guessed site: the host, then a few words of its title in brackets, at most 40 characters. The
 * words are the site's, so only letters, digits, spaces and a little punctuation are kept: no dots, so a title can
 * never put another host into the person's words when they tap it.
 */
export function chipFor({ host, title = '', description = '' }) {
  const label = String(host)
  const room = GUESS_LIMITS.chip - label.length - 3
  const parts = String(title || description).split(/(?<!\s)\s+[|·•–—:-]\s+|(?:(?<!\s)\s+)?[|·•]\s*/).map((part) => part.trim()).filter(Boolean)
  const name = label.split('.')[0]
  const words = (parts.find((part) => part.toLowerCase().replace(/[^a-z0-9]/g, '') !== label.replace(/[^a-z0-9]/g, '') && part.toLowerCase().replace(/[^a-z0-9]/g, '') !== name) || '')
    .replace(/[^A-Za-z0-9 &'’,-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!words || room < 6) return label
  let short = words
  if (short.length > room) {
    short = short.slice(0, room + 1)
    short = short.includes(' ') ? short.slice(0, short.lastIndexOf(' ')) : short.slice(0, room)
  }
  while (TRAILING.test(short)) short = short.replace(TRAILING, '')
  short = short.replace(/[\s,&'’-]+$/, '')
  return short ? `${label} (${short})` : label
}

/** The guessed sites as the agent reads them (outside data): one line a site, its host then its own title and description. */
export const guessLines = (guesses) => guesses.map(({ host, title, description }) => `${host}: ${[title, description].filter(Boolean).join(' / ')}`.slice(0, 360)).join('\n')
