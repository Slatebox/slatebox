// Signed-off diagram versions: "Mark as reviewed" freezes the slate as it is saved now, records
// who signed it off, when, their note, the sources it came from and the SHA-256 of its canonical
// JSON, and keeps that record (with the frozen JSON) for at least 24 months. Free for everyone.
// Pure, with the stores and lookups passed in (meteor.js passes the real ones; the tests fakes).
//
// Each record is chained to the slate's record before it: entryHash = sha256 of its canonical
// fields, chain = sha256(previous chain ‖ entryHash). An edited record no longer matches its
// entryHash; a removed one leaves a seq missing. The activity log keeps a diagram.attested entry
// as well (the team's hash-chained log), with the record's id, hash, seq and chain: the chain is
// checked against the newest of those, so removing the newest records, or rewriting them all, is
// seen too. The oldest kept record may start the walk only when the one before it could have
// expired (each record keeps the expiry of the one before it).
//
// Who may sign off: a signed-in person (never a guest, never an agent's token: the record is a
// person's review) who can edit the slate, or who can open it and is in the slate's team (a
// reviewer with view access). Who may read the records: anyone who can open the slate; anyone
// with a record's link reads its public part (hash, reviewer, date) on /verify/<id>, and all of
// it when the slate is public now and was public when it was signed off. The frozen files of an
// older version (downloads, Restore) are for people who can edit the slate or are in its team;
// other readers get the files of the version that is the slate as it is now.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { problem } from '../actions/errors.mjs'
import { tokenLike } from '../actions/principal.mjs'
import { canonicalJson, canonicalSlate, CANONICAL_VERSION, CANONICAL_VERSIONS, leftOutBy, sha256Hex, signedAsIs } from './canonical.mjs'
import { saysMakersWords } from '../../imports/api/common/makers-words.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'
import { inSlateTeam } from '../common/slate-people.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { hiddenFromSigner, noChangesStatement, ownChangeLines, QUESTIONS_LEFT_OUT, questionsNotice, WITHOUT_QUESTIONS } from '../../imports/api/common/sign-off-words.mjs'
import { ownQuestions } from '../rooms/drawn-questions.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'

export const GENESIS = '0'.repeat(64)
export const DAY = 86_400_000
export const MIN_RETENTION_DAYS = 730
export const ID_PATTERN = /^[A-Za-z0-9]{17,40}$/
export const NOTE_MIN = 3
export const NOTE_MAX = 4000
export const SOURCES_MAX = 20
export const CONTENT_MAX_BYTES = 8 * 1024 * 1024
// What one list may read of older versions' content.
export const LIST_READS_BYTES = 16 * 1024 * 1024
export const DOWNLOAD_TTL_MS = 60 * 60 * 1000
export const RECORD_VERSION = 2
// The only saves known to hold their own maker's changes and nobody else's. Whatever is not listed here, a new connector
// or a new writer included, leaves the answer at 'unconfirmed': a page's save (it carries what others did in the live
// room), a copy, an import, a library item, a shape from the shape library or the team's brand kit (someone else may
// have made what it brings), an undo or redo (it puts back what was there, whoever made it), a workshop, and an agent
// that passes on other people's work or words (synced cards, Slatebox Live, recipes, connectors, @Slatebox tasks).
const AGENT_VIA = new Set(['token', 'chat', 'session'])
const AGENT_SOURCES = new Set(['create', 'operations', 'settings'])
const ownWorkOnly = ({ userId, kind, source, via }) => (kind === 'agent' && typeof userId === 'string' && userId !== '' && AGENT_VIA.has(via) && AGENT_SOURCES.has(source))
  || (kind === 'system' && source === 'migration')
// Records made before RECORD_VERSION 2 (from this day) keep no expiry of the record before them.
// None of them can have expired before this day plus MIN_RETENTION_DAYS.
export const V1_FROM = Date.parse('2026-11-29T00:00:00Z')
export const FILES = Object.freeze({
  'slate.json': { type: 'application/json; charset=utf-8', label: 'Slate JSON' },
  'picture.png': { type: 'image/png', label: 'Picture (PNG)' },
  'report.pdf': { type: 'application/pdf', label: 'Report (PDF)' },
  'evidence.zip': { type: 'application/zip', label: 'Evidence bundle (ZIP)' },
})

export const WORDS = Object.freeze({
  signIn: 'Sign in to mark a version as reviewed.',
  person: 'A person signs off a version. An agent can read the records but not make one.',
  noAccess: 'Slate not found or unavailable.',
  notReviewer: 'Only people who can edit this slate, or people in its team, can mark it as reviewed.',
  noteNeeded: `Write a review note (at least ${NOTE_MIN} characters): what you checked and why it is right.`,
  changed: 'The slate changed since you opened the review. Look at it again, then mark it as reviewed.',
  tooLarge: 'This slate is too large to sign off (over 8 MB of notes).',
  badSource: 'A source is an https:// link.',
  notFound: 'There is no signed-off version with this id.',
  deleted: 'The slate was deleted. The record stays, so the hash can still be checked against a copy of the file.',
  mismatch: 'The stored version no longer matches its hash.',
  questionsLeftOut: `${QUESTIONS_LEFT_OUT} Reload the page, then sign off.`,
  ownChangeLogged: 'The save log says you changed this slate, so the record cannot also hold your statement that you made no changes. Sign off without it.',
  olderFiles: 'The files of an older version are for people who can edit this slate or are in its team.',
  notesHidden: "The files aren't offered here right now, because a board on this slate still hides some notes. Someone who can edit the slate can download them.",
  notSent: "This version isn't sent anywhere right now, because a board on its slate still hides some notes. Show them on the slate first, then send it.",
  editorsFile: 'The full file is available to people who can edit the slate.',
})

/**
 * How long records are kept: Slatebox Cloud 24 months; a self-hosted server
 * settings.attestations.retentionDays (SLATEBOX_REVIEW_RETENTION_DAYS): 730 or more, 0 for ever.
 * → a number of days, or null for ever.
 */
export function retentionDays({ cloud, settings }) {
  if (cloud) return MIN_RETENTION_DAYS
  const value = settings?.attestations?.retentionDays
  if (value === 0) return null
  if (!Number.isInteger(value)) return MIN_RETENTION_DAYS
  return Math.max(MIN_RETENTION_DAYS, value)
}

// A student who signed off, as someone outside the slate's team reads them: only what is listed here, so a field added to
// the reviewer later stays out until someone decides that it says nothing of who they are.
const STUDENT_SHOWN = ['ownChange', 'statement', 'notesHidden']
export const studentReviewer = (reviewer) => ({ name: 'A student', ...Object.fromEntries(STUDENT_SHOWN.filter((key) => reviewer[key] !== undefined).map((key) => [key, reviewer[key]])) })

// The fields a record's hash covers: what it says, nothing the store adds after.
export const HASHED_FIELDS = Object.freeze([
  '_id', 'slateId', 'shareId', 'seq', 'revision', 'canonicalVersion', 'contentHash', 'contentBytes',
  'reviewer', 'reviewedAt', 'note', 'sources', 'selfReview', 'changedBy', 'imported', 'previous',
])
// Records from RECORD_VERSION 2 also cover what the record shows and when it leaves: the slate's
// name, its team, its expiry and the expiry of the record before it, and whether the slate was
// public when it was signed off. Older records keep their own list, so they still check out.
export const HASHED_FIELDS_V2 = Object.freeze([
  ...HASHED_FIELDS, 'name', 'orgId', 'expiresAt', 'recordVersion', 'previousExpiresAt', 'publicAtSignOff',
])

// A course certificate (Slatebox Learn, server/learn/certificates.mjs) is a record of its own kind, on a chain per
// course: who earned it, the course version and its contentHash, the score, when it was issued and when it lapses.
export const HASHED_FIELDS_CERTIFICATE = Object.freeze([
  '_id', 'kind', 'recordVersion', 'chainId', 'seq', 'previous', 'orgId', 'learner', 'course', 'badge',
  'score', 'checks', 'steps', 'issuedAt', 'expiresAt', 'issuer', 'issuedBy', 'renews',
  // a certificate moved from a school account to its holder's own (learn/certificate-move.mjs): which one, and when.
  // Older records have neither, and missing fields are skipped, so they keep their hash.
  'movedFrom', 'movedAt',
])

export function recordHash(row) {
  const covered = {}
  const fields = row.kind === 'certificate' ? HASHED_FIELDS_CERTIFICATE : row.recordVersion === 2 ? HASHED_FIELDS_V2 : HASHED_FIELDS
  for (const key of fields) if (row[key] !== undefined && row[key] !== null) covered[key] = row[key]
  return sha256Hex(Buffer.from(canonicalJson(covered), 'utf8'))
}
export const chainOf = (previous, hash) => sha256Hex(Buffer.from(`${previous}${hash}`, 'utf8'))
// Only the links are left: nothing else may be in it (a row that still says anything is checked like any other).
const ERASED_FIELDS = new Set(['_id', 'kind', 'recordVersion', 'chainId', 'seq', 'previous', 'entryHash', 'chain', 'issueKey', 'erasedAt'])
export const isErased = (row) => row?.kind === 'erased' && typeof row.entryHash === 'string' && Object.keys(row).every((key) => ERASED_FIELDS.has(key))

const time = (value) => (value === null || value === undefined ? null : new Date(value).getTime())

/** Could the record before this one have expired by now (so this one may start the walk)? */
export function earlierCouldExpire(row, at) {
  // Certificates are never removed from their store (an erased one keeps its place): a chain of them starts at seq 1.
  if (row.kind === 'certificate' || row.kind === 'erased') return false
  if (row.recordVersion === 2) {
    const before = time(row.previousExpiresAt)
    return before !== null && before <= at
  }
  // A record from before RECORD_VERSION 2: the one before it was made on or after V1_FROM and kept
  // at least MIN_RETENTION_DAYS.
  return at >= V1_FROM + MIN_RETENTION_DAYS * DAY
}

/**
 * A slate's records in seq order, checked against their hashes and the chain. The oldest kept
 * anchors the walk: at seq 1 it must follow GENESIS; past seq 1 only when the record before it
 * could have expired. logged: the newest diagram.attested entry the activity log holds for the
 * slate ({ seq, chain, at }), when there is one: a record the log names must still be there with
 * the same chain.
 * → { ok, checked, headSeq, head, problem: null | { seq, kind: 'edited' | 'missing' | 'chain' | 'truncated' | 'rewritten' } }
 */
export function verifyRecords(rows, { now = Date.now(), logged = null } = {}) {
  let previous = null
  let lastSeq = null
  let checked = 0
  const bySeq = new Map()
  for (const row of rows) {
    const fail = (kind) => ({ ok: false, checked, headSeq: lastSeq, head: previous, problem: { seq: row.seq, kind } })
    if (lastSeq !== null && row.seq !== lastSeq + 1) return { ...fail('missing'), problem: { seq: lastSeq + 1, kind: 'missing' } }
    // an erased certificate (a deleted school account's, learn/certificates.mjs erase) keeps only its links: its content
    // is gone, so its hash cannot be read again, and it still has to sit exactly between the ones around it
    if (!isErased(row) && recordHash(row) !== row.entryHash) return fail('edited')
    if (lastSeq === null && row.seq !== 1 && !earlierCouldExpire(row, now)) return { ...fail('truncated'), problem: { seq: row.seq - 1, kind: 'truncated' } }
    const before = previous ?? (row.seq === 1 ? GENESIS : row.previous)
    if (row.previous !== before || chainOf(before, row.entryHash) !== row.chain) return fail('chain')
    previous = row.chain
    lastSeq = row.seq
    bySeq.set(row.seq, row)
    checked += 1
  }
  const done = { ok: true, checked, headSeq: lastSeq, head: previous, problem: null }
  const seq = Number.isInteger(logged?.seq) ? logged.seq : null
  if (seq === null) return done
  const fail = (kind, at) => ({ ...done, ok: false, problem: { seq: at, kind } })
  if (lastSeq === null || seq > lastSeq) {
    // The log names a record the store no longer has. It may have expired, but never before
    // MIN_RETENTION_DAYS after it was signed off.
    const at = time(logged.at)
    if (at === null || now < at + MIN_RETENTION_DAYS * DAY) return fail('truncated', (lastSeq ?? 0) + 1)
    return done
  }
  const row = bySeq.get(seq)
  if (row && typeof logged.chain === 'string' && row.chain !== logged.chain) return fail('rewritten', seq)
  return done
}

// Commit links a slate's notes already carry (a recipe's notes link to the commit they came from).
const COMMIT = /^https:\/\/[^\s/]+\/[^\s]+\/(commit|commits)\/([0-9a-f]{7,40})(?:[/?#][^\s]*)?$/i
export function sourcesOf(slate, given = []) {
  const out = []
  const seen = new Set()
  const add = (url, label, auto) => {
    if (typeof url !== 'string') return
    const text = url.trim()
    if (!/^https:\/\/[^\s]{3,500}$/.test(text)) {
      if (!auto) throw problem(400, 'invalid_request', WORDS.badSource, { details: { field: 'sources' } })
      return
    }
    if (seen.has(text) || out.length >= SOURCES_MAX) return
    seen.add(text)
    const commit = COMMIT.exec(text)
    out.push({ kind: commit ? 'commit' : 'link', url: text, ...(commit && { sha: commit[2].toLowerCase() }), ...(label && { label: String(label).trim().slice(0, 120) }) })
  }
  for (const source of given) add(typeof source === 'string' ? source : source?.url, typeof source === 'string' ? '' : source?.label, false)
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    const link = node?.options?.link
    const url = typeof link === 'string' ? link : link?.data || link?.url
    if (typeof url === 'string' && COMMIT.test(url.trim())) add(url, 'From a note', true)
  }
  return out
}

/**
 * deps:
 *   store                 store.mjs createAttestationStore
 *   resolveSlateForUser(shareId, userId, { inPage }) → { slate, canRead, canEdit } | null
 *   authorizeTokenForSlate(token, shareId, write) → { slate, authorized }
 *   loadUser(userId)      → { _id, orgId, isAnonymous, profile, emails } | null
 *   loadUsers(ids)        → [user]
 *   slateChangers(slateId, { after, upto }) → [{ _id: { userId, kind, source, via }, saves, first }] (store.mjs slateChangersFrom)
 *   lastAttested({ shareId, orgId }) → the newest diagram.attested entry the activity log holds for
 *                         the slate, as { seq, chain, at }, or null
 *   findSlate(shareId)    → the stored slate (any reader: the public verifier's "is it public")
 *   questionsDrawn(slateId) → { note id: seal } | null: the questions from phones this server drew on it (rooms/drawn-questions.mjs)
 *   record(entry)         audit.record
 *   render(slate, footer) → { png, width, height, leftOut? }
 *   pdf(record, picture)  → Buffer
 *   zip(entries, { at })  → Buffer
 *   newId()  now()  origin()  retention() (days or null)  signingKey() → Buffer
 */
export function createAttestations(deps) {
  const now = () => (deps.now ? deps.now() : Date.now())
  const verifyUrl = (id) => new URL(`/verify/${id}`, deps.origin()).href

  // inPage: a page asks, so the link of the slate's project counts too. words: what is not found, where it was not asked for by the slate.
  async function readable(principal, shareId, { inPage = false, words = WORDS.noAccess } = {}) {
    if (principal?.kind === 'agent') {
      const { slate, authorized } = await deps.authorizeTokenForSlate(tokenLike(principal), shareId, false)
      if (!authorized || !slate) throw problem(404, 'not_found', words)
      // The token reads as its person: the files of older versions when the person may edit the slate.
      const own = await deps.resolveSlateForUser(shareId, principal.userId)
      return { slate, canRead: true, canEdit: own?.canEdit === true }
    }
    if (!principal?.userId) throw problem(404, 'not_found', words)
    const access = await deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })
    if (!access?.canRead || !access.slate) throw problem(404, 'not_found', words)
    return access
  }

  // Download addresses: signed for an hour, so a browser (and a link in an email) can fetch the
  // files without a session. sig = HMAC(key, id|file|expires|for[|page]). for: the account that asked,
  // whose access is asked again at the download; empty on a public record, which anyone may open.
  // page: the address was given to a page, so the download asks as that page would.
  function sign(id, file, expires, by, page) {
    return createHmac('sha256', deps.signingKey()).update(`${id}|${file}|${expires}|${by}${page ? '|page' : ''}`).digest('base64url')
  }
  function downloads(id, by, page, files = Object.keys(FILES)) {
    const expires = now() + DOWNLOAD_TTL_MS
    const out = {}
    for (const file of files) out[file] = new URL(`/attestations/${id}/${file}?expires=${expires}${by ? `&for=${encodeURIComponent(by)}` : ''}${page ? '&page=1' : ''}&sig=${sign(id, file, expires, by, page)}`, deps.origin()).href
    return { ...out, expiresAt: new Date(expires).toISOString() }
  }
  function checkSignature(id, file, expires, sig, by = '', page = false) {
    if (!ID_PATTERN.test(id) || !Object.hasOwn(FILES, file)) return false
    const at = Number(expires)
    if (!Number.isInteger(at) || at < now() || at > now() + DOWNLOAD_TTL_MS + 60_000) return false
    const want = Buffer.from(sign(id, file, at, by, page))
    const got = Buffer.from(String(sig || ''))
    return want.length === got.length && timingSafeEqual(want, got)
  }

  /**
   * The rows as this person may see them; the stored rows stay as they are (their hashes cover the names). The slate's
   * owner and its team see them whole. Anyone else sees who signed off, for that is what the record is for, but of the
   * people who changed the slate only how many there were (changedByCount), and never a student's name; what the record says
   * of the reviewer's own changes, and their statement, stay.
   */
  async function shownRows(rows, userId, slate = null) {
    if (!rows.length) return rows
    const [reader, found] = await Promise.all([userId ? deps.loadUser(userId) : null, slate ?? deps.findSlate(rows[0].shareId)])
    if (inSlateTeam(reader, found ?? rows[0])) return rows
    const signers = [...new Set(rows.map((row) => row.reviewer?.userId).filter(Boolean))]
    const accounts = new Map((signers.length ? await deps.loadUsers(signers) : []).map((user) => [user._id, user]))
    // The record itself says that a student signed it off (byStudent: kept at the sign-off, and set on every record of theirs
    // before a student's account is deleted: roster/student-marks.mjs). Without it, an account that is gone says nothing of
    // itself, and its slate may still say that a student touched it.
    const student = ({ byStudent, reviewer: { userId: id } }) => byStudent === true || (accounts.has(id) ? isStudentAccount(accounts.get(id)) : found?.studentTouched === true)
    return rows.map(({ changedBy, ...row }) => ({
      ...row,
      ...(row.reviewer && { reviewer: student(row) ? studentReviewer(row.reviewer) : row.reviewer }),
      changedByCount: (changedBy || []).length,
    }))
  }

  /**
   * What a record (as shownRows gives it) shows. full: for someone who can open the slate (the note, the sources, the
   * name). files: the signed download addresses, for someone who may have this version's files;
   * by: that person's account ('' on a public record). exact: they may have slate.json too (mayHaveExact).
   * page: they asked in a page.
   */
  function view(row, { full = false, chain = null, files = false, waits = false, by = '', exact = true, page = false } = {}) {
    const base = {
      attestationId: row._id,
      contentHash: row.contentHash,
      algorithm: 'sha256',
      canonicalVersion: row.canonicalVersion,
      ...(leftOutBy(row) && { leftOut: { questions: row.leftOut.ids.length } }),
      reviewer: { name: row.reviewer?.name || 'Someone' },
      reviewedAt: new Date(row.reviewedAt).toISOString(),
      seq: row.seq,
      revision: row.revision,
      selfReview: Boolean(row.selfReview),
      ...(row.reviewer?.ownChange && { ownChange: row.reviewer.ownChange }),
      ...(row.reviewer?.statement && { statement: row.reviewer.statement }),
      ...(typeof row.reviewer?.notesHidden === 'boolean' && { notesHidden: row.reviewer.notesHidden }),
      entryHash: row.entryHash,
      chain: row.chain,
      previous: row.previous,
      slateDeleted: Boolean(row.slateDeleted),
      verifyUrl: verifyUrl(row._id),
      expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
      ...(chain && { chainOk: chain.ok }),
    }
    if (!full) return base
    return {
      ...base,
      shareId: row.shareId,
      name: row.name || 'Untitled slate',
      note: row.note,
      sources: row.sources || [],
      ...(Number.isInteger(row.changedByCount) ? { changedByCount: row.changedByCount }
        : { changedBy: (row.changedBy || []).map((p) => ({ name: p.name, ...(p.agent && { agent: true }) })) }),
      ...(row.imported && { imported: row.imported }),
      contentBytes: row.contentBytes,
      ...(files && !row.slateDeleted && { downloads: downloads(row._id, by, page, Object.keys(FILES).filter((file) => exact || file !== 'slate.json')) }),
      // (why there are none, only where there would be some)
      ...(waits && !row.slateDeleted && { filesNote: WORDS.notesHidden }),
    }
  }

  // The chain of a slate's records, checked against the newest sign-off the activity log holds.
  async function chainFor({ slateId, shareId, orgId }, rows = null) {
    const all = rows ?? await deps.store.allForSlate(slateId)
    const logged = deps.lastAttested ? await deps.lastAttested({ shareId, orgId: orgId ?? null }) : null
    return verifyRecords(all, { now: now(), logged })
  }

  // A signed version's bytes are what its hash proves: they are never changed. Of some versions the exact file goes to who
  // may edit the slate and who signed the version off. Anyone else has every other file, and a bundle whose README says
  // that slate.json is not in it: never a changed file in its place.
  // Every version says when it is signed off whether its exact file is for everyone who has its files (exactForAll), so a
  // list needs none of their content.
  function saysMore(row) {
    if (typeof row.content !== 'string') return false
    try { return saysMakersWords(JSON.parse(row.content).slate?.options) } catch { return true }
  }
  const mayHaveExact = (row, { canEdit = false, userId = null } = {}) =>
    canEdit === true || Boolean(userId && row.reviewer?.userId === userId) || !saysMore(row)

  // People who may have the files of any version: who can edit the slate, or is in its team.
  async function mayHaveAllFiles(principal, access) {
    if (access.canEdit) return true
    if (!principal?.userId || !access.slate?.orgId) return false
    const user = await deps.loadUser(principal.userId)
    return Boolean(user && !user.isAnonymous && user.orgId && user.orgId === access.slate.orgId)
  }

  // The files are the slate whole. While a board hides notes from this reader, they are for whoever may edit it
  // (deps.heldBack), in the app's page as everywhere: a page shows such a note to nobody who only reads, and a file would.
  // Signing a version off does not open its files by itself: anyone in the team who can read the slate may sign (sawItAll).
  const heldBack = async (access) => !access.canEdit && await deps.heldBack(access.slate)
  // Whoever signed a version off while nothing was hidden from them has seen all of it: its files stay theirs when a board is
  // cleared later. Only a record that says so counts: an older one does not know.
  const sawItAll = (userId, row) => Boolean(userId) && row.reviewer?.userId === userId && row.reviewer.notesHidden === false

  // Someone who can open the slate may have this version's files when they may have every
  // version's, or when the version is the slate as it is now.
  // → { files } or, where only a board that hides notes now stands in between, { waits } (view says so: WORDS.notesHidden)
  async function filesFor(principal, access, row) {
    const may = await mayHaveAllFiles(principal, access) || signedAsIs(access.slate)(row)
    const waits = may && !sawItAll(principal?.userId, row) && await heldBack(access)
    return { files: may && !waits, waits }
  }

  // A slate that is public now and was public when it was signed off: anyone reads all of its record.
  const isPublicRecord = async (row) => row.publicAtSignOff === true && (await deps.findSlate(row.shareId))?.options?.isPublic === true

  function checkContent(row) {
    if (row.slateDeleted || !row.content) throw problem(410, 'gone', WORDS.deleted)
    if (sha256Hex(Buffer.from(row.content, 'utf8')) !== row.contentHash) throw problem(409, 'content_mismatch', WORDS.mismatch)
  }

  // A slate's place in a trail (options.up, options.level), as a record keeps it beside its content: the address above is
  // left out of the canonical JSON. A record from before this has it in its sealed content.
  const placeOf = ({ options: { up = null, level = null } = {} }) => (up || level ? sha256Hex(Buffer.from(canonicalJson([up, level]), 'utf8')) : '')
  const placedInTrail = async (slate, previous) => Boolean(placeOf(slate) || (previous && (typeof previous.placeHash === 'string' ? previous.placeHash : await deps.store.sealedWithPlace(previous._id))))
  // Nothing at all differs from what that record signed off, its place included.
  const asSignedOff = (slate, previous) => CANONICAL_VERSIONS.includes(previous?.canonicalVersion) && (typeof previous.placeHash === 'string'
    ? previous.contentHash === canonicalSlate(slate, { leave: leftOutBy(previous) }).hash && previous.placeHash === placeOf(slate)
    : previous.contentHash === canonicalSlate(slate, { makersWords: true }).hash)

  // Who saved the slate since its last sign-off (the save core's event log), and whether this person
  // changed it. deps.slateChangers answers who saved in the range, as what and through which writer,
  // and how many saves they made: every save counts, however many.
  //
  // ownChange, about the person who signs off:
  //   'yes'          the log names them (or their agent), whatever the kind of save;
  //   'unconfirmed'  the answer unless 'no' is earned;
  //   'no'           earned: every revision since the last sign-off has its row, and every one of those
  //                  rows is of a listed kind (ownWorkOnly); or nothing changed. On a first sign-off,
  //                  revision 1 is also the slate's creation from nothing. Never for a slate that has a
  //                  place in a trail, or had one at its last sign-off: the place stands with the
  //                  record (placeOf), and is written past the log.
  async function changersSince(slate, previous, userId) {
    const after = previous?.revision ?? 0
    const upto = slate.revision ?? Number.MAX_SAFE_INTEGER
    const people = new Map()
    let guests = false
    let earned = 0 // revisions with a row of a listed kind
    let created = false
    for (const { _id, saves, first } of await deps.slateChangers(slate._id, { after, upto })) {
      const { userId: id, kind, source } = _id ?? {}
      if (ownWorkOnly(_id ?? {})) earned += saves ?? 0
      if (source === 'create' && first === 1) created = true
      if (typeof id === 'string' && id) {
        const how = people.get(id) ?? { agent: false, person: false }
        people.set(id, { agent: how.agent || kind === 'agent', person: how.person || kind !== 'agent' })
      } else if (kind === 'guest') guests = true
    }
    // The log holds one row per revision, so a lost row leaves one unearned.
    const unchanged = upto === after && asSignedOff(slate, previous)
    const allEarned = upto > after && earned === upto - after && Boolean(previous || created)
    let ownChange = 'unconfirmed'
    if (people.has(userId)) ownChange = 'yes'
    else if (unchanged || (allEarned && !(await placedInTrail(slate, previous)))) ownChange = 'no'
    return { people, guests, ownChange }
  }

  // Those people, named as the library names authors (never by their email address).
  async function namesOf({ people, guests }) {
    const users = people.size ? await deps.loadUsers([...people.keys()]) : []
    const byId = new Map(users.map((u) => [u._id, u]))
    const named = [...people].map(([userId, how]) => ({ userId, name: authorNameOf(byId.get(userId)), ...(how.agent && !how.person && { agent: true }) }))
    return [...(guests ? [{ userId: null, name: 'A guest' }] : []), ...named].slice(0, 50)
  }

  // The notes a sign-off leaves out of this slate: what this server drew of people's questions, as it drew them. The key is
  // the same each time the slate is read, so the hash a page read is the one it signs; the record keeps it, for a key may change.
  async function leaveOf(slate) {
    const ids = [...ownQuestions(slate, deps.questionsDrawn ? await deps.questionsDrawn(slate._id) : null)].sort()
    return ids.length ? { ids, key: createHmac('sha256', deps.signingKey()).update(`left out|${slate._id}`).digest('hex') } : null
  }

  async function attest(principal, input, { inPage = false } = {}) {
    if (!principal?.userId) throw problem(401, 'unauthorized', WORDS.signIn)
    if (principal.kind !== 'person') throw problem(403, 'forbidden', WORDS.person)
    const user = await deps.loadUser(principal.userId)
    if (!user || user.isAnonymous) throw problem(403, 'registration_required', WORDS.signIn)
    const access = await deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: inPage === true })
    if (!access?.canRead || !access.slate) throw problem(404, 'not_found', WORDS.noAccess)
    const { slate } = access
    const inTeam = Boolean(slate.orgId && user.orgId && slate.orgId === user.orgId)
    if (!access.canEdit && !inTeam) throw problem(403, 'forbidden', WORDS.notReviewer)
    const note = String(input.note ?? '').replace(/\r\n?/g, '\n').trim()
    if (note.length < NOTE_MIN) throw problem(400, 'invalid_request', WORDS.noteNeeded, { details: { field: 'note' } })
    if (note.length > NOTE_MAX) throw problem(400, 'invalid_request', `A review note is at most ${NOTE_MAX} characters.`, { details: { field: 'note' } })
    const leave = await leaveOf(slate)
    const canonical = canonicalSlate(slate, { leave })
    if (input.expectedHash && input.expectedHash !== canonical.hash) {
      // (the page read the hash its newest record has, while the slate is still that version: list)
      const latest = await deps.store.lastForSlate(slate._id)
      if (latest?.contentHash !== input.expectedHash || !signedAsIs(slate)(latest)) throw problem(409, 'slate_changed', WORDS.changed)
    }
    // Said before it is signed, never after: a page or a chat card that did not say so is told here.
    if (leave && input.withoutQuestions !== true) throw problem(409, 'questions_left_out', WORDS.questionsLeftOut)
    if (canonical.bytes > CONTENT_MAX_BYTES) throw problem(413, 'payload_too_large', WORDS.tooLarge)
    const sources = sourcesOf(slate, input.sources || [])
    // Whether a board hides notes from this person as they sign, by the slate that is frozen here. In doubt they were hidden.
    const notesHidden = await heldBack(access).catch(() => true)
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const last = await deps.store.lastForSlate(slate._id)
      const since = await changersSince(slate, last, user._id)
      const { ownChange } = since
      if (input.noChanges && ownChange === 'yes') throw problem(409, 'own_change_logged', WORDS.ownChangeLogged)
      // offered only where the log cannot say; beside our own 'no' it would add nothing
      const stated = input.noChanges && ownChange === 'unconfirmed'
      const seq = (last?.seq ?? 0) + 1
      const at = new Date(now())
      const days = deps.retention()
      // Expiry never goes down along the chain (retention changed on a self-hosted server): a newer
      // record never leaves before an older one, so the chain never loses a record in its middle.
      const forever = days === null || Boolean(last && !last.expiresAt)
      const expiresAt = forever ? null : new Date(Math.max(at.getTime() + days * DAY, time(last?.expiresAt) ?? 0))
      const row = {
        recordVersion: RECORD_VERSION,
        _id: deps.newId(),
        slateId: slate._id,
        shareId: slate.shareId,
        ...(slate.orgId && { orgId: slate.orgId }),
        seq,
        revision: slate.revision ?? 0,
        canonicalVersion: canonical.version,
        contentHash: canonical.hash,
        contentBytes: canonical.bytes,
        // which notes, to read the slate as this record has it; the signed content says how many and seals them
        ...(leave && { leftOut: leave }),
        // Never an email address: the record's public page shows this name. ownChange (changersSince) and
        // the reviewer's own statement stand here, so the record's hash covers them, also on a server
        // that does not know them yet. The statement is theirs: it never changes ownChange. notesHidden stands here for the same reason.
        reviewer: { userId: user._id, name: authorNameOf(user), ownChange, notesHidden, ...(stated && { statement: noChangesStatement(seq) }) },
        reviewedAt: at,
        note,
        sources,
        selfReview: ownChange === 'yes',
        changedBy: await namesOf(since),
        // (never what a team export's file said of it: team-export/fields.mjs)
        ...(slate.importedFrom && !slate.importedFrom.fromArchive && !slate.teamImportId && { imported: { format: slate.importedFrom.format, fileName: slate.importedFrom.fileName, fileSha256: slate.importedFrom.sha256, ...(slate.importedFrom.sourceUrl && { sourceUrl: slate.importedFrom.sourceUrl }) } }),
        previous: last?.chain ?? GENESIS,
        ...(last && { previousExpiresAt: last.expiresAt ? new Date(last.expiresAt) : null }),
        publicAtSignOff: slate.options?.isPublic === true,
        // read after the account is gone (shownRows); outside the hash, as roster/student-marks.mjs sets it on older records
        ...(isStudentAccount(user) && { byStudent: true }),
        placeHash: placeOf(slate), // likewise (changersSince)
        name: slate.options?.name || 'Untitled slate',
        content: canonical.text,
        exactForAll: true, // (canonicalSlate leaves out what a reader is not sent)
        ...(expiresAt && { expiresAt }),
      }
      row.entryHash = recordHash(row)
      row.chain = chainOf(row.previous, row.entryHash)
      const inserted = await deps.store.insert(row)
      if (!inserted) continue // another sign-off took this seq: read the head again
      await deps.record({
        action: 'diagram.attested',
        target: { type: 'slate', id: slate.shareId, name: row.name },
        slateId: slate.shareId,
        ...(slate.orgId && { orgId: slate.orgId }),
        details: { attestationId: row._id, hash: row.contentHash, revision: row.revision, selfReview: row.selfReview, ownChange, ...(row.reviewer.statement && { statedNoChanges: true }), seq: row.seq, chain: row.chain },
      })
      const [shown] = await shownRows([row], principal.userId, slate)
      return { ok: true, attestation: view(shown, { full: true, files: !notesHidden, waits: notesHidden, by: principal.userId, page: inPage === true }) }
    }
    throw problem(409, 'slate_changed', 'Someone else signed off this slate at the same moment. Try again.')
  }

  async function list(principal, input, { inPage = false } = {}) {
    const access = await readable(principal, input.shareId, { inPage })
    const { slate } = access
    const rows = await deps.store.allForSlate(slate._id)
    const chain = await chainFor({ slateId: slate._id, shareId: slate.shareId, orgId: slate.orgId }, rows)
    // (a slate that did not change is still the version an older record holds)
    const asIs = signedAsIs(slate)
    const leave = await leaveOf(slate)
    const limit = Math.min(100, Math.max(1, input.limit ?? 50))
    const latest = rows.at(-1)
    // the hash its newest version has, while the slate is still that version
    const contentHash = latest && asIs(latest) ? latest.contentHash : canonicalSlate(slate, { leave }).hash
    const held = await heldBack(access)
    const allFiles = await mayHaveAllFiles(principal, access)
    const canEdit = access.canEdit === true
    const newest = rows.slice(-limit).reverse()
    const named = await shownRows(newest, principal.userId, slate)
    const shown = []
    let room = LIST_READS_BYTES
    for (const [i, row] of newest.entries()) {
      const may = allFiles || asIs(row)
      const waits = may && held && !sawItAll(principal?.userId, row)
      const files = may && !waits
      let exact = canEdit || row.exactForAll === true || Boolean(principal.userId && row.reviewer?.userId === principal.userId)
      // the list is read without content: a version from before exactForAll is looked at for someone who may not have all of
      // it, the newest first and up to LIST_READS_BYTES of them; past that its own page offers the exact file (get)
      if (files && !exact && !row.slateDeleted && row.contentBytes <= room) {
        room -= row.contentBytes
        exact = mayHaveExact({ ...row, content: (await deps.store.contentOf(row._id)) ?? null })
      }
      shown.push(view(named[i], { full: true, files, waits, by: principal.userId, exact, page: inPage === true }))
    }
    // What a sign-off by this person would say about their own changes (Mark as reviewed offers their statement by it).
    const mine = principal?.kind === 'person' && principal.userId ? await changersSince(slate, latest, principal.userId) : null
    // Whoever may sign it (attest) reads here that a board still hides notes: Mark as reviewed says so before they do.
    const hidesNotes = Boolean(mine) && allFiles && (held || waitingNotes(slate).size > 0)
    return {
      shareId: slate.shareId,
      current: { revision: slate.revision ?? 0, contentHash, canonicalVersion: leave ? WITHOUT_QUESTIONS : CANONICAL_VERSION, ...(leave && { leftOut: { questions: leave.ids.length } }), reviewed: Boolean(latest && latest.contentHash === contentHash), ...(mine && { ownChange: mine.ownChange, statement: noChangesStatement((latest?.seq ?? 0) + 1) }), ...(hidesNotes && { hidesNotes }) },
      chain: { ok: chain.ok, checked: chain.checked, problem: chain.problem },
      keptDays: deps.retention(),
      attestations: shown,
    }
  }

  // The record by its id: the public part for anyone; all of it for someone who can open the
  // slate, and for anyone when the slate is public now and was public when it was signed off.
  async function get(principal, input, { inPage = false } = {}) {
    if (!ID_PATTERN.test(input.attestationId || '')) throw problem(404, 'not_found', WORDS.notFound)
    const row = await deps.store.byId(input.attestationId)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    const chain = await chainFor(row)
    let full = false
    let files = false
    let waits = false
    let by = ''
    let who = {}
    if (!row.slateDeleted) {
      if (principal?.userId || principal?.kind === 'agent') {
        try {
          const access = await readable(principal, row.shareId, { inPage })
          full = true
          const may = await filesFor(principal, access, row)
          files = may.files
          waits = may.waits
          by = principal.userId
          who = { canEdit: access.canEdit === true, userId: principal.userId }
        } catch {
          full = false
        }
      }
      if (!full && await isPublicRecord(row)) {
        full = true
        waits = await heldBack({ slate: { shareId: row.shareId } })
        files = !waits
      }
    }
    // by: only someone who can open the slate is read as themselves
    const [shown] = await shownRows([row], by)
    return { ...view(shown, { full, chain, files, waits, by, exact: mayHaveExact(row, who), page: Boolean(by) && inPage === true }), access: full ? 'full' : 'public' }
  }

  // A version's file as this person may have it: the frozen slate is the same for everyone. exact: they may have slate.json too.
  async function fileBytes(stored, file, userId, { exact }) {
    checkContent(stored)
    if (file === 'slate.json' && !exact) throw problem(403, 'forbidden', WORDS.editorsFile)
    const [row] = await shownRows([stored], userId)
    if (file === 'slate.json') return Buffer.from(row.content, 'utf8')
    const doc = JSON.parse(row.content)
    const footer = `Signed off by ${row.reviewer?.name || 'Someone'} on ${new Date(row.reviewedAt).toISOString().slice(0, 10)} · SHA-256 ${row.contentHash.slice(0, 16)}… · ${verifyUrl(row._id)}`
    const picture = await deps.render(doc.slate, footer)
    if (file === 'picture.png') return picture.png
    const record = view(row, { full: true })
    const pdf = await deps.pdf(record, picture)
    if (file === 'report.pdf') return pdf
    const earlier = (await deps.store.allForSlate(row.slateId)).filter((r) => r.seq <= row.seq)
    const history = (await shownRows(earlier, userId)).map((r) => view(r, { full: true }))
    const readme = [
      `Signed-off version of "${record.name}"`,
      '',
      `Signed off by ${record.reviewer.name} on ${record.reviewedAt}.`,
      `SHA-256 of slate.json: ${record.contentHash}`,
      `Check it: ${record.verifyUrl}`,
      ...ownChangeLines(record),
      ...[hiddenFromSigner(record)].filter(Boolean),
      ...[questionsNotice(record)].filter(Boolean),
      '',
      ...(exact ? [] : [`slate.json is not in this copy. ${WORDS.editorsFile}`, 'Every other file is complete.', '']),
      'Files:',
      '  report.pdf           the record and the picture, drawn by the Slatebox server from slate.json',
      ...(exact ? ['  slate.json           the signed-off version (canonical JSON; its SHA-256 is the hash above)'] : []),
      '  picture.png          the picture alone',
      ...(picture.photosLeftOut ? ['                       (its photos together are too large to draw: they are left out of it, and are in slate.json)'] : []),
      '  record.json          this sign-off, with its place in the slate\'s chain of sign-offs',
      '  review-history.json  every sign-off of this slate up to this one',
      '',
      ...(exact
        ? ['To check: run  shasum -a 256 slate.json  (or sha256sum) and compare the result with the hash,', 'or drop slate.json on the page at the address above.']
        : ['To check: open the address above. It shows this hash, who signed off, and whether the chain of sign-offs is',
          'unbroken. Someone who has slate.json can check it there too.']),
      '',
    ].join('\n')
    return deps.zip([
      { name: 'README.txt', data: readme },
      { name: 'report.pdf', data: pdf },
      ...(exact ? [{ name: 'slate.json', data: row.content }] : []),
      { name: 'picture.png', data: picture.png },
      { name: 'record.json', data: JSON.stringify(record, null, 2) },
      { name: 'review-history.json', data: JSON.stringify(history, null, 2) },
    ], { at: new Date(row.reviewedAt) })
  }

  /** A download a signed address asks for. → { bytes, type, fileName } or throws. */
  async function download(id, file, { expires, sig, for: by = '', page = '' }) {
    if (typeof by !== 'string' || !checkSignature(id, file, expires, sig, by, page === '1')) throw problem(403, 'forbidden', 'This download address has expired. Open the version again for a new one.')
    const row = await deps.store.byId(id)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    let exact = false
    const user = by ? await deps.loadUser(by) : null
    if (!row.slateDeleted && !await isPublicRecord(row)) {
      if (!user || user.isDisabled === true) throw problem(404, 'not_found', WORDS.noAccess)
      ;({ exact } = await rowWithFiles({ kind: 'person', userId: by }, id, { inPage: page === '1' }))
    } else {
      // a public record anyone may open: an editor, and its signer, have the exact file by their own account's address
      const own = user && user.isDisabled !== true ? await deps.resolveSlateForUser(row.shareId, by, { inPage: page === '1' }).catch(() => null) : null
      exact = mayHaveExact(row, { canEdit: own?.canEdit === true, userId: own?.canRead ? by : null })
      // (an address made before the board hid them opens nothing more than one asked for now)
      if (!row.slateDeleted && !sawItAll(own?.canRead ? by : null, row) && await heldBack({ canEdit: own?.canEdit === true, slate: { shareId: row.shareId } })) throw problem(403, 'notes_hidden', WORDS.notesHidden)
    }
    return { bytes: await fileBytes(row, file, by, { exact }), type: FILES[file].type, fileName: fileName(row, file) }
  }

  function fileName(row, file) {
    const base = String(row.name || 'slate').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'slate'
    const day = new Date(row.reviewedAt).toISOString().slice(0, 10)
    const [stem, ext] = file.split('.')
    return `${base}-signed-off-${day}-${stem}.${ext}`
  }

  // A version's frozen files, for someone who may have them (filesFor). → { row, exact }: slate.json as well
  async function rowWithFiles(principal, attestationId, { inPage = false } = {}) {
    if (!ID_PATTERN.test(attestationId || '')) throw problem(404, 'not_found', WORDS.notFound)
    const row = await deps.store.byId(attestationId)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    const access = await readable(principal, row.shareId, { inPage, words: WORDS.notFound })
    const { files, waits } = await filesFor(principal, access, row)
    if (waits) throw problem(403, 'notes_hidden', WORDS.notesHidden)
    if (!files) throw problem(403, 'forbidden', WORDS.olderFiles)
    return { row, exact: mayHaveExact(row, { canEdit: access.canEdit === true, userId: principal.userId }) }
  }

  // What another service is sent is read by people who may not edit the slate, whoever sends it: while a board hides notes
  // from its readers nothing of it goes there, and whoever sends it is told why.
  async function mayBeSent(row) {
    if (await heldBack({ slate: { shareId: row.shareId } })) throw problem(403, 'notes_hidden', WORDS.notSent)
  }

  /**
   * The evidence bundle as a file another service uploads (an evidence connector): the zip of the
   * record, for someone who may have the version's files. What it is sent to is read by people who may not edit the
   * slate, whoever sends it: slate.json is in it only when it says nothing more than the slate shows (saysMore), and
   * nothing is sent while a board hides notes (mayBeSent).
   * → { fileName, mimeType, bytes, description, effectiveAt }
   */
  async function bundleFor(principal, attestationId) {
    const { row: stored } = await rowWithFiles(principal, attestationId)
    await mayBeSent(stored)
    const bytes = await fileBytes(stored, 'evidence.zip', principal.userId, { exact: !saysMore(stored) })
    const [row] = await shownRows([stored], principal.userId)
    return {
      fileName: fileName(row, 'evidence.zip'),
      mimeType: 'application/zip',
      bytes,
      description: `"${row.name || 'Untitled slate'}" signed off by ${row.reviewer?.name || 'Someone'} on ${new Date(row.reviewedAt).toISOString().slice(0, 10)}. SHA-256 ${row.contentHash}. Check it at ${verifyUrl(row._id)}`,
      effectiveAt: new Date(row.reviewedAt).toISOString(),
    }
  }

  /**
   * The evidence a connector sends (server/evidence/bundles.mjs registerEvidenceBundles): the first
   * file in accept this version has: its PDF report, or the evidence bundle zip. null when there is
   * no such version or this person may not have its files (evidenceBundleFor answers not found).
   * A stored version that no longer matches its hash is refused as such, and so is one whose slate hides notes from its
   * readers now (mayBeSent). slate.json in the zip: as in bundleFor.
   * → { fileName, mimeType, bytes, description, effectiveAt, shareId } | null
   */
  async function evidenceFor(principal, attestationId, { accept = [] } = {}) {
    const wanted = accept.find((type) => type === 'application/pdf' || type === 'application/zip')
    if (!wanted) return null
    let stored
    try {
      ;({ row: stored } = await rowWithFiles(principal, attestationId))
    } catch (error) {
      if (error?.status === 404 || error?.status === 403) return null
      throw error
    }
    await mayBeSent(stored)
    const file = wanted === 'application/pdf' ? 'report.pdf' : 'evidence.zip'
    const bytes = await fileBytes(stored, file, principal.userId, { exact: !saysMore(stored) })
    const [row] = await shownRows([stored], principal.userId)
    return {
      fileName: fileName(row, file),
      mimeType: wanted,
      bytes,
      description: `"${row.name || 'Untitled slate'}" signed off by ${row.reviewer?.name || 'Someone'} on ${new Date(row.reviewedAt).toISOString().slice(0, 10)}. SHA-256 ${row.contentHash}. Check it at ${verifyUrl(row._id)}`,
      effectiveAt: new Date(row.reviewedAt).toISOString(),
      shareId: row.shareId,
    }
  }

  /** The frozen JSON of a version, for someone who may have its files (Versions › Restore). */
  async function content(principal, attestationId, { inPage = false } = {}) {
    return (await contentFor(principal, attestationId, { inPage })).json
  }

  /** content(), with the slate it belongs to: { json, shareId } (Versions › Restore). */
  async function contentFor(principal, attestationId, { inPage = false } = {}) {
    const { row, exact } = await rowWithFiles(principal, attestationId, { inPage })
    if (!exact) throw problem(403, 'forbidden', WORDS.editorsFile)
    checkContent(row)
    return { json: row.content, shareId: row.shareId, contentHash: row.contentHash }
  }

  return { attest, list, get, download, bundleFor, evidenceFor, content, contentFor, view, verifyUrl, checkSignature, fileName, chainFor }
}

export const fileSha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
