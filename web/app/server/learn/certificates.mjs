// Course certificates (Slatebox Learn U4): a learner who finishes a course earns its badge, kept as a record in the
// same hash chain the signed-off diagram versions use (server/attestations/core.mjs recordHash, chainOf,
// verifyRecords), one chain per course. Anyone with a certificate's address checks it on /verify/<id>: who earned
// it, the course and the version they took, the score, when it was issued, when it lapses, and whether the course's
// chain of certificates is unbroken. The team's activity log keeps a learn.credential_issued entry for each, with its
// place in the chain, so a removed or rewritten certificate is seen.
//
// When one is issued (certify): the learner is a person signed in (a guest's progress is claimed when they sign up,
// then it is issued), the course is complete, and every required knowledge check was passed by an attempt the learner
// made themselves in the app (via 'app'). An attempt an agent started, answered or submitted is practice: it never
// earns a certificate. The attempts are read again here, never taken from the progress document.
// Once: a learner holds one certificate per course until it lapses. With recertMonths (the course's, or their
// assignment's) it lapses that many months after it was issued; from RENEW_DAYS before then, passing every required
// check again issues the next one (renews: the one before it).
//
// No Meteor here: the store takes a MongoDB driver collection (server/learn/meteor.js gives it the real one).
import { randomBytes } from 'node:crypto'
import { chainOf, recordHash, verifyRecords, GENESIS } from '../attestations/core.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'
import { deriveProgress, passMarkOf, percentOf } from '../../imports/api/common/learn/course-model.mjs'
import { LearnError } from './keys.mjs'
import { badgeColor, linkedInAddUrl } from './certificate-render.mjs'

export const CERTIFICATE_VERSION = 1
export const CERTIFICATE_ID = /^[A-Za-z0-9]{17,40}$/
// How long before a certificate lapses its learner may renew it.
export const RENEW_DAYS = 30
const DAY = 86_400_000
const TRIES = 6

/** Months after a moment, on the calendar (31 January + 1 month is the last day of February). UTC. */
export function addMonths(at, months) {
  const from = new Date(at)
  if (!Number.isInteger(months) || months <= 0) return null
  const out = new Date(from)
  const day = out.getUTCDate()
  out.setUTCDate(1)
  out.setUTCMonth(out.getUTCMonth() + months)
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate()
  out.setUTCDate(Math.min(day, last))
  return out
}

const isDuplicate = (error) => error?.code === 11000 || /duplicate key/i.test(error?.message || '')

/**
 * Where certificates are kept (collection learnCertificates). Unique: a course's chain takes seq 1, 2, … once each,
 * and each issue (a learner's first certificate for a course, or the one renewing a given certificate) once.
 */
export function createCertificateStore({ collection }) {
  if (!collection) throw new Error('createCertificateStore needs a collection')
  return {
    async ensureIndexes() {
      await collection.createIndex({ chainId: 1, seq: 1 }, { unique: true })
      await collection.createIndex({ issueKey: 1 }, { unique: true })
      await collection.createIndex({ 'learner.userId': 1, issuedAt: -1 })
      await collection.createIndex({ 'course.projectId': 1, issuedAt: -1 })
    },
    /** → 'inserted', 'issued' (this issue was made already) or 'seq' (another took this seq: read the head again) */
    async insert(row) {
      try {
        await collection.insertOne(row)
        return 'inserted'
      } catch (error) {
        if (!isDuplicate(error)) throw error
        return (await collection.findOne({ issueKey: row.issueKey })) ? 'issued' : 'seq'
      }
    },
    byId: (id) => collection.findOne({ _id: id }),
    byIssueKey: (issueKey) => collection.findOne({ issueKey }),
    last: (chainId) => collection.findOne({ chainId }, { sort: { seq: -1 } }),
    all: (chainId) => collection.find({ chainId }, { sort: { seq: 1 } }).toArray(),
    /** A learner's certificates, newest first. */
    forLearner: async (userId) => (await collection.find({ 'learner.userId': userId }).toArray()).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)),
    /** A course's certificates, newest first. */
    forCourse: async (projectId) => (await collection.find({ 'course.projectId': projectId }).toArray()).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)),
    /** A learner's newest certificate for a course, or null. */
    latestFor: async (projectId, userId) => (await collection.find({ 'course.projectId': projectId, 'learner.userId': userId }).toArray())
      .sort((a, b) => b.seq - a.seq)[0] ?? null,
  }
}

/**
 * The newest learn.credential_issued entry the activity log holds for a course (its team's scope, or the server's on a
 * self-hosted server for a course with no team): { seq, chain, at } or null.
 */
export function lastIssuedFrom(auditEvents, { cloud }) {
  return async ({ projectId, orgId }) => {
    const scope = orgId || (cloud ? null : 'server')
    if (!scope || !projectId) return null
    const rows = await auditEvents.find({ scope, action: 'learn.credential_issued', 'details.projectId': projectId }, { projection: { at: 1, details: 1 } }).sort({ at: -1 }).limit(20).toArray()
    let newest = null
    for (const row of rows) {
      const seq = row?.details?.seq
      if (Number.isInteger(seq) && (!newest || seq > newest.seq)) newest = { seq, chain: row.details.chain ?? null, at: row.at }
    }
    return newest
  }
}

const iso = (value) => (value ? new Date(value).toISOString() : null)

/**
 * deps:
 *   store            createCertificateStore
 *   users            Meteor.users (raw): the learner's name and whether they are a guest
 *   attempts         createLearnAttempts (mine: a learner's attempts at one check)
 *   record(entry)    audit.record (learn.credential_issued)
 *   lastIssued({ projectId, orgId })  lastIssuedFrom, or null
 *   recertFor(projectId, userId) → months | null   the learner's assignment's (assignments.mjs)
 *   teamName(orgId) → the team's name, the issuer of a team's course ('Slatebox' otherwise)
 *   newId() now() origin()
 */
export function createCertificates({ store, users, attempts, record = async () => null, lastIssued = null, recertFor = async () => null, teamName = async () => '', newId = () => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 24).padEnd(24, 'x'), now = () => Date.now(), origin = () => '' }) {
  if (!store || !users || !attempts) throw new Error('createCertificates needs store, users and attempts')
  const verifyUrl = (id) => (origin() ? new URL(`/verify/${id}`, origin()).href : `/verify/${id}`)

  /** A certificate as anyone with its address reads it: never the learner's account id. */
  function view(row, chain = null) {
    const at = now()
    const expiresAt = iso(row.expiresAt)
    const out = {
      certificateId: row._id,
      kind: 'certificate',
      learner: { name: row.learner?.name || 'Someone' },
      course: { projectId: row.course.projectId, title: row.course.title, version: row.course.version, contentHash: row.course.contentHash },
      badge: row.badge,
      score: row.score,
      checks: row.checks || [],
      steps: row.steps,
      issuer: row.issuer,
      issuedAt: iso(row.issuedAt),
      expiresAt,
      expired: Boolean(expiresAt) && new Date(expiresAt).getTime() <= at,
      renews: row.renews ?? null,
      seq: row.seq,
      entryHash: row.entryHash,
      chain: row.chain,
      previous: row.previous,
      verifyUrl: verifyUrl(row._id),
      badgeUrls: { svg: verifyUrl(row._id) + '/badge.svg', png: verifyUrl(row._id) + '/badge.png' },
      ...(chain && { chainOk: chain.ok }),
    }
    out.linkedInUrl = linkedInAddUrl(out)
    return out
  }

  async function chainFor(row) {
    const rows = await store.all(row.chainId)
    const logged = lastIssued ? await lastIssued({ projectId: row.chainId, orgId: row.orgId ?? null }) : null
    return verifyRecords(rows, { now: now(), logged })
  }

  /**
   * The certificate a learner earned for a course, issued now when they have earned one and hold none in force.
   * → { certificate (view), issued: true|false } or { refused: code, message, certificate? } (nothing to issue; the
   * lapsing or lapsed one they hold, when they hold one).
   */
  async function certify({ drive, course, learner, steps = {} }) {
    if (!learner?.userId) return { refused: 'registration_required', message: 'Create an account to earn the certificate. Your progress comes with you.' }
    const user = await users.findOne({ _id: learner.userId }, { projection: { _id: 1, isAnonymous: 1, profile: 1 } })
    if (!user || user.isAnonymous) return { refused: 'registration_required', message: 'Create an account to earn the certificate. Your progress comes with you.' }
    if (!course?.path?.length || !deriveProgress(course, steps).complete) return { refused: 'not_complete', message: 'Finish every required step first.' }
    const latest = await store.latestFor(drive._id, user._id)
    const lapses = latest?.expiresAt ? new Date(latest.expiresAt).getTime() : null
    // one in force: that one (and a lapsing one only once its renewal window opened)
    if (latest && (lapses === null || now() < lapses - RENEW_DAYS * DAY)) return { certificate: view(latest), issued: false }
    const since = latest ? lapses - RENEW_DAYS * DAY : 0
    // nothing new to issue: the one the learner holds (lapsing or lapsed) is still theirs to see
    const refuse = (refusal) => (latest ? { ...refusal, certificate: view(latest), issued: false } : refusal)

    // every required check passed by the learner's own attempt, in the app (since the renewal window opened)
    const checks = []
    for (const step of course.path.filter((item) => item.kind === 'check' && item.required !== false)) {
      const docs = (await attempts.mine(step.slateId, step.boardId || 'main', learner)).filter((doc) => doc.state === 'submitted')
      const mark = passMarkOf(course, step)
      const passed = (doc) => percentOf(doc.score, doc.max) >= mark && new Date(doc.submittedAt || 0).getTime() >= since
      const own = docs.filter((doc) => doc.via === 'app' && passed(doc))
      if (!own.length) {
        if (docs.some((doc) => doc.via !== 'app' && passed(doc))) {
          return refuse({ refused: 'agent_attempt', message: `"${step.title || 'A knowledge check'}" was passed only by an agent's practice. Take it yourself to earn the certificate.`, stepId: step.stepId })
        }
        return refuse({ refused: since ? 'renew_checks' : 'not_passed', message: since ? 'Pass the knowledge checks again to renew the certificate.' : 'Pass every knowledge check first.', stepId: step.stepId })
      }
      const best = own.reduce((top, doc) => (percentOf(doc.score, doc.max) > percentOf(top.score, top.max) ? doc : top))
      checks.push({ stepId: step.stepId, title: step.title || '', score: best.score, max: best.max, percent: percentOf(best.score, best.max), attemptId: best._id })
    }
    const score = checks.reduce((sum, c) => sum + c.score, 0)
    const max = checks.reduce((sum, c) => sum + c.max, 0)
    const months = (await recertFor(drive._id, user._id)) ?? course.recertMonths ?? 0
    const issuer = (drive.orgId && (await teamName(drive.orgId))) || 'Slatebox'
    const badge = {
      name: String(course.badge?.name || course.title).slice(0, 80),
      color: badgeColor(course.badge?.color),
      ...(course.badge?.icon && { icon: course.badge.icon }),
      criteria: String(course.badge?.criteria || 'Finished every required step of the course and passed its knowledge checks.').slice(0, 300),
    }
    const issueKey = `${drive._id}:${user._id}:${latest?._id || 'first'}`
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const head = await store.last(drive._id)
      const at = new Date(now())
      const expiresAt = addMonths(at, months)
      const row = {
        _id: newId(),
        kind: 'certificate',
        recordVersion: CERTIFICATE_VERSION,
        chainId: drive._id,
        seq: (head?.seq ?? 0) + 1,
        previous: head?.chain ?? GENESIS,
        ...(drive.orgId && { orgId: drive.orgId }),
        // never an email address: /verify shows this name
        learner: { userId: user._id, name: authorNameOf(user) },
        course: { projectId: drive._id, title: course.title, version: course.version || 0, contentHash: course.contentHash || null },
        badge,
        score: { score, max, percent: max ? percentOf(score, max) : 100 },
        checks: checks.map(({ attemptId: _a, ...rest }) => rest),
        steps: deriveProgress(course, steps).required,
        issuedAt: at,
        ...(expiresAt && { expiresAt }),
        issuer: String(issuer).slice(0, 120),
        ...(latest && { renews: latest._id }),
        issueKey,
        attemptIds: checks.map((c) => c.attemptId),
      }
      row.entryHash = recordHash(row)
      row.chain = chainOf(row.previous, row.entryHash)
      const kept = await store.insert(row)
      if (kept === 'issued') return { certificate: view(await store.byIssueKey(issueKey)), issued: false }
      if (kept === 'seq') continue
      await record({
        action: 'learn.credential_issued',
        target: { type: 'project', id: drive._id, name: course.title },
        ...(drive.orgId && { orgId: drive.orgId }),
        details: { certificateId: row._id, projectId: drive._id, seq: row.seq, chain: row.chain, revision: row.course.version, count: row.score.percent, ...(latest && { mode: 'renewed' }) },
      })
      return { certificate: view(row), issued: true }
    }
    throw new LearnError(409, 'busy', 'Several certificates were issued for this course at the same moment. Try again.')
  }

  return {
    certify,
    view,
    chainFor,
    verifyUrl,

    /** A certificate by its id, as anyone reads it (with its chain checked), or null. */
    async publicRecord(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return null
      const row = await store.byId(id)
      if (!row || row.kind !== 'certificate') return null
      return view(row, await chainFor(row))
    },

    /** learn.getCertificate: anyone with its id; mine says it is the caller's own. */
    async get(principal, { certificateId }) {
      const row = CERTIFICATE_ID.test(String(certificateId || '')) ? await store.byId(certificateId) : null
      if (!row) throw new LearnError(404, 'not_found', 'There is no certificate with this id.')
      return { certificate: { ...view(row, await chainFor(row)), mine: Boolean(principal?.userId) && row.learner?.userId === principal.userId } }
    },

    /** learn.certificates: the caller's own certificates, newest first (one course's with projectId). */
    async mine(principal, { projectId = null } = {}) {
      if (!principal?.userId || principal.kind === 'guest') return { certificates: [] }
      const rows = (await store.forLearner(principal.userId)).filter((row) => !projectId || row.course.projectId === projectId)
      return { certificates: rows.slice(0, 200).map((row) => view(row)) }
    },
  }
}
