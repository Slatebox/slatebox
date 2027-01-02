// The pictures chats and posts show with a link somebody shares: a public slate's (/canvas/<id>), a shared link's (/s/<id>)
// and that of a presentation published without a style, drawn as the library's are (library/slate-og.mjs): the part of the
// slate whose words can be read, over a strip with its name. They say who made nothing.
//
// Whether a slate is public is asked of the database at every request, before a picture made earlier is looked at: made
// private or deleted, it has none. What it shows is what whoever only reads the slate is given (library/content-for-reader.mjs)
// and no comment. A picture is made once for each state of the slate; its address names that state, so a chat asks again
// once the slate has changed. No Meteor.
import { createHash } from 'node:crypto'
import { designSheets } from '../../imports/api/common/design/page-file.mjs'
import { deckFileSteps } from '../actions/presentations.mjs'
import { contentForReader } from '../library/content-for-reader.mjs'
import { firstStepSvg } from '../library/deck-link-picture.mjs'
import { titleAlone } from '../library/link-card.mjs'
import { drawnBefore, pageUnder, pictureForLink, slatePictureSvg, withoutComments } from '../library/slate-og.mjs'
import { loadFaces, pictureDrawer, pictureKeeper } from '../learn/course-og.mjs'
import { sameTime } from '../actions/same-time.mjs'
import { PUBLIC_SLATE as PUBLIC, publicSlate, slateShareText } from './share-image.mjs'
import { slateOfDeck } from './slate-of-deck.mjs'
import { STORED_FILE_CSP } from './stored-file-headers.mjs'

const SLATE_ID = /^[A-Za-z0-9_-]{1,80}$/
/** What says which state of a slate a picture is of, and whether there is one at all. */
export const SHARED_PICTURE_FIELDS = Object.freeze({ shareId: 1, revision: 1, lastSaved: 1, 'options.name': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1, 'creative.model': 1, boards: 1, projectId: 1 })
const DRAWN_FIELDS = Object.freeze({ shareId: 1, revision: 1, options: 1, nodes: 1, creative: 1, boards: 1, projectId: 1 })
const SAYS = 'Slate', LINE = 'A design made with Slatebox'

/** The projection that brings a note with a person's own photo, if there is one: the server's drawing has none, so such a slate keeps the picture its editor's page took. */
export const PHOTO_NOTE = Object.freeze({ nodes: { $elemMatch: { 'options.image': { $exists: true, $nin: [null, '', false] }, 'options.styleRole': { $exists: false } } } })
export const showsPhoto = (slate) => (slate?.nodes ?? []).some((node) => node?.options?.image && !node.options.styleRole)

/** What link() reads of a shared link's version. */
export const LINK_PICTURE_FIELDS = Object.freeze({ name: 1, slate: 1, picture: 1, 'slides.steps': 1, 'slides.picture': 1, 'deck.name': 1 })

/** The state of a slate, in a few letters. */
export const slateState = (slate) => createHash('sha256')
  .update(JSON.stringify([slate._id, slate.revision ?? null, +new Date(slate.lastSaved ?? 0) || 0, slate.options?.name ?? null, slate.creative?.model ?? null, slate.boards ?? null])).digest('hex').slice(0, 20)
/** The address of a public slate's picture. */
export const sharedPictureUrl = (slate, origin) => `${origin}/slate-picture/${slate.shareId}/${slateState(slate)}.png`

/** A presentation: its first step, or of a design the page that step is on. alone: nothing else of the slate stands in for it (null). */
async function talkSvg(read, steps, title, faces, { alone = false } = {}) {
  const says = `Presentation · ${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`, first = steps.find((step) => step.box), only = first && pageUnder(read, first.box)
  if (only) return slatePictureSvg(read, { title, says, line: says, only }, faces)
  const design = Boolean(designSheets(read.slate.nodes)?.sheets)
  return (design && !alone ? null : await firstStepSvg(read, steps, { title }, faces)) || (alone ? null : slatePictureSvg(read, { title, says, line: says }, faces))
}

const etagOf = (svg) => `"sp-${createHash('sha256').update(svg).digest('hex').slice(0, 24)}"`

/**
 * slates: the slates' collection (raw). start(slate): the slate as whoever comes to it finds its boards (learn/check-copy.mjs).
 * render(svg) → PNG bytes. faces: course-og.mjs loadFaces() (loaded on the first picture when not given). keep: pictures kept.
 */
export function createSharedPictures({ slates, start = async (slate) => slate, render, faces = null, keep = 120, now = Date.now }) {
  let loaded = faces
  const kept = pictureKeeper({ keep, now })
  const draw = pictureDrawer({ render, keep })
  // svgOf(faces) → { svg, title }: without an svg, or with one that is too much to draw, the title stands alone
  const made = (key, svgOf, kicker) => kept(key, async () => {
    loaded ||= loadFaces()
    const out = await svgOf(loaded)
    if (!out) return null
    const { svg: drawn, title } = out, plain = () => titleAlone({ title, kicker, line: 'Made with Slatebox' }, loaded)
    const { svg, png } = await draw(key, () => drawn || plain(), plain)
    return { png, etag: etagOf(svg) }
  })
  return {
    /** A public slate's → { png, etag }, or null: there is none, it is not public, or it is gone. */
    async slate(shareId) {
      if (typeof shareId !== 'string' || !SLATE_ID.test(shareId)) return null
      const row = await slates.findOne({ shareId, ...PUBLIC }, { projection: SHARED_PICTURE_FIELDS })
      if (!publicSlate(row)) return null
      const title = slateShareText(row)?.title || 'A slate'
      return made(`slate:${row._id}:${slateState(row)}`, async (own) => {
        const stored = await slates.findOne({ _id: row._id, ...PUBLIC }, { projection: DRAWN_FIELDS })
        if (!publicSlate(stored)) return null
        const { slate } = contentForReader({ slate: await start(stored) })
        return { title, svg: await pictureForLink(slate, { now }).then((read) => slatePictureSvg(read, { title, says: SAYS, line: LINE }, own)).catch(() => null) }
      }, 'SLATE')
    },
    /**
     * A shared link's, of the version it shows (shared-links/versions.mjs: nothing in it that a visitor may not see) → { png, etag }.
     * link: one that is on, asked just before; one that gives only its presentation shows a step of it or its title, never the slate. version(): its row with LINK_PICTURE_FIELDS. present: that of its presentation.
     */
    async link(link, version, { present = false } = {}) {
      const alone = present && Boolean(link.forms) && !link.forms.includes('view')
      return made(`link:${link._id}:${link.version}:${present}:${alone}`, async (own) => {
        const row = await version()
        if (!row?.picture) return null
        const title = (present && row.deck?.name) || row.name, drawing = (present && row.slides?.picture) || row.picture
        // (the copy says where a design's pages are)
        const read = drawnBefore(JSON.parse(row.slate), JSON.parse(drawing))
        const steps = row.slides?.steps || []
        return { title, svg: await (alone || (present && steps.length) ? talkSvg(read, steps, title, own, { alone }) : slatePictureSvg(read, { title, says: SAYS, line: LINE }, own)).catch(() => null) }
      }, present ? 'PRESENTATION' : 'SLATE')
    },
  }
}

/**
 * A presentation published without a style, as an SVG: its first step, or null when it cannot be drawn as its visitors see it.
 * slate: the slate it was published over, as stored, or the copy it plays. row: the presentation.
 */
export async function publishedPictureSvg({ slate, row }) {
  if (!slate || showsPhoto(slate)) return null
  const shown = contentForReader({ slate, deck: row }), over = slateOfDeck(withoutComments(shown.slate), shown.deck), steps = deckFileSteps(shown.deck, over)
  return steps.length ? talkSvg(await pictureForLink(over), steps, shown.deck.name, loadFaces()) : null
}

/** GET /slate-picture/<id>/<state>.png on the app's express app. addressOf(req), allowed(address, cost, perMinute): the pictures' own limit. */
export function mountSharedPictures(app, { pictures, addressOf = () => 'unknown', allowed = () => true, log = (...words) => console.error(...words) }) { // eslint-disable-line no-console
  app.get(/^\/slate-picture\/([A-Za-z0-9_-]{1,80})\/[0-9a-f]{1,64}\.png$/, async (req, res) => {
    const say = (status, words) => { res.setHeader('Cache-Control', 'no-store'); return res.status(status).type('text/plain').send(words) }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (!allowed(addressOf(req), 5, 240)) return say(429, 'Too many requests. Try again in a minute.')
    const began = performance.now()
    try {
      const found = await pictures.slate(req.params[0])
      if (!found) await sameTime(began)
      if (!found) return say(404, 'There is nothing public at that address.')
      // kept by nobody between: whether the slate is still public is asked each time
      res.setHeader('Cache-Control', 'private, no-cache, no-transform')
      res.setHeader('CDN-Cache-Control', 'no-store')
      res.setHeader('X-Robots-Tag', 'noindex')
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      res.setHeader('Content-Security-Policy', STORED_FILE_CSP)
      res.setHeader('ETag', found.etag)
      if (req.headers['if-none-match'] === found.etag) return res.status(304).end()
      return res.status(200).type('image/png').send(found.png)
    } catch (error) {
      log('[shared pictures]', error?.message)
      return say(error?.code === 'busy' ? 503 : 500, 'The picture could not be made. Try again shortly.')
    }
  })
}
