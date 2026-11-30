// Signed-off diagram versions: "Mark as reviewed" freezes the slate as it is saved now, records
// who signed it off, when, their note, the sources it came from and the SHA-256 of its canonical
// JSON, and keeps that record (with the frozen JSON) for at least 24 months. Free on every plan.
// Pure, with the stores and lookups passed in (meteor.js passes the real ones; the tests fakes).
//
// Each record is chained to the slate's record before it: entryHash = sha256 of its canonical
// fields, chain = sha256(previous chain ‖ entryHash). An edited record no longer matches its
// entryHash; a removed one leaves a seq missing. The activity log keeps a diagram.attested entry
// as well (the team's hash-chained log), with the record's id and hash.
//
// Who may sign off: a signed-in person (never a guest, never an agent's token: the record is a
// person's review) who can edit the slate, or who can open it and is in the slate's team (a
// reviewer with view access). Who may read the records: anyone who can open the slate; anyone
// with a record's link reads its public part (hash, reviewer, date) on /verify/<id>.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { problem } from '../actions/errors.mjs'
import { canonicalJson, canonicalSlate, CANONICAL_VERSION, sha256Hex } from './canonical.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'

export const GENESIS = '0'.repeat(64)
export const DAY = 86_400_000
export const MIN_RETENTION_DAYS = 730
export const ID_PATTERN = /^[A-Za-z0-9]{17,40}$/
export const NOTE_MIN = 3
export const NOTE_MAX = 4000
export const SOURCES_MAX = 20
export const CONTENT_MAX_BYTES = 8 * 1024 * 1024
export const DOWNLOAD_TTL_MS = 60 * 60 * 1000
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

// The fields a record's hash covers: what it says, nothing the store adds after.
export const HASHED_FIELDS = Object.freeze([
  '_id', 'slateId', 'shareId', 'seq', 'revision', 'canonicalVersion', 'contentHash', 'contentBytes',
  'reviewer', 'reviewedAt', 'note', 'sources', 'selfReview', 'changedBy', 'imported', 'previous',
])

export function recordHash(row) {
  const covered = {}
  for (const key of HASHED_FIELDS) if (row[key] !== undefined && row[key] !== null) covered[key] = row[key]
  return sha256Hex(Buffer.from(canonicalJson(covered), 'utf8'))
}
export const chainOf = (previous, hash) => sha256Hex(Buffer.from(`${previous}${hash}`, 'utf8'))

/**
 * A slate's records in seq order, checked against their hashes and the chain. The oldest kept
 * anchors the walk (older ones expired): at seq 1 it must follow GENESIS.
 * → { ok, checked, headSeq, head, problem: null | { seq, kind: 'edited' | 'missing' | 'chain' } }
 */
export function verifyRecords(rows) {
  let previous = null
  let lastSeq = null
  let checked = 0
  for (const row of rows) {
    const fail = (kind) => ({ ok: false, checked, headSeq: lastSeq, head: previous, problem: { seq: row.seq, kind } })
    if (lastSeq !== null && row.seq !== lastSeq + 1) return { ...fail('missing'), problem: { seq: lastSeq + 1, kind: 'missing' } }
    if (recordHash(row) !== row.entryHash) return fail('edited')
    const before = previous ?? (row.seq === 1 ? GENESIS : row.previous)
    if (row.previous !== before || chainOf(before, row.entryHash) !== row.chain) return fail('chain')
    previous = row.chain
    lastSeq = row.seq
    checked += 1
  }
  return { ok: true, checked, headSeq: lastSeq, head: previous, problem: null }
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
 *   resolveSlateForUser(shareId, userId) → { slate, canRead, canEdit } | null
 *   authorizeTokenForSlate(token, shareId, write) → { slate, authorized }
 *   loadUser(userId)      → { _id, orgId, isAnonymous, profile, emails } | null
 *   loadUsers(ids)        → [user]
 *   slateEvents(slateId, { after, upto }) → [{ revision, actor: { kind, userId } }]
 *   findSlate(shareId)    → the stored slate (any reader: the public verifier's "is it public")
 *   record(entry)         audit.record
 *   render(slate, footer) → { png, width, height }
 *   pdf(record, picture)  → Buffer
 *   zip(entries, { at })  → Buffer
 *   newId()  now()  origin()  retention() (days or null)  signingKey() → Buffer
 */
export function createAttestations(deps) {
  const now = () => (deps.now ? deps.now() : Date.now())
  const verifyUrl = (id) => new URL(`/verify/${id}`, deps.origin()).href

  async function readable(principal, shareId) {
    if (principal?.kind === 'agent') {
      const { slate, authorized } = await deps.authorizeTokenForSlate({ _id: principal.tokenId, userId: principal.userId, name: principal.tokenName }, shareId, false)
      if (!authorized || !slate) throw problem(404, 'not_found', WORDS.noAccess)
      return { slate, canRead: true, canEdit: false }
    }
    if (!principal?.userId) throw problem(404, 'not_found', WORDS.noAccess)
    const access = await deps.resolveSlateForUser(shareId, principal.userId)
    if (!access?.canRead || !access.slate) throw problem(404, 'not_found', WORDS.noAccess)
    return access
  }

  // Download addresses: signed for an hour, so a browser (and a link in an email) can fetch the
  // files without a session. sig = HMAC(key, id|file|expires).
  function sign(id, file, expires) {
    return createHmac('sha256', deps.signingKey()).update(`${id}|${file}|${expires}`).digest('base64url')
  }
  function downloads(id) {
    const expires = now() + DOWNLOAD_TTL_MS
    const out = {}
    for (const file of Object.keys(FILES)) out[file] = new URL(`/attestations/${id}/${file}?expires=${expires}&sig=${sign(id, file, expires)}`, deps.origin()).href
    return { ...out, expiresAt: new Date(expires).toISOString() }
  }
  function checkSignature(id, file, expires, sig) {
    if (!ID_PATTERN.test(id) || !Object.hasOwn(FILES, file)) return false
    const at = Number(expires)
    if (!Number.isInteger(at) || at < now() || at > now() + DOWNLOAD_TTL_MS + 60_000) return false
    const want = Buffer.from(sign(id, file, at))
    const got = Buffer.from(String(sig || ''))
    return want.length === got.length && timingSafeEqual(want, got)
  }

  /** What a record shows. full: for someone who can open the slate (the note, the sources, the name). */
  function view(row, { full = false, chain = null } = {}) {
    const base = {
      attestationId: row._id,
      contentHash: row.contentHash,
      algorithm: 'sha256',
      canonicalVersion: row.canonicalVersion,
      reviewer: { name: row.reviewer?.name || 'Someone' },
      reviewedAt: new Date(row.reviewedAt).toISOString(),
      seq: row.seq,
      revision: row.revision,
      selfReview: Boolean(row.selfReview),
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
      changedBy: (row.changedBy || []).map((p) => ({ name: p.name, ...(p.agent && { agent: true }) })),
      ...(row.imported && { imported: row.imported }),
      contentBytes: row.contentBytes,
      ...(!row.slateDeleted && { downloads: downloads(row._id) }),
    }
  }

  async function chainFor(slateId) {
    return verifyRecords(await deps.store.allForSlate(slateId))
  }

  // Who changed the slate since its last sign-off (the save core's event log), named as the
  // library names authors (never by their email address).
  async function changesSince(slate, previous) {
    const events = await deps.slateEvents(slate._id, { after: previous?.revision ?? 0, upto: slate.revision ?? Number.MAX_SAFE_INTEGER })
    const ids = new Map()
    for (const event of events) {
      const userId = event?.actor?.userId
      if (typeof userId !== 'string' || !userId) continue
      const seen = ids.get(userId) || { agent: false, person: false }
      if (event.actor.kind === 'agent') seen.agent = true
      else seen.person = true
      ids.set(userId, seen)
    }
    const users = ids.size ? await deps.loadUsers([...ids.keys()]) : []
    const byId = new Map(users.map((u) => [u._id, u]))
    return [...ids].slice(0, 50).map(([userId, how]) => ({ userId, name: authorNameOf(byId.get(userId)), ...(how.agent && !how.person && { agent: true }) }))
  }

  async function attest(principal, input) {
    if (!principal?.userId) throw problem(401, 'unauthorized', WORDS.signIn)
    if (principal.kind !== 'person') throw problem(403, 'forbidden', WORDS.person)
    const user = await deps.loadUser(principal.userId)
    if (!user || user.isAnonymous) throw problem(403, 'registration_required', WORDS.signIn)
    const access = await deps.resolveSlateForUser(input.shareId, principal.userId)
    if (!access?.canRead || !access.slate) throw problem(404, 'not_found', WORDS.noAccess)
    const { slate } = access
    const inTeam = Boolean(slate.orgId && user.orgId && slate.orgId === user.orgId)
    if (!access.canEdit && !inTeam) throw problem(403, 'forbidden', WORDS.notReviewer)
    const note = String(input.note ?? '').replace(/\r\n?/g, '\n').trim()
    if (note.length < NOTE_MIN) throw problem(400, 'invalid_request', WORDS.noteNeeded, { details: { field: 'note' } })
    if (note.length > NOTE_MAX) throw problem(400, 'invalid_request', `A review note is at most ${NOTE_MAX} characters.`, { details: { field: 'note' } })
    const canonical = canonicalSlate(slate)
    if (input.expectedHash && input.expectedHash !== canonical.hash) throw problem(409, 'slate_changed', WORDS.changed)
    if (canonical.bytes > CONTENT_MAX_BYTES) throw problem(413, 'payload_too_large', WORDS.tooLarge)
    const sources = sourcesOf(slate, input.sources || [])
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const last = await deps.store.lastForSlate(slate._id)
      const changedBy = await changesSince(slate, last)
      const at = new Date(now())
      const days = deps.retention()
      const row = {
        _id: deps.newId(),
        slateId: slate._id,
        shareId: slate.shareId,
        ...(slate.orgId && { orgId: slate.orgId }),
        seq: (last?.seq ?? 0) + 1,
        revision: slate.revision ?? 0,
        canonicalVersion: CANONICAL_VERSION,
        contentHash: canonical.hash,
        contentBytes: canonical.bytes,
        // Never an email address: the record's public page shows this name.
        reviewer: { userId: user._id, name: authorNameOf(user) },
        reviewedAt: at,
        note,
        sources,
        selfReview: changedBy.some((p) => p.userId === user._id),
        changedBy,
        ...(slate.importedFrom && { imported: { format: slate.importedFrom.format, fileName: slate.importedFrom.fileName, fileSha256: slate.importedFrom.sha256 } }),
        previous: last?.chain ?? GENESIS,
        name: slate.options?.name || 'Untitled slate',
        content: canonical.text,
        ...(days !== null && { expiresAt: new Date(at.getTime() + days * DAY) }),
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
        details: { attestationId: row._id, hash: row.contentHash, revision: row.revision, selfReview: row.selfReview },
      })
      return { ok: true, attestation: view(row, { full: true }) }
    }
    throw problem(409, 'slate_changed', 'Someone else signed off this slate at the same moment. Try again.')
  }

  async function list(principal, input) {
    const { slate } = await readable(principal, input.shareId)
    const rows = await deps.store.allForSlate(slate._id)
    const chain = verifyRecords(rows)
    const current = canonicalSlate(slate)
    const limit = Math.min(100, Math.max(1, input.limit ?? 50))
    const latest = rows.at(-1)
    return {
      shareId: slate.shareId,
      current: { revision: slate.revision ?? 0, contentHash: current.hash, reviewed: Boolean(latest && latest.contentHash === current.hash) },
      chain: { ok: chain.ok, checked: chain.checked, problem: chain.problem },
      keptDays: deps.retention(),
      attestations: rows.slice(-limit).reverse().map((row) => view(row, { full: true })),
    }
  }

  // The record by its id: the public part for anyone, all of it for someone who can open the slate
  // (or anyone, for a public slate).
  async function get(principal, input) {
    if (!ID_PATTERN.test(input.attestationId || '')) throw problem(404, 'not_found', WORDS.notFound)
    const row = await deps.store.byId(input.attestationId)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    const chain = await chainFor(row.slateId)
    let full = false
    if (!row.slateDeleted) {
      const stored = await deps.findSlate(row.shareId)
      if (stored?.options?.isPublic === true) full = true
      else if (principal?.userId || principal?.kind === 'agent') {
        try {
          await readable(principal, row.shareId)
          full = true
        } catch {
          full = false
        }
      }
    }
    return { ...view(row, { full, chain }), access: full ? 'full' : 'public' }
  }

  async function fileBytes(row, file) {
    if (row.slateDeleted || !row.content) throw problem(410, 'gone', WORDS.deleted)
    if (file === 'slate.json') return Buffer.from(row.content, 'utf8')
    const doc = JSON.parse(row.content)
    const footer = `Signed off by ${row.reviewer?.name || 'Someone'} on ${new Date(row.reviewedAt).toISOString().slice(0, 10)} · SHA-256 ${row.contentHash.slice(0, 16)}… · ${verifyUrl(row._id)}`
    const picture = await deps.render(doc.slate, footer)
    if (file === 'picture.png') return picture.png
    const record = view(row, { full: true })
    const pdf = await deps.pdf(record, picture)
    if (file === 'report.pdf') return pdf
    const history = (await deps.store.allForSlate(row.slateId)).filter((r) => r.seq <= row.seq).map((r) => {
      const { downloads: _d, ...rest } = view(r, { full: true })
      return rest
    })
    const { downloads: _ignored, ...plain } = record
    const readme = [
      `Signed-off version of "${record.name}"`,
      '',
      `Signed off by ${record.reviewer.name} on ${record.reviewedAt}.`,
      `SHA-256 of slate.json: ${record.contentHash}`,
      `Check it: ${record.verifyUrl}`,
      '',
      'Files:',
      '  report.pdf           the record and the picture, drawn by the Slatebox server from slate.json',
      '  slate.json           the signed-off version (canonical JSON; its SHA-256 is the hash above)',
      '  picture.png          the picture alone',
      '  record.json          this sign-off, with its place in the slate\'s chain of sign-offs',
      '  review-history.json  every sign-off of this slate up to this one',
      '',
      'To check: run  shasum -a 256 slate.json  (or sha256sum) and compare the result with the hash,',
      'or drop slate.json on the page at the address above.',
      '',
    ].join('\n')
    return deps.zip([
      { name: 'README.txt', data: readme },
      { name: 'report.pdf', data: pdf },
      { name: 'slate.json', data: row.content },
      { name: 'picture.png', data: picture.png },
      { name: 'record.json', data: JSON.stringify(plain, null, 2) },
      { name: 'review-history.json', data: JSON.stringify(history, null, 2) },
    ], { at: new Date(row.reviewedAt) })
  }

  /** A download a signed address asks for. → { bytes, type, fileName } or throws. */
  async function download(id, file, { expires, sig }) {
    if (!checkSignature(id, file, expires, sig)) throw problem(403, 'forbidden', 'This download address has expired. Open the version again for a new one.')
    const row = await deps.store.byId(id)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    return { bytes: await fileBytes(row, file), type: FILES[file].type, fileName: fileName(row, file) }
  }

  function fileName(row, file) {
    const base = String(row.name || 'slate').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'slate'
    const day = new Date(row.reviewedAt).toISOString().slice(0, 10)
    const [stem, ext] = file.split('.')
    return `${base}-signed-off-${day}-${stem}.${ext}`
  }

  /**
   * The evidence bundle as a file another service uploads (an evidence connector): the zip of the
   * record, for someone who can open the slate.
   * → { fileName, mimeType, bytes, description, effectiveAt }
   */
  async function bundleFor(principal, attestationId) {
    if (!ID_PATTERN.test(attestationId || '')) throw problem(404, 'not_found', WORDS.notFound)
    const row = await deps.store.byId(attestationId)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    await readable(principal, row.shareId)
    const bytes = await fileBytes(row, 'evidence.zip')
    return {
      fileName: fileName(row, 'evidence.zip'),
      mimeType: 'application/zip',
      bytes,
      description: `"${row.name || 'Untitled slate'}" signed off by ${row.reviewer?.name || 'Someone'} on ${new Date(row.reviewedAt).toISOString().slice(0, 10)}. SHA-256 ${row.contentHash}. Check it at ${verifyUrl(row._id)}`,
      effectiveAt: new Date(row.reviewedAt).toISOString(),
    }
  }

  /** The frozen JSON of a version, for someone who can open the slate (Versions › Restore). */
  async function content(principal, attestationId) {
    const row = await deps.store.byId(attestationId)
    if (!row) throw problem(404, 'not_found', WORDS.notFound)
    await readable(principal, row.shareId)
    if (row.slateDeleted || !row.content) throw problem(410, 'gone', WORDS.deleted)
    return row.content
  }

  return { attest, list, get, download, bundleFor, content, view, verifyUrl, checkSignature, fileName, chainFor }
}

export const fileSha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
