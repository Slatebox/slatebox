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
import { BUILTIN_AUTHOR, LIBRARY_FORMATS, LIBRARY_LIMITS, libraryError, licenseOnCopy, listedKinds, readMeta, slugify } from '../../imports/api/common/library-model.mjs'
import { checkRecord, readRecord } from '../../imports/api/common/infographics/model.mjs'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { isIndexable, isPublicCourse } from '../../imports/api/common/learn/public-course-model.mjs'
import { publicSources } from '../../imports/api/common/infographics/public-sources.mjs'
import { PACKAGE_KINDS, buildPackage, inlineAssets, rehostAssets, signPackage, verifyPackage, licenseOf } from './package.mjs'
import { DrawingUnreadable, drawingsLeft, newReading, plainDeckInTurns, plainSetInTurns } from '../common/plain-stored.mjs'
import { LEFT_OUT, leftOutOf } from '../../imports/api/common/left-out.mjs'
import { STUDENT_LOCKS, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { LEFT_OUT_OF_COPY, leftOutWords } from '../../imports/api/common/copy-left-out.mjs'
import { contentForCopy, keptFromCopy } from '../common/copy-for-reader.mjs'
import { checkSize, contentHash, snapshotDeck, snapshotSlate, snapshotWorkshop } from './snapshot.mjs'
import { libraryContentForReader } from '../../imports/api/common/makers-words.mjs'
import { checkAllowance, spendAllowance } from './uses.mjs'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { searchPattern } from '../../imports/api/common/library-search-words.mjs'
import { unsafeKeyPath } from '../common/document-keys.mjs'

const fail = libraryError
const CATALOG_PAGE = 50
const WITHDRAWN = new Set(['unpublished', 'rejected'])
const BUILTIN_PREFIX = 'builtin-'
/**
 * Whether it was made from a class slate (classroom/class-mark.mjs). A package from before every package said so is unknown, but
 * for Slatebox's own items out of its library (from: 'upload', or where cloud-source.mjs had it from).
 */
const markOf = (pkg, from) => {
  if (pkg.item.pictureSearch === 'off') return true
  if (pkg.item.pictureSearch === 'on') return false
  return from !== 'upload' && String(pkg.source.itemId).startsWith(BUILTIN_PREFIX) ? false : 'unsure'
}
/**
 * Whether anyone may fetch an item's package. A course's package carries the answers to its checks (course.entry), so a
 * course Slatebox did not make (a person's public course, or a copy of one) goes only to a signed-in account, counted
 * and limited per account (LIBRARY_LIMITS.perDay.coursePackage). Slatebox's own courses stay open to anyone: their
 * answers already ship in the MIT image. A copy of one of them brought into a server keeps its id (builtin-…) upstream.
 */
export function packageOpenToAnyone(item) {
  if (item?.kind !== 'course' || item.origin === 'builtin') return true
  return item.origin === 'imported' && String(item.provenance?.upstream?.itemId || '').startsWith(BUILTIN_PREFIX)
}
const plain = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const cleanLink = (link) => ({
  origin: plain(link?.origin, 200), itemId: plain(link?.itemId, 120), version: Number.isInteger(link?.version) ? link.version : null,
  author: plain(link?.author, 80), license: plain(link?.license, 20), ...(link?.title && { title: plain(link.title, 80) }),
})

/**
 * deps (from core.mjs): items, versions, events, counters, newId, now (ms), appOrigin(), loadUser(userId),
 * isReviewer(userId), copiesWhole(principal): whether they copy an item whole, fork(principal, input, { mode }), previewOf(content), fromClass(item): { classCopy: true } for one made from a class slate, courses() (course-hooks: whether a course
 * starts here), infographicsOn(), hooks() → package-hooks.mjs (signer, did, didDocumentFor, courseEntry, importCourse,
 * isAsset, readAsset, storeAsset, remote): each optional.
 */
export function createLibraryPackages(deps) {
  const { items, versions, events, counters = null, newId, now = Date.now, appOrigin = () => '', loadUser = async () => null, isReviewer = async () => false,
    copiesWhole = async () => false, fork, previewOf = () => ({}), fromClass = async () => ({}), hooks = () => ({}), infographicsOn = () => false } = deps
  // Infographics travel only where the library holds them (flag.mjs libraryInfographicsOn; on by default).
  // every package kind is here (an infographic is a slate: the generation switch never hides one)
  const kindHere = (kind) => PACKAGE_KINDS.includes(kind)
  void infographicsOn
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
    const listed = listedKinds({})
    const kinds = input.kind ? (PACKAGE_KINDS.includes(input.kind) && listed.includes(input.kind) ? [input.kind] : []) : PACKAGE_KINDS.filter((kind) => listed.includes(kind))
    if (!kinds.length) return { items: [] }
    const selector = {
      status: 'published', kind: { $in: kinds },
      $and: [
        { 'course.visibility': { $ne: 'unlisted' } }, { $or: [{ kind: { $ne: 'course' } }, { origin: { $ne: 'user' } }, { 'course.indexable': true }] },
        // a presentation or infographic published at once goes out as a course does: once an administrator indexed it
        { $or: [{ listing: { $exists: false } }, { 'listing.indexable': true, 'listing.visibility': { $ne: 'unlisted' } }] },
      ],
    }
    const q = typeof input.q === 'string' ? input.q.trim().slice(0, 100) : ''
    if (q) {
      // a kanban, a postmortem, an org chart, an OKR: the words of the item meant too (library-search-words.mjs)
      const pattern = searchPattern(q)
      selector.$and.push({ $or: [{ title: pattern }, { summary: pattern }, { synonyms: pattern }, { description: pattern }] })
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
        id: item._id, slug: item.slug, kind: item.kind, ...(item.format && { format: item.format }), origin: item.origin, title: item.title, summary: item.summary,
        ...(item.category && { category: item.category }), author: item.authorName || 'Slatebox', license: licenseOf(item.license).id,
        version: version.n, contentHash: version.contentHash || null,
        updatedAt: new Date(item.publishedAt || item.updatedAt || item.createdAt || now()).toISOString(),
        url: `${origin()}/library/${item.slug}`, packageUrl: `${origin()}/api/v1/library/package/${item._id}?version=${version.n}`,
        // its package goes only to a signed-in account (packageOpenToAnyone): the list says so up front
        ...(!packageOpenToAnyone(item) && { signIn: true }),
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
  async function packageOf(principal, input = {}) {
    const ref = String(input.itemId || '')
    const item = (await items.findOne({ _id: ref })) || (await items.findOne({ slug: ref.toLowerCase() }))
    if (!item || !PACKAGE_KINDS.includes(item.kind) || !kindHere(item.kind)) throw fail(404, 'not_found', 'There is no such item in the library.')
    if (WITHDRAWN.has(item.status)) throw fail(410, 'withdrawn', 'This item was taken out of the library. Copies people made stay theirs.')
    // a draft, an item in review, a hidden course or one its author made link only: not public, so not here
    if (item.status !== 'published' || item.course?.visibility === 'unlisted' || item.listing?.visibility === 'unlisted' || !sharedCourse(item) || !(await catalogAuthor(item))) throw fail(404, 'not_found', 'There is no such item in the library.')
    const n = input.version ?? item.publishedVersion
    if (n !== item.publishedVersion) throw fail(404, 'not_found', 'That version is not the one published. Ask for the item without a version.')
    // a course Slatebox did not make: a signed-in account only (a token or a signed-in page), within its day's allowance
    const counted = packageOpenToAnyone(item) ? null : await packageReader(principal)
    if (counted) await checkAllowance({ counters, userId: counted, action: 'coursePackage', now })
    const version = await versions.findOne({ itemId: item._id, n })
    if (!version?.content) throw fail(404, 'not_found', 'This item has no published version yet.')
    // a package is the item whole and signed as such, so a student account gets none that holds answers
    if (principal?.userId && (item.kind === 'course' || contentForCopy(version.content) !== version.content) && isStudentAccount(await loadUser(principal.userId)))
      throw fail(403, 'classroom_blocked', STUDENT_LOCKS.answerPackages)
    const h = hooks() || {}
    let course = null
    if (item.kind === 'course') {
      const entry = h.courseEntry ? await h.courseEntry(item, version) : null
      if (!entry) throw fail(409, 'not_packaged', 'This course can’t be packaged yet. Its author can publish it again to make it portable.')
      course = { entry, compilerVersion: h.compilerVersion ?? 1, ...(version.content.course?.badge && { badge: version.content.course.badge }) }
    }
    // a course's compiled boards are made again where it lands: the package carries its source, not this server's slates
    // Whoever has no account of their own here gets it as they would copy it, and the package says what it doesn't hold.
    const whole = item.kind === 'course' || (await copiesWhole(principal)), leftOut = whole ? [] : keptFromCopy(version.content)
    const { compiled: _compiled, ...content } = libraryContentForReader(whole ? version.content : contentForCopy(version.content))
    const inlined = await inlineAssets(content, { isAsset: h.isAsset, readAsset: h.readAsset })
    const did = h.did ? await h.did() : null
    const pkg = buildPackage({ item: await withLineage(item), version, origin: origin(), did, course, assets: inlined.assets, content: inlined.content, leftOut, noPictures: Boolean((await fromClass(item)).classCopy) })
    const signer = h.signer ? await h.signer() : null
    const out = signer ? signPackage(pkg, signer) : pkg
    if (counted) await countFetch(counted, item)
    return out
  }

  // Who reads a package that carries answers: a signed-in account (never a visitor, a guest or one of our probe accounts).
  async function packageReader(principal) {
    const refuse = () => fail(403, 'sign_in_required', 'Sign in to copy this course: its package carries the answers to its checks.')
    if (!principal?.userId || !['person', 'agent'].includes(principal.kind)) throw refuse()
    const user = await loadUser(principal.userId)
    if (!user || user.isAnonymous || user.probe) throw refuse()
    return principal.userId
  }

  // Each fetch spends one of the account's day (atomic: never past it) and is counted per account and course.
  async function countFetch(userId, item) {
    if (!counters) return
    await spendAllowance({ counters, userId, action: 'coursePackage', now })
    await counters.updateOne(
      { _id: `fetch:coursePackage:${item._id}:${userId}` },
      { $inc: { n: 1 }, $set: { lastAt: at() }, $setOnInsert: { kind: 'fetch', action: 'coursePackage', itemId: item._id, userId, firstAt: at() } },
      { upsert: true },
    )
  }

  // ---------- library.importPackage ----------
  // The content as this server would keep a version of its own: stripped and checked again, whatever the package says.
  // → { content, left: whether pictures or drawings of it were not kept }
  async function cleanContent(kind, content, format = null) {
    const read = newReading()
    if (kind === 'component') {
      let workshop
      try { workshop = validateWorkshop(structuredClone(content.workshop)) } catch (error) { throw fail(400, 'invalid_package', `This smart component's board does not check: ${error?.message || 'unreadable'}.`) }
      // (the pictures on its cards and tiles, as the slate it is put on would keep them)
      const plain = await plainSetInTurns({ creative: { model: { workshop: snapshotWorkshop(workshop) } } }, { read })
      return { content: { kind, workshop: plain.creative.model.workshop }, left: Boolean(leftOutOf(drawingsLeft(read))) }
    }
    if (!content.slate || typeof content.slate !== 'object') throw fail(400, 'invalid_package', 'This package holds no slate.')
    let slate = snapshotSlate(content.slate)
    const deck = content.deck ? await plainDeckInTurns(snapshotDeck(content.deck), read).catch((error) => {
      throw error instanceof DrawingUnreadable ? fail(400, 'invalid_package', `This package's presentation can't be read. ${error.message}`) : error
    }) : null
    const left = [drawingsLeft(read)]
    if (kind === 'presentation' && !deck) throw fail(400, 'invalid_package', 'This presentation package holds no presentation.')
    const dropped = format === 'infographic' && cleanInfographic(slate)
    // styles and drawings as plain values, as a save keeps them (common/plain-stored.mjs)
    const reading = newReading()
    slate = await plainSetInTurns(slate, { read: reading })
    left.push(drawingsLeft(reading))
    // an infographic slate's sources are read again from its own provenance (never taken from the package as written)
    const sources = format === 'infographic' ? publicSources(slate.options?.infographic) : null
    return { content: { kind, slate, ...(deck && { deck }), ...(sources && sources.length && { sources }) }, left: dropped || left.some(leftOutOf) }
  }

  // An infographic package: its slate must hold a record that checks (model.mjs), and every artwork note's SVG is written
  // again by the engine's sanitizer (a package is untrusted; infographics lean on inline art). Art that does not pass
  // is dropped from its note (the note stays, as a plain shape); nothing else of the slate changes. → whether any was
  function cleanInfographic(slate) {
    let dropped = false
    const record = readRecord(slate)
    if (!record || !checkRecord(record).ok) throw fail(400, 'invalid_package', 'This infographic package holds no infographic provenance that checks.')
    for (const node of Array.isArray(slate.nodes) ? slate.nodes : []) {
      const options = node?.options
      if (!options || options.svgContent === undefined || options.svgContent === null || options.svgContent === '') continue
      const clean = options.artwork && typeof options.artwork === 'object' ? sanitizeArtwork(String(options.svgContent)) : null
      if (clean?.ok) options.svgContent = clean.svg
      else {
        delete options.svgContent
        delete options.artwork
        dropped = true
      }
    }
    return dropped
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
    if (!kindHere(kind)) throw fail(400, 'invalid_package', 'This server does not take that kind of library item.')
    const format = LIBRARY_FORMATS.includes(pkg.item.format) ? pkg.item.format : null
    if (kind === 'course' && !h.importCourse) throw fail(409, 'course_unavailable', 'Courses can’t be brought into this server just now. Try again in a moment.')
    const reviewer = await isReviewer(principal.userId)
    const publish = input.publish === true
    if (publish && !reviewer) throw fail(403, 'reviewer_required', 'Only an administrator of this server publishes what comes in to everyone here. Bring it in for yourself instead.')
    // what the server it came from kept back (a package fetched without an account there)
    const partly = Object.keys(LEFT_OUT_OF_COPY).filter((key) => Array.isArray(pkg.leftOut) && pkg.leftOut.includes(key))
    const upstream = {
      origin: plain(pkg.source.origin, 200), itemId: plain(pkg.source.itemId, 120), version: pkg.item.version, digest: pkg.digest,
      author: plain(pkg.attribution?.author, 80) || 'Slatebox', license: pkg.license.id, url: plain(pkg.source.url, 300), title: plain(pkg.item.title, 80),
      ...(pkg.source.did && { did: plain(pkg.source.did, 200) }), ...(partly.length && { leftOut: partly }), signature, from, importedAt: at().toISOString(),
    }
    // the same package brought in again by the same person: the item they already have (and a copy, when asked); one that
    // came in without something is no answer to the whole package
    const already = await items.findOne({ origin: 'imported', authorId: principal.userId, 'provenance.upstream.origin': upstream.origin, 'provenance.upstream.itemId': upstream.itemId, 'provenance.upstream.version': upstream.version, ...(!partly.length && { 'provenance.upstream.leftOut': { $exists: false } }) })
    // an administrator asking to publish what they brought in as a draft before: that draft is published now
    const ofClass = { fromClassSlate: markOf(pkg, from) }
    if (already && ofClass.fromClassSlate === true && already.fromClassSlate !== true) {
      await items.updateOne({ _id: already._id }, { $set: ofClass })
      Object.assign(already, ofClass)
    }
    if (already && publish && already.status === 'draft') return answer(principal, await publishDraft(principal, user, already), input, { signature, repeated: true })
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
      _id: id, kind, ...(format && { format }), origin: 'imported', status, reviewStatus: null, slug: slugify(meta.title, id),
      title: meta.title, summary: meta.summary, ...(meta.description && { description: meta.description }), ...(meta.category && { category: meta.category }),
      categoryLocked: false, synonyms: meta.synonyms || [], authorId: principal.userId, authorName: upstream.author,
      provenance: { upstream }, attribution, license: licenseOnCopy(pkg.license.id, pkg.license.id), ...ofClass,
      versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, createdAt: at(), updatedAt: at(),
    }
    let content
    let left = false
    if (kind === 'course') {
      // compiled again here, with this server's compiler; its answers checked against its boards; its slates the importer's
      const made = await h.importCourse(principal, { entry: pkg.course.entry, itemId: id, title: meta.title, compilerVersion: pkg.course.compilerVersion, readable: publish, classCopy: ofClass.fromClassSlate })
      content = made.content
      left = made.left === true
      Object.assign(item, { versionCount: made.version, preview: previewOf(made.content), ...(publish ? { publishedVersion: made.version, publishedAt: at(), publishedCount: 1 } : { pendingVersion: made.version }) })
    } else {
      ;({ content, left } = await cleanContent(kind, pkg.content, format))
      // too large is refused before a picture is stored: a refused import leaves nothing behind (and spends no allowance)
      checkSize(content)
      if (h.storeAsset && Object.keys(pkg.assets || {}).length) content = await rehostAssets(content, pkg.assets, { store: (asset) => h.storeAsset(principal, asset) })
      else if (Object.keys(pkg.assets || {}).length) content = await rehostAssets(content, pkg.assets, { store: async () => '' })
      checkSize(content)
      item.preview = previewOf(content)
      if (publish) {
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
    return answer(principal, item, input, { signature, left })
  }

  // An imported draft published to everyone here (an administrator's own, asked for again with publish true): a course's
  // version is already written (pendingVersion) and its slates are made readable; anything else gets its next version
  // from the draft. Said in the item's history, as an import that published at once is.
  async function publishDraft(principal, user, item) {
    const h = hooks() || {}
    const set = { status: 'published', publishedAt: at(), publishedCount: (item.publishedCount || 0) + 1, updatedAt: at() }
    const unset = {}
    if (item.kind === 'course') {
      if (!item.pendingVersion) throw fail(409, 'not_published', 'This course was brought in without a version to publish. Bring it in again with publish.')
      if (!h.courseReadable) throw fail(409, 'course_unavailable', 'Courses can’t be published here just now. Try again in a moment.')
      await h.courseReadable(item._id, true)
      Object.assign(set, { publishedVersion: item.pendingVersion })
      unset.pendingVersion = ''
    } else {
      if (!item.draft) throw fail(409, 'not_published', 'This item has no draft to publish. Bring it in again with publish.')
      if (unsafeKeyPath(item.draft)) throw fail(400, 'invalid_package', 'This item has a field with a name this server does not store.')
      const n = (item.versionCount || 0) + 1
      const size = checkSize(item.draft)
      await versions.insertOne({ _id: `${item._id}:${n}`, itemId: item._id, n, source: 'import', createdAt: at(), createdBy: principal.userId, meta: { title: item.title, summary: item.summary, synonyms: item.synonyms || [] }, content: item.draft, contentHash: contentHash(item.draft), sizeBytes: size })
      Object.assign(set, { versionCount: n, publishedVersion: n })
      unset.draft = ''
    }
    await items.updateOne({ _id: item._id, status: 'draft' }, { $set: set, $unset: unset })
    await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: { kind: 'author', userId: principal.userId, name: user.name || '' }, type: 'published', message: 'Published to everyone on this server, as it was brought in.', version: set.publishedVersion })
    const { draft: _draft, pendingVersion: _pending, ...rest } = item
    return { ...rest, ...set }
  }

  async function answer(principal, item, input, { signature, repeated = false, left = false }) {
    const warnings = [...(left ? [LEFT_OUT] : []), ...leftOutWords(item.provenance?.upstream?.leftOut)]
    const out = { itemId: item._id, slug: item.slug, kind: item.kind, status: item.status, signature, ...(repeated && { repeated: true }), upstream: item.provenance?.upstream || null, ...(warnings.length && { warnings }) }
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
