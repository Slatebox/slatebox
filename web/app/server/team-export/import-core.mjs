// Importing a team export (format.mjs) into a NEW team that stays hidden until a server
// administrator confirms it, or is deleted when they discard it (or nobody acts for 14 days).
//
// The archive is treated as hostile:
// - Every document gets a new id from this server, and so does every share link. The only link
//   back to the source is teamImportMap {importId, section, sourceId, newId}. Nothing is upserted
//   or looked up by a source id, so an archive that names an existing document of this server
//   (a slate id read from a public link, another team's id) changes nothing and learns nothing.
// - Ownership is set here, never read from the archive: every document belongs to the new team
//   and to a person the import made.
// - People arrive as placeholders: no password, no sign-in, no email address an account could be
//   found by. Roles are the team's own (admin of this team at most); a server-wide claim, sign-in
//   secrets or any field a person record does not have refuses that person.
// - Every row is checked: its shape, its size and its keys (no "$" or "." keys).
// - A slate, a version, a comment and a presentation bring only the fields fields.mjs names, each in its shape; what else
//   a file says of one is left out and counted in the report.
// - Files are told by their first bytes (classifyFile) and must match their hash and size.
// - Slates arrive private; what they were (public, unlisted) is kept and given back on confirm.
//   Template and directory flags are dropped. Every board rule arrives switched off.
// - AI connections arrive without keys, and only those with a public address.
// - Tokens are never made: the report lists them to make again.
// - Library items arrive as their authors' drafts, and once the team is confirmed each is sent to
//   this server's review queue (submitted, version 1): nothing reaches this server's library until
//   its own review approves it.
//
// A move (moving a team to another server by its own owner, not by this server's administrator)
// imports the same way, into the same hidden team, and records who is moving it and into which
// team (move: { actorUserId, intoOrgId }). Its confirm (confirm with move) then either makes the
// hidden team live with the mover as its owner, or merges it into the mover's own team. The mover
// takes the seat of the archive's person with their address (else the archive's owner); a person
// whose address belongs to someone already in the team takes that person's seat. The other
// people stay placeholders until the mover chooses to invite them; someone who already has an
// account here (in another team or none) is asked to join instead, and takes their seat only once
// they accept (acceptJoin), signed in as that account. The same archive moved twice
// by the same person returns the first move (archive digest), and nothing is written twice.
// Every document the import writes carries teamImportId, so a discard (or a failed import)
// removes exactly what it wrote.
//
// A server can stop in the middle of any of it. Whoever works on an import says so every BEAT_MS (its updatedAt); one that has
// said nothing for STOPPED_MS has stopped:
// - reading the file: it can be discarded at any time, and begun again. A reader that is still at work then stops by itself
//   and removes what it wrote after that.
// - going live (confirm, confirmMove): it is confirmed again and goes on from where it stopped, because every step finds what is
//   still to do by itself, and what was decided at the start (whose place goes to whom) is kept with the import (plan). A new
//   team is unhidden only once its owner is in it.
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { unsafeKeyPath } from '../common/document-keys.mjs'
import { withTimetable } from '../../imports/api/common/presentation-timetable.mjs'
import { PUBLISHED_AS } from '../../imports/api/common/presentation-private.mjs'
import { markBrought } from '../methods/published-deck.mjs'
import { ArchiveError } from './archive.mjs'
import { confirmedQuery, hasOpenInvitation, isOwnAccount } from './invite.mjs'
import { turnedOffIn, withMembers } from '../teams/memberships.mjs'
import { addressesOf as addressesOn, resultKey, RESULTS_A_PERSON } from './moved-results.mjs'
import { encodeUseKeys } from '../methods/ai/connection-store.mjs'
import { USE_KEYS } from '../methods/ai/connections.mjs'
import { leftOut, listedFields, listedSlate } from './fields.mjs'
import { originalOf, withOriginal } from '../../imports/api/common/design/cutout-address.mjs'
import { ANY_CASE_URL, LIMITS, MAY_HOLD_STUDENTS, SECTIONS, UPDATE_THIS_SERVER, contentHash, gradedBoards, holdsBrokenBoard, matchesContentHash, mapStrings, mayBeStudent, nameIn, replaceUrls, switchRulesOff } from './format.mjs'
import { SETTING_TYPES, plainSetting } from '../../imports/api/common/team-style.mjs'
import { ATTEMPT_LIMIT } from '../learn/attempts.mjs'
import { boardIdPattern, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { DrawingUnreadable, drawingsLeft, newReading, plainDeckInTurns, plainSetInTurns, plainValueInTurns } from '../common/plain-stored.mjs'
import { turns } from '../common/turns.mjs'
import { LEFT_OUT, leftOutOf } from '../../imports/api/common/left-out.mjs'
import { LIBRARY_LICENSE, slugify, transition } from '../../imports/api/common/library-model.mjs'
import { contentHash as libraryContentHash } from '../library/snapshot.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { confirmedThere, addressesOf, moverSeats, rolesHad, rolesWords, scoresWaitWords, leftWords, privateWords, whoWaits } from './seats.mjs'
import { BEFORE_STYLE, HELD_WORDS } from '../../imports/api/common/presentation-private.mjs'
import { SAID_FIELDS } from '../methods/hidden-decks.mjs'

export const PENDING_DAYS = 14

// How long an accept that stopped halfway keeps others from taking the same seat.
const SEAT_HELD_MS = 60_000

const NOT_SAID_WHO_IS_OFF = "This file comes from an older server and doesn't say who was turned off there, so they would be invited like everyone else. If somebody was, update that server and export the team again before you go on."
/** Who was turned off in the old team, by name and address: only the mover, or an administrator, reads this. */
export const turnedOffNote = (people) => {
  const named = people.slice(0, 20).map(({ name, email }) => (name && email ? `${name} (${email})` : name || email || 'someone without a name'))
  const rest = people.length - named.length
  return `Turned off in the old team, so not invited: ${named.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}. Their work is in their name. You can invite them yourself.`
}

// How often work on an import says that it goes on, and after how long a silence it has stopped.
const BEAT_MS = 20_000
export const STOPPED_MS = 120_000

export class ImportError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))
const isId = (value) => typeof value === 'string' && /^[A-Za-z0-9_:.-]{1,80}$/.test(value)
const shortText = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{1,60}$/
const CONNECTION_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/
const LIBRARY_KINDS = ['component', 'slate', 'presentation', 'infographic']
const MEMBER_FIELDS = new Set(['_id', 'email', 'emailVerified', 'firstName', 'lastName', 'owner', 'roles', 'createdAt'])
// a person record is a name, an address and roles: far below this
const MEMBER_BYTES = 16 * 1024
const refuseStudents = () => { throw new ImportError(409, 'student_accounts', MAY_HOLD_STUDENTS) }
const ROLES = ['NONE', 'READ', 'COMMENT', 'EDIT']
const goneDiscarded = () => new ImportError(409, 'discarded', 'This upload was discarded while it was being read. Nothing of it was kept.')
const VISIBILITY = ['private', 'unlisted', 'public']
// Who owns a document and how it was imported are set by the importer, never read from a row.
const ADMIN = 'admin' // CONSTANTS.claims.admin._id
const OWNERSHIP = ['_id', 'orgId', 'userId', 'teamImportId', 'importedVisibility', 'importPlaceholder', 'createdByUserId']
const owned = (row) => {
  for (const key of OWNERSHIP) delete row[key]
  return row
}
// Whether pictures are looked for by its words without being asked (classroom/class-mark.mjs). asked: the file's head says that every
// slate and item in it was asked (classMarks), and says nothing only of one that isn't from a class. Every other word than 'off', and
// a file from before that, is unknown.
const markIn = (d, asked) => (d.pictureSearch === 'off' ? true : (!asked || d.pictureSearch !== undefined) && 'unsure')
const toDate = (value, fallback) => {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.valueOf()) ? fallback : date
}

// Is an AI endpoint on the public internet, by its address alone? A name on a private network
// (localhost, .local, .internal, a bare host) or a private, loopback or link-local address is not.
export function isPublicEndpoint(baseUrl) {
  let url
  try {
    url = new URL(baseUrl)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|intranet|localdomain)$/.test(host)) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number)
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return false
  }
  if (host.includes(':')) return false // an IPv6 literal: not checked, so not taken
  return true
}

const originOf = (address) => {
  try { return /^https?:$/.test(new URL(address).protocol) ? new URL(address).origin : null } catch { return null }
}
// A slate's page: its canvas, its presentation or its embed, with whatever follows; a path alone is on the server it stands on.
const SLATE_ADDRESS = /^(https?:\/\/[^/?#]+)?\/(canvas|present|embed)\/([A-Za-z0-9_-]{1,80})(?=$|[/?#.,;:!*\]}|])/i
// The key in a link from the Share window (Random.id(8): letters and digits, never like a slate's own ten of 0-9 and a-f).
const SHARING_KEY = /^[2-9A-HJ-NP-TWXYZa-km-z]{8}$/
// A presentation published and changed since, too large for one line of a file, came as two (export-core.mjs presentationsOf).
const cameAsTwo = (name) => `What was changed since in a published presentation is a presentation of its own here, which visitors don't see: "${name}".`
const NO_SOURCE = "The file doesn't say which server it came from, so links between its slates keep their old addresses."

// How long to wait before a file is tried again when the server was too busy to read it.
const FILE_RETRY_MS = [2000, 10_000, 30_000]

/**
 * db: driver collections { organizations, users, permissions, slates, events, snapshots, comments,
 *     presentations, presentationChats, slateAccess, orgSettings, providerKeys, aiChoices,
 *     imports, importMap }
 * home(): this server's own address (https://host), which links between the imported slates get.
 * embeds: whether this server answers /embed/<shareId>, the picture of a slate's published presentation. A self-hosted one does;
 *     Slatebox Cloud plays that presentation at /present/<shareId>. (/canvas/<shareId>/-/embed, a slate in a frame, is every server's.)
 * createSlate(row, actor): stores a new slate (the save core's create).
 * classifyFile(bytes, ext) → { body, ext, type } | null. storeFile({ body, ext, type, ownerUserId })
 * → { url, key }. deleteFile(key).
 * teamClaims: the claim ids a team role may be. aiProviders: the connection types this server has.
 * knownSigners: fingerprints of signing keys this server trusts (its own), or a function giving them.
 * invite(user, { confirmed, link }) → 'sent' | 'needs_consent' | 'unverified' | 'mail_disabled' | 'already_invited' | { url }
 *     (invite.mjs; confirm with invite, and inviteAddress for an address the source had not verified).
 * readAnswers(board, keys) → the answers of a quiz, checked against its board (the engine's readQuizKey), or it throws.
 *     With db.learnKeys, the answers an archive brings are kept there, never on a slate (server/learn/keys.mjs).
 * libraryPreview(content) → the listing preview of a library item's content (optional).
 * db.libraryItems is optional: without it library items are skipped. With db.libraryVersions (and
 * db.libraryEvents), a confirm sends the imported items to this server's review queue.
 * hashToken(token) → the stored form of a join invitation's token (acceptJoin).
 * recordDeleted([{ _id, shareId }]) → records slates as deleted for good (server/deleted-slates) before a discard
 *     or a failed import removes them, so a page still open on one never makes it again.
 */
export function createTeamImporter({
  db,
  home,
  embeds = false,
  newId,
  newShareId,
  newAccessKey,
  createSlate,
  classifyFile,
  pause = (ms) => new Promise((done) => { setTimeout(done, ms) }),
  storeFile,
  deleteFile = async () => {},
  validateBoard = null,
  readAnswers = null,
  teamClaims,
  aiProviders,
  knownSigners = [],
  invite = null,
  // whether this server can send email (who still waits is told why: seats.mjs)
  mailHere = () => true,
  libraryPreview = (content) => ({ kind: content?.kind ?? 'component', notes: 0 }),
  limits: defaultLimits = LIMITS,
  hashToken = (token) => createHash('sha256').update(String(token)).digest('hex'),
  recordDeleted = async () => {},
  // someone in no team is about to join one: names on its slates from an earlier membership end (sharing/named-access.mjs)
  joining = async () => {},
  // every membership is written by it: join(session)'s answer, or null while the team is being deleted (teams/store.js intoTeam)
  intoTeam = (orgId, join) => join(),
  now = Date.now,
}) {
  if (typeof home !== 'function') throw new Error('createTeamImporter needs home(), the address its slates are opened at')
  const teamDeleting = () => new ImportError(409, 'team_deleting', 'This team is being deleted, so nobody can join it.')
  const TAGGED = [...(db.movedResults ? ['movedResults'] : []), 'organizations', 'users', 'permissions', 'slates', 'snapshots', 'comments', 'presentations', 'presentationChats', 'slateAccess', 'orgSettings', 'providerKeys', 'aiChoices', ...(db.libraryItems ? ['libraryItems'] : [])]

  /** Whether nobody works on this import any more, though it says so: its server stopped, or its confirm gave up (halted). */
  const isStopped = (record) => ['running', 'confirming'].includes(record?.state) && (record.halted === true || new Date(record.updatedAt || record.createdAt || 0).valueOf() < now() - STOPPED_MS)
  // Says every BEAT_MS that work goes on, while the import is still as `at` says. lost(): it no longer is. → stop()
  function beating(importId, at, lost = () => {}) {
    // per-pod: says that the work this very server does goes on
    const timer = setInterval(() => {
      db.imports.updateOne({ _id: importId, ...at }, { $set: { updatedAt: new Date(now()) } }).then((done) => { if (!done.matchedCount) lost() }, () => {})
    }, BEAT_MS)
    timer.unref?.()
    return () => clearInterval(timer)
  }

  /**
   * A link for everyone that gives no role opens nothing where the file came from: it has a password or an end date, whose rule
   * no file holds (link-protection/guard.mjs), or it was turned off. A file can't say which, so it does not come along, and an
   * unlisted slate it belongs to stays private here; the people named on that slate keep their right on a private one.
   * → the share ids of the slates that were unlisted. Also asked before a move goes live that an older server had read; then a
   * slate that is live already, and a link that got its password here, are their owner's and stay as they are.
   */
  async function closeLinks(importId) {
    const closed = []
    for (const link of await db.slateAccess.find({ teamImportId: importId, type: 'unlisted', userId: null, slateAccessPermissionId: 'NONE', guard: { $exists: false } }).toArray()) {
      const slate = await db.slates.findOne({ _id: link.slateId, teamImportId: importId }, { projection: { shareId: 1, importedVisibility: 1 } })
      if (slate && !slate.importedVisibility) continue
      if (slate?.importedVisibility.isUnlisted && !slate.importedVisibility.isPublic) {
        for (const named of await db.slateAccess.find({ teamImportId: importId, slateId: slate._id, type: 'unlisted', userId: { $ne: null } }).toArray()) {
          await db.slateAccess.deleteMany({ teamImportId: importId, slateId: slate._id, type: 'private', userId: named.userId })
          await db.slateAccess.updateOne({ _id: named._id }, { $set: { type: 'private' } })
        }
        await db.slates.updateOne({ _id: slate._id }, { $set: { 'importedVisibility.isUnlisted': false } })
        closed.push(slate.shareId)
      }
      await db.slateAccess.deleteMany({ _id: link._id, guard: { $exists: false } })
    }
    return closed
  }
  // The same, told in the report: how many, and which.
  async function closeLinksIn(importId, report) {
    const closed = new Set(await closeLinks(importId))
    if (!closed.size || !report) return false
    report.links = { ...report.links, closed: (report.links?.closed || 0) + closed.size }
    for (const line of report.slates || []) if (closed.has(line.shareId)) line.linkClosed = true
    return true
  }

  async function removeWritten(importId) {
    const files = await db.importMap.find({ importId, section: 'files' }).toArray()
    for (const file of files) await deleteFile(file.newId).catch(() => {})
    const slates = await db.importMap.find({ importId, section: 'slates' }, { projection: { newId: 1 } }).toArray()
    const slateIds = slates.map((row) => row.newId)
    for (let i = 0; i < slateIds.length; i += 500) {
      await db.events.deleteMany({ slateId: { $in: slateIds.slice(i, i + 500) } })
      await db.learnKeys?.deleteMany({ _id: { $in: slateIds.slice(i, i + 500) } })
    }
    // the imported slates are deleted for good: recorded first (by the tag every one carries, and the map's ids)
    const tagged = await db.slates.find({ teamImportId: importId }, { projection: { _id: 1, shareId: 1 } }).toArray()
    const known = new Set(tagged.map((row) => row._id))
    const mapped = slateIds.filter((id) => !known.has(id)).map((id) => ({ _id: id }))
    await recordDeleted([...tagged, ...mapped])
    for (const name of TAGGED) await db[name].deleteMany({ teamImportId: importId })
    await db.importMap.deleteMany({ importId })
  }

  /**
   * Reads the archive's records (archive.mjs readArchive) into a new hidden team.
   * Returns { importId, report }. On any refusal of the archive itself, everything written is
   * removed and an ImportError or ArchiveError is thrown.
   */
  async function importArchive(archive, { actorUserId, move = null, limits: given = null }) {
    const limits = given || defaultLimits
    const importId = newId()
    const startedAt = now()
    const moving = move ? { actorUserId, intoOrgId: move.intoOrgId ?? null } : null
    await db.imports.insertOne({ _id: importId, state: 'running', createdBy: actorUserId, createdAt: new Date(startedAt), updatedAt: new Date(startedAt), ...(moving && { move: moving }) })
    const orgId = newId()
    const ids = new Map() // any source id or share id -> new
    const members = new Map() // source user id -> { newId, name }
    const slateIds = new Map() // source slate id -> new
    const shareIds = new Map() // source share id -> new
    const slateShares = new Map() // source slate id -> its new share id
    const arrived = new Set() // the new id and share id of each slate that was made: what belongs to one left out is left out too
    const slateCame = (id) => arrived.has(slateIds.get(id))
    const shareCame = (id) => arrived.has(shareIds.get(id))
    const slateOwners = new Map() // source slate id -> its new owner (whose links its rows are)
    const fileUrls = new Map() // source url -> new url
    const stored = new Map() // a file's own source url, without what follows '?' or '#' -> { sha256, url } (no url: it was left out)
    const fileNames = new Map() // source url -> 'sbx-file:<sha256>'
    const talks = new Map() // source presentation id -> new
    const done = new Set() // section:sourceId already taken
    let results = 0 // how many quiz results the archive has listed
    const scored = new Map() // and how many of each person: for one quiz, and in all
    const unanswered = new Map() // 'new slate id/board id' -> { refs: the questions with no answer here yet, names: what its answers may be kept under, slate: its line in the report }
    const report = {
      team: null,
      source: null,
      sections: {},
      people: [],
      slates: [],
      files: { created: 0, bytes: 0 },
      links: { rewritten: 0 },
      rulesSwitchedOff: 0,
      // the graded quizzes with no answer here for some question: a quiz's answers are kept beside its slate (server/learn/keys.mjs)
      quizzesWithoutAnswers: 0,
      ai: { imported: [], skipped: [] },
      tokens: [],
      library: [],
      skipped: [],
      leftOut: [],
    }
    // Said once, however many pictures or drawings of the archive could not be kept.
    const tell = (refused) => { if (leftOutOf(refused)) report.warnings = [...new Set([...(report.warnings || []), LEFT_OUT])] }
    // A value read by one of plain-stored.mjs's readers, and what it left out told.
    const reading = async (reader) => {
      const read = newReading()
      const plain = await reader(read)
      tell(drawingsLeft(read))
      return plain
    }
    const left = leftOut()
    // The slate above this one (options.up), as the archive names it, is one that came along.
    const aboveCame = (slate) => isPlain(slate.options?.up) && shareIds.has(slate.options.up.shareId)
    const count = (section, outcome = 'created', n = 1) => {
      if (!report.sections[section]) report.sections[section] = { created: 0, skipped: 0 }
      report.sections[section][outcome] += n
    }
    // `doc`: what was left out, or the export's own line about it: the report keeps its name, for the person who reads it
    const skip = (section, id, reason, doc) => {
      count(section, 'skipped')
      const name = doc?.t === 'skip' ? (typeof doc.name === 'string' ? doc.name.slice(0, 200) : undefined) : nameIn(section, doc)
      if (report.skipped.length < 1000) report.skipped.push({ section, ...(id !== undefined && { id: String(id).slice(0, 200) }), ...(name !== undefined && { name }), reason })
    }
    // A deck, or null when its drawing can't be read.
    const readable = (deck) => deck.catch((error) => {
      if (error instanceof DrawingUnreadable) return null
      throw error
    })
    const remember = (section, sourceId, created) =>
      db.importMap.insertOne({ _id: newId(), importId, section, sourceId: String(sourceId).slice(0, 300), newId: created })

    let ownerId = null
    let digest = null
    let section = -1
    let head = null
    let file = null // the file being read: { meta, parts, size }
    const fileOf = (url) => url.split(/[?#]/)[0]
    // Where a file named by this address is now, a cut-out photo's with the photo it was made from; undefined when neither came.
    const movedFile = (url) => {
      const from = originalOf(url)
      const at = fileUrls.get(url) ?? fileUrls.get(fileOf(url))
      const original = from && (fileUrls.get(from) ?? fileUrls.get(fileOf(from)))
      if (!from || (!at && !original)) return at
      return withOriginal(at ?? url, original ?? from) ?? at
    }
    // An address of a slate of this archive on the server it came from (its canvas, presentation or embed) is one here now. Every
    // other address stays, and all of them when the archive doesn't say which server that was.
    const linked = new Map() // an address written here, without what follows -> { was, shareId, page }: what it was (the first of two spellings of one place), and what it opens
    const keyed = new Set() // the sharing keys in links to that server: a file never holds them, so those links still open there
    const decks = new Set() // the new share ids of slates that have a presentation here
    const opensHere = (address) => {
      const at = SLATE_ADDRESS.exec(address)
      if (!at) return undefined
      const from = originOf(head?.source?.instance)
      if (!shareIds.has(at[3])) {
        if (from && at[1] !== undefined && SHARING_KEY.test(at[3]) && originOf(at[1]) === from) keyed.add(at[3])
        return undefined
      }
      if (!from) {
        if (at[1] === undefined) return undefined
        if (!report.warnings?.includes(NO_SOURCE)) report.warnings = [...(report.warnings || []), NO_SOURCE]
        return undefined
      }
      if (at[1] !== undefined && originOf(at[1]) !== from) return undefined
      const shareId = shareIds.get(at[3])
      const asked = at[2].toLowerCase()
      const page = asked === 'embed' && !embeds ? 'present' : asked
      const here = `${at[1] === undefined ? '' : originOf(home())}/${page}/${shareId}`
      if (!linked.has(here)) linked.set(here, { was: at[1] === undefined ? from + at[0] : at[0], shareId, page })
      report.links.rewritten += 1
      return here + address.slice(at[0].length)
    }
    const rewrite = (value) =>
      mapStrings(value, (text) => {
        if (ids.has(text)) return ids.get(text)
        const path = text.startsWith('/') ? opensHere(text) : undefined
        return replaceUrls(path ?? text, (url) => {
          const moved = movedFile(url)
          if (moved) {
            report.links.rewritten += 1
            return moved
          }
          return opensHere(url)
        }, ANY_CASE_URL)
      })
    // Which slates came is known at the end. A link to one that was left out is again what it was: it opens the copy on the
    // server it came from. A slate under one that was left out stands on its own.
    const unlinkLeftOut = async () => {
      const from = originOf(head?.source?.instance)
      const gone = new Map([...shareIds].filter(([, shareId]) => !arrived.has(shareId)).map(([was, shareId]) => [shareId, was]))
      const dead = (link) => Boolean(link) && (gone.has(link.shareId) || (link.page !== 'canvas' && !decks.has(link.shareId)))
      const names = new Set([...gone.keys(), ...[...linked.values()].filter(dead).map((link) => link.shareId)])
      if (!names.size) return
      const turn = turns()
      // One pass over a text, however many slates were left out, and in turns: a version may be megabytes long.
      const holdsName = async (text) => {
        const words = /[A-Za-z0-9_-]+/g
        for (let n = 1, word; (word = words.exec(text)); n += 1) {
          if (names.has(word[0])) return true
          if (n % 1000 === 0) await turn()
        }
        return false
      }
      const wasAt = (address) => {
        const at = SLATE_ADDRESS.exec(address)
        const link = at && linked.get(at[0])
        if (!dead(link)) return undefined
        report.links.rewritten -= 1
        return link.was + address.slice(at[0].length)
      }
      const back = async (value, depth = 0) => {
        if (depth > 80) return value
        if (typeof value === 'string') {
          const text = replaceUrls(value, wasAt, ANY_CASE_URL)
          return (text.startsWith('/') && wasAt(text)) || text
        }
        if (Array.isArray(value)) {
          const items = []
          for (const item of value) items.push(await back(item, depth + 1))
          return items
        }
        if (!isPlain(value)) return value
        await turn()
        if (value.type === 'externalSlate' && gone.has(value.data)) return { ...value, type: 'url', data: from ? `${from}/canvas/${gone.get(value.data)}` : '', ...(!from && { show: false }) }
        const fields = []
        for (const [key, item] of Object.entries(value)) if (!(key === 'up' && isPlain(item) && gone.has(item.shareId))) fields.push([key, await back(item, depth + 1)])
        return Object.fromEntries(fields)
      }
      for (const name of ['slates', 'snapshots', 'comments', 'presentations', 'presentationChats', 'orgSettings', ...(db.libraryItems ? ['libraryItems'] : [])]) {
        for await (const row of db[name].find({ teamImportId: importId })) {
          const set = {}
          for (const [key, value] of Object.entries(row)) {
            const text = typeof value === 'string' ? value : isPlain(value) || Array.isArray(value) ? JSON.stringify(value) : ''
            await turn()
            if (!(await holdsName(text))) continue
            if (name !== 'snapshots' || key !== 'snapshot') { set[key] = await back(value); continue }
            // a version is a whole slate kept as one string (versions, below)
            try { set[key] = JSON.stringify(await back(JSON.parse(value))) } catch { set[key] = await back(value) }
          }
          if (Object.keys(set).length) await db[name].updateOne({ _id: row._id }, { $set: set })
        }
      }
    }
    const checkDoc = (sectionName, doc, maxBytes = limits.docBytes) => {
      if (!isPlain(doc)) return 'invalid'
      if (Buffer.byteLength(JSON.stringify(doc), 'utf8') > maxBytes) return 'too_large'
      if (unsafeKeyPath(doc)) return 'unsafe_keys'
      return null
    }
    const enter = async (name) => {
      const at = SECTIONS.indexOf(name)
      if (at < 0) throw new ImportError(422, 'section_unknown', `The archive has a section this server does not know (${String(name).slice(0, 40)}). ${UPDATE_THIS_SERVER}`)
      if (at < section) throw new ImportError(422, 'out_of_order', 'The archive is out of order.')
      if (at > 0 && !report.team) throw new ImportError(422, 'team_missing', 'The archive does not start with its team.')
      if (at > section) {
        if (file) throw new ArchiveError('corrupt', 'A file in the archive is incomplete.')
        section = at
        if (at > SECTIONS.indexOf('members') && ownerId === null) await settleOwner()
      }
    }
    async function settleOwner() {
      if (ownerId) return
      const owner = report.people.find((person) => person.owner) || report.people.find((person) => person.roles.includes('admin')) || report.people[0]
      if (owner) ownerId = owner.newId
      else {
        ownerId = newId()
        await db.users.insertOne({ _id: ownerId, orgId, profile: { firstName: 'Imported', lastName: 'owner' }, emails: [], isOrgOwner: true, createdAt: new Date(now()), teamImportId: importId, importPlaceholder: { importId, email: null, sourceId: null } })
        report.people.push({ newId: ownerId, name: 'Imported owner', email: null, roles: [], owner: true, created: true })
      }
      // one owner, whoever else the file calls one
      for (const person of report.people) if (person.owner && person.newId !== ownerId) person.owner = false
      await db.users.updateMany({ teamImportId: importId, isOrgOwner: true, _id: { $ne: ownerId } }, { $set: { isOrgOwner: false } })
      await db.organizations.updateOne({ _id: orgId }, { $set: { createdByUserId: ownerId } })
    }

    let turnedOff = new Set()
    const handlers = {
      async team(d) {
        if (report.team) throw new ImportError(422, 'corrupt', 'The archive has two teams.')
        if (!isPlain(d) || typeof d.name !== 'string') throw new ImportError(422, 'invalid', 'The archive team is not readable.')
        const name = d.name.trim().slice(0, 120) || 'Imported team'
        await db.organizations.insertOne({
          _id: orgId,
          name,
          createdOn: now(),
          hidden: true,
          teamImport: { id: importId, state: 'pending' },
          teamImportId: importId,
          // a classes team stays one (teams/classes-team.mjs); never its teacher's id from the other server
          ...(d.classes === true && { classroom: { classes: true } }),
          // turned off stays off (teams/picture-search.mjs)
          ...(d.pictureSearch === 'off' && { pictureSearch: 'off' }),
        })
        if (isId(d._id)) ids.set(d._id, orgId)
        if (Array.isArray(d.turnedOff)) turnedOff = new Set(d.turnedOff.slice(0, limits.members).filter(isId))
        report.team = { id: orgId, name }
        count('team')
      },
      async members(d) {
        if (!isPlain(d) || !isId(d._id)) return skip('members', undefined, 'invalid', d)
        if (members.size >= limits.members) return skip('members', d._id, 'too_many', d)
        if (members.has(d._id)) return skip('members', d._id, 'duplicate', d)
        const extra = Object.keys(d).filter((key) => !MEMBER_FIELDS.has(key))
        if (extra.length) return skip('members', d._id, extra.some((key) => /services|password|token|secret|hash/i.test(key)) ? 'carries_secrets' : 'unexpected_fields', d)
        if (d.roles !== undefined && (!Array.isArray(d.roles) || d.roles.some((role) => typeof role !== 'string'))) return skip('members', d._id, 'invalid', d)
        const refused = (d.roles || []).filter((role) => !teamClaims.includes(role))
        if (refused.length) return skip('members', d._id, 'role_refused', d)
        const email = typeof d.email === 'string' && EMAIL.test(d.email.trim()) ? d.email.trim().toLowerCase() : null
        const firstName = shortText(d.firstName, 100)
        const lastName = shortText(d.lastName, 100)
        const id = newId()
        const off = turnedOff.has(d._id)
        await db.users.insertOne({
          _id: id,
          orgId,
          profile: { firstName, lastName },
          emails: [],
          isOrgOwner: d.owner === true,
          createdAt: new Date(now()),
          teamImportId: importId,
          importPlaceholder: { importId, email, emailVerified: d.emailVerified === true && !off, sourceId: d._id, ...(off && { turnedOff: true }) },
        })
        const roles = off ? [] : [...new Set(d.roles || [])]
        for (const claimId of roles) await db.permissions.insertOne({ _id: newId(), userId: id, orgId, claimId, teamImportId: importId })
        members.set(d._id, { newId: id, name: `${firstName} ${lastName}`.trim(), email })
        ids.set(d._id, id)
        await remember('members', d._id, id)
        report.people.push({ newId: id, name: `${firstName} ${lastName}`.trim(), email, ...(email && { emailVerified: d.emailVerified === true }), roles, owner: d.owner === true, ...(off && { turnedOff: true }) })
        count('members')
      },
      async index(d) {
        if (!isPlain(d) || !Array.isArray(d.slates)) throw new ImportError(422, 'invalid', 'The archive slate index is not readable.')
        if (d.slates.length > limits.slates) throw new ImportError(413, 'too_large', 'The archive has more slates than an import may hold.')
        for (const entry of d.slates) {
          if (!isPlain(entry) || !isId(entry.id) || slateIds.has(entry.id)) continue
          const id = newId()
          slateIds.set(entry.id, id)
          ids.set(entry.id, id)
          if (isId(entry.shareId) && !shareIds.has(entry.shareId)) {
            const share = await newShareId()
            shareIds.set(entry.shareId, share)
            ids.set(entry.shareId, share)
          }
          if (isId(entry.shareId) && shareIds.has(entry.shareId)) slateShares.set(entry.id, shareIds.get(entry.shareId))
        }
      },
      async slates(d, record) {
        const reason = checkDoc('slates', d, limits.slateBytes)
        if (reason) return skip('slates', d?._id, reason, d)
        if (!isId(d._id) || !slateIds.has(d._id)) return skip('slates', d._id, 'not_listed', d)
        if (done.has('slates:' + d._id)) return skip('slates', d._id, 'duplicate', d)
        done.add('slates:' + d._id)
        if ((d.options !== undefined && !isPlain(d.options)) || (d.nodes !== undefined && !Array.isArray(d.nodes))) return skip('slates', d._id, 'invalid', d)
        // The hash the exporter wrote, of the content as it left: a slate that differs was changed.
        if (typeof record.h === 'string' && !matchesContentHash(d, (url) => fileNames.get(url) ?? url, record.h)) return skip('slates', d._id, 'hash_mismatch', d)
        if (validateBoard && holdsBrokenBoard(d, validateBoard)) return skip('slates', d._id, 'invalid_board', d)
        const id = slateIds.get(d._id)
        const shareId = (isId(d.shareId) && shareIds.get(d.shareId)) || slateShares.get(d._id) || (await newShareId())
        slateShares.set(d._id, shareId)
        const row = listedSlate(owned(rewrite(d)), left.add, { aboveCame: aboveCame(d) })
        const options = { ...(row.options || {}) }
        const visibility = { isPublic: d.options?.isPublic === true, isUnlisted: d.options?.isUnlisted === true }
        const off = switchRulesOff(row, validateBoard)
        const owner = (isId(d.userId) && members.get(d.userId)?.newId) || ownerId
        slateOwners.set(d._id, owner)
        const at = now()
        const slate = {
          ...row,
          _id: id,
          shareId,
          userId: owner,
          orgId,
          created: toDate(d.created, new Date(at)).valueOf(),
          lastSaved: at,
          options: { ...options, id, isPrivate: true, isPublic: false, isUnlisted: false },
          importedVisibility: visibility,
          teamImportId: importId,
          ...(markIn(d, head?.classMarks === true) && { classCopy: markIn(d, head?.classMarks === true) }),
        }
        tell((await createSlate(slate, { kind: 'person', userId: owner }))?.refused)
        arrived.add(id).add(shareId)
        await remember('slates', d._id, id)
        report.rulesSwitchedOff += off
        const line = { name: shortText(options.name, 200), shareId, contentHash: record.h ?? null, rulesSwitchedOff: off }
        for (const { boardId, names, keyRefs } of gradedBoards(row)) unanswered.set(id + '/' + boardId, { refs: new Set(keyRefs), names, slate: line })
        if (report.slates.length < 2000) report.slates.push(line)
        count('slates')
      },
      // The answers of one quiz of a slate that came: each is read against its board as learn.setKey reads one, then kept
      // apart from the slate. The report names the quiz, never an answer.
      async quizAnswers(d) {
        const reason = checkDoc('quizAnswers', d)
        if (reason) return skip('quizAnswers', d?.slateId, reason)
        if (!db.learnKeys || !readAnswers) return skip('quizAnswers', d.slateId, 'not_supported')
        if (!isId(d.slateId) || typeof d.boardId !== 'string' || !boardIdPattern.test(d.boardId) || !isPlain(d.answers) || !Object.values(d.answers).every(isPlain)) return skip('quizAnswers', d.slateId, 'invalid')
        const name = d.slateId + '/' + d.boardId
        if (done.has('quizAnswers:' + name)) return skip('quizAnswers', name, 'duplicate')
        done.add('quizAnswers:' + name)
        const slateId = slateIds.get(d.slateId)
        const waiting = unanswered.get(slateId + '/' + d.boardId)
        if (!waiting) return skip('quizAnswers', name, 'quiz_missing')
        const slate = await db.slates.findOne({ _id: slateId, teamImportId: importId }, { projection: { creative: 1, boards: 1 } })
        const board = slateBoards(slate).find((entry) => entry.id === d.boardId)?.model.workshop
        if (!board) return skip('quizAnswers', name, 'quiz_missing')
        const set = {}
        const refs = new Set()
        let misfits = 0
        for (const [name, keys] of Object.entries(rewrite(d.answers))) {
          // only under a name this board goes by, never another board's
          if (!waiting.names.includes(name)) { misfits += 1; continue }
          const kept = {}
          for (const [ref, answer] of Object.entries(keys)) {
            // reading an answer costs time: only for a question this quiz asks
            if (!waiting.refs.has(ref)) { misfits += 1; continue }
            try {
              Object.assign(kept, readAnswers(board, { [ref]: answer }))
              refs.add(ref)
            } catch {
              misfits += 1
            }
          }
          if (Object.keys(kept).length) set['boards.' + name] = kept
        }
        if (!refs.size) return skip('quizAnswers', name, 'answer_does_not_fit')
        await db.learnKeys.updateOne(
          { _id: slateId },
          { $set: { ...set, updatedAt: new Date(now()), updatedBy: null }, $setOnInsert: { rev: 1 } },
          { upsert: true }
        )
        for (const ref of refs) waiting.refs.delete(ref)
        // kept, but not whole: listed, and still counted as a quiz with an answer to set
        if (misfits && report.skipped.length < 1000) report.skipped.push({ section: 'quizAnswers', id: name, reason: 'answer_does_not_fit' })
        count('quizAnswers')
      },
      // One quiz result of a person who came. It waits for that person (moved-results.mjs), and never counts as an attempt here.
      async results(d) {
        const reason = checkDoc('results', d)
        if (reason) return skip('results', d?.slateId, reason)
        if (!db.movedResults) return skip('results', d.slateId, 'not_supported')
        const at = typeof d.submittedAt === 'string' ? Date.parse(d.submittedAt) : NaN
        const whole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to
        if (!isId(d.slateId) || !isId(d.personId) || typeof d.boardId !== 'string' || !boardIdPattern.test(d.boardId) || !whole(d.max, 1, 10000) || !whole(d.score, 0, d.max) || !whole(d.n, 1, 1000) || !(at > 0 && at <= now() + 86400000))
          return skip('results', d.slateId, 'invalid')
        // the report stays after a result is deleted: it names the quiz, never the person or the attempt
        const name = d.slateId + '/' + d.boardId
        // one that had come to that server from another before (moved) keeps where it first came from
        const moved = isPlain(d.moved) ? d.moved : null
        const own = ['results:' + name, d.personId, d.n, moved?.key ?? Boolean(moved)].join('/')
        if (done.has(own)) return skip('results', name, 'duplicate')
        done.add(own)
        if ((results += 1) > limits.docsPerSection) return skip('results', name, 'too_many')
        // a quiz takes ATTEMPT_LIMIT attempts of one person; and all of a person's are read each time their profile opens
        const [ofQuiz, ofPerson] = [['tries', name, d.personId, Boolean(moved)].join('/'), 'person/' + d.personId]
        if ((scored.get(ofQuiz) || 0) >= ATTEMPT_LIMIT || (scored.get(ofPerson) || 0) >= RESULTS_A_PERSON) return skip('results', name, 'too_many')
        for (const one of [ofQuiz, ofPerson]) scored.set(one, (scored.get(one) || 0) + 1)
        const slateId = slateIds.get(d.slateId)
        const quiz = unanswered.get(slateId + '/' + d.boardId)
        if (!quiz) return skip('results', name, 'quiz_missing')
        const person = members.get(d.personId)
        // nobody without an address can be invited, so nobody could ever accept it
        if (!person?.email) return skip('results', name, 'person_missing')
        await db.movedResults.insertOne({
          _id: newId(), teamImportId: importId, userId: person.newId, address: person.email, slateId, boardId: d.boardId, title: quiz.slate.name || null, n: d.n, score: d.score, max: d.max,
          via: d.via === 'agent' ? 'agent' : 'app', submittedAt: new Date(at), source: shortText(moved ? moved.source : head?.source?.instance, 300) || null, key: resultKey(moved, head?.source?.instance, d), importedAt: new Date(now()), acceptedAt: null,
        })
        count('results')
      },
      async versions(d) {
        const reason = checkDoc('versions', d)
        if (reason) return skip('versions', d?._id, reason)
        if (!slateCame(d.slateId)) return skip('versions', d._id, 'slate_missing')
        // A version is the whole slate as it was, kept as one JSON string: the ids inside it are
        // read and rewritten like any slate's, and it names the new slate and its share link,
        // never the source's (restoring it loads its id and share id onto the open slate).
        const slateId = slateIds.get(d.slateId)
        let content = d.snapshot
        if (typeof content === 'string') {
          try {
            const parsed = JSON.parse(content)
            if (isPlain(parsed)) content = parsed
          } catch {
            // not JSON: kept as text, its links rewritten
          }
        }
        // its keys are checked as they were read
        if (typeof content !== 'string' && unsafeKeyPath(content)) return skip('versions', d._id, 'unsafe_keys')
        const was = isPlain(content) ? content : {}
        content = rewrite(content ?? null)
        if (isPlain(content)) {
          if (unsafeKeyPath(content)) return skip('versions', d._id, 'unsafe_keys')
          if ('nodes' in was || 'options' in was) content = listedSlate(content, left.add, { aboveCame: aboveCame(was) })
          content = await reading((read) => plainSetInTurns(content, { read }))
          if (isPlain(content.options)) content.options.id = slateId
          // whose it is, as the slate itself says it here
          const here = { _id: slateId, shareId: slateShares.get(d.slateId) ?? null, userId: members.get(was.userId)?.newId || ownerId, orgId }
          for (const name of Object.keys(here)) if (name in was) content[name] = here[name]
        }
        await db.snapshots.insertOne({
          _id: newId(),
          slateId,
          userId: members.get(d.userId)?.newId || ownerId,
          snapshot: typeof content === 'string' ? content : JSON.stringify(content),
          created: toDate(d.created, new Date(now())),
          teamImportId: importId,
        })
        count('versions')
      },
      async events() {
        // A new slate starts its own event log (its creation is revision 1); the source's
        // events stay in the archive.
        count('events', 'skipped')
      },
      async comments(d) {
        const reason = checkDoc('comments', d)
        if (reason) return skip('comments', d?._id, reason)
        if (!slateCame(d.slateId)) return skip('comments', d._id, 'slate_missing')
        const row = listedFields('comments', owned(rewrite({ ...d })), left.add)
        await db.comments.insertOne({
          ...row,
          _id: newId(),
          slateId: slateIds.get(d.slateId),
          createdByUserId: members.get(d.createdByUserId)?.newId ?? null,
          mentionedTeamMembers: Array.isArray(d.mentionedTeamMembers) ? d.mentionedTeamMembers.map((id) => members.get(id)?.newId).filter(Boolean) : [],
          teamImportId: importId,
        })
        count('comments')
      },
      async presentations(d) {
        const reason = checkDoc('presentations', d)
        if (reason) return skip('presentations', d?._id, reason, d)
        if (!shareCame(d.slateShareId)) return skip('presentations', d._id, 'slate_missing', d)
        const { [PUBLISHED_AS]: mark, ...own } = d
        const asDeck = async (one) => { const deck = await readable(reading((read) => plainDeckInTurns(rewrite({ ...one }), read))); return deck && withTimetable(listedFields('presentations', owned(deck), left.add)) }
        const deck = await asDeck(own)
        if (!deck) return skip('presentations', d._id, 'drawing_unreadable', d)
        const { publishedAt, ...row } = deck
        // What its visitors play, where it was changed since it was published: read as the presentation itself is. A file from before
        // that was kept says nothing of it.
        const kept = d.isPublished === true && isPlain(mark) && Array.isArray(mark.kept?.viewpoints) ? await asDeck(mark.kept) : null
        const published = toDate(publishedAt, null)
        const id = newId()
        if (isId(d._id)) talks.set(d._id, id)
        await db.presentations.insertOne({
          ...row,
          _id: id,
          slateShareId: shareIds.get(d.slateShareId),
          userId: members.get(d.userId)?.newId || ownerId,
          orgId,
          isPublic: false,
          isPublished: false,
          // (published by someone who might edit the slate, as methods/published-deck.mjs asks)
          ...(d.publishedFor === d.slateShareId && { publishedFor: shareIds.get(d.slateShareId) }),
          // when it was published decides which deck the link plays: never later than now, so the next one published here is it
          ...(published && { publishedAt: new Date(Math.min(published.valueOf(), now())) }),
          ...(d.isPublished === true && isPlain(mark) && { [PUBLISHED_AS]: markBrought({ words: mark.words, kept: kept?.viewpoints ? kept : null }) }),
          importedVisibility: { isPublic: d.isPublic === true, isPublished: d.isPublished === true },
          teamImportId: importId,
        })
        decks.add(shareIds.get(d.slateShareId))
        count('presentations')
        if (typeof d.changesOf === 'string' && d.isPublished !== true) report.warnings = [...new Set([...(report.warnings || []), cameAsTwo(nameIn('presentations', row))])].slice(0, 50)
      },
      // What a talk that came keeps from its visitors, and its look before its first style: back where only this server reads
      // them, each part as a talk's own field is taken. The words are in the talk again once their board is answered.
      async heldWords(d) {
        const reason = checkDoc('heldWords', d)
        if (reason) return skip('heldWords', d?.presentationId, reason)
        const id = isId(d.presentationId) ? talks.get(d.presentationId) : null
        if (!id) return skip('heldWords', d.presentationId, 'presentation_missing')
        if (done.has('heldWords:' + id)) return skip('heldWords', d.presentationId, 'duplicate')
        done.add('heldWords:' + id)
        const { [HELD_WORDS]: held, [BEFORE_STYLE]: before } = d
        const noteIds = held?.ids
        if (held !== undefined && !(isPlain(held) && isPlain(held.words) && Array.isArray(noteIds) && noteIds.length > 0 && noteIds.length <= limits.docsPerSection && noteIds.every((note) => typeof note === 'string' && note.length <= 200)))
          return skip('heldWords', d.presentationId, 'invalid')
        if (before !== undefined && !(isPlain(before) && typeof before.id === 'string' && before.id.length > 0 && before.id.length <= 200)) return skip('heldWords', d.presentationId, 'invalid')
        const taken = async (fields) => {
          const plain = await readable(reading((read) => plainDeckInTurns(rewrite(fields), read)))
          return plain && listedFields('presentations', owned(plain), left.add)
        }
        const set = {}
        if (held) {
          const words = await taken(Object.fromEntries(SAID_FIELDS.filter((name) => Object.hasOwn(held.words, name)).map((name) => [name, held.words[name]])))
          if (!words) return skip('heldWords', d.presentationId, 'drawing_unreadable')
          if (Object.keys(words).length) set[HELD_WORDS] = { ids: [...noteIds], words }
        }
        if (before) {
          const look = await taken({ style: before.style ?? null, direction: before.direction ?? null, viewpoints: before.viewpoints ?? null, deck: { steps: before.steps ?? null } })
          if (!look) return skip('heldWords', d.presentationId, 'drawing_unreadable')
          set[BEFORE_STYLE] = { id: before.id, style: look.style ?? null, direction: look.direction ?? null, viewpoints: look.viewpoints ?? null, steps: Array.isArray(look.deck?.steps) ? look.deck.steps : null }
        }
        if (!Object.keys(set).length) return skip('heldWords', d.presentationId, 'invalid')
        await db.presentations.updateOne({ _id: id, teamImportId: importId }, { $set: set })
        count('heldWords')
      },
      async presentationChats(d) {
        const reason = checkDoc('presentationChats', d)
        if (reason) return skip('presentationChats', d?._id, reason)
        if (!shareCame(d.slateShareId)) return skip('presentationChats', d._id, 'slate_missing')
        const row = listedFields('presentationChats', owned(rewrite({ ...d })), left.add)
        await db.presentationChats.insertOne({ ...row, _id: newId(), slateShareId: shareIds.get(d.slateShareId), userId: members.get(d.userId)?.newId || ownerId, teamImportId: importId })
        count('presentationChats')
      },
      async links(d) {
        if (!isPlain(d) || !slateCame(d.slateId)) return skip('links', d?._id, 'slate_missing')
        // (a link for everyone whose role can't be read is closed: closeLinks)
        const role = d.type === 'unlisted' && !d.userId && !ROLES.includes(d.role) ? 'NONE' : d.role
        if (!VISIBILITY.includes(d.type)) return skip('links', d._id, 'invalid')
        const member = d.userId ? members.get(d.userId) : null
        const reason = !ROLES.includes(role) ? 'invalid' : d.userId && !member ? 'person_missing' : null
        // How many entries an unlisted slate has is part of its rule (methods/slate-role.mjs), so one that can't come leaves
        // its place there: for nobody, or with no role. It is listed as left out all the same.
        if (reason && d.type !== 'unlisted') return skip('links', d._id, reason)
        // the slate's new owner's row, as sharing writes it (owningUserId, orgId): the Share window and the owner's lists read it
        const grant = { _id: newId(), slateId: slateIds.get(d.slateId), owningUserId: slateOwners.get(d.slateId) || ownerId, orgId, type: d.type, slateAccessPermissionId: ROLES.includes(role) ? role : 'NONE', teamImportId: importId }
        if (d.userId) grant.userId = member?.newId ?? newId()
        // A published link gets a new key: the source's link keeps pointing at the source.
        grant.accessKey = await newAccessKey()
        await db.slateAccess.insertOne(grant)
        if (reason) return skip('links', d._id, reason)
        count('links')
      },
      async settings(d) {
        const reason = checkDoc('settings', d)
        if (reason) return skip('settings', d?._id, reason)
        const known = SETTING_TYPES.includes(d.type)
        const row = owned(await reading((read) => plainValueInTurns(rewrite({ ...d }), read)))
        if (known && row.value !== undefined && row.value !== null) row.value = plainSetting(row.type, row.value)
        // a logo is a picture this archive brought, never an address elsewhere
        if (row.type === 'logo' && row.value?.url && ![...fileUrls.values()].includes(row.value.url)) return skip('settings', d._id, 'logo_elsewhere')
        await db.orgSettings.insertOne({ ...row, _id: newId(), orgId, teamImportId: importId })
        count('settings')
      },
      async ai(d) {
        if (!isPlain(d)) return skip('ai', undefined, 'invalid')
        const imported = new Set()
        const at = now()
        for (const connection of Array.isArray(d.connections) ? d.connections.slice(0, 20) : []) {
          const name = isPlain(connection) && typeof connection.name === 'string' ? connection.name : null
          if (!name || !CONNECTION_NAME.test(name) || imported.has(name)) {
            report.ai.skipped.push({ name: shortText(name, 40), reason: 'invalid' })
            continue
          }
          if (!aiProviders.includes(connection.provider)) {
            report.ai.skipped.push({ name, reason: 'provider_unknown' })
            continue
          }
          if (connection.baseUrl !== undefined && (typeof connection.baseUrl !== 'string' || !isPublicEndpoint(connection.baseUrl))) {
            report.ai.skipped.push({ name, reason: 'not_public' })
            continue
          }
          await db.providerKeys.insertOne({
            _id: newId(),
            ownerType: 'org',
            ownerId: orgId,
            provider: connection.provider,
            name,
            ...(connection.baseUrl && { baseUrl: connection.baseUrl }),
            ...(typeof connection.model === 'string' && { model: connection.model.slice(0, 200) }),
            cipher: null,
            last4: '',
            created: at,
            updated: at,
            lastError: null,
            teamImportId: importId,
          })
          imported.add(name)
          report.ai.imported.push({ name, provider: connection.provider, needsKey: connection.hadKey === true })
        }
        const use = {}
        if (isPlain(d.use))
          for (const [feature, value] of Object.entries(d.use))
            if ((/^[a-z][A-Za-z]{0,39}$/.test(feature) || USE_KEYS.includes(feature)) && (value === 'builtin' || (typeof value === 'string' && imported.has(value.replace(/^team:/, '')) && value.startsWith('team:'))))
              use[feature] = value
        if (Object.keys(use).length) await db.aiChoices.insertOne({ _id: 'org:' + orgId, use: encodeUseKeys(use), updated: at, teamImportId: importId })
        count('ai')
      },
      async tokens(d) {
        if (!isPlain(d) || !members.has(d.userId)) return skip('tokens', undefined, 'person_missing')
        if (d.revoked === true) return
        if (report.tokens.length < 500)
          report.tokens.push({
            person: members.get(d.userId).name,
            name: shortText(d.name, 80),
            scopes: Array.isArray(d.scopes) ? d.scopes.filter((scope) => typeof scope === 'string').slice(0, 20) : [],
          })
        count('tokens', 'skipped')
      },
      async library(d) {
        if (!db.libraryItems) return skip('library', d?._id, 'not_supported', d)
        const reason = checkDoc('library', d, limits.slateBytes)
        if (reason) return skip('library', d?._id, reason, d)
        if (!isId(d._id) || done.has('library:' + d._id)) return skip('library', d._id, 'duplicate', d)
        done.add('library:' + d._id)
        if (!LIBRARY_KINDS.includes(d.kind) || typeof d.title !== 'string' || !isPlain(d.content) || d.content.kind !== d.kind) return skip('library', d._id, 'invalid', d)
        if (validateBoard && holdsBrokenBoard(d.content, validateBoard)) return skip('library', d._id, 'invalid_board', d)
        const content = listedFields('library', owned(rewrite(structuredClone(d.content))), left.add)
        const off = isPlain(content.slate) ? switchRulesOff(content, validateBoard) : 0
        report.rulesSwitchedOff += off
        if (isPlain(content.slate)) content.slate = await reading((read) => plainSetInTurns(listedSlate(content.slate, left.add, { aboveCame: aboveCame(d.content.slate) }), { read }))
        if (isPlain(content.deck)) content.deck = await readable(reading((read) => plainDeckInTurns(listedFields('presentations', content.deck, left.add), read)))
        if (content.deck === null && isPlain(d.content.deck)) return skip('library', d._id, 'drawing_unreadable', d)
        const id = newId()
        const author = (isId(d.authorId) && members.get(d.authorId)) || null
        const title = shortText(d.title, 200).trim() || 'Imported item'
        const at = new Date(now())
        const sourceShareId = typeof d.sourceShareId === 'string' && shareCame(d.sourceShareId) ? shareIds.get(d.sourceShareId) : null
        await db.libraryItems.insertOne({
          _id: id,
          kind: d.kind,
          origin: 'user',
          status: 'draft',
          reviewStatus: null,
          slug: slugify(title, id),
          title,
          summary: shortText(d.summary, 500),
          ...(typeof d.description === 'string' && { description: d.description.slice(0, 5000) }),
          ...(typeof d.category === 'string' && /^[a-z][a-z-]{0,40}$/.test(d.category) && { category: d.category }),
          categoryLocked: false,
          synonyms: Array.isArray(d.synonyms) ? d.synonyms.filter((word) => typeof word === 'string').map((word) => word.slice(0, 60)).slice(0, 12) : [],
          authorId: author?.newId || ownerId,
          authorName: author?.name || '',
          provenance: {},
          ...(sourceShareId && { sourceShareId }),
          fromClassSlate: markIn(d, head?.classMarks === true),
          draft: content,
          versionCount: 0,
          counts: { copies: 0, adds: 0, branches: 0 },
          popularity: 0,
          license: LIBRARY_LICENSE,
          preview: libraryPreview(content),
          importedLibrary: { status: shortText(d.status, 40) },
          createdAt: at,
          updatedAt: at,
          teamImportId: importId,
        })
        await remember('library', d._id, id)
        if (report.library.length < 500) report.library.push({ title, kind: d.kind, was: shortText(d.status, 40), ...(off && { rulesSwitchedOff: off }) })
        count('library')
      },
    }

    async function takeFile(record) {
      const { d } = record
      if (
        !isPlain(d) ||
        typeof d.id !== 'string' ||
        !/^[0-9a-f]{32}$/.test(d.id) ||
        typeof d.url !== 'string' ||
        d.url.length > 2000 ||
        !Number.isSafeInteger(d.size) ||
        d.size < 0 ||
        typeof d.sha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(d.sha256)
      )
        throw new ArchiveError('corrupt', 'A file in the archive is not readable.')
      if (d.size > limits.fileBytes) throw new ImportError(413, 'too_large', 'A file in the archive is larger than an import may hold.')
      file = { meta: d, parts: [], size: 0 }
      if (d.size === 0) await finishFile()
    }
    async function takeChunk(record) {
      if (!file || record.id !== file.meta.id || typeof record.data !== 'string') throw new ArchiveError('corrupt', 'A file in the archive is damaged.')
      const bytes = Buffer.from(record.data, 'base64')
      file.size += bytes.length
      if (file.size > file.meta.size) throw new ArchiveError('corrupt', 'A file in the archive is longer than it says.')
      file.parts.push(bytes)
      if (file.size === file.meta.size) await finishFile()
    }
    // The file as this server stores it, or why not. A busy server says nothing about the file: it is tried again.
    async function readFile(bytes, ext) {
      for (let tries = 0; ; tries += 1) {
        try {
          return await classifyFile(bytes, ext) || 'not_allowed_kind'
        } catch (error) {
          if (error?.code === 'too-large') return 'too_large'
          if (!['busy', 'failed', 'timeout'].includes(error?.code)) return 'not_allowed_kind'
          if (tries >= FILE_RETRY_MS.length) return 'server_busy'
          await pause(FILE_RETRY_MS[tries])
        }
      }
    }
    async function finishFile() {
      const { meta, parts } = file
      file = null
      const bytes = Buffer.concat(parts)
      if (createHash('sha256').update(bytes).digest('hex') !== meta.sha256) throw new ArchiveError('corrupt', 'A file in the archive does not match its hash.')
      fileNames.set(meta.url, 'sbx-file:' + meta.sha256)
      // the same file under another of its addresses: stored once, or left out once
      const own = fileOf(meta.url)
      const before = stored.get(own)
      if (before?.sha256 === meta.sha256) {
        if (before.url) fileUrls.set(meta.url, before.url)
        return
      }
      const kind = await readFile(bytes, meta.ext)
      if (typeof kind === 'string') {
        stored.set(own, { sha256: meta.sha256 })
        return skip('files', own, kind)
      }
      const owner = /\/u_([A-Za-z0-9]{17})_[A-Za-z0-9]{17}\.[a-z]+$/.exec(own)
      const made = await storeFile({ body: kind.body, ext: kind.ext, type: kind.type, ownerUserId: (owner && members.get(owner[1])?.newId) || ownerId })
      await remember('files', own, made.key)
      stored.set(own, { sha256: meta.sha256, url: made.url })
      fileUrls.set(meta.url, made.url)
      // (a slate may name it by more addresses than the file lists, and an older server lists one)
      if (!fileUrls.has(own)) fileUrls.set(own, made.url)
      report.files.created += 1
      report.files.bytes += kind.body.length
      count('files')
    }

    // The team and its people wait here until all of them are read, so a team that may have student accounts is refused
    // before any of it is written.
    let waiting = []
    let held = null // the team line
    let students = false
    const settle = async () => {
      if (!waiting) return
      const records = waiting
      waiting = null
      if (held && held.students !== false && (students || held.classes === true || held.students !== undefined)) refuseStudents()
      for (const record of records) {
        await enter(record.s)
        await handlers[record.s](record.d, record)
      }
    }
    const wait = (record) => {
      if (record.s === 'team') {
        if (held) throw new ImportError(422, 'corrupt', 'The archive has two teams.')
        held = record.d || {}
      } else {
        if (mayBeStudent(record.d)) students = true
        if (waiting.length > limits.members) return skip('members', record.d?._id, 'too_many', record.d)
        if (Buffer.byteLength(JSON.stringify(record.d ?? null), 'utf8') > MEMBER_BYTES) return skip('members', record.d?._id, 'too_large', record.d)
      }
      waiting.push(record)
    }

    const iterator = archive[Symbol.asyncIterator]()
    let gone = false
    const stopBeating = beating(importId, { state: 'running' }, () => { gone = true })
    try {
      for (;;) {
        const next = await iterator.next()
        if (gone) throw goneDiscarded()
        if (next.done) {
          if (file) throw new ArchiveError('corrupt', 'A file in the archive is incomplete.')
          await settle()
          const verified = next.value || {}
          digest = typeof verified.end?.digest === 'string' ? verified.end.digest : null
          if (!report.team) throw new ImportError(422, 'team_missing', 'The archive has no team.')
          await settleOwner()
          await unlinkLeftOut()
          await closeLinksIn(importId, report)
          if (keyed.size) report.links.withKey = keyed.size
          report.source = {
            instance: shortText(head?.source?.instance, 300),
            team: shortText(head?.source?.team, 120),
            exportedAt: shortText(head?.createdAt, 40),
            signer: verified.signer?.fingerprint ?? null,
            signerKnown: Boolean(verified.signer && (typeof knownSigners === 'function' ? knownSigners() : knownSigners).includes(verified.signer.fingerprint)),
          }
          break
        }
        const record = next.value
        if (record.t === 'head') {
          head = record
          continue
        }
        if (record.t === 'skip') {
          skip(SECTIONS.includes(record.s) || record.s === 'sharedLinks' ? record.s : 'other', record.id, 'left_out_by_export:' + shortText(record.reason, 40), record)
          continue
        }
        if (waiting && record.t === 'doc' && (record.s === 'team' || record.s === 'members')) {
          wait(record)
          continue
        }
        await settle()
        if (record.t === 'file') {
          await enter('files')
          if (file) throw new ArchiveError('corrupt', 'A file in the archive is incomplete.')
          await takeFile(record)
          continue
        }
        if (record.t === 'chunk') {
          await takeChunk(record)
          continue
        }
        if (record.t !== 'doc' || typeof record.s !== 'string') throw new ImportError(422, 'corrupt', 'The archive has a record this server does not read.')
        await enter(record.s)
        await handlers[record.s](record.d, record)
      }
    } catch (error) {
      await removeWritten(importId)
      await discarded(importId)
      await db.imports.updateOne(
        { _id: importId, state: 'running' },
        { $set: { state: 'failed', updatedAt: new Date(now()), failure: { code: error.code || 'failed', message: String(error.message || '').slice(0, 300) } } }
      )
      if (error instanceof ArchiveError || error instanceof ImportError) throw error
      throw new ImportError(500, 'import_failed', 'The import failed. Nothing was kept.')
    } finally {
      stopBeating()
      await iterator.return?.().catch(() => {})
    }
    const finishedAt = now()
    // The same archive moved again by the same person: the first move stands, this copy goes.
    if (moving && digest) {
      const earlier = await db.imports.findOne({ _id: { $ne: importId }, digest, 'move.actorUserId': actorUserId, state: { $in: ['pending', 'confirming', 'confirmed'] } })
      if (earlier) {
        await removeWritten(importId)
        await db.imports.deleteMany({ _id: importId })
        return { importId: earlier._id, state: earlier.state, report: earlier.report ?? null, duplicate: true }
      }
    }
    for (const { refs, slate } of unanswered.values()) {
      if (!refs.size) continue
      report.quizzesWithoutAnswers += 1
      slate.quizzesWithoutAnswers = (slate.quizzesWithoutAnswers || 0) + 1
    }
    // why, when some have none: 'needs_passphrase', 'included' or 'none' (the source had none); absent from an older server
    if (['included', 'needs_passphrase', 'none'].includes(head?.quizAnswers)) report.quizAnswers = head.quizAnswers
    // the same for people's results
    if (['included', 'needs_passphrase', 'update_command', 'none'].includes(head?.results)) report.results = head.results
    // (listed too, because an older command prints how many things were left out, and nothing about scores)
    if (report.results === 'update_command') report.skipped.push({ section: 'results', reason: 'update_command' })
    // Never the source ids in what is returned: the map stays on the server.
    report.people = report.people.map(({ newId: _id, ...person }) => person)
    report.leftOut = left.list()
    // the team it joins, by name: the mover's own, said before it goes live (someone may own more than one)
    if (moving?.intoOrgId) {
      const into = await db.organizations.findOne({ _id: moving.intoOrgId }, { projection: { name: 1 } })
      report.into = { id: moving.intoOrgId, name: shortText(into?.name, 120) }
      const mover = await db.users.findOne({ _id: actorUserId }, { projection: { emails: 1 } })
      const { seats } = moverSeats(await db.users.find({ orgId, 'importPlaceholder.importId': importId }).toArray(), addressesOf(mover))
      const roles = rolesWords(rolesHad(report.people, seats))
      if (roles) report.note = roles
    }
    const off = report.people.filter((person) => person.turnedOff)
    if (off.length) report.note = [report.note, turnedOffNote(off)].filter(Boolean).join(' ')
    // (a file from before turnedOff was written says nothing of them, and that is not the same as nobody)
    else if (head?.turnedOff !== true && report.people.filter((person) => !person.created).length > 1) report.note = [report.note, NOT_SAID_WHO_IS_OFF].filter(Boolean).join(' ')
    const waits = await db.imports.updateOne(
      { _id: importId, state: 'running' },
      {
        $set: {
          state: 'pending',
          orgId,
          ...(digest && { digest }),
          teamName: report.team.name,
          updatedAt: new Date(finishedAt),
          expiresAt: new Date(finishedAt + PENDING_DAYS * 86400000),
          report,
          students: false,
        },
      }
    )
    // discarded meanwhile: what was written since goes too
    if (!waits.matchedCount) {
      await removeWritten(importId)
      await discarded(importId)
      throw goneDiscarded()
    }
    return { importId, state: 'pending', report }
  }

  async function get(importId) {
    if (!isId(importId)) return null
    return db.imports.findOne({ _id: importId })
  }

  async function list({ limit = 50 } = {}) {
    return db.imports
      .find({ state: { $in: ['pending', 'confirming', 'confirmed', 'failed', 'running'] } }, { sort: { createdAt: -1 }, limit, projection: { report: 0 } })
      .toArray()
  }

  // An import read before this server checked for student accounts is asked now, before it goes live. It can be discarded.
  async function refuseUnchecked(found) {
    if (found?.state !== 'pending' || found.students === false) return
    const team = await db.organizations.findOne({ _id: found.orgId }, { projection: { classroom: 1 } })
    if (team?.classroom?.classes === true || (found.report?.people || []).some(mayBeStudent)) refuseStudents()
  }

  // Why it can't be confirmed or discarded now, and what can be done.
  async function notNow(importId) {
    const found = await get(importId)
    if (!found) return new ImportError(404, 'not_found', 'There is no such import.')
    const it = found.move ? 'This move' : 'This import'
    const why = {
      running: isStopped(found)
        ? `${it} stopped before its file was read to the end, so there is nothing to confirm. Discard it and upload the file again.`
        : `The file of ${it.toLowerCase()} is still being read. Wait until that is done, or discard it.`,
      confirming: isStopped(found)
        ? `${it} stopped on its way live, and part of it is there already. Confirm it again: it goes on from where it stopped.`
        : `${it} is going live right now. Wait a few minutes, then look again.`,
      confirmed: `${it} is live already.`,
      failed: `${it} failed, and nothing of it was kept. Upload the file again.`,
    }[found.state] || `${it} was discarded. Upload the file again to start over.`
    return new ImportError(409, 'not_pending', why)
  }

  // Takes an import that waits, or whose confirm stopped, to go live. Until it is confirmed nobody else can take it.
  // work(record, { keep, finish }): keep(plan) stores what this confirm decided, before it changes anything; a later one finds it
  // in record.plan, and in record.inviting that the invitations were asked for. finish(fields): it is live. Refused or stopped by
  // an error, the import can be confirmed again at once.
  async function goLive(importId, sendInvites, work) {
    const run = newId()
    const taken = await db.imports.updateOne(
      { _id: importId, $or: [{ state: 'pending' }, { state: 'confirming', halted: true }, { state: 'confirming', updatedAt: { $lt: new Date(now() - STOPPED_MS) } }] },
      { $set: { state: 'confirming', run, updatedAt: new Date(now()), ...(sendInvites && { inviting: true }) }, $unset: { halted: 1 } }
    )
    if (!taken.matchedCount) throw await notNow(importId)
    const mine = { _id: importId, state: 'confirming', run }
    const stopBeating = beating(importId, { state: 'confirming', run })
    try {
      const record = await get(importId)
      if (await closeLinksIn(importId, record.report)) await db.imports.updateOne(mine, { $set: { report: record.report } })
      return await work(record, {
        keep: async (plan) => { await db.imports.updateOne(mine, { $set: { plan } }) },
        finish: async (fields) => { await db.imports.updateOne(mine, { $set: { state: 'confirmed', confirmedAt: new Date(now()), updatedAt: new Date(now()), ...fields }, $unset: { plan: 1, run: 1, inviting: 1 } }) },
      })
    } catch (error) {
      if (error?.unchanged) await db.imports.updateOne(mine, { $set: { state: 'pending', updatedAt: new Date(now()) }, $unset: { plan: 1, run: 1, inviting: 1 } })
      else await db.imports.updateOne(mine, { $set: { halted: true, updatedAt: new Date(now()) } })
      if (error instanceof ImportError) throw error
      throw Object.assign(new ImportError(409, 'move_stopped', 'It stopped before everything was live. Confirm it again: it goes on from where it stopped.'), { cause: error })
    } finally {
      stopBeating()
    }
  }

  // What each slate and presentation was, given back once: a second time finds only those still to do. One whose owner has
  // shared, published or closed it here since it arrived (a move that stood still) is as they set it, and stays so.
  async function restoreVisibility(importId) {
    const still = { teamImportId: importId, importedVisibility: { $exists: true } }
    // (noted before anything is given back, so that it is known however often this stops)
    const shut = []
    for await (const slate of db.slates.find({ ...still, sharingRevision: { $exists: true } }, { projection: { importedVisibility: 1, options: 1 } })) {
      const was = slate.importedVisibility || {}, is = slate.options || {}
      if ((was.isPublic || was.isUnlisted) && !is.isPublic && !is.isUnlisted) shut.push(shortText(is.name, 200) || 'Untitled slate')
    }
    if (shut.length) await db.imports.updateOne({ _id: importId }, { $addToSet: { stayPrivate: { $each: shut.slice(0, 2000) } } })
    for await (const slate of db.slates.find(still, { projection: { _id: 1, importedVisibility: 1 } })) {
      const was = slate.importedVisibility || {}
      await db.slates.updateOne(
        { _id: slate._id, 'options.isPublic': { $ne: true }, 'options.isUnlisted': { $ne: true }, sharingRevision: { $exists: false } },
        { $set: { 'options.isPublic': was.isPublic === true, 'options.isUnlisted': was.isUnlisted === true, 'options.isPrivate': !was.isPublic && !was.isUnlisted }, $unset: { importedVisibility: 1 } }
      )
      await db.slates.updateOne({ _id: slate._id, importedVisibility: { $exists: true } }, { $unset: { importedVisibility: 1 } })
    }
    for await (const presentation of db.presentations.find(still, { projection: { _id: 1, importedVisibility: 1 } })) {
      const was = presentation.importedVisibility || {}
      await db.presentations.updateOne({ _id: presentation._id, isPublic: { $ne: true }, isPublished: { $ne: true } }, { $set: { isPublic: was.isPublic === true, isPublished: was.isPublished === true }, $unset: { importedVisibility: 1 } })
      await db.presentations.updateOne({ _id: presentation._id, importedVisibility: { $exists: true } }, { $unset: { importedVisibility: 1 } })
    }
  }

  // Emails each placeholder of the import whose address the source had verified (invite.mjs): an
  // enrollment to claim the placeholder, or, when an account here already has the address, an
  // invitation to join that it accepts signed in (asked).
  // asked is there only when someone was asked to join, turnedOff only when someone was turned off.
  const noneInvited = () => ({ sent: 0, needsConsent: [], mailDisabled: 0, unverified: [] })
  // Who still waits for their place in a live import, as it is now (seats.mjs).
  // What the confirm had to say besides who waits (who left, what stays private, who had which role) stands before it.
  const withSaid = (record, seats) => ({ ...seats, note: [record?.said, seats.note].filter(Boolean).join(' ') || null })
  async function waits(importId, orgId, invited, emails = []) {
    const rows = await db.users.find({ orgId, 'importPlaceholder.importId': importId }).toArray()
    return whoWaits(rows, { invited, mailHere: mailHere(), emails, now: now() })
  }
  // link: on a server that sends no email, the answer has a link per person for the mover to hand over (invited.links; never stored).
  // goingLive: the invitations of a confirm. Each email that went out is noted on its place, so a confirm that goes on where one
  // stopped sends nobody a second one, and sends it to whoever was next when it stopped.
  // A place in a team that was there before the move has no role of the old one, also when an earlier Slatebox moved it in. What
  // the team's owner gave it here has no mark of the import, and stays.
  async function leaveRoles(importId, user, into) {
    if (into && !isOwnAccount(user)) await db.permissions.deleteMany({ teamImportId: importId, userId: user._id })
  }
  async function inviteAll(importId, orgId, { link = false, goingLive = false } = {}) {
    const invited = noneInvited()
    if (!invite) return invited
    const into = (await get(importId))?.move?.intoOrgId
    // an address gets one invitation at a time, however many people of the file have it: the next of them is invited once the one
    // before has accepted, or let it run out
    const people = await db.users.find({ orgId, 'importPlaceholder.importId': importId }).toArray()
    // (a confirm that goes on asks its own notes below, `told`: what an earlier try left open is made anew)
    const invitees = new Set(goingLive ? [] : people.filter((user) => hasOpenInvitation(user, now())).map((user) => user.importPlaceholder.email))
    for (const user of people) {
      await leaveRoles(importId, user, into)
      const address = user.importPlaceholder?.email
      if (!address || invitees.has(address)) continue
      let outcome = goingLive ? user.importPlaceholder.told : null
      if (!outcome) {
        if (goingLive && !isOwnAccount(user) && (user.emails?.length || user.importPlaceholder.join)) {
          await db.users.updateOne({ _id: user._id, teamImportId: importId }, { $set: { emails: [] }, $unset: { 'importPlaceholder.join': 1 } })
          user.emails = []
          delete user.importPlaceholder.join
        }
        outcome = await invite(user, { link }).catch(() => 'failed')
        if (goingLive && ['sent', 'asked'].includes(outcome)) await db.users.updateOne({ _id: user._id, teamImportId: importId }, { $set: { 'importPlaceholder.told': outcome } })
      }
      if (['sent', 'asked'].includes(outcome)) invitees.add(address)
      if (outcome?.url) (invited.links ||= []).push({ email: user.importPlaceholder.email, link: outcome.url })
      else if (outcome === 'sent') invited.sent += 1
      else if (outcome === 'asked') (invited.asked ||= []).push(user.importPlaceholder.email)
      else if (outcome === 'needs_consent') invited.needsConsent.push(user.importPlaceholder.email)
      else if (outcome === 'mail_disabled') invited.mailDisabled += 1
      else if (outcome === 'unverified') invited.unverified.push(user.importPlaceholder.email)
      else if (outcome === 'turned_off') (invited.turnedOff ||= []).push(user.importPlaceholder.email)
    }
    return invited
  }

  // Once the team is live, its library items wait in this server's review queue: each draft the
  // import wrote becomes its author's submission (version 1), as if they had pressed Submit.
  // The item itself is written last and the rest under names of its own, so one that stopped halfway is submitted once.
  async function submitLibrary(importId) {
    const result = { submitted: 0 }
    if (!db.libraryItems || !db.libraryVersions) return result
    const once = (writing) => writing.catch((error) => { if (error?.code !== 11000) throw error })
    for (const item of await db.libraryItems.find({ teamImportId: importId, status: 'draft' }).toArray()) {
      const next = transition(item, 'submit', 'author')
      if (!next || !isPlain(item.draft)) continue
      const at = new Date(now())
      const meta = { title: item.title, summary: item.summary, ...(item.description && { description: item.description }), ...(item.category && { category: item.category }), synonyms: item.synonyms || [] }
      const n = (item.versionCount || 0) + 1
      const content = item.draft
      await once(db.libraryVersions.insertOne({
        _id: `${item._id}:${n}`, itemId: item._id, n, source: 'move', createdAt: at, createdBy: item.authorId ?? null, meta, content,
        contentHash: libraryContentHash(content), sizeBytes: Buffer.byteLength(JSON.stringify(content), 'utf8'),
      }))
      if (db.libraryEvents)
        await once(db.libraryEvents.insertOne({ _id: `${item._id}:${n}:move`, itemId: item._id, at, actor: { kind: 'author', userId: item.authorId ?? null, name: item.authorName || '' }, type: 'submitted', version: n, message: 'Sent for review when the team moved here.' }))
      await db.libraryItems.updateOne(
        { _id: item._id },
        { $set: { status: next.status, reviewStatus: next.reviewStatus, pendingVersion: n, versionCount: n, submittedAt: at, updatedAt: at, lastMessage: { at, by: 'author', text: 'Sent for review when the team moved here.' } }, $unset: { draft: 1 } }
      )
    }
    result.submitted = await db.libraryItems.countDocuments({ teamImportId: importId, status: { $ne: 'draft' } })
    return result
  }

  /** Makes the hidden team live: its slates get back what they were, and, with invite, its people are invited. */
  async function confirm(importId, { invite: sendInvites = false } = {}) {
    const found = await get(importId)
    if (found?.move) throw new ImportError(409, 'is_a_move', 'This import is a move: the person moving the team confirms it.')
    await refuseUnchecked(found)
    return goLive(importId, sendInvites, async ({ orgId, inviting }, { finish }) => {
      await restoreVisibility(importId)
      await db.organizations.updateOne({ _id: orgId }, { $set: { 'teamImport.state': 'confirmed' }, $unset: { hidden: 1 } })
      // Addresses the source had verified are invited; the others wait in invited.unverified until
      // the administrator confirms each one (inviteAddress), since an archive edited by hand could
      // list any address.
      const invited = inviting ? await inviteAll(importId, orgId, { goingLive: true }) : noneInvited()
      const library = await submitLibrary(importId)
      await finish({ invited, library })
      return { importId, state: 'confirmed', teamId: orgId, invited, library }
    })
  }

  // A seat is handed over only while nobody else can miss it: its row is no account of its own (isOwnAccount) and owns no
  // slate the import did not write. In any doubt nothing changes. Throws; asked before anything of the hand-over is written.
  const seatKept = () => new ImportError(409, 'seat_in_use', "Nothing was changed: the place this invitation is for is in use by someone's account here. Ask the person who invited you.")
  async function refuseSeatInUse(importId, from) {
    const seat = await db.users.findOne({ _id: from, teamImportId: importId })
    if (!seat) throw new ImportError(404, 'invitation_invalid', 'This invitation is used, expired or not valid.')
    if (isOwnAccount(seat)) throw seatKept()
    if (await db.slates.findOne({ userId: from, teamImportId: { $ne: importId } }, { projection: { _id: 1 } })) throw seatKept()
    return seat
  }

  // Takes the seat for one hand-over: only while its addresses and ways to sign in are still the ones just looked at, and
  // nobody else is taking it. From here on nobody can claim it: its address and the link of its enrollment email go.
  // One that stopped halfway can be taken again after SEAT_HELD_MS. alone: at once, for a team that is not live yet, where
  // nobody can accept: only the confirm that goes on takes places there.
  async function holdSeat(importId, from, alone) {
    const seat = await refuseSeatInUse(importId, from)
    const same = (field) => (seat[field] === undefined ? { $exists: false } : { $eq: seat[field] })
    const held = await db.users.updateOne(
      { _id: from, teamImportId: importId, emails: same('emails'), services: same('services'), ...(!alone && { $or: [{ 'importPlaceholder.takenAt': { $exists: false } }, { 'importPlaceholder.takenAt': { $lt: new Date(now() - SEAT_HELD_MS) } }] }) },
      { $set: { emails: [], 'importPlaceholder.takenAt': new Date(now()) }, $unset: { 'services.password.enroll': '' } }
    )
    if (held.matchedCount) return
    if (isOwnAccount(await db.users.findOne({ _id: from }))) throw seatKept()
    throw new ImportError(409, 'seat_being_taken', 'This invitation is being accepted right now. Reload the page; if you are not in the team then, accept again in a minute.')
  }

  // Everything the import wrote that names placeholder `from` names `to` instead, and the
  // placeholder goes. Its roles go to `to` only when keepRoles (the mover of a new team);
  // someone already in the team keeps their own. before(): run once the seat is held, before anything is handed over.
  // gone: the account the place was for, when it is not in the team any more: `to` gets the slates and what hangs off them, the
  // rest names that account still, and their name on other people's slates goes.
  // last(): run once everything is, before the placeholder goes: stopped or refused until then, it can all be taken again.
  // Quiz results go by the address each came for, whoever takes the seat: a confirmed one of theirs makes it theirs at once. Any
  // other waits with their account until they confirm its address (moved-results.mjs), as long as it would have with the place.
  async function takeSeat(importId, from, to, { keepRoles, gone = null, mailedTo = null, alone = false, before = async () => {}, last = async () => {} }) {
    await holdSeat(importId, from, alone)
    // before the seat is theirs, so the names that come with the seat stay
    await before()
    const mine = { teamImportId: importId, userId: from }
    const wrote = gone || to
    if (db.movedResults) {
      const { confirmed } = addressesOn(await db.users.findOne({ _id: wrote }, { projection: { emails: 1 } }))
      await db.movedResults.updateMany({ ...mine, address: { $in: [...confirmed, ...(mailedTo ? [mailedTo] : [])] } }, { $set: { userId: wrote, acceptedAt: new Date(now()) } })
      // none is deleted: they wait with this account for their address, unread, for as long as with the place (sweep)
      await db.movedResults.updateMany(mine, { $set: { userId: wrote } })
    }
    if (gone) {
      // (the slates last: stopped before that, it is still known what hangs off them)
      const own = await db.slates.find(mine, { projection: { _id: 1, shareId: 1 } }).toArray()
      const on = { slateId: { $in: own.map((slate) => slate._id) } }, shown = { slateShareId: { $in: own.map((slate) => slate.shareId) } }
      for (const [name, where] of [['snapshots', on], ['presentations', shown], ['presentationChats', shown]]) {
        await db[name].updateMany({ ...mine, ...where }, { $set: { userId: to } })
        await db[name].updateMany(mine, { $set: { userId: gone } })
      }
      await db.slateAccess.deleteMany(mine)
      await db.slates.updateMany(mine, { $set: { userId: to } })
    } else
      for (const name of ['slates', 'snapshots', 'presentations', 'presentationChats', 'slateAccess'])
        await db[name].updateMany(mine, { $set: { userId: to } })
    // a slate's link rows are its owner's: they follow the slate
    await db.slateAccess.updateMany({ teamImportId: importId, owningUserId: from }, { $set: { owningUserId: to } })
    await db.comments.updateMany({ teamImportId: importId, createdByUserId: from }, { $set: { createdByUserId: wrote } })
    for (const comment of await db.comments.find({ teamImportId: importId, mentionedTeamMembers: from }, { projection: { _id: 1, mentionedTeamMembers: 1 } }).toArray())
      await db.comments.updateOne({ _id: comment._id }, { $set: { mentionedTeamMembers: [...new Set(comment.mentionedTeamMembers.map((id) => (id === from ? wrote : id)))] } })
    if (db.libraryItems) await db.libraryItems.updateMany({ teamImportId: importId, authorId: from }, { $set: { authorId: wrote } })
    if (keepRoles)
      for (const row of await db.permissions.find({ teamImportId: importId, userId: from }).toArray()) {
        const has = await db.permissions.findOne({ userId: to, orgId: row.orgId, claimId: row.claimId })
        if (has) await db.permissions.deleteMany({ _id: row._id })
        else await db.permissions.updateOne({ _id: row._id }, { $set: { userId: to } })
      }
    else await db.permissions.deleteMany({ teamImportId: importId, userId: from })
    await last()
    await db.users.deleteMany({ _id: from, teamImportId: importId })
  }

  /**
   * Confirms a move (an import with move). actor: { userId, emails } — the mover with every address they
   * have here (seats.mjs addressesOf), already checked by the caller to be the one who started it and still able to (transfer.mjs).
   * Without move.intoOrgId the hidden team goes live with the mover as its owner and admin, whosever place they
   * take (seats.mjs); with it, the team's slates, people and the rest join that team. Returns { importId, state,
   * teamId, merged, seats, settings, invited }; seats names everybody who waits for their place, and why.
   */
  async function confirmMove(importId, { actor, invite: sendInvites = false }) {
    const found = await get(importId)
    if (!found) throw new ImportError(404, 'not_found', 'There is no such move.')
    if (!found.move) throw new ImportError(409, 'not_a_move', 'This import is not a move.')
    await refuseUnchecked(found)
    return goLive(importId, sendInvites, (record, steps) => confirmTaken(record, steps, actor))
  }

  // Whose place becomes whose, decided once and before anything changes: { mover, taken, existing: [{ from, to, email }] },
  // and who had which role in the old team, when it goes into another (roles).
  async function planMove({ _id: importId, move, report }, actor) {
    // (in whichever team they are: a confirm from before plans were kept may have stopped after they had moved)
    // One claimed from its email since then is an account of its own: nobody's place any more.
    const placeholders = (await db.users.find({ teamImportId: importId, 'importPlaceholder.importId': importId }).toArray()).filter((row) => !isOwnAccount(row))
    // by address a place goes only where both servers confirmed it; every other one waits for its person (seats.mjs)
    let { seats: taken } = moverSeats(placeholders, actor.emails)
    // such a confirm had handed a place over already, the mover's first: never the owner's on top of theirs
    if (placeholders.length < (report?.people?.length || 0)) taken = taken.filter((row) => confirmedThere(row) && actor.emails.some((own) => own.verified && own.address === confirmedThere(row)))
    // People already in the team, found by that address in any letter case.
    const existing = []
    if (move.intoOrgId)
      for (const user of placeholders) {
        const address = confirmedThere(user)
        if (!address || taken.includes(user)) continue
        const member = await db.users.findOne({ orgId: move.intoOrgId, ...confirmedQuery(address) }, { projection: { _id: 1 } })
        if (member) existing.push({ from: user._id, to: member._id, email: user.importPlaceholder.email })
      }
    return { mover: taken.length ? shownName(taken[0]) : null, taken: taken.map((row) => row._id), existing, ...(move.intoOrgId && { roles: rolesHad(report?.people, taken) }) }
  }

  // Every step below can be stopped at any write and done again: it looks for what is left, never for where it was.
  async function confirmTaken(record, { keep, finish }, actor) {
    const { _id: importId, orgId, move } = record
    const into = move.intoOrgId || null
    // (the hidden team; with into, gone once everything is in the other)
    const staging = orgId
    const team = into || staging
    const plan = record.plan || await planMove(record, actor)
    if (!record.plan) await keep(plan)
    // the people first: refused, nothing has changed yet, and the move waits as before (confirmed later, or discarded)
    if (into && !(await intoTeam(into, (session) => db.users.updateMany({ teamImportId: importId, orgId: staging }, { $set: { orgId: into } }, { session }))))
      throw Object.assign(teamDeleting(), { unchanged: !(await db.users.findOne({ teamImportId: importId, orgId: into }, { projection: { _id: 1 } })) })

    // then the places, while every slate is still private and a new team hidden
    const seats = { mover: plan.mover, matched: [] }
    for (const { from, to, keepRoles, email } of [...plan.taken.map((seat) => ({ from: seat, to: actor.userId, keepRoles: !into })), ...plan.existing.map((seat) => ({ ...seat, keepRoles: false }))]) {
      const place = await db.users.findOne({ _id: from, teamImportId: importId }, { projection: { _id: 1, profile: 1 } })
      // Planned before it stood still: whoever has left the team since, or has no account any more, gets nothing. Their slates are
      // the mover's, as when somebody leaves a team, and everything else they made or scored stays theirs. Kept, so that it is said however often it stops.
      const seat = email && plan.existing.find((one) => one.from === from)
      if (seat && place && !seat.left && !(await db.users.findOne(withMembers(into, { _id: to }), { projection: { _id: 1 } }))) {
        seat.left = shownName(place) || email
        await keep(plan)
      }
      if (place) await takeSeat(importId, from, seat?.left ? actor.userId : to, { keepRoles, alone: true, gone: seat?.left ? to : null })
      if (seat && !seat.left) seats.matched.push(email)
    }
    // No place that waits is an owner's any more, in this team or in the one it joined.
    await db.users.updateMany({ teamImportId: importId, orgId: team, isOrgOwner: true, 'importPlaceholder.importId': importId }, { $set: { isOrgOwner: false } })

    let settings = 'imported'
    if (into) {
      // Roles stay behind: whoever ran the old team is a member of this one until its owner says otherwise (rolesWords).
      await db.permissions.deleteMany({ teamImportId: importId })
      for (const name of ['slates', 'presentations', 'slateAccess'])
        await db[name].updateMany({ teamImportId: importId, orgId: staging }, { $set: { orgId: into } })
      // The team's own brand kit and agent choices win; the moved ones are left out.
      if (await db.orgSettings.findOne({ orgId: into, teamImportId: { $ne: importId } }, { projection: { _id: 1 } })) {
        await db.orgSettings.deleteMany({ teamImportId: importId, orgId: staging })
        settings = 'kept_yours'
      } else await db.orgSettings.updateMany({ teamImportId: importId, orgId: staging }, { $set: { orgId: into } })
      for (const connection of await db.providerKeys.find({ teamImportId: importId, ownerType: 'org', ownerId: staging }).toArray()) {
        const taken = await db.providerKeys.findOne({ ownerType: 'org', ownerId: into, name: connection.name }, { projection: { _id: 1 } })
        if (taken) await db.providerKeys.deleteMany({ _id: connection._id })
        else await db.providerKeys.updateOne({ _id: connection._id }, { $set: { ownerId: into } })
      }
      const choices = await db.aiChoices.findOne({ _id: 'org:' + staging })
      if (choices) {
        if (!(await db.aiChoices.findOne({ _id: 'org:' + into }))) await db.aiChoices.insertOne({ ...choices, _id: 'org:' + into })
        await db.aiChoices.deleteMany({ _id: 'org:' + staging })
      }
      await restoreVisibility(importId)
      await db.organizations.deleteMany({ _id: staging, teamImportId: importId })
    } else {
      // A new team is the mover's in their own right, as if they had made it: owner and admin, whosever place they took or didn't.
      // In it before anybody can see it, and only from no team: they may have joined another since they were asked.
      if (!(await db.permissions.findOne({ userId: actor.userId, orgId: staging, claimId: ADMIN })))
        await db.permissions.insertOne({ _id: newId(), userId: actor.userId, orgId: staging, claimId: ADMIN, teamImportId: importId })
      const joined = await db.users.updateOne({ _id: actor.userId, orgId: { $in: [null, '', staging] } }, { $set: { orgId: staging, isOrgOwner: true } })
      if (!joined.matchedCount) throw new ImportError(409, 'team_changed', 'Your team changed since this move was uploaded. Discard it and move again.')
      await restoreVisibility(importId)
      await db.organizations.updateOne({ _id: staging }, { $set: { 'teamImport.state': 'confirmed', createdByUserId: actor.userId }, $unset: { hidden: 1 } })
    }

    // (said before they agreed too, moverPlace)
    const scoresWait = await scoresWaiting(importId, actor.userId)
    if (scoresWait) seats.scoresWait = scoresWait
    const invited = record.inviting ? await inviteAll(importId, team, { goingLive: true }) : noneInvited()
    Object.assign(seats, await waits(importId, team, invited, actor.emails))
    // (who left meanwhile is no member, so there is no role to give them)
    const gone = new Set(plan.existing.filter((seat) => seat.left).map((seat) => seat.email))
    const roles = into && rolesWords(plan.roles?.filter((had) => !gone.has(had.email)))
    const left = leftWords(plan.existing.filter((seat) => seat.left).map((seat) => `${seat.left} (${seat.email})`))
    const shut = privateWords((await get(importId)).stayPrivate)
    // kept beside the seats: who still waits is counted again whenever the move is read, and this stays true (withSaid)
    const said = [left, shut, roles].filter(Boolean).join(' ')
    Object.assign(seats, withSaid({ said }, seats))
    const library = await submitLibrary(importId)
    await finish({ orgId: team, invited, seats, settings, library, ...(said && { said }) })
    return { importId, state: 'confirmed', teamId: team, merged: Boolean(into), seats, settings, invited, library }
  }

  /** The sentence for quiz results that came for an address not confirmed on the account that has them or is about to (holder: a place or an account), or undefined. */
  async function scoresWaiting(importId, holder, confirmed = []) {
    const rows = db.movedResults ? await db.movedResults.find({ teamImportId: importId, userId: holder, acceptedAt: null }, { projection: { address: 1 } }).toArray() : []
    const wait = rows.filter((row) => !confirmed.includes(row.address))
    return scoresWaitWords(wait.length, wait[0]?.address)
  }

  /** What the mover of a waiting move reads before they agree: whose place becomes theirs. Null for anything else. */
  async function moverPlace(importId, emails) {
    const record = await get(importId)
    if (!record?.move || record.state !== 'pending') return null
    const { place, name, says, seats } = moverSeats(await db.users.find({ orgId: record.orgId, 'importPlaceholder.importId': importId }).toArray(), emails)
    const confirmed = emails.filter((own) => own.verified).map((own) => own.address)
    const scores = []
    for (const seat of seats) scores.push(await scoresWaiting(importId, seat._id, confirmed))
    return says ? { place, name, says: [says, ...scores.filter(Boolean)].join(' ') } : null
  }
  /** Who waits for their place in a live import now: { waiting, note }. */
  async function whoStillWaits(importId, emails) {
    const record = await get(importId)
    return record?.state === 'confirmed' ? withSaid(record, await waits(importId, record.orgId, record.invited || {}, emails)) : null
  }

  // Invites the people of a confirmed import that nobody invited yet (the mover said "later").
  async function inviteRest(importId) {
    const record = await get(importId)
    if (!record) throw new ImportError(404, 'not_found', 'There is no such import.')
    if (record.state !== 'confirmed') throw new ImportError(409, 'not_confirmed', 'Confirm the import before inviting its people.')
    if (!invite) throw new ImportError(422, 'invite_unavailable', 'This server cannot invite people.')
    const fresh = await inviteAll(importId, record.orgId, { link: true })
    const was = { ...noneInvited(), ...(record.invited || {}) }
    const union = (a, b) => [...new Set([...(a || []), ...(b || [])])]
    const asked = union(was.asked, fresh.asked)
    const turnedOff = union(was.turnedOff, fresh.turnedOff)
    const invited = {
      sent: (was.sent || 0) + fresh.sent,
      needsConsent: union(was.needsConsent, fresh.needsConsent).filter((email) => !asked.includes(email)),
      mailDisabled: fresh.mailDisabled,
      unverified: union(was.unverified, fresh.unverified),
      ...(asked.length && { asked }),
      ...(turnedOff.length && { turnedOff }),
      ...(was.joined && { joined: was.joined }),
    }
    await db.imports.updateOne({ _id: importId }, { $set: { invited, updatedAt: new Date(now()) } })
    return { importId, state: 'confirmed', invited, now: fresh, seats: withSaid(record, await waits(importId, record.orgId, invited)) }
  }

  /**
   * Someone who already had an account here accepts the invitation to join a moved (or imported)
   * team: signed in as the account the invitation was for, in no team or already in that team.
   * They take their placeholder's seat (its slates, comments and the rest); in no team, they join
   * it with the placeholder's roles, unless the team moved into another. Returns { importId, teamId, teamName }.
   */
  async function acceptJoin({ token, userId }) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new ImportError(404, 'invitation_invalid', 'This invitation is used, expired or not valid.')
    const placeholder = await db.users.findOne({ 'importPlaceholder.join.tokenHash': hashToken(token) })
    const join = placeholder?.importPlaceholder?.join
    if (!join || !(new Date(join.expiresAt).valueOf() > now())) throw new ImportError(404, 'invitation_invalid', 'This invitation is used, expired or not valid. Ask the person who moved the team to invite you again.')
    const user = await db.users.findOne({ _id: userId })
    // One handed over as a link, for an address no account had then (invite.mjs), is for the account that has that address.
    const theirs = join.userId ? join.userId === userId : (user?.emails || []).some((own) => String(own?.address).toLowerCase() === placeholder.importPlaceholder.email)
    if (!theirs) throw new ImportError(403, 'invitation_for_another_account', 'This invitation is for another account. Sign in with the address the invitation was sent to.')
    const importId = placeholder.importPlaceholder.importId
    const record = await get(importId)
    if (!record || record.state !== 'confirmed') throw new ImportError(409, 'not_confirmed', 'This team is not live yet.')
    const team = placeholder.orgId
    if (!user || user.isAnonymous) throw new ImportError(403, 'forbidden', 'Sign in to accept.')
    if (turnedOffIn(user, team)) throw new ImportError(403, 'forbidden', 'Your place in this team is turned off. Ask an admin of the team to turn it on, then open the invitation again.')
    if (user.orgId && user.orgId !== team) throw new ImportError(409, 'in_another_team', 'You are in another team on this server. Leave it first, then open the invitation again.')
    // asked before the seat is held, and once more by the membership itself: that is the last write before the placeholder
    // goes, so someone who is not in the team yet accepts again, and whoever is in it has all of the place
    if (!(await intoTeam(team, () => true))) throw teamDeleting()
    await refuseSeatInUse(importId, placeholder._id)
    await takeSeat(importId, placeholder._id, userId, {
      // (a team that moved into another left its roles behind)
      keepRoles: !user.orgId && !record.move?.intoOrgId,
      // accepted from that mailbox: what came for the address is theirs, whatever address their account has by now
      mailedTo: join.mailed === true ? placeholder.importPlaceholder.email : null,
      before: async () => { if (!user.orgId) await joining(userId, team) },
      last: async () => { if (!user.orgId && !(await intoTeam(team, (session) => db.users.updateOne({ _id: userId }, { $set: { orgId: team } }, { session })))) throw teamDeleting() },
    })
    const email = placeholder.importPlaceholder.email
    await db.imports.updateOne({ _id: importId }, { $set: { updatedAt: new Date(now()), 'invited.asked': (record.invited?.asked || []).filter((other) => other !== email), 'invited.joined': [...new Set([...(record.invited?.joined || []), email])] } })
    const org = await db.organizations.findOne({ _id: team }, { projection: { name: 1 } })
    const scoresWait = await scoresWaiting(importId, userId)
    return { importId, teamId: team, teamName: org?.name ?? record.teamName ?? null, ...(scoresWait && { scoresWait }) }
  }

  /**
   * Invites one person of a confirmed import whose address the source had not verified, once the
   * administrator has confirmed that address. Returns { importId, email, outcome } with the
   * outcome of invite ('sent', 'asked', 'needs_consent', 'mail_disabled', 'already_invited', or 'link' with the link to hand over).
   */
  async function inviteAddress(importId, email) {
    const record = await get(importId)
    if (!record) throw new ImportError(404, 'not_found', 'There is no such import.')
    if (record.state !== 'confirmed') throw new ImportError(409, 'not_confirmed', 'Confirm the import before inviting its people.')
    if (!invite) throw new ImportError(422, 'invite_unavailable', 'This server cannot invite people.')
    const address = typeof email === 'string' ? email.trim().toLowerCase() : ''
    // several people of the file can have the address: the one whose invitation is open, else one who still has to be invited
    const people = address ? await db.users.find({ orgId: record.orgId, 'importPlaceholder.importId': importId, 'importPlaceholder.email': address }).toArray() : []
    const user = people.find((person) => hasOpenInvitation(person, now())) || people.find((person) => !isOwnAccount(person)) || people[0]
    if (!user) throw new ImportError(404, 'person_not_found', 'No one in this import has that address.')
    await leaveRoles(importId, user, record.move?.intoOrgId)
    const answer = await invite(user, { confirmed: true, link: true })
    const outcome = answer?.url ? 'link' : answer
    const was = record.invited || {}
    const left = (was.unverified || []).filter((other) => other !== address)
    await db.imports.updateOne(
      { _id: importId },
      {
        $set: {
          updatedAt: new Date(now()),
          'invited.unverified': outcome === 'mail_disabled' ? was.unverified || [] : left,
          ...(was.turnedOff && outcome !== 'mail_disabled' && { 'invited.turnedOff': was.turnedOff.filter((other) => other !== address) }),
          ...(outcome === 'sent' && { 'invited.sent': (was.sent || 0) + 1 }),
          ...(outcome === 'needs_consent' && { 'invited.needsConsent': [...new Set([...(was.needsConsent || []), address])] }),
          ...(outcome === 'asked' && { 'invited.asked': [...new Set([...(was.asked || []), address])], 'invited.needsConsent': (was.needsConsent || []).filter((other) => other !== address) }),
        },
      }
    )
    return { importId, email: address, outcome, ...(answer?.url && { link: answer.url }) }
  }

  /**
   * Whether this import can be discarded now: one that waits or is being read always can. One whose confirm stopped can too while
   * nothing of it is live: nothing had reached the mover's team yet, or that team is gone; a new team is still hidden and the
   * mover not in it.
   */
  async function mayDiscard(record) {
    if (['pending', 'running'].includes(record?.state)) return true
    if (record?.state !== 'confirming' || !isStopped(record)) return false
    const into = record.move?.intoOrgId
    if (into) return !(await db.users.findOne({ teamImportId: record._id, orgId: into }, { projection: { _id: 1 } })) || !(await db.organizations.findOne({ _id: into }, { projection: { _id: 1 } }))
    const team = await db.organizations.findOne({ _id: record.orgId }, { projection: { hidden: 1 } })
    if (team && team.hidden !== true) return false
    return !record.move || !(await db.users.findOne({ _id: record.move.actorUserId, orgId: record.orgId }, { projection: { _id: 1 } }))
  }

  /** Deletes the hidden team and everything the import wrote. */
  async function discard(importId) {
    const found = await get(importId)
    if (!(await mayDiscard(found))) throw await notNow(importId)
    const taken = await db.imports.updateOne({ _id: importId, state: found.state, ...(found.state === 'confirming' && { run: found.run ?? null, updatedAt: found.updatedAt }) }, { $set: { state: 'discarding', updatedAt: new Date(now()) } })
    if (!taken.matchedCount) throw await notNow(importId)
    await removeWritten(importId)
    // a reader still at work finds this, stops, removes what it wrote meanwhile and says so itself (importArchive; purge, if it can't)
    if (found.state !== 'running' || isStopped(found)) await discarded(importId)
    return { importId, state: 'discarded' }
  }
  async function discarded(importId) {
    await db.imports.updateOne({ _id: importId, state: 'discarding' }, { $set: { state: 'discarded', updatedAt: new Date(now()) }, $unset: { report: 1, plan: 1, run: 1, halted: 1, inviting: 1 } })
  }

  /** Discards pending imports nobody confirmed for PENDING_DAYS, and clears runs a crash left behind. */
  async function purge() {
    const cutoff = new Date(now() - PENDING_DAYS * 86400000)
    let purged = 0
    for (const record of await db.imports.find({ state: 'pending', updatedAt: { $lt: cutoff } }, { projection: { _id: 1 } }).toArray()) {
      try {
        await discard(record._id)
        purged += 1
      } catch {
        // another server took it
      }
    }
    const stale = new Date(now() - 86400000)
    for (const record of await db.imports.find({ state: { $in: ['running', 'confirming', 'discarding'] }, updatedAt: { $lt: stale } }, { projection: { _id: 1, state: 1 } }).toArray()) {
      if (record.state === 'confirming') continue // a confirm half done is confirmed again, never deleted
      await removeWritten(record._id)
      if (record.state === 'discarding') await discarded(record._id)
      else await db.imports.updateOne({ _id: record._id, state: record.state }, { $set: { state: 'failed', updatedAt: new Date(now()), failure: { code: 'stale', message: 'The import stopped before it finished.' } } })
      purged += 1
    }
    return { purged }
  }

  /** This person's uploads whose reading stopped halfway go, so that they can begin again. → the import ids */
  async function clearStopped(actorUserId) {
    const gone = []
    for (const record of await db.imports.find({ 'move.actorUserId': actorUserId, state: 'running' }, { projection: { report: 0 } }).toArray())
      if (isStopped(record)) { await discard(record._id); gone.push(record._id) }
    return gone
  }

  // Moves this person started since `since` (every upload that became one, in any state).
  async function countMoves(actorUserId, since) {
    return db.imports.countDocuments({ 'move.actorUserId': actorUserId, createdAt: { $gte: since } })
  }

  async function listMoves(actorUserId, { limit = 20 } = {}) {
    return db.imports
      .find({ 'move.actorUserId': actorUserId, state: { $in: ['pending', 'confirming', 'confirmed', 'failed', 'running'] } }, { sort: { createdAt: -1 }, limit, projection: { report: 0 } })
      .toArray()
  }

  return { importArchive, get, list, listMoves, countMoves, confirm, confirmMove, inviteAddress, inviteRest, moverPlace, whoStillWaits, acceptJoin, discard, mayDiscard, clearStopped, isStopped, purge }
}
