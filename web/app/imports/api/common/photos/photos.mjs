// Photos onto a slate, the parts without a browser: which files are photos, what a person is told when one is not, how
// several land tidily, and the changes a photo makes to a note. Pure; the page (imports/ui/components/photos) and its tests
// share it.
import { freeSpotNear, noteBoxes, placeOf } from '../free-spot.mjs'
import { citeWithPicture, hasPictureCredit } from '../picture-credit.mjs'
import { ALT_LENGTH, mirrorKept, takesPicture } from './photo-note.mjs'
import { pageMostSeen } from '../design/bar-place.mjs'

export const PHOTO_RULES = Object.freeze({
  // photos in one go; the server also takes at most 60 a person an hour
  atOnce: 30,
  // sent at the same time
  together: 3,
  // the server's own ceiling for one photo as sent (server/common/photo-clean.mjs)
  maxBytes: 8 * 1024 * 1024,
  // a file larger than this is not opened: it would take the page's memory
  maxOpenBytes: 80 * 1024 * 1024,
  maxSide: 2560,
  altLength: ALT_LENGTH,
})

/** What the file picker offers. HEIC is listed so a phone offers its own photos; whether it opens is the browser's to say. */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif'

const ENDINGS = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif', heic: 'heic', heif: 'heic', avif: 'avif' }

/** 'jpeg', 'png', 'webp', 'gif', 'heic', 'avif', or null for a file that is not a photo (an SVG, a PDF, a video). */
export function photoFileKind(file) {
  const type = String(file?.type ?? '').toLowerCase()
  const named = ENDINGS[/\.([a-z0-9]+)$/i.exec(String(file?.name ?? ''))?.[1]?.toLowerCase()] ?? null
  if (/^image\/hei[cf]/.test(type)) return 'heic'
  const byType = /^image\/(jpeg|jpg|pjpeg|png|webp|gif|avif)$/.exec(type)?.[1]
  if (byType) return byType === 'jpg' || byType === 'pjpeg' ? 'jpeg' : byType
  // Some systems give no type at all for a photo from a phone.
  return type && type !== 'application/octet-stream' ? null : named
}

const shortName = (name) => { const text = String(name ?? '').trim(); return text.length > 40 ? `${text.slice(0, 26)}…${text.slice(-12)}` : text || 'That file' }

export const PHOTO_WORDS = Object.freeze({
  notPhoto: (name) => `${shortName(name)} is not a photo. Add JPEG, PNG, WebP, GIF or HEIC photos.`,
  heic: (name) => `This browser cannot open ${shortName(name)}, a HEIC photo. Add it from Safari, or save it as a JPEG first.`,
  unreadable: (name) => `${shortName(name)} could not be opened. Save it as a JPEG or PNG and try again.`,
  tooLarge: (name) => `${shortName(name)} is too large. Photos can be up to 8 MB once they are shrunk to fit.`,
  tooMany: `Up to ${PHOTO_RULES.atOnce} photos at a time. The first ${PHOTO_RULES.atOnce} are on their way.`,
  offline: 'You are offline. Try again when you are connected.',
  failed: (name) => `${shortName(name)} could not be sent. Check your connection and try again.`,
  locked: 'That note is locked. Unlock it to change its picture.',
  signIn: 'Sign in to add photos.',
})

/** The files a person gave, sorted out: { photos, refused: [{ name, why }], over } (over: more than one go takes). */
export function sortFiles(files) {
  const photos = []
  const refused = []
  let over = 0
  for (const file of files ?? []) {
    const kind = photoFileKind(file)
    if (!kind) refused.push({ name: file?.name ?? '', why: PHOTO_WORDS.notPhoto(file?.name) })
    else if (file.size > PHOTO_RULES.maxOpenBytes) refused.push({ name: file.name, why: PHOTO_WORDS.tooLarge(file.name) })
    else if (photos.length >= PHOTO_RULES.atOnce) over += 1
    else photos.push(file)
  }
  return { photos, refused, over }
}

/** The photos on a clipboard or a drop (a DataTransfer), as files; [] when it holds none. */
export function filesIn(data) {
  const listed = [...(data?.files ?? [])]
  if (listed.length) return listed
  return [...(data?.items ?? [])].filter((item) => item?.kind === 'file').map((item) => item.getAsFile?.()).filter(Boolean)
}

/** "Adding 3 of 8 photos…" */
export const progressLine = ({ done, total }) => (total === 1 ? 'Adding your photo…' : `Adding ${Math.min(done + 1, total)} of ${total} photos…`)
/** What is said when they have landed. */
export const doneLine = (count) => (count === 1 ? 'Photo added.' : `${count} photos added.`)

const GAP = 24
const LONG_SIDE = 320
// A very wide or very tall photo gets a frame no narrower than a third, so a row of them stays a row; the photo fills it.
const shapeOf = ({ width, height }) => Math.min(3, Math.max(1 / 3, (Number(width) || 1) / (Number(height) || 1)))

/**
 * Where these photos go: → [{ x, y, width, height }] in canvas units, in the order given. One photo is 320 on its longer
 * side. Several are set in rows of the same width with even gaps, like a page of an album; the last, shorter row keeps the
 * rows' usual height. The whole block takes the free place nearest to `centre`, clear of the notes in `taken`.
 */
export function layOutPhotos(photos, centre, taken = []) {
  if (!photos.length) return []
  if (photos.length === 1) {
    const { width, height } = photos[0]
    const scale = LONG_SIDE / Math.max(width, height)
    const size = { width: Math.max(20, Math.round(width * scale)), height: Math.max(20, Math.round(height * scale)) }
    return [freeSpotNear(centre, size, taken)]
  }
  const columns = photos.length === 2 ? 2 : Math.min(5, Math.ceil(Math.sqrt(photos.length)))
  const wide = columns * 240 + (columns - 1) * GAP
  const rows = []
  for (let i = 0; i < photos.length; i += columns) rows.push(photos.slice(i, i + columns).map(shapeOf))
  const heightOf = (row) => (wide - GAP * (row.length - 1)) / row.reduce((sum, shape) => sum + shape, 0)
  const full = rows.filter((row) => row.length === columns).map(heightOf)
  const usual = full.reduce((sum, height) => sum + height, 0) / full.length
  const boxes = []
  let top = 0
  for (const row of rows) {
    const high = Math.round(row.length === columns ? heightOf(row) : Math.min(usual, heightOf(row)))
    let left = 0
    row.forEach((shape, at) => {
      // the last of a full row ends exactly on the block's edge
      const width = row.length === columns && at === columns - 1 ? wide - left : Math.round(high * shape)
      boxes.push({ x: left, y: top, width, height: high })
      left += width + GAP
    })
    top += high + GAP
  }
  const block = freeSpotNear(centre, { width: wide, height: top - GAP }, taken, { step: 80, rings: 30 })
  return boxes.map((box) => ({ ...box, x: block.x + box.x, y: block.y + box.y }))
}

// (false for a note with no place, as nothing compares with NaN)
const inside = (o, point) => { const { x, y } = placeOf(o); return point.x >= x && point.x <= x + (Number(o.width) || 0) && point.y >= y && point.y <= y + (Number(o.height) || 0) }

/** The page of a design under a point, topmost first, or null. notes: note options, bottom first. */
export const pageUnder = (notes, point) => notes.findLast((o) => o?.page && inside(o, point)) ?? null

/**
 * Where photos go when nobody pointed: the middle of what is on screen; but the page being worked on takes them, also when it
 * was moved half out of sight (a photo landed on the slate below the invitation it was meant for). view: { x, y, width, height },
 * the part of the slate on screen; selected: the options of what is selected.
 */
export function photoSpot(notes, view, selected = []) {
  const middle = { x: view.x + view.width / 2, y: view.y + view.height / 2 }
  const chosen = new Set(selected.map((o) => (o?.page ? o.id : o?.pageId)).filter(Boolean))
  const page = (chosen.size === 1 && pageMostSeen(notes.filter((o) => chosen.has(o?.id)), view, 0)) || (!pageUnder(notes, middle) && pageMostSeen(notes, view))
  const under = page || pageUnder(notes, middle)
  if (!under) return middle
  const { x, y } = placeOf(under), step = under.width / 16
  let spot = page ? { x: x + page.width / 2, y: y + page.height / 2 } : middle
  // one after another at the same spot they would lie exactly over each other: each steps down and across
  const there = notes.filter((o) => o?.image && o.pageId === under.id).map((o) => ({ x: placeOf(o).x + o.width / 2, y: placeOf(o).y + o.height / 2 }))
  for (let i = 0; i < 6 && there.some((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < step / 2); i += 1) spot = { x: spot.x + step, y: spot.y + step }
  return spot
}

// On a page the photos are part of the design: at the point, as large as reads well there, wholly on the page, over
// whatever is under them. (Off a page they keep clear of the notes.)
function layOutOnPage(photos, centre, page) {
  const boxes = layOutPhotos(photos, centre)
  if (!boxes.length) return boxes
  const left = Math.min(...boxes.map((box) => box.x)), top = Math.min(...boxes.map((box) => box.y))
  const wide = Math.max(...boxes.map((box) => box.x + box.width)) - left, high = Math.max(...boxes.map((box) => box.y + box.height)) - top
  const share = photos.length === 1 ? 0.6 : 0.84
  const scale = Math.min((page.width * share) / wide, (page.height * share) / high)
  const at = (middle, size, from, room) => Math.min(from + room - size, Math.max(from, middle - size / 2))
  const corner = placeOf(page)
  const x = at(centre.x, wide * scale, corner.x, page.width), y = at(centre.y, high * scale, corner.y, page.height)
  return boxes.map((box) => ({ x: Math.round(x + (box.x - left) * scale), y: Math.round(y + (box.y - top) * scale), width: Math.round(box.width * scale), height: Math.round(box.height * scale) }))
}

/** Whether a note's words are only what an empty place says until its photo comes ("Put your photo here"): they go with it. */
export const waitingWords = (o) => Boolean(o?.slot === 'picture' && !o.image && !o.media && String(o.text ?? '').trim())

/**
 * Where photos go around a point: → { boxes, into, page }. Beside the notes; or, over a page of a design, on that page
 * (page: its id): its empty places for a picture take the first ones (into: their ids, in reading order) and the rest are
 * laid out there. pointed: someone chose this very point, so a single photo goes there and nowhere else. words: the page's
 * words a photo would cover, which come in front of it, so they are still read.
 */
export function placePhotos(photos, centre, notes, { pointed = false } = {}) {
  const page = pageUnder(notes, centre)
  if (!page) return { boxes: layOutPhotos(photos, centre, noteBoxes({ nodes: { allNodes: notes } })), into: [], page: null }
  const empty = pointed && photos.length === 1 ? [] : notes.filter((o) => o?.pageId === page.id && o.slot === 'picture' && !o.image && !o.media && !o.isLocked)
    .sort((a, b) => placeOf(a).y - placeOf(b).y || placeOf(a).x - placeOf(b).x)
  const into = empty.slice(0, photos.length).map((o) => o.id), said = empty.slice(0, photos.length).filter(waitingWords).map((o) => o.id)
  const boxes = layOutOnPage(photos.slice(into.length), centre, page)
  const covered = ({ x, y }, { width, height }) => boxes.some((b) => x < b.x + b.width && b.x < x + width && y < b.y + b.height && b.y < y + height)
  const words = notes.filter((o) => o?.pageId === page.id && String(o.text ?? '').trim() && !o.image && !o.svgContent && !o.isLocked && covered(placeOf(o), { width: Number(o.width) || 0, height: Number(o.height) || 0 })).map((o) => o.id)
  return { boxes, into, page: page.id, words, ...(said.length && { said }) }
}

/** The one edit that puts them there (placePhotos): a note each, or the picture of a place that was empty (said: the ones with waiting words, which go). One Undo takes all of it back. part: what it is to the design (a logo). */
export function photosPlan(photos, { boxes, into = [], said = [], page = null, words = [], part = null }) {
  return {
    message: doneLine(photos.length),
    operations: [...photos.map(({ url, width, height, alt }, i) => {
      const photo = { url, width, height, ...(alt ? { alt } : {}) }
      return i < into.length
        ? { kind: 'update_nodes', target: { ids: [into[i]] }, changes: { photo, ...(said.includes(into[i]) && { text: '' }) } }
        : { kind: 'add_nodes', count: 1, photo, ...boxes[i - into.length], ...(page && { style: { borderWidth: 0, design: { page, ...(part && { part }) } } }) }
    }), ...(words.length ? [{ kind: 'update_nodes', target: { ids: words }, changes: { order: 'front' } }] : [])],
  }
}

/**
 * Another photo in a note's frame, as the canvas's own packages: the note keeps its place, size, shape, words and lines,
 * and its mirror (photo-note.mjs). The credit of a found picture goes with that picture. A drawn illustration is taken off first, as it would hide the photo.
 */
export function replacePackages(photo, options = {}) {
  const packages = [{ type: 'onNodeImageChanged', data: { img: photo.url, w: photo.width, h: photo.height, alt: photo.alt ?? '' } }]
  if (waitingWords(options)) packages.push({ type: 'onNodeTextChanged', data: { text: '' } })
  const imageCrop = mirrorKept(options, photo), more = { ...(hasPictureCredit(options) && { cite: citeWithPicture(options.cite, photo.url, null) }), ...(imageCrop && { imageCrop }) }
  if (Object.keys(more).length) packages.push({ type: 'onNodeOptionsChanged', data: { options: more } })
  return options.artwork ? [{ type: 'onNodeArtworkChanged', data: { svgContent: null, artwork: null } }, ...packages] : packages
}

/** The topmost note under a point (canvas units) that takes a picture, or null. nodes: the engine's, bottom first. */
export function pictureNoteAt(nodes, point) {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const o = nodes[i]?.options
    if (!o || o.isComment) continue
    if (!inside(o, point)) continue
    // a page of a design takes the photo as a new part of it, never as another background
    if (o.page) return null
    // a note lying over a picture (its words) lets the drop through only when it has no fill of its own
    if (takesPicture(o)) return nodes[i]
    if (Number(o.opacity ?? 1) > 0) return null
  }
  return null
}
