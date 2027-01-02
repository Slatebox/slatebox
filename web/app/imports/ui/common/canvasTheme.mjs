/* eslint-disable no-param-reassign -- the canvas element and the drawing's elements are styled in place */
// The slate's canvas in light and dark mode (work-polish/audit.md #1).
//
// A slate whose background nobody chose (white: every slate is made with it) follows the app's
// mode: white in light mode, a deep green a step below the dark chrome in dark mode. A slate with
// its own colour, gradient or picture keeps it in both modes. Nothing here is saved: the dark
// canvas, and ink lifted so it reads on it, are how a slate is shown, not what it holds. Every
// copy of the live drawing (exports, a copied picture, a template's picture, a presentation's
// surface) is made inside withNativeInk, so it holds the slate's own colours.

export const CANVAS = Object.freeze({
  light: Object.freeze({ background: '#ffffff', ink: '#1d2b2a', line: '#333333' }),
  // ink: text on a clear note; line: a connector nobody coloured.
  dark: Object.freeze({ background: '#14201b', ink: '#eef1e8', line: '#a9bcab' }),
})

/** A new slate's first note: white text on a calm blue, AA (5.2:1), and clear of both canvases. */
export const DEFAULT_NOTE = Object.freeze({ backgroundColor: '#40709a', foregroundColor: '#ffffff' })
/** The first note slates were made with until now: its text was about 2.9:1. Shown as DEFAULT_NOTE. */
export const LEGACY_DEFAULT_NOTE = Object.freeze({ backgroundColor: '#699bc3', foregroundColor: 'rgba(255, 255, 255, 0.87)' })

/** The board's own ink (the engine's boardLayer reads these custom properties), for the dark canvas. */
export const BOARD_INK = Object.freeze({
  dark: Object.freeze({
    '--slatebox-board-ink': '#dfe7dc',
    '--slatebox-board-grid': '#34493e',
    '--slatebox-board-week': '#4b6355',
    '--slatebox-board-accept': '#6fd0a4',
    '--slatebox-board-refuse': '#ff9a62',
    '--slatebox-board-bar': '#7fb3d3',
    // Below the canvas, not above it: a plan's weekends stay the muted columns, as in light mode,
    // and a meter's empty track reads as a groove.
    '--slatebox-board-track': '#0a120e',
    '--slatebox-board-launch': '#c79be4',
  }),
})

/**
 * The board chrome (board polish) on the dark canvas: a board's title, its legend chips and badges, the focus
 * frame with its "Editing" and "Done" tags, a draft's frame and tag, and what a kit draws on the canvas itself
 * (a plan's header and dates, a phone's plan rows). The engine's light defaults are the brand's dark green,
 * which vanishes here: the title takes the canvas's light ink, the focus frame and tags the brand's amber,
 * the chips and badges a raised dark surface (the board's light ink reads on them), and the canvas-facing ink
 * the board's own dark ink.
 */
export const BOARD_CHROME = Object.freeze({
  dark: Object.freeze({
    '--slatebox-board-title': '#eef1e8',
    '--slatebox-board-chip': '#263a33',
    '--slatebox-board-chip-ink': '#d9e2dc',
    '--slatebox-board-badge': '#2c4338',
    '--slatebox-board-focus': '#f6cf86',
    '--slatebox-board-focus-ink': '#1f3d33',
    '--slatebox-board-focus-tint': 'rgba(246, 207, 134, 0.05)',
    '--slatebox-board-preview': '#f6cf86',
    '--slatebox-board-preview-fill': '#f6cf86',
    '--slatebox-board-preview-ink': '#1f3d33',
    '--slatebox-board-halo': '#14201b',
    '--slatebox-board-canvas-ink': BOARD_INK.dark['--slatebox-board-ink'],
    '--slatebox-board-canvas-grid': BOARD_INK.dark['--slatebox-board-grid'],
    '--slatebox-board-canvas-week': BOARD_INK.dark['--slatebox-board-week'],
    '--slatebox-board-canvas-track': BOARD_INK.dark['--slatebox-board-track'],
  }),
})

/**
 * A board's white card (a plan's task bar) on the dark canvas: a raised surface, a step lighter than
 * the lanes it sits on (as the white bar is on the light canvas's pastel lanes), and its edge.
 */
export const BOARD_CARD = Object.freeze({
  dark: Object.freeze({ fill: '#3a4f44', edge: '#9db3a4' }),
})

const NAMED = { white: '#ffffff', black: '#000000' }

/** { r, g, b, a } (0–255, alpha 0–1) from hex, rgb()/rgba(), white, black or transparent; null for anything else. */
export function parseColor(value) {
  if (typeof value !== 'string') return null
  let s = value.trim().toLowerCase()
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  s = NAMED[s] ?? s
  let m = /^#([0-9a-f]{3,4})$/.exec(s)
  if (m) {
    const [r, g, b, a = 'ff'] = m[1].split('').map((c) => c + c)
    return { r: parseInt(r, 16), g: parseInt(g, 16), b: parseInt(b, 16), a: parseInt(a, 16) / 255 }
  }
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/.exec(s)
  if (m) {
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16))
    return { r, g, b, a: m[4] ? parseInt(m[4], 16) / 255 : 1 }
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s)
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean)
    if (parts.length < 3) return null
    const [r, g, b] = parts.slice(0, 3).map(Number)
    const alpha = parts[3]
    let a = 1
    if (alpha !== undefined) a = alpha.endsWith('%') ? parseFloat(alpha) / 100 : Number(alpha)
    if ([r, g, b, a].some((n) => Number.isNaN(n))) return null
    a = Math.max(0, Math.min(1, a))
    return { r, g, b, a }
  }
  return null
}

const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const luminance = ({ r, g, b }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
const asColor = (c) => (typeof c === 'string' ? parseColor(c) : c)

/** `top` laid over `bottom` with `amount` (0–1) of `top`; both opaque colours or strings. */
export function mix(top, bottom, amount) {
  const a = asColor(top)
  const b = asColor(bottom)
  return { r: a.r * amount + b.r * (1 - amount), g: a.g * amount + b.g * (1 - amount), b: a.b * amount + b.b * (1 - amount), a: 1 }
}

export function toHex(color) {
  const c = asColor(color)
  return `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
}

/** WCAG contrast of `ink` (composited over `background` when translucent) against `background`. */
export function contrast(ink, background) {
  const bg = asColor(background)
  let fg = asColor(ink)
  if (!fg || !bg) return 21
  if (fg.a < 1) fg = mix(fg, bg, fg.a)
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const isWhite = (value) => {
  const c = parseColor(value)
  return Boolean(c && c.a === 1 && c.r === 255 && c.g === 255 && c.b === 255)
}

/**
 * True when a slate's background is the default nobody chose: no picture, no gradient that draws,
 * and white or no colour. Takes the slate's containerStyle, or a background colour on its own.
 */
export function followsTheme(containerStyle) {
  if (containerStyle == null) return true
  if (typeof containerStyle === 'string') return containerStyle.trim() === '' || isWhite(containerStyle)
  const cs = containerStyle
  if (cs.backgroundImage) return false
  if (cs.backgroundColorAsGradient && Array.isArray(cs.backgroundGradientColors) && cs.backgroundGradientColors.length > 1) return false
  return !cs.backgroundColor || isWhite(cs.backgroundColor)
}

/** 'dark' or 'light' for a slate that follows the theme; null for one that keeps its own background. */
export function canvasMode(mode, containerStyle) {
  if (!followsTheme(containerStyle)) return null
  return mode === 'dark' ? 'dark' : 'light'
}

/** The app's mode, with "system" read from the device. */
export function resolveMode(mode, systemMode) {
  if (mode === 'system') return systemMode === 'dark' ? 'dark' : 'light'
  return mode === 'dark' ? 'dark' : 'light'
}

/**
 * The ink to show in place of `ink` on `background` when it would not reach `min` contrast; null
 * when it already reads (or is not a colour). A near-neutral ink becomes the dark canvas's own light
 * ink (`neutral`: the text ink, or CANVAS.dark.line for a line); a coloured one keeps its hue and is
 * lightened just enough to read.
 */
export function liftInk(ink, background, min, neutral = CANVAS.dark.ink) {
  const fg = parseColor(ink)
  const bg = asColor(background)
  if (!fg || !bg || fg.a === 0) return null
  if (contrast(fg, bg) >= min) return null
  // Only a dark canvas lifts ink: on a light one, an ink that does not read was the author's choice.
  if (luminance(bg) > 0.18) return null
  const spread = Math.max(fg.r, fg.g, fg.b) - Math.min(fg.r, fg.g, fg.b)
  if (spread < 40) return neutral
  const opaque = { ...fg, a: 1 }
  for (let amount = 0.1; amount < 1; amount += 0.05) {
    const lifted = mix('#ffffff', opaque, amount)
    // A step of margin over the minimum, so the lifted ink is comfortable, not borderline.
    if (contrast(lifted, bg) >= min + 0.5) return toHex(lifted)
  }
  return CANVAS.dark.ink
}

// ---------------------------------------------------------------------------------------------
// On the page: mark a canvas element and show its ink lifted. Runs in a browser only.

const MARK = 'data-sb-ink'

/** Show `prop` as `value` on `el` (a style, over the attribute the engine drew), and note it in `touched`. */
function paint(el, prop, value, touched) {
  if (prop === 'color' && !el.hasAttribute(MARK)) el.dataset.sbInkColor = el.style.getPropertyValue('color')
  if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value)
  const props = touched.get(el) || new Set()
  props.add(prop)
  touched.set(el, props)
  const mark = [...props].join(' ')
  if (el.getAttribute(MARK) !== mark) el.setAttribute(MARK, mark)
}

/** Undo every painted style under `root` that this pass (`touched`) did not paint again. */
function unpaintStale(root, touched) {
  root.querySelectorAll(`[${MARK}]`).forEach((el) => {
    const keep = touched.get(el) || new Set()
    const stale = (el.getAttribute(MARK) || '').split(' ').filter((prop) => prop && !keep.has(prop))
    stale.forEach((prop) => {
      if (prop === 'color' && el.dataset.sbInkColor) el.style.setProperty('color', el.dataset.sbInkColor)
      else el.style.removeProperty(prop)
    })
    if (keep.size) el.setAttribute(MARK, [...keep].join(' '))
    else { el.removeAttribute(MARK); delete el.dataset.sbInkColor }
  })
}

/**
 * Run `fn` with every painted ink under `root` taken off, then put it back exactly as it was,
 * before the browser draws again. For anything that copies the live drawing (a PNG or SVG export,
 * a copied picture, a template's picture, a presentation's surface): the engine clones the canvas
 * synchronously when an export starts, so the copy holds the slate's own colours, never the ink
 * lifted for the dark canvas. Returns what `fn` returns (a promise too; the clone is already made).
 */
export function withNativeInk(fn, root = globalThis.document) {
  if (!root?.querySelectorAll) return fn()
  const saved = [...root.querySelectorAll(`[${MARK}]`)].map((el) => (
    [el, el.getAttribute('style'), el.getAttribute(MARK), el.getAttribute('data-sb-ink-color')]
  ))
  if (!saved.length) return fn()
  unpaintStale(root, new Map())
  try {
    return fn()
  } finally {
    saved.forEach(([el, style, mark, color]) => {
      if (style == null) el.removeAttribute('style')
      else el.setAttribute('style', style)
      el.setAttribute(MARK, mark)
      if (color == null) el.removeAttribute('data-sb-ink-color')
      else el.setAttribute('data-sb-ink-color', color)
    })
  }
}

/** A board's card drawn on white paper (a launch plan's task bar): its fill is opaque and near white. */
function isBoardPaper(group, path) {
  // A board's own card (card-…), or one on a second or third board of the slate (b2:card-…).
  if (!/(^|:)card-/.test(group.getAttribute('data-node-id') || '')) return false
  const fill = parseColor(path.getAttribute('fill'))
  return Boolean(fill && fill.a === 1 && luminance(fill) > 0.9)
}

/** How much of a note's own fill covers the canvas behind it (0: clear, 1: solid), and its colour. */
function noteBackdrop(path, view) {
  if (!path) return { alpha: 0, color: null }
  const cs = view.getComputedStyle(path)
  const fill = parseColor(cs.fill)
  if (!fill) return { alpha: cs.fill && cs.fill !== 'none' ? 1 : 0, color: null }
  const alpha = fill.a * Number(cs.fillOpacity || 1) * Number(cs.opacity || 1)
  return { alpha, color: fill }
}

/**
 * The pages of a design under `root` (the engine names each with a label), as boxes on the screen. What lies on a page is
 * read against that page, in the colors it was designed in, never against the canvas around it.
 */
function pageBoxes(root) {
  // (a design that is only shown has the dashed line round it instead: conversation-preview.mjs PREVIEW_AROUND)
  return [...[...root.querySelectorAll('[data-node-id] > [data-sb-page-label]')].map((label) => label.parentNode), ...root.querySelectorAll('[data-node-id^="preview-around"]')]
    .map((page) => page.querySelector('[data-node-background-path]')?.getBoundingClientRect())
    .filter((box) => box && box.width > 0 && box.height > 0)
}
const middle = (group, words = []) => {
  const { left, top, width, height } = words.map((one) => one.getBoundingClientRect()).find((box) => box.width > 0) ?? group.getBoundingClientRect()
  return [left + width / 2, top + height / 2]
}
const holds = (box, [x, y]) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
/** Whether the shape itself, not only its box, covers a point of the screen: the number in the middle of a ring lies on what is behind the ring. */
const covers = (path, [x, y]) => {
  const place = path.getScreenCTM?.()
  if (!place || !path.isPointInFill) return true
  try { return path.isPointInFill(new path.ownerDocument.defaultView.DOMPoint(x, y).matrixTransform(place.inverse())) } catch { return true }
}
const onPage = (pages, group) => Boolean(pages.length) && pages.some((page) => holds(page, middle(group)))

/**
 * Marks a canvas that has a page of a design on it, and for the slate that is open the document's body: data-has-page. The style
 * sheet's rules for such slates hang on it (main.css), so a slate without a page costs the browser nothing for them. The mark of a
 * picture's empty place is told when its note has no words: data-wordless; without that it stays hidden, as in a view nobody marks. (The mark is in no file: the engine's data-export-never.)
 */
export function markPages(el, has = Boolean(el.querySelector('[data-sb-page-label]'))) {
  for (const one of el.id === 'slateCanvas' ? [el, el.ownerDocument.body] : [el]) if (one.hasAttribute('data-has-page') !== has) one.toggleAttribute('data-has-page', has)
  for (const mark of el.querySelectorAll('[data-empty-slot]')) {
    const none = ![...mark.parentNode.querySelectorAll(':scope > text > tspan')].some((line) => line.textContent)
    if (mark.hasAttribute('data-wordless') !== none) mark.toggleAttribute('data-wordless', none)
  }
}

/**
 * Show the ink of every note, line and arrow under `root` as it reads on `scheme`'s canvas.
 * `scheme` 'dark' lifts ink that would vanish; any scheme shows the old default note as the new one.
 */
export function inkCanvas(root, scheme) {
  const view = root.ownerDocument?.defaultView
  if (!view) return
  const touched = new Map()
  const bg = scheme === 'dark' ? CANVAS.dark.background : null
  const pages = bg ? pageBoxes(root) : []
  // The solid notes drawn so far, each with its color as it is shown (null: a gradient or a picture).
  const solid = []
  // What lies under a clear note's words: the solid note drawn last before it that covers their middle (an infographic's page or card), else the canvas.
  const under = (group, words) => {
    const at = middle(group, words), found = solid.findLast((one) => holds(one.box ??= one.path.getBoundingClientRect(), at) && covers(one.path, at))
    return found ? found.color : parseColor(bg)
  }
  root.querySelectorAll('[data-node-id]').forEach((group) => {
    const path = group.querySelector('[data-node-background-path]')
    const texts = [...group.querySelectorAll(':scope > text')]
    const legacy = path && (path.getAttribute('fill') || '').toLowerCase() === LEGACY_DEFAULT_NOTE.backgroundColor &&
      texts.length > 0 && texts.every((t) => (t.getAttribute('fill') || '').replace(/\s/g, '') === 'rgba(255,255,255,0.87)')
    if (legacy) {
      paint(path, 'fill', DEFAULT_NOTE.backgroundColor, touched)
      texts.forEach((t) => paint(t, 'fill', DEFAULT_NOTE.foregroundColor, touched))
      return
    }
    if (!bg) return
    // A board's white card (a plan's task bar) would be the brightest thing on the dark canvas: it
    // takes the dark card surface, its edge the line ink unless it is coloured (a critical path).
    // Judged on the colour the engine drew, so the next pass paints it the same.
    const paper = Boolean(path && isBoardPaper(group, path))
    if (paper) {
      paint(path, 'fill', BOARD_CARD.dark.fill, touched)
      const edge = liftInk(path.getAttribute('stroke'), BOARD_CARD.dark.fill, 3, BOARD_CARD.dark.edge)
      if (edge) paint(path, 'stroke', edge, touched)
    }
    const { alpha, color } = noteBackdrop(path, view)
    if (alpha >= 0.99) solid.push({ path, color })
    // Words on a solid note are judged against it and left alone; a card shown dark lifts them.
    if ((alpha >= 0.99 && !paper) || onPage(pages, group)) return
    // (where its words read on the dark canvas as they are, nothing has to be looked up)
    const editors = [...group.querySelectorAll('.sb-inline-editor')]
    const inks = [...texts.map((t) => t.getAttribute('fill')), ...editors.map((editor) => (editor.hasAttribute(MARK) ? editor.dataset.sbInkColor : editor.style.getPropertyValue('color')))]
    if (!inks.some((ink) => liftInk(ink, color ? mix(color, bg, alpha) : bg, 4.5))) return
    const below = under(group, [...texts, ...editors])
    if (!below) return
    const backdrop = color ? mix(color, below, alpha) : below
    texts.forEach((t) => {
      const lifted = liftInk(t.getAttribute('fill'), backdrop, 4.5)
      if (lifted) paint(t, 'fill', lifted, touched)
    })
    // The box a note is typed into while it is edited.
    editors.forEach((editor, i) => {
      const lifted = liftInk(inks[texts.length + i], backdrop, 4.5)
      if (lifted) paint(editor, 'color', lifted, touched)
    })
  })
  if (bg) {
    // a page's name and size stand on the canvas, above the page
    root.querySelectorAll('[data-sb-page-label] > text').forEach((words) => {
      const lifted = liftInk(words.getAttribute('fill'), bg, 4.5)
      if (lifted) paint(words, 'fill', lifted, touched)
    })
    root.querySelectorAll('[data-connection-id]').forEach((line) => {
      const lifted = liftInk(line.getAttribute('stroke'), bg, 3, CANVAS.dark.line)
      if (lifted) paint(line, 'stroke', lifted, touched)
    })
    root.querySelectorAll('marker path, marker polygon, marker circle').forEach((end) => {
      ['fill', 'stroke'].forEach((prop) => {
        const lifted = liftInk(end.getAttribute(prop), bg, 3, CANVAS.dark.line)
        if (lifted) paint(end, prop, lifted, touched)
      })
    })
  }
  unpaintStale(root, touched)
}

/**
 * The minimap's colours on a slate with a background of its own (a worn style's, or one somebody
 * chose): its own background a step towards its ink, and a soft edge, so a dark slate's minimap is
 * not a white card. Null for a slate that follows the app's mode (main.css colours that one) or
 * one with a picture. → { scheme: 'dark'|'light', tokens: { --sb-minimap-* } } or null.
 */
export function minimapTokens(containerStyle) {
  if (followsTheme(containerStyle) || typeof containerStyle !== 'object' || containerStyle.backgroundImage) return null
  const cs = containerStyle
  const gradient = cs.backgroundColorAsGradient && Array.isArray(cs.backgroundGradientColors) ? cs.backgroundGradientColors : null
  const bg = parseColor(gradient?.[0] || cs.backgroundColor)
  if (!bg || bg.a === 0) return null
  const solid = { ...bg, a: 1 }
  const dark = luminance(solid) < 0.18
  const ink = dark ? '#ffffff' : '#000000'
  return {
    scheme: dark ? 'dark' : 'light',
    tokens: {
      '--sb-minimap-bg': toHex(mix(ink, solid, dark ? 0.08 : 0.04)),
      '--sb-minimap-edge': toHex(mix(ink, solid, dark ? 0.28 : 0.2)),
      '--sb-minimap-view': toHex(mix(ink, solid, dark ? 0.7 : 0.6)),
    },
  }
}

const MINIMAP_TOKENS = ['--sb-minimap-bg', '--sb-minimap-edge', '--sb-minimap-view']
/** The minimap tinted from the slate's own background (minimapTokens), or back to the app's colours. */
function setMinimapTokens(el, containerStyle) {
  const tint = minimapTokens(containerStyle)
  if (!tint) {
    if (el.hasAttribute('data-sb-slate-bg')) el.removeAttribute('data-sb-slate-bg')
    MINIMAP_TOKENS.forEach((name) => el.style.removeProperty(name))
    return
  }
  if (el.getAttribute('data-sb-slate-bg') !== tint.scheme) el.setAttribute('data-sb-slate-bg', tint.scheme)
  Object.entries(tint.tokens).forEach(([name, value]) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value) })
}

/** The dark canvas's colour, the board's dark ink and its chrome's, as custom properties on the canvas element. */
function setCanvasTokens(el, dark) {
  const tokens = { '--sb-canvas-bg': CANVAS.dark.background, ...BOARD_INK.dark }
  // The board chrome's dark tokens ride with them, on every themed surface (canvas, presenter, share page).
  Object.assign(tokens, BOARD_CHROME.dark)
  Object.entries(tokens).forEach(([name, value]) => {
    if (!dark) el.style.removeProperty(name)
    else if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value)
  })
}

/**
 * The background a slate's drawing is seen on in `el`: that of a presentation's stage in a style of its own, which lies over the slate's
 * (BasePresent.jsx data-board-ground), else the slate's own. Whoever paints for a background asks here.
 */
export function shownStyle(el, getContainerStyle) {
  const stage = el.querySelector('[data-board-ground]')?.getAttribute('data-board-ground')
  return stage ? { backgroundColor: stage } : getContainerStyle?.()
}

/**
 * Theme the canvas element `el`: mark it `data-sb-canvas="dark"` (main.css paints the dark canvas,
 * the minimap, the zoom controls, the board's ink and its lanes from that) when `mode` is dark and
 * the slate follows the theme, and keep its ink lifted while notes are drawn, edited and recoloured.
 * `getContainerStyle` is read again whenever the canvas element's own style changes (the engine
 * repaints it when the slate's background changes). Returns a function that undoes it all.
 */
export function themeCanvas(el, { mode, getContainerStyle }) {
  if (!el) return () => {}
  const view = el.ownerDocument.defaultView
  let frame = 0, rest = 0
  const flush = () => {
    frame = 0
    const containerStyle = shownStyle(el, getContainerStyle)
    const scheme = canvasMode(mode, containerStyle)
    setMinimapTokens(el, containerStyle)
    // The app's mode, for the canvas's own controls (the minimap's frame), whatever the slate's background.
    const app = mode === 'dark' ? 'dark' : 'light'
    if (el.getAttribute('data-sb-mode') !== app) el.setAttribute('data-sb-mode', app)
    if (scheme === 'dark') {
      if (el.getAttribute('data-sb-canvas') !== 'dark') el.setAttribute('data-sb-canvas', 'dark')
      setCanvasTokens(el, true)
    } else if (el.hasAttribute('data-sb-canvas')) {
      el.removeAttribute('data-sb-canvas')
      setCanvasTokens(el, false)
    }
    inkCanvas(el, scheme)
    markPages(el)
  }
  const schedule = () => { if (!frame) frame = view.requestAnimationFrame(flush) }
  // A note that was moved, here or by someone else, can lie on another one now: its words are read again when it rests.
  const moved = (r) => r.attributeName === 'transform' && r.target.hasAttribute('data-node-id')
  const observer = new view.MutationObserver((all) => {
    if (mode === 'dark' && all.some(moved)) { view.clearTimeout(rest); rest = view.setTimeout(schedule, 150) }
    const records = all.filter((r) => r.attributeName !== 'transform')
    // The ink this paints is a style on the drawing's elements: only the canvas's own style (its
    // background) and the drawing's colours, notes and lines coming and going mean a new pass.
    if (records.some((r) => r.type === 'childList' || r.attributeName !== 'style' || r.target === el)) schedule()
  })
  observer.observe(el, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['transform', 'style', 'fill', 'stroke', 'opacity', 'fill-opacity', 'data-board-ground'] })
  flush()
  return () => {
    observer.disconnect()
    view.clearTimeout(rest)
    if (frame) view.cancelAnimationFrame(frame)
    el.removeAttribute('data-sb-canvas')
    el.removeAttribute('data-sb-mode')
    markPages(el, false)
    setCanvasTokens(el, false)
    setMinimapTokens(el, null)
    unpaintStale(el, new Map())
  }
}
