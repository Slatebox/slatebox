// The drawn side of a library course's script (course v2): each moment's exhibit slate, the overview as a cinematic
// timeline in three era bands, and the chapter deck Present plays over it. No Meteor, no agent: every note is placed
// here and drawn by the engine's own applier (course-pack.mjs), so a version is the same every time it is seeded.
//
// The look comes from the script: an art-directed palette per era (course-script.mjs checks it passes WCAG AA), the
// self-hosted display and text faces (Fraunces, Lora, IBM Plex Mono). A version must stay small (the library keeps a course under a quarter of a version), so an exhibit is a few
// strong notes, each setting its paragraphs in their own size and color (the engine's textLines): the rich detail of
// every artifact lives in the script, which the course player and the course page draw as cards of their own.
//
//   exhibitOperations(step, exhibit, { era, index, total, videos })  → { operations, insets }  a moment's slate
//   overviewOperations(entry, overview, script)  → { operations, insets, drills, chapters }  the timeline
//   chapterDirection(script, chapters)  → the deck's direction: the opening, a chapter per era, the closing
//   withInsets(slate, insets)  → the drawn slate with each card's words padded inside it (options.textInset)
import { measureText } from '../../imports/api/common/infographics/components/text.mjs'
import { drillNoteText } from '../../imports/api/common/learn/course-build.mjs'

/** "en.wikipedia.org/wiki/AlexNet": a source as a fact note shows it. */
export const sourceLabel = (url) => {
  const at = new URL(url)
  return (at.hostname.replace(/^www\./, '') + at.pathname.replace(/\/$/, '')).slice(0, 90)
}
/** A fact note's words: the fact, then where it comes from. */
export const factNoteText = (fact) => `${fact.text}\nSource: ${sourceLabel(fact.source)}`

const W = 1600
const M = 80
const LEFT = 860
const RIGHT_X = 1000
const RIGHT = W - RIGHT_X - M
const GAP = 30
const LH = 1.3
/** The words of a gap paragraph: one zero-width space. */
export const GAP_LINE = '\u200B'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Dec 2012" from an artifact's "2012-12" (or "2012"). */
export const shortDate = (date) => {
  const [y, m] = String(date).split('-')
  return m ? `${MONTHS[Number(m) - 1]} ${y}` : y
}
export const ARTIFACT_LABELS = Object.freeze({ paper: 'Paper', announcement: 'Announcement', code: 'Code', model: 'Model', dataset: 'Dataset', record: 'Record', law: 'Law', talk: 'Talk', article: 'Article', page: 'Page' })

/** The kit's art tokens in an era's palette: the player paints each exhibit's hero art in its era's colors. */
export const eraArtTokens = (p) => ({
  'sky-1': p.bg, 'sky-2': p.bg2, 'sky-3': p.accent, sun: p.accent2, glow: p.accent, far: p.bg2, near: p.bg, ground: p.accent,
  'accent-1': p.accent, 'accent-2': p.accent2, 'accent-3': p.muted, leaf: p.accent2, metal: p.ink, screen: p.bg, paper: p.ink, ink: p.bg,
})

const add = (id, { x, y, w, h, text, shape = 'rectangle', style }) => ({
  kind: 'add_nodes', count: 1, ids: [id], shape, ...(text && { text }), x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(Math.max(20, h)), style,
})
const CLEAR = { opacity: 0, borderOpacity: 0, borderWidth: 0 }

/**
 * Words set as paragraphs, each its own size, weight and color, in one note `w` wide with `pad` inside it.
 * paras: [{ text, size, bold?, color }] (a paragraph of '' is a small gap). A paragraph set as the note itself is
 * (own: { size, color, bold }) keeps the note's style (null), so the version stays small.
 * → { text, textLines, height, inset }
 */
export function paragraphs(paras, family, w, pad = 0, lineHeight = LH, own = {}) {
  const inner = w - 2 * pad
  // the drawn lines, each with its paragraph's size: the engine wraps each paragraph at its own size, then steps from
  // one top-aligned line to the next by 1.2 x the line above and 0.1 x its own (Node.applyLineStyles)
  const sizes = []
  for (const para of paras) {
    const style = { family, size: para.size, weight: para.bold ? 700 : 400, tracking: 0, case: 'none' }
    const n = para.text ? measureText(para.text, style, inner, { lineHeight }).lines : 1
    for (let i = 0; i < n; i += 1) sizes.push(para.size)
  }
  let h = sizes[0] * 1.05
  for (let i = 1; i < sizes.length; i += 1) h += 1.2 * sizes[i - 1] + 0.1 * sizes[i]
  const height = Math.ceil(h + 0.3 * sizes.at(-1) + 14 + 2 * pad)
  return {
    // a gap is a paragraph of one zero-width space: an empty paragraph would draw no line to space by
    text: paras.map((para) => para.text || GAP_LINE).join('\n'),
    textLines: paras.map((para) => {
      if (!para.text) return { fontSize: para.size }
      if (para.size === own.size && para.color === own.color && Boolean(para.bold) === Boolean(own.bold)) return null
      return { fontSize: para.size, ...(para.color && { color: para.color }), weight: para.bold ? 'bold' : 'normal' }
    }),
    height,
    inset: pad ? { left: +(pad / w).toFixed(3), right: +(pad / w).toFixed(3), top: +(pad / height).toFixed(3) } : null,
  }
}

const base = (family, size, color, extra = {}) => ({ fontFamily: family, fontSize: size, foregroundColor: color, lineHeight: LH, textXAlign: 'left', textYAlign: 'top', ...extra })
const gradient = (p, angle = 135) => ({ type: 'linear', angle, stops: [{ offset: 0, color: p.bg }, { offset: 1, color: p.bg2 }] })

/** The drawn slate with each card's words padded inside it (an engine note option the applier does not set). */
export function withInsets(slate, insets) {
  for (const node of slate.nodes) if (insets[node.options.id]) node.options.textInset = insets[node.options.id]
  return slate
}

/**
 * A moment's exhibit slate, as operations. Its heading (the era and moment, the year, the title and its line) opens
 * the moment's first source; the quote opens its page; the artifacts card opens the primary artifact (each artifact
 * is a card of its own in the player); each fact is a source note that names and opens its page; the official video
 * plays in place.
 */
export function exhibitOperations(step, exhibit, { era, index, total, videos = [] }) {
  const p = era.palette
  const id = (part) => `${step.stepId}-${part}`
  const ops = []
  const insets = {}
  // the heading: the era and the moment's number, the year in big display type, the title, the line under it
  let y = 64
  const head = paragraphs([
    { text: `${era.title} · moment ${index} of ${total}`, size: 19, bold: true, color: p.accent2 },
    { text: step.when, size: 150, bold: true, color: p.accent },
    { text: step.title, size: 62, bold: true, color: p.ink },
    { text: '', size: 10 },
    { text: exhibit.short, size: 27, color: p.muted },
  ], 'Fraunces', LEFT, 0, 1.12, { size: 62, color: p.ink, bold: true })
  ops.push(add(id('h'), { x: M, y, w: LEFT, h: head.height, text: head.text, style: { ...CLEAR, ...base('Fraunces', 62, p.ink, { lineHeight: 1.12, fontWeight: 700 }), textLines: head.textLines, link: step.facts[0].source, locked: true } }))
  y += head.height + GAP
  // the story card: the quote from the source, what changed, why it mattered, and before and after
  const story = []
  if (exhibit.quote) story.push({ text: `\u201C${exhibit.quote.text}\u201D`, size: 27, bold: true, color: p.ink }, { text: `\u2014 ${exhibit.quote.by}`, size: 16, bold: true, color: p.accent }, { text: '', size: 14 })
  story.push({ text: exhibit.labels?.changed || 'What changed', size: 16, bold: true, color: p.accent }, { text: exhibit.whatChanged, size: 21, color: p.ink }, { text: '', size: 10 })
  story.push({ text: exhibit.labels?.why || 'Why it mattered', size: 16, bold: true, color: p.accent2 }, { text: exhibit.whyItMattered, size: 21, color: p.ink })
  if (exhibit.beforeAfter) story.push({ text: '', size: 10 }, { text: 'Before and after', size: 16, bold: true, color: p.accent2 }, { text: `${exhibit.beforeAfter.before}  \u2192  ${exhibit.beforeAfter.after}`, size: 21, bold: true, color: p.ink })
  const c = paragraphs(story, 'Lora', LEFT, 30, 1.4, { size: 21, color: p.ink })
  ops.push(add(id('s'), { x: M, y, w: LEFT, h: c.height, text: c.text, shape: 'roundedrectangle', style: { backgroundColor: p.bg2, borderColor: p.accent, borderWidth: 2, ...base('Lora', 21, p.ink, { lineHeight: 1.4 }), textLines: c.textLines, ...(exhibit.quote && { link: exhibit.quote.source }), locked: true } }))
  insets[id('s')] = c.inset
  y += c.height + GAP
  // the sources: each fact as a note that names and opens its page
  for (const [i, fact] of step.facts.entries()) {
    const text = factNoteText(fact)
    const h = measureText(text, { family: 'IBM Plex Mono', size: 14, weight: 400, tracking: 0, case: 'none' }, LEFT, { lineHeight: 1.45 }).height
    ops.push(add(id(`f${i + 1}`), { x: M, y, w: LEFT, h, text, style: { ...CLEAR, ...base('IBM Plex Mono', 14, p.muted, { lineHeight: 1.45 }), link: fact.source, locked: true } }))
    y += h + 8
  }
  const leftBottom = y
  // the right column: the artifacts as one museum label (the player shows each as a card with the hero art), the videos
  let ry = 72
  const paras = [{ text: `The artifacts · ${exhibit.artifacts.length}`, size: 15, bold: true, color: p.bg2 }]
  for (const a of exhibit.artifacts) {
    paras.push({ text: '', size: 8 }, { text: `${ARTIFACT_LABELS[a.type]} \u00B7 ${shortDate(a.date)} \u00B7 ${a.authors || a.org}`, size: 14, bold: true, color: p.bg2 }, { text: a.title, size: 22, bold: true, color: p.bg })
  }
  const card = paragraphs(paras, 'Fraunces', RIGHT, 24, 1.3, { size: 22, color: p.bg, bold: true })
  ops.push(add(id('a'), { x: RIGHT_X, y: ry, w: RIGHT, h: card.height, text: card.text, shape: 'roundedrectangle', style: { backgroundColor: p.ink, borderWidth: 0, elevation: 'e2', ...base('Fraunces', 22, p.bg, { fontWeight: 700 }), textLines: card.textLines, link: exhibit.artifacts[0].url, locked: true } }))
  insets[id('a')] = card.inset
  ry += card.height + GAP
  for (const [i, v] of videos.entries()) {
    const vh = Math.round(RIGHT * 9 / 16)
    ops.push({ kind: 'add_nodes', count: 1, ids: [id(`v${i + 1}`)], media: { url: v.media.url, title: v.media.title.slice(0, 300), author: v.media.publisher }, x: RIGHT_X, y: ry, width: RIGHT, height: vh })
    ry += vh + GAP
  }
  const H = Math.max(leftBottom, ry) + 40
  // the frame first: the era's gradient under everything
  ops.unshift(add(id('f'), { x: 0, y: 0, w: W, h: H, style: { backgroundColor: p.bg, fillGradient: gradient(p), borderWidth: 0, locked: true } }))
  return { operations: ops, insets, box: { x: 0, y: 0, w: W, h: H } }
}

/**
 * The overview: a cinematic timeline. The course's title across the top, then a band per era in its own palette (its
 * span, its title and a card per moment that opens the moment's slate), then the closing.
 * → { operations, insets, drills: { noteId: stepId }, chapters: { open, era-1.., close: [noteId] } }
 */
export function overviewOperations(entry, overview, script) {
  const id = (part) => `${overview.stepId}-${part}`
  const moments = entry.steps.filter((step) => step.parentStepId === overview.stepId)
  // the eras that hold moments, each a band (an opening era frames the course, not the timeline)
  const eras = script.eras.filter((era) => moments.some((m) => m.era === era.id))
  const first = eras[0].palette
  const BW = 760
  const BG = 40
  const OW = M * 2 + BW * 3 + BG * 2
  const ops = []
  const insets = {}
  const chapters = { open: [], close: [] }
  const drills = {}
  let y = 90
  const head = paragraphs([
    { text: 'A course in nineteen moments', size: 24, bold: true, color: first.accent2 },
    { text: overview.title, size: 128, bold: true, color: first.ink },
    { text: '', size: 12 },
    { text: overview.intro, size: 32, color: first.muted },
  ], 'Fraunces', 1900, 0, 1.12, { size: 128, color: first.ink, bold: true })
  ops.push(add(id('h'), { x: M, y, w: 1900, h: head.height, text: head.text, style: { ...CLEAR, ...base('Fraunces', 128, first.ink, { lineHeight: 1.12, fontWeight: 700 }), textLines: head.textLines, locked: true } }))
  chapters.open.push(id('h'))
  y += head.height + 56
  const top = y
  const inner = BW - 80
  const headings = eras.map((era) => paragraphs([{ text: era.span, size: 30, bold: true, color: era.palette.accent }, { text: era.title, size: 50, bold: true, color: era.palette.ink }], 'Fraunces', inner, 0, 1.1, { size: 50, color: era.palette.ink, bold: true }))
  // every band's moments start on one line, under the tallest era heading
  const cardsTop = top + 44 + Math.max(...headings.map((heading) => heading.height)) + 22
  const bands = eras.map((era, col) => {
    const p = era.palette
    const x = M + col * (BW + BG)
    const notes = []
    const heading = headings[col]
    let by = cardsTop
    for (const kid of moments.filter((m) => m.era === era.id)) {
      const b = paragraphs([{ text: kid.short, size: 19, color: p.muted }, { text: drillNoteText(kid.title, kid.when), size: 24, bold: true, color: p.ink }], 'Lora', inner, 18, 1.3, { size: 24, color: p.ink, bold: true })
      const noteId = id(kid.stepId)
      // not locked: Start course links each card to the moment's slate (the applier skips a locked note)
      notes.push(add(noteId, { x: x + 40, y: by, w: inner, h: b.height, text: b.text, shape: 'roundedrectangle', style: { backgroundColor: p.bg2, borderColor: p.accent, borderWidth: 2, ...base('Lora', 24, p.ink, { fontWeight: 700 }), textLines: b.textLines } }))
      insets[noteId] = b.inset
      drills[noteId] = kid.stepId
      by += b.height + 16
    }
    return { era, x, notes, heading, bottom: by + 28 }
  })
  const bottom = Math.max(...bands.map((band) => band.bottom))
  for (const band of bands) {
    const p = band.era.palette
    const h = bottom - top
    const bandId = id(`${band.era.id}-band`)
    // the band carries its era's span and title, set at its top
    ops.push(add(bandId, { x: band.x, y: top, w: BW, h, text: band.heading.text, shape: 'roundedrectangle', style: { backgroundColor: p.bg, fillGradient: gradient(p, 160), borderColor: p.accent, borderWidth: 2, elevation: 'e3', ...base('Fraunces', 50, p.ink, { lineHeight: 1.1, fontWeight: 700 }), textLines: band.heading.textLines, locked: true } }))
    insets[bandId] = { left: +(40 / BW).toFixed(3), right: +(40 / BW).toFixed(3), top: +(44 / h).toFixed(3), bottom: 0 }
    ops.push(...band.notes)
    chapters[band.era.id] = [bandId, ...band.notes.map((op) => op.ids[0])]
  }
  y = bottom + 56
  const close = paragraphs([{ text: overview.closing, size: 40, color: first.ink }], 'Fraunces', 2000, 0, 1.3)
  ops.push(add(id('closing'), { x: M, y, w: 2000, h: close.height, text: close.text, style: { ...CLEAR, ...base('Fraunces', 40, first.ink, { fontStyle: 'italic' }), locked: true } }))
  chapters.close.push(id('closing'))
  const H = y + close.height + 80
  ops.unshift(add(id('f'), { x: 0, y: 0, w: OW, h: H, style: { backgroundColor: first.bg, fillGradient: { type: 'linear', angle: 90, stops: eras.map((era, i) => ({ offset: i / Math.max(1, eras.length - 1), color: era.palette.bg })) }, borderWidth: 0, locked: true } }))
  return { operations: ops, insets, drills, chapters, box: { x: 0, y: 0, w: OW, h: H } }
}

/** The chapter deck's direction: the opening, each era's band, the closing (no agent). */
export function chapterDirection(script, chapters, style = 'editorial') {
  const steps = [
    { layout: 'hero', nodeIds: chapters.open, kicker: 'A course in nineteen moments', caption: 'Sixteen years of AI, one moment at a time.' },
    ...script.eras.filter((era) => chapters[era.id]).map((era) => ({ layout: 'group', nodeIds: chapters[era.id], kicker: era.span, headline: era.title, caption: `${era.title}: the moments of this era.` })),
    { layout: 'hero', nodeIds: chapters.close, kicker: 'The story continues', caption: 'A new moment joins once a source confirms it.' },
  ]
  return { style: { id: style }, steps }
}

/** Which deck viewpoint plays each chapter: the shortest whose notes hold the chapter's first note. → { chapter: index } */
export function chapterViewpoints(viewpoints, chapters) {
  const out = {}
  for (const [chapter, ids] of Object.entries(chapters)) {
    let best = -1
    viewpoints.forEach((vp, i) => {
      const has = (vp.nodeIds || []).map(String).includes(String(ids[0]))
      if (has && (best < 0 || vp.nodeIds.length < viewpoints[best].nodeIds.length)) best = i
    })
    out[chapter] = best
  }
  return out
}
