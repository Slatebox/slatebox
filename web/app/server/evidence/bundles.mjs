// Evidence bundles: the file a signed-off (attested) diagram version hands to a compliance platform.
// The attestation code registers one provider at server start (registerEvidenceBundles); the
// evidence connectors (Vanta, enterprise/server/vanta) ask it for a bundle by attestation id, as
// the person who asked, so a connector never reads an attestation the person cannot see.
//
// A bundle is { fileName, mimeType, bytes, description?, effectiveAt? }:
//   fileName     plain file name, no folders (slatebox-evidence-<id>.zip)
//   mimeType     application/zip, application/pdf or application/json
//   bytes        Uint8Array or Buffer, at most EVIDENCE_LIMITS.maxBytes
//   description  one line saying what it is (who signed off, when, which version)
//   effectiveAt  when the signed-off version took effect (ISO date or Date)
//   shareId      the slate it is a version of (the activity log names it)
// The provider answers null when there is no such attestation or the person may not see it.
// accept: the file types the asker takes, best first (Vanta: a PDF); the provider gives the first it
// can make, and a bundle of another type is refused here.
// Pure: no Meteor, no I/O of its own.

export const EVIDENCE_LIMITS = Object.freeze({ maxBytes: 20 * 1024 * 1024, fileName: 120, description: 500 })
export const EVIDENCE_TYPES = Object.freeze(['application/zip', 'application/pdf', 'application/json'])
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,118}[A-Za-z0-9)]$/
const ATTESTATION_ID = /^[A-Za-z0-9_-]{1,64}$/

let provider = null
// More places a bundle may come from, asked in turn when the provider has none for an id (a course certificate, for a
// team's admins: enterprise/server/learn). Each is (principal, id, { accept }) → bundle or null.
const sources = []

/** Called once by the attestation code: provider(principal, attestationId, { accept }) → bundle or null. */
export function registerEvidenceBundles(fn) {
  if (fn !== null && typeof fn !== 'function') throw new Error('evidence: the bundle provider is a function')
  provider = fn
}

/** Another place a bundle may come from (see sources above). */
export function addEvidenceSource(fn) {
  if (typeof fn !== 'function') throw new Error('evidence: a bundle source is a function')
  sources.push(fn)
}

/** Whether signed-off versions can be sent anywhere yet (a provider is registered). */
export const evidenceBundlesReady = () => typeof provider === 'function'

export class EvidenceRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** A bundle as a provider gave it, checked. → the bundle tidied, or throws EvidenceRefused. */
export function checkBundle(bundle, { accept = EVIDENCE_TYPES } = {}) {
  const bad = (why) => {
    throw new EvidenceRefused(500, 'bundle_invalid', `That signed-off version's evidence file could not be made (${why}).`)
  }
  if (!bundle || typeof bundle !== 'object') bad('no file')
  const bytes = bundle.bytes
  if (!(bytes instanceof Uint8Array) || !bytes.length) bad('empty')
  if (bytes.length > EVIDENCE_LIMITS.maxBytes) throw new EvidenceRefused(413, 'too_large', 'That evidence file is larger than 20 MB, too large to send.')
  if (typeof bundle.fileName !== 'string' || !FILE_NAME.test(bundle.fileName)) bad('file name')
  if (!EVIDENCE_TYPES.includes(bundle.mimeType)) bad('file type')
  if (!accept.includes(bundle.mimeType)) throw new EvidenceRefused(422, 'wrong_type', 'That signed-off version has no file of a type this place takes yet.')
  const description = typeof bundle.description === 'string' ? bundle.description.replace(/\s+/g, ' ').trim().slice(0, EVIDENCE_LIMITS.description) : ''
  let effectiveAt = null
  if (bundle.effectiveAt) {
    const at = new Date(bundle.effectiveAt)
    if (!Number.isNaN(at.getTime())) effectiveAt = at.toISOString()
  }
  const shareId = typeof bundle.shareId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(bundle.shareId) ? bundle.shareId : null
  return { fileName: bundle.fileName, mimeType: bundle.mimeType, bytes, description, effectiveAt, ...(shareId && { shareId }) }
}

/** The bundle for one attestation, as this person may see it. → checked bundle, or throws EvidenceRefused. */
export async function evidenceBundleFor(principal, attestationId, { from = provider, accept = EVIDENCE_TYPES } = {}) {
  if (typeof from !== 'function') throw new EvidenceRefused(503, 'unavailable', 'Signed-off versions are not available on this server yet.')
  if (typeof attestationId !== 'string' || !ATTESTATION_ID.test(attestationId)) throw new EvidenceRefused(400, 'invalid_request', 'Pick a signed-off version to send.')
  const wanted = accept.filter((type) => EVIDENCE_TYPES.includes(type))
  let bundle = await from(principal, attestationId, { accept: wanted })
  for (const source of from === provider ? sources : []) {
    if (bundle) break
    bundle = await source(principal, attestationId, { accept: wanted })
  }
  if (!bundle) throw new EvidenceRefused(404, 'not_found', 'That signed-off version is not there, or you cannot see it.')
  return checkBundle(bundle, { accept: wanted })
}
