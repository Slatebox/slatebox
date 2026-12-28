// How a stored file is served (fileStore.js writes it, sbImages.js serves the database's, the bucket
// and its CDN serve Slatebox Cloud's at files.slatebox.com). One rule for both stores:
//   - A picture the app made from a slate for a hosted link (an export: Export › PNG/SVG › Copy
//     hosted link) opens in the browser (Content-Disposition: inline). An export SVG is only ever
//     stored as export-svg-sanitize.mjs writes it again (fileStore.storeExport), so nothing in it
//     runs or loads.
//   - A raster picture (PNG, JPEG, GIF, WEBP) is stored as before: no disposition, shown when opened.
//     Its bytes are a picture by their first bytes (upload-kinds.mjs), and a picture runs nothing.
//   - Every other file (an uploaded PDF or text file, an SVG that is not a sanitized export, a type
//     this list does not know) is a download (attachment): no page of the store's domain is made
//     from a person's file.
// Every file is served with X-Content-Type-Options: nosniff. A served SVG carries EXPORT_SVG_CSP: no
// script, styles only inline, fonts and pictures only data addresses, and sandboxed. On Slatebox
// Cloud the bucket cannot carry those two headers per object; the CDN adds them
// (scripts/hosted-exports/files-headers.cloudfront.js).
//
// MIT, runs without Meteor (scripts/hosted-export-inline.test.mjs).

/** The policy of an SVG the store serves (an export). */
export const EXPORT_SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox"
/** The policy of every other file the app serves from its database. */
export const STORED_FILE_CSP = "default-src 'none'; sandbox"

/** The kind a hosted export is stored with: S3 metadata x-amz-meta-slatebox-kind, GridFS metadata.kind. */
export const EXPORT_KIND = 'export'
export const KIND_METADATA = 'slatebox-kind'

const RASTER = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const EXPORT_TYPES = new Set([...RASTER, 'image/svg+xml', 'application/pdf'])

export const baseType = (contentType) => String(contentType || '').split(';')[0].trim().toLowerCase()

/**
 * The Content-Disposition a file is stored with: 'inline' for an export, undefined for a raster
 * picture (served inline by default, as it always was), 'attachment' for everything else.
 */
export function storedDisposition({ contentType, kind } = {}) {
  const type = baseType(contentType)
  if (kind === EXPORT_KIND && EXPORT_TYPES.has(type)) return 'inline'
  if (RASTER.has(type)) return undefined
  return 'attachment'
}

// What the database store serves each stored type as (anything else: a download of bytes).
const SERVED = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/gif': 'image/gif',
  'image/webp': 'image/webp',
  'application/pdf': 'application/pdf',
  'text/plain': 'text/plain; charset=utf-8',
}

/** A shared link's file (fileStore.js storeSharedFile). */
export const isSharedFileKey = (key) => typeof key === 'string' && /^shared\/[A-Za-z0-9]{32}\.[a-z]{3,4}$/.test(key)
/** Where a removed slate's file lies until its 30 days end (fileStore.js moveStoredFile): a random name, the same ending. */
export const heldKey = (key, random) => `held/${random}${/\.[a-z0-9]{2,4}$/.exec(key)?.[0] ?? '.bin'}`
export const isHeldFileKey = (key) => typeof key === 'string' && /^held\/[A-Za-z0-9]{32}\.[a-z0-9]{2,4}$/.test(key)
/**
 * What the store's own address (/files/<key>) serves: read(key)'s file, or null for one set aside and for a shared link's. That one has one
 * address, the link's (shared-links/routes.mjs), which asks first whether the link is on.
 */
export const servedFromStore = async (key, read) => (isSharedFileKey(key) || isHeldFileKey(key) ? null : read(key))

/**
 * The response headers of a file the app serves from its database (/files/, sbImages.js), from what
 * was stored with it: { contentType, contentDisposition, kind } and its length.
 */
export function storedFileHeaders({ contentType, contentDisposition, kind, length }) {
  const type = baseType(contentType)
  const exportSvg = type === 'image/svg+xml' && kind === EXPORT_KIND && contentDisposition === 'inline'
  const served = exportSvg ? 'image/svg+xml' : SERVED[type]
  const inline = exportSvg || (served && contentDisposition !== 'attachment' && (RASTER.has(type) || (kind === EXPORT_KIND && contentDisposition === 'inline')))
  return {
    'Content-Type': served || 'application/octet-stream',
    'Content-Length': length,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': exportSvg ? EXPORT_SVG_CSP : STORED_FILE_CSP,
    'Cache-Control': 'private, max-age=3600',
    ...(inline ? {} : { 'Content-Disposition': 'attachment' }),
  }
}

/** An export SVG's key in the bucket, as utils.getCloudLink names it (and its retired uploadImage did): <slate id>_<ms>.svg at the root. */
export const EXPORT_SVG_KEY = /^[A-Za-z0-9]{10,40}_\d{13}\.svg$/
