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
// Each certificate is also an Open Badges 3.0 credential (a W3C Verifiable Credential, type OpenBadgeCredential), signed
// by the server's issuer key (server/credentials: did:web:slatebox.com on Cloud, eddsa-rdfc-2022) and stored beside the
// record: the record keeps the credential's id (credential, outside the record's hash), and the credential's evidence
// is the record's /verify address and hash. /verify checks the signature and the revocation status; the credential
// downloads as JSON and baked into the badge (PNG and SVG). No key on the server: the record alone, as before.
// Revoking (revoke: a manager or the owner of the course's project, or an admin of its team) marks the record and
// flips the credential's bit in its status list; a revoked certificate is never issued again on its own.
//
// Who issued it: a Slatebox library course (drive.libraryCourse, a server-side flag: course-pack.mjs
// isLibraryCourseDrive) names "Slatebox", and its LinkedIn link Slatebox's page. Every other course names its real
// author: the team of its project, or the project owner's name for a personal drive (a copy of a library course is its
// copier's). Its credential is still signed by this server's DID (the hosting platform attests the record is genuine),
// but the issuer profile and the achievement's creator name the author, with the note "Issued on Slatebox", and its
// LinkedIn link names the author (organizationName), never Slatebox's organizationId. An author's name that reads as
// Slatebox's is marked as not Slatebox's. Never the course's title, badge or content: an editor writes those.
// The badge and issuer rules (policyOf, course-policy.mjs checkBadge) hold for every course but a library one: its
// title, badge and issuer may not claim an authority it does not have (Slatebox, official, accredited, certified by,
// or a brand or organization named as if it gave the badge: a team's name may be a protected brand only when one of
// the team's verified sign-in domains is that brand's). Such a course is refused at publish (learn.publishCourse) and
// its certificate is never issued (certify refuses: certificate_policy). The badge's name is the course title or a
// short form of it: a badge named otherwise is issued under the course title.
// A student under 13 or of unknown age (classroom mode) is named by their initials only ("A. R."): in the record (so
// /verify, its JSON and the PDF), and no signed credential is made for them.
//
// No Meteor here: the store takes a MongoDB driver collection (server/learn/meteor.js gives it the real one).
import { randomBytes } from 'node:crypto'
import { chainOf, recordHash, verifyRecords, GENESIS } from '../attestations/core.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'
import { UNNAMED_AUTHOR } from '../../imports/api/common/library-model.mjs'
import { deriveProgress, passMarkOf, percentOf } from '../../imports/api/common/learn/course-model.mjs'
import { assessmentNarrative, assessmentPolicy, passedWithinRules } from '../../imports/api/common/learn/assessment.mjs'
import { LearnError } from './keys.mjs'
import { CHECK_RULES } from './check-guide.mjs'

/** What a badge says of its checks when all of them were taken since a missed attempt names the lessons to look at again. */
export const SAID_BETWEEN_ATTEMPTS = 'Badge checks give no hints, and never say which answers were wrong before they are passed. After a missed attempt, the lessons to look at again are named, and the next attempt opens once they are done.'
import { badgeColor, badgeSvg, linkedInAddUrl } from './certificate-render.mjs'
import { signerOf } from '../credentials/core.mjs'
import { ageBandOfAccount, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { BADGE_NAME_MAX, checkBadge, claimedAuthority } from '../../imports/api/common/learn/course-policy.mjs'
import { attributionText, cleanAlignment, cleanBasedOn, cleanLanguage } from '../../imports/api/common/learn/badge-standards.mjs'
import { libraryBadgeStandards } from '../../imports/api/common/learn/library-courses/badges.mjs'
import { namePart } from '../../imports/api/common/person-name.mjs'
import { MOVED_WORDS, createCertificateMove, movedNote } from './certificate-move.mjs'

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
    /** The signed credential issued for a certificate: { id, url } (outside the record's hash). */
    /** false when the record was revoked meanwhile (the link is then not kept). */
    async setCredential(id, credential) {
      const result = await collection.updateOne({ _id: id, kind: 'certificate', revokedAt: { $exists: false } }, { $set: { credential } })
      return Boolean(result?.matchedCount ?? result?.modifiedCount)
    },
    /** Marks a certificate revoked (outside the record's hash); false when it already was. */
    async revoke(id, fields) {
      const result = await collection.updateOne({ _id: id, revokedAt: { $exists: false } }, { $set: fields })
      return Boolean(result?.modifiedCount)
    },
    /** The holder's sharing choices for a certificate (outside the record's hash): { showName }. */
    async setShare(id, share) {
      const result = await collection.updateOne({ _id: id }, { $set: { share } })
      return Boolean(result?.matchedCount ?? result?.modifiedCount)
    },
    /**
     * Erases a certificate (a deleted school account's): only its links in the course's chain are left, so the others'
     * still check, and nothing that says whose it was or what it was. false when it was erased already, or is not there.
     */
    async erase(id, erasedAt) {
      const row = await collection.findOne({ _id: id, kind: 'certificate' })
      if (!row) return false
      const kept = { _id: row._id, kind: 'erased', recordVersion: row.recordVersion, chainId: row.chainId, seq: row.seq, previous: row.previous, entryHash: row.entryHash, chain: row.chain,
        // (issueKey is unique and named the learner: one of its own)
        issueKey: `erased:${row._id}`, erasedAt }
      const result = await collection.replaceOne({ _id: id, kind: 'certificate' }, kept)
      return Boolean(result?.modifiedCount)
    },
    byIssueKey: (issueKey) => collection.findOne({ issueKey }),
    last: (chainId) => collection.findOne({ chainId }, { sort: { seq: -1 } }),
    all: (chainId) => collection.find({ chainId }, { sort: { seq: 1 } }).toArray(),
    /** A learner's certificates, newest first. */
    forLearner: async (userId) => (await collection.find({ 'learner.userId': userId }).toArray()).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)),
    /**
     * A course's certificates, newest first: the ones earned in it. Never one moved to its holder's own account
     * (certificate-move.mjs): a school's report, evidence and every other reader of a course then cannot show it.
     */
    forCourse: async (projectId) => (await collection.find({ 'course.projectId': projectId, movedFrom: { $exists: false } }).toArray()).sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)),
    /**
     * A learner's newest certificate for a course, or null. One they earned in this account comes first: one moved
     * here never hides it, and a revoked moved one never counts.
     */
    async latestFor(projectId, userId) {
      const rows = (await collection.find({ 'course.projectId': projectId, 'learner.userId': userId, kind: 'certificate' }).toArray()).sort((a, b) => b.seq - a.seq)
      return rows.find((row) => !row.movedFrom) ?? rows.find((row) => !row.revokedAt) ?? null
    },
    /** Marks a certificate moved away to its holder's own account (outside the record's hash); false when it already was. */
    async markMoved(id, movedAway) {
      const result = await collection.updateOne({ _id: id, kind: 'certificate', movedAway: { $exists: false } }, { $set: { movedAway } })
      return Boolean(result?.modifiedCount)
    },
  }
}

/**
 * The newest learn.credential_issued (or learn.certificate_moved) entry the activity log holds for a course (its team's scope, or the server's on a
 * self-hosted server for a course with no team): { seq, chain, at } or null.
 */
export function lastIssuedFrom(auditEvents, { cloud }) {
  return async ({ projectId, orgId }) => {
    const scope = orgId || (cloud ? null : 'server')
    if (!scope || !projectId) return null
    const rows = await auditEvents.find({ scope, action: { $in: ['learn.credential_issued', 'learn.certificate_moved'] }, 'details.projectId': projectId }, { projection: { at: 1, details: 1 } }).sort({ at: -1 }).limit(20).toArray()
    let newest = null
    for (const row of rows) {
      const seq = row?.details?.seq
      if (Number.isInteger(seq) && (!newest || seq > newest.seq)) newest = { seq, chain: row.details.chain ?? null, at: row.at }
    }
    return newest
  }
}

const iso = (value) => (value ? new Date(value).toISOString() : null)
export const CREDENTIAL_REF = (certificateId) => `learn-certificate:${certificateId}`
/**
 * Whether a learner's account may hold a signed credential: a student account (classroom mode) only when their school
 * says 13 or over. Under 13, or an unknown age (treated as under 13), the certificate is the record alone: a signed,
 * portable file with a salted hash of their school email address is not made for a child.
 */
export const mayHoldCredential = (user) => !isStudentAccount(user) || ['13-17', 'adult'].includes(ageBandOfAccount(user))
/** Whether a learner is named by their initials only: a student account under 13 or of unknown age. */
export const initialsOnly = (user) => !mayHoldCredential(user)
/** "A. R." from the account's first and last name ("A learner" when it has neither). */
export function initialsOf(user) {
  const letters = [namePart(user?.profile?.firstName), namePart(user?.profile?.lastName)]
    .map((part) => Array.from(part.replace(/^[^\p{L}\p{N}]+/u, ''))[0])
    .filter(Boolean)
  return letters.length ? letters.map((letter) => `${letter.toLocaleUpperCase()}.`).join(' ') : 'A learner'
}
/** The name a certificate shows for an account: initials only for a student under 13 or of unknown age. */
export const shownNameOf = (user) => (initialsOnly(user) ? initialsOf(user) : authorNameOf(user))

/** Slatebox, the issuer of its own library courses only, and only on Slatebox Cloud. */
export const PLATFORM_ISSUER = 'Slatebox'

/**
 * Who issues a Slatebox library course's certificates on this server: "Slatebox" on Slatebox Cloud only. A self-hosted
 * install issues them itself, under its own name (settings.credentials.issuer.name) or "Slatebox at <its host>", and
 * signs them with its own DID: a badge earned on an install never says slatebox.com issued it.
 */
export function platformIssuerName({ cloud = false, settings = {}, origin = '' } = {}) {
  if (cloud) return PLATFORM_ISSUER
  const own = String(settings?.credentials?.issuer?.name || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (own) return own
  let host = ''
  try { host = new URL(origin).host } catch { host = '' }
  return host ? `Slatebox at ${host}` : 'This Slatebox server'
}

/** What an unsigned completion record says it is (a server with no signing key issues these instead of badges). */
export const completionRecordNote = (issuer) => `Completion record from ${issuer || 'this server'}. Not a verifiable badge.`
/** The note an author's credential carries: who signs it, and why. */
export const ISSUED_ON = 'Issued on Slatebox. Slatebox hosts this course and signs this credential to attest that its record is genuine; the course author named here issued it.'
/**
 * The same note for the server that signs (platformIssuerName): Slatebox Cloud's words on Cloud, else the install's own
 * name, so a credential signed by a self-hosted install never says Slatebox hosts the course or signs it.
 */
export function issuedOnNote(host = PLATFORM_ISSUER) {
  const name = String(host || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  if (!name || name === PLATFORM_ISSUER) return ISSUED_ON
  return `Issued on ${name}. ${name} hosts this course and signs this credential to attest that its record is genuine; the course author named here issued it.`
}
/** Badge problems that only change the badge's name (it is issued under the course title); every other one refuses. */
const BADGE_SHAPE = new Set(['badge_name', 'badge_long', 'badge_not_title'])
export const CERTIFICATE_POLICY = 'certificate_policy'

/** What a learner reads when the badge and issuer rules hold a course's certificate (certify and the course state). */
export const policyHeldMessage = (policy) => `This course's certificate can't be issued until its author changes it: ${policy?.problems?.[0]?.message || 'its badge or issuer breaks the certificate rules.'}`

/**
 * Why a completed course gave the learner no certificate (certify refused), for progress.certificateHeld
 * { code, message }: the finale's Claim your badge says it. A guest's refusal is left out (the player asks them to
 * make an account instead). -> { held } or {}
 */
export function heldOf(out) {
  if (!out?.refused || out.refused === 'registration_required' || typeof out.message !== 'string') return {}
  return { held: { code: out.refused, message: out.message.slice(0, 400) } }
}
// Second-level labels under a two-letter country code that are a registry's, not an owner's (example.co.uk, example.com.au).
const COUNTRY_SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu', 'ne', 'or', 'go', 'gob', 'gouv', 'nic', 'ltd', 'plc'])
/**
 * The label a domain's owner registered: google for google.com, cloud.google.com and google.co.uk. Never a subdomain's
 * own label: google.example.com is example's, since whoever owns example.com can prove google.example.com. null for one label.
 */
export function registeredLabel(domain) {
  const labels = String(domain || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean)
  if (labels.length < 2) return null
  const tld = labels[labels.length - 1]
  const suffix = labels.length >= 3 && tld.length === 2 && COUNTRY_SECOND_LEVEL.has(labels[labels.length - 2]) ? 2 : 1
  return labels[labels.length - 1 - suffix] || null
}
// The top-level domains a brand's own domain is on: the long-standing generic ones and a country's two letters. A brand
// verified on a cheap new one (google.lol, microsoft.xyz) is anyone's to register, so it never vouches for the brand.
const BRAND_TLDS = new Set(['com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'io', 'ai', 'co', 'dev', 'app'])
const brandTld = (domain) => {
  const tld = String(domain || '').toLowerCase().replace(/\.$/, '').split('.').filter(Boolean).at(-1) || ''
  return BRAND_TLDS.has(tld) || /^[a-z]{2}$/.test(tld)
}
/**
 * A team name that names a protected brand is that brand's own only when every brand it names is the registered label
 * of one of the team's verified sign-in domains (google.com for "Google Cloud team"): anyone can call a team "Google",
 * anyone who owns example.com can verify google.example.com, and anyone can register google.lol (BRAND_TLDS).
 */
export function verifiedOrgName(name, domains = []) {
  const labels = new Set((domains || []).filter(brandTld).map(registeredLabel).filter(Boolean))
  const brands = claimedAuthority(name).filter((entry) => entry.kind === 'brand')
  if (!brands.length || !labels.size) return null
  return brands.every((entry) => labels.has(entry.word.toLowerCase().replace(/[^a-z0-9]/g, ''))) ? name : null
}
/**
 * The badge name a course's certificate carries, so every page a learner sees names the badge they will get: the
 * badge's own name when it is the course title or a short form of it (course-policy.mjs checkBadge), else the course
 * title. A Slatebox library course keeps its own name.
 */
export function issuedBadgeName(course, { library = false } = {}) {
  const asked = String(course?.badge?.name || course?.title || '').slice(0, BADGE_NAME_MAX)
  if (library) return asked
  const { problems } = checkBadge({ title: course?.title, badgeName: course?.badge?.name || course?.title, issuer: 'author', basedOn: course?.basedOn })
  return problems.some((problem) => BADGE_SHAPE.has(problem.code)) ? String(course?.title || '').slice(0, BADGE_NAME_MAX) : asked
}
/**
 * A course's badge as pages show it, named as its certificate will name it (issuedBadgeName). A drive that names a
 * library item keeps the badge's own name: only for showing it (certify checks the item itself, isLibraryCourseDrive).
 */
export function badgeView(drive, course) {
  if (!course?.badge) return null
  return { ...course.badge, name: issuedBadgeName(course, { library: typeof drive?.libraryCourse?.itemId === 'string' }) }
}
/** An author's name (a team's or a person's) as a certificate shows it: one that reads as Slatebox's own is marked. */
export function authorIssuerName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Course author'
  const plain = clean.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '')
  return plain.includes('slatebox') ? `${clean} (independent author)` : clean
}
const USER_FIELDS = { _id: 1, isAnonymous: 1, profile: 1, emails: 1, classroom: 1 }
const pickEmail = (user) => {
  const emails = Array.isArray(user?.emails) ? user.emails.filter((entry) => typeof entry?.address === 'string') : []
  return (emails.find((entry) => entry.verified) || emails[0])?.address || null
}

// A participation badge can have required activities without a single graded check.
const defaultCriteria = checks => checks.length
  ? 'Finished every required step of the course and passed its knowledge checks.'
  : 'Finished every required step of the course.'

/**
 * What issueCredential (server/credentials/core.mjs) signs for a certificate record: the achievement (the course's
 * badge, its criteria, the badge art, the course version and content hash), the learner (their email address, salted
 * and hashed in the credential, and the name /verify shows) and the record as evidence. Pure.
 * Never a DID from the account's profile: a browser writes its own profile (server/permissions.js), so a DID there
 * is one nobody proved they control, and the issuer would sign that its holder earned the course.
 */
export function credentialInput(row, user, { verifyUrl, description = null, host = PLATFORM_ISSUER }) {
  const art = badgeSvg({ name: row.badge?.name || row.course.title, title: row.course.title, projectId: row.course.projectId, color: row.badge?.color, issuer: row.issuer })
  // a course that is not Slatebox's own: the author is the issuer the credential names (signed by this server still)
  const author = row.issuedBy?.kind === 'library' ? null : {
    id: row.issuedBy?.kind === 'team' && row.orgId ? `urn:slatebox:team:${row.orgId}` : `urn:slatebox:course:${row.course.projectId}:author`,
    name: row.issuer,
    description: issuedOnNote(host),
  }
  const email = pickEmail(user)
  const achievementId = `urn:slatebox:course:${row.course.projectId}`
  const checks = Array.isArray(row.checks) ? row.checks : []
  const score = row.score?.max ? ` Score ${row.score.score} of ${row.score.max} (${row.score.percent}%).` : ''
  // each check's score, and (a certificate from the badge-check rules on) the attempt that passed it and its date
  const passedOn = (c) => (Number.isInteger(c.attempt) || c.passedAt ? ` (${[Number.isInteger(c.attempt) && `attempt ${c.attempt}`, c.passedAt && `passed ${String(c.passedAt).slice(0, 10)}`].filter(Boolean).join(', ')})` : '')
  const perCheck = checks.length ? ` Checks: ${checks.map((c) => `${c.title || c.stepId} ${c.percent}%${passedOn(c)}`).join('; ')}.` : ''
  // the sources the course was adapted from, and that their authors neither issue nor endorse it (badge-standards.mjs)
  const attribution = attributionText(row.badge?.basedOn)
  const completion = `Finished the course "${row.course.title}" (version ${row.course.version})`
  const finished = String(description || (checks.length
    ? `${completion} and passed its knowledge checks.`
    : `${completion}. ${row.badge?.criteria || ''}`.trim())).slice(0, 600)
  // a certificate moved from a school account says so (certificate-move.mjs), never which account
  const summary = row.movedAt ? `${finished} ${movedNote(row.movedAt)}` : finished
  // each knowledge check as a result the achievement may be awarded with (OB 3.0 ResultDescription: a percent, its pass
  // mark) and the learner's best passing score on it (Result)
  const resultId = (check) => `${achievementId}:check:${encodeURIComponent(check.stepId)}`
  const resultDescription = checks.filter((c) => c.stepId).map((c) => ({
    id: resultId(c), name: c.title || 'Knowledge check', resultType: 'Percent', valueMin: '0', valueMax: '100', ...(Number.isFinite(c.passMark) && { requiredValue: String(c.passMark) }),
  }))
  return {
    achievement: {
      id: achievementId,
      achievementType: 'CertificateOfCompletion',
      name: row.badge?.name || row.course.title,
      description: attribution ? `${summary} ${attribution}` : summary,
      // the author's criteria and the rules every check was held to (assessment.mjs assessmentNarrative): a certificate
      // issued before the rules (its checks carry no attempts) says the criteria alone, as it did
      criteria: { narrative: checks.some((c) => Number.isInteger(c.attempts)) ? assessmentNarrative({ criteria: row.badge?.criteria, checks, ...(checks.every((c) => c.review === true) && { said: SAID_BETWEEN_ATTEMPTS }) }) : (row.badge?.criteria || defaultCriteria(checks)) },
      image: { id: `data:image/svg+xml;base64,${Buffer.from(art, 'utf8').toString('base64')}`, caption: `Badge: ${row.badge?.name || row.course.title}` },
      version: String(row.course.version ?? 0),
      otherIdentifier: [
        { identifier: row.course.projectId, identifierType: 'systemId' },
        ...(row.course.contentHash ? [{ identifier: `sha256:${row.course.contentHash}`, identifierType: 'ext:CourseContentHash' }] : []),
      ],
      tag: [row.course.title],
      ...(Array.isArray(row.badge?.alignment) && row.badge.alignment.length && { alignment: row.badge.alignment }),
      ...(row.course.language && { inLanguage: row.course.language }),
      ...(resultDescription.length && { resultDescription }),
    },
    recipient: { ...(email && { email }), ...(row.learner?.name && { name: row.learner.name }) },
    // a passed check is Completed (OB 3.0 ResultStatus), its percent beside it: the two never come apart
    results: checks.filter((c) => c.stepId).map((c) => ({ resultDescription: resultId(c), value: String(c.percent), status: 'Completed' })),
    evidence: [{
      id: verifyUrl,
      name: `Certificate record: ${row.course.title}`,
      genre: 'Course certificate record',
      narrative: `Certificate ${row._id}, place ${row.seq} in the course's chain of certificates. Record SHA-256 ${row.entryHash}; chain ${row.chain}.${score}${perCheck}`,
    }],
    // how a wallet lists it: the course line, and the badge as a picture at an address (the PNG /verify serves)
    display: { description: summary, image: `${verifyUrl}/badge.png` },
    issuedOn: row.issuedAt,
    ...(row.expiresAt && { expires: row.expiresAt }),
    ref: CREDENTIAL_REF(row._id),
    ...(author && { author }),
  }
}

/**
 * deps:
 *   store            createCertificateStore
 *   users            Meteor.users (raw): the learner's name and whether they are a guest
 *   attempts         createLearnAttempts (mine: a learner's attempts at one check)
 *   record(entry)    audit.record (learn.credential_issued)
 *   lastIssued({ projectId, orgId })  lastIssuedFrom, or null
 *   recertFor(projectId, userId) → months | null   the learner's assignment's (assignments.mjs)
 *   teamName(orgId) → the team's name, the issuer of a team's course (the project owner's name otherwise)
 *   libraryCourse(drive) → whether the drive is a Slatebox library course (course-pack.mjs isLibraryCourseDrive)
 *   teamDomains(orgId) → [domain]  the team's verified sign-in domains (server/sso), for a team named like a brand
 *   newId() now() origin()
 */
/** A certificate's sharing choices as its holder reads them: the name is off unless they turned it on. */
export const sharingOf = (row) => ({ showName: row?.share?.showName === true })

export function createCertificates({ store, users, attempts, record = async () => null, lastIssued = null, recertFor = async () => null, teamName = async () => '', libraryCourse = async () => false, platformIssuer = () => PLATFORM_ISSUER, completionRecords = () => false, teamDomains = async () => [], newId = () => randomBytes(18).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 24).padEnd(24, 'x'), now = () => Date.now(), origin = () => '', credentials = null, linkedInOrganizationId = () => null, canRevoke = async () => false, onIssued = null, moves = null, schoolOf = null, log = (message, detail) => console.error(message, detail) }) { // eslint-disable-line no-console
  if (!store || !users || !attempts) throw new Error('createCertificates needs store, users and attempts')
  const verifyUrl = (id) => (origin() ? new URL(`/verify/${id}`, origin()).href : `/verify/${id}`)

  /** A certificate as anyone with its address reads it: never the learner's account id. */
  function view(row, chain = null) {
    const at = now()
    const expiresAt = iso(row.expiresAt)
    // a server with no signing key (completionRecords) issues a plain completion record, never something that reads as a
    // verifiable badge; one already signed stays a certificate
    const unsigned = !row.credential?.id && completionRecords()
    const out = {
      certificateId: row._id,
      kind: unsigned ? 'completion-record' : 'certificate',
      ...(unsigned && { note: completionRecordNote(row.issuer) }),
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
      revoked: Boolean(row.revokedAt),
      revokedAt: iso(row.revokedAt),
      // moved here from a school account: when, never from which (movedFrom stays out of every answer)
      ...(row.movedAt && { moved: { at: iso(row.movedAt), note: movedNote(row.movedAt) } }),
      // moved away to its holder's own account: that it did, never where
      ...(row.movedAway && { movedAway: true }),
      credential: row.credential?.id
        ? { id: row.credential.id, url: row.credential.url, json: verifyUrl(row._id) + '/credential.json', png: verifyUrl(row._id) + '/credential.png', svg: verifyUrl(row._id) + '/credential.svg' }
        : null,
    }
    // only a library course (the server's flag, kept in the record's hash) is Slatebox's: never the issuer's name
    const library = row.issuedBy?.kind === 'library'
    out.issuedBy = { name: row.issuer, kind: row.issuedBy?.kind ?? null, library }
    // Slatebox's own LinkedIn page for a library course; any other course names its author (organizationName)
    const organizationId = library ? linkedInOrganizationId() : null
    out.linkedInUrl = linkedInAddUrl(out, { organizationId })
    return out
  }

  /** Who issues a drive's course certificates: Slatebox (a library course), the project's team, or its owner. */
  async function issuerOf(drive) {
    if (await libraryCourse(drive)) return { name: platformIssuer() || PLATFORM_ISSUER, issuedBy: { kind: 'library' } }
    const team = drive.orgId ? String((await teamName(drive.orgId)) || '').trim() : ''
    if (team) return { name: authorIssuerName(team), raw: team, issuedBy: { kind: 'team' } }
    const owner = drive.ownerId ? await users.findOne({ _id: drive.ownerId }, { projection: USER_FIELDS }) : null
    // an account with no name yet (an email-only sign-up) is shown as "A Slatebox user": never its issuer name, which
    // the badge rules refuse (it says Slatebox), so it issues as "Course author" until the person adds a name
    const ownerName = owner && !owner.isAnonymous ? shownNameOf(owner) : ''
    const own = ownerName === UNNAMED_AUTHOR ? '' : ownerName
    const name = authorIssuerName(own)
    return { name, raw: own || name, issuedBy: { kind: 'person' } }
  }

  /**
   * What a course's certificate says and whether it may be issued at all (the badge and issuer rules, course-policy.mjs
   * checkBadge): → { issuer, issuedBy, library, badgeName, problems: [{ code, field, message }], renamed }. problems:
   * what refuses it (a title, badge or issuer claiming an authority); renamed: the badge is issued under the title.
   */
  async function policyOf(drive, course) {
    const issuer = await issuerOf(drive)
    if (issuer.issuedBy.kind === 'library') return { issuer: issuer.name, issuedBy: issuer.issuedBy, library: true, badgeName: issuedBadgeName(course, { library: true }), problems: [], renamed: false }
    const verifiedOrg = issuer.issuedBy.kind === 'team' ? verifiedOrgName(issuer.raw, await teamDomains(drive.orgId)) : null
    const checked = checkBadge({ title: course?.title, badgeName: course?.badge?.name || course?.title, issuer: issuer.raw, verifiedOrg, criteria: course?.badge?.criteria, basedOn: course?.basedOn })
    const badgeName = issuedBadgeName(course)
    return {
      issuer: issuer.name,
      issuedBy: issuer.issuedBy,
      library: false,
      badgeName,
      problems: checked.problems.filter((problem) => !BADGE_SHAPE.has(problem.code)),
      renamed: badgeName !== issuedBadgeName(course, { library: true }),
    }
  }

  /** A record as /verify shows it: initials only for a student under 13 or of unknown age (also one issued before). */
  async function shown(row) {
    if (!row?.learner?.userId) return row
    const user = await users.findOne({ _id: row.learner.userId }, { projection: USER_FIELDS })
    return user && initialsOnly(user) ? { ...row, learner: { ...row.learner, name: initialsOf(user) } } : row
  }

  /** "verified by": the signer of a credential that checks out, else this server for a record whose chain does. */
  function verifiedBy(shownRecord) {
    const check = shownRecord.credentialCheck
    if (check) return check.ok ? check.signedBy : null
    if (shownRecord.chainOk === false) return null
    try {
      return new URL(shownRecord.verifyUrl).host || null
    } catch {
      return null
    }
  }

  /** Every credential of a record (the one linked, and any under its ref), erased with its stored signed copy. */
  async function eraseCredentialsOf(row) {
    if (!credentials?.eraseCredential) return
    const ids = new Set([row.credential?.id, ...(await credentials.findByRef?.(CREDENTIAL_REF(row._id)) ?? []).map((entry) => entry.id ?? entry._id)].filter(Boolean))
    for (const id of ids) await credentials.eraseCredential(id, { reason: 'The certificate no longer exists.' }) // eslint-disable-line no-restricted-syntax, no-await-in-loop
  }

  /**
   * One moved certificate erased with the account it moved to: every credential under its ref (their stored signed
   * copies too), then the record. Safe to repeat: a record erased already only loses what is left of its credentials.
   * The school's log names the course and the place in the chain: never the new id, never the person (actor Slatebox).
   */
  async function eraseMovedCopy(row) {
    if (!row?.movedFrom) return false
    await eraseCredentialsOf(row)
    const erased = await store.erase(row._id, new Date(now()))
    // once more after the record is gone: one a page linked between the two steps goes too
    await eraseCredentialsOf(row)
    if (!erased) return false
    await record({
      action: 'learn.credential_erased',
      actor: { kind: 'system' },
      target: { type: 'project', id: row.course.projectId, name: row.course.title },
      ...(row.orgId && { orgId: row.orgId }),
      details: { projectId: row.course.projectId, seq: row.seq },
    })
    return true
  }

  /** The signed credential for a record, issued now when it has none (once: by its ref). Never fails the caller. */
  async function attachCredential(row, user) {
    if (!row || !credentials?.ready?.() || row.credential?.id || row.revokedAt || row.movedAway) return row?.credential ?? null
    if (!user || user.isAnonymous || !mayHoldCredential(user)) return null
    try {
      const ref = CREDENTIAL_REF(row._id)
      let found = (await credentials.findByRef(ref)).find((entry) => !entry.revokedAt)
      if (!found) {
        const issued = await credentials.issueCredential(credentialInput(row, user, { verifyUrl: verifyUrl(row._id), description: row.course.summary, host: platformIssuer() }))
        found = { id: issued.id, url: issued.url }
      }
      const link = { id: found.id, url: found.url }
      // only while the record is not revoked: one revoked meanwhile gets its credential revoked as well
      if (!(await store.setCredential(row._id, link))) {
        // erased meanwhile (its account deleted): the credential goes too, its stored signed copy with the name included
        if ((await store.byId(row._id))?.kind === 'erased' && credentials.eraseCredential) await credentials.eraseCredential(found.id, { reason: 'The certificate no longer exists.' })
        else await credentials.revokeCredential(found.id, { reason: 'The certificate was revoked.' })
        return null
      }
      row.credential = link
      return link
    } catch (error) {
      log('[learn] signed credential', error?.message)
      return null
    }
  }

  /** What /verify says of a record's signed credential: checked against the issuer's published keys and status list. */
  async function credentialCheck(row) {
    if (!row.credential?.id || !credentials) return null
    const json = await credentials.getCredential(row.credential.id)
    if (!json) return { ok: false, revoked: null, signedBy: null, issuer: null, key: null, problems: [{ code: 'not_found', message: 'The signed credential is missing.' }] }
    const check = await credentials.verifyCredential(json)
    const issuerId = typeof json.issuer === 'string' ? json.issuer : json.issuer?.id
    return { ok: check.ok, revoked: check.revoked ?? null, signedBy: signerOf(issuerId), issuer: issuerId ?? null, key: check.key?.id ?? null, problems: check.problems }
  }

  /** A record with what its signed credential says and who vouches for it. chain: what was checked of the record itself. */
  async function checkedView(row, chain) {
    const out = { ...view(await shown(row), chain), credentialCheck: await credentialCheck(row) }
    out.issuedBy = { ...out.issuedBy, verifiedBy: verifiedBy(out) }
    return out
  }

  // (those who ask while a course's chain is being read share that one reading; nothing of it is kept afterwards)
  const chains = new Map()
  function chainFor(row) {
    const key = `${row.chainId} ${row.orgId ?? ''}`
    if (!chains.has(key)) {
      chains.set(key, (async () => {
        const rows = await store.all(row.chainId)
        const logged = lastIssued ? await lastIssued({ projectId: row.chainId, orgId: row.orgId ?? null }) : null
        return verifyRecords(rows, { now: now(), logged })
      })().finally(() => chains.delete(key)))
    }
    return chains.get(key)
  }

  /** A record on its own: its content is what was issued, and its link follows from it. Reads nothing. */
  const standsAlone = (row) => ({ ok: recordHash(row) === row.entryHash && chainOf(row.previous, row.entryHash) === row.chain })

  /**
   * The certificate a learner earned for a course, issued now when they have earned one and hold none in force.
   * → { certificate (view), issued: true|false } or { refused: code, message, certificate? } (nothing to issue; the
   * lapsing or lapsed one they hold, when they hold one).
   */
  async function certify({ drive, course, learner, steps = {}, via = 'app' }) {
    if (!learner?.userId) return { refused: 'registration_required', message: 'Create an account to earn the certificate. Your progress comes with you.' }
    // an agent's request never earns a certificate, not even for the person it acts for (Learn rule)
    if (via !== 'app') return { refused: 'agent_attempt', message: 'An agent cannot earn a certificate for you. Finish the course yourself in Slatebox to earn it.' }
    const user = await users.findOne({ _id: learner.userId }, { projection: USER_FIELDS })
    if (!user || user.isAnonymous) return { refused: 'registration_required', message: 'Create an account to earn the certificate. Your progress comes with you.' }
    if (!course?.path?.length || !deriveProgress(course, steps).complete) return { refused: 'not_complete', message: 'Finish every required step first.' }
    const latest = await store.latestFor(drive._id, user._id)
    if (latest?.revokedAt) return { refused: 'revoked', message: 'Your certificate for this course was revoked. Ask the course\'s managers about it.', certificate: view(latest), issued: false }
    // a step an agent marked seen for the learner is not theirs: they open it themselves to count it
    const byAgent = (course.path || []).find((step) => step.required !== false && steps?.[step.stepId]?.via === 'agent')
    if (byAgent) return { refused: 'agent_attempt', message: `"${byAgent.title || 'A step'}" was marked done by an agent. Open it yourself to earn the certificate.`, stepId: byAgent.stepId }
    const lapses = latest?.expiresAt ? new Date(latest.expiresAt).getTime() : null
    // one in force: that one (and a lapsing one only once its renewal window opened)
    if (latest && (lapses === null || now() < lapses - RENEW_DAYS * DAY)) {
      await attachCredential(latest, user)
      return { certificate: view(latest), issued: false }
    }
    const since = latest ? lapses - RENEW_DAYS * DAY : 0
    // nothing new to issue: the one the learner holds (lapsing or lapsed) is still theirs to see
    const refuse = (refusal) => (latest ? { ...refusal, certificate: view(latest), issued: false } : refusal)

    // every required check passed by the learner's own attempt, in the app (since the renewal window opened)
    const checks = []
    // a course taken in the course player (its drive 'lib:<itemId>', enrollments.mjs courseKey) is held to the badge-check
    // rules on the server; a project course's checks on ordinary slates are not (yet), so its credential never claims them
    const enforced = String(drive?._id || '').startsWith('lib:')
    for (const step of course.path.filter((item) => item.kind === 'check' && item.required !== false)) {
      const docs = (await attempts.mine(step.slateId, step.boardId || 'main', learner)).filter((doc) => doc.state === 'submitted')
      const mark = passMarkOf(course, step)
      // where the badge-check rules hold, only a pass within them (never one made during a cool-off: assessment.mjs)
      const withinRules = enforced ? passedWithinRules(docs, assessmentPolicy(course, step)) : () => true
      const reached = (doc) => percentOf(doc.score, doc.max) >= mark && new Date(doc.submittedAt || 0).getTime() >= since
      const own = docs.filter((doc) => doc.via === 'app' && reached(doc) && withinRules(doc))
      if (!own.length) {
        if (docs.some((doc) => doc.via !== 'app' && reached(doc))) {
          return refuse({ refused: 'agent_attempt', message: `"${step.title || 'A knowledge check'}" was passed only by an agent's practice. Take it yourself to earn the certificate.`, stepId: step.stepId })
        }
        return refuse({ refused: since ? 'renew_checks' : 'not_passed', message: since ? 'Pass the knowledge checks again to renew the certificate.' : 'Pass every knowledge check first.', stepId: step.stepId })
      }
      const best = own.reduce((top, doc) => (percentOf(doc.score, doc.max) > percentOf(top.score, top.max) ? doc : top))
      // the attempt that passed it and when; and, where the server holds the badge-check rules (a library or public course
      // taken in the course player: assessment.mjs, enrollments.mjs), those rules, which the credential then states
      const rules = enforced ? assessmentPolicy(course, step) : null
      checks.push({
        stepId: step.stepId, title: step.title || '', score: best.score, max: best.max, percent: percentOf(best.score, best.max), passMark: mark, attemptId: best._id,
        ...(Number.isInteger(best.n) && { attempt: best.n }), ...(best.submittedAt && { passedAt: new Date(best.submittedAt).toISOString() }),
        ...(rules && { attempts: rules.attempts, coolOffHours: rules.coolOffHours }),
        // passed where every counted attempt before it named the lessons to look at again (enrollments.mjs): said on it
        ...(rules && best.rules >= CHECK_RULES && docs.every((doc) => doc.counted !== true || doc.rules >= CHECK_RULES || new Date(doc.submittedAt || 0) > new Date(best.submittedAt || 0)) && { review: true }),
      })
    }
    const score = checks.reduce((sum, c) => sum + c.score, 0)
    const max = checks.reduce((sum, c) => sum + c.max, 0)
    // the badge and issuer rules: a course claiming an authority it does not have earns nobody its certificate
    const policy = await policyOf(drive, course)
    if (policy.problems.length) {
      return refuse({ refused: CERTIFICATE_POLICY, message: policyHeldMessage(policy), problems: policy.problems })
    }
    const months = (await recertFor(drive._id, user._id)) ?? course.recertMonths ?? 0
    const issuer = policy
    // the badge standards (badge-standards.mjs): the course's own, else a library course's (kept beside its entry)
    const standards = policy.library ? libraryBadgeStandards(drive.libraryCourse?.itemId) : null
    // checked again here (only web addresses reach /verify's links): a malformed entry is left out, never in the way
    const safely = (clean, value, fallback) => {
      try { return clean(value) } catch { return fallback }
    }
    const own = { alignment: safely(cleanAlignment, course.badge?.alignment, []), basedOn: safely(cleanBasedOn, course.badge?.basedOn, []), language: safely(cleanLanguage, course.language, null) }
    const alignment = own.alignment.length ? own.alignment : standards?.alignment
    const basedOn = own.basedOn.length ? own.basedOn : standards?.basedOn
    const language = own.language || standards?.language || null
    const badge = {
      name: policy.badgeName,
      color: badgeColor(course.badge?.color),
      ...(course.badge?.icon && { icon: course.badge.icon }),
      criteria: String(course.badge?.criteria || defaultCriteria(checks)).slice(0, 300),
      ...(alignment?.length && { alignment: structuredClone(alignment) }),
      ...(basedOn?.length && { basedOn: structuredClone(basedOn) }),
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
        // never an email address: /verify shows this name (initials only for a student under 13 or of unknown age)
        learner: { userId: user._id, name: shownNameOf(user) },
        course: { projectId: drive._id, title: course.title, version: course.version || 0, contentHash: course.contentHash || null, ...(language && { language }) },
        badge,
        score: { score, max, percent: max ? percentOf(score, max) : 100 },
        checks: checks.map(({ attemptId: _a, ...rest }) => rest),
        steps: deriveProgress(course, steps).required,
        issuedAt: at,
        ...(expiresAt && { expiresAt }),
        issuer: String(issuer.issuer).slice(0, 120),
        issuedBy: issuer.issuedBy,
        ...(latest && { renews: latest._id }),
        issueKey,
        attemptIds: checks.map((c) => c.attemptId),
      }
      row.entryHash = recordHash(row)
      row.chain = chainOf(row.previous, row.entryHash)
      const kept = await store.insert(row)
      if (kept === 'issued') {
        const made = await store.byIssueKey(issueKey)
        await attachCredential(made, user)
        return { certificate: view(made), issued: false }
      }
      if (kept === 'seq') continue
      await record({
        action: 'learn.credential_issued',
        target: { type: 'project', id: drive._id, name: course.title },
        ...(drive.orgId && { orgId: drive.orgId }),
        details: { certificateId: row._id, projectId: drive._id, seq: row.seq, chain: row.chain, revision: row.course.version, count: row.score.percent, ...(latest && { mode: 'renewed' }) },
      })
      await attachCredential(row, user)
      // the growth funnel's certificate-issued (learn/meteor.js): fire and forget, never fails the certificate
      if (typeof onIssued === 'function') {
        try { Promise.resolve(onIssued({ drive, userId: user._id })).catch(() => {}) } catch { /* never in the way */ }
      }
      return { certificate: view(row), issued: true }
    }
    throw new LearnError(409, 'busy', 'Several certificates were issued for this course at the same moment. Try again.')
  }

  // moving a class account's certificates to its holder's own account (certificate-move.mjs), where a store is given
  const move = moves ? createCertificateMove({ store, moves, users, credentials, record, schoolOf, attachCredential, eraseCopy: eraseMovedCopy, newId, now, log }) : null

  return {
    certify,
    move,
    policyOf,
    view,
    chainFor,
    verifyUrl,

    /** A certificate by its id, as anyone with its address reads it (with its chain and its signed credential checked), or null. */
    async publicRecord(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return null
      const row = await store.byId(id)
      if (!row || row.kind !== 'certificate' || row.movedAway) return null
      return checkedView(row, await chainFor(row))
    },

    /**
     * A certificate by its id for the files made of it (the paper, the picture, the badge): that one row, checked on its own,
     * never the rest of its course's chain. All else is as the page has it, 'verified by' too. However many a class downloads,
     * each costs one read of its record.
     */
    async fileRecord(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return null
      const row = await store.byId(id)
      return !row || row.kind !== 'certificate' || row.movedAway ? null : checkedView(row, standsAlone(row))
    },

    /** A certificate's signed credential (the JSON), with its record, for the downloads on /verify; null when it has none. */
    async credentialFor(id) {
      if (!CERTIFICATE_ID.test(String(id || '')) || !credentials) return null
      const row = await store.byId(id)
      if (!row || row.kind !== 'certificate' || row.movedAway || !row.credential?.id) return null
      const credential = await credentials.getCredential(row.credential.id)
      return credential ? { record: view(row), credential } : null
    },

    /**
     * Whether a certificate with this id was erased (its school account deleted), or moved and then deleted with the
     * account it moved to: /verify says it no longer exists.
     */
    async erased(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return false
      const row = await store.byId(id)
      if (row?.kind === 'erased') return true
      return row?.kind === 'certificate' && Boolean(row.movedAway) && !(await store.byIssueKey(`moved:${id}`))
    },

    /** Whether a certificate moved to its holder's own account (and is there): /verify says only that, no link, no name. */
    async movedAway(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return false
      const row = await store.byId(id)
      return row?.kind === 'certificate' && Boolean(row.movedAway) && Boolean(await store.byIssueKey(`moved:${id}`))
    },

    /**
     * A school deleted this student's account (roster/student-removal.mjs, on day 30 or at once): every certificate they
     * earned is erased, its signed credential revoked and its stored copy removed first. A failure is thrown, so the
     * account stays and the next run finishes it. → how many were erased.
     */
    async eraseLearner(userId) {
      if (typeof userId !== 'string' || !userId) throw new TypeError('eraseLearner needs the id of one account.')
      let count = 0
      for (const row of await store.forLearner(userId)) { // eslint-disable-line no-restricted-syntax
        if (row.kind !== 'certificate') continue // eslint-disable-line no-continue
        await eraseCredentialsOf(row) // eslint-disable-line no-await-in-loop
        const erased = await store.erase(row._id, new Date(now())) // eslint-disable-line no-await-in-loop
        // once more after the record is gone: one a page linked between the two steps goes too
        await eraseCredentialsOf(row) // eslint-disable-line no-await-in-loop
        if (erased) {
          count += 1
          // the log names the course and the place in its chain, never the person
          await record({ // eslint-disable-line no-await-in-loop
            action: 'learn.credential_erased',
            target: { type: 'project', id: row.course.projectId, name: row.course.title },
            ...(row.orgId && { orgId: row.orgId }),
            details: { certificateId: row._id, projectId: row.course.projectId, seq: row.seq },
          })
        }
      }
      return count
    },

    /**
     * An account certificates were moved to is deleted (owner, 2026-12-23): the certificates moved to it go with it, on
     * every path that deletes an account (learn/student-certificates.mjs). The ones it earned itself stay, as before.
     * The school's log names the course and the place in the chain: never the new id, and never the person (the actor
     * is Slatebox, not the account being deleted). A failure is thrown, so the account stays. → how many were erased.
     */
    async eraseMovedTo(userId) {
      if (typeof userId !== 'string' || !userId) throw new TypeError('eraseMovedTo needs the id of one account.')
      let count = 0
      for (const row of await store.forLearner(userId)) { // eslint-disable-line no-restricted-syntax
        if (row.kind === 'certificate' && row.movedFrom && (await eraseMovedCopy(row))) count += 1 // eslint-disable-line no-await-in-loop
      }
      return count
    },

    /** learn.getCertificate: anyone with its id; mine says it is the caller's own. */
    async get(principal, { certificateId }) {
      const row = CERTIFICATE_ID.test(String(certificateId || '')) ? await store.byId(certificateId) : null
      if (!row || row.kind !== 'certificate') throw new LearnError(404, 'not_found', 'There is no certificate with this id.')
      if (row.movedAway) {
        // moved, then deleted with the account it moved to: as one that no longer exists
        if (!(await store.byIssueKey(`moved:${row._id}`))) throw new LearnError(404, 'not_found', 'There is no certificate with this id.')
        throw new LearnError(410, 'moved', `${MOVED_WORDS.title}. ${MOVED_WORDS.lead}`)
      }
      const mine = Boolean(principal?.userId) && row.learner?.userId === principal.userId
      // the learner reading their own: its signed credential is issued now if signing was off when they earned it
      if (mine && principal.kind !== 'guest' && !row.credential?.id && !row.revokedAt) {
        const user = await users.findOne({ _id: row.learner.userId }, { projection: USER_FIELDS })
        if (user && !user.isAnonymous) await attachCredential(row, user)
      }
      const json = row.credential?.id && credentials ? await credentials.getCredential(row.credential.id) : null
      return { certificate: { ...view(await shown(row), await chainFor(row)), mine, ...(mine && { sharing: sharingOf(row) }), credentialCheck: await credentialCheck(row), ...(json && { credentialJson: json }) } }
    },

    /**
     * learn.revokeCertificate: a manager or the owner of the course's project, or an admin of its team, revokes a
     * certificate. The record is marked (outside its hash, so the chain still checks) and its signed credential's bit
     * is set in the status list: /verify and every verifier then say revoked. Once: revoking again changes nothing.
     */
    async revoke(principal, { certificateId, reason = null }) {
      if (!principal?.userId || principal.kind === 'guest') throw new LearnError(401, 'unauthorized', 'Sign in to revoke a certificate.')
      const row = CERTIFICATE_ID.test(String(certificateId || '')) ? await store.byId(certificateId) : null
      if (!row || row.kind !== 'certificate') throw new LearnError(404, 'not_found', 'There is no certificate with this id.')
      if (!(await canRevoke(principal, row))) throw new LearnError(403, 'forbidden', 'Only a manager or the owner of the course\'s project, or an admin of its team, can revoke its certificates.')
      // moved to its holder's own account: no school revokes it by its own id (while the class account is there, the
      // school revokes the one it knows and the move carries it over; once that account is gone, nobody can)
      if (row.movedFrom) throw new LearnError(403, 'moved', 'This certificate belongs to its holder\'s own account now. Revoke the one from the class account instead.')
      const why = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null
      // the credential's bit first, and whether or not the server can sign now (the status list is set without the
      // key): if it fails, nothing is marked and revoking again does it all
      if (row.credential?.id && credentials) await credentials.revokeCredential(row.credential.id, { reason: why })
      const changed = await store.revoke(row._id, { revokedAt: new Date(now()), revokedBy: principal.userId, ...(why && { revocationReason: why }) })
      // a credential linked between the read above and the mark (attachCredential) is revoked too
      const marked = await store.byId(row._id)
      if (marked?.credential?.id && marked.credential.id !== row.credential?.id && credentials) await credentials.revokeCredential(marked.credential.id, { reason: why })
      if (changed) {
        await record({
          action: 'learn.credential_revoked',
          target: { type: 'project', id: row.course.projectId, name: row.course.title },
          ...(row.orgId && { orgId: row.orgId }),
          details: { certificateId: row._id, projectId: row.course.projectId, seq: row.seq },
        })
      }
      // moved (or moving) to its holder's own account: the copy is revoked too, even when this one was already, and even
      // before the move marked this one (certificate-move.mjs; nothing happens when there is no copy)
      if (move) await move.passOnRevoke(row._id)
      return { certificate: view(marked), already: !changed }
    },

    /** learn.certificates: the caller's own certificates, newest first (one course's with projectId). */
    async mine(principal, { projectId = null } = {}) {
      if (!principal?.userId || principal.kind === 'guest') return { certificates: [] }
      const rows = (await store.forLearner(principal.userId)).filter((row) => !projectId || row.course.projectId === projectId)
      return { certificates: rows.slice(0, 200).map((row) => ({ ...view(row), sharing: sharingOf(row) })) }
    },

    /**
     * learn.setCertificateSharing: the holder (only) chooses whether their name is on the badge's share card
     * (/verify/<id>/share.png) and its live README badge (/badges/<id>.svg). Off unless they turn it on. A student
     * under 13 or of unknown age is shown by initials and never by name.
     */
    async setSharing(principal, { certificateId, showName }) {
      if (!principal?.userId || principal.kind === 'guest') throw new LearnError(401, 'unauthorized', 'Sign in to change how your badge is shared.')
      const row = CERTIFICATE_ID.test(String(certificateId || '')) ? await store.byId(certificateId) : null
      if (!row || row.kind !== 'certificate') throw new LearnError(404, 'not_found', 'There is no certificate with this id.')
      if (row.learner?.userId !== principal.userId) throw new LearnError(403, 'forbidden', 'Only the person who earned a certificate can change how it is shared.')
      const want = showName === true
      if (want) {
        const user = await users.findOne({ _id: principal.userId }, { projection: USER_FIELDS })
        if (!user || initialsOnly(user)) throw new LearnError(403, 'forbidden', 'Your name can\'t be shown on a badge picture from this account.')
      }
      const share = { showName: want, at: new Date(now()) }
      await store.setShare(row._id, share)
      return { certificateId: row._id, sharing: sharingOf({ share }) }
    },

    /** A certificate's Add to LinkedIn address and issuer (Claim your badge after a reload); null when revoked or missing. */
    async shareOf(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return null
      const row = await store.byId(id)
      if (!row || row.kind !== 'certificate' || row.revokedAt || row.movedAway) return null
      const out = view(row)
      return { linkedInUrl: out.linkedInUrl, issuer: out.issuedBy.name }
    },

    /**
     * What a share picture shows of a certificate (the share card and the live README badge): the record as anyone
     * reads it, and the learner's name only when its holder turned that on. null: no such certificate.
     */
    async forPicture(id) {
      if (!CERTIFICATE_ID.test(String(id || ''))) return null
      const row = await store.byId(id)
      if (!row || row.kind !== 'certificate' || row.movedAway) return null
      const record = view(await shown(row))
      return { record, name: sharingOf(row).showName ? record.learner.name : null }
    },
  }
}
