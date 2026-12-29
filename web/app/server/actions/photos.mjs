// Photos on a slate: slates.addPhoto takes a photo (its bytes from the phone app or a program, or a public https address
// from an agent) and adds it to a slate the caller may edit, as a picture note, or puts it in a note that is there
// (noteId), which keeps its place, size, shape, words and lines. The phone app's one write is this one (the viewer token's
// slates:add-photo scope, server/oauth/viewer.mjs).
//   - Who may add: the edit check every other write makes. Read-only and comment-only people are refused (403), a stranger
//     learns nothing (404).
//   - What may be added: at most 8 MB as sent, a JPEG, PNG or WebP by its first bytes (never a GIF,
//     SVG, PDF or HEIC: 415), at most 60 photos per person per hour (429). The server cleans it
//     (server/common/photo-clean.mjs): upright, at most 2560 pixels, written again with no metadata, so
//     its GPS location is never stored.
//   - An address is fetched by the server's one safe fetch: https and public only, every redirect checked, an image type,
//     capped in bytes and time (common/safe-fetch.mjs).
//   - Where it is kept: the app's one file store (server/common/fileStore.js, the S3 bucket on Cloud,
//     the database at /files/ on a self-host), under the same names as the editor's uploads.
//   - How it lands: one operation through the canvas save (canvasEdit), so revisions, undo,
//     the save core and every open canvas drawing it live are the same as any other edit. The phone
//     app's own photos save (they are the person's, from Slatebox's own app); a personal token's are
//     an agent's suggestion until a person keeps them, as every agent's canvas edit is.
import { Buffer } from 'node:buffer'
import { photoNoteSize, readPhoto } from 'slateboxjs/operations'
import { mirrorKept } from '../../imports/api/common/photos/photo-note.mjs'
import { pageUnder, photosPlan, placePhotos, waitingWords } from '../../imports/api/common/photos/photos.mjs'
import { citeWithPicture, hasPictureCredit } from '../../imports/api/common/picture-credit.mjs'
import { FetchRefused } from '../common/safe-fetch.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { canvasEdit, refuseWhilePaused, showAgent } from './slate-operations.mjs'

// (it waited for memory, and nobody else's picture was in its way: trying again soon would not help)
const NO_ROOM_TEXT = 'This server has too little free memory for this photo right now. A smaller one may work.'

export const PHOTO_LIMITS = Object.freeze({
  // The photo as sent, before it is cleaned.
  maxBytes: 8 * 1024 * 1024,
  altLength: 300,
  perHour: 60,
  fetchMs: 10000,
})

// base64 of maxBytes is 4/3 as long; the schema leaves room for that, the handler checks the bytes.
const MAX_BASE64 = Math.ceil(PHOTO_LIMITS.maxBytes / 3) * 4
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

/** How many bytes a base64 text decodes to, without decoding it. */
export const base64Bytes = (text) => Math.floor((text.length * 3) / 4) - (text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0)

const TOO_LARGE = 'Photos must be under 8 MB.'

const service = (deps) => {
  if (!deps.photos) throw problem(503, 'unavailable', 'Photo notes are not available on this server.')
  return deps.photos
}

// The photo as sent, checked by its size before a byte of it is decoded.
function photoBytes(text) {
  if (typeof text !== 'string' || !text.length) throw problem(400, 'invalid_request', 'Send the photo as base64 in photo.')
  if (text.length > MAX_BASE64 + 4 || base64Bytes(text) > PHOTO_LIMITS.maxBytes) throw problem(413, 'photo_too_large', TOO_LARGE)
  if (text.length % 4 !== 0 || !BASE64.test(text)) throw problem(400, 'invalid_request', 'photo must be base64 (no data: prefix, no line breaks).')
  return Buffer.from(text, 'base64')
}

// What was asked, refused before anything is read or fetched: a photo too large or not base64, both or neither of its two
// forms, a place for a note that has one. → the photo's bytes when it came as base64, else null.
function askedBytes(input) {
  if (input.photo !== undefined && input.url !== undefined) throw problem(400, 'invalid_request', 'Send the photo as url or as photo, not both.')
  if (input.noteId && input.center) throw problem(400, 'invalid_request', 'A note keeps its place when its photo changes. Send noteId or center, not both.')
  if (input.photo !== undefined) return photoBytes(input.photo)
  if (input.url === undefined && !(input.noteId && input.alt !== undefined)) throw problem(400, 'invalid_request', 'Send the photo: url, its public https address, or photo, its base64.')
  return null
}

export const noteIdInput = { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_-]+$', description: 'Put the picture in this note instead of adding one: the note keeps its place, size, shape, words and lines.' }

/** The note a picture goes into, or a refusal in plain words. */
export function pictureNote(slate, noteId) {
  const node = (slate.nodes || []).find((one) => one?.options?.id === noteId)
  if (!node || node.options.isComment) throw problem(404, 'note_not_found', 'That note is not on the slate. Read the slate again for its notes.')
  if (node.options.isLocked === true) throw problem(409, 'note_locked', 'That note is locked. Unlock it before changing its picture.')
  if (node.options.media) throw problem(409, 'video_note', 'That note plays a video, so it takes no picture.')
  return node.options
}

/** The one change that puts a picture in a note; a mirrored one stays mirrored. credit: a found picture's; none takes an earlier picture's credit off. */
export const pictureChange = (options, photo, cite, crop = mirrorKept(options, photo)) => ({ kind: 'update_nodes', target: { ids: [options.id] }, changes: { photo, ...(crop && { design: { crop } }), ...(waitingWords(options) && { text: '' }), ...(options.artwork && { artwork: null }), ...(cite !== undefined && { cite }) } })

const wordsOf = (alt) => String(alt ?? '').replace(/\s+/g, ' ').trim()

// The photo, fetched from its address.
async function fetchedPhoto(input, deps) {
  if (!deps.fetchPicture) throw problem(503, 'unavailable', 'This server fetches no pictures. Send the photo itself, as base64 in photo.')
  try {
    const found = await deps.fetchPicture(input.url, { maxBytes: PHOTO_LIMITS.maxBytes, timeoutMs: PHOTO_LIMITS.fetchMs })
    return found.bytes
  } catch (error) {
    throw problem(422, 'photo_not_fetched', `The photo could not be read from that address. ${error instanceof FetchRefused ? error.message : 'Send another https address of a JPEG, PNG or WebP.'}`.slice(0, 300))
  }
}

export const slatesAddPhoto = defineAction({
  id: 'slates.addPhoto',
  title: 'Add photo',
  description:
    'Add a photo to a slate you can edit, as a picture note, or put it in a note that is there (noteId), which keeps its place, size, shape, words and lines. Send url, a public https address of a JPEG, PNG or WebP, or photo, the same as base64 (at most 8 MB; others are refused with 415, larger with 413). The server turns it upright, shrinks it to fit 2560 pixels and removes its metadata, its location included, before it is stored. alt says what it shows, for a screen reader; noteId and alt alone change only those words. center places the middle of a new note, in canvas units, and over a page of a design it becomes part of that page; without it the note goes beside the slate\'s notes. A new note is 320 on its longer side. At most 60 photos per person per hour (429). One save, like slates.applyOperations; mode "preview" stores nothing. Added by an agent with a personal token, the change is a live suggestion (202, outcome "suggested") for people on the slate to keep or discard.',
  toolset: 'slates',
  heldTool: true,
  words: 'photo picture image upload own replace swap change picture alt text jpeg png my',
  tool: { name: 'add_photo', title: 'Add a photo', description: 'Add a photo from a public https address to a slate, or put it in a note that is there, which keeps its place, size and words.' },
  kind: 'write',
  scope: 'slates:add-photo',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'POST', path: '/slates/{shareId}/photos', operationId: 'addPhotoNote' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  // A photo of 8 MB is about 11 MB as base64 in the JSON body.
  bodyLimit: '12mb',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      url: { type: 'string', minLength: 12, maxLength: 2000, pattern: '^https://', description: 'The photo\'s public https address: a JPEG, PNG or WebP of at most 8 MB. The server fetches and keeps its own copy.' },
      // No maxLength: a photo too large answers 413 (the handler counts its bytes); the body limit caps the request.
      photo: { type: 'string', minLength: 1, description: 'The photo itself instead of url, base64: a JPEG, PNG or WebP of at most 8 MB.' },
      noteId: noteIdInput,
      alt: { type: 'string', maxLength: PHOTO_LIMITS.altLength, description: 'What the photo shows, for a screen reader.' },
      center: {
        type: 'object',
        description: 'Where the middle of a new note goes, in canvas units: the middle of what the person is looking at.',
        properties: {
          x: { type: 'number', minimum: -1000000, maximum: 1000000 },
          y: { type: 'number', minimum: -1000000, maximum: 1000000 },
        },
        required: ['x', 'y'],
        additionalProperties: false,
      },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string' },
      shareId: { type: 'string' },
      revision: { type: 'integer' },
      message: { type: 'string' },
      nodeId: { type: 'string', description: 'The photo note\'s id.' },
      url: { type: 'string', description: 'The stored photo\'s address.' },
      width: { type: 'integer', description: 'The stored photo\'s width in pixels.' },
      height: { type: 'integer', description: 'The stored photo\'s height in pixels.' },
      outcome: { type: 'string', enum: ['saved', 'suggested'], description: 'suggested: added by an agent with a personal token, the change is shown live on the slate for a person to keep or discard; nothing is saved yet.' },
      suggestion: { type: 'object', description: 'outcome suggested: the suggestion (actionId, items) as list_suggestions gives it.' },
      report: { type: 'object' },
    },
    required: ['ok', 'shareId', 'message', 'url', 'width', 'height'],
  },
  load: loadSlateForCaller(true),
  // An agent's call refused here is never held for its person first; every call is checked again in the handler.
  precheck: (_principal, input) => { askedBytes(input) },
  async handler(principal, input, ctx) {
    const bytes = askedBytes(input)
    await refuseWhilePaused(principal, ctx)
    const { deps, resource: slate } = ctx
    const photos = service(deps)
    const preview = ctx.mode === 'preview'
    const into = input.noteId ? pictureNote(slate, input.noteId) : null
    const alt = wordsOf(input.alt)
    let photo
    let stored = null
    if (input.photo === undefined && input.url === undefined) {
      // Only the words: the photo that is there stays.
      const held = readPhoto({ ...into, photo: into.photo ?? { width: into.imageOrigWidth, height: into.imageOrigHeight } })
      if (!held) throw problem(409, 'no_photo', 'That note shows no photo to describe. Send one with url.')
      photo = { url: held.url, width: held.width, height: held.height, ...(alt && { alt }) }
    } else {
      // Counted once, however often this same photo comes again because the server was busy.
      const same = ctx.idempotencyKey && ctx.fingerprint ? JSON.stringify([principal.userId, ctx.idempotencyKey, ctx.fingerprint]) : null
      if (!photos.limit.take(principal.userId, same)) throw problem(429, 'rate_limited', 'Too many photos added in the last hour. Try again later.')
      let cleaned
      try {
        cleaned = await photos.clean(bytes ?? (await fetchedPhoto(input, deps)), { who: principal.userId })
      } catch (error) {
        if (same && error?.status === 503) photos.limit.mayComeAgain?.(same)
        if (error?.name === 'PhotoRefused') throw problem(error.status, error.code, error.noRoom ? NO_ROOM_TEXT : error.message, error.status === 503 ? { retryAfter: 5 } : {})
        throw error
      }
      stored = await photos.store({ userId: principal.userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext, dryRun: preview })
      photo = { url: stored.url, width: cleaned.width, height: cleaned.height, ...(alt && { alt }) }
    }
    const size = photoNoteSize(photo.width, photo.height)
    // over a page of a design the photo is a part of that page; elsewhere its middle is where the person is looking
    const notes = (slate.nodes || []).map((node) => node?.options)
    const onPage = input.center && !into && pageUnder(notes, input.center) ? photosPlan([photo], placePhotos([photo], input.center, notes, { pointed: true })).operations : null
    const at = input.center ? { x: Math.round(input.center.x - size.width / 2), y: Math.round(input.center.y - size.height / 2) } : null
    const operations = into
      ? [pictureChange(into, photo, stored && hasPictureCredit(into) ? citeWithPicture(into.cite, photo.url, null) : undefined)]
      : onPage ?? [{ kind: 'add_nodes', count: 1, photo, ...(at && at) }]
    let result
    try {
      result = await canvasEdit(principal, {
        shareId: input.shareId,
        plan: { message: !into ? 'Added a photo.' : stored ? 'Changed the picture.' : 'Changed what the photo\'s words say.', operations },
        userMessage: !into ? 'Add photo' : stored ? 'Change the picture' : 'Describe the photo',
        // Made on the revision as read: adding never conflicts, and a note changed meanwhile is refused by the save core.
        expectedRevision: slate.revision ?? 0,
      }, ctx)
    } catch (error) {
      // Nothing points at a photo whose note was not saved.
      if (!preview && stored) await photos.remove(stored.key).catch(() => {})
      throw error
    }
    const body = result.body
    // A personal token's agent shows its pointer on the new note; the phone app is the person, not an agent.
    if (!preview && principal.kind === 'agent' && result.status === 201 && principal.firstParty !== 'viewer') await showAgent(principal, slate, body, deps)
    return {
      status: result.status,
      body: {
        ok: true,
        mode: ctx.mode,
        shareId: body.shareId,
        revision: body.revision,
        message: body.message,
        nodeId: into?.id ?? body.report?.created?.[0] ?? body.suggestion?.items?.find((item) => item.kind === 'add')?.nodeId,
        url: photo.url,
        width: photo.width,
        height: photo.height,
        ...(!preview && { outcome: body.outcome || 'saved' }),
        ...(body.suggestion && { suggestion: body.suggestion }),
        report: body.report,
      },
    }
  },
})

export default [slatesAddPhoto]
