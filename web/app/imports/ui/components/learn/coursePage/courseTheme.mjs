// A library course's own look on its page (Slatebox Learn, course v2 unit A): the type and the art-directed palette per
// era that the course script carries (imports/api/common/learn/course-script.mjs, `script.eras[].palette` and
// `script.type`), with a fallback look for a course that has no script yet, so the page is never plain.
//
// Every palette is checked for contrast (WCAG AA): body text (ink, muted) at 4.5:1 on both of its backgrounds, the
// accent at 3:1 (display type and marks). A palette that fails is not drawn as written: the failing color is swapped
// for the light or dark ink that reads, the same rule the infographics compiler uses for titles (readableOn).
//
// Pure: no Meteor, no React, no engine import. Shared by the browser and the node tests.
import { contrastRatio } from '../../../../api/common/infographics/theme-check.mjs'
import { DEFAULT_TYPE, ERA_PALETTES, sceneTokens } from '../../../../api/common/learn/course-script.mjs'

export { DEFAULT_TYPE }

export const BODY_CONTRAST = 4.5
export const LARGE_CONTRAST = 3

/** The faces public/fonts/fonts.css serves (no font host): a display face, a reading face and a mono face. */
export const COURSE_FACES = Object.freeze({
  Fraunces: "'Fraunces', 'Iowan Old Style', Georgia, serif",
  Lora: "'Lora', Georgia, serif",
  Inter: "'Inter', system-ui, sans-serif",
  'Space Grotesk': "'Space Grotesk', system-ui, sans-serif",
  'IBM Plex Mono': "'IBM Plex Mono', ui-monospace, Menlo, monospace",
})
// The looks a course without its own palettes wears, by era index (course-script.mjs ERA_PALETTES: navy and aqua,
// aubergine and coral, ink and lime), and the neutral look of the opening and closing.
export const ERA_LOOKS = Object.freeze([ERA_PALETTES.deep, ERA_PALETTES.transformer, ERA_PALETTES.agents])
export const NEUTRAL_LOOK = ERA_PALETTES.opening
/** A script's era that frames the course (its opening and closing chapters) rather than a stretch of its story. */
export const isFrameEra = (era) => era?.id === 'opening' || era?.id === 'closing'

const HEX6 = /^#[0-9a-fA-F]{6}$/
const KEYS = ['bg', 'bg2', 'ink', 'accent', 'accent2', 'muted']
const LIGHT = '#FFFFFF'
const DARK = '#111111'

/** The course script on a library version's content, when it carries one (version 1), else null. */
export const scriptOf = (content) => (content?.script && content.script.v === 1 && Array.isArray(content.script.steps) ? content.script : null)

/** The first of `choices` that reads at `min` on every color under it, else the one that reads best (readableOn). */
export function readableInk(under, choices, min = BODY_CONTRAST) {
  const valid = choices.filter((c) => HEX6.test(c || ''))
  if (!under.length || !valid.length) return choices[0]
  const score = (c) => Math.min(...under.map((u) => contrastRatio(c, u) ?? 21))
  return valid.find((c) => score(c) >= min) ?? valid.reduce((best, c) => (score(c) > score(best) ? c : best), valid[0])
}

/** A palette's contrast problems: [{ pair, ratio, min }], empty when it passes AA. */
export function paletteProblems(palette) {
  const out = []
  for (const bg of ['bg', 'bg2']) {
    for (const [fg, min] of [['ink', BODY_CONTRAST], ['muted', BODY_CONTRAST], ['accent', LARGE_CONTRAST]]) {
      const ratio = contrastRatio(palette[fg], palette[bg])
      if (ratio === null || ratio < min) out.push({ pair: `${fg} on ${bg}`, ratio: ratio === null ? 0 : Math.round(ratio * 100) / 100, min })
    }
  }
  return out
}

/** A palette as drawn: every key a #rrggbb color (a missing one from `fallback`), and every text color readable. */
export function safePalette(palette, fallback = NEUTRAL_LOOK) {
  const own = Object.fromEntries(KEYS.map((key) => [key, HEX6.test(palette?.[key] || '') ? palette[key] : fallback[key]]))
  const under = [own.bg, own.bg2]
  own.ink = readableInk(under, [own.ink, LIGHT, DARK])
  own.muted = readableInk(under, [own.muted, own.ink])
  own.accent = readableInk(under, [own.accent, own.accent2, own.ink], LARGE_CONTRAST)
  return Object.freeze(own)
}

/** The CSS gradient a palette paints a band or a chapter with. */
export const paletteGradient = (p, angle = 135) => `linear-gradient(${angle}deg, ${p.bg} 0%, ${p.bg2} 100%)`

const faceOf = (name, fallback) => COURSE_FACES[name] || COURSE_FACES[fallback]

/**
 * The course's look: its faces as CSS font stacks, each era (id, title, span, palette, gradient), and the hero's
 * gradient across the eras in order (the arc of the course). `eras` is the page's band list (coursePageModel.mjs
 * pathBands) or the script's eras; a course without eras takes one band in the neutral look.
 */
export function courseLook({ script = null, eras = null } = {}) {
  const type = { ...DEFAULT_TYPE, ...(script?.type || {}) }
  const frame = (script?.eras || []).find(isFrameEra)
  const source = (eras || script?.eras || []).filter((era) => (era.kind === undefined || era.kind === 'era') && !isFrameEra(era))
  const drawn = source.map((era, i) => {
    const palette = safePalette(era.palette || ERA_LOOKS[i % ERA_LOOKS.length], ERA_LOOKS[i % ERA_LOOKS.length])
    return Object.freeze({ id: era.id, title: era.title, span: era.span || '', palette, gradient: paletteGradient(palette) })
  })
  const neutral = safePalette(frame?.palette || NEUTRAL_LOOK, NEUTRAL_LOOK)
  const stops = drawn.length ? drawn.map((era) => era.palette.bg) : [neutral.bg, neutral.bg2]
  const heroStops = stops.length === 1 ? [stops[0], drawn[0]?.palette.bg2 || neutral.bg2] : stops
  const hero = {
    gradient: `linear-gradient(110deg, ${heroStops.map((c, i) => `${c} ${Math.round((i / (heroStops.length - 1)) * 100)}%`).join(', ')})`,
    stops: heroStops,
    ink: readableInk(heroStops, [neutral.ink, LIGHT]),
    muted: readableInk(heroStops, [neutral.muted, neutral.ink, LIGHT]),
    accent: readableInk(heroStops, [drawn[0]?.palette.accent || neutral.accent, neutral.accent, LIGHT], LARGE_CONTRAST),
  }
  return Object.freeze({
    type,
    fonts: Object.freeze({ display: faceOf(type.display, 'Fraunces'), text: faceOf(type.text, 'Lora'), mono: faceOf(type.mono, 'IBM Plex Mono') }),
    eras: Object.freeze(drawn),
    neutral: Object.freeze({ id: 'neutral', palette: neutral, gradient: paletteGradient(neutral) }),
    hero: Object.freeze(hero),
  })
}

// The course page shows once its own faces are here (course page CLS, 2026-12-15). They are font-display: swap
// (public/fonts/fonts.css) and nothing asks for them before the page is drawn, so the page painted first in Georgia and
// wrapped again when Fraunces came: the hero's title took another line and moved everything under it (Lighthouse mobile
// CLS 0.008-0.011 on /library/git-for-teams, layout shift cause "Web font loaded", fraunces-latin-800). The page is laid
// out hidden, its faces are asked for (courseFaceLoads), and it shows when they are here (facesSettled), or after
// COURSE_FACES_WAIT_MS on a slow link; the server's page stays on screen meanwhile (page-drawn.mjs).
/** The weights the page sets each face in: display (headings, tabs, era titles), text (reading), mono (kickers, counts). */
export const COURSE_FACE_WEIGHTS = Object.freeze({ display: Object.freeze([600, 700, 800]), text: Object.freeze([400, 700]), mono: Object.freeze([400, 500]) })
/** How long the page waits for its faces before it shows in the fallback faces anyway. */
export const COURSE_FACES_WAIT_MS = 2500

/** The CSS font shorthands (for document.fonts.load) of every face the course page sets its words in. */
export function courseFaceLoads(look) {
  return Object.entries(COURSE_FACE_WEIGHTS).flatMap(([role, weights]) => weights.map((weight) => `${weight} 16px ${look.fonts[role]}`))
}

/**
 * Resolves once every face in `faces` has loaded (or failed), or after `wait` ms, whichever is first; at once where the
 * browser has no FontFaceSet. Never rejects.
 */
export function facesSettled({ fonts, faces, wait = COURSE_FACES_WAIT_MS, timer = globalThis.setTimeout }) {
  if (!fonts || typeof fonts.load !== 'function' || !faces?.length) return Promise.resolve('none')
  const loads = Promise.all(faces.map((face) => Promise.resolve().then(() => fonts.load(face)).catch(() => null))).then(() => 'loaded')
  return Promise.race([loads, new Promise((resolve) => timer(() => resolve('waited'), wait))])
}

/** The palette of a band on the page: its era's, else the neutral look (opening and closing). */
export function bandPalette(look, bandId) {
  return (look.eras.find((era) => era.id === bandId) || look.neutral).palette
}

/** The illustration kit's tokens painted from a palette (course-script.mjs sceneTokens): the hero scene wears the era. */
export const artTokens = (p) => sceneTokens(p)

/**
 * The MUI theme options the course page lays over the app's theme (scoped to the page, never global): headings in
 * the display face, reading text in the text face. Colors stay the app's (light and dark) outside the art-directed
 * hero, stage and track, which draw in their palettes.
 */
export function courseThemeOptions(look) {
  const display = { fontFamily: look.fonts.display, letterSpacing: '-0.015em' }
  return {
    typography: {
      h1: { ...display, fontWeight: 800 },
      h2: { ...display, fontWeight: 700 },
      h3: { ...display, fontWeight: 700 },
      h4: { ...display, fontWeight: 700 },
      h5: { ...display, fontWeight: 600 },
      h6: { ...display, fontWeight: 600 },
      body1: { fontFamily: look.fonts.text, lineHeight: 1.65 },
      body2: { fontFamily: look.fonts.text, lineHeight: 1.6 },
      overline: { fontFamily: look.fonts.mono, letterSpacing: '0.14em', fontWeight: 500 },
    },
  }
}
