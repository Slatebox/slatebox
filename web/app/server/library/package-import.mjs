// The library's packages on this server (package.mjs is the format): the public catalog of what this server shares
// (library.catalog), one item as a package (library.package: Download package), a package brought in
// (library.importPackage: Upload, and Copy into my install from the Slatebox library) and the Slatebox library's own
// catalog as this server sees it (library.remoteCatalog: cloud-source.mjs). MIT core, no Meteor: core.mjs makes one
// over its own stores; tested in scripts/library-package-import.test.mjs and scripts/library-catalog-route.test.mjs.
//
// An import is checked again in full, signed or not: the format and digest (verifyPackage), the kind, the content as
// snapshot.mjs strips a version (scrubSecrets, nothing of an author's slate), a board as the engine checks it, a course
// compiled again by this server's own compiler (hooks.importCourse) with its answers checked against its boards. It
// becomes an item of this server's (origin imported) owned by its importer: a draft only they see, or, when an
// administrator of this server asks for it, published to everyone here. Its upstream (where it came from, which
// version, its author and license) is kept on it and on every copy made from it. Copy makes the person's own copy at
// once, through library.fork (a course: Start course, a project of their own).
import { BUILTIN_AUTHOR, LIBRARY_LIMITS, LISTED_KINDS, libraryError, licenseOnCopy, readMeta, slugify } from '../../imports/api/common/library-model.mjs'
import { isIndexable, isPublicCourse } from '../../imports/api/common/learn/public-course-model.mjs'
import { PACKAGE_KINDS, buildPackage, inlineAssets, rehostAssets, signPackage, verifyPackage, licenseOf } from './package.mjs'
import { checkSize, snapshotDeck, snapshotSlate, snapshotWorkshop } from './snapshot.mjs'
import { checkAllowance, spendAllowance } from './uses.mjs'
import { validateWorkshop } from 'slateboxjs/workshops/model'

const fail = libraryError
const CATALOG_PAGE = 50
const WITHDRAWN = new Set(['unpublished', 'rejected'])
const plain = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const cleanLink = (link) => ({
  origin: plain(link?.origin, 200), itemId: plain(link?.itemId, 120), version: Number.isInteger(link?.version) ? link.version : null,
  author: plain(link?.author, 80), license: plain(link?.license, 20), ...(link?.title && { title: plain(link.title, 80) }),
})

/**
 * deps (from core.mjs): items, versions, events, counters, newId, now (ms), appOrigin(), loadUser(userId),
 * isReviewer(userId), fork(principal, input, { mode }), previewOf(content), courses() (course-hooks: whether a course
 * starts here), infographicsOn(), hooks() → package-hooks.mjs (signer, did, didDocumentFor, courseEntry, importCourse,
 * isAsset, readAsset, storeAsset, remote): each optional.
 */
export function createLibraryPackages(deps) {
  const { items, versions, events, counters = null, newId, now = Date.now, appOrigin = () => '', loadUser = async () => null, isReviewer = async () => false,
    fork, previewOf = () => ({}), hooks = () => ({}) } = deps
  const at = () => new Date(now())
  const origin = () => String(appOrigin() || '').replace(/\/+$/, '')

  // A guest's or one of our own probe accounts' item is never in a catalog or a package (a guest may publish a course).
  const fromAuthor = (user) => !user || !(user.isAnonymous || user.probe)
  async function catalogAuthor(item) {
    if (!item.authorId || item.origin === 'builtin') return true
    return fromAuthor(await loadUser(item.authorId))
  }
  // A person's public course reaches other servers only as the public gallery shows it (library.export): once it is
  // indexable (an administrator or the rule let it in) and with no report open. Published but not yet looked at, or
  // reported, it stays on this server: a catalog and its packages are copied out of reach of this server's moderation.
  const sharedCourse = (item) => !isPublicCourse(item) || isIndexable(item)

  // ---------- library.catalog ----------
  /** What this server shares with everyone, lightly: no content, never an answer. 50 a page, oldest first. */
  async function catalog(_principal, input = {}) {
    const kinds = input.kind ? (PACKAGE_KINDS.includes(input.kind) ? [input.kind] : []) : PACKAGE_KINDS.filter((kind) => LISTED_KINDS.includes(kind))
    if (!kinds.length) return { items: [] }
    const selector = {
      status: 'published', kind: { $in: kinds },
      $and: [{ 'course.visibility': { $ne: 'unlisted' } }, { $or: [{ kind: { $ne: 'course' } }, { origin: { $ne: 'user' } }, { 'course.indexable': true }] }],
    }
    const q = typeof input.q === 'string' ? input.q.trim().slice(0, 100) : ''
    if (q) {
      const pattern = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
      selector.$and.push({ $or: [{ title: pattern }, { summary: pattern }, { description: pattern }] })
    }
    const skip = input.cursor ? Number.parseInt(String(input.cursor), 10) : 0
    if (!Number.isSafeInteger(skip) || skip < 0) throw fail(400, 'invalid_request', 'cursor is the next value a listing gave.', { field: 'cursor' })
    const rows = await items.find(selector, { sort: { _id: 1 }, skip, limit: CATALOG_PAGE + 1 }).toArray()
    const shown = rows.slice(0, CATALOG_PAGE).filter((item) => item.publishedVersion && sharedCourse(item))
    // one read for the page's versions and one per author, never two reads an item (Cloud's catalog is read by every install)
    const found = shown.length ? await versions.find({ $or: shown.map((item) => ({ itemId: item._id, n: item.publishedVersion })) }, { projection: { itemId: 1, n: 1, contentHash: 1 } }).toArray() : []
    const versionOf = new Map(found.map((row) => [`${row.itemId}:${row.n}`, row]))
    const authorIds = [...new Set(shown.filter((item) => item.authorId && item.origin !== 'builtin').map((item) => item.authorId))]
    const authors = new Map(await Promise.all(authorIds.map(async (id) => [id, fromAuthor(await loadUser(id))])))
    const out = []
    for (const item of shown) {
      if (item.authorId && item.origin !== 'builtin' && !authors.get(item.authorId)) continue
      const version = versionOf.get(`${item._id}:${item.publishedVersion}`)
      if (!version) continue
      out.push({
        id: item._id, slug: item.slug, kind: item.kind, origin: item.origin, title: item.title, summary: item.summary,
        ...(item.category && { category: item.category }), author: item.authorName || 'Slatebox', license: licenseOf(item.license).id,
        version: version.n, contentHash: version.contentHash || null,
        updatedAt: new Date(item.publishedAt || item.updatedAt || item.createdAt || now()).toISOString(),
        url: `${origin()}/library/${item.slug}`, packageUrl: `${origin()}/api/v1/library/package/${item._id}?version=${version.n}`,
      })
    }
    return { items: out, ...(rows.length > CATALOG_PAGE && { next: String(skip + CATALOG_PAGE) }) }
  }

  // An item published from a copy of another (provenance.forkedFrom) credits what it was made from: the chain that item
  // carries, then that item itself. CC BY asks for it, and it is what lets a copy of a copy name its first author.
  async function withLineage(item) {
    if (Array.isArray(item.attribution?.chain) || item.provenance?.upstream) return item
    const from = item.provenance?.forkedFrom
    if (!from?.itemId || from.itemId === item._id) return item
    const parent = await items.findOne({ _id: from.itemId })
    if (!parent) return item
    const before = Array.isArray(parent.attribution?.chain) ? parent.attribution.chain : []
    const link = {
      origin: origin(), itemId: parent._id, version: Number.isInteger(from.version) ? from.version : parent.publishedVersion ?? null,
      author: plain(parent.authorName, 80) || BUILTIN_AUTHOR, license: licenseOf(parent.license).id, title: plain(parent.title || from.title, 80),
    }
    return { ...item, attribution: { chain: [...before, link], credits: Array.isArray(item.attribution?.credits) ? item.attribution.credits : [] } }
  }

  // ---------- library.package ----------
  /** An item as a package (the published version), signed with this server's key when it has one. */
  async function packageOf(_principal, input = {}) {
    const ref = String(input.itemId || '')
    const item = (await items.findOne({ _id: ref })) || (await items.findOne({ slug: ref.toLowerCase() }))
    if (!item || !PACKAGE_KINDS.includes(item.kind)) throw fail(404, 'not_found', 'There is no such item in the library.')
    if (WITHDRAWN.has(item.status)) throw fail(410, 'withdrawn', 'This item was taken out of the library. Copies people made stay theirs.')
    // a draft, an item in review, a hidden course or one its author made link only: not public, so not here
    if (item.status !== 'published' || item.course?.visibility === 'unlisted' || !sharedCourse(item) || !(await catalogAuthor(item))) throw fail(404, 'not_found', 'There is no such item in the library.')
    const n = input.version ?? item.publishedVersion
    if (n !== item.publishedVersion) throw fail(404, 'not_found', 'That version is not the one published. Ask for the item without a version.')
    const version = await versions.findOne({ itemId: item._id, n })
    if (!version?.content) throw fail(404, 'not_found', 'This item has no published version yet.')
    const h = hooks() || {}
    let course = null
    if (item.kind === 'course') {
      const entry = h.courseEntry ? await h.courseEntry(item, version) : null
      if (!entry) throw fail(409, 'not_packaged', 'This course can’t be packaged yet. Its author can publish it again to make it portable.')
      course = { entry, compilerVersion: h.compilerVersion ?? 1, ...(version.content.course?.badge && { badge: version.content.course.badge }) }
    }
    // a course's compiled boards are made again where it lands: the package carries its source, not this server's slates
    const { compiled: _compiled, ...content } = version.content
    const inlined = await inlineAssets(content, { isAsset: h.isAsset, readAsset: h.readAsset })
    const did = h.did ? await h.did() : null
    const pkg = buildPackage({ item: await withLineage(item), version, origin: origin(), did, course, assets: inlined.assets, content: inlined.content })
    const signer = h.signer ? await h.signer() : null
    return signer ? signPackage(pkg, signer) : pkg
  }

  // ---------- library.importPackage ----------
  // The content as this server would keep a version of its own: stripped and checked again, whatever the package says.
  function cleanContent(kind, content) {
    if (kind === 'component') {
      let workshop
      try { workshop = validateWorkshop(structuredClone(content.workshop)) } catch (error) { throw fail(400, 'invalid_package', `This smart component's board does not check: ${error?.message || 'unreadable'}.`) }
      return { kind, workshop: snapshotWorkshop(workshop) }
    }
    if (!content.slate || typeof content.slate !== 'object') throw fail(400, 'invalid_package', 'This package holds no slate.')
    const slate = snapshotSlate(content.slate)
    const deck = content.deck ? snapshotDeck(content.deck) : null
    if (kind === 'presentation' && !deck) throw fail(400, 'invalid_package', 'This presentation package holds no presentation.')
    return { kind, slate, ...(deck && { deck }) }
  }

  async function bringIn(principal, input) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') throw fail(403, 'sign_in_to_use', 'Sign up to bring library items into this server.')
    const user = await loadUser(principal.userId)
    if (!user || user.isAnonymous) throw fail(403, 'sign_in_to_use', 'Sign up to bring library items into this server.')
    if (counters) await checkAllowance({ counters, userId: principal.userId, action: 'importPackage', now })
    const h = hooks() || {}
    let raw = input.package
    let from = 'upload'
    if (!raw && input.remote) {
      if (!h.remote) throw fail(404, 'library_off', 'This server does not reach the Slatebox library.')
      const got = await h.remote().package(input.remote.itemId, { version: input.remote.version })
      raw = got.pkg
      from = got.source
    }
    if (!raw) throw fail(400, 'invalid_request', 'Send the package (package), or name an item of the Slatebox library (remote.itemId).', { field: 'package' })
    const { pkg, signature } = await verifyPackage(raw, { didDocumentFor: h.didDocumentFor || (async () => null) })
    const kind = pkg.item.kind
    if (kind === 'course' && !h.importCourse) throw fail(409, 'course_unavailable', 'Courses can’t be brought into this server just now. Try again in a moment.')
    const reviewer = await isReviewer(principal.userId)
    const publish = input.publish === true
    if (publish && !reviewer) throw fail(403, 'reviewer_required', 'Only an administrator of this server publishes what comes in to everyone here. Bring it in for yourself instead.')
    const upstream = {
      origin: plain(pkg.source.origin, 200), itemId: plain(pkg.source.itemId, 120), version: pkg.item.version, digest: pkg.digest,
      author: plain(pkg.attribution?.author, 80) || 'Slatebox', license: pkg.license.id, url: plain(pkg.source.url, 300), title: plain(pkg.item.title, 80),
      ...(pkg.source.did && { did: plain(pkg.source.did, 200) }), signature, from, importedAt: at().toISOString(),
    }
    // the same package brought in again by the same person: the item they already have (and a copy, when asked)
    const already = await items.findOne({ origin: 'imported', authorId: principal.userId, 'provenance.upstream.origin': upstream.origin, 'provenance.upstream.itemId': upstream.itemId, 'provenance.upstream.version': upstream.version })
    if (already) return answer(principal, already, input, { signature, repeated: true })
    const meta = readMeta({
      title: pkg.item.title, summary: pkg.item.summary || pkg.item.title, ...(pkg.item.description && { description: pkg.item.description }),
      ...(pkg.item.category && { category: pkg.item.category }), ...(kind === 'component' && Array.isArray(pkg.item.synonyms) && { synonyms: pkg.item.synonyms }),
    }, { kind })
    const id = newId()
    const status = publish ? 'published' : 'draft'
    const attribution = {
      author: upstream.author,
      chain: (Array.isArray(pkg.attribution?.chain) ? pkg.attribution.chain : []).slice(-16).map(cleanLink),
      credits: (Array.isArray(pkg.attribution?.credits) ? pkg.attribution.credits : []).slice(0, 64).map((credit) => (typeof credit === 'string' ? plain(credit, 300) : cleanLink(credit))),
    }
    const item = {
      _id: id, kind, origin: 'imported', status, reviewStatus: null, slug: slugify(meta.title, id),
      title: meta.title, summary: meta.summary, ...(meta.description && { description: meta.description }), ...(meta.category && { category: meta.category }),
      categoryLocked: false, synonyms: meta.synonyms || [], authorId: principal.userId, authorName: upstream.author,
      provenance: { upstream }, attribution, license: licenseOnCopy(pkg.license.id, pkg.license.id),
      versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at(),
    }
    let content
    if (kind === 'course') {
      // compiled again here, with this server's compiler; its answers checked against its boards; its slates the importer's
      const made = await h.importCourse(principal, { entry: pkg.course.entry, itemId: id, title: meta.title, compilerVersion: pkg.course.compilerVersion, readable: publish })
      content = made.content
      Object.assign(item, { versionCount: made.version, preview: previewOf(made.content), ...(publish ? { publishedVersion: made.version, publishedAt: at(), publishedCount: 1 } : { pendingVersion: made.version }) })
    } else {
      content = cleanContent(kind, pkg.content)
      // too large is refused before a picture is stored: a refused import leaves nothing behind (and spends no allowance)
      checkSize(content)
      if (h.storeAsset && Object.keys(pkg.assets || {}).length) content = await rehostAssets(content, pkg.assets, { store: (asset) => h.storeAsset(principal, asset) })
      else if (Object.keys(pkg.assets || {}).length) content = await rehostAssets(content, pkg.assets, { store: async () => '' })
      checkSize(content)
      item.preview = previewOf(content)
      if (publish) {
        const { contentHash } = await import('./snapshot.mjs')
        await versions.insertOne({ _id: `${id}:1`, itemId: id, n: 1, source: 'import', createdAt: at(), createdBy: principal.userId, meta: { title: meta.title, summary: meta.summary, synonyms: meta.synonyms || [] }, content, contentHash: contentHash(content), sizeBytes: checkSize(content) })
        Object.assign(item, { versionCount: 1, publishedVersion: 1, publishedAt: at(), publishedCount: 1 })
      } else {
        item.draft = content
      }
    }
    // the day's allowance is spent only by an import that happened
    if (counters) await spendAllowance({ counters, userId: principal.userId, action: 'importPackage', now })
    await items.insertOne(item)
    await events.insertOne({ _id: newId(), itemId: id, at: at(), actor: { kind: 'author', userId: principal.userId, name: user.name || '' }, type: 'imported', message: `Brought in from ${upstream.origin} (version ${upstream.version}).`, ...(publish && { version: item.publishedVersion }) })
    return answer(principal, item, input, { signature })
  }

  async function answer(principal, item, input, { signature, repeated = false }) {
    const out = { itemId: item._id, slug: item.slug, kind: item.kind, status: item.status, signature, ...(repeated && { repeated: true }), upstream: item.provenance?.upstream || null }
    if (input.copy === true) {
      const made = await fork(principal, { itemId: item._id, ...(input.name && { name: input.name }) })
      out.copy = { shareId: made.shareId ?? null, ...(made.projectId && { projectId: made.projectId }) }
    }
    return out
  }

  // ---------- library.remoteCatalog ----------
  /** The Slatebox library as this server reaches it, each entry marked when it is already here (and when newer). */
  async function remoteCatalog(principal, input = {}) {
    const h = hooks() || {}
    if (!h.remote) return { items: [], source: 'none', sync: { on: false, locked: true, by: 'server' } }
    const page = await h.remote().list(input)
    const mine = principal?.userId ? await items.find({ origin: 'imported', authorId: principal.userId }).toArray() : []
    const here = await items.find({ origin: 'imported', status: 'published' }).toArray()
    const known = [...mine, ...here]
    const marked = (page.items || []).map((entry) => {
      const copies = known.filter((item) => item.provenance?.upstream?.itemId === entry.id)
      const newest = copies.reduce((max, item) => Math.max(max, item.provenance.upstream.version || 0), 0)
      return { ...entry, ...(copies.length && { here: { itemId: copies.find((item) => item.provenance.upstream.version === newest)._id, version: newest, newer: Number(entry.version) > newest } }) }
    })
    return { ...page, items: marked }
  }

  /** An imported item's upstream newer version, from the remote catalog: { version } | null. Never fetched on its own. */
  async function upstreamUpdate(principal, item) {
    const upstream = item?.provenance?.upstream
    const h = hooks() || {}
    if (!upstream || !h.remote) return null
    const page = await h.remote().list({ q: upstream.title })
    const entry = (page.items || []).find((one) => one.id === upstream.itemId)
    return entry && Number(entry.version) > Number(upstream.version) ? { version: Number(entry.version), source: page.source } : null
  }

  return { catalog, package: packageOf, importPackage: bringIn, remoteCatalog, upstreamUpdate, limits: LIBRARY_LIMITS }
}
