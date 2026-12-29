// The team export format, version 4: what "Export your team" writes and what the importer
// reads. One archive holds a team, as lines of JSON (NDJSON), gzipped and, when
// the person gives a passphrase, encrypted (archive.mjs). The format is open: docs/team-export.md
// describes every line, and nothing here depends on Meteor.
//
// Lines, in this order (the importer refuses an archive whose sections go backwards):
//   {"t":"head", ...}                         format, version, when, the source instance and team
//   {"t":"doc","s":"team","d":{...}}          the team: its name; students: false once it was checked to have no student accounts
//   {"t":"doc","s":"members","d":{...}}       one per person: name, email, roles, owner (never a password)
//   {"t":"doc","s":"index","d":{...}}         the source ids of every slate that follows
//   {"t":"file","d":{...}} + {"t":"chunk"}... one per uploaded file the slates, brand kit, presentations
//                                             and library items use, its bytes in chunks; once for each address they name it by
//   {"t":"doc","s":"slates","d":{...},"h":…}  one per slate (boards and smart components included), with its content hash
//   {"t":"doc","s":"quizAnswers","d":{...}}   one per quiz: the answers it is graded by, which no slate holds (server/learn/keys.mjs).
//                                             Only in an encrypted archive, and what makes it version 3
//   {"t":"doc","s":"results","d":{...}}       one per submitted quiz attempt of a person in the team: the score, never what they
//                                             answered. Only in an encrypted archive.
//   {"t":"doc","s":"versions","d":{...}}      recent saved versions of each slate
//   {"t":"doc","s":"events","d":{...}}        the slates' recent event log
//   {"t":"doc","s":"comments","d":{...}}
//   {"t":"doc","s":"presentations","d":{...}}
//   {"t":"doc","s":"presentationChats","d":{...}}
//   {"t":"doc","s":"links","d":{...}}         who a slate is shared with and its published link role (never the link key)
//   {"t":"doc","s":"settings","d":{...}}      team settings (branding and the like)
//   {"t":"doc","s":"ai","d":{...}}            team AI connections and choices (never a key)
//   {"t":"doc","s":"tokens","d":{...}}        the names and scopes of the members' API tokens (never a secret)
//   {"t":"doc","s":"library","d":{...}}       the shared-library items the members wrote: details and content (arrive as drafts)
//   {"t":"skip","s":…,"id":…,"reason":…}       something the exporter left out, and why
//                                              (s sharedLinks: a link anyone can open, by its slate: it stays on its server)
//   {"t":"end", ...}                          counts, the digest of every line before it and its signature
//
// Not in an archive: what people answered in a quiz (server/learn), and what else imports/api/common/team-move-words.mjs
// STAYS_BEHIND names. The report counts the quizzes that arrive without answers.
//
// Never in an archive: passwords and their hashes, sessions and sign-in links, API, MCP and exec
// token secrets or hashes, AI and call keys (or their ciphers), published-link keys, wallet,
// meter and payment records. scrubSecrets removes any such field wherever it appears, and the
// tests grep the plaintext for them.
import { createHash } from 'node:crypto'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'

export const FORMAT = 'slatebox-team-export'
// The newest version this server reads and writes. It reads every version from OLDEST_VERSION up to it, so an
// archive from an older server imports here (but see MAY_HOLD_STUDENTS); one from a newer server is refused with
// "update this server" (archive.mjs), as is a section this server does not know (import-core).
// A change an older reader can skip safely (a new optional section) keeps the version.
// It writes the oldest version that holds what it writes (versionFor): 3 with quiz answers, 4 with people's results, 5 with
// lines a published talk keeps from its visitors, or a link with a password or an end date (its slate must arrive private, and an
// older server would open it). A server that can't read them must refuse, not drop them.
// The rule for all of them: anything a page must not show travels in a section an older server refuses, never as an extra
// field of a row, which an older server would store with the row and send to its pages.
export const VERSION = 5
export const OLDEST_VERSION = 2
export const ANSWERS_VERSION = 3
export const RESULTS_VERSION = 4
export const HELD_VERSION = 5
export const versionFor = ({ quizAnswers = false, results = false, heldWords = false, guardedLinks = false } = {}) => (heldWords || guardedLinks ? HELD_VERSION : results ? RESULTS_VERSION : quizAnswers ? ANSWERS_VERSION : OLDEST_VERSION)
export const UPDATE_THIS_SERVER = 'This archive was written by a newer Slatebox than this server runs. Update this server to the latest Slatebox, then import it again.'

// A team with student accounts, or accounts a school's roster made, is neither exported nor imported:
// this format doesn't support them yet (docs/team-export.md).
const STAYS = "which can't be moved yet. Your slates stay where they are. For the school's own records, open Classes on the server the team is on and press Export everything on its roster."
export const STUDENTS_STAY = `This team has student accounts, ${STAYS}`
export const ROSTER_STAYS = `This team has accounts made by a school's roster, ${STAYS}`
export const MAY_HOLD_STUDENTS = "This file was made by an older Slatebox and may hold student accounts, which can't be moved yet. Your slates stay where they are. Update the server the team is on, then export the team again."
// A file from a server that checked says so in its team line (students: false). For one that doesn't: a team that held
// classes, or a person with neither an address nor a role, as a student's account is.
export const mayBeStudent = (person) => !(typeof person?.email === 'string' && person.email.trim()) && !person?.roles?.length && person?.owner !== true

export const SECTIONS = Object.freeze([
  'team',
  'members',
  'index',
  'files',
  'slates',
  'quizAnswers',
  'results',
  'versions',
  'events',
  'comments',
  'presentations',
  'heldWords',
  'presentationChats',
  'links',
  'settings',
  'ai',
  'tokens',
  'library',
])

export const LIMITS = Object.freeze({
  // the whole archive, uncompressed
  totalBytes: 10 * 1024 ** 3,
  // one slate as JSON
  slateBytes: 15 * 1024 * 1024,
  // one uploaded file
  fileBytes: 50 * 1024 * 1024,
  // any other record as JSON
  docBytes: 2 * 1024 * 1024,
  // one line: a slate, or one base64 chunk of a file, with room for the envelope
  lineBytes: 16 * 1024 * 1024 + 4096,
  // raw bytes per file chunk line
  chunkBytes: 512 * 1024,
  // how many people, slates and documents of any one section an archive may hold
  members: 2000,
  slates: 20000,
  docsPerSection: 500000,
  // recent versions and events kept per slate
  versionsPerSlate: 20,
  eventsPerSlate: 500,
  eventDays: 90,
})

// Field names that hold a secret, wherever they appear in a document. Matched whole, ignoring case.
const SECRET_KEYS = new Set(
  [
    'services',
    'password',
    'passwordHash',
    'bcrypt',
    'argon2',
    'hashedToken',
    'loginTokens',
    'resume',
    'secret',
    'secrets',
    'clientSecret',
    'cipher',
    'apiKey',
    'apiKeyEnv',
    'last4',
    'token',
    'tokenHash',
    'accessKey',
    'privateKey',
    'stripeCustomerId',
    'customerId',
    'subscriptionId',
    'paymentMethodId',
    'dailyKey',
    'invitationLease',
  ].map((key) => key.toLowerCase())
)

export const isSecretKey = (key) => SECRET_KEYS.has(String(key).toLowerCase())

// A copy of value without any secret field, at any depth.
export function scrubSecrets(value, depth = 0) {
  if (depth > 80) return null
  if (Array.isArray(value)) return value.map((item) => scrubSecrets(item, depth + 1))
  if (value instanceof Date) return value.toISOString()
  if (value && typeof value === 'object') {
    if (typeof value.toHexString === 'function') return value.toHexString()
    if (value._bsontype === 'Binary' || Buffer.isBuffer(value)) return null
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (isSecretKey(key) || item === undefined) continue
      out[key] = scrubSecrets(item, depth + 1)
    }
    return out
  }
  return value
}

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, canonical(value[key])])
    )
  return value
}
export const createHashHex = (text) => createHash('sha256').update(text).digest('hex')

export const canonicalJson = (value) => JSON.stringify(canonical(value ?? null))

// This server's own names for a slate, which every import drops: the project it sits in (an export carries no projects), and
// what this server remembers of removed notes and of its room (common/older-page-saves.mjs). An export leaves them out
// (export-core.mjs): a server from before one of them was made counts it in the slate's hash, finds another hash than the file
// says, and leaves the slate out. A name from after 2.82 is kept out by SLATE_HIDDEN (presentation-private.mjs) instead, and stays
// in the hash: a server put back to an older version still counts it. Neither goes into another list below.
export const NOT_IN_A_FILE = ['projectId', 'solidGone', 'roomTime']
// What a slate holds, apart from who owns it, where it lives and when it was saved: the part an
// export and an import must keep the same. Files are named by their content, so a slate whose
// pictures moved to new addresses hashes the same. These lists stay as they are: servers people run count by them.
export const IDENTITY_FIELDS = ['_id', 'shareId', 'userId', 'orgId', 'created', 'lastSaved', 'revision', 'recentTouches', 'teamImportId', 'importedVisibility', 'importedFrom', ...NOT_IN_A_FILE]
// options.shareId repeats the slate's share address, which a move changes.
export const OPTION_IDENTITY = ['id', 'shareId', 'isPrivate', 'isPublic', 'isUnlisted', 'searchName', 'searchText', 'searchDescription']

// Every string in value, passed through fn, at any depth.
export function mapStrings(value, fn, depth = 0) {
  if (depth > 80) return value
  if (typeof value === 'string') return fn(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn, depth + 1))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = mapStrings(item, fn, depth + 1)
    return out
  }
  return value
}

// Every object in value, visited depth first.
export function eachObject(value, fn, depth = 0) {
  if (depth > 80 || !value || typeof value !== 'object') return
  if (!Array.isArray(value)) fn(value)
  for (const item of Array.isArray(value) ? value : Object.values(value)) eachObject(item, fn, depth + 1)
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
/**
 * Whether value holds a board (an object with lanes and cards) that validate refuses. A knowledge check's questions name
 * their own lanes and cards by id: they are part of their board, which validate reads with them, never boards themselves.
 */
export function holdsBrokenBoard(value, validate) {
  let broken = false
  const questions = new Set()
  eachObject(value, (item) => {
    if (broken || questions.has(item) || !Array.isArray(item.lanes) || !Array.isArray(item.cards)) return
    try {
      validate(item)
    } catch {
      broken = true
      return
    }
    // a board comes before what is in it (eachObject), so its questions are known by the time they are reached
    if (Array.isArray(item.quiz?.questions)) for (const question of item.quiz.questions) questions.add(question)
  })
  return broken
}

/** The most rules a board may have (the engine's maxBehaviourRules): one with more can't be read, whatever is on. */
export const MAX_RULES = 12

/**
 * The rules an import leaves on, because off they would give somebody who may only read more than they had: reveal keeps notes
 * from them until they answer; locked keeps an anchor on a line in its place, off it is one of the chips they answer with, and
 * a copy puts it back in the tray. Every kind was tried on and off (2026-12-27, 32 kinds): the others give a reader nothing.
 */
export const STAYS_ON = Object.freeze(['reveal', 'locked'])

/**
 * Switches off every rule of every board in value (changed in place). → how many were switched off. A board that can't
 * be read without a limit (a top 3 ranking's column holds 3) keeps that limit: only a limit, and only where validate
 * refuses the board without it. A pipeline (a board with stations) keeps its slots' limits and its answer rule, which
 * only says where each answer is kept: the app has no way to switch a rule on there. STAYS_ON stays on everywhere.
 */
export function switchRulesOff(value, validate = null) {
  let off = 0
  eachObject(value, (item) => {
    if (!isObject(item.behaviour) || !Array.isArray(item.behaviour.rules)) return
    const many = item.behaviour.rules.length > MAX_RULES
    const pipeline = !many && Array.isArray(item.lanes) && item.lanes.some((lane) => lane?.station)
    const on = item.behaviour.rules.filter((rule) => isObject(rule) && rule.on !== false && !STAYS_ON.includes(rule.kind) && !(pipeline && ['capacity', 'answer'].includes(rule.kind)))
    for (const rule of on) rule.on = false
    off += on.length
    // each limit put back reads the board again, so never for more rules than a board may have
    if (many || !validate || !on.length || !Array.isArray(item.lanes) || !Array.isArray(item.cards)) return
    const reads = () => { try { validate(item); return true } catch { return false } }
    if (reads()) return
    for (const rule of on.filter((entry) => entry.kind === 'capacity')) {
      rule.on = true
      off -= 1
      if (reads()) return
    }
  })
  return off
}

/**
 * A slate's graded boards: [{ boardId, names, keyRefs }]. keyRefs: where each answer is kept (its answer rule says).
 * names: what the store may keep the board's answers under: its id, or the component a published course made it from
 * (learn/course-publish.mjs).
 */
export function gradedBoards(slate) {
  return slateBoards(slate).flatMap(({ id, model, learn }) => {
    const rules = Array.isArray(model.workshop.behaviour?.rules) ? model.workshop.behaviour.rules : []
    const asked = rules.filter((rule) => rule?.kind === 'answer' && Array.isArray(rule.questions)).flatMap((rule) => rule.questions)
    const keyRefs = [...new Set(asked.map((question) => question?.keyRef).filter((ref) => typeof ref === 'string' && ref))]
    const component = typeof learn?.componentId === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(learn.componentId) ? learn.componentId : null
    return keyRefs.length ? [{ boardId: id, names: [...new Set([id, component].filter(Boolean))], keyRefs }] : []
  })
}

const URL_PATTERN = /https?:\/\/[^\s"'<>()\\]+/g
export const replaceUrls = (text, fn, pattern = URL_PATTERN) => (text.includes('://') ? text.replace(pattern, (url) => fn(url) ?? url) : text)
// Every address in the words, however its scheme is written. Never for a content hash: older servers don't read these there.
export const ANY_CASE_URL = /https?:\/\/[^\s"'<>()\\]+/gi
export function urlsIn(value, found = new Set()) {
  mapStrings(value, (text) => {
    if (text.includes('://')) for (const match of text.matchAll(URL_PATTERN)) found.add(match[0])
    return text
  })
  return found
}

// Directory and template flags: where a slate is listed, which only a server's administrators set.
// The library fields (server/library): a builder or review slate's mode, and the item a slate was forked from.
export const SLATE_FLAGS = ['isTemplate', 'isFeatured', 'featured', 'featuredOn', 'templateApproved', 'isCommunity', 'library', 'libraryOrigin']
export const OPTION_FLAGS = ['isTemplate', 'templateApproved', 'isFeatured', 'isCommunity']

// A link to another slate is content, but its address is not: it changes when the slate moves.
const canvasLink = (url) => url.replace(/\/canvas\/[A-Za-z0-9_-]{1,80}(?=$|[/?#])/, '/canvas/*')

export function slateContent(slate, fileName = (url) => url, { keepOptionShareId = false, keep = [] } = {}) {
  const rest = { ...slate }
  for (const field of [...IDENTITY_FIELDS, ...SLATE_FLAGS]) if (!keep.includes(field)) delete rest[field]
  if (rest.options && typeof rest.options === 'object') {
    rest.options = { ...rest.options }
    for (const field of [...OPTION_IDENTITY, ...OPTION_FLAGS]) if (!(keepOptionShareId && field === 'shareId')) delete rest.options[field]
  }
  // the search fields the save core builds
  for (const key of Object.keys(rest)) if (/^search[A-Z]/.test(key)) delete rest[key]
  return mapStrings(rest, (text) => replaceUrls(text, (url) => canvasLink(fileName(url) ?? url)))
}

export function contentHash(slate, fileName) {
  return createHashHex(canonicalJson(slateContent(slate, fileName)))
}

// Does a slate as received match the hash its exporter wrote? Two other ways of counting are taken too, so an archive from
// any server reads: with options.shareId in the content, as the first ones did, and with the names that came in 2.71, as a
// server put back to a version from before them does (its slates still hold them).
export function matchesContentHash(slate, fileName, hash) {
  return [{}, { keepOptionShareId: true }, { keep: ['solidGone', 'roomTime'] }]
    .some((how) => createHashHex(canonicalJson(slateContent(slate, fileName, how))) === hash)
}


// An uploaded file's address: <cloudUrl>/YYYY/MM/DD/<name>. The name says whose it is: an upload
// is u_<userId>_<random>.<ext>, a slate's picture is <slateId>[_<time>].<ext>.
const KEY = /^(\d{4}\/\d{2}\/\d{2})\/([A-Za-z0-9_-]{1,120})\.(png|jpg|jpeg|gif|webp|pdf|txt|svg)$/
export function uploadKey(url, cloudUrl) {
  if (!cloudUrl || typeof url !== 'string') return null
  const prefix = cloudUrl.replace(/\/+$/, '') + '/'
  if (!url.startsWith(prefix)) return null
  const key = url.slice(prefix.length).split(/[?#]/)[0]
  const match = KEY.exec(key)
  if (!match) return null
  const name = match[2]
  const upload = /^u_([A-Za-z0-9]{17})_[A-Za-z0-9]{17}$/.exec(name)
  return { key, ext: match[3], ownerUserId: upload ? upload[1] : null, slateId: upload ? null : name.split('_')[0] }
}

/** The name a person knows a slate, a presentation, a library item or a person by, for what is said when one is left out; '' without one, undefined for the rest. */
export function nameIn(section, doc) {
  if (!doc || typeof doc !== 'object') return undefined
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 200) : '')
  if (section === 'slates') return text(doc.options?.name)
  if (section === 'presentations') return text(doc.name)
  if (section === 'library') return text(doc.title)
  if (section === 'members') return `${text(doc.firstName)} ${text(doc.lastName)}`.trim()
  return undefined
}
