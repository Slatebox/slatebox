// Data Integrity proofs with the eddsa-rdfc-2022 cryptosuite (W3C), as Open Badges 3.0 asks:
// the credential is turned into RDF with its JSON-LD contexts, canonicalized (RDFC-1.0) and signed
// with Ed25519. Safe mode is on, so a term no context defines is an error, not silently dropped.
//
// The document loader is offline: it answers only the vendored contexts (./contexts) and this
// issuer's own DID document and keys. Nothing is fetched while signing or checking, so a check
// cannot be steered to another address and gives the same answer with no network.
import { cryptosuite, DataIntegrityProof, jsigs } from './vc-libs.cjs'
import * as credentialsV2 from './contexts/credentials-v2.mjs'
import * as openBadges303 from './contexts/open-badges-v3p0-3.0.3.mjs'
import * as multikeyV1 from './contexts/multikey-v1.mjs'
import * as openBadgesExtensions from './contexts/open-badges-v3p0-extensions.mjs'
import { didDocument, verificationMethod } from './did.mjs'

const { purposes: { AssertionProofPurpose } } = jsigs

export const VC_V2 = credentialsV2.url
export const OB_V3 = openBadges303.url
export const MULTIKEY_V1 = multikeyV1.url
// 1EdTech's OB 3.0 extensions context: it defines 1EdTechJsonSchemaValidator2019, the credentialSchema type the spec
// names, so that type is signed (safe mode refuses an undefined one) as the spec's own examples carry it.
export const OB_V3_EXTENSIONS = openBadgesExtensions.url
export const VENDORED_CONTEXTS = Object.freeze([credentialsV2, openBadges303, multikeyV1, openBadgesExtensions])
const contexts = new Map(VENDORED_CONTEXTS.map(({ url, context }) => [url, context]))

export class NotFetched extends Error {
  constructor(url) {
    super(`${url} is not a document this server reads while checking a certificate (nothing is fetched).`)
    this.code = 'not_fetched'
  }
}

/** The offline loader: vendored contexts, then the issuer's DID document and its keys. */
export function offlineLoader({ did, publicKeys }) {
  return async (url) => {
    if (contexts.has(url)) return { contextUrl: null, documentUrl: url, document: structuredClone(contexts.get(url)) }
    if (did && url === did) return { contextUrl: null, documentUrl: url, document: didDocument(did, publicKeys) }
    if (did && url.startsWith(`${did}#`)) {
      const key = publicKeys.find((entry) => `${did}#${entry.id}` === url)
      if (key) return { contextUrl: null, documentUrl: url, document: verificationMethod(did, key) }
    }
    throw new NotFetched(url)
  }
}

/** The credential with an eddsa-rdfc-2022 proof by the ring's current key. */
export async function signDocument(unsigned, { ring, did, date }) {
  const suite = new DataIntegrityProof({ signer: ring.signer(did), cryptosuite, date })
  return jsigs.sign(structuredClone(unsigned), { suite, purpose: new AssertionProofPurpose(), documentLoader: offlineLoader({ did, publicKeys: ring.publicKeys() }) })
}

/** The credential as canonical N-Quads (RDFC-1.0, safe mode: an undefined term is an error), offline. */
export const canonicalize = (document, { did, publicKeys }) => cryptosuite.canonize(structuredClone(document), { documentLoader: offlineLoader({ did, publicKeys }) })

/** Whether the proof holds for one of the issuer's keys: { verified, error? }. Never throws. */
export async function checkProof(document, { did, publicKeys }) {
  try {
    const suite = new DataIntegrityProof({ cryptosuite })
    const result = await jsigs.verify(structuredClone(document), { suite, purpose: new AssertionProofPurpose(), documentLoader: offlineLoader({ did, publicKeys }) })
    if (result.verified) return { verified: true }
    const errors = result.error?.errors || [result.error]
    return { verified: false, error: errors.filter(Boolean).map((error) => error.message).join('; ') || 'The proof did not verify.' }
  } catch (error) {
    return { verified: false, error: error?.message || 'The proof could not be checked.' }
  }
}
