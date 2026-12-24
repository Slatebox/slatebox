// Other colors for a page that is there, worked out by rule: no agent, nothing counted. A palette's colors take the places of
// the page's own, each shade keeping its distance from the color it is a shade of, and words stay readable on what is behind
// them. The palettes are Slatebox's own. Pure.
import { contrast } from '../note-style.mjs'
import { designDrawingOf } from '../design-art/brief.mjs'
import { boxOf, kindOf } from './pages.mjs'
import { UNKNOWN, paintsAt } from './behind.mjs'
import { inkOf as lettersOf } from './room.mjs'

const palette = (id, name, feel, paper, ink, accent, accent2, soft) => Object.freeze({ id, name, feel, paper, ink, accent, accent2, soft })
export const PALETTES = Object.freeze([
  palette('sky', 'Sky', 'cool calm', '#bfdfea', '#12343b', '#0f5c4c', '#e8512d', '#f4a3b4'),
  palette('rose', 'Rose', 'warm calm', '#f7c8c6', '#3c1420', '#a3243b', '#0f5c4c', '#fbe9dd'),
  palette('meadow', 'Meadow', 'calm', '#e5ead2', '#1f3a2a', '#2f7d4f', '#d8592b', '#f3c443'),
  palette('ember', 'Ember', 'warm loud bright', '#e4502e', '#fff1df', '#5a1021', '#ffc845', '#f8b39a'),
  palette('sunday', 'Sunday', 'warm bright', '#f7c948', '#3b1a0c', '#d6452b', '#7a2e12', '#fff3d6'),
  palette('clay', 'Clay', 'warm calm formal', '#f3e3d0', '#43210f', '#b5512f', '#d99a3d', '#e8bfa2'),
  palette('plum', 'Plum', 'warm formal dark', '#4a0f2a', '#ffd9c2', '#e4562f', '#f0b04a', '#7a2748'),
  palette('night', 'Night', 'cool formal dark', '#14264a', '#f4ead6', '#e0a83c', '#7fb4d6', '#2a4272'),
  palette('pine', 'Pine', 'calm formal dark', '#1d3f31', '#f6ecd4', '#d9a441', '#e27b52', '#33604c'),
  palette('citrus', 'Citrus', 'bright loud', '#d8e64f', '#12291c', '#ff5b2e', '#1c7a5a', '#fff7cf'),
  palette('pool', 'Pool', 'cool bright', '#2bb7b3', '#07272b', '#ffe45c', '#ff6f4d', '#d5f3ee'),
  palette('linen', 'Linen', 'calm quiet formal', '#f6f0e4', '#2c2a26', '#8a7a5c', '#b9493a', '#ddd2bd'),
  palette('lilac', 'Lilac', 'cool calm', '#d9cdf0', '#2a1a4a', '#6a3fb0', '#f0793f', '#f7f0ff'),
  palette('ink', 'Black and cream', 'quiet formal loud', '#f7f1e3', '#141414', '#141414', '#c8372d', '#cfc7b4'),
])
const FEELS = Object.freeze({ warm: 'warm', warmer: 'warm', cozy: 'warm', cozier: 'warm', cool: 'cool', cooler: 'cool', colder: 'cool', bright: 'bright', brighter: 'bright', livelier: 'bright', 'more colorful': 'bright', dark: 'dark', darker: 'dark', calm: 'calm', calmer: 'calm', softer: 'calm', gentler: 'calm' })
/** The feeling a word for colors asks for ("warmer"), or null. */
export const feelOf = (said) => FEELS[String(said ?? '').trim().toLowerCase()] ?? null
export const paletteNamed = (name) => PALETTES.find((one) => one.id === String(name ?? '').toLowerCase() || one.name.toLowerCase() === String(name ?? '').toLowerCase()) ?? null

const HEX = /^#[0-9a-f]{6}$/i
const hexOf = (value) => (HEX.test(value ?? '') ? value.toLowerCase() : null)
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
function toHsl(hex) {
  const [r, g, b] = rgb(hex), top = Math.max(r, g, b), low = Math.min(r, g, b), l = (top + low) / 2, d = top - low
  if (!d) return [0, 0, l]
  const h = top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
function fromHsl([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`
}
export const lightOf = (hex) => toHsl(hex)[2]
const within = (n, low, high) => Math.min(high, Math.max(low, n))
/** `to` as much lighter or darker as `shade` is than `base`. */
const shadeOf = (to, base, shade) => { const [h, s, l] = toHsl(to); return fromHsl([h, s, within(l + (toHsl(shade)[2] - toHsl(base)[2]) * 0.9, 0.04, 0.97)]) }
/** A color a step lighter or darker. */
export const lighter = (hex, by) => { const [h, s, l] = toHsl(hex); return fromHsl([h, s, within(l + by, 0.03, 0.97)]) }
/** `hex` with a part of `into` in it. */
const mixed = (hex, into, part) => { const [a, b] = [rgb(hex), rgb(into)]; return `#${a.map((v, i) => Math.round((v + (b[i] - v) * part) * 255).toString(16).padStart(2, '0')).join('')}` }
/** A color made as light as `light` says. */
export const asLight = (hex, light) => { const [h, s] = toHsl(hex); return fromHsl([h, s, light]) }
const far = (a, b) => { const [x, y] = [rgb(a), rgb(b)]; return Math.hypot(...x.map((v, i) => v - y[i])) }

const sameHue = (a, b) => { const [[h, s], [k, t]] = [toHsl(a), toHsl(b)], apart = Math.abs(h - k); return s > 0.1 && t > 0.1 && Math.min(apart, 360 - apart) < 25 }

const painted = (o) => !['', 'transparent', 'none'].includes(String(o.backgroundColor ?? '').toLowerCase()) && Number(o.opacity ?? 1) > 0.3
const inkOf = (o) => hexOf(o.fontColor) ?? hexOf(o.foregroundColor)
const BASE = /^([a-z][a-z0-9]*?)(?:-(?:light|dark|lighter|darker|deep|pale)\d*)?$/
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The colors a page is painted with, the most used first: { paper, ink, others: [hex] }. */
export function colorsOf(page) {
  const paper = hexOf(page.options.backgroundColor) ?? '#ffffff'
  const words = page.parts.filter((o) => kindOf(o) === 'words')
  const ink = words.map((o) => [inkOf(o), (Number(o.fontSize) || 12) * String(o.text).length]).filter(([hex]) => hex).sort((a, b) => b[1] - a[1])[0]?.[0] ?? (lightOf(paper) > 0.5 ? '#141414' : '#ffffff')
  const area = new Map()
  const add = (hex, much) => { if (hex && hex !== paper) area.set(hex, (area.get(hex) ?? 0) + much) }
  for (const o of page.parts) {
    const { width, height } = boxOf(o)
    if (painted(o) && kindOf(o) !== 'drawing') add(hexOf(o.backgroundColor), width * height)
    const drawing = designDrawingOf(o)
    if (drawing) for (const [name, hex] of Object.entries(drawing.tokens)) if (BASE.exec(name)?.[1] === name && !['page', 'words'].includes(name)) add(hexOf(hex), (width * height) / (name === 'main' || name === 'accent' ? 1 : 3))
    if (kindOf(o) === 'words') add(inkOf(o) === ink ? null : inkOf(o), width * height * 0.1)
  }
  return { paper, ink, others: [...area].sort((a, b) => b[1] - a[1]).map(([hex]) => hex) }
}

/**
 * The changes that put a palette on a page: its color, its words', its shapes' and its drawings', one operation for each
 * color. Photos stay as they are, and so does a locked note. only: 'paper' changes the page's color alone (and the words
 * that could no longer be read); to.shades: only the page's color, its words' and what is a shade of the page. → operations, [] when nothing changes
 */
export function repaint(page, wanted, { only = null } = {}) {
  const from = colorsOf(page)
  // a palette's ink that is weak on its own page (cream on orange) gives way for every line, not for some
  const to = { ...wanted, ink: [wanted.ink, '#141414', '#ffffff'].find((hex) => hex && contrast(hex, wanted.paper) >= 4.5) ?? wanted.ink }
  const places = [to.accent, to.accent2, to.soft]
  const map = new Map([[from.paper, to.paper], ...(only ? [] : [[from.ink, to.ink]])])
  if (!only) for (const hex of from.others) {
    if (map.has(hex)) continue
    if (to.shades) { if (sameHue(hex, from.paper)) map.set(hex, shadeOf(to.paper, from.paper, hex)); continue }
    const near = [...map.keys()].find((known) => known !== from.paper && known !== from.ink && Math.abs(toHsl(known)[0] - toHsl(hex)[0]) < 14 && far(known, hex) < 0.5)
    if (near) map.set(hex, shadeOf(map.get(near), near, hex))
    else map.set(hex, places.shift() ?? shadeOf(to.accent, from.others[0] ?? hex, hex))
  }
  const next = (hex) => map.get(hex) ?? hex
  const groups = new Map()
  const put = (key, value, id) => { const at = `${key} ${value}`; if (!groups.has(at)) groups.set(at, { key, value, ids: [] }); groups.get(at).ids.push(id) }
  const operations = []
  if (from.paper !== to.paper) put('backgroundColor', to.paper, page.id)
  const under = new Map() // what lies behind the words, after the change
  // words that stand on the page and on a drawing, and could be read on both, have to be readable on both again: where the new page
  // is light and the new drawing dark (or the other way round) no ink is, so the drawing's color comes nearer the page's
  const over = page.parts.filter((o) => kindOf(o) === 'words' && !o.isLocked && !painted(o)).map((o) => ({ box: inner(boxOf(o)), all: boxOf(o), was: inkOf(o) ?? from.ink })).filter(({ was, all }) => contrast(was, from.paper) >= 3 && showsPage(all, page.parts))
  // (only a color that really is behind them; where the drawing cannot be read, any of its colors may be)
  const softer = (name, hex, value, behind) => behind.filter(({ names }) => !names || names.has(name)).reduce((now, { was }) => {
    const ink = [next(was), to.ink].find((one) => contrast(one, to.paper) >= 4.5)
    // words that were hard to read on the drawing are large ones: it keeps more of its own color under them
    const least = contrast(was, hex) < 3 ? 3 : 4.5
    for (let part = 0.15; ink && contrast(ink, now) < least && part < 1.1; part += 0.15) now = mixed(value, to.paper, Math.min(part, 0.95))
    return now
  }, value)
  for (const o of page.parts) {
    const box = boxOf(o), drawing = designDrawingOf(o)
    let colors = [], pairs = null, before = null, tokensNow = drawing?.tokens ?? null
    if (drawing && Object.keys(drawing.tokens).length) {
      const behind = over.filter((one) => meets(box, one.box)).map((one) => ({ ...one, names: namesUnder(one.all, box, o) }))
      const tokens = Object.fromEntries(Object.entries(drawing.tokens).map(([name, value]) => {
        const hex = hexOf(value), base = BASE.exec(name)?.[1] ?? name, root = hexOf(drawing.tokens[base]) ?? hex
        if (!hex) return [name, value]
        const fresh = base === name || !root || next(root) === root ? next(hex) : shadeOf(next(root), root, hex)
        return [name, ['page', 'words'].includes(name) ? fresh : softer(name, hex, fresh, behind)]
      }))
      tokensNow = tokens
      if (!o.isLocked && Object.keys(tokens).some((name) => tokens[name] !== drawing.tokens[name])) operations.push({ kind: 'update_nodes', target: { ids: [o.id] }, changes: { artwork: { svg: drawing.svg, fit: o.artwork.fit ?? 'meet', align: o.artwork.align ?? 'xMidYMid', tokens } } })
      pairs = Object.entries(o.isLocked ? drawing.tokens : tokens).filter(([name]) => !['page', 'words'].includes(name)).map(([name, hex]) => [hexOf(drawing.tokens[name]), hexOf(hex)]).filter(([a, b]) => a && b)
      colors = Object.entries(tokens).filter(([name]) => /^(?:main|accent|ink)$/.test(name)).map(([, hex]) => hexOf(hex)).filter(Boolean)
    } else if (painted(o) && kindOf(o) !== 'photo') {
      const hex = hexOf(o.backgroundColor)
      if (hex && !o.isLocked && next(hex) !== hex) put('backgroundColor', next(hex), o.id)
      if (hex) { colors = [o.isLocked ? hex : next(hex)]; before = hex }
    }
    if (kindOf(o) === 'words') {
      const was = inkOf(o) ?? from.ink
      const all = colors.length ? [[before, colors[0]]] : colorsUnder(box, [...under.values()], [from.paper, to.paper])
      if (all) {
        const could = all.filter(([before]) => contrast(was, before) >= 3), seen = could.length ? could : all // a color they only touch and never were readable on does not decide
        const least = (hex, side) => Math.min(...seen.map((pair) => contrast(hex, pair[side])))
        const most = (hex) => seen.reduce((sum, pair) => sum + (contrast(hex, pair[1]) >= 3 ? pair[2] ?? 1 : 0), 0) // over how much of the words it is read
        const need = Math.min(4.5, Math.max(3, least(was, 0))) // as readable as it was, 4.5 at most and 3 at least
        let ink = next(was)
        if (seen.length && least(ink, 1) < need) ink = [...(least(was, 1) >= need ? [was] : []), to.ink, to.paper, '#141414', '#ffffff'].find((hex) => least(hex, 1) >= Math.max(need, 4.5))
          ?? [ink, was, to.ink, to.paper, '#141414', '#ffffff'].sort((a, b) => most(b) - most(a) || least(b, 1) - least(a, 1))[0]
        if (!o.isLocked && ink !== was) put('foregroundColor', ink, o.id)
        continue
      }
      const below = colors.length ? [] : [...under.values()].filter((one) => one.colors.length && meets(one.box, inner(box)))
      const solid = below.findLastIndex((one) => !one.drawn)
      const paper = colors[0] ?? (solid < 0 ? to.paper : below[solid].colors[0]), old = colors.length ? null : solid < 0 ? from.paper : below[solid].was
      // a drawing is under them: which of its colors is behind each letter is not known, so they stay readable on every color
      // they were readable on
      const drawn = below.slice(solid + 1).flatMap((one) => one.pairs ?? []).filter(([before]) => contrast(was, before) >= 3).map(([, after]) => after)
      const on = drawn.length ? [...(old && contrast(was, old) >= 3 ? [paper] : []), ...drawn] : [paper]
      const worst = (hex) => Math.min(...on.map((one) => contrast(hex, one)))
      let ink = next(was)
      if (worst(ink) < (drawn.length ? 3 : 4.5)) {
        const others = [to.ink, to.paper, '#141414', '#ffffff']
        ink = others.find((hex) => worst(hex) >= 4.5) ?? (drawn.length ? [ink, ...others].sort((a, b) => worst(b) - worst(a))[0] : ink)
      }
      if (!o.isLocked && ink !== was) put('foregroundColor', ink, o.id)
    }
    const art = o.artwork || o.svgContent ? drawing?.tokens ?? o.artwork?.tokens ?? {} : null // one too large to redraw keeps its colors, and is still behind words
    if (colors.length || art || kindOf(o) === 'photo') under.set(o.id, { box, colors, was: before, pairs, drawn: Boolean(drawing), note: o, art: art && { svg: o.svgContent ?? o.artwork?.svg, fit: o.artwork?.fit, align: o.artwork?.align, was: art, now: !drawing || o.isLocked ? art : tokensNow }, photo: kindOf(o) === 'photo' })
  }
  for (const { key, value, ids } of groups.values()) operations.unshift({ kind: 'update_nodes', target: { ids }, changes: { [key]: value } })
  return operations
}
/** Whether the page itself is behind some of these words: nothing on it paints there, or that cannot be told. */
function showsPage(words, parts) {
  const open = new Set(SPOTS.map(([x, y]) => [words.x + words.width * x, words.y + words.height * y]))
  for (const o of parts) {
    const box = boxOf(o), art = o.artwork || o.svgContent
    if (!art && !painted(o) && kindOf(o) !== 'photo') continue
    if (Number(o.rotate?.rotationAngle ?? o.rotationAngle)) continue
    const here = [...open].map((spot) => [spot, (spot[0] - box.x) / box.width, (spot[1] - box.y) / box.height]).filter(([, x, y]) => x >= 0 && y >= 0 && x <= 1 && y <= 1)
    const paints = art && here.length ? paintsAt({ svg: o.svgContent ?? o.artwork?.svg, fit: o.artwork?.fit, align: o.artwork?.align }, box, here.map(([, x, y]) => [x, y])) : null
    here.forEach(([spot], i) => { if (!art || (paints?.[i] && paints[i] !== UNKNOWN)) open.delete(spot) })
  }
  return open.size > 0
}
/** The names of a drawing's colors that are behind words, or null when that cannot be told. */
function namesUnder(words, box, o) {
  if (Number(o.rotate?.rotationAngle ?? o.rotationAngle)) return null
  const spots = SPOTS.map(([x, y]) => [(words.x + words.width * x - box.x) / box.width, (words.y + words.height * y - box.y) / box.height]).filter(([x, y]) => x >= 0 && y >= 0 && x <= 1 && y <= 1)
  const paints = paintsAt({ svg: o.svgContent ?? o.artwork?.svg, fit: o.artwork?.fit, align: o.artwork?.align }, box, spots)
  return !paints || paints.includes(UNKNOWN) ? null : new Set(paints.map((paint) => paint?.name).filter(Boolean))
}
/** The box a drawing would have if none of it were cut away (refit.mjs). */
const whole = ({ crop, ...box }) => (crop ? { ...box, width: box.width / crop[2], height: box.height / crop[3], x: box.x - (box.width / crop[2]) * crop[0], y: box.y - (box.height / crop[3]) * crop[1] } : box)
/**
 * Words that stood where they could be read, and in another shape of the page stand on something they cannot be read on: the color of
 * the page's own that reads there. boxes: where each part is now, [{ id, x, y, width, height, ink (its letters) }]. → Map of id → color.
 */
export function readableStill(page, boxes) {
  const { paper, ink, others } = colorsOf(page), out = new Map(), now = new Map(boxes.map((box) => [box.id, box])), then = [], after = []
  for (const o of page.parts) {
    const drawing = designDrawingOf(o), art = o.artwork || o.svgContent ? drawing?.tokens ?? o.artwork?.tokens ?? {} : null, photo = kindOf(o) === 'photo', hex = !art && !photo && painted(o) ? hexOf(o.backgroundColor) : null
    if (kindOf(o) === 'words' && !hex && !o.isLocked && now.has(o.id)) {
      const was = inkOf(o) ?? ink, there = now.get(o.id), on = [[there.ink ? lettersOf(o) : boxOf(o), then], [there.ink ?? there, after]].map(([box, layers]) => colorsUnder(box, layers, [paper, paper]))
      const least = (color, list) => Math.min(...list.map(([one]) => contrast(color, one))), most = (color) => on[1].reduce((sum, [one, , spots]) => sum + (contrast(color, one) >= 3 ? spots ?? 1 : 0), 0)
      if (on[1]?.length && least(was, on[1]) < 3 && (!most(was) || (on[0]?.length && least(was, on[0]) >= 3))) {
        const all = [was, ink, paper, ...others, '#141414', '#ffffff'].filter(Boolean)
        const best = all.find((color) => least(color, on[1]) >= 4.5) ?? all.sort((a, b) => most(b) - most(a) || least(b, on[1]) - least(a, on[1]))[0]
        if (best !== was) out.set(o.id, best)
      }
    }
    if (!hex && !art && !photo) continue
    const layer = { colors: hex ? [hex] : [], was: hex, note: o, photo, art: art && { svg: o.svgContent ?? o.artwork?.svg, fit: o.artwork?.fit, align: o.artwork?.align, was: art, now: art } }
    then.push({ ...layer, box: boxOf(o) }); after.push({ ...layer, ...(now.get(o.id)?.stretched && { art: { ...layer.art, fit: 'none' } }), box: whole(now.get(o.id) ?? boxOf(o)), ...(now.get(o.id)?.crop && { shows: now.get(o.id) }) })
  }
  return out
}
const SPOTS = [0.2, 0.5, 0.8].flatMap((y) => [0.08, 0.22, 0.36, 0.5, 0.64, 0.78, 0.92].map((x) => [x, y]))
/** The colors behind words, before and after: [[was, is, over how many spots]], each once; [] when only photos are; null when most of it cannot be told. */
function colorsUnder(box, under, paper) {
  const at = SPOTS.map(([x, y]) => [box.x + box.width * x, box.y + box.height * y])
  const found = at.map(() => null)
  for (const one of [...under].reverse()) {
    if (!found.includes(null)) break
    if (!meets(one.box, box)) continue
    const here = at.map(([x, y]) => [(x - one.box.x) / one.box.width, (y - one.box.y) / one.box.height])
    const open = here.map(([x, y], i) => found[i] === null && x >= 0 && y >= 0 && x <= 1 && y <= 1 && (!one.shows || (at[i][0] >= one.shows.x && at[i][0] <= one.shows.x + one.shows.width && at[i][1] >= one.shows.y && at[i][1] <= one.shows.y + one.shows.height)))
    if (!open.includes(true)) continue
    if (Number(one.note.rotate?.rotationAngle ?? one.note.rotationAngle)) return null
    const paints = one.art ? paintsAt(one.art, one.box, here) : null
    if (one.art && !paints) return null
    for (let i = 0; i < at.length; i += 1) {
      if (!open[i]) continue
      if (one.photo) found[i] = 'photo'
      else if (!one.art) found[i] = [one.was, one.colors[0]]
      else if (paints[i] === UNKNOWN) found[i] = 'unknown'
      else if (paints[i]) { const { name, hex } = paints[i], pair = [hexOf(one.art.was[name] ?? hex), hexOf(one.art.now[name] ?? hex)]; if (!pair[0] || !pair[1]) return null; found[i] = pair }
    }
  }
  if (found.filter((one) => one === 'unknown').length * 2 > found.length) return null
  const pairs = found.map((pair) => pair ?? paper).filter(Array.isArray)
  const each = new Map()
  for (const [was, is] of pairs) { const key = `${was} ${is}`; if (each.has(key)) each.get(key)[2] += 1; else each.set(key, [was, is, 1]) }
  return [...each.values()]
}
const inner = ({ x, y, width, height }) => ({ x: x + width * 0.25, y: y + height * 0.25, width: width * 0.5, height: height * 0.5 })

/** Three palettes for a page: of a feeling when one was asked for, never the colors it has, no two alike, `skip` left out. */
export function threePalettes(page, { feel = null, skip = [], count = 3 } = {}) {
  const now = colorsOf(page).paper
  const fits = PALETTES.filter((one) => !skip.includes(one.id) && far(one.paper, now) > 0.18)
  const wanted = feel ? fits.filter((one) => one.feel.split(' ').includes(feel)) : fits
  const pool = [...wanted, ...(feel ? fits.filter((one) => !wanted.includes(one)) : [])]
  const out = []
  for (const one of pool) if (out.length < count && !out.some((other) => far(other.paper, one.paper) < 0.2)) out.push(one)
  return out
}
