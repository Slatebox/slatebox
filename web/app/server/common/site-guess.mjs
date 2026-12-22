// Guessing the site a person means when they name a brand without a domain ("explanation for k12 architecture"
// means k12.io): the server finds it before the agent's first turn, so the agent does not have to know it.
//   nameCandidates(words)   at most two short distinctive names from the person's own words (k12, Stripe), never common words
//   guessHosts(name, words) the likely sites for a name: name.com, .io, .ai, .app, .dev (tech words put .io first, .dev before .ai and .app)
//   probeSummary(html)      a homepage's title and description, or null for a parked or for-sale page
//   chipFor(guess)          the chip the person taps: "k12.io (Describe a teaching need)", no dots past the host
// Probing itself runs in site-reader.mjs (createSiteReader().guess), over the same safe fetch, robots rules,
// cache and per-person and per-address caps as a full read. Pure: no Meteor, no network here.
import { tagsOf } from '../../imports/api/common/mermaid/text-scan.mjs'
import { decodeEntities, extractText } from './page-text.mjs'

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
march april may june july august september october november december today tomorrow week weeks month months year years quarter roadmap launch
marketing sales hiring pipeline budget meeting meetings review reviews strategy goals okr okrs kpi kpis ai agent agents api ceo cto coo cfo vp hr it
ui ux qa pm faq usa us uk eu nyc sf la mvp b2b b2c saas crm erp pdf csv sql html css json create give write describe compare
list outline summarize summary walk set setup organize run manage get want need like let lets think brainstorm
idea ideas hi hello hey thanks okay ok yes`.split(/\s+/).filter(Boolean))

// Places everyone knows, named as where something happens, not as the person's own brand to look up (PH phone walk on
// PROD, 2026-12-06: "A launch plan for our Product Hunt launch next Tuesday" was answered "did you mean hunt.com …, or
// hunt.io (Threat Hunting Platform)?"). Their words are left out before names are found; a site named outright is still read.
const KNOWN_PLACES = /\b(?:product\s+hunt|hacker\s+news|show\s+hn|ask\s+hn|y\s+combinator|indie\s+hackers|app\s+store|play\s+store|google\s+play|chrome\s+web\s+store|kickstarter|indiegogo|reddit|twitter|linkedin|facebook|instagram|tiktok|youtube|threads|bluesky|mastodon|discord|slack|zoom|google\s+meet|microsoft\s+teams)\b/gi

const ORDINAL_OR_UNIT = /^(?:\d+(?:st|nd|rd|th|s|x|k|m|b|d|h|am|pm|px|gb|mb|kb|tb|ms|hz|mm|cm|km|kg|lb|lbs|ft|in|yr|yrs)|[qhv]\d{1,2}|\d+)$/i

/** A token as a domain label ("k12", "acme-labs"), or null. */
export function nameLabel(raw) {
  const name = String(raw ?? '').toLowerCase().replace(/[’']s$/, '').replace(/[^a-z0-9-]/g, '')
  if (name.length < 2 || name.length > GUESS_LIMITS.name || /^-|-$/.test(name)) return null
  return name
}

/**
 * At most `max` names a person's words may mean a brand or product by: a token with letters and digits (k12, s4hana),
 * a camel-case or all-caps token (GitLab, ACME), or a capitalized word that is not a common word. Never a common word, a
 * number, an ordinal, a unit, a version or a quarter. A sentence that already names a domain is not guessed (the
 * caller reads that site); hyphenated K-12 is a phrase, not a name.
 */
export function nameCandidates(words, max = GUESS_LIMITS.names) {
  const text = String(words ?? '').slice(0, 1200).replace(KNOWN_PLACES, (place) => ' '.repeat(place.length))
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
    else if (capitalized) distinctive = !initial && !COMMON.has(lower)
    if (!distinctive) continue
    const label = nameLabel(token)
    if (label && !found.includes(label)) found.push(label)
    if (found.length >= max) break
  }
  return found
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
