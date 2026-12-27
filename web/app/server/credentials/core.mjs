// Certificates as Open Badges 3.0 credentials (1EdTech OB 3.0 = W3C Verifiable Credentials Data
// Model 2.0, type OpenBadgeCredential), signed by this issuer with an eddsa-rdfc-2022 Data Integrity
// proof, revocable through a Bitstring Status List, with an Open Badges 2.0 hosted copy for older
// tools. A library: no Meteor, no UI. server/credentials/meteor.js wires it to MongoDB and settings;
// a Learn course (or anything else) calls issueCredential and links to /credentials/<id>.
//
//   issueCredential({ achievement, recipient, evidence, results, issuedOn, expires, ref, author, display }) -> { id, url, credential }
//     achievement may carry alignment, resultDescription, inLanguage; results are the AchievementSubject's Result
//     entries (each naming one of the achievement's resultDescription ids); display { description?, image? } is how a
//     wallet lists the credential. Every credential names the OB 3.0 JSON schema (credentialSchema) it validates against.
//     author { id, name, url?, description? }: who issued it when that is not this server's issuer (a team or a
//     person whose course this server hosts). The credential stays SIGNED by this server's DID (it attests the record
//     is genuine), but its issuer profile and the achievement's creator name the author, never this server's name.
//   verifyCredential(jsonOrObject) -> { ok, problems: [{ code, message }], summary, key, revoked }
//   verifyLinked(url) -> the same, for a credential at an address
//   revokeCredential(id, { reason }) -> { revoked, already }
//   hostedPage(id) -> what /verify shows for a credential this server issued
//   ob2Assertion(id) / ob2BadgeClass(id) / ob2Issuer() -> Open Badges 2.0 hosted JSON
//   statusListCredential(listId) -> the signed status list
//   didDocument() -> the issuer's DID document (public keys only)
//
// The private key stays inside the key ring (keys.mjs); nothing this module returns holds it.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { checkProof, OB_V3, OB_V3_EXTENSIONS, signDocument, VC_V2 } from './proofs.mjs'
import { didDocument as buildDidDocument } from './did.mjs'
import { bitAt, decodeList, encodeList } from './status-list.mjs'

export const NOT_READY = 'Certificates are not set up on this server yet: it has no signing key.'
export const OB2_CONTEXT = 'https://w3id.org/openbadges/v2'
export const MAX_CREDENTIAL_BYTES = 512 * 1024
const STATUS_TTL_MS = 5 * 60_000
const OB3_CONTEXTS = new Set([
  'https://purl.imsglobal.org/spec/ob/v3p0/context.json',
  'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.1.json',
  'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.2.json',
  OB_V3,
])
// The only contexts a certificate checked here may use, by address: the vendored ones it is signed with.
const SIGNED_CONTEXTS = new Set([VC_V2, OB_V3, OB_V3_EXTENSIONS])
const ID = /^[A-Za-z0-9_-]{6,64}$/
// OB 3.0 IdentifierTypeEnum, and its ext: extensions.
const IDENTIFIER_TYPE = /^(name|sourcedId|systemId|productId|userName|accountId|emailAddress|nationalIdentityNumber|isbn|issn|lisSourcedId|oneRosterSourcedId|sisSourcedId|ltiContextId|ltiDeploymentId|ltiToolId|ltiPlatformId|ltiUserId|identifier|ext:[A-Za-z0-9._-]+)$/
// The 1EdTech OB 3.0 AchievementCredential JSON schema a credential names (credentialSchema), as the spec's examples do.
export const OB3_SCHEMA = Object.freeze({ id: 'https://purl.imsglobal.org/spec/ob/v3p0/schema/json/ob_v3p0_achievementcredential_schema.json', type: '1EdTechJsonSchemaValidator2019' })
// OB 3.0 AlignmentTargetType, ResultType and ResultStatusType: the enumerations, and their ext: extensions.
const ALIGNMENT_TYPE = /^(ceasn:Competency|ceterms:Credential|CFItem|CFRubric|CFRubricCriterion|CFRubricCriterionLevel|CTDL|ext:[A-Za-z0-9._-]+)$/
const RESULT_TYPE = /^(GradePointAverage|LetterGrade|Percent|PerformanceLevel|PredictedScore|RawScore|Result|RubricCriterion|RubricCriterionLevel|RubricScore|ScaledScore|Status|ext:[A-Za-z0-9._-]+)$/
const RESULT_STATUS = new Set(['Completed', 'Enrolled', 'Failed', 'InProgress', 'OnHold', 'Provisional', 'Withdrew'])
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/
const ACHIEVEMENT_TYPES = new Set(['Achievement', 'ApprenticeshipCertificate', 'Assessment', 'Assignment', 'AssociateDegree', 'Award', 'Badge', 'BachelorDegree', 'Certificate', 'CertificateOfCompletion', 'Certification', 'CommunityService', 'Competency', 'Course', 'CoCurricular', 'Degree', 'Diploma', 'DoctoralDegree', 'Fieldwork', 'GeneralEducationDevelopment', 'JourneymanCertificate', 'LearningProgram', 'License', 'Membership', 'ProfessionalDoctorate', 'QualityAssuranceCredential', 'MasterCertificate', 'MasterDegree', 'MicroCredential', 'ResearchDoctorate', 'SecondarySchoolDiploma'])

export class CredentialError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Who a did:web issuer is, by its host (did:web:slatebox.com -> slatebox.com), else the DID itself. */
export function signerOf(did) {
  const match = /^did:web:([^:]+)/.exec(String(did || ''))
  return match ? decodeURIComponent(match[1]) : String(did || '')
}

const problem = (code, message) => ({ code, message })
const text = (value, max = 4000) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null)
const iso = (value, what) => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new CredentialError(400, 'invalid', `${what} is not a date.`)
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}
const isUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'urn:' || url.protocol === 'did:'
  } catch {
    return false
  }
}
const isWeb = (value) => typeof value === 'string' && /^https?:\/\//.test(value) && isUrl(value)
const isImage = (value) => isUrl(value) || /^data:image\/(png|svg\+xml|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value || '')
const hashIdentity = (value, salt) => 'sha256$' + createHash('sha256').update(value + salt).digest('hex')
const asList = (value) => (Array.isArray(value) ? value : value == null ? [] : [value])

// A Profile (OB 3.0) for an author: an id, a name, and a web page and a note when given.
function authorProfile(author) {
  const name = text(author?.name, 200)
  if (!name || !isUrl(author?.id)) throw new CredentialError(400, 'invalid', 'An author needs an id (an address) and a name.')
  const url = text(author.url, 2000)
  if (url && !/^https?:\/\//.test(url)) throw new CredentialError(400, 'invalid', 'An author\'s page must be a web address.')
  return { id: author.id, type: ['Profile'], name, ...(url && { url }), ...(text(author.description, 600) && { description: text(author.description, 600) }) }
}

function achievementJson(input) {
  if (!input || typeof input !== 'object') throw new CredentialError(400, 'invalid', 'A certificate needs an achievement.')
  const name = text(input.name, 200)
  const description = text(input.description)
  if (!name || !description) throw new CredentialError(400, 'invalid', 'An achievement needs a name and a description.')
  const criteria = typeof input.criteria === 'string' ? { narrative: text(input.criteria) } : { ...(isUrl(input.criteria?.id) && { id: input.criteria.id }), ...(text(input.criteria?.narrative) && { narrative: text(input.criteria.narrative) }) }
  if (!criteria.id && !criteria.narrative) throw new CredentialError(400, 'invalid', 'An achievement needs criteria: what someone did to earn it.')
  if (input.id != null && !isUrl(input.id)) throw new CredentialError(400, 'invalid', 'An achievement id must be an address (https:… or urn:…).')
  const out = { id: input.id || `urn:uuid:${randomUUID()}`, type: ['Achievement'], name, description, criteria }
  if (input.achievementType != null) {
    if (!ACHIEVEMENT_TYPES.has(input.achievementType)) throw new CredentialError(400, 'invalid', `${input.achievementType} is not an Open Badges achievement type.`)
    out.achievementType = input.achievementType
  }
  const image = typeof input.image === 'string' ? { id: input.image } : input.image
  if (image?.id) {
    if (!isImage(image.id)) throw new CredentialError(400, 'invalid', 'An achievement image must be an address or a data: image.')
    out.image = { id: image.id, type: 'Image', ...(text(image.caption, 200) && { caption: text(image.caption, 200) }) }
  }
  const tags = asList(input.tag).map((tag) => text(tag, 60)).filter(Boolean)
  if (tags.length) out.tag = tags.slice(0, 20)
  if (input.version != null && text(String(input.version), 60)) out.version = text(String(input.version), 60)
  // Other ids for the achievement (OB 3.0 IdentifierEntry): what a course version is known by, such as its content hash.
  // What the achievement aligns to (OB 3.0 Alignment): a framework entry's name and web address, and its framework and code.
  const alignment = alignmentJson(input.alignment, 'An achievement')
  if (alignment.length) out.alignment = alignment
  if (input.inLanguage != null) {
    if (!LANGUAGE.test(String(input.inLanguage))) throw new CredentialError(400, 'invalid', 'An achievement\'s language is a BCP 47 tag, such as en or en-US.')
    out.inLanguage = String(input.inLanguage)
  }
  // The results it may be awarded with (OB 3.0 ResultDescription): a knowledge check's percent and its pass mark.
  const results = asList(input.resultDescription).slice(0, 30).map((entry) => {
    const name = text(entry?.name, 200)
    if (!isUrl(entry?.id) || !name || !RESULT_TYPE.test(String(entry?.resultType || ''))) throw new CredentialError(400, 'invalid', 'Each result description needs an id (an address), a name and an Open Badges resultType.')
    const desc = { id: entry.id, type: ['ResultDescription'], name, resultType: entry.resultType }
    for (const field of ['valueMin', 'valueMax', 'requiredValue']) if (entry[field] != null && text(String(entry[field]), 60)) desc[field] = text(String(entry[field]), 60)
    const aligned = alignmentJson(entry.alignment, 'A result description')
    if (aligned.length) desc.alignment = aligned
    return desc
  })
  if (results.length) {
    if (new Set(results.map((entry) => entry.id)).size !== results.length) throw new CredentialError(400, 'invalid', 'Each result description has its own id.')
    out.resultDescription = results
  }
  const others = asList(input.otherIdentifier).slice(0, 10).map((entry) => {
    const identifier = text(entry?.identifier, 300)
    const identifierType = text(entry?.identifierType, 60)
    if (!identifier || !identifierType || !IDENTIFIER_TYPE.test(identifierType)) throw new CredentialError(400, 'invalid', 'Each other id of an achievement needs an identifier and an Open Badges identifierType.')
    return { type: 'IdentifierEntry', identifier, identifierType }
  })
  if (others.length) out.otherIdentifier = others
  return out
}

function alignmentJson(list, what) {
  return asList(list).slice(0, 20).map((entry) => {
    const targetName = text(entry?.targetName, 200)
    if (!targetName || !isWeb(entry?.targetUrl)) throw new CredentialError(400, 'invalid', `${what}'s alignment needs a targetName and a targetUrl (a web address).`)
    const out = { type: ['Alignment'], targetName, targetUrl: entry.targetUrl }
    for (const [field, max] of [['targetFramework', 200], ['targetCode', 100], ['targetDescription', 400]]) if (text(entry[field], max)) out[field] = text(entry[field], max)
    if (entry.targetType != null) {
      if (!ALIGNMENT_TYPE.test(String(entry.targetType))) throw new CredentialError(400, 'invalid', `${entry.targetType} is not an Open Badges alignment type.`)
      out.targetType = entry.targetType
    }
    return out
  })
}

// The subject's results (OB 3.0 Result): each names one of the achievement's result descriptions.
function resultsJson(list, achievement) {
  const described = new Map(asList(achievement.resultDescription).map((entry) => [entry.id, entry]))
  return asList(list).slice(0, 30).map((entry) => {
    const desc = described.get(entry?.resultDescription)
    if (!desc) throw new CredentialError(400, 'invalid', 'Each result names one of the achievement\'s result descriptions.')
    const out = { type: ['Result'], resultDescription: desc.id }
    if (entry.value != null && text(String(entry.value), 60)) out.value = text(String(entry.value), 60)
    if (entry.status != null) {
      if (!RESULT_STATUS.has(entry.status)) throw new CredentialError(400, 'invalid', `${entry.status} is not an Open Badges result status.`)
      out.status = entry.status
    } else if (desc.resultType === 'Status') throw new CredentialError(400, 'invalid', 'A Status result needs a status.')
    return out
  })
}

function evidenceJson(list) {
  return asList(list).slice(0, 20).map((item) => {
    if (!item || typeof item !== 'object') throw new CredentialError(400, 'invalid', 'Each piece of evidence is an object.')
    if (item.id != null && !isUrl(item.id)) throw new CredentialError(400, 'invalid', 'An evidence id must be an address.')
    const out = { ...(item.id && { id: item.id }), type: ['Evidence'] }
    for (const field of ['name', 'description', 'narrative', 'genre', 'audience']) if (text(item[field])) out[field] = text(item[field])
    if (Object.keys(out).length < 3) throw new CredentialError(400, 'invalid', 'A piece of evidence needs an address, a name or a narrative.')
    return out
  })
}

/** A certificate's evidence entry for a signed-off version (server/attestations): its public page and hash. */
export function evidenceFromAttestation({ origin, attestationId, contentHash, name, narrative }) {
  if (!ID.test(String(attestationId || ''))) throw new CredentialError(400, 'invalid', 'That is not a signed-off version id.')
  return {
    id: `${origin}/verify/${attestationId}`,
    name: name || 'Signed-off version',
    genre: 'Signed-off version',
    narrative: narrative || (contentHash ? `The signed-off version has SHA-256 ${contentHash}; its page checks the file and its chain of sign-offs.` : 'The signed-off version\'s page checks the file and its chain of sign-offs.'),
  }
}

function recipientJson(input) {
  if (!input || typeof input !== 'object') throw new CredentialError(400, 'invalid', 'A certificate needs a recipient.')
  const email = text(input.email, 320)?.toLowerCase() || null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CredentialError(400, 'invalid', 'The recipient\'s email address is not valid.')
  if (input.id != null && !isUrl(input.id)) throw new CredentialError(400, 'invalid', 'A recipient id must be an address (https:…, did:… or urn:…).')
  const name = text(input.name, 200)
  if (!email && !input.id) throw new CredentialError(400, 'invalid', 'A recipient needs an email address or an id.')
  const identifier = []
  if (email) {
    const salt = randomBytes(12).toString('hex')
    identifier.push({ type: 'IdentityObject', identityHash: hashIdentity(email, salt), identityType: 'emailAddress', hashed: true, salt })
  }
  // The name is shown on the certificate as given: the caller decides whether to include it.
  if (name) identifier.push({ type: 'IdentityObject', identityHash: name, identityType: 'name', hashed: false })
  return { ...(input.id && { id: input.id }), type: ['AchievementSubject'], ...(identifier.length && { identifier }) }
}

/**
 * Why the JSON cannot be read the way its signature reads it, or null. The signature covers the
 * credential's RDF, not its JSON keys, and the checks below (dates, revocation, what /verify shows)
 * read JSON keys. An inline or nested @context, or any other JSON-LD keyword, can move a signed
 * value to a key no check reads (validUntil or credentialStatus renamed away) while the RDF, and so
 * the signature, stays the same. So only the vendored contexts by address, and no other @ keys.
 */
export function unsignedShapeProblem(document, allowedContexts = SIGNED_CONTEXTS) {
  const context = document['@context']
  if (!Array.isArray(context) || !context.length || context.some((url) => typeof url !== 'string' || !allowedContexts.has(url))) {
    return 'It uses JSON-LD contexts other than the published ones this issuer signs with.'
  }
  return keywordIn(Object.entries(document).filter(([key]) => key !== '@context'))
}

const MAX_DEPTH = 32

function keywordIn(entries, depth = 0) {
  if (depth > MAX_DEPTH) return 'It is nested too deeply to be a certificate from this issuer.'
  let found = null
  entries.some(([key, child]) => {
    if (typeof key === 'string' && key.startsWith('@')) found = `It carries the JSON-LD keyword ${key.slice(0, 40)}, which a certificate from this issuer never has.`
    else if (child && typeof child === 'object') found = keywordIn(Array.isArray(child) ? child.map((item) => [null, item]) : Object.entries(child), depth + 1)
    return Boolean(found)
  })
  return found
}

function summaryOf(credential) {
  const subject = Array.isArray(credential?.credentialSubject) ? credential.credentialSubject[0] : credential?.credentialSubject
  const achievement = subject?.achievement || {}
  const issuer = typeof credential?.issuer === 'string' ? { id: credential.issuer } : credential?.issuer || {}
  const name = asList(subject?.identifier).find((entry) => entry?.identityType === 'name' && entry.hashed === false)?.identityHash
  return {
    id: credential?.id ?? null,
    name: credential?.name ?? achievement.name ?? null,
    achievement: { id: achievement.id ?? null, name: achievement.name ?? null, version: achievement.version ?? null, description: achievement.description ?? null, criteria: achievement.criteria ?? null, image: achievement.image?.id ?? null, achievementType: achievement.achievementType ?? null, alignment: asList(achievement.alignment).map((entry) => ({ targetName: entry?.targetName ?? null, targetUrl: entry?.targetUrl ?? null, targetFramework: entry?.targetFramework ?? null, targetCode: entry?.targetCode ?? null })) },
    results: asList(subject?.result).map((entry) => ({ name: asList(achievement.resultDescription).find((desc) => desc?.id === entry?.resultDescription)?.name ?? null, value: entry?.value ?? null, status: entry?.status ?? null })),
    issuer: { id: issuer.id ?? null, name: issuer.name ?? null, url: issuer.url ?? null },
    recipient: { name: name ?? null, id: subject?.id ?? null, emailHashed: asList(subject?.identifier).some((entry) => entry?.identityType === 'emailAddress') },
    issuedOn: credential?.validFrom ?? credential?.issuanceDate ?? null,
    expires: credential?.validUntil ?? credential?.expirationDate ?? null,
    evidence: asList(credential?.evidence).map((item) => ({ id: item?.id ?? null, name: item?.name ?? null, narrative: item?.narrative ?? null, genre: item?.genre ?? null })),
  }
}

/**
 * @param {object} deps
 * @param {() => import('./keys.mjs').KeyRing | null} deps.keyRing  the issuer's keys (null: not set up)
 * @param {() => { did: string, name: string, url: string, email?: string, image?: string }} deps.issuer
 * @param {() => string} deps.origin  this server's address, where certificates and status lists are hosted
 * @param {ReturnType<import('./store.mjs').createCredentialStore>} deps.store
 * @param {(url: string) => Promise<unknown>} [deps.fetchJson]  for verifyLinked: a capped, public-only fetch
 */
export function createCredentials({ keyRing, issuer, origin, store, now = () => new Date(), newId, fetchJson = null }) {
  const ring = () => {
    const found = keyRing()
    if (!found) throw new CredentialError(503, 'not_ready', NOT_READY)
    return found
  }
  const base = () => String(origin()).replace(/\/+$/, '')
  const credentialUrl = (id) => `${base()}/credentials/${id}`
  const statusUrl = (listId) => `${base()}/credentials/status/${listId}`
  const ob2IssuerUrl = () => `${base()}/credentials/issuer/ob2`
  const statusCache = new Map()

  function issuerProfile() {
    const { did, name, url, email, image } = issuer()
    return { id: did, type: ['Profile'], name, ...(url && { url }), ...(email && { email }), ...(image && { image: { id: image, type: 'Image' } }) }
  }

  async function issueCredential({ achievement, recipient, evidence = [], results = [], issuedOn, expires, ref, author = null, display = null } = {}) {
    const keys = ring()
    const { did } = issuer()
    const validFrom = iso(issuedOn ?? now(), 'The issue date')
    const validUntil = expires == null ? null : iso(expires, 'The expiry date')
    if (validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) throw new CredentialError(400, 'invalid', 'A certificate must expire after it is issued.')
    // signed by this server's DID either way; an author's credential names the author as issuer and creator, with
    // none of this server's own profile (name, page, email, logo)
    const by = author ? authorProfile(author) : null
    const issuerJson = by ? { ...by, id: did } : issuerProfile()
    // the achievement's creator (OB 3.0 Achievement.creator): the author, else this issuer, who wrote the course
    const definition = { ...achievementJson(achievement), creator: by || issuerProfile() }
    const resultList = resultsJson(results, definition)
    const subject = { ...recipientJson(recipient), achievement: definition, ...(resultList.length && { result: resultList }) }
    const evidenceList = evidenceJson(evidence)
    // how a wallet lists it (OB 3.0 credential description and image): a short line, and a picture at an address
    const shownDescription = text(display?.description, 600)
    const shownImage = isImage(display?.image) ? { id: display.image, type: 'Image' } : null
    const id = newId()
    const status = await store.takeSlot(id)
    const unsigned = {
      '@context': [VC_V2, OB_V3, OB_V3_EXTENSIONS],
      id: credentialUrl(id),
      type: ['VerifiableCredential', 'OpenBadgeCredential'],
      name: subject.achievement.name,
      ...(shownDescription && { description: shownDescription }),
      ...(shownImage && { image: shownImage }),
      issuer: issuerJson,
      validFrom,
      ...(validUntil && { validUntil }),
      // when it was awarded: kept should the credential ever be reissued with a later validFrom (OB 3.0 awardedDate)
      awardedDate: validFrom,
      credentialSubject: subject,
      ...(evidenceList.length && { evidence: evidenceList }),
      credentialStatus: {
        id: `${statusUrl(status.listId)}#${status.index}`,
        type: 'BitstringStatusListEntry',
        statusPurpose: 'revocation',
        statusListIndex: String(status.index),
        statusListCredential: statusUrl(status.listId),
      },
      credentialSchema: [{ ...OB3_SCHEMA }],
    }
    const credential = await signDocument(unsigned, { ring: keys, did, date: now() })
    await store.insertCredential({ _id: id, credential, status, ...(ref != null && { ref: String(ref) }), ...(by && { author: true }), issuedAt: now() })
    return { id, url: credentialUrl(id), credential }
  }

  async function statusOf(entry) {
    const listBase = `${base()}/credentials/status/`
    const list = entry?.statusListCredential
    if (entry?.type !== 'BitstringStatusListEntry' || entry?.statusPurpose !== 'revocation' || typeof list !== 'string' || !list.startsWith(listBase)) return { known: false }
    const index = Number(entry.statusListIndex)
    if (!Number.isInteger(index)) return { known: false }
    const slot = await store.slot(list.slice(listBase.length), index)
    return slot ? { known: true, revoked: Boolean(slot.revoked) } : { known: false }
  }

  const ownCredentialId = (url) => {
    try {
      const parsed = new URL(url)
      const local = new URL(base())
      if (parsed.origin !== local.origin) return null
      const match = parsed.pathname.match(/^\/credentials\/([A-Za-z0-9_-]{6,64})(?:\.json)?\/?$/)
      return match ? match[1] : null
    } catch {
      return null
    }
  }

  async function verifyCredential(input, { at = now() } = {}) {
    const problems = []
    const fail = (code, message) => ({ ok: false, problems: [...problems, problem(code, message)], summary: null, key: null, revoked: null })
    let credential = input
    if (typeof input === 'string' || Buffer.isBuffer(input)) {
      const raw = String(input)
      if (Buffer.byteLength(raw) > MAX_CREDENTIAL_BYTES) return fail('too_large', 'That file is too large to be a certificate.')
      try {
        credential = JSON.parse(raw)
      } catch {
        return fail('not_json', 'That is not a certificate file: it is not JSON.')
      }
    }
    if (!credential || typeof credential !== 'object' || Array.isArray(credential)) return fail('not_json', 'That is not a certificate: it is not a JSON object.')
    const context = asList(credential['@context'])
    const types = asList(credential.type)
    if (context[0] !== VC_V2 || !types.includes('VerifiableCredential')) return fail('not_credential', 'That is not a W3C Verifiable Credential (version 2.0).')
    if (!types.includes('OpenBadgeCredential') || !context.some((url) => OB3_CONTEXTS.has(url))) return fail('not_open_badge', 'That is not an Open Badges 3.0 certificate.')
    const summary = summaryOf(credential)
    const shape = unsignedShapeProblem(credential)
    if (shape) return { ...fail('unexpected_shape', shape), summary }
    let keys
    try {
      keys = ring()
    } catch (error) {
      return { ...fail(error.code, error.message), summary }
    }
    const { did } = issuer()
    if (summary.issuer.id !== did) return { ...fail('other_issuer', `This certificate was issued by ${summary.issuer.id || 'someone else'}, not by this server (${did}), so it cannot be checked here.`), summary }
    const proofs = asList(credential.proof)
    const proof = proofs[0]
    if (proofs.length !== 1 || proof?.type !== 'DataIntegrityProof' || proof?.cryptosuite !== 'eddsa-rdfc-2022' || proof?.proofPurpose !== 'assertionMethod') {
      return { ...fail('no_signature', 'This certificate does not carry one Ed25519 signature (eddsa-rdfc-2022) by its issuer.'), summary }
    }
    const publicKeys = keys.publicKeys()
    const key = publicKeys.find((entry) => `${did}#${entry.id}` === proof.verificationMethod)
    if (!key) return { ...fail('unknown_key', 'This certificate was signed with a key this issuer does not publish.'), summary }
    const keyInfo = { id: proof.verificationMethod, retired: key.retired ?? null }
    // A missing or unreadable proof date on a retired key counts as signed after it was retired.
    if (key.retired && !(Date.parse(proof.created) <= Date.parse(key.retired))) problems.push(problem('key_retired', `It was signed with a key that was retired on ${key.retired.slice(0, 10)}.`))
    const checked = await checkProof(credential, { did, publicKeys })
    if (!checked.verified) problems.push(problem('signature', 'The signature does not match: the certificate was changed after it was signed, or was not signed by this issuer.'))
    const atMs = new Date(at).getTime()
    if (summary.issuedOn && Date.parse(summary.issuedOn) > atMs) problems.push(problem('not_yet_valid', `It is not valid until ${summary.issuedOn.slice(0, 10)}.`))
    if (summary.expires && Date.parse(summary.expires) <= atMs) problems.push(problem('expired', `It expired on ${summary.expires.slice(0, 10)}.`))
    // Every certificate issued here carries a revocation entry, and its stored copy records a
    // revocation too: either one marking it revoked is enough. A credentialStatus renamed away
    // cannot get this far (unsignedShapeProblem).
    let revoked = null
    const status = credential.credentialStatus ? await statusOf(credential.credentialStatus) : { known: false }
    const ownId = ownCredentialId(credential.id)
    const stored = ownId ? await store.getCredential(ownId) : null
    if (status.known) revoked = status.revoked
    if (stored?.revokedAt) revoked = true
    if (revoked) problems.push(problem('revoked', 'The issuer revoked this certificate.'))
    else if (credential.credentialStatus && !status.known) problems.push(problem('status_unknown', 'Its revocation status could not be checked.'))
    return { ok: problems.length === 0, problems, summary, key: keyInfo, revoked }
  }

  async function verifyLinked(url) {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return { ok: false, problems: [problem('bad_link', 'That is not a web address.')], summary: null, key: null, revoked: null }
    const own = ownCredentialId(url)
    if (own) {
      const row = await store.getCredential(own)
      if (!row) return { ok: false, problems: [problem('not_found', 'There is no certificate at that address.')], summary: null, key: null, revoked: null }
      return verifyCredential(row.credential)
    }
    if (!fetchJson) return { ok: false, problems: [problem('not_reachable', 'This server does not read certificates from other addresses.')], summary: null, key: null, revoked: null }
    let body
    try {
      body = await fetchJson(url)
    } catch (error) {
      return { ok: false, problems: [problem('not_reachable', error?.message || 'The address could not be read.')], summary: null, key: null, revoked: null }
    }
    return verifyCredential(body)
  }

  async function revokeCredential(id, { reason } = {}) {
    const row = ID.test(String(id || '')) ? await store.getCredential(id) : null
    if (!row) throw new CredentialError(404, 'not_found', 'There is no certificate with this id.')
    const changed = await store.revoke(id, row.status, text(reason, 500))
    statusCache.delete(row.status.listId)
    return { revoked: true, already: !changed }
  }

  /**
   * The certificate it was issued for no longer exists (a deleted school account's): revoked in the status list first, so
   * a copy someone downloaded checks as revoked, then the stored copy goes (it carries the name). → { erased }
   */
  async function eraseCredential(id, { reason } = {}) {
    const row = ID.test(String(id || '')) ? await store.getCredential(id) : null
    if (!row) return { erased: false }
    if (row.status) {
      await store.revoke(id, row.status, text(reason, 500))
      statusCache.delete(row.status.listId)
    }
    await store.removeCredential(id)
    return { erased: true }
  }

  async function getCredential(id) {
    if (!ID.test(String(id || ''))) return null
    const row = await store.getCredential(id)
    return row ? row.credential : null
  }

  async function hostedPage(id) {
    const credential = await getCredential(id)
    if (!credential) return { found: false }
    const check = await verifyCredential(credential)
    const { did } = issuer()
    return {
      found: true,
      check,
      credential,
      links: {
        credential: credentialUrl(id),
        openBadges2: `${credentialUrl(id)}/ob2`,
        issuer: did,
        statusList: credential.credentialStatus?.statusListCredential ?? null,
      },
    }
  }

  async function statusListCredential(listId) {
    if (!ID.test(String(listId || ''))) return null
    const list = await store.list(listId)
    if (!list) return null
    const cached = statusCache.get(listId)
    if (cached && cached.version === list.version && now().getTime() - cached.at < STATUS_TTL_MS) return cached.credential
    const keys = ring()
    const { did } = issuer()
    const url = statusUrl(listId)
    const unsigned = {
      '@context': [VC_V2],
      id: url,
      type: ['VerifiableCredential', 'BitstringStatusListCredential'],
      issuer: did,
      validFrom: iso(now(), 'now'),
      credentialSubject: { id: `${url}#list`, type: 'BitstringStatusList', statusPurpose: 'revocation', encodedList: encodeList(await store.revokedIndexes(listId)) },
    }
    const credential = await signDocument(unsigned, { ring: keys, did, date: now() })
    statusCache.set(listId, { version: list.version, at: now().getTime(), credential })
    return credential
  }

  /** Whether a status list credential (as fetched) marks an index revoked: for checks of a list by its bits. */
  async function checkStatusList(listCredential, index) {
    const { did } = issuer()
    if (!listCredential || typeof listCredential !== 'object' || unsignedShapeProblem(listCredential, new Set([VC_V2]))) throw new CredentialError(400, 'invalid', 'That is not a status list this issuer signs.')
    if (listCredential.issuer !== did && listCredential.issuer?.id !== did) throw new CredentialError(400, 'other_issuer', 'That status list is not from this issuer.')
    const checked = await checkProof(listCredential, { did, publicKeys: ring().publicKeys() })
    if (!checked.verified) throw new CredentialError(400, 'signature', 'The status list\'s signature does not match.')
    return bitAt(decodeList(listCredential.credentialSubject.encodedList), index)
  }

  // Open Badges 2.0: a hosted assertion, its badge class and the issuer profile, for tools that read only 2.0.
  async function ob2Assertion(id) {
    if (!ID.test(String(id || ''))) return { status: 404 }
    const row = await store.getCredential(id)
    if (!row) return { status: 404 }
    const url = `${credentialUrl(id)}/ob2`
    if (row.revokedAt) return { status: 410, body: { '@context': OB2_CONTEXT, id: url, type: 'Assertion', revoked: true, ...(row.revocationReason && { revocationReason: row.revocationReason }) } }
    const { credential } = row
    const subject = credential.credentialSubject
    const email = asList(subject.identifier).find((entry) => entry.identityType === 'emailAddress')
    let recipient
    if (email) recipient = { type: 'email', hashed: true, salt: email.salt, identity: email.identityHash }
    else if (/^https?:\/\//.test(subject.id || '')) recipient = { type: 'url', hashed: false, identity: subject.id }
    else return { status: 404, reason: 'This certificate\'s recipient has no email address or web address, so it has no Open Badges 2.0 copy.' }
    return {
      status: 200,
      body: {
        '@context': OB2_CONTEXT,
        type: 'Assertion',
        id: url,
        recipient,
        badge: `${url}/badge`,
        issuedOn: credential.validFrom,
        ...(credential.validUntil && { expires: credential.validUntil }),
        verification: { type: 'hosted' },
        ...(credential.evidence && { evidence: credential.evidence.map(({ type: _type, ...item }) => item) }),
      },
    }
  }

  async function ob2BadgeClass(id) {
    if (!ID.test(String(id || ''))) return { status: 404 }
    const row = await store.getCredential(id)
    if (!row) return { status: 404 }
    const { credential } = row
    const { achievement } = credential.credentialSubject
    return {
      status: 200,
      body: {
        '@context': OB2_CONTEXT,
        type: 'BadgeClass',
        id: `${credentialUrl(id)}/ob2/badge`,
        name: achievement.name,
        description: achievement.description,
        image: achievement.image?.id || issuer().image || `${base()}/images/slatebox_logo.png`,
        criteria: achievement.criteria,
        // an author's credential: its own issuer profile, never this server's
        issuer: row.author ? `${credentialUrl(id)}/ob2/issuer` : ob2IssuerUrl(),
        ...(achievement.tag && { tags: achievement.tag }),
        // Open Badges 2.0 AlignmentObject: the same entries, without the 3.0 type
        ...(achievement.alignment?.length && { alignment: achievement.alignment.map(({ type: _type, targetType: _targetType, ...entry }) => entry) }),
      },
    }
  }

  function ob2Issuer() {
    const { name, url, email, image } = issuer()
    return { '@context': OB2_CONTEXT, type: 'Issuer', id: ob2IssuerUrl(), name, url: url || base(), ...(email && { email }), ...(image && { image }) }
  }

  /** The Open Badges 2.0 issuer of an author's credential (a team or a person): its name, never this server's. */
  async function ob2IssuerFor(id) {
    if (!ID.test(String(id || ''))) return { status: 404 }
    const row = await store.getCredential(id)
    if (!row?.author) return { status: 404 }
    const by = row.credential.issuer || {}
    const page = by.url || asList(row.credential.evidence)[0]?.id || credentialUrl(id)
    return { status: 200, body: { '@context': OB2_CONTEXT, type: 'Issuer', id: `${credentialUrl(id)}/ob2/issuer`, name: by.name, url: page, ...(by.description && { description: by.description }) } }
  }

  return {
    issueCredential,
    verifyCredential,
    verifyLinked,
    revokeCredential,
    eraseCredential,
    getCredential,
    hostedPage,
    statusListCredential,
    checkStatusList,
    ob2Assertion,
    ob2BadgeClass,
    ob2Issuer,
    ob2IssuerFor,
    findByRef: (ref) => store.findByRef(String(ref)).then((rows) => rows.map((row) => ({ id: row._id, url: credentialUrl(row._id), issuedAt: row.issuedAt, revokedAt: row.revokedAt ?? null }))),
    didDocument: () => buildDidDocument(issuer().did, ring().publicKeys()),
    ready: () => Boolean(keyRing()),
  }
}
