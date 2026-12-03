// did:web: the issuer's identity is a domain, and its public keys are a JSON file on that domain
// at /.well-known/did.json, served over HTTPS, so trust in a certificate comes from the domain.
// Slatebox Cloud issues as did:web:slatebox.com (the file is published on the marketing site);
// a self-hosted server issues as did:web:<its own host> and serves the file itself.
export const DID_CONTEXT = 'https://www.w3.org/ns/did/v1'
export const MULTIKEY_CONTEXT = 'https://w3id.org/security/multikey/v1'

/** did:web for an https origin: did:web:example.com, or did:web:example.com%3A8443 with a port. */
export function didWebFromOrigin(origin) {
  const url = new URL(origin)
  const host = url.port ? `${url.hostname}%3A${url.port}` : url.hostname
  const path = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(encodeURIComponent)
  return ['did:web', host, ...path].join(':')
}

/** Where a did:web document is read from. */
export function didWebDocumentUrl(did) {
  const parts = String(did).split(':')
  if (parts[0] !== 'did' || parts[1] !== 'web' || !parts[2]) throw new Error(`${did} is not a did:web identifier.`)
  const host = decodeURIComponent(parts[2])
  const path = parts.slice(3).map(decodeURIComponent)
  return path.length ? `https://${host}/${path.join('/')}/did.json` : `https://${host}/.well-known/did.json`
}

/** The verification method of one public key, as its own JSON-LD document. */
export const verificationMethod = (did, key) => ({
  '@context': MULTIKEY_CONTEXT,
  id: `${did}#${key.id}`,
  type: 'Multikey',
  controller: did,
  publicKeyMultibase: key.publicKeyMultibase,
})

/**
 * The DID document: every public key (current first, then retired ones, kept so older
 * certificates still check), each allowed to sign credentials (assertionMethod). Public keys only.
 */
export function didDocument(did, publicKeys) {
  const methods = publicKeys.map((key) => {
    const { '@context': _context, ...method } = verificationMethod(did, key)
    return method
  })
  return {
    '@context': [DID_CONTEXT, MULTIKEY_CONTEXT],
    id: did,
    verificationMethod: methods,
    assertionMethod: methods.map((method) => method.id),
  }
}

/** What is wrong with a DID document, for the publishing script and the tests ([] when it is fine). */
export function didDocumentProblems(doc, { did } = {}) {
  const problems = []
  if (!doc || typeof doc !== 'object') return ['It is not a JSON object.']
  const context = Array.isArray(doc['@context']) ? doc['@context'] : [doc['@context']]
  if (context[0] !== DID_CONTEXT) problems.push(`Its first @context must be ${DID_CONTEXT}.`)
  if (!context.includes(MULTIKEY_CONTEXT)) problems.push(`Its @context must include ${MULTIKEY_CONTEXT}.`)
  if (did && doc.id !== did) problems.push(`Its id is ${doc.id}, not ${did}.`)
  const methods = Array.isArray(doc.verificationMethod) ? doc.verificationMethod : []
  if (!methods.length) problems.push('It lists no keys.')
  for (const method of methods) {
    if (method.type !== 'Multikey' || method.controller !== doc.id || !String(method.id).startsWith(`${doc.id}#`)) problems.push(`Key ${method.id} is not a Multikey of ${doc.id}.`)
    if (!/^z6Mk[1-9A-HJ-NP-Za-km-z]+$/.test(method.publicKeyMultibase || '')) problems.push(`Key ${method.id} is not an Ed25519 public key.`)
    for (const field of Object.keys(method)) if (/secret|private|seed|^d$/i.test(field)) problems.push(`Key ${method.id} carries a private field (${field}).`)
  }
  const assertion = new Set(doc.assertionMethod || [])
  for (const method of methods) if (!assertion.has(method.id)) problems.push(`Key ${method.id} is not listed in assertionMethod.`)
  return problems
}
