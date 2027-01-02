// A course's first stop, in the served HTML of /library/<slug>/play (course cold load, 2026-12-13). The course player
// painted nothing of the course until the app (2.4 MB), the player and engine chunks, five server calls and the whole
// course slate (489 notes, 24 boards) had all arrived and been drawn: Lighthouse mobile read LCP 10.1 s, TBT 2.5 s on TEST
// v2.34.0 (the quick run of ai-literacy-at-work; the largest paint was the first stop's prompt). Now the stop the player
// opens on comes in the HTML: its notes where the engine will draw them, framed as the player's camera frames that stop
// (cameraFor: the stop's box at its fill, under the course bar, above Back and Next), the rest of the slate under the
// era's ground as the player's matte keeps it. The app takes over behind it and it goes once the first stop is drawn.
//
// The stop is the one the player picks (CourseSlatePlayer): the same shared functions (course-quick.mjs quickTour,
// course-opening.mjs openingFirst, course-play.mjs askedStart), so it follows the course's own order when that changes.
// A phone (under 600 wide) plays the course's phone column (course-phone-play.mjs phoneSlate): the HTML carries both, and
// its script keeps the one for the window before the first paint, as the canvas shell does.
//
// Someone with a session (Meteor's token in localStorage) may be resuming elsewhere, which the server cannot see: for them,
// and for a quick recall, the shell shows the course's title alone (as large as the canvas shell's), never a stop the
// player then cuts away from.
//
// Chrome counts a later paint as the largest only when it is strictly larger, so each note's words are set TEXT_BIAS larger
// than the engine sets them (canvas-shell-board.mjs), and the faces they are drawn in come with font-display: block (one
// paint, in the course's own face, never a fallback first and the face again later).
//
// Only a published course item's served version (the startup's read), and only what anyone who opens the course sees on
// its first stop: each note's place, words, shape and colors, never an answer, a key or a learner's record.
//
// The hand-off is still (r7 TEST walk 2026-12-14: on a phone the words moved about 29 px and the card about 33 px as the
// player took over): the shell's bar is the player's bar (CourseBar.jsx) row for row, the guest line and Close included,
// so the shell frames the stop under a bar as tall as the one the player measures; and its words are set 2% over the
// engine's size (COURSE_SHELL textBias 1.02, not the canvas shell's larger bias: a note's words wrap and stand about
// where the engine's will, and at no bias Chrome counted the player's SVG text as the largest paint).
//
// The lines under the bar's track come from the player's own source (course-bar-lines.mjs: the place line, the quick run
// offered beside it on a full course's opening, the guest line), so the two bars cannot drift apart again (r8 TEST walk
// C, 2026-12-14: the shell had no "· Quick run, about 10 minutes", which wraps to its own row at 390, and on a full course
// the stop's words moved 6.5/18.3 px at the hand-off). Someone with a session sees the title alone: their place is the
// server's, which the shell cannot read, so it shows none of the lines rather than a wrong one.
//
// MIT, runs without Meteor: server/startup.js reads the course and appends courseShellHtml(...) to the body.
import { SHELL_BOARD, drawnSlate, esc, linesHtml, noteHtml } from './canvas-shell-board.mjs'
import { quickTour, asksQuick, QUICK_WORDS } from '../../imports/api/common/learn/course-quick.mjs'
import { openingFirst, QUICK_MINUTES } from '../../imports/api/common/learn/course-opening.mjs'
import { askedStart, eraPalette, heldQuestions } from '../../imports/api/common/learn/course-play.mjs'
import { courseBarModel } from '../../imports/api/common/learn/course-bar.mjs'
import { barLinesText, courseBarLines, quickOfferShown } from '../../imports/api/common/learn/course-bar-lines.mjs'
import { isGraded } from '../../imports/api/common/learn/component-taking.mjs'
import { phoneSlate, PHONE_MAX_WIDTH } from '../../imports/api/common/learn/course-phone-play.mjs'
import { quotingArt, waitingOn } from '../../imports/api/common/waiting-notes.mjs'
import { placeWords } from '../../imports/api/common/learn/course-opening.mjs'
import { groupedCount, groupedPlace } from '../../imports/api/common/learn/course-finish.mjs'

/** A course slate's address as the shell names it (presentations.stepSlate's own rule). */
const SLATE_ADDRESS = /^[A-Za-z0-9_-]{1,64}$/

/** The shell's element id (the client's hand-off reads it: imports/api/client/course-shell.mjs). */
export const COURSE_SHELL_ID = 'sb-course'

/**
 * How the player's camera frames a stop (livePresenter.mjs targetFor + adjust, presentationCamera.mjs stepTarget), in the
 * numbers the shell's script uses. `bar`: the room the shell takes for the course bar before the app measures its own (it
 * is never more than the bar's: a lower guess frames the stop no larger than the player does).
 */
export const COURSE_FRAME = Object.freeze({
  bottom: 70, // stepTarget: room for Back and Next
  minTop: 64, // stepTarget's top
  gap: 12, // adjust: under the bar
  phoneFill: 0.96, // adjust: a phone frames a station edge to edge
  fill: 0.86, // stepTarget's default fill
  maxScale: 8,
  stripRoom: 58, // CourseSlatePlayer topFor: a graded stop's docked strip (STRIP_ROOM 72 - STRIP_TUCK 22 + 8)
  bar: 140, // the course bar's own height, at least (crumb row, track, place line, guest line; 144-152 measured)
  matte: 16, // the matte's room around the stop (learnMode.mjs matteRect)
})

const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/i

/** What the shell carries at most (the first stop is a handful of notes; a stop box over a crowd stays bounded). */
export const COURSE_SHELL = Object.freeze({ ...SHELL_BOARD, maxNotes: 60, margin: 0.06, textBias: 1.02 })

/** What the shell's Close says, as the player's (CourseBar.jsx closeLabel). */
export const COURSE_SHELL_CLOSE = 'Leave the course (your place is kept)'
/** Where the shell's Close goes: the course's page, as the player's Close does (CoursePlayer.jsx onClose). */
export const courseShellClosePath = (slug) => (typeof slug === 'string' && SLUG.test(slug) ? `/library/${slug}` : '/library')

/**
 * The course bar as the player draws it for this visitor at stop `index` (course-bar.mjs courseBarModel, as useCourseBar
 * builds it): the crumb, one segment per stop in its era's color (the current one lit), the place line, and whether the
 * quick run is offered beside it (course-bar-lines.mjs quickOfferShown, the player's own rule: a visitor has no progress
 * yet). A visitor with no session becomes a guest as the player opens (CoursePlayer.jsx), so the guest line is under it.
 */
export function courseShellBar({ title, tour, script, index, quick, minutes }) {
  const model = courseBarModel({ title: quick ? `${QUICK_WORDS.title} · ${title}` : title, eras: script?.eras || [], tour, index, reached: index, minutes: quick ? QUICK_MINUTES : minutes, grouped: quick })
  return {
    crumb: model.crumb,
    segments: model.segments.map((s) => ({ color: s.color, on: s.state === 'current' })),
    line: model.line,
    offer: quickOfferShown({ script, tour, index, quickRun: quick }),
  }
}

/**
 * The lines the shell's bar draws under its track (course-bar-lines.mjs courseBarLines, as the player fills CourseBar):
 * for a visitor, the place line (with the quick run offered beside it on a full course's opening) and the guest line.
 */
export function courseShellLines(view) {
  return courseBarLines({ line: view?.bar?.line || view?.line || null, offer: Boolean(view?.bar?.offer), guest: Boolean(view?.wide || view?.phone), slug: view?.slug, stopId: view?.stopId })
}

/** The words of the shell's bar lines, one string per line (course-bar-lines.mjs barLinesText): the parity check reads it. */
export const courseShellLinesText = (view) => barLinesText(courseShellLines(view))

/** The item's slug when a path (no query, no trailing slash) is a library item's player, else null. */
export function courseShellSlug(pathname) {
  const m = /^\/library\/([^/]+)\/play$/.exec(String(pathname ?? ''))
  return m && SLUG.test(m[1]) ? m[1] : null
}

const param = (search, name) => { try { return new URLSearchParams(String(search || '')).get(name) } catch { return null } }

/**
 * The stop the player opens on for a visitor (no session): the tour as CourseSlatePlayer plays it (the quick run's stops,
 * the warm-up first), then ?step= when it names one of them, else the first. A quick recall (?recall=) opens on its own
 * checks: null (the title alone). → { tour, index, stop, quick } | null
 */
export function courseShellStart({ tour, script, search = '' }) {
  if (!Array.isArray(tour?.steps) || !tour.steps.length) return null
  if (param(search, 'recall')) return null
  // (every badge check question held, as the player plays it: course-play.mjs heldQuestions)
  const held = heldQuestions(tour)
  const quickStops = asksQuick(search) ? quickTour(held, script) : null
  const played = openingFirst(quickStops || held, { from: quickStops ? held : null })
  if (!played?.steps?.length) return null
  const at = askedStart(played, param(search, 'step'))
  const index = at ? Math.max(0, played.steps.findIndex((s) => s.id === at)) : 0
  return { tour: played, index, stop: played.steps[index], quick: Boolean(quickStops), asked: Boolean(at) }
}

/** The course bar's place line for stop `index` ("Stop 1 of 47 · about 50 min"), as useCourseBar says it. */
export function courseShellLine({ tour, index, quick, minutes }) {
  const steps = tour.steps
  if (quick) {
    const place = groupedPlace(steps, index)
    return placeWords({ index: place.index, count: groupedCount(steps), minutes: QUICK_MINUTES })
  }
  return placeWords({ index, count: steps.length, minutes })
}

const validBox = (b) => b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0
const boxOf = (o) => ({ x: Number(o.x ?? o.xPos) || 0, y: Number(o.y ?? o.yPos) || 0, w: Number(o.width) > 0 ? Number(o.width) : 100, h: Number(o.height) > 0 ? Number(o.height) : 60 })

// The faces the shell asks for itself, font-display: block (one paint): the app's files (public/fonts) by family and weight.
const FACES = Object.freeze({
  inter: { dir: 'inter', weights: [400, 500, 600, 700, 800, 900] },
  'space grotesk': { dir: 'space-grotesk', weights: [400, 500, 700] },
  manrope: { dir: 'manrope', variable: true },
})
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
/** The block face for a note's family and weight: { name, url } (a file the app serves), or null. */
export function blockFace(family, bold) {
  const first = String(family || '').split(',')[0].trim().replace(/^["']|["']$/g, '').trim().toLowerCase()
  const face = FACES[first]
  if (!face) return null
  if (face.variable) return { name: `sb-cf-${face.dir}`, url: `/fonts/${face.dir}/${face.dir}-latin-wght-normal.woff2`, weight: '200 800' }
  const want = bold ? 700 : 400
  const weight = face.weights.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best), face.weights[0])
  return { name: `sb-cf-${face.dir}-${weight}`, url: `/fonts/${face.dir}/${face.dir}-latin-${weight}-normal.woff2`, weight: String(weight) }
}

/**
 * One area of the first stop (the wide or the phone layout): the notes inside the stop's box (and a little around it),
 * in slate units relative to the area's corner, and the box the camera frames. hidden: notes that wait for a board's answer.
 */
function stopArea(json, box, limits, hidden) {
  if (!validBox(box)) return null
  const mx = box.width * limits.margin
  const my = box.height * limits.margin
  const inside = (o) => {
    const b = boxOf(o)
    return b.x < box.x + box.width + mx && b.x + b.w > box.x - mx && b.y < box.y + box.height + my && b.y + b.h > box.y - my
  }
  const nodes = (Array.isArray(json?.nodes) ? json.nodes : []).filter((n) => n?.options && n.options.id != null && !n.options.hidden && inside(n.options))
  if (!nodes.length) return null
  // (the region's own notes only: the framing is the stop's box, never their extent)
  const drawn = drawnSlate({ ...json, nodes, options: { ...(json.options || {}), isPublic: true } }, limits, undefined, hidden)
  if (!drawn?.notes.length) return null
  const ox = Math.floor(Math.min(box.x, drawn.box.minX))
  const oy = Math.floor(Math.min(box.y, drawn.box.minY))
  const r = (n) => Math.round(n * 10) / 10
  return {
    w: r(Math.max(box.x + box.width, drawn.box.maxX) - ox),
    h: r(Math.max(box.y + box.height, drawn.box.maxY) - oy),
    ox,
    oy,
    box: { x: r(box.x - ox), y: r(box.y - oy), width: r(box.width), height: r(box.height) },
    notes: drawn.notes.map((note) => ({ ...note, x: r(note.x - ox), y: r(note.y - oy) })),
    lines: drawn.lines,
  }
}

/**
 * The first stop as the shell draws it, or null (nothing to draw): `wide` and `phone` areas, the stop's fill and the room
 * its strip takes, its era's ground, the course bar's words. Pure: the course's tour, script, slate JSON (the notes as
 * stored) and board records (presentationStepSlateRead.mjs courseSlateBoards) in.
 */
export function courseShellView({ title, minutes = null, tour, script, slate, boards = [], search = '', shareId = null }, limits = COURSE_SHELL) {
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!name) return null
  const start = courseShellStart({ tour, script, search })
  const palette = eraPalette(script, start?.stop)
  const base = { title: name, kicker: start?.quick ? QUICK_WORDS.title : null, palette, background: slate?.options?.containerStyle?.backgroundColor || palette.bg }
  // the course slate the player opens on (an address the player reads while it signs the visitor in: data-slate)
  if (slate && typeof shareId === 'string' && SLATE_ADDRESS.test(shareId)) base.slate = shareId
  if (!start || !slate?.nodes?.length) return base
  const { stop } = start
  // only a stop on the slate the player opens on (the course's first slate: one slate, or the root of a stack)
  const specs = Array.isArray(boards) ? boards : []
  const gateId = stop.gate?.component || stop.boards?.[0] || null
  const gateModel = gateId ? specs.find((b) => b?.id === gateId)?.model : null
  const extra = (gateModel ? isGraded(gateModel) : stop.gate?.need === 'passed') ? COURSE_FRAME.stripRoom : 0
  // (the boards come beside the slate here, not on it)
  const waiting = new Set(specs.flatMap((b) => (b?.model ? waitingOn(b.model) : [])))
  const hidden = new Set([...waiting, ...quotingArt(slate.nodes, waiting)])
  const wide = stopArea(slate, stop.box, limits, hidden)
  // a phone plays the phone column: a station's phone box (phoneStep), else the stop's narrow box (learnMode.mjs stopBox:
  // under 600 wide, a stop not moved to the column), else its box
  let phone = null
  try {
    const laid = phoneSlate(slate, specs)
    phone = stopArea(laid.json, laid.stops[stop.id] || (validBox(stop.narrow) ? stop.narrow : stop.box), limits, hidden)
  } catch { phone = null }
  if (!wide && !phone) return base
  return {
    ...base,
    stopId: stop.id,
    line: courseShellLine({ tour: start.tour, index: start.index, quick: start.quick, minutes }),
    bar: courseShellBar({ title: name, tour: start.tour, script, index: start.index, quick: start.quick, minutes }),
    era: script?.eras?.find((e) => e.id === stop.era)?.title || null,
    fill: Number(stop.camera?.fill) > 0 ? Number(stop.camera.fill) : COURSE_FRAME.fill,
    extra,
    asked: start.asked,
    wide,
    phone,
  }
}

/**
 * How the shell's script frames a stop in a window of `view` ({ w, h }), as the player's camera does (slateboxjs Camera
 * cameraFor, with livePresenter.mjs adjust): → { scale, x, y } (the area's corner on screen; slate units times scale).
 * Kept here so the arithmetic is tested; the script is the same expression.
 */
export function courseShellFit(view, area, { fill, extra = 0, bar = COURSE_FRAME.bar } = {}) {
  const phone = view.w < PHONE_MAX_WIDTH
  const f = phone ? COURSE_FRAME.phoneFill : (fill || COURSE_FRAME.fill)
  const top = Math.max(COURSE_FRAME.minTop, bar + extra + COURSE_FRAME.gap)
  const room = Math.max(1, view.h - top - COURSE_FRAME.bottom)
  const b = area.box
  let scale = Math.min((view.w * f) / Math.max(1, b.width), (room * f) / Math.max(1, b.height))
  if (scale > COURSE_FRAME.maxScale) scale = COURSE_FRAME.maxScale
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  return { scale, x: view.w / 2 - cx * scale, y: view.h / 2 + (top - COURSE_FRAME.bottom) / 2 - cy * scale }
}

// the bar's faces, as CourseBar.jsx sets them (course-bar.mjs barFaces): the course's mono, the app's UI face
const MONO = 'ui-monospace,SFMono-Regular,Menlo,monospace'
const UI = '"Manrope",system-ui,sans-serif'
// the app's face (muiThemes.js: Manrope), the file the app loads for itself: the guest line wraps where the player's does
const UI_FACE = Object.freeze({ name: 'sb-cf-manrope', url: '/fonts/manrope/manrope-latin-wght-normal.woff2', weight: '200 800' })
// the player's Close icon (@mui/icons-material Close)
const CLOSE_PATH = 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z'

const color = (value, fallback) => (typeof value === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i.test(value.trim()) ? value.trim() : fallback)

// The faces a set of notes is drawn in, as block faces where the app serves the file; each note's own stack after it.
function withFaces(notes, faces) {
  return notes.map((note) => {
    const face = blockFace(note.font, note.bold)
    if (!face) return note
    faces.set(face.name, face)
    return { ...note, font: `'${face.name}',${note.font}` }
  })
}
// The largest words of an area (what the LCP will be): the note whose words take the most room.
const largest = (notes) => notes.filter((n) => n.text).sort((a, b) => b.fontSize * b.wrap * Math.ceil(b.text.length / 40) - a.fontSize * a.wrap * Math.ceil(a.text.length / 40))[0] || null

function areaHtml(area, cls) {
  if (!area) return ''
  const under = area.notes.filter((n) => n.under).map(noteHtml).join('')
  const over = area.notes.filter((n) => !n.under).map(noteHtml).join('')
  const b = area.box
  return `<div class="sb-cw ${cls}" data-box="${[b.x, b.y, b.width, b.height].join(' ')}" style="width:${area.w}px;height:${area.h}px">${under}${linesHtml(area.lines, area)}${over}</div>`
}

// A course search engines may list names its own page (one address for the course, 2026-12-21: Google asks for a canonical
// link, not noindex, on another address of the same thing); any other course's player is noindex.
const robotsOf = (view) => (view?.canonical ? `<link rel="canonical" href="${esc(view.canonical)}">` : '<meta name="robots" content="noindex">')

/** For the <head>: the face of the stop's largest words, asked for at once (they wait for it: font-display block). */
export function courseShellHead(view) {
  if (!view?.wide && !view?.phone) return robotsOf(view)
  const note = largest(view.phone?.notes || []) || largest(view.wide?.notes || [])
  const face = note ? blockFace(note.font, note.bold) : null
  return robotsOf(view) + (face ? `<link rel="preload" href="${esc(face.url)}" as="font" type="font/woff2" crossorigin>` : '')
}

/**
 * The shell's HTML: the course bar's words along the top, the first stop framed under it (the wide area, or the phone
 * column's on a window under 600 wide), the era's ground around it, and the
 * course's title alone for someone with a session or when no stop is drawn. '' without a view.
 */
export function courseShellHtml(view, { frame = COURSE_FRAME } = {}) {
  if (!view?.title) return ''
  const p = view.palette || {}
  const ink = color(p.ink, '#f6efe3')
  const bg = color(p.bg, '#15110e')
  const accent = color(p.accent, '#f59e42')
  const muted = color(p.muted, ink)
  const ground = color(view.background, bg)
  const faces = new Map()
  if (view.wide || view.phone) faces.set(UI_FACE.name, UI_FACE)
  const lines = courseShellLines(view)
  // the offer's face, as CourseBar draws it (barFaces ui: Inter 700): the file the player loads for the same link
  const offerFace = lines.offer && (view.wide || view.phone) ? blockFace('Inter', true) : null
  if (offerFace) faces.set(offerFace.name, offerFace)
  const wide = view.wide ? { ...view.wide, notes: withFaces(view.wide.notes, faces) } : null
  const phone = view.phone ? { ...view.phone, notes: withFaces(view.phone.notes, faces) } : null
  const drawn = Boolean(wide || phone)
  const id = COURSE_SHELL_ID
  const faceCss = [...faces.values()].map((f) => `@font-face{font-family:${f.name};font-style:normal;font-weight:${f.weight};font-display:block;src:url(${f.url}) format("woff2");unicode-range:${LATIN}}`).join('')
  const style = '<style>' + faceCss
    + `#${id}{position:fixed;inset:0;z-index:2;overflow:hidden;background:${bg};color:${ink};font:16px/1.5 system-ui,sans-serif}`
    + `html.sb-drawn #${id}{display:none}`
    // the bar: CourseBar.jsx row for row (padding, gaps, the 40 px Close, the 8 px track, the place and guest lines)
    + `#${id} .sb-cbar{position:absolute;top:0;left:0;right:0;z-index:3;box-sizing:border-box;padding:12px 16px 20px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;background:linear-gradient(180deg,${bg} 0%,${bg} calc(100% - 20px),transparent 100%)}`
    + `@media (min-width:900px){#${id} .sb-cbar{padding:16px 32px 28px}}`
    + `#${id} .sb-crow{display:flex;align-items:center;gap:16px;min-width:0;height:40px}`
    + `#${id} .sb-ccrumb{margin:0;flex:1;min-width:0;font:12px/1.5 ${MONO};letter-spacing:.16em;text-transform:uppercase;color:${muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`
    + `#${id} .sb-ccrumb b{font-weight:400;color:${accent}}`
    + `#${id} .sb-cclose{flex:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:40px;height:40px;padding:8px;border-radius:50%;color:${ink}}`
    + `#${id} .sb-cclose:focus-visible{outline:3px solid ${accent}}`
    + `#${id} .sb-cclose svg{width:24px;height:24px;fill:currentColor}`
    // a touch phone: the theme's 44 px buttons (muiThemes.js PHONE_TAP), so the crumb row is 44 tall there
    + `@media (pointer:coarse) and (max-width:599.95px){#${id} .sb-crow{height:44px}#${id} .sb-cclose{width:44px;height:44px}}`
    + `#${id} .sb-ctrack{display:flex;gap:2px;align-items:center;min-height:8px}`
    + `@media (min-width:900px){#${id} .sb-ctrack{gap:3px}}`
    + `#${id} .sb-ctrack i{flex:1;min-width:0;height:5px;border-radius:99px;opacity:.22}`
    + `#${id} .sb-ctrack i.on{height:8px;opacity:1}`
    + `#${id} .sb-cline{margin:0;font:12px/1.5 ${MONO};letter-spacing:.06em;color:${ink}}`
    // the quick run offered beside the place line (CourseBar.jsx offer; only when it is drawn): the separator wraps with
    // the link, so at 390 the offer drops to its own row there as it does in the player's bar
    + (lines.offer ? `#${id} .sb-coffer{white-space:nowrap}#${id} .sb-coffer>span{color:${muted}}`
      + `#${id} .sb-coffer a{font-family:${offerFace ? `${offerFace.name},` : ''}"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;font-size:13px;font-weight:700;color:${accent};text-decoration:underline;text-underline-offset:3px;white-space:nowrap}`
      + `#${id} .sb-coffer a:focus-visible{outline:2px solid ${ink};outline-offset:2px;border-radius:2px}` : '')
    // (one line, whatever face is loaded when the script measures the bar: it frames the stop under it before the face
    // has come, and the player's line holds on one line at a phone's 390 too)
    + `#${id} .sb-cguest{margin:0;font:13px/1.4 ${UI_FACE.name},${UI};color:${muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`
    + `#${id} .sb-cguest a{color:${accent};font-weight:700;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}`
    + `#${id} .sb-cstage{position:absolute;inset:0;overflow:hidden;background:${ground}}`
    + `#${id} .sb-cw{position:absolute;left:0;top:0;transform-origin:0 0}`
    + `#${id} .sb-cmatte{position:absolute;z-index:2;pointer-events:none;border-radius:18px;box-shadow:0 0 0 200vmax ${bg}}`
    + `#${id} .sb-l{position:absolute;left:0;top:0;overflow:visible;fill:none;stroke-linecap:round}`
    + `#${id} .sb-n{position:absolute;box-sizing:border-box;display:flex;padding:7px 5px;isolation:isolate;transform-origin:50% 50%}`
    + `#${id} .sb-n>i{position:absolute;inset:0;z-index:-1;box-sizing:border-box}`
    + `#${id} .sb-n>span{position:relative;flex:none;line-height:1.3;white-space:pre-line;overflow-wrap:anywhere}`
    // words set to the note's top: the engine hangs the first line from the top (dominant-baseline hanging, Node.ts),
    // which stands about a fifth of the size higher than a CSS line box's words (measured 0.21-0.24 em, 26 to 46 px)
    + `#${id} .sb-n[style*="align-items:flex-start"]>span{margin-top:-.21em}`
    + `#${id} .sb-ctitle{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center}`
    + `#${id} .sb-ctitle p{margin:0;font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:${accent}}`
    + `#${id} .sb-ctitle h1{margin:0;max-width:20ch;font-size:clamp(32px,8vw,60px);font-weight:700;line-height:1.08;letter-spacing:-.01em;overflow-wrap:anywhere}`
    + `#${id}.sb-only .sb-cstage,#${id}.sb-only .sb-cline,#${id}.sb-only .sb-cguest{display:none}#${id}.sb-only .sb-ctrack i.on{height:5px;opacity:.22}#${id}.sb-only .sb-ctitle{display:flex}`
    + '</style>'
  // the crumb as the player's bar says it (the course, the era, the stop), else the course and its era
  const said = view.bar?.crumb
  const crumb = said
    ? `${esc(said.course)}${said.era ? `<b> · ${esc(said.era)}</b>` : ''}${said.stop ? `<b> · ${esc(said.stop)}</b>` : ''}`
    : `${esc(view.kicker ? `${view.kicker} · ${view.title}` : view.title)}${view.era ? `<b> · ${esc(view.era)}</b>` : ''}`
  const segments = Array.isArray(view.bar?.segments) && view.bar.segments.length
    ? view.bar.segments.map((s) => `<i${s.on ? ' class="on"' : ''} style="background:${color(s.color, accent)}"></i>`).join('')
    : `<i style="background:${accent}"></i>`
  const close = `<a class="sb-cclose" href="${esc(courseShellClosePath(view.slug))}" aria-label="${esc(COURSE_SHELL_CLOSE)}" data-course-shell-close=""><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${CLOSE_PATH}"/></svg></a>`
  // the guest line the player's bar carries for a visitor (the shell shows only to someone with no session); the stage
  // and its lines are hidden for the title alone, and so is it
  const guest = lines.guest ? `<p class="sb-cguest">${esc(lines.guest.line)} <a href="${esc(lines.guest.to)}">${esc(lines.guest.action)}</a></p>` : ''
  // the place line, and beside it the quick run's link (a link a screen reader reaches: only the place words are hidden)
  let place = ''
  if (lines.place && lines.offer) place = `<p class="sb-cline"><span aria-hidden="true">${esc(lines.place)}</span> <span class="sb-coffer"><span aria-hidden="true">· </span><a href="${esc(lines.offer.href)}" data-course-shell-quick-offer="">${esc(lines.offer.label)}</a></span></p>`
  else if (lines.place) place = `<p class="sb-cline" aria-hidden="true">${esc(lines.place)}</p>`
  const bar = `<header class="sb-cbar"><div class="sb-crow"><p class="sb-ccrumb" aria-hidden="true">${crumb}</p>${close}</div>`
    + `<div class="sb-ctrack" aria-hidden="true">${segments}</div>${place}${guest}</header>`
  const stage = drawn
    ? `<div class="sb-cstage" aria-hidden="true">${areaHtml(wide, 'sb-d')}${areaHtml(phone, 'sb-p')}<i class="sb-cmatte"></i></div>`
    : ''
  const titleBlock = `<div class="sb-ctitle"><p>${esc(view.kicker || 'A Slatebox course')}</p><h1 id="sb-course-title">${esc(view.title)}</h1></div>`
  // The script, before the first paint: the title alone for someone with a session who did not ask for a stop (they may
  // be resuming elsewhere), else the area for the window (the phone column's under 600 wide, else the wide one), framed as the player's camera frames the stop (courseShellFit), and the matte around it.
  const fit = `(function(){try{var el=document.getElementById("${id}");if(!el)return;`
    + 'var asked=' + (view.asked ? 'true' : 'false') + ',only=' + (drawn ? 'false' : 'true') + ';'
    // (Meteor's key, and the key with a suffix as new-shell.mjs reads it: a namespaced token is a session too)
    + 'try{if(!asked){for(var i=localStorage.length;i--;){if(/^Meteor\\.loginToken/.test(localStorage.key(i)||""))only=true}}}catch(e){}'
    + 'if(only){el.className="sb-only";return}'
    + 'var W=window.innerWidth,H=window.innerHeight,s=el.querySelector(".sb-cstage"),d=s.querySelector(".sb-d"),p=s.querySelector(".sb-p"),a;'
    + `a=W<${PHONE_MAX_WIDTH}?p:d;`
    + '[d,p].forEach(function(x){if(x&&x!==a)s.removeChild(x)});if(!a){el.className="sb-only";return}'
    + 'var b=a.getAttribute("data-box").split(" ").map(Number),bar=el.querySelector(".sb-cbar");'
    + `var f=W<${PHONE_MAX_WIDTH}?${frame.phoneFill}:${Number(view.fill) || frame.fill};`
    + `var top=Math.max(${frame.minTop},Math.min(bar?bar.offsetHeight:0,${frame.bar + 48})+${Number(view.extra) || 0}+${frame.gap});`
    + `var room=Math.max(1,H-top-${frame.bottom}),k=Math.min(W*f/Math.max(1,b[2]),room*f/Math.max(1,b[3]),${frame.maxScale});`
    + `var x=W/2-(b[0]+b[2]/2)*k,y=H/2+(top-${frame.bottom})/2-(b[1]+b[3]/2)*k;`
    + 'a.style.transform="translate("+x+"px,"+y+"px) scale("+k+")";'
    + `var m=s.querySelector(".sb-cmatte"),q=${frame.matte};var l=Math.max(0,x+b[0]*k-q),t=Math.max(0,y+b[1]*k-q),r=Math.min(W,x+(b[0]+b[2])*k+q),u=Math.min(H,y+(b[1]+b[3])*k+q);m.style.left=l+"px";m.style.top=t+"px";m.style.width=(r-l)+"px";m.style.height=(u-t)+"px"`
    + '}catch(e){}})()'
  const slateAttr = typeof view.slate === 'string' && SLATE_ADDRESS.test(view.slate) ? ` data-slate="${view.slate}"` : ''
  return `${style}<main id="${id}" aria-labelledby="sb-course-title"${slateAttr}${drawn ? '' : ' class="sb-only"'}>${stage}${bar}${titleBlock}</main><script>${fit}</script>`
}
