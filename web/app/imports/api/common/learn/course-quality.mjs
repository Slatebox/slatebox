// Public course quality gate (Slatebox Learn, public courses): the checklist a course must pass before it is
// published, every check at once, each failing item with a plain fix hint the builder shows the author. Pure: no
// Meteor, no database, no network. The server (server/learn/public-builder.mjs) passes what it knows: the full
// script (with its check phrases and verifiedAt stamps, before splitScript), the knowledge-check question counts,
// the rubric scores from the 'course-rubric' prompt, the author's own and other public courses' MinHash signatures.
//
// courseQuality(input) → { ok, items: [{ id, label, pass, severity: 'error'|'warn', detail?, fixHint? }] }
// ok is true when every 'error' item passes; a 'warn' item (a near-duplicate of someone else's course) never blocks.
import { holdsTruth, splitScript, validateScript } from './course-script.mjs'
import { JOURNEY_LIMITS, JOURNEY_REASONS, approachMs, beatsOf, restIndex } from './course-journey.mjs'
import { holdsMiddle, iou, regionMap } from './course-regions.mjs'
import { DISCLAIMER_TEXT, REPUTABLE_SOURCES, SENSITIVE_KINDS, sourceTier } from './course-policy.mjs'
import { teachBeforeTest, teachProblemLine } from './course-teach.mjs'
import { QUICK_LIMITS, markedQuick, quickSteps, quickTour, wantsQuick } from './course-quick.mjs'
import { quickTeachProblems, taughtQuick } from './course-quick-teach.mjs'
import { openingFirst, warmUpStop } from './course-opening.mjs'
import { isAssessment } from './assessment.mjs'
import { delightFor, delightKindOf } from '../delight.mjs'

/** The eras that frame a course (its opening and closing), never one of its sections. */
export const FRAME_ERAS = Object.freeze(['opening', 'closing'])

export const COURSE_LENGTHS = Object.freeze([10, 15, 30])
/** The least a course of each length holds. */
export const LENGTH_MINIMUMS = Object.freeze({
  10: Object.freeze({ steps: 12, exhibits: 3, sections: 2 }),
  15: Object.freeze({ steps: 18, exhibits: 4, sections: 3 }),
  30: Object.freeze({ steps: 30, exhibits: 7, sections: 4 }),
})
export const QUALITY_LIMITS = Object.freeze({
  eraCheckQuestions: 3,
  engagementSteps: 2, // poll, confidence, predict together
  verifiedHours: 24,
  timeTolerance: 0.3,
  perDomain: 2,
  reputableShare: 0.6,
  duplicate: 0.85,
  sizeBytes: 240 * 1024,
  rubricMin: 3,
  rubricMean: 3.5,
})
/** The disclaimer chapter of a sensitive course sits among its first this-many steps. */
export const DISCLAIMER_WITHIN = 3
// Steps that ask what the learner thinks, guesses or where they stand (not a graded recall): polls, confidence,
// predictions, and round 2's estimate, spectrum, rank, 2x2, dial and scenario.
export const ENGAGEMENT_KINDS = Object.freeze(['poll', 'confidence', 'predict', 'estimate', 'spectrum', 'rank', 'riskmap', 'dial', 'scenario'])
/** What the 'course-rubric' prompt scores, 1 to 5 each. */
export const RUBRIC_KEYS = Object.freeze(['accuracy', 'clarity', 'depth', 'engagement', 'sources'])

/** Link shorteners: a public course links to the page itself. Config. */
export const SHORTENER_HOSTS = Object.freeze(['bit.ly', 'bitly.com', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rebrand.ly', 'cutt.ly', 'lnkd.in', 'shorturl.at', 'tiny.cc', 'rb.gy', 'v.gd', 'bl.ink', 'soo.gd', 's.id', 'trib.al', 'dlvr.it', 'amzn.to'])
/** Hosts a public course never cites (content farms, link spam, paste sites). Config: the server may pass more. */
export const SPAM_HOSTS = Object.freeze(['pastebin.com', 'ghostbin.com', 'rentry.co', 'telegra.ph', 'ezinearticles.com', 'hubpages.com', 'answers.com', 'quora.com', 'scribd.com', 'coursehero.com', 'chegg.com', 'studocu.com'])
/** Registrable domains a course may cite more than QUALITY_LIMITS.perDomain times (archives and reference sets). */
export const DOMAIN_ALLOWLIST = Object.freeze(['wikipedia.org', 'arxiv.org', 'doi.org', 'archive.org', 'github.com', 'nih.gov', 'who.int', 'cdc.gov', 'europa.eu', 'un.org', 'loc.gov', 'nasa.gov'])
const TRACKING_PARAM = /^(utm_[a-z0-9_]*|ref|ref_src|ref_url|referrer|aff|aff_id|affid|affiliate|affiliate_id|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|mkt_tok|tag)$/i
/** Public suffixes of two labels, enough to find a registrable domain without a full suffix list. */
const TWO_LABEL_SUFFIXES = new Set(['co.uk', 'ac.uk', 'gov.uk', 'org.uk', 'nhs.uk', 'ltd.uk', 'me.uk', 'com.au', 'edu.au', 'gov.au', 'org.au', 'net.au', 'co.nz', 'govt.nz', 'ac.nz', 'org.nz', 'co.jp', 'ac.jp', 'go.jp', 'or.jp', 'co.kr', 'ac.kr', 'go.kr', 'com.br', 'gov.br', 'org.br', 'com.cn', 'edu.cn', 'gov.cn', 'org.cn', 'co.in', 'ac.in', 'gov.in', 'nic.in', 'org.in', 'com.mx', 'gob.mx', 'co.za', 'ac.za', 'gov.za', 'com.sg', 'edu.sg', 'gov.sg', 'com.hk', 'edu.hk', 'gov.hk', 'gc.ca', 'qc.ca', 'on.ca', 'com.tr', 'gov.tr', 'co.il', 'ac.il', 'gov.il', 'com.ar', 'gob.ar', 'europa.eu'])

const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const parse = (url) => {
  try { return new URL(String(url)) } catch { return null }
}
const hostOf = (url) => parse(url)?.hostname.toLowerCase().replace(/^www\./, '') || ''
const hostMatches = (host, entry) => host === entry || host.endsWith('.' + entry)

/** The registrable domain (eTLD+1) of a URL, near enough for counting: 'en.wikipedia.org' → 'wikipedia.org'. */
export function registrableDomain(url) {
  const host = hostOf(url)
  if (!host) return ''
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return host
  const labels = host.split('.')
  if (labels.length <= 2) return host
  const lastTwo = labels.slice(-2).join('.')
  return TWO_LABEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo
}

/** The URL without tracking parameters (utm_*, ref, aff, fbclid, gclid and the like) and without a trailing '?'. */
export function cleanUrl(url) {
  const parsed = parse(url)
  if (!parsed) return String(url ?? '')
  for (const key of [...parsed.searchParams.keys()]) if (TRACKING_PARAM.test(key)) parsed.searchParams.delete(key)
  return parsed.toString().replace(/\?$/, '').replace(/\?#/, '#')
}

/** Whether a URL carries a tracking parameter cleanUrl would remove. */
export const hasTracking = (url) => [...(parse(url)?.searchParams.keys() || [])].some((key) => TRACKING_PARAM.test(key))

/** Every artifact a script cites (exhibits' and artifact steps'), each URL once. */
export function scriptArtifacts(script) {
  const out = new Map()
  for (const step of script?.steps || []) {
    const list = step?.kind === 'exhibit' ? step.artifacts || [] : step?.kind === 'artifact' && step.artifact ? [step.artifact] : []
    for (const artifact of list) if (plain(artifact) && artifact.url && !out.has(artifact.url)) out.set(artifact.url, artifact)
  }
  return [...out.values()]
}

/** Every link a learner can open: artifacts, quote sources, videos, credits, hero images on another host. */
export function scriptLinks(script) {
  const links = []
  const add = (url, where) => { if (typeof url === 'string' && url) links.push({ url, where }) }
  for (const step of script?.steps || []) {
    if (!plain(step)) continue
    for (const artifact of step.kind === 'exhibit' ? step.artifacts || [] : step.kind === 'artifact' && step.artifact ? [step.artifact] : []) add(artifact?.url, step.id)
    if (step.quote) add(step.quote.source, step.id)
    if (step.kind === 'video') add(step.media?.url, step.id)
    for (const credit of step.credits || []) add(credit?.url, step.id)
    for (const cite of Array.isArray(step.cites) ? step.cites : []) add(cite, step.id)
    if (typeof step.hero?.image === 'string' && !step.hero.image.startsWith('/')) add(step.hero.image, step.id)
  }
  return links
}

const INLINE_URL = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ly|xyz|info|biz|me|app|site|shop|link|click|top|ru|cn)\/[^\s<>"')\]]*/gi
/** Web addresses typed into learner-visible text (bodies, prompts, choices): a course links through its sources only. */
export function inlineUrls(script) {
  const found = []
  for (const step of script?.steps || []) {
    if (!plain(step)) continue
    for (const match of courseText({ steps: [step] }).matchAll(INLINE_URL)) found.push({ url: match[0], where: step.id })
  }
  return found
}

// ---- time ---------------------------------------------------------------------------------------------------------

/** Seconds a learner spends on each kind of step, on average (a video uses its own length when it has one). */
export const STEP_SECONDS = Object.freeze({
  chapter: 40, exhibit: 90, artifact: 60, video: 150, poll: 20, confidence: 15, predict: 40, check: 35, reflect: 75, eraCheck: 30, exercise: 180, finale: 20,
  // round 2 interactions: placing several chips or wiring a flow takes longer than one pick
  timeline: 60, estimate: 40, spectrum: 20, rank: 45, tree: 75, pipeline: 60, chain: 75, riskmap: 60, spot: 60, dial: 45, scenario: 60,
})
const EXTRA_ARTIFACT_SECONDS = 15
const ERA_CHECK_QUESTION_SECONDS = 30

/**
 * Minutes a course takes, estimated from its steps: each kind's seconds (STEP_SECONDS), an exhibit's extra artifacts,
 * a video's own length (media.seconds), a knowledge check's questions (eraCheckQuestions: { [pathStepId]: n }).
 */
export function estimateMinutes(script, { eraCheckQuestions = {} } = {}) {
  let seconds = 0
  for (const step of script?.steps || []) {
    if (!plain(step)) continue
    if (step.kind === 'video' && Number.isFinite(step.media?.seconds) && step.media.seconds > 0) seconds += step.media.seconds
    else if (step.kind === 'eraCheck') seconds += Math.max(1, questionsOf(step, eraCheckQuestions)) * ERA_CHECK_QUESTION_SECONDS
    else seconds += STEP_SECONDS[step.kind] ?? 30
    if (step.kind === 'exhibit') seconds += Math.max(0, (step.artifacts || []).length - 1) * EXTRA_ARTIFACT_SECONDS
  }
  return Math.round((seconds / 60) * 10) / 10
}
/**
 * What a course of a length must fit (the 'time' item and the length minimums): the most and least minutes the time
 * check allows, and the least steps, exhibits, sections, polls and section-check questions it holds. A fix keeps the
 * course inside this. → { minutes, most, least, steps, exhibits, sections, engagement, eraCheckQuestions } | null
 */
export function lengthBudget(minutes) {
  if (!COURSE_LENGTHS.includes(minutes)) return null
  const slack = minutes * QUALITY_LIMITS.timeTolerance
  return {
    minutes, most: Math.round((minutes + slack) * 10) / 10, least: Math.round((minutes - slack) * 10) / 10,
    ...LENGTH_MINIMUMS[minutes], engagement: QUALITY_LIMITS.engagementSteps, eraCheckQuestions: QUALITY_LIMITS.eraCheckQuestions,
  }
}
const questionsOf = (step, counts) => {
  const fromMap = counts?.[step.pathStepId]
  if (Number.isInteger(fromMap)) return fromMap
  if (Array.isArray(step.questions)) return step.questions.length
  return Number.isInteger(step.questionCount) ? step.questionCount : 0
}

// ---- near-duplicates (MinHash) ------------------------------------------------------------------------------------

export const MINHASH_SIZE = 128
const SHINGLE = 3
const MASK = 0xffffffff

/** The learner-visible words of a script (titles, headlines, bodies, prompts, choices), for duplicate detection. */
export function courseText(script) {
  const parts = []
  const push = (value) => { if (typeof value === 'string') parts.push(value) }
  for (const step of script?.steps || []) {
    if (!plain(step)) continue
    for (const key of ['title', 'kicker', 'headline', 'body', 'whatChanged', 'whyItMattered', 'prompt', 'reveal', 'summary', 'caption']) push(step[key])
    for (const list of [step.options, step.choices, step.question?.choices]) for (const item of Array.isArray(list) ? list : []) push(item)
    push(step.question?.prompt)
    push(step.quote?.text)
    if (step.beforeAfter) { push(step.beforeAfter.before); push(step.beforeAfter.after) }
    for (const fact of Array.isArray(step.keyFacts) ? step.keyFacts : []) push(fact)
  }
  return parts.join(' ')
}

// FNV-1a then a 32-bit mix: stable across runs and machines (a signature is stored and compared later).
const fnv = (value) => {
  let h = 0x811c9dc5
  for (let i = 0; i < value.length; i++) { h ^= value.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h >>> 0
}
const mix = (x, seed) => {
  let h = (x ^ seed) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}
const SEEDS = Array.from({ length: MINHASH_SIZE }, (_, i) => mix(i + 1, 0x9e3779b9))

/** A MinHash signature (MINHASH_SIZE numbers) of a text's word 3-grams. Empty text → []. */
export function minhashSignature(value) {
  const words = String(value ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || []
  if (!words.length) return []
  const shingles = new Set()
  if (words.length < SHINGLE) shingles.add(fnv(words.join(' ')))
  for (let i = 0; i + SHINGLE <= words.length; i++) shingles.add(fnv(words.slice(i, i + SHINGLE).join(' ')))
  const signature = new Array(MINHASH_SIZE).fill(MASK)
  for (const shingle of shingles) {
    for (let k = 0; k < MINHASH_SIZE; k++) {
      const h = mix(shingle, SEEDS[k])
      if (h < signature[k]) signature[k] = h
    }
  }
  return signature
}

/** The estimated Jaccard similarity of two signatures, 0 to 1 (0 when either is empty or they differ in size). */
export function signatureSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return 0
  let same = 0
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++
  return same / a.length
}

const signatureOf = (course) => (Array.isArray(course?.signature) ? course.signature : minhashSignature(course?.text ?? courseText(course?.script)))

// ---- sources ------------------------------------------------------------------------------------------------------

/** The share of a course's artifacts from reputable sources: primary counts 1, Wikipedia (secondary) counts 1/2. */
export function reputableShare(script, sources = REPUTABLE_SOURCES) {
  const artifacts = scriptArtifacts(script)
  if (!artifacts.length) return 0
  const score = artifacts.reduce((sum, artifact) => {
    const tier = sourceTier(artifact.url, sources)
    return sum + (tier === 'primary' ? 1 : tier === 'secondary' ? 0.5 : 0)
  }, 0)
  return score / artifacts.length
}

const byteLength = (value) => new TextEncoder().encode(value).length

// ---- interactions: concept first, varied, better than a column (round 2 standing rule, owner 2026-12-04) ----------
//
// Every interactive step names what it teaches (`teaches`), and its kind is picked from that concept (FIT), never by
// habit. A course mixes enough kinds (VARIETY_MIN), never runs the same kind more than RUN_MAX times in a row, and keeps
// column boards (a poll, a scale, a prediction, a one-answer check, a sort) to COLUMN_SHARE_MAX of its interactions:
// the rule caps columns, it does not ban them. FIT, the "better than a column" lines and the targets below are the one
// table the quality gate, the course builders and their prompts share (fitPromptText).

/** The concepts a step can teach. */
export const TEACHES = Object.freeze(['when', 'how-much', 'stance', 'priority', 'is-a', 'flow', 'leads-to', 'two-factors', 'spot', 'depends', 'decide', 'recall', 'reflect'])

/**
 * Concept → the interaction kinds that teach it, and what the step's data needs. Kinds are the catalog's names:
 * quick-poll is a poll step, check a one-answer check (single, multi or true or false), the rest their own step kinds.
 */
export const FIT = Object.freeze({
  when: Object.freeze({ kinds: Object.freeze(['timeline']), needs: 'dated chips, every chip with a sourced date' }),
  'how-much': Object.freeze({ kinds: Object.freeze(['estimate']), needs: 'a sourced number and its unit' }),
  stance: Object.freeze({ kinds: Object.freeze(['spectrum', 'rank', 'quick-poll']), needs: 'no right answer' }),
  priority: Object.freeze({ kinds: Object.freeze(['rank']), needs: 'three or more items to trade off' }),
  'is-a': Object.freeze({ kinds: Object.freeze(['tree']), needs: 'a tree at least two levels deep' }),
  flow: Object.freeze({ kinds: Object.freeze(['pipeline']), needs: 'three or more slots' }),
  'leads-to': Object.freeze({ kinds: Object.freeze(['chain', 'scenario']), needs: 'three or more links' }),
  'two-factors': Object.freeze({ kinds: Object.freeze(['riskmap']), needs: 'two named axes' }),
  spot: Object.freeze({ kinds: Object.freeze(['spot']), needs: 'a picture with three or more regions' }),
  depends: Object.freeze({ kinds: Object.freeze(['dial']), needs: 'a formula from the table and sourced marks' }),
  decide: Object.freeze({ kinds: Object.freeze(['scenario', 'predict']), needs: 'a sourced outcome' }),
  recall: Object.freeze({ kinds: Object.freeze(['check', 'timeline', 'chain']), needs: 'a sourced fact' }),
  reflect: Object.freeze({ kinds: Object.freeze(['reflect']), needs: 'an open prompt' }),
})

/** What each kind shows that a plain column sort cannot (design section 1); the builders explain their pick with it. */
export const BETTER_THAN_COLUMN = Object.freeze({
  timeline: 'it shows distance in time, not just order: crowded years look crowded, and two events can share a year',
  estimate: 'the learner commits to a size with no options to rule out; a log scale makes big jumps felt, a range teaches calibration',
  spectrum: 'opinions are continuous: the class spread shows where people really stand, and a paired spectrum shows how far they moved',
  rank: 'it forces trade-offs (you cannot pick everything) and compares your order with the class',
  tree: 'it shows "is a kind of": columns flatten a hierarchy into false peers',
  pipeline: 'arrows carry meaning: order plus what feeds what, and the packet run shows the flow working',
  chain: 'it shows lineage and many-to-many links that a column cuts',
  riskmap: 'two factors at once, and the result is a real team map that stays on the slate',
  spot: 'it finds the signs in context, the way they show up in real life, not as a list of words',
  dial: 'it shows how one thing depends on another: the learner finds the threshold themselves',
  scenario: 'it shows consequences: each choice leads somewhere',
  'quick-poll': 'a column is fine when the concept really is one pick from a few',
  predict: 'one committed guess before the reveal is the point',
  check: 'one sourced fact, one answer: a column is fine for recall',
  reflect: 'the learner\'s own words, which can seed the retro',
})

/** The least number of distinct interaction kinds, by course length in minutes (library courses use 30). */
export const VARIETY_MIN = Object.freeze({ 10: 3, 15: 4, 30: 6 })
/** No more than this many interactive steps of one kind in a row. */
export const RUN_MAX = 2
/** Column boards stay at or under this share of a course's interactions. */
export const COLUMN_SHARE_MAX = 0.4
/** The kinds that are column boards (one pick into a column, or a sort into columns). */
export const COLUMN_KINDS = Object.freeze(['quick-poll', 'confidence-scale', 'predict', 'check', 'graded-sort'])
/** Courses this long or longer leave the learner something to keep or share (interaction-useful). */
export const USEFUL_FROM_MINUTES = 15
/** Round 2's first kinds (wave A). A course maker that can make all of them is held to the interaction items. */
export const WAVE_A_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])

/**
 * How the interaction items count for a course maker that can make `producerKinds` (interaction kinds): errors, unless
 * the maker cannot make the wave A kinds yet (the public builder before its draft tool learns them), when no author
 * could fix them and they are warnings that say so. Without producerKinds (a library course, a hand-written script):
 * errors.
 */
export function interactionSeverity(producerKinds) {
  if (!Array.isArray(producerKinds)) return 'error'
  return WAVE_A_KINDS.every((kind) => producerKinds.includes(kind)) ? 'error' : 'warn'
}

// A script step's kind → its interaction kind (the catalog's name). Round 2 step kinds are their own.
const STEP_INTERACTION = Object.freeze({ poll: 'quick-poll', confidence: 'confidence-scale', predict: 'predict', check: 'check', reflect: 'reflect' })
const ROUND2_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline', 'chain', 'riskmap', 'spot', 'dial', 'scenario'])
// A knowledge check question's type → its interaction kind (engine quiz.ts types, round 2 included).
const QUESTION_INTERACTION = Object.freeze({
  single: 'check', multi: 'check', truefalse: 'check', sort: 'graded-sort', order: 'order', match: 'match',
  place: 'timeline', estimate: 'estimate', rank: 'rank', tree: 'tree', slot: 'pipeline', connect: 'chain', quadrant: 'riskmap', spot: 'spot', band: 'dial', route: 'scenario',
})

/** The interaction kind a script step plays, or null for a step that takes no answer (an eraCheck is its questions). */
export function interactionKindOf(step) {
  if (!plain(step)) return null
  if (STEP_INTERACTION[step.kind]) return STEP_INTERACTION[step.kind]
  return ROUND2_KINDS.includes(step.kind) ? step.kind : null
}
/** The interaction kind of a knowledge check question's type, or null when the type is unknown. */
export const questionKindOf = (type) => QUESTION_INTERACTION[type] ?? null

const asArray = (value) => (Array.isArray(value) ? value : [])
const asQuestion = (q) => {
  if (typeof q === 'string') return { type: q }
  return plain(q) ? q : {}
}
const questionTypes = (step, kinds) => {
  const fromMap = kinds?.[step.pathStepId]
  return (Array.isArray(fromMap) ? fromMap : asArray(step.questions)).map(asQuestion)
}

/**
 * Every interaction a learner meets, in script order: each answer step, and each question of a knowledge check (its
 * types from `eraCheckKinds` { [pathStepId]: [type | { type, teaches? }] } or the step's own `questions`; a question of
 * unknown type is left out, since what it plays cannot be seen). → [{ stepId, where, kind, teaches, column, step, question? }]
 */
export function scriptInteractions(script, { eraCheckKinds = {} } = {}) {
  return asArray(script?.steps).filter(plain).flatMap((step) => {
    if (step.kind === 'eraCheck') {
      return questionTypes(step, eraCheckKinds)
        .map((question, i) => ({ question, i, kind: questionKindOf(question.type) }))
        .filter(({ kind }) => kind)
        .map(({ question, i, kind }) => ({ stepId: step.id, where: `${step.id} question ${i + 1}`, kind, teaches: question.teaches ?? null, column: COLUMN_KINDS.includes(kind), step, question, inCheck: true }))
    }
    const kind = interactionKindOf(step)
    return kind ? [{ stepId: step.id, where: step.id, kind, teaches: step.teaches ?? null, column: COLUMN_KINDS.includes(kind), step, inCheck: false }] : []
  })
}

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const rangeOf = (step) => (Array.isArray(step.range) && num(step.range[0]) !== null && num(step.range[1]) !== null && step.range[0] < step.range[1] ? step.range : null)
const sourced = (step, item = null) => Boolean(text(item?.factId) || text(step.factId) || (Array.isArray(step.cites) && step.cites.length))
const idOf = (value) => {
  if (typeof value === 'string') return value
  return plain(value) ? value.id : null
}

/** How deep a tree step goes below its root (a card under a parent under the root is 2). */
export function treeDepth(step) {
  const root = idOf(step?.root) ?? 'root'
  const under = new Map([...asArray(step?.parents), ...asArray(step?.cards)].filter((item) => plain(item) && item.id).map((item) => [item.id, idOf(item.under) ?? root]))
  // the steps from a card up to the root; Infinity when its line never reaches the root (a loop, an unknown parent)
  const depthOf = (id, seen = new Set()) => {
    if (id === root) return 0
    if (!under.has(id) || seen.has(id)) return Infinity
    return 1 + depthOf(under.get(id), new Set([...seen, id]))
  }
  return Math.max(0, ...[...under.keys()].map((id) => depthOf(id)).filter(Number.isFinite))
}

/**
 * What is wrong with an interaction's data for its kind (the data half of interaction-fit), as plain sentences. A
 * question inside a knowledge check is checked by the engine's own validators; this reads script steps.
 */
export function interactionDataProblems(entry) {
  if (!entry || entry.inCheck) return []
  const { step, kind, where } = entry
  const problems = []
  const say = (message) => problems.push(`${where}: ${message}`)
  const list = (value) => (Array.isArray(value) ? value.filter(plain) : [])
  switch (kind) {
    case 'timeline': {
      const range = rangeOf(step)
      const chips = list(step.chips)
      if (!range) say('a timeline needs a range, first year before last.')
      if (!chips.length) say('a timeline needs chips to place.')
      if (chips.some((chip) => num(chip.at) === null || (range && (chip.at < range[0] || chip.at > range[1])))) say('every chip needs its true date inside the range.')
      if (chips.length > 1 && new Set(chips.map((chip) => chip.at)).size < 2) say('the chips all share one date, so there is no distance to see: use a check, or add chips from other years.')
      if (chips.some((chip) => !sourced(step, chip))) say('every chip\'s date needs a source (factId or cites).')
      break
    }
    case 'estimate': {
      const range = rangeOf(step)
      const answer = num(step.answer)
      if (!range) say('an estimate needs a range, low before high.')
      if (answer === null) say('an estimate needs its true number.')
      else if (range && (answer <= range[0] || answer >= range[1])) say('the true number sits at an end of the range, which gives it away: widen the range.')
      if (step.scale === 'log' && range && range[0] <= 0) say('a log scale starts above zero.')
      if (!text(step.unit)) say('an estimate names its unit.')
      if (!sourced(step)) say('the true number needs a source (factId or cites).')
      break
    }
    case 'spectrum': {
      const labels = Array.isArray(step.labels) ? step.labels.map(text) : []
      if (labels.length !== 2 || labels.some((label) => !label)) say('a spectrum names its two ends.')
      break
    }
    case 'rank': {
      const items = Array.isArray(step.items) ? step.items.map((item) => (typeof item === 'string' ? item : item?.label)).map(text) : []
      if (items.length < 3) say('a ranking needs three or more items to trade off; with two, it is a poll.')
      if (items.length > 8) say('a ranking has at most eight items.')
      if (new Set(items).size !== items.length) say('a ranking\'s items are all different.')
      break
    }
    case 'tree':
      if (treeDepth(step) < 2) say('a tree needs at least two levels (cards under parents under the root); one level is a column sort.')
      break
    case 'pipeline': {
      const slots = list(step.slots)
      const pieces = list(step.pieces)
      if (slots.length < 3) say('a pipeline needs three or more slots.')
      if (slots.some((slot) => pieces.filter((piece) => piece.slot === slot.id).length !== 1)) say('each slot takes exactly one piece.')
      break
    }
    case 'chain':
      if (list(step.nodes).length < 3 || !Array.isArray(step.edges) || step.edges.length < 3) say('a chain needs three or more links.')
      break
    case 'riskmap':
      if (!text(step.x?.label) || !text(step.y?.label)) say('a 2x2 names both of its axes.')
      if (list(step.cards).length < 2) say('a 2x2 needs at least two cards to place.')
      break
    case 'spot':
      if (!plain(step.art) || list(step.regions).length < 3) say('a spot step needs a picture with three or more regions.')
      break
    case 'dial':
      if (!['exp', 'linear', 'step', 'table'].includes(step.readout?.fn)) say('a dial\'s readout is one of the formulas exp, linear, step or table.')
      if (list(step.marks).some((mark) => !text(mark.source))) say('every mark on a dial names its source.')
      break
    case 'scenario':
      if (list(step.stations).length < 3 || !Array.isArray(step.best) || !step.best.length) say('a scenario needs three or more stations and a best route.')
      break
    default:
  }
  return problems
}

/** The FIT table, the "better than a column" lines and the targets, as plain lines for a builder's prompt. */
export function fitPromptText() {
  const concepts = TEACHES.map((concept) => `${concept}: ${FIT[concept].kinds.join(' or ')} (needs ${FIT[concept].needs})`).join('; ')
  const better = Object.entries(BETTER_THAN_COLUMN).map(([kind, line]) => `${kind}: ${line}`).join('; ')
  const targets = Object.entries(VARIETY_MIN).map(([minutes, n]) => `${n} kinds for ${minutes} minutes`).join(', ')
  return `concepts and the kinds that teach them: ${concepts}. why each kind beats a column: ${better}. targets: at least ${targets}; never more than ${RUN_MAX} steps of one kind in a row; column kinds (${COLUMN_KINDS.join(', ')}) at most ${Math.round(COLUMN_SHARE_MAX * 100)}% of all interactions.`
}

const KEEPABLE = (entry) => (entry.kind === 'rank' && entry.step.answer === undefined && !entry.inCheck) || entry.kind === 'spectrum' || entry.kind === 'riskmap' || (entry.kind === 'reflect' && entry.step.toRetro === true)

/**
 * The interaction items of the checklist: interaction-variety, interaction-runs, column-share, interaction-fit
 * (errors) and interaction-useful (a warning). `minutes` the course's length (null when not one of 10, 15, 30);
 * `library` true for a library course (held to the 30-minute targets).
 */
export function interactionItems(script, { minutes = null, library = false, eraCheckKinds = {}, severity: gate = 'error' } = {}) {
  const items = []
  const later = gate === 'warn' ? ' A warning until this course builder can make timelines, estimates, spectrums, rankings, trees and pipelines.' : ''
  const item = (id, label, pass, { severity = gate, detail, fixHint } = {}) => {
    const said = !pass && later && severity === 'warn' && id !== 'interaction-useful' ? `${detail || ''}${later}`.trim() : detail
    items.push({ id, label, pass: Boolean(pass), severity, ...(said && { detail: said }), ...(!pass && fixHint && { fixHint }) })
  }
  const all = scriptInteractions(script, { eraCheckKinds })
  const length = VARIETY_MIN[minutes] ? minutes : 10
  const need = VARIETY_MIN[library ? 30 : length]
  const kinds = [...new Set(all.map((entry) => entry.kind))]
  item('interaction-variety', `At least ${need} kinds of interaction`, kinds.length >= need, {
    detail: `${kinds.length} ${kinds.length === 1 ? 'kind' : 'kinds'}: ${kinds.join(', ') || 'none'}.`,
    fixHint: `Swap a few column questions for kinds that fit their concept: a timeline for when things happened, an estimate for a number, a spectrum or a ranking for where people stand, a tree for kinds of things, a pipeline for a process (${need} kinds or more).`,
  })
  // runs of one kind, in order: each interaction starts a new run or joins the one before it
  const runs = all.reduce((list, entry) => {
    const last = list[list.length - 1]
    if (last && last[0].kind === entry.kind) last.push(entry)
    else list.push([entry])
    return list
  }, []).filter((run) => run.length > RUN_MAX)
  item('interaction-runs', `No more than ${RUN_MAX} of the same kind in a row`, runs.length === 0, {
    detail: runs.length ? `${runs.slice(0, 3).map((run) => `${run.length} ${run[0].kind} in a row: ${run.map((e) => e.where).join(', ')}`).join('; ')}.` : undefined,
    fixHint: 'Move one of them, or turn one into another kind that fits what it teaches.',
  })
  const columns = all.filter((entry) => entry.column).length
  const share = all.length ? columns / all.length : 0
  item('column-share', `Column questions are ${Math.round(COLUMN_SHARE_MAX * 100)}% or less of the interactions`, share <= COLUMN_SHARE_MAX, {
    detail: `${columns} of ${all.length} (${Math.round(share * 100)}%).`,
    fixHint: `Polls, scales, predictions, one-answer checks and sorts are columns: turn some into a timeline, estimate, spectrum, ranking, tree or pipeline that fits the concept, so columns are at most ${Math.round(COLUMN_SHARE_MAX * 100)}%.`,
  })
  const conceptProblem = (entry) => {
    if (!entry.inCheck && !entry.teaches) return `${entry.where} (${entry.kind}) names no concept (teaches).`
    if (!entry.teaches) return null
    if (!TEACHES.includes(entry.teaches)) return `${entry.where} teaches "${entry.teaches}", which is not a concept (${TEACHES.join(', ')}).`
    return FIT[entry.teaches].kinds.includes(entry.kind) ? null : `${entry.where} teaches ${entry.teaches}, which a ${entry.kind} does not; use ${FIT[entry.teaches].kinds.join(' or ')}.`
  }
  const misfits = all.flatMap((entry) => [conceptProblem(entry), ...interactionDataProblems(entry)].filter(Boolean))
  item('interaction-fit', 'Each interaction fits what it teaches', misfits.length === 0, {
    detail: misfits.length ? `${misfits.slice(0, 5).join(' ')}${misfits.length > 5 ? ` And ${misfits.length - 5} more.` : ''}` : undefined,
    fixHint: 'Name what each interactive step teaches (teaches) and pick its kind from the fit table: when → timeline, how-much → estimate, stance → spectrum, ranking or poll, priority → ranking, is-a → tree, flow → pipeline, decide → scenario or prediction, recall → check, timeline or chain, reflect → reflection. Fix the data named.',
  })
  const longEnough = library || (Number.isFinite(minutes) && minutes >= USEFUL_FROM_MINUTES)
  const keepable = all.filter(KEEPABLE)
  const kept = keepable.length ? `${keepable.map((e) => e.where).join(', ')}.` : undefined
  item('interaction-useful', 'Leaves the learner something to keep or share', !longEnough || keepable.length > 0, {
    severity: 'warn',
    detail: longEnough ? kept : `Not needed under ${USEFUL_FROM_MINUTES} minutes.`,
    fixHint: 'Add one ungraded step whose result stays useful: a ranking the class agrees on, a spectrum, a 2x2 map of their own work, or a reflection carried into the retro (toRetro).',
  })
  return items
}

// ---- a course must use the canvas (camera journeys) ---------------------------------------------------------------

const within = (outer, inner) => Boolean(outer && inner) && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1
const touches = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const areaOf = (b) => (b ? b.width * b.height : 0)
const INTERACTIVE_STOP = (stop) => Boolean(stop.gate || (Array.isArray(stop.boards) && stop.boards.length)) && stop.kind !== 'finale'

/**
 * The canvas items of the checklist (owner, 2026-12-05: a course is a guided journey across one slate, never a deck of
 * single-station cuts), measured on the COMPILED tour, so the defaults count as much as what the author wrote:
 *   canvas.cuts       single-station cuts (rest to rest, boxes apart, nothing wider between) are 35% or less of moves
 *   canvas.orient     every era of moments is entered on a frame that shows its moments (2 or more of its pins)
 *   canvas.walk       every era of 3 or more moments has a pan along its rail
 *   canvas.detail     at least half of the moments with a paper or a quote get a push into it
 *   canvas.question   every question asked after its moment is framed first with that moment (an era check with its
 *                     rail; an opening question wider than itself); one asked before (predict, estimate) never is
 *   canvas.purpose    every move has a reason and shows something new (never the same frame and focus again); a scale
 *                     step is 8x or less (a push 60x)
 *   canvas.restraint  3 moves or fewer before a rest, presses 1.8x the stops or fewer, 6 s of camera before a rest
 * `compiled` is compileCourse's output. → items, as courseQuality's.
 */
export function journeyItems(compiled, { severity = 'error' } = {}) {
  const items = []
  const item = (id, label, pass, { detail, fixHint } = {}) => items.push({ id, label, pass: Boolean(pass), severity, ...(!pass && detail && { detail }), ...(!pass && fixHint && { fixHint }) })
  const tour = compiled?.tour?.steps || []
  const slates = new Map((compiled?.slates || []).map((s) => [s.key, regionMap(s.regions || [])]))
  const restore = 'Restore the camera journey: take the journey off the steps named so the defaults use the canvas, or keep at most 3 moves before a question and 2 after it.'
  const frames = []
  tour.forEach((stop, i) => beatsOf(stop).forEach((beat, k) => frames.push({ stop, i, k, beat, box: beat.box || stop.box })))
  // cuts
  let changes = 0, cuts = 0
  const cutAt = []
  for (let f = 1; f < frames.length; f++) {
    const a = frames[f - 1], b = frames[f]
    changes++
    if (a.i !== b.i && a.beat.rest && b.beat.rest && !b.beat.through && !touches(a.box, b.box)) { cuts++; if (cutAt.length < 4) cutAt.push(b.stop.id) }
  }
  const share = changes ? cuts / changes : 0
  item('canvas.cuts', `Single-station cuts are ${Math.round(JOURNEY_LIMITS.cutShare * 100)}% of moves or fewer`, share <= JOURNEY_LIMITS.cutShare, {
    detail: `${cuts} of ${changes} moves (${Math.round(share * 100)}%) cut from one stop straight to another, for example at ${cutAt.join(', ')}.`, fixHint: restore,
  })
  // the eras: their sections on each slate, with their pins and moments
  const eras = []
  for (const [key, R] of slates) {
    for (const sec of [...R.values()].filter((r) => r.kind === 'section')) {
      const pins = [...R.values()].filter((r) => r.kind === 'pin' && holdsMiddle(sec.box, r.box))
      const moments = [...R.values()].filter((r) => r.kind === 'moment' && holdsMiddle(sec.box, r.box))
      if (moments.length) eras.push({ key, sec, pins, moments })
    }
  }
  const inEra = (e, f) => f.stop.slate === e.key && holdsMiddle(e.sec.box, f.stop.box)
  const unoriented = eras.filter((e) => {
    const first = frames.findIndex((f) => inEra(e, f))
    if (first < 0) return false
    const marks = e.pins.length ? e.pins : e.moments
    const need = Math.min(2, marks.length)
    // the frames that bring the learner into the era: the stop's approach and its rest (a compound beat's way in too)
    const stop = frames[first].i
    return !frames.filter((f) => f.i === stop).some((f) => [f.box, f.beat.through].some((box) => box && marks.filter((m) => holdsMiddle(box, m.box)).length >= need))
  })
  // a course compiled without camera journeys has no regions at all: nothing on its slate was laid out to travel across
  const journeyed = [...slates.values()].some((R) => R.size > 0)
  item('canvas.orient', 'Every era opens on a view of its moments', journeyed && unoriented.length === 0, {
    detail: journeyed ? `Entered without its moments in view: ${unoriented.map((e) => e.sec.era || e.sec.id).join(', ')}.` : 'The course was compiled without camera journeys (camera: 2), so it plays as a deck of single stops.', fixHint: 'Open the era with enter-era or overview, so its rail of moments is on screen before the first room.',
  })
  const unwalked = eras.filter((e) => e.moments.length >= 3 && !frames.some((f) => f.beat.move === 'pan' && f.stop.slate === e.key && holdsMiddle(e.sec.box, f.box)))
  item('canvas.walk', 'Every era of 3 or more moments pans along its timeline', journeyed && unwalked.length === 0, {
    detail: `No pan along: ${unwalked.map((e) => e.sec.era || e.sec.id).join(', ')}.`, fixHint: 'Walk to each moment along the era\'s rail (the walk preset), from the moment before it.',
  })
  // detail: a push into a moment's paper or quote, or a stop that dives into its paper
  const detailed = new Set()
  const withDetail = new Set()
  for (const R of slates.values()) for (const r of R.values()) if ((r.kind === 'specimen' || r.kind === 'quote') && r.of) withDetail.add(r.of)
  for (const f of frames) {
    const R = slates.get(f.stop.slate) || new Map()
    if (f.beat.move === 'push' && f.beat.region) { const r = R.get(f.beat.region); if (r?.of) detailed.add(r.of) }
    if (f.stop.deep) { const r = R.get(`artifact:${f.stop.id}`); if (r?.of) detailed.add(r.of) }
  }
  const pushed = [...withDetail].filter((x) => detailed.has(x)).length
  item('canvas.detail', 'At least half of the moments with a paper or quote are pushed into', journeyed && (!withDetail.size || pushed * 2 >= withDetail.size), {
    detail: `${pushed} of ${withDetail.size} moments with a paper or quote get a closer look.`, fixHint: 'Push into the moment\'s paper or quote after its room (the inspect preset).',
  })
  // questions in context
  const seen = new Set()
  const unframed = []
  let lastOk = null
  let lastMoment = null // { id, slate, box } of the last moment visited
  tour.forEach((stop, i) => {
    const R = slates.get(stop.slate) || new Map()
    if (stop.kind === 'exhibit') { seen.add(stop.id); lastMoment = { id: stop.id, slate: stop.slate, box: stop.box } }
    if (!INTERACTIVE_STOP(stop) || String(stop.id).includes('~')) return
    const station = R.get(`station:${stop.id}`) || R.get(`check:${stop.id}`)
    if (!station) return
    const beats = beatsOf(stop)
    const first = beats[0].rest ? frames.filter((f) => f.i < i).at(-1)?.box : beats[0].box
    const firstBox = beats[0].rest && beats[0].through ? beats[0].through : first
    let ok = true
    let tests = null
    if (stop.kind === 'eraCheck') {
      const sec = [...R.values()].find((r) => r.kind === 'section' && holdsMiddle(r.box, stop.box))
      const rail = sec ? R.get(`rail:${sec.id.slice('section:'.length)}`) : null
      const moments = sec ? [...R.values()].filter((r) => r.kind === 'moment' && holdsMiddle(sec.box, r.box)) : []
      const context = rail ? [rail.box] : moments.map((m) => m.box)
      ok = !context.length || (within(firstBox, station.box) || holdsMiddle(firstBox, station.box)) && context.some((c) => holdsMiddle(firstBox, c))
    } else {
      // under its moment's room, or standing on its own after a moment of its era (it tests the moment it follows)
      const sec = [...R.values()].find((r) => r.kind === 'section' && holdsMiddle(r.box, stop.box))
      const follows = !station.of && lastMoment && lastMoment.slate === stop.slate && sec && holdsMiddle(sec.box, lastMoment.box) ? lastMoment.id : null
      tests = station.of || follows
      if (tests) {
        // asked before its moment is taught (a prediction, an estimate): it must not show the answer first
        if (!seen.has(tests)) return
        const moment = R.get(`moment:${tests}`)
        ok = Boolean(firstBox && moment && holdsMiddle(firstBox, station.box) && holdsMiddle(firstBox, moment.box)) || Boolean(lastOk && lastOk.of === tests && lastOk.i === i - 1)
      } else ok = Boolean(firstBox) && areaOf(firstBox) >= areaOf(station.box) * 2 && holdsMiddle(firstBox, station.box) || i > 0 && INTERACTIVE_STOP(tour[i - 1])
    }
    if (ok) lastOk = { of: tests || station.of, i }
    else if (unframed.length < 50) unframed.push(stop.id)
  })
  item('canvas.question', 'Every question is framed with the moment it tests first', unframed.length === 0, {
    detail: `Asked without its moment in view: ${unframed.slice(0, 5).join(', ')}${unframed.length > 5 ? ` and ${unframed.length - 5} more` : ''}.`, fixHint: 'Put each question in context first (question-in-context), or leave its journey out so the default does.',
  })
  // purpose
  const pointless = []
  for (let f = 1; f < frames.length; f++) {
    const a = frames[f - 1], b = frames[f]
    if (b.beat.rest && !Array.isArray(b.stop.beats)) continue
    const why = !b.beat.rest && !JOURNEY_REASONS.includes(b.beat.reason) ? 'no reason' : null
    const same = !b.beat.rest && b.beat.move !== 'hold' && iou(a.box, b.box) >= JOURNEY_LIMITS.same && JSON.stringify(a.beat.focus || null) === JSON.stringify(b.beat.focus || null) ? 'the same frame again' : null
    const step = a.i === b.i && areaOf(a.box) && areaOf(b.box) ? Math.sqrt(Math.max(areaOf(a.box), areaOf(b.box)) / Math.min(areaOf(a.box), areaOf(b.box))) : 1
    // a push into a paper and an overview of the whole course may go far (60x); any other move steps 8x or less
    const far = ['push', 'overview'].includes(b.beat.move) || ['push', 'overview'].includes(a.beat.move)
    const jump = step > (far ? JOURNEY_LIMITS.pushStep : JOURNEY_LIMITS.scaleStep) ? `a ${Math.round(step)}x jump` : null
    const problem = why || same || jump
    if (problem && pointless.length < 50) pointless.push(`${b.stop.id} (${b.beat.id}: ${problem})`)
  }
  item('canvas.purpose', 'Every camera move reveals something new, for a reason', pointless.length === 0, {
    detail: `${pointless.slice(0, 4).join('; ')}${pointless.length > 4 ? ` and ${pointless.length - 4} more` : ''}.`, fixHint: restore,
  })
  // restraint
  const crowded = tour.filter((stop) => restIndex(beatsOf(stop)) > JOURNEY_LIMITS.before).map((s) => s.id)
  const slow = tour.filter((stop) => approachMs(stop) > JOURNEY_LIMITS.autoMs).map((s) => s.id)
  const presses = frames.length
  const ratio = tour.length ? presses / tour.length : 0
  item('canvas.restraint', `At most ${JOURNEY_LIMITS.before} moves before a question, ${JOURNEY_LIMITS.pressRatio} presses a stop`, !crowded.length && !slow.length && ratio <= JOURNEY_LIMITS.pressRatio, {
    detail: [crowded.length && `Too many moves before: ${crowded.slice(0, 4).join(', ')}.`, slow.length && `Over ${JOURNEY_LIMITS.autoMs / 1000} s of camera before: ${slow.slice(0, 4).join(', ')}.`, ratio > JOURNEY_LIMITS.pressRatio && `${presses} presses for ${tour.length} stops.`].filter(Boolean).join(' '),
    fixHint: restore,
  })
  return items
}

/**
 * Teach before you test (owner 2026-12-08, standing rule), and never ask what was not covered (owner 2026-12-13): every
 * question comes after the stops that teach what it asks (course-teach.mjs teachBeforeTest, measured on the compiled
 * tour), graded or not: a badge check's questions, and every guess, estimate or practice board with a right answer.
 * Only a poll, a spectrum, a reflection or a ranking with no answer may come before its teaching. `path` holds a library
 * course's facts. → the item, as courseQuality's.
 */
export function teachItem(compiled, { script, path = [], severity = 'error' } = {}) {
  const { checked, problems } = teachBeforeTest(compiled, { script, path })
  const shown = problems.slice(0, 3).map(teachProblemLine).join('. ')
  return {
    id: 'teach-before-test', label: 'Every question and guess comes after the stops that teach what it asks', pass: problems.length === 0, severity,
    ...(problems.length && {
      detail: `${problems.length} of ${checked} questions and guesses ask what was not taught before them: ${shown}${problems.length > 3 ? ` and ${problems.length - 3} more` : ''}.`,
      fixHint: 'A course may only ask what an earlier stop taught. Teach what each question or guess asks in an earlier exhibit (a key fact, in the words its source uses), or move it after the exhibit that teaches it. A guess counts too: it is never scored, but it still needs its answer taught first. Only a poll, a spectrum or a reflection may come before the teaching.',
    }),
  }
}

/** About how many minutes the quick run of `ids` takes (its steps and the finale, at estimateMinutes' seconds). */
export function quickMinutes(script, { ids = quickSteps(script), eraCheckQuestions = {} } = {}) {
  const set = new Set(ids)
  if (!set.size) return 0
  return estimateMinutes({ steps: (script?.steps || []).filter((s) => plain(s) && (set.has(s.id) || s.kind === 'finale')) }, { eraCheckQuestions })
}

/**
 * The quick run (course-quick.mjs, 2026-12-10): every course over QUICK_LIMITS.over steps has a quick run of at most
 * QUICK_LIMITS.max stops (its steps and the finale; a badge check is one stop), with at least one exhibit, ending on
 * the finale. A course that marks none is held to the one the compiler would mark for it. With the compiled course,
 * the run is measured for teach before you test too (course-quick-teach.mjs): a check in it asks only what it taught.
 * → the item, as courseQuality's.
 */
export function quickItem(script, { compiled = null, path = [], eraCheckQuestions = {}, severity = 'error' } = {}) {
  const label = `Every course over ${QUICK_LIMITS.over} steps has a quick run of ${QUICK_LIMITS.max} stops or fewer`
  const steps = Array.isArray(script?.steps) ? script.steps.filter(plain) : []
  if (!wantsQuick(script)) return { id: 'quick-run', label, pass: true, severity, detail: `${plural(steps.length, 'step')}: short enough to need none.` }
  const marked = markedQuick(script).length > 0
  const measured = Boolean(compiled?.tour)
  const ids = marked || !measured ? quickSteps(script) : taughtQuick(compiled, { script, path }).ids
  const byId = new Map(steps.map((s) => [s.id, s]))
  const count = ids.length ? ids.length + (steps.some((s) => s.kind === 'finale') ? 1 : 0) : 0
  const exhibits = ids.filter((id) => byId.get(id)?.kind === 'exhibit').length
  const checks = ids.filter((id) => byId.get(id)?.kind === 'eraCheck').length
  const ends = steps.length > 0 && steps[steps.length - 1].kind === 'finale'
  const untaught = measured && ids.length ? quickTeachProblems(compiled, { script, path, ids }) : []
  const pass = ids.length > 0 && count <= QUICK_LIMITS.max && exhibits >= 1 && ends && untaught.length === 0
  const minutes = Math.max(1, Math.round(quickMinutes(script, { ids, eraCheckQuestions })))
  const detail = !ids.length ? 'No quick run: the course has no exhibit to build one from.'
    : `${plural(count, 'stop')} (${plural(exhibits, 'exhibit')}, ${plural(checks, 'badge check')}), ${marked ? 'marked' : 'picked'} for the quick run, about ${minutes} minutes.${!ends ? ' The course does not end on its finale.' : ''}${untaught.length ? ` It asks what it does not teach first: ${untaught.slice(0, 2).map(teachProblemLine).join('. ')}.` : ''}`
  return {
    id: 'quick-run', label, pass, severity, detail,
    ...(!pass && { fixHint: `Mark a quick run with quick: true on the opening, 3 or 4 core exhibits and 2 badge checks (each after the steps that teach what it asks), ${QUICK_LIMITS.max} stops or fewer with the finale.` }),
  }
}

/**
 * The quick run's screens (QUICK_LIMITS.screens), as the learner moves through them: with the compiled course, the quick
 * tour's own stops (the overview, each part of an exhibit, each question of a badge check, the finale); without it, the
 * overview, one screen per step but a badge check's questions (eraCheckQuestions, else its own), and the finale. A course
 * that marks its own run (a library course) must keep within it (an error); a run the compiler picked for a builder's
 * course is a warning, as the builder cannot mark one. → the item, as courseQuality's.
 */
export function quickScreensItem(script, { compiled = null, path = [], eraCheckQuestions = {} } = {}) {
  const label = `A quick run plays ${QUICK_LIMITS.screens} screens or fewer, each badge check question counted`
  const steps = Array.isArray(script?.steps) ? script.steps.filter(plain) : []
  const marked = markedQuick(script).length > 0
  const severity = marked ? 'error' : 'warn'
  if (!wantsQuick(script)) return { id: 'quick-screens', label, pass: true, severity, detail: `${plural(steps.length, 'step')}: short enough to need none.` }
  const measured = Boolean(compiled?.tour)
  const ids = marked || !measured ? quickSteps(script) : taughtQuick(compiled, { script, path }).ids
  if (!ids.length) return { id: 'quick-screens', label, pass: true, severity, detail: 'No quick run to count.' }
  const byId = new Map(steps.map((s) => [s.id, s]))
  // the run as the player plays it (CourseSlatePlayer: openingFirst, borrowing the full course's warm-up board when
  // the run has none of its own in its opening), so a run that "passes at 15" never plays 16 (edges E5)
  const cut = measured ? quickTour({ ...compiled.tour, quick: ids }, script) : null
  const tour = cut ? openingFirst(cut, { from: compiled.tour }) : null
  const finale = steps.some((s) => s.kind === 'finale') ? 1 : 0
  const screensOf = (id) => {
    const step = byId.get(id)
    return step?.kind === 'eraCheck' ? Math.max(1, questionsOf(step, eraCheckQuestions)) : 1
  }
  const screens = tour ? tour.steps.length : 1 + finale + ids.reduce((sum, id) => sum + screensOf(id), 0)
  const pass = screens <= QUICK_LIMITS.screens
  return {
    id: 'quick-screens', label, pass, severity,
    detail: `${plural(screens, 'screen')} in the quick run${measured ? '' : ' (counted from the script)'}.`,
    ...(!pass && { fixHint: `Take an exhibit out of the quick run, or a badge check with fewer questions, so it plays ${QUICK_LIMITS.screens} screens or fewer.` }),
  }
}

// ---- the opening beat: something to do in the first stops ---------------------------------------------------------

/** The stops (as played: the warm-up first, course-opening.mjs openingFirst) that must hold the opening beat. */
export const OPENING_BEAT_WITHIN = 2

/** What a placement on a board plays first (delight.mjs dropDelight): a rank's swap, every other board's drop. */
const placeEvent = (kind) => (kind === 'rank' ? 'swap' : 'drop')

/**
 * Whether a played stop is an opening beat: a board anyone can answer (course-opening.mjs warmUpStop: never a scored
 * gate, a badge check, a drill or another slate), not a badge check's board, that ripples where the learner puts their
 * answer (delight.mjs: the board's own celebrate map may turn it off, and then it is no beat). `boards` the compiled
 * boards by id. → the board's delight kind, or null.
 */
export function openingBeatOf(stop, boards, slate = null) {
  if (!warmUpStop(stop, slate)) return null
  const id = stop.gate?.component ? String(stop.gate.component) : Array.isArray(stop.boards) ? String(stop.boards.find(Boolean) || '') : ''
  const board = boards.get(id)
  if (!board || isAssessment(board) || isAssessment(board.model)) return null
  const kind = delightKindOf(board.model)
  const plan = delightFor(kind, placeEvent(kind), board.model?.celebrate)
  return plan && (plan.node === 'ripple' || plan.lane === 'ripple') ? kind : null
}

/**
 * The opening beat (2026-12-11, from the learner data: 79% of course starts left by step 1, 0 completions): the course
 * and its quick run each give the learner one unscored thing to do, that ripples as they do it, within their first
 * OPENING_BEAT_WITHIN stops as they play (the warm-up first; a quick run with no board of its own borrows the course's).
 * Measured on the compiled tour. → the item, as courseQuality's.
 */
export function openingBeatItem(compiled, { script = null, severity = 'error' } = {}) {
  const label = `The course and its quick run give the learner something to do in their first ${OPENING_BEAT_WITHIN} stops`
  const full = compiled?.tour
  const boards = new Map((Array.isArray(compiled?.slates) ? compiled.slates : []).flatMap((s) => (Array.isArray(s?.boards) ? s.boards : []).map((b) => [b.id, b])))
  const quick = full ? quickTour(full, script) : null
  const runs = [['The course', full ? openingFirst(full) : null], ...(quick ? [['The quick run', openingFirst(quick, { from: full })]] : [])]
  const missing = []
  const found = []
  for (const [name, tour] of runs) {
    const steps = Array.isArray(tour?.steps) ? tour.steps : []
    const slate = steps[0]?.slate ?? null
    const at = steps.slice(0, OPENING_BEAT_WITHIN).findIndex((stop) => openingBeatOf(stop, boards, slate))
    if (at < 0) missing.push(name)
    else found.push(`${name.toLowerCase()} at stop ${at + 1} (${steps[at].id})`)
  }
  const pass = runs.length > 0 && runs.every(([, tour]) => tour) && missing.length === 0
  return {
    id: 'opening-beat', label, pass, severity,
    detail: missing.length ? `Nothing to do in the first ${OPENING_BEAT_WITHIN} stops: ${missing.join(' and ').toLowerCase()}.` : `Opens on a board: ${found.join('; ')}.`,
    ...(!pass && { fixHint: 'Open with one board anyone can answer before the first lesson, with Next lit: a "Before we start" spectrum (where do you stand?), never scored. A guess or a poll holds Next until it is answered, so it comes after. Put it in the opening, before any exhibit or check.' }),
  }
}

// ---- the checklist ------------------------------------------------------------------------------------------------

/**
 * Every check of the public course gate. input:
 *   script            the full script (before splitScript: check phrases, verifiedAt and cites still in it)
 *   course            the course record (its path), passed to validateScript; optional
 *   minutes           the length the author picked: 10, 15 or 30
 *   eraCheckQuestions { [pathStepId]: number of questions in that knowledge check }
 *   eraCheckKinds     { [pathStepId]: [question type | { type, teaches? }] }: what each knowledge check's questions play,
 *                     for the interaction items (a check's questions count as interactions, in order)
 *   library           true for a library course: held to the 30-minute interaction targets whatever its length
 *   producerKinds     the interaction kinds the course's maker can make (the public builder's BUILDER_KINDS): the
 *                     interaction items are warnings while it cannot make the wave A kinds (interactionSeverity)
 *   sensitive         ['medical'|'legal'|'financial'] from the policy's verdict
 *   rubric            { accuracy, clarity, depth, engagement, sources } scores 1 to 5 (or { scores: {...} })
 *   ownCourses        the author's other courses: [{ id, title?, signature? | text? | script? }] → refuse at 0.85
 *   otherCourses      other public courses, same shape → warn at 0.85
 *   now               Date or ms (the checks' clock; verifiedAt must be within 24 hours of it)
 *   compiled          the course compiled (compileCourse): its tour is measured by the canvas items (journeyItems)
 *                     and by teach-before-test (teachItem)
 *   quickCompiled     the course compiled, for the quick run's screen count only (quickScreensItem), when `compiled`
 *                     is not given: publish passes it, so a user-built course's run is counted as the player plays it
 *   path              the course's path steps when they hold facts (a library course's): teach-before-test reads them
 *   config            { reputable, shorteners, spamHosts, domainAllowlist, imageHosts } to override the lists here
 *                     (imageHosts: the hosts of the app's own image store; a hero image elsewhere fails 'links')
 */
export function courseQuality(input = {}) {
  const { script, course = null, minutes, eraCheckQuestions = {}, sensitive = [], rubric = null, ownCourses = [], otherCourses = [], config = {} } = input
  const now = input.now instanceof Date ? input.now.getTime() : Number.isFinite(input.now) ? input.now : Date.now()
  const items = []
  const item = (id, label, pass, { severity = 'error', detail, fixHint } = {}) => items.push({ id, label, pass: Boolean(pass), severity, ...(detail && { detail }), ...(!pass && fixHint && { fixHint }) })
  const steps = Array.isArray(script?.steps) ? script.steps.filter(plain) : []
  const eras = Array.isArray(script?.eras) ? script.eras.filter(plain) : []
  const ofKind = (kind) => steps.filter((step) => step.kind === kind)

  // schema and contrast
  const valid = validateScript(script, course)
  const contrast = valid.problems.filter((p) => p.code === 'contrast')
  // cites have their own item below (validateScript checks them too since the u02 port): counted once, there
  const CITE_CODES = new Set(['cites', 'cite_unknown', 'cites_required'])
  const schema = valid.problems.filter((p) => p.code !== 'contrast' && !CITE_CODES.has(p.code))
  item('schema', 'The course follows the course format', schema.length === 0, {
    detail: schema.slice(0, 5).map((p) => p.message).join(' '),
    fixHint: 'Revise the steps named here so each has every field its kind needs.',
  })
  item('contrast', 'Every section is easy to read (WCAG AA contrast)', contrast.length === 0, {
    detail: contrast.slice(0, 3).map((p) => p.message).join(' '),
    fixHint: 'Pick one of the ready palettes for that section, or darken the background.',
  })

  // length
  const length = COURSE_LENGTHS.includes(minutes) ? minutes : null
  item('length', 'The course is 10, 15 or 30 minutes', length !== null, { fixHint: 'Pick 10, 15 or 30 minutes.' })
  const mins = LENGTH_MINIMUMS[length ?? 10]
  // the course's frame is no section: the opening era carries the course's own title (course-compile.mjs names the
  // course by it) and has no knowledge check of its own, so an exhibit in the overview never counted it as a section
  // missing one ("Missing or short in: <the course's title>", r10 TEST walk 2026-12-14; public-catalog.mjs isFrame)
  const sectionsWithExhibits = eras.filter((era) => !FRAME_ERAS.includes(era.id) && steps.some((step) => step.era === era.id && step.kind === 'exhibit'))
  item('steps', `At least ${mins.steps} steps`, steps.length >= mins.steps, { detail: `${plural(steps.length, 'step')}.`, fixHint: `Add ${Math.max(0, mins.steps - steps.length)} more steps: exhibits, papers, videos or questions.` })
  item('exhibits', `At least ${mins.exhibits} exhibits`, ofKind('exhibit').length >= mins.exhibits, { detail: `${plural(ofKind('exhibit').length, 'exhibit')}.`, fixHint: `Add ${Math.max(0, mins.exhibits - ofKind('exhibit').length)} more exhibits, each with a source.` })
  item('sections', `At least ${mins.sections} sections`, sectionsWithExhibits.length >= mins.sections, { detail: `${plural(sectionsWithExhibits.length, 'section')} with an exhibit.`, fixHint: 'Split the course into more sections, each with at least one exhibit.' })

  // knowledge checks per section
  const shortChecks = sectionsWithExhibits.filter((era) => {
    const checks = steps.filter((step) => step.era === era.id && step.kind === 'eraCheck')
    return !checks.some((step) => questionsOf(step, eraCheckQuestions) >= QUALITY_LIMITS.eraCheckQuestions)
  })
  item('era_checks', `A knowledge check of ${QUALITY_LIMITS.eraCheckQuestions} or more questions in each section`, sectionsWithExhibits.length > 0 && shortChecks.length === 0, {
    detail: shortChecks.length ? `Missing or short in: ${shortChecks.map((era) => era.title || era.id).join(', ')}.` : undefined,
    fixHint: `End each section with a knowledge check of at least ${QUALITY_LIMITS.eraCheckQuestions} questions.`,
  })

  // engagement and finale
  const engagement = steps.filter((step) => ENGAGEMENT_KINDS.includes(step.kind)).length
  item('engagement', `At least ${QUALITY_LIMITS.engagementSteps} polls, predictions, estimates, spectrums or rankings`, engagement >= QUALITY_LIMITS.engagementSteps, { detail: `${engagement} found.`, fixHint: 'Add a poll or a "predict what happened" question between exhibits.' })
  item('finale', 'The course ends with a finale', steps.length > 0 && steps[steps.length - 1].kind === 'finale', { fixHint: 'Add a finale step at the end that sums up what the learner now knows.' })

  // interactions: varied, no runs, columns capped, each fitting its concept, something to keep (round 2 standing rule)
  items.push(...interactionItems(script, { minutes: length, library: input.library === true, eraCheckKinds: input.eraCheckKinds || {}, severity: interactionSeverity(input.producerKinds) }))

  // practice and the badge's checks (assessment.mjs): every graded practice question in a lesson offers a hint after a
  // wrong try (its own nudge; the default nudge otherwise); the badge checks are the era checks, which give none. A
  // warning: the player still gives the default nudge, then the stop that taught it.
  const unhinted = steps.filter((step) => (step.kind === 'check' || (['timeline', 'estimate', 'rank', 'tree', 'pipeline'].includes(step.kind) && holdsTruth(step))) && !(typeof step.hint === 'string' && step.hint.trim()))
  item('practice-hints', 'Every practice question has a hint for a wrong try', unhinted.length === 0, {
    severity: 'warn',
    detail: unhinted.length ? `No hint: ${unhinted.slice(0, 8).map((s) => s.id).join(', ')}.` : undefined,
    fixHint: 'Give each practice question a short nudge (hint) that points the way without giving the answer. Badge checks (era checks) give no hints.',
  })

  // a course must use the canvas (camera journeys), measured on the compiled tour when it is given
  if (input.compiled?.tour) items.push(...journeyItems(input.compiled))
  // and every question comes after what teaches it (teach before you test), on the same compiled tour
  if (input.compiled?.tour) items.push(teachItem(input.compiled, { script, path: Array.isArray(input.path) ? input.path : Array.isArray(course?.steps) ? course.steps : [] }))
  // something to do in the first stops of the course and of its quick run (the opening beat), as they play
  if (input.compiled?.tour) items.push(openingBeatItem(input.compiled, { script }))
  // a quick run of 12 stops or fewer for every course over 20 steps (2026-12-10: 77 starts, 0 completions), taught first too
  items.push(quickItem(script, { compiled: input.compiled || null, path: Array.isArray(input.path) ? input.path : Array.isArray(course?.steps) ? course.steps : [], eraCheckQuestions }))
  // and 15 screens or fewer as played, a badge check's questions each counted (edges A12: 12 stops played 12 to 15 screens)
  items.push(quickScreensItem(script, { compiled: input.compiled || input.quickCompiled || null, path: Array.isArray(input.path) ? input.path : Array.isArray(course?.steps) ? course.steps : [], eraCheckQuestions }))

  // artifacts per exhibit and cites
  const bareExhibits = ofKind('exhibit').filter((step) => !Array.isArray(step.artifacts) || step.artifacts.length < 1)
  item('exhibit_sources', 'Every exhibit cites at least one source', bareExhibits.length === 0, { detail: bareExhibits.length ? `No source: ${bareExhibits.map((s) => s.id).join(', ')}.` : undefined, fixHint: 'Attach a verified source to each exhibit, or drop the exhibit.' })
  const artifactUrls = new Set(scriptArtifacts(script).map((a) => a.url))
  const uncited = steps.filter((step) => (step.kind === 'check' || step.kind === 'predict') && (!Array.isArray(step.cites) || !step.cites.length || step.cites.some((url) => !artifactUrls.has(url))))
  item('cites', 'Every question and prediction cites a source in the course', uncited.length === 0, { detail: uncited.length ? `Missing or unknown cite: ${uncited.map((s) => s.id).join(', ')}.` : undefined, fixHint: 'Point each question at the source it is drawn from (one of the course\'s artifacts).' })

  // freshness of verification
  const verifiable = [
    ...scriptArtifacts(script).map((a) => ({ what: a.title || a.url, at: a.verifiedAt })),
    ...ofKind('video').map((s) => ({ what: s.media?.title || s.id, at: s.media?.verifiedAt })),
    // a quote is attributed to a real person: its source page is checked for the quote like any artifact
    ...ofKind('exhibit').filter((s) => plain(s.quote)).map((s) => ({ what: `the quote in ${s.id}`, at: s.quote.verifiedAt })),
  ]
  const stale = verifiable.filter(({ at }) => {
    const t = Date.parse(at)
    return !Number.isFinite(t) || t > now + 5 * 60 * 1000 || now - t > QUALITY_LIMITS.verifiedHours * 3600 * 1000
  })
  item('verified', `Every source, quote and video was checked in the last ${QUALITY_LIMITS.verifiedHours} hours`, verifiable.length > 0 && stale.length === 0, { detail: stale.length ? `Not checked recently: ${stale.slice(0, 5).map((s) => s.what).join('; ')}.` : undefined, fixHint: 'Run the source check again before publishing.' })

  // time estimate
  const estimate = estimateMinutes(script, { eraCheckQuestions })
  const within = length !== null && Math.abs(estimate - length) <= length * QUALITY_LIMITS.timeTolerance
  item('time', `The estimated time is within ${Math.round(QUALITY_LIMITS.timeTolerance * 100)}% of ${length ?? '?'} minutes`, within, { detail: `About ${estimate} minutes.`, fixHint: estimate > (length ?? 0) ? 'Trim steps or pick a longer course.' : 'Add steps or pick a shorter course.' })

  // link hygiene
  const shorteners = config.shorteners || SHORTENER_HOSTS
  const spamHosts = config.spamHosts || SPAM_HOSTS
  const allowlist = config.domainAllowlist || DOMAIN_ALLOWLIST
  const links = scriptLinks(script)
  const imageHosts = config.imageHosts || []
  const insecure = links.filter(({ url }) => {
    const parsed = parse(url)
    const host = parsed?.hostname.toLowerCase() || ''
    return !parsed || parsed.protocol !== 'https:' || !host.includes('.') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
  })
  const foreignImages = steps.filter((step) => typeof step.hero?.image === 'string' && !step.hero.image.startsWith('/') && !imageHosts.some((entry) => hostMatches(hostOf(step.hero.image), entry)))
  const inline = inlineUrls(script)
  const short = links.filter(({ url }) => shorteners.some((entry) => hostMatches(hostOf(url), entry)))
  const tracked = links.filter(({ url }) => hasTracking(url))
  const spam = links.filter(({ url }) => {
    const host = hostOf(url)
    const full = host + (parse(url)?.pathname || '')
    return spamHosts.some((entry) => (entry.includes('/') ? full.startsWith(entry) : hostMatches(host, entry)))
  })
  const perDomain = new Map()
  for (const url of artifactUrls) {
    const domain = registrableDomain(url)
    if (domain) perDomain.set(domain, (perDomain.get(domain) || 0) + 1)
  }
  const crowded = [...perDomain].filter(([domain, n]) => n > QUALITY_LIMITS.perDomain && !allowlist.some((entry) => hostMatches(domain, entry) || domain === entry))
  const hygieneDetail = [
    insecure.length && `Not a public https address: ${insecure.map((l) => l.url).join(', ')}.`,
    inline.length && `Addresses typed into the text: ${inline.map((l) => `${l.url} (${l.where})`).join(', ')}.`,
    foreignImages.length && `Pictures from another site: ${foreignImages.map((s) => s.id).join(', ')}.`,
    short.length && `Shortened links: ${short.map((l) => l.url).join(', ')}.`,
    tracked.length && `Tracking tags: ${tracked.map((l) => l.url).join(', ')}.`,
    spam.length && `Hosts we don't cite: ${[...new Set(spam.map((l) => hostOf(l.url)))].join(', ')}.`,
    crowded.length && `Too many sources from one site: ${crowded.map(([d, n]) => `${d} (${n})`).join(', ')}.`,
  ].filter(Boolean).join(' ')
  item('links', 'Links are clean: full addresses, no tracking tags, varied sites', !insecure.length && !inline.length && !foreignImages.length && !short.length && !tracked.length && !spam.length && !crowded.length, {
    detail: hygieneDetail || undefined,
    fixHint: `Attach links as sources (not in the text), use the page's full https address without utm/ref/aff tags, use pictures from the course's own image set, and cite at most ${QUALITY_LIMITS.perDomain} sources from any one site.`,
  })

  // sensitive topics
  const kinds = (Array.isArray(sensitive) ? sensitive : [sensitive]).filter((kind) => SENSITIVE_KINDS.includes(kind))
  if (kinds.length) {
    // "opens with": a chapter among the first DISCLAIMER_WITHIN steps, not somewhere a learner may never reach
    const chapters = steps.slice(0, DISCLAIMER_WITHIN).filter((step) => step.kind === 'chapter').map((step) => `${text(step.headline)} ${text(step.body)}`)
    const missing = kinds.filter((kind) => !chapters.some((body) => body.includes(DISCLAIMER_TEXT[kind])))
    item('disclaimer', 'A sensitive topic opens with its disclaimer', missing.length === 0, { detail: missing.length ? `Missing: ${missing.map((k) => DISCLAIMER_TEXT[k]).join(' ')}` : undefined, fixHint: 'Put the disclaimer in a chapter within the first three steps.' })
    const share = reputableShare(script, config.reputable || REPUTABLE_SOURCES)
    item('reputable', `At least ${Math.round(QUALITY_LIMITS.reputableShare * 100)}% of sources are reputable`, share >= QUALITY_LIMITS.reputableShare, { detail: `${Math.round(share * 100)}% reputable.`, fixHint: 'Swap sources for government, university, health-body or journal pages.' })
  }

  // near-duplicates
  const mine = minhashSignature(courseText(script))
  const closest = (list) => list.map((other) => ({ other, score: signatureSimilarity(mine, signatureOf(other)) })).sort((a, b) => b.score - a.score)[0] || null
  const ownHit = closest(ownCourses)
  item('duplicate_own', 'Not a copy of one of your own courses', !ownHit || ownHit.score < QUALITY_LIMITS.duplicate, { detail: ownHit && ownHit.score >= QUALITY_LIMITS.duplicate ? `${Math.round(ownHit.score * 100)}% like "${ownHit.other.title || ownHit.other.id}".` : undefined, fixHint: 'Update your existing course instead, or take this one in a new direction.' })
  const otherHit = closest(otherCourses)
  item('duplicate_other', 'Not a near copy of another public course', !otherHit || otherHit.score < QUALITY_LIMITS.duplicate, { severity: 'warn', detail: otherHit && otherHit.score >= QUALITY_LIMITS.duplicate ? `${Math.round(otherHit.score * 100)}% like "${otherHit.other.title || otherHit.other.id}".` : undefined, fixHint: 'Give it your own angle so it adds something new.' })

  // size
  let size = Infinity
  try { size = byteLength(JSON.stringify(splitScript(script).script)) } catch { /* not a script: schema already failed */ }
  item('size', `The course is ${Math.round(QUALITY_LIMITS.sizeBytes / 1024)} KB or less`, size <= QUALITY_LIMITS.sizeBytes, { detail: Number.isFinite(size) ? `${Math.round(size / 1024)} KB.` : undefined, fixHint: 'Shorten long bodies or drop a section.' })

  // rubric
  const scores = plain(rubric?.scores) ? rubric.scores : plain(rubric) ? rubric : null
  const values = scores ? RUBRIC_KEYS.map((key) => scores[key]) : []
  const scored = values.length === RUBRIC_KEYS.length && values.every((v) => Number.isFinite(v) && v >= 1 && v <= 5)
  const low = scored ? RUBRIC_KEYS.filter((key) => scores[key] < QUALITY_LIMITS.rubricMin) : []
  const mean = scored ? values.reduce((a, b) => a + b, 0) / values.length : 0
  item('rubric', `Quality review: every score ${QUALITY_LIMITS.rubricMin}+ and an average of ${QUALITY_LIMITS.rubricMean}+`, scored && !low.length && mean >= QUALITY_LIMITS.rubricMean, {
    detail: !scored ? 'Not reviewed yet.' : `Average ${mean.toFixed(1)}${low.length ? `; low: ${low.join(', ')}` : ''}.`,
    fixHint: !scored ? 'Run the quality review.' : low.length ? `Revise for ${low.join(' and ')}.` : 'Revise the weakest steps and review again.',
  })

  const ok = items.every((entry) => entry.pass || entry.severity !== 'error')
  return { ok, items, estimateMinutes: estimate, signature: mine }
}

/** The checklist's failing items, errors first: what the builder shows under "Before you publish". */
export const failingItems = (result) => (result?.items || []).filter((entry) => !entry.pass).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))

/**
 * The quality bar is a listing gate, never a validity gate (owner 2026-12-05: "we should make their work better in
 * conversation, but not just refuse to build it"). The items here are the catalog's bar: the quality review and the
 * course's craft (its length, shape, interactions and camera journey). A course that misses only these still
 * publishes for its author: link only, playable and shareable with their team, badges and all; it lists in the public
 * catalog once it meets the bar or a reviewer lists it. Every other error item (the format, sources and cites, links,
 * contrast, the knowledge checks a badge rests on, the disclaimer and reputable sources of a sensitive topic, a copy of
 * the author's own course, the size) keeps a course from publishing at all. Teach before you test is one of those
 * (owner 2026-12-13: a course never asks what that run has not taught): a course that asks first is not published, link
 * only or public, until it is fixed; its draft stays saved and the builder offers the fix.
 */
export const LISTING_ITEMS = Object.freeze([
  'rubric', 'rubric_current', 'length', 'steps', 'exhibits', 'sections', 'engagement', 'finale', 'time',
  'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit', 'interaction-useful', 'opening-beat',
])
/** Whether a checklist item is part of the catalog's bar (LISTING_ITEMS, and every canvas.* journey item). */
export const isListingItem = (id) => LISTING_ITEMS.includes(id) || String(id || '').startsWith('canvas.')

/**
 * A checklist (courseQuality's, or the builder's and publish check's with the same item shape) split by the bar.
 * → { usable: nothing outside the bar fails (it can be published link only and shared), meetsBar: nothing fails at
 *     all (it can be listed), blocking: [failing error items outside the bar], below: [failing error items of the bar] }
 */
export function qualityBar(result, { alsoListing = [] } = {}) {
  const failing = (result?.items || []).filter((entry) => !entry.pass && entry.severity !== 'warn')
  const listed = (id) => isListingItem(id) || alsoListing.includes(id)
  const blocking = failing.filter((entry) => !listed(entry.id))
  const below = failing.filter((entry) => listed(entry.id))
  return { usable: blocking.length === 0, meetsBar: failing.length === 0, blocking, below }
}
