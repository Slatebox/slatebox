// Library packages over every surface (a tool-only toolset, packages: client-render.mjs TOOL_ONLY_TOOLSETS) (server/library/package.mjs is the format, package-import.mjs the work): the
// public catalog of what this server shares and one item as a package (anyone, cached: Slatebox Cloud's is what
// self-hosted installs read), a package brought into this server (Upload, Copy into my install), and the Slatebox
// library as this server reaches it (its live catalog, else the snapshot its image carries).
import { defineAction } from './registry.mjs'
import { categoryInput, itemRef, kindInput, object, requireReviewer, versionInput } from './library-schemas.mjs'
import { problem } from './errors.mjs'

const PACKAGE_KIND = { type: 'string', enum: ['component', 'slate', 'presentation', 'course'], description: 'An infographic is a slate (its format infographic).' }
const catalogEntry = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: 'string' }, kind: kindInput, origin: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' },
    category: categoryInput, author: { type: 'string' }, license: { type: 'string' }, version: { type: 'integer' }, contentHash: { type: ['string', 'null'] },
    updatedAt: { type: 'string' }, url: { type: 'string' }, packageUrl: { type: 'string' },
    signIn: { type: 'boolean', description: 'Its package goes only to a signed-in account (a course Slatebox did not make: its package carries the answers to its checks).' },
    here: { type: 'object', description: 'remoteCatalog only: this server already holds a copy ({ itemId, version, newer: whether this entry is a newer version }).' },
  },
  required: ['id', 'kind', 'title', 'version'],
}
const syncState = {
  type: 'object',
  properties: {
    on: { type: 'boolean' }, locked: { type: 'boolean' }, by: { type: 'string' },
    account: {
      type: 'object',
      description: 'This server\'s Slatebox Cloud account, for copying courses people made there (their packages carry answers, so Cloud gives them to a signed-in account only). Never the token.',
      properties: { set: { type: 'boolean' }, locked: { type: 'boolean' }, by: { type: 'string' }, canSave: { type: 'boolean' } },
    },
  },
}

export const libraryCatalog = defineAction({
  id: 'packages.catalog',
  title: 'Library catalog',
  description:
    'What this server shares in its library, lightly, for other installs to browse: each published smart component, slate, presentation and course with its author, license, version and the address of its package. Never its content or a course\'s answers. 50 per page, oldest first; pass next as cursor for more. Open to anyone.',
  toolset: 'packages',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent', 'visitor'],
  mounts: { ddp: true, http: { method: 'GET', path: '/library/catalog', operationId: 'getLibraryCatalog' } },
  publicCache: { maxAge: 3600, browserMaxAge: 300 },
  input: object({ kind: PACKAGE_KIND, q: { type: 'string', minLength: 1, maxLength: 100 }, cursor: { type: 'string', maxLength: 12, pattern: '^[0-9]+$' } }),
  output: { type: 'object', properties: { items: { type: 'array', items: catalogEntry }, next: { type: 'string' } }, required: ['items'] },
  tool: { name: 'get_library_catalog', title: 'Browse the library catalog', description: 'List what this Slatebox server shares in its library (components, slates (infographic slates among them), presentations, courses), with license and package address, for copying into another install.' },
  handler: (principal, input, { deps }) => deps.library.catalog(principal, input),
})

export const libraryPackage = defineAction({
  id: 'packages.get',
  title: 'Library package',
  description:
    'One published library item as a library package (slatebox-library-package, version 1): its content at the published version, its license and attribution, its pictures inlined, a course\'s source to compile again, and this server\'s signature when it has a signing key. A draft, hidden or in-review item answers 404; one taken out of the library answers 410 withdrawn. Open to anyone, except a course Slatebox did not make: its package carries the answers to its checks, so it goes to a signed-in account only (403 sign_in_required otherwise), 30 a day per account, each fetch counted.',
  toolset: 'packages',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent', 'visitor'],
  mounts: { ddp: true, http: { method: 'GET', path: '/library/package/{itemId}', operationId: 'getLibraryPackage' } },
  publicCache: { maxAge: 3600, browserMaxAge: 300 },
  input: object({ itemId: itemRef, version: versionInput }, ['itemId']),
  output: { type: 'object', properties: { format: { type: 'string' }, version: { type: 'integer' }, item: { type: 'object' }, digest: { type: 'string' } }, required: ['format', 'version', 'item', 'digest'] },
  tool: { name: 'get_library_package', title: 'Download a library package', description: 'Download one library item as a portable package another Slatebox install can bring in.' },
  handler: (principal, input, { deps }) => deps.library.package(principal, input),
})

export const libraryImportPackage = defineAction({
  id: 'packages.import',
  title: 'Bring in a library package',
  description:
    'Bring a library package into this server: an uploaded package (package), or an item of the Slatebox library by id (remote.itemId: from its live catalog, else the copy this server carries). It is checked in full, signed or not, and becomes your own draft here (origin imported) that keeps where it came from, its author and license; copy true also makes your own copy at once (a course: a project of yours). An administrator of this server may publish it to everyone here at once (publish true). 20 a day.',
  toolset: 'packages',
  kind: 'write',
  idempotency: 'optional',
  replay: 'stored',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  bodyLimit: '10mb',
  mounts: { ddp: true, http: { method: 'POST', path: '/library/import', operationId: 'importLibraryPackage' } },
  input: object({
    package: { type: 'object', description: 'A library package (format slatebox-library-package).' },
    remote: object({ itemId: itemRef, version: versionInput }, ['itemId']),
    copy: { type: 'boolean', description: 'Also make your own copy now (library.fork).' },
    publish: { type: 'boolean', description: 'An administrator of this server: publish it to everyone here.' },
    name: { type: 'string', minLength: 1, maxLength: 200, description: 'With copy: the copy\'s name.' },
  }),
  output: {
    type: 'object',
    properties: {
      itemId: { type: 'string' }, slug: { type: 'string' }, kind: { type: 'string' }, status: { type: 'string' },
      signature: { type: 'string', enum: ['verified', 'unsigned', 'unknown_signer'] }, repeated: { type: 'boolean' }, upstream: { type: ['object', 'null'] },
      copy: { type: 'object', properties: { shareId: { type: ['string', 'null'] }, projectId: { type: 'string' } } },
      warnings: { type: 'array', items: { type: 'string' }, description: 'Said when pictures or drawings of the package could not be kept.' },
    },
    required: ['itemId', 'kind', 'status'],
  },
  tool: { name: 'import_library_package', title: 'Bring a library item into this server', description: 'Copy an item of the Slatebox library (or an uploaded package) into this Slatebox server as your own, keeping its author and license.' },
  handler: (principal, input, { deps }) => {
    if (!input.package && !input.remote) throw problem(400, 'invalid_request', 'Send a package, or name an item of the Slatebox library (remote.itemId).')
    return deps.library.importPackage(principal, input)
  },
})

export const libraryRemoteCatalog = defineAction({
  id: 'packages.remote',
  title: 'The Slatebox library',
  description:
    'The Slatebox library as this server reaches it: Slatebox Cloud\'s live catalog while getting more from the Slatebox library is on, else (off, or Cloud unreachable) the copy this server carries. Each entry says when a copy is already here, and whether this one is newer. source says which answered (cloud, cache or snapshot).',
  toolset: 'packages',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/library/remote', operationId: 'listRemoteLibrary' } },
  input: object({ kind: PACKAGE_KIND, q: { type: 'string', minLength: 1, maxLength: 100 }, cursor: { type: 'string', maxLength: 12, pattern: '^[0-9]+$' } }),
  output: {
    type: 'object',
    properties: {
      items: { type: 'array', items: catalogEntry }, next: { type: 'string' }, source: { type: 'string', enum: ['cloud', 'cache', 'snapshot', 'none'] },
      fetchedAt: { type: 'string' }, builtAt: { type: 'string' }, reason: { type: 'string' }, sync: syncState,
    },
    required: ['items', 'source'],
  },
  tool: { name: 'list_remote_library', title: 'Browse the Slatebox library from this server', description: 'List what can be copied into this Slatebox server from the Slatebox library (live, or the copy the server carries).' },
  handler: (principal, input, { deps }) => deps.library.remoteCatalog(principal, input),
})

export const librarySetSync = defineAction({
  id: 'packages.setSync',
  title: 'Get more from the Slatebox library',
  description: 'An administrator of this server turns getting more from the Slatebox library on or off (Admin › Library): off, this server never reaches it (nor Slatebox Cloud\'s Community integrations) and lists only the copy it carries. An operator\'s SLATEBOX_LIBRARY_SYNC setting wins. cloudToken keeps this server\'s Slatebox Cloud account (a Slatebox Cloud API token, sealed; null forgets it), used only to copy courses people made on Slatebox Cloud.',
  toolset: 'packages',
  kind: 'write',
  idempotency: 'optional',
  replay: 'stored',
  // an administrator's, as library review is (its own permission, checked before anything runs)
  scope: 'library:review',
  principals: ['person', 'agent'],
  precheck: requireReviewer,
  mounts: { ddp: true, http: { method: 'POST', path: '/library/sync', operationId: 'setLibrarySync' } },
  input: object({
    on: { type: 'boolean' },
    cloudToken: { type: ['string', 'null'], maxLength: 300, description: 'A Slatebox Cloud API token for this server\'s Slatebox Cloud account (read only is enough), or null to forget it.' },
  }),
  output: syncState,
  tool: { name: 'set_library_sync', title: 'Turn getting more from the Slatebox library on or off', description: 'An administrator of a self-hosted Slatebox server turns on or off fetching the public Slatebox library (its live catalog) for this server.' },
  handler: async (principal, input, { deps }) => {
    const set = deps.librarySync?.set
    // the precheck only guards the exec gate: the handler refuses anyone but an administrator itself
    await requireReviewer(principal, input, { deps })
    if (!set) throw problem(404, 'library_off', 'This server does not reach the Slatebox library.')
    if (typeof input.on !== 'boolean' && input.cloudToken === undefined) throw problem(400, 'invalid_request', 'Send on (the switch), cloudToken, or both.')
    return set({ ...(typeof input.on === 'boolean' && { on: input.on }), ...(input.cloudToken !== undefined && { cloudToken: input.cloudToken }) }, principal.userId)
  },
})

// More specific than /library/{itemId}: mounted ahead of the library's reads.
export default [libraryCatalog, libraryPackage, libraryImportPackage, libraryRemoteCatalog, librarySetSync]
