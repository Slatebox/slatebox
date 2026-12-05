// Where library packages (package-import.mjs) meet the code around them, filled at start by the parts that own each
// piece, so the library core imports none of their stores. Each hook is optional: without it, that part is left out
// (no signature, pictures stay links, courses are not packaged or brought in, the Slatebox library is not reached).
//
//   signer() → { did, kid, sign(bytes) } | null      server/credentials/meteor.js: this server's certificate key
//   did() → this server's issuer DID | null          the same
//   didDocumentFor(did) → a DID document | null      its own, and Slatebox Cloud's (the copy the image carries)
//   compilerVersion                                  the course compiler's version (course-compile.mjs COMPILE_VERSION)
//   courseEntry(item, version) → entry | null        server/learn: the course source a published version was made from
//   importCourse(principal, { entry, itemId, title, compilerVersion, readable }) → { version, content }
//   courseReadable(itemId, readable)                 a course brought in as a draft, published later: its slates opened
//   isAsset(url) / readAsset(url) → { bytes, type } / storeAsset(principal, { bytes, type, hash }) → url
//   remote() → cloud-source.mjs                      the Slatebox library (live catalog and the image's snapshot)

const hooks = {}
const NAMES = ['signer', 'did', 'didDocumentFor', 'courseEntry', 'importCourse', 'courseReadable', 'isAsset', 'readAsset', 'storeAsset', 'remote']

/** Fill some hooks (the others stay as they were). compilerVersion is a number. */
export function setLibraryPackageHooks(next = {}) {
  for (const name of NAMES) if (Object.hasOwn(next, name)) hooks[name] = typeof next[name] === 'function' ? next[name] : undefined
  if (Number.isInteger(next.compilerVersion)) hooks.compilerVersion = next.compilerVersion
}

/** The hooks as the library reads them. */
export const libraryPackageHooks = () => hooks
