// The picture of a shared link to a slate, a design or a smart component in the library (GET /library/<slug>/og.png, 1200 by
// 630, the og:image of its page, item-meta.mjs). Before, none had one: a link in a chat showed words alone. It is drawn from what
// is published and its readers may see (content-for-reader.mjs), as an export draws a slate (a board as its lanes and cards, no
// note that waits for an answer, no comment). A slate is framed so its words can be read (slate-link-frame.mjs) and fades out
// where it goes on; a design shows one of its pages, the wide one where it has one. One that cannot be drawn in time shows its
// title. Kept once per published version.
import { createHash } from 'node:crypto'
import { componentSet } from '../../imports/api/common/component-add.mjs'
import { designSheets } from '../../imports/api/common/design/page-file.mjs'
import { slateForFile } from '../actions/slate-view.mjs'
import { exportTurns, slateSvgInTime } from '../common/slate-export.mjs'
import { lineGeometry } from '../common/slate-export-svg.mjs'
import { PICTURE_LIMITS, slatePicture } from '../common/slate-picture.mjs'
import { pointsOn } from '../common/slate-sight.mjs'
import { firstLetters, loadFaces, pictureDrawer, pictureKeeper } from '../learn/course-og.mjs'
import { contentForReader } from './content-for-reader.mjs'
import { besideTitle, goingOn, overStrip, pageBox, titleAlone, WIDE } from './link-card.mjs'
import { LINK_PICTURE, linkFrame } from './slate-link-frame.mjs'

/** The kinds whose link picture is drawn here. */
export const SLATE_KINDS = Object.freeze(['slate', 'component'])
// What a link's picture may hold: a page fetches it while somebody waits, and no renderer is held up by one.
const LIMITS = Object.freeze({ ...PICTURE_LIMITS, drawings: 1_500_000, outlines: 600_000, ms: 1500 })
// An outline longer than this is drawn as its box (a detailed drawing has a few thousand letters).
const LONGEST_OUTLINE = 200_000
const MOST_LETTERS = 4 * 1024 * 1024, BUDGET_MS = 4000

/** The slate a published item's content is drawn as: a component as a copy of it will be. */
export const slateOfContent = (content) => (content?.workshop ? { options: {}, nodes: [], ...componentSet(content.workshop, { x: 0, y: 0 }) } : content?.slate ?? null)

/** Who made a published item, as its picture says it. */
export const madeBy = (item) => (item?.origin === 'builtin' ? 'Slatebox' : firstLetters(item?.authorName, 40) || 'a Slatebox user')

/** A slate as a link's picture knows it: comments are neither drawn nor do they move what is shown. */
export const withoutComments = (slate) => ({ ...slate, nodes: (slate.nodes || []).filter((node) => node?.options?.isComment !== true) })

/** A slate read for a link's picture, and the time it has: { slate, picture, svg(frame, more) }. No comment is ever in one. */
export async function pictureForLink(stored, { now = Date.now } = {}) {
  const notes = withoutComments(stored).nodes
    .map((node) => (String(node?.options?.vectorPath ?? '').length > LONGEST_OUTLINE ? { ...node, options: { ...node.options, vectorPath: 'rectangle' } } : node))
  const slate = slateForFile({ ...stored, nodes: notes })
  const deadline = now() + BUDGET_MS
  return drawnBefore(slate, await slatePicture(slate, LIMITS, { pause: exportTurns({ deadline }) }), { deadline })
}
/** The same of a slate whose picture (common/slate-picture.mjs) is there already. */
export const drawnBefore = (slate, picture, { deadline = Date.now() + BUDGET_MS } = {}) =>
  ({ slate, picture, svg: (frame, { of = picture, ...more } = {}) => slateSvgInTime(of, { frame, ...more }, { deadline, maxBytes: MOST_LETTERS }) })

/** What of a slate its link's picture shows (slate-link-frame.mjs), by its notes and its lines. */
export const frameOf = (picture) => linkFrame(picture.nodes, lineGeometry(picture).map(({ d }) => pointsOn(d) ?? []))

/** The readable part of a slate over the strip with its name; null when nothing on it can be seen. only: the notes it may frame. */
export async function readablePart({ picture, svg }, { title, says }, faces, { only = picture.nodes } = {}) {
  const frame = frameOf({ ...picture, nodes: only })
  if (!frame) return null
  const { fades, nodes, lines } = goingOn({ ...picture, nodes: only }, frame)
  return overStrip({ svg: await svg(frame, { ...LINK_PICTURE, of: { ...picture, nodes, lines } }), ground: picture.background || '#ffffff', fades, title, says }, faces)
}

/** The page of a design that this box of the slate lies on, or null. */
export const pageUnder = (read, box) => designSheets(read.slate.nodes)?.sheets?.find(({ frame }) => {
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  return x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height
}) ?? null

/**
 * What a link's picture shows of a slate: a design's page beside or over its name, else the readable part. line: what a design's
 * says of it. only: this page of the design (pageUnder), not the one that suits a picture best.
 */
export async function slatePictureSvg(read, { title, says, line, only = null }, faces) {
  const sheets = only ? [only] : designSheets(read.slate.nodes)?.sheets
  if (!sheets?.length) return readablePart(read, { title: title || 'A slate', says }, faces)
  const page = sheets.find(({ frame }) => frame.width / frame.height >= WIDE) ?? sheets[0], box = pageBox(page.frame)
  return besideTitle({ svg: await read.svg(page.frame, { width: box.width, height: box.height }), box, title: title || 'A design', kicker: 'DESIGN', line }, faces)
}

/** A slate as its link's picture, an SVG; null when nothing on it can be drawn in time. item: { title, origin, authorName, kind }. */
export async function slateLinkPicture(stored, item = {}, faces = {}, { now = Date.now } = {}) {
  if (!stored) return null
  const by = madeBy(item)
  try {
    return await slatePictureSvg(await pictureForLink(stored, { now }), { title: item.title, says: `${item.kind === 'component' ? 'Smart component' : 'Slate'} by ${by}`, line: `by ${by} · copy it and make it yours` }, faces)
  } catch {
    return null
  }
}

/** The title alone, for what cannot be drawn. */
export const titleCard = (item, faces = {}) => titleAlone({ title: item.title || 'A slate', kicker: item.kind === 'component' ? 'SMART COMPONENT' : 'SLATE', line: `by ${madeBy(item)} · copy it and make it yours` }, faces)

/**
 * items, versions: the library's collections (raw). render(svg) → PNG bytes. infographics() → whether the library holds
 * infographics here (one whose own picture there is none of is a slate like another).
 * → { picture(slug) → { png, etag } | null }: null for what is not published, or another kind.
 */
export function createSlateOg({ items, versions, render, infographics = () => true, faces = null, keep = 120, now = Date.now }) {
  let loaded = faces
  const kept = pictureKeeper({ keep, now })
  const draw = pictureDrawer({ render, keep })
  return {
    async picture(slug) {
      const item = await items.findOne({ slug, kind: { $in: SLATE_KINDS }, status: 'published' }, { projection: { _id: 1, kind: 1, format: 1, publishedVersion: 1, pinnedVersion: 1, title: 1, authorName: 1, origin: 1 } })
      const n = item?.pinnedVersion || item?.publishedVersion
      if (!n || (item.format === 'infographic' && !infographics())) return null
      const key = `${item._id}:${n}:${item.title}:${madeBy(item)}`
      return kept(key, async () => {
        loaded ||= loadFaces()
        const version = await versions.findOne({ itemId: item._id, n }, { projection: { 'content.kind': 1, 'content.slate': 1, 'content.workshop': 1 } })
        const drawn = await slateLinkPicture(slateOfContent(contentForReader(version?.content)), item, loaded), plain = () => titleCard(item, loaded)
        const { svg, png } = await draw(key, () => drawn || plain(), plain)
        return { png, etag: `"so-${createHash('sha256').update(svg).digest('hex').slice(0, 24)}"` }
      })
    },
  }
}
