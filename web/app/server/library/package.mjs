// A library package (slatebox-library-package, version 1): one library item at one version, in one portable JSON file
// (*.slatebox.json). Every way an item leaves or reaches a server uses it: Slatebox Cloud's public catalog
// (library.package), the snapshot a self-hosted image carries (self-host/library-snapshot/), Download package, Upload
// and Copy into my install (package-import.mjs). The format is open: docs/library-package.md.
//
//   { format, version, item: { kind, title, summary, description?, category?, synonyms, version, publishedAt? },
//     source: { origin, itemId, version, url, did? }, license: { id, url },
//     attribution: { author, chain: [{ origin, itemId, version, author, license, title }], credits: [] },
//     content,                      a library version's content as library.get gives it (snapshot.mjs stripped)
//     course?: { entry, compilerVersion, badge }   a course: its source (script, steps, answers) the importer compiles
//     assets: { <sha256>: { type, b64 } }           uploaded pictures, inlined (content says sbx-asset:<sha256>)
//     digest: 'sha256:<hex>',       of everything else, canonical JSON
//     proof?: { did, kid, alg: 'Ed25519', sig } }   the exporting server's signature over the digest
//
// A signature says where a package came from, never that it may be trusted: verifyPackage checks the format, the
// digest, the sizes and the signature when it can; package-import.mjs checks the content itself again in full.
// Pure: no Meteor, no database. Tested in scripts/library-package.test.mjs.
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto'
import { canonicalJson, mapStrings, scrubSecrets } from '../team-export/format.mjs'
import { unsafeKeyPath } from '../common/document-keys.mjs'
import { BUILTIN_AUTHOR, LIBRARY_FORMATS, LIBRARY_LICENSE, LIBRARY_LICENSES, isLibraryLicense, libraryError } from '../../imports/api/common/library-model.mjs'
import { publicKeyBytes } from '../credentials/keys.mjs'
import { nativeLibraryContent } from '../migrations/infographic-native.mjs'

export const PACKAGE_FORMAT = 'slatebox-library-package'
export const PACKAGE_VERSION = 1
export const PACKAGE_FILE_SUFFIX = '.slatebox.json'
export const PACKAGE_MEDIA_TYPE = 'application/vnd.slatebox.library-package+json'
// What a package may hold: integrations keep their own pull (enterprise/server/cloud-library.mjs) and recipes need the
// enterprise hooks. An infographic is a slate in the infographic format (item.format).
export const PACKAGE_KINDS = Object.freeze(['component', 'slate', 'presentation', 'course'])
export const PACKAGE_LIMITS = Object.freeze({ assetBytes: 2 * 1024 * 1024, packageBytes: 8 * 1024 * 1024, assets: 64, chain: 16, credits: 64 })
// Only raster pictures travel: an SVG can carry script, and fonts and art are already in every image.
export const ASSET_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
export const ASSET_PREFIX = 'sbx-asset:'
const SHA = /^[0-9a-f]{64}$/
const fail = (status, code, message, details) => libraryError(status, code, message, details)
const bad = (message, details) => fail(400, 'invalid_package', message, details)

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const plain = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** The digest a package carries: sha256 of the canonical JSON of everything but its digest and proof. */
export function canonicalDigest(pkg) {
  const { digest: _digest, proof: _proof, ...rest } = pkg || {}
  return `sha256:${sha256(canonicalJson(rest))}`
}

export const licenseOf = (id) => {
  const known = isLibraryLicense(id) ? id : LIBRARY_LICENSE
  return { id: known, url: LIBRARY_LICENSES[known].url }
}

/**
 * Every uploaded picture in `content` inlined: each string `isAsset(string)` names is read (readAsset → { bytes, type }
 * or null), kept once by its sha256 and written in the content as sbx-asset:<sha256>. A picture that can't be read, is
 * not a raster picture, or is too large stays a link. → { content, assets }
 */
export async function inlineAssets(content, { isAsset = () => false, readAsset = async () => null, limits = PACKAGE_LIMITS } = {}) {
  const found = new Set()
  mapStrings(content, (text) => {
    if (isAsset(text)) found.add(text)
    return text
  })
  const assets = {}
  const byUrl = new Map()
  let total = 0
  for (const url of found) {
    if (Object.keys(assets).length >= limits.assets) break
    let read = null
    try { read = await readAsset(url) } catch { read = null }
    const bytes = read?.bytes ? Buffer.from(read.bytes) : null
    const type = String(read?.type || '').split(';')[0].trim().toLowerCase()
    if (!bytes || !ASSET_TYPES.includes(type) || bytes.length > limits.assetBytes || total + bytes.length > limits.packageBytes) continue
    const hash = sha256(bytes)
    if (!assets[hash]) {
      assets[hash] = { type, b64: bytes.toString('base64') }
      total += bytes.length
    }
    byUrl.set(url, ASSET_PREFIX + hash)
  }
  return { content: byUrl.size ? mapStrings(content, (text) => byUrl.get(text) ?? text) : content, assets }
}

/**
 * The package's pictures stored on this server: each asset written once (store({ bytes, type, hash }) → its address
 * here) and every sbx-asset:<sha256> in the content replaced by that address. A reference to an asset the package does
 * not carry is left out (an empty string). → content
 */
export async function rehostAssets(content, assets = {}, { store }) {
  const urls = new Map()
  for (const [hash, asset] of Object.entries(assets || {})) urls.set(ASSET_PREFIX + hash, await store({ bytes: Buffer.from(asset.b64, 'base64'), type: asset.type, hash }))
  return mapStrings(content, (text) => (text.startsWith(ASSET_PREFIX) ? urls.get(text) ?? '' : text))
}

/**
 * A package for one library item at one version (the caller checked it is public). Unsigned: signPackage adds the proof.
 *   item      the library item (as stored); version the version row ({ n, content, createdAt })
 *   origin    this server's address; did  its issuer DID, when it has one
 *   course    a course: { entry, compilerVersion } (the importer compiles it again)
 *   noPictures  nobody looks for pictures by its words without being asked (classroom/outside-search.mjs), here or where it lands
 *   assets    inlineAssets' assets; content  the content with its pictures inlined (else version.content)
 */
export function buildPackage({ item, version, origin, did = null, course = null, assets = {}, content = null, leftOut = [], noPictures = false }) {
  if (!PACKAGE_KINDS.includes(item?.kind)) throw fail(400, 'not_packaged', 'Only smart components, slates, presentations, infographics and courses travel as library packages.')
  const base = String(origin || '').replace(/\/+$/, '')
  const license = licenseOf(item.license)
  const author = plain(item.authorName, 80) || BUILTIN_AUTHOR
  const upstream = item.provenance?.upstream
  // where it came from before this server, then this server's own link in the chain
  const before = Array.isArray(item.attribution?.chain) ? item.attribution.chain : upstream ? [chainLink(upstream)] : []
  const chain = [...before, { origin: base, itemId: item._id, version: version.n, author, license: license.id, title: plain(item.title, 80) }].slice(-PACKAGE_LIMITS.chain)
  const credits = Array.isArray(item.attribution?.credits) ? item.attribution.credits.slice(0, PACKAGE_LIMITS.credits) : []
  const pkg = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    item: {
      kind: item.kind, title: plain(item.title, 80), summary: plain(item.summary, 160),
      ...(LIBRARY_FORMATS.includes(item.format) && { format: item.format }),
      ...(item.description && { description: String(item.description).slice(0, 2000) }),
      ...(item.category && { category: item.category }),
      synonyms: Array.isArray(item.synonyms) ? item.synonyms.slice(0, 12) : [],
      version: version.n,
      ...(noPictures && { pictureSearch: 'off' }),
      ...(item.publishedAt && { publishedAt: new Date(item.publishedAt).toISOString() }),
    },
    source: { origin: base, itemId: item._id, version: version.n, url: `${base}/library/${item.slug}`, ...(did && { did }) },
    license,
    attribution: { author, chain, credits },
    // a version stored before infographics were slates travels as the slate it is now (nativeLibraryContent)
    content: scrubSecrets(structuredClone(nativeLibraryContent(content || version.content) || content || version.content)),
    ...(course && { course: { entry: structuredClone(course.entry), compilerVersion: course.compilerVersion, ...(course.badge && { badge: course.badge }) } }),
    assets,
    // what this server kept back from whoever asked (copy-left-out.mjs): the server it lands on says so
    ...(leftOut.length && { leftOut }),
  }
  // as it reads back from its file (dates as strings, nothing undefined), so the digest checks on any server
  const out = JSON.parse(JSON.stringify(pkg))
  out.digest = canonicalDigest(out)
  return out
}

const chainLink = (upstream) => ({
  origin: upstream.origin, itemId: upstream.itemId, version: upstream.version, author: upstream.author, license: upstream.license, ...(upstream.title && { title: upstream.title }),
})

/** The package signed: signer { did, kid, sign(bytes) → Uint8Array } (the server's credentials key). */
export async function signPackage(pkg, signer) {
  if (!signer?.did || !signer?.kid || typeof signer.sign !== 'function') return pkg
  const digest = canonicalDigest(pkg)
  const sig = Buffer.from(await signer.sign(Buffer.from(digest, 'utf8'))).toString('base64url')
  return { ...pkg, digest, proof: { did: signer.did, kid: signer.kid, alg: 'Ed25519', sig } }
}

/** The public key a DID document lists under kid (did#kid), as a node KeyObject, or null. */
function keyFrom(didDocument, did, kid) {
  const methods = Array.isArray(didDocument?.verificationMethod) ? didDocument.verificationMethod : []
  const method = methods.find((entry) => entry?.id === `${did}#${kid}` || entry?.id === `#${kid}`)
  if (!method?.publicKeyMultibase) return null
  try {
    const raw = publicKeyBytes(method.publicKeyMultibase)
    return createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' })
  } catch {
    return null
  }
}

/** Whether a signature over a digest checks against a DID document: true, false, or null (no such key there). */
export function checkSignature(pkg, didDocument) {
  const proof = pkg?.proof
  if (!proof || proof.alg !== 'Ed25519' || typeof proof.sig !== 'string') return false
  const key = keyFrom(didDocument, proof.did, proof.kid)
  if (!key) return null
  try {
    return edVerify(null, Buffer.from(String(pkg.digest), 'utf8'), key, Buffer.from(proof.sig, 'base64url'))
  } catch {
    return false
  }
}

/**
 * Check a package before anything of it is used: its size, format and version, kind, license, digest, assets, and its
 * signature when it has one and the signer's DID document is known (didDocumentFor(did) → document | null).
 * → { pkg, signature: 'verified' | 'unsigned' | 'unknown_signer' }. Throws 400 invalid_package, 413 too_large,
 * 422 unsupported_version, 422 tampered.
 */
/**
 * A package of kind infographic (made before infographics were slates), checked already, as a slate package in the
 * infographic format: its content made native (nativeLibraryContent), the infographic tag among its synonyms.
 */
function nativePackage(pkg) {
  const synonyms = [...new Set([...(Array.isArray(pkg.item.synonyms) ? pkg.item.synonyms : []), 'infographic'])].slice(0, 12)
  const content = nativeLibraryContent(pkg.content) || { ...pkg.content, kind: 'slate' }
  return { ...pkg, item: { ...pkg.item, kind: 'slate', format: 'infographic', synonyms }, content }
}

export async function verifyPackage(input, { didDocumentFor = async () => null, limits = PACKAGE_LIMITS } = {}) {
  let pkg = input
  if (typeof input === 'string' || Buffer.isBuffer(input)) {
    if (Buffer.byteLength(input) > limits.packageBytes) throw fail(413, 'too_large', `A library package is at most ${Math.round(limits.packageBytes / 1048576)} MB.`)
    try { pkg = JSON.parse(String(input)) } catch { throw bad('This file is not a library package (it is not JSON).') }
  } else if (Buffer.byteLength(JSON.stringify(input ?? null)) > limits.packageBytes) {
    throw fail(413, 'too_large', `A library package is at most ${Math.round(limits.packageBytes / 1048576)} MB.`)
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw bad('This file is not a library package.')
  if (pkg.format !== PACKAGE_FORMAT) throw bad('This file is not a Slatebox library package.')
  if (!Number.isInteger(pkg.version)) throw bad('This package has no format version.')
  if (pkg.version > PACKAGE_VERSION) throw fail(422, 'unsupported_version', 'This package was made by a newer Slatebox. Update this server to bring it in.')
  // a package made before infographics were slates (kind infographic) still comes in, as the slate it is now
  const legacyInfographic = pkg.item?.kind === 'infographic' && pkg.content?.kind === 'infographic'
  if (!PACKAGE_KINDS.includes(pkg.item?.kind) && !legacyInfographic) throw bad('Only smart components, slates (infographics among them), presentations and courses come in as library packages.', { field: 'item.kind' })
  if (pkg.item.format !== undefined && !LIBRARY_FORMATS.includes(pkg.item.format)) throw bad('This package names a format this server does not know.', { field: 'item.format' })
  if (pkg.content?.kind !== pkg.item.kind) throw bad('This package\'s content does not match its kind.', { field: 'content.kind' })
  if (!isLibraryLicense(pkg.license?.id)) throw bad('This package names no license this server knows (CC BY 4.0, CC BY-SA 4.0 or CC0).', { field: 'license' })
  if (typeof pkg.item.title !== 'string' || !pkg.item.title.trim()) throw bad('This package\'s item has no title.', { field: 'item.title' })
  if (!pkg.source || typeof pkg.source.origin !== 'string' || typeof pkg.source.itemId !== 'string') throw bad('This package does not say where it came from.', { field: 'source' })
  if (pkg.item.kind === 'course' && (!pkg.course?.entry || typeof pkg.course.entry !== 'object')) throw bad('This course package carries no course.', { field: 'course' })
  if (pkg.digest !== canonicalDigest(pkg)) throw fail(422, 'tampered', 'This package was changed after it was made (its digest does not match).')
  const assets = pkg.assets && typeof pkg.assets === 'object' ? pkg.assets : {}
  if (Object.keys(assets).length > limits.assets) throw fail(413, 'too_large', `A package carries at most ${limits.assets} pictures.`)
  for (const [hash, asset] of Object.entries(assets)) {
    if (!SHA.test(hash) || !ASSET_TYPES.includes(asset?.type) || typeof asset?.b64 !== 'string') throw bad('A picture in this package is not one this server takes (PNG, JPEG, GIF or WebP).', { field: 'assets' })
    const bytes = Buffer.from(asset.b64, 'base64')
    if (bytes.length > limits.assetBytes) throw fail(413, 'too_large', `A picture in a package is at most ${Math.round(limits.assetBytes / 1048576)} MB.`)
    if (sha256(bytes) !== hash) throw fail(422, 'tampered', 'A picture in this package does not match its name.')
  }
  let signature = 'unsigned'
  if (pkg.proof) {
    const document = await didDocumentFor(pkg.proof.did)
    const checked = document ? checkSignature(pkg, document) : null
    if (checked === false) throw fail(422, 'tampered', `This package's signature does not check against ${pkg.proof.did}.`)
    signature = checked ? 'verified' : 'unknown_signer'
  }
  // every field of it, whatever its kind: each may be stored or looked up by (an old infographic also as the slate it becomes)
  const checked = legacyInfographic ? nativePackage(pkg) : pkg
  if (unsafeKeyPath(pkg) || unsafeKeyPath(checked)) throw bad('This package has a field with a name this server does not store.')
  return { pkg: checked, signature }
}

/** What a catalog lists of a package without fetching it: never its content, course or keys. */
export const catalogEntryOf = (pkg) => ({
  kind: pkg.item.kind, ...(LIBRARY_FORMATS.includes(pkg.item.format) && { format: pkg.item.format }), title: pkg.item.title, summary: pkg.item.summary, ...(pkg.item.category && { category: pkg.item.category }),
  author: pkg.attribution?.author || BUILTIN_AUTHOR, license: pkg.license?.id, version: pkg.item.version, digest: pkg.digest,
  itemId: pkg.source.itemId, origin: pkg.source.origin,
})

/** A package's file name: <slug>-v<n>.slatebox.json. */
export const packageFileName = (pkg) => `${String(pkg?.item?.title || 'library-item').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'library-item'}-v${pkg?.item?.version ?? 1}${PACKAGE_FILE_SUFFIX}`
