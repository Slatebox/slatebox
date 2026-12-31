// A public course's share picture (Slatebox Learn, public courses): GET /library/<slug>/og.png, 1200 by 630, the
// picture a link to the course shows in a chat, a post or a search result, and the og:image of the app's course page
// and of the site's slatebox.com/courses/<slug>/.
//
// It is the course card drawn large: the course's palette, the opening chapter's kit scene painted in it (kit/scenes.mjs,
// the infographics kit's own art), the topic, the title, minutes, questions and author, and the badge's seal. The words
// are drawn as paths in the app's self-hosted faces (public/fonts: Fraunces, Inter, IBM Plex Mono, read with fontkit),
// so the PNG renderer (librsvg in a child process, server/common/render-svg.mjs) needs no font of its own and every
// server draws the same picture. Letters those faces lack (Chinese, Arabic, an emoji) are left as text for the server's
// own fonts (server/common/server-letters.mjs), and so is all of it when a face cannot be read.
//
// Drawn SVG to PNG with sharp and kept per published version (a new version, or a changed item, draws again).
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { create as openFont } from 'fontkit'
import { spareFont } from '../common/served-fonts.mjs'
import { SCENES, paintTokens, sceneById } from '../../imports/api/common/infographics/kit/index.mjs'
import { readableOn } from '../../imports/api/common/infographics/compile.mjs'
import { sceneTokens } from '../../imports/api/common/learn/course-script.mjs'
import { breaksOf, familiesOf, languageOf, lettersOf, plainText, RIGHT_TO_LEFT, UNSEEN, widthOfLetters } from '../common/letters.mjs'
import { cardPalette } from '../../imports/api/common/learn/public-catalog.mjs'
import { SvgRenderError } from '../common/svg-pictures.mjs'
import { plainColor } from '../../imports/api/common/svg-values.mjs'
import { plainXmlText } from '../../imports/api/common/plain-xml.mjs'

export const OG_SIZE = Object.freeze({ width: 1200, height: 630 })
const LEFT = 72
const TEXT_WIDTH = 610

// The faces a picture uses: [folder, file stem, weight].
export const OG_FACES = Object.freeze({
  display: ['fraunces', 'fraunces', 800],
  text: ['inter', 'inter', 600],
  strong: ['inter', 'inter', 800],
  mono: ['ibm-plex-mono', 'ibm-plex-mono', 700],
})

const esc = (value) => plainXmlText(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Where public/fonts is: the Meteor bundle's browser assets (programs/web.browser/app/fonts), else the source tree
// above the working directory (the node tests).
export function fontsHome() {
  const candidates = []
  const serverDir = globalThis.__meteor_bootstrap__?.serverDir
  if (serverDir) candidates.push(join(serverDir, '..', 'web.browser', 'app', 'fonts'))
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    candidates.push(join(dir, 'public', 'fonts'), join(dir, 'web', 'app', 'public', 'fonts'))
    if (dirname(dir) === dir) break
  }
  return candidates.find((dir) => existsSync(join(dir, 'fraunces'))) || null
}

/** The faces as fontkit fonts: { display: [latin, latinExt], ... }, a face that cannot be read left out. */
export function loadFaces(home = fontsHome()) {
  const out = {}
  if (!home) return out
  for (const [role, [folder, stem, weight]] of Object.entries(OG_FACES)) {
    const list = []
    // (a face whose license reserves its name is one whole file, not cut by script: scripts/design-fonts/build.py)
    for (const name of [`${stem}-latin-${weight}-normal`, `${stem}-latin-ext-${weight}-normal`, `roman-${weight}`]) {
      const file = join(home, folder, `${name}.woff2`)
      try {
        if (existsSync(file)) list.push(openFont(readFileSync(file)))
      } catch (error) {
        console.warn('[courses] a share picture face could not be read:', file, error?.message) // eslint-disable-line no-console
      }
    }
    if (list.length) out[role] = list
  }
  return out
}

// The text split into runs, each in the first face of the list that has all of its letters, or in none (font: null).
// With the design studio on, a letter none has (a title in Cyrillic or Greek) is drawn in the page's plain fonts.
function runsOf(fonts, text) {
  const out = []
  for (const letter of lettersOf(plainText(text))) {
    const has = (f) => [...letter].every((ch) => UNSEEN.test(ch) || f.hasGlyphForCodePoint(ch.codePointAt(0)))
    const last = out[out.length - 1]
    // (a space goes with the words before it, unless their font has none: a borrowed one holds its own script's letters only)
    const font = letter === ' ' && last && (!last.font || has(last.font)) ? last.font : fonts.find(has) || [spareFont(letter.codePointAt(0))].find((f) => f && has(f)) || null
    if (last && last.font === font) last.text += letter
    else out.push({ font, text: letter })
  }
  return out
}
// How far a run none of the faces holds moves the pen.
const widthOf = (run, size, tracking) => widthOfLetters(run.text) * size + tracking * lettersOf(run.text).length

/** The first `most` letters of a text: a picture has room for no more, however long the one stored is. */
export const firstLetters = (value, most) => Array.from(String(value ?? '').trim().slice(0, 2 * most)).slice(0, most).join('')

/** How wide a line is drawn at `size` in a face (0 with no face: the caller keeps its own guess). */
export function measure(fonts, text, size, tracking = 0) {
  if (!fonts?.length) return String(text).length * size * 0.55
  let width = 0
  for (const run of runsOf(fonts, text)) {
    if (!run.font) {
      width += widthOf(run, size, tracking)
      continue
    }
    const laid = run.font.layout(run.text)
    for (const p of laid.positions) width += (p.xAdvance * size) / run.font.unitsPerEm + tracking
  }
  return width
}

/** One line as a <path> in a face, its letters no face holds as <text> in their places (or, with no face, all of it as <text>). */
export function textPath(fonts, { text, x, y, size, fill, tracking = 0, family = 'sans-serif', weight = 600, opacity = 1 }) {
  const asText = (run, left, middle = false) => {
    const said = plainText(run)
    const language = languageOf(said)
    return `<text x="${Math.round(left * 100) / 100}" y="${y}"${middle ? ' text-anchor="middle"' : ''} font-family="${esc(fonts?.length ? familiesOf(family) : family)}" font-weight="${weight}" font-size="${size}"${language ? ` xml:lang="${esc(language)}"` : ''} fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}>${esc(said)}</text>`
  }
  // A line that reads from right to left keeps its order only whole.
  if (!fonts?.length || RIGHT_TO_LEFT.test(text)) return asText(text, x)
  let d = ''
  let at = x
  let texts = ''
  const runs = runsOf(fonts, text)
  for (const run of runs) {
    if (!run.font) {
      const width = widthOf(run, size, tracking)
      // In the middle of its place, as its width is a guess; at a line's start or end, from that place's edge.
      texts += at === x || run === runs.at(-1) ? asText(run.text, at) : asText(run.text, at + width / 2, true)
      at += width
      continue
    }
    const scale = size / run.font.unitsPerEm
    const laid = run.font.layout(run.text)
    laid.glyphs.forEach((glyph, i) => {
      const pos = laid.positions[i]
      const path = glyph.path.scale(scale, -scale).translate(at + pos.xOffset * scale, y - pos.yOffset * scale)
      d += path.toSVG()
      at += pos.xAdvance * scale + tracking
    })
  }
  return (d ? `<path d="${d}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}/>` : '') + texts
}

/** The title on at most `most` lines of `width`, the biggest of `sizes` it fits at (else the smallest, cut with …). */
export function wrapTitle(fonts, title, { sizes = [68, 60, 52], width = TEXT_WIDTH, most = 3 } = {}) {
  // (of its first 200 letters: a published title has 80 at most)
  const words = firstLetters(title, 200).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).flatMap((word) => breaksOf(word).map((part, i) => [part, i > 0]))
  const lay = (size) => {
    const lines = []
    let line = ''
    for (const [word, joined] of words) {
      const next = line ? `${line}${joined ? '' : ' '}${word}` : word
      if (!line || measure(fonts, next, size) <= width) line = next
      else { lines.push(line); line = word }
    }
    if (line) lines.push(line)
    return lines
  }
  for (const size of sizes) {
    const lines = lay(size)
    if (lines.length <= most && lines.every((l) => measure(fonts, l, size) <= width)) return { size, lines }
  }
  const size = sizes[sizes.length - 1]
  const lines = lay(size).slice(0, most)
  let last = lines[most - 1] || lines[lines.length - 1] || ''
  if (lay(size).length > most || measure(fonts, last, size) > width) {
    while (last && measure(fonts, last + '…', size) > width) last = last.slice(0, -1).trimEnd()
    lines[lines.length - 1] = last + '…'
  }
  return { size, lines }
}

// The scene's markup sized into a box (slice: it fills the box), its own <title> left out (the picture is one image).
export function sceneIn(id, palette, box) {
  const scene = sceneById(id) || SCENES['road-ahead']
  const painted = paintTokens(scene.svg, sceneTokens(palette)).replace(/<title>[\s\S]*?<\/title>/, '')
  return painted.replace(/^<svg\b([^>]*)>/, (_m, attrs) => `<svg${attrs.replace(/\s(?:x|y|width|height|preserveAspectRatio)="[^"]*"/g, '')} x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="xMidYMid slice">`)
}

/** "15 min · 12 questions · by Ada": the picture's facts line. */
export function factsLine(card) {
  const parts = []
  if (card.minutes) parts.push(`${card.minutes} min`)
  if (card.questions) parts.push(`${card.questions} ${card.questions === 1 ? 'question' : 'questions'}`)
  parts.push(`by ${firstLetters(card.author, 60)}`)
  return parts.join(' · ')
}

/** The picture as an SVG document (1200 by 630), from a course card (public-catalog.mjs courseCard). Pure given faces. */
export function courseOgSvg(card, { faces = {} } = {}) {
  const { width: W, height: H } = OG_SIZE
  const p = cardPalette(card.palette)
  const under = [p.bg, p.bg2]
  const ink = readableOn(under, [p.ink, '#ffffff', '#111111'])
  const muted = readableOn(under, [p.muted, ink])
  const accent = readableOn(under, [p.accent, p.accent2, ink], 3)
  const kicker = (card.topicTitle || 'Course').toUpperCase()
  const title = wrapTitle(faces.display, card.title)
  const lineHeight = Math.round(title.size * 1.08)
  const titleTop = 196 + title.size * 0.2
  const titleSvg = title.lines.map((line, i) => textPath(faces.display, { text: line, x: LEFT, y: Math.round(titleTop + i * lineHeight), size: title.size, fill: ink, family: 'Georgia, serif', weight: 800 })).join('')
  const factsY = Math.round(titleTop + (title.lines.length - 1) * lineHeight + 64)
  const badge = card.badge
  const seal = badge
    ? `<g transform="translate(1104 534)"><circle r="46" fill="${plainColor(badge.color, '#0f7b6c')}" stroke="${ink}" stroke-opacity="0.85" stroke-width="4"/><circle r="36" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="4 6"/><path d="M-16 0 l11 11 l22 -24" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<defs><linearGradient id="og-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>`
    + `<linearGradient id="og-fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.36" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.5" stop-color="${p.bg}" stop-opacity="0.82"/><stop offset="0.76" stop-color="${p.bg}" stop-opacity="0"/></linearGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="url(#og-bg)"/>`
    + sceneIn(card.scene, p, { x: 360, y: 0, w: 840, h: H })
    + `<rect width="${W}" height="${H}" fill="url(#og-fade)"/>`
    + `<rect x="${LEFT}" y="92" width="44" height="6" rx="3" fill="${accent}"/>`
    + textPath(faces.mono, { text: kicker, x: LEFT + 60, y: 102, size: 22, fill: accent, tracking: 2.5, family: 'monospace', weight: 700 })
    + titleSvg
    + textPath(faces.text, { text: factsLine(card), x: LEFT, y: factsY, size: 28, fill: muted, family: 'sans-serif', weight: 600 })
    + textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: 566, size: 30, fill: ink, family: 'sans-serif', weight: 800 })
    + textPath(faces.text, { text: 'Free course · slatebox.com/courses', x: LEFT + measure(faces.strong, 'Slatebox ', 30) + 6, y: 566, size: 24, fill: muted, family: 'sans-serif', weight: 600 })
    + seal
    + '</svg>'
}

// How long a picture that could not be made is remembered, ms: until then each request for it gets the same answer. Short,
// as the cause may be a passing one (the database), and shorter where the renderer only had no room.
const TRY_AGAIN_MS = 60_000
const BUSY_MS = 10_000
const CANNOT_BE_DRAWN_MS = 10 * 60_000
/** How long a failure is remembered: a drawing that cannot be made stays so; anything else may be passing. */
const rememberedMs = (error) => (error?.code === 'busy' ? BUSY_MS : error instanceof SvgRenderError && !error.crowded ? CANNOT_BE_DRAWN_MS : TRY_AGAIN_MS)

/**
 * Turns: turn(job) runs at most `atOnce` jobs at a time, the others in the order they came. More than `waiting` waiting is refused as busy.
 */
export function pictureTurns({ atOnce = 2, waiting = 60 } = {}) {
  let running = 0
  const line = []
  return async (job) => {
    if (running >= atOnce) {
      if (line.length >= waiting) throw new SvgRenderError('busy', 'Too many pictures are being made right now. Try again shortly.')
      await new Promise((go) => line.push(go)) // (whoever ends hands its place on, so running stays as it is)
    } else running += 1
    try { return await job() } finally { if (line.length) line.shift()(); else running -= 1 }
  }
}
// Every share picture of this process takes its turn here: reading a large slate and drawing it is work beside everybody's page.
const together = pictureTurns()

/**
 * Pictures made once: kept(key, draw) → what draw made, from memory when it was made already (the `keep` asked for last). One
 * asked for while it is being drawn waits for that drawing; one that failed is not drawn again for a while (rememberedMs).
 */
export function pictureKeeper({ keep = 120, now = Date.now, turn = together } = {}) {
  const made = new Map()
  const failed = new Map() // key → { error, until }
  const drawing = new Map()
  const put = (map, key, value) => {
    map.delete(key)
    map.set(key, value)
    if (map.size > keep) map.delete(map.keys().next().value)
  }
  return (key, draw) => {
    if (made.has(key)) {
      const out = made.get(key)
      put(made, key, out)
      return out
    }
    if (drawing.has(key)) return drawing.get(key)
    if (failed.get(key)?.until > now()) return Promise.reject(failed.get(key).error)
    const job = (async () => {
      try {
        const out = await turn(draw)
        if (out) put(made, key, out)
        failed.delete(key)
        return out
      } catch (error) {
        put(failed, key, { error, until: now() + rememberedMs(error) })
        throw error
      }
    })().finally(() => drawing.delete(key))
    drawing.set(key, job)
    return job
  }
}

/**
 * A picture with a person's own drawing in it: draw(key, svg, plain) → { svg, png }. One the renderer cannot draw is made
 * from plain() (the picture without that drawing; null when it holds none), and from then on at once.
 */
export function pictureDrawer({ render, keep = 120 }) {
  const plainOnly = new Set()
  const made = async (svg) => ({ svg, png: await render(svg) })
  return async (key, svg, plain) => {
    if (plain && plainOnly.has(key)) return made(plain())
    try {
      return await made(svg())
    } catch (error) {
      if (!plain || error?.code === 'busy') throw error
      if (plainOnly.size >= keep) plainOnly.delete(plainOnly.values().next().value)
      plainOnly.add(key)
      return made(plain())
    }
  }
}

/** A short hash of a picture's SVG (for its ETag). */
export const svgTag = (svg) => createHash('sha256').update(svg).digest('base64url').slice(0, 22)

/**
 * The share pictures: drawn once per course version, kept in memory (the newest `keep`), a picture asked for while it
 * is being drawn waits for that drawing. catalog: public-catalog.mjs (forPicture); render(svg) → PNG bytes.
 */
export function createCourseOg({ catalog, render, faces = null, keep = 120, now = Date.now }) {
  let loaded = faces
  const kept = pictureKeeper({ keep, now })
  return {
    /** → { png, etag } for an open course, or null (no such public course). */
    async picture(slug) {
      const found = await catalog.forPicture(slug)
      if (!found) return null
      return kept(found.versionKey, async () => {
        const svg = courseOgSvg(found.card, { faces: (loaded ||= loadFaces()) })
        return { png: await render(svg), etag: `"${svgTag(svg)}"` }
      })
    },
  }
}

/**
 * The routes: GET /library/<slug>/og.png (the share picture), GET /c/<slug> (a course's short share link: a 301 to
 * /library/<slug>, its query kept, only for a published library item) and GET /i/<slug> (an infographic's).
 * og: createCourseOg; allowed(address, cost): a per-address budget; addressOf(req); published(slug) → whether a library
 * item is published at that slug (cached by the caller).
 *
 * /c/ is also the class link (server/roster/class-codes.mjs classLink: /c/K7Q4MZ#k=…, and /c/card/<id>): anything that is
 * not a published item's slug goes on to the app (next()), where ClassJoin answers it.
 */
// onShared({ slug, userAgent }): a share picture was answered (library demand counts it as a share; never waited on)
export function mountCourseRoutes(app, { og, published = async () => false, addressOf = () => 'unknown', allowed = () => true, onShared = () => {}, log = (m, d) => console.error(m, d) }) { // eslint-disable-line no-console
  app.get('/library/:slug/og.png', async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const slug = String(req.params.slug || '')
    if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) return res.status(404).type('text/plain').send('Not found.')
    if (!allowed(addressOf(req), 5, 240)) return res.status(429).type('text/plain').send('Too many requests. Try again in a minute.')
    try {
      const found = await og.picture(slug)
      if (!found) return res.status(404).type('text/plain').send('There is nothing public at that address.')
      // five minutes and never stale: what its owner takes down takes its picture along everywhere
      res.setHeader('Cache-Control', 'public, max-age=300')
      res.setHeader('ETag', found.etag)
      try { Promise.resolve(onShared({ slug, userAgent: String(req.headers['user-agent'] || '') })).catch(() => {}) } catch { /* never in the picture's way */ }
      if (req.headers['if-none-match'] === found.etag) return res.status(304).end()
      return res.status(200).type('image/png').send(found.png)
    } catch (error) {
      log('[courses] share picture', error?.message)
      return res.status(error?.code === 'busy' ? 503 : 500).type('text/plain').send('The picture could not be made. Try again shortly.')
    }
  })
  // /c/<slug> (a course) and /i/<slug> (an infographic): short share links to the item's page
  const toItem = (req, res, slug) => {
    const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''
    res.setHeader('Cache-Control', 'public, max-age=86400')
    return res.redirect(301, `/library/${slug}${query}`)
  }
  // /c/ is shared with class links: a class code (upper case, K7Q4MZ, or one typed in lower case) and anything that is not
  // a published item's lower-kebab slug go on to the app's ClassJoin; never a 404 or a 301 to a page that is not there.
  app.get('/c/:slug', async (req, res, next) => {
    const slug = String(req.params.slug || '')
    if (!SHORT_SLUG.test(slug)) return next()
    let found = false
    try { found = await published(slug) } catch (error) { log('[courses] short link lookup', error?.message) }
    return found ? toItem(req, res, slug) : next()
  })
  app.get('/i/:slug', (req, res) => {
    const slug = String(req.params.slug || '')
    if (!SHORT_SLUG.test(slug)) return res.status(404).type('text/plain').send('Not found.')
    return toItem(req, res, slug)
  })
}

const SHORT_SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/

/**
 * published(slug) for mountCourseRoutes: findOne(slug) → a published item or null, each answer kept `ttlMs` (the newest
 * `keep` slugs), so a class link or a shared course link costs at most one read a minute per slug.
 */
export function cachedPublished(findOne, { ttlMs = 60_000, keep = 2000, now = () => Date.now() } = {}) {
  const kept = new Map() // slug → { at, yes }
  return async (slug) => {
    const hit = kept.get(slug)
    if (hit && now() - hit.at < ttlMs) return hit.yes
    const yes = Boolean(await findOne(slug))
    kept.delete(slug)
    kept.set(slug, { at: now(), yes })
    if (kept.size > keep) kept.delete(kept.keys().next().value)
    return yes
  }
}
