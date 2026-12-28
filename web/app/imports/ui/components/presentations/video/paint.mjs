// Any second of a presentation as one picture of a video. The presenter puts itself at that second (timed/drive.mjs) as it does on a
// page; here what it would show is painted: the flat slate from the slate's own drawing, seen by the presenter's camera and as strong as
// it says each note is, the 3D as the graphics card has just drawn it, and the words over it. Nothing is filmed off the screen, so a
// picture is as large and as sharp as it is asked for, however small, slow or out of sight the page is.
import { CULLED } from '../../../common/viewCull.mjs'
import { embedFonts, slatePictures, slateSvg, withPictures } from '../../../common/slatePicture.mjs'
import { gradientOf, groundOf, readLayer } from './ground.mjs'

const SVG = 'http://www.w3.org/2000/svg'
const canvasOf = (width, height) => { const el = document.createElement('canvas'); el.width = Math.max(1, Math.round(width)); el.height = Math.max(1, Math.round(height)); return el }
async function pictureAt(url) {
  const image = new Image()
  await new Promise((done, failed) => { image.onload = done; image.onerror = () => failed(new Error('picture')); image.src = url })
  await image.decode?.().catch(() => {})
  return image
}
/** An SVG as a picture that can be drawn at any size and stays sharp. */
async function pictureOf(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try { return await pictureAt(url) } finally { URL.revokeObjectURL(url) }
}
/** Words in lines no longer than `most`, by the pen's own face. */
export function linesIn(pen, text, most) {
  const out = ['']
  for (const word of text.split(/\s+/)) { const longer = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (!out.at(-1) || pen.measureText(longer).width <= most) out[out.length - 1] = longer; else out.push(word) }
  return out
}
const strengthOf = (el) => { const v = el?.style.opacity; return v === '' || v === undefined ? 1 : Number(v) }
const stands = (el) => el?.style.visibility !== 'hidden'

/**
 * What of the slate is drawn: its notes and lines, each a picture of its own, in the order they lie.
 * engine: the slate the presenter shows; → [{ el (the live one), box, image() }]
 */
async function sheetOf(engine) {
  const text = await slateSvg(engine, {}), whole = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, live = engine.canvas.node
  const nameOf = (el) => el.getAttribute('data-node-id') ?? `${el.getAttribute('data-source-node-id')} ${el.getAttribute('data-target-node-id')}`
  const byName = new Map()
  for (const el of live.querySelectorAll('g[data-node-id], [data-source-node-id]')) { const name = nameOf(el); byName.set(name, [...(byName.get(name) ?? []), el]) }
  whole.querySelector('[data-export-fonts]')?.remove()
  const defs = [...whole.children].filter((el) => el.localName === 'defs')
  // (a note the presenter has set aside, far out of sight, measures as nothing: all are there while they are measured)
  const aside = [...live.querySelectorAll(`[${CULLED}]`)]
  for (const el of aside) el.removeAttribute(CULLED)
  const back = live.getScreenCTM().inverse(), items = [], pictures = slatePictures({ pages: true })
  const boxOf = (el) => {
    const at = el.getBBox(), m = back.multiply(el.getScreenCTM()), corners = [[at.x, at.y], [at.x + at.width, at.y], [at.x, at.y + at.height], [at.x + at.width, at.y + at.height]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
    const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y), l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l, h = Math.max(...ys) - t
    // (a border, a shadow, an arrow's head reach past it)
    const room = 24 + Math.min(80, 0.06 * Math.max(w, h))
    return { x: l - room, y: t - room, width: w + 2 * room, height: h + 2 * room }
  }
  const PART = '[data-node-id], [data-source-node-id]'
  const walk = (el) => {
    if (el.localName === 'defs' || el.localName === 'style' || el.hasAttribute('data-background') || el.hasAttribute('data-background-grain')) return
    if (el.matches(PART)) { const own = byName.get(nameOf(el))?.shift(); if (own) items.push({ el: own, box: boxOf(own), copy: el }); return }
    if (el !== whole && !el.querySelector(PART)) {
      // (the background's own glows, and whatever else the slate draws that is no note: it is there all the time)
      const own = el.id ? live.querySelector(`#${CSS.escape(el.id)}`) : el.hasAttribute('data-sb-backdrop') ? live.querySelector('g[data-sb-backdrop]') : null
      if (own) items.push({ el: own, box: boxOf(own), copy: el })
      return
    }
    for (const child of [...el.children]) walk(child)
  }
  try { walk(whole) } finally { for (const el of aside) el.setAttribute(CULLED, '') }
  return {
    items,
    async ready(item) {
      return (item.picture ??= (async () => {
        const { box, copy } = item, doc = document.implementation.createDocument(SVG, 'svg', null), root = doc.documentElement
        for (const [name, value] of [['viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`], ['width', box.width], ['height', box.height]]) root.setAttribute(name, value)
        const twin = doc.importNode(copy, true), asked = new XMLSerializer().serializeToString(copy)
        Object.assign(twin.style, { opacity: '', visibility: '', translate: '', transition: '' })
        for (const def of defs) if ([...def.querySelectorAll('[id]')].some(({ id }) => asked.includes(`#${id}`))) root.append(doc.importNode(def, true))
        let inside = twin
        for (let up = copy.parentElement; up && up !== whole; up = up.parentElement) { const shell = doc.importNode(up, false); shell.append(inside); inside = shell }
        root.append(inside)
        let svg = new XMLSerializer().serializeToString(root)
        svg = await embedFonts(svg)
        if (svg.includes('<image')) svg = await withPictures(svg, engine, { scale: 2, pictures })
        return pictureOf(svg)
      })().then((image) => (item.image = image), () => (item.image = null)))
    },
  }
}

/**
 * root: the presenter's own element; engine: its slate; size: { w, h }, the presenter's; scale: how many pixels of the video one of its is
 * below: how much of its foot, in its pixels, is left to other things
 * camera(): where the flat camera stands: { cx, cy, scale, roll, dy }; solid(): draws the 3D now, → its canvas, or null where there is none
 */
export async function createPainter({ root, engine, size, scale, camera, solid, below = 0 }) {
  const { w, h } = size, canvas = canvasOf(w * scale, h * scale), pen = canvas.getContext('2d', { alpha: false }), sheet = await sheetOf(engine)
  const roll = root.querySelector('.sbp-roll'), side = Math.ceil(Math.hypot(w, h)) + 4
  const words = new Map() // the words over the 3D: what they are → a picture of them
  const colorOf = (el) => getComputedStyle(el).backgroundColor
  const surface = colorOf(root), stage = root.querySelector('.sbp-canvas'), foot = [...root.children].flatMap((el) => [...el.children]).find((el) => el.style.background.includes('gradient') && el.style.height.endsWith('px'))
  const ground = await groundOf(stage, { w: side, h: side, load: async (url) => (url.startsWith('data:') ? pictureAt(url) : createImageBitmap(await (await fetch(url, { mode: 'cors' })).blob())) })
  pen.imageSmoothingQuality = 'high'

  /** How far the flat camera sees, on the slate, turned as it is. */
  const view = ({ cx, cy, scale: k, dy = 0 }) => { const half = Math.hypot(w, h) / 2 / k + Math.abs(dy) / k; return (box) => box.x < cx + half && box.x + box.width > cx - half && box.y < cy + half && box.y + box.height > cy - half }
  const itemsNow = () => {
    if (!stands(roll)) return []
    const inView = view(camera())
    return sheet.items.filter(({ el, box }) => strengthOf(el) > 0 && stands(el) && inView(box))
  }
  function flat() {
    if (!stands(roll)) return
    const { cx, cy, scale: k, roll: turn = 0, dy = 0 } = camera()
    if (ground.paint) { pen.setTransform(scale, 0, 0, scale, (w / 2) * scale, (h / 2) * scale); pen.rotate((turn * Math.PI) / 180); pen.translate(-side / 2, -side / 2); pen.fillStyle = ground.color; pen.fillRect(0, 0, side, side); ground.paint(pen) }
    for (const { el, box, image } of itemsNow()) {
      if (!image) continue
      const [x = 0, y = 0] = el.style.translate ? el.style.translate.split(' ').map(parseFloat) : []
      pen.setTransform(scale, 0, 0, scale, (w / 2) * scale, (h / 2 + dy) * scale); pen.rotate((turn * Math.PI) / 180); pen.scale(k, k); pen.translate(-cx + x, -cy + y)
      pen.globalAlpha = strengthOf(el); pen.drawImage(image, box.x, box.y, box.width, box.height)
    }
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1
  }

  // ── the words over the 3D ──
  const keyOf = (layer) => layer.innerHTML.replace(/lift-shade-\d+/g, 'shade')
  async function wordPicture(layer) {
    const inner = layer.querySelector('svg').cloneNode(true)
    inner.setAttribute('width', side); inner.setAttribute('height', side); inner.removeAttribute('style'); inner.setAttribute('xmlns', SVG)
    const svg = await embedFonts(new XMLSerializer().serializeToString(inner)), out = canvasOf(side * scale, side * scale)
    out.getContext('2d').drawImage(await pictureOf(svg.includes('<image') ? await withPictures(svg, engine, { scale: 2 }) : svg), 0, 0, out.width, out.height)
    return out
  }
  /** The foot of the 3D goes dark where words stand over it. */
  function shade() {
    const much = foot ? strengthOf(foot) : 0, high = foot ? parseFloat(foot.style.height) : 0
    if (!(much > 0)) return
    const css = getComputedStyle(foot).backgroundImage, layer = css === 'none' ? null : readLayer(css)
    if (!layer?.stops) return
    pen.globalAlpha = much; pen.setTransform(scale, 0, 0, scale, 0, (h - high) * scale); pen.fillStyle = gradientOf(pen, layer, w, high); pen.fillRect(0, 0, w, high); pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1
  }
  /** Whose photos these are: their license asks for it, so it is in the film as it is on the page. */
  function credit() {
    const el = root.querySelector('.sbp-credit'), text = el?.textContent.trim()
    if (!text) return
    const style = getComputedStyle(el), size = Math.max(11, parseFloat(style.fontSize) || 11)
    pen.save(); pen.setTransform(scale, 0, 0, scale, 0, 0); pen.globalAlpha = Number(style.opacity) || 0.62; pen.fillStyle = style.color; pen.font = `400 ${size}px system-ui, sans-serif`; pen.textAlign = 'right'; pen.textBaseline = 'bottom'
    const lines = linesIn(pen, text, w * 0.6)
    lines.forEach((line, k) => pen.fillText(line, w - 16, h - 10 - below - (lines.length - 1 - k) * size * 1.3))
    pen.restore()
  }
  const layers = () => [...root.querySelectorAll('[data-lift-words]')].filter((el) => strengthOf(el) > 0 && el.querySelector('svg')).map((el) => ({ el, key: keyOf(el) }))

  return {
    canvas,
    /** Everything the picture that is on now needs is there. */
    async ready() {
      await Promise.all([...itemsNow().filter(({ image }) => image === undefined).map(sheet.ready), ...layers().filter(({ key }) => !words.has(key)).map(async ({ el, key }) => { words.set(key, null); words.set(key, await wordPicture(el).catch(() => null)) })])
    },
    /** What the presenter has on now, painted. */
    paint() {
      pen.globalAlpha = 1; pen.fillStyle = surface; pen.fillRect(0, 0, canvas.width, canvas.height)
      flat()
      const wrap = root.querySelector('[data-lift]'), up = wrap && stands(wrap) ? strengthOf(wrap) : 0
      if (up > 0) {
        const drawn = solid(), own = wrap.firstElementChild
        // (a film without its 3D is no film of this presentation: better none, and said so)
        if (!drawn) throw new Error('no_solid')
        { pen.globalAlpha = up; pen.fillStyle = colorOf(own); pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(drawn, 0, 0, canvas.width, canvas.height) }
        shade()
        const speech = root.querySelector('[data-lift-words]')?.parentElement ?? null
        for (const { el, key } of speech ? layers() : []) {
          const picture = words.get(key), turn = Number(/rotate\((-?[\d.]+)deg\)/.exec(el.style.transform)?.[1] ?? 0)
          if (!picture) continue
          pen.globalAlpha = strengthOf(el); pen.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2); pen.rotate((turn * Math.PI) / 180); pen.drawImage(picture, -picture.width / 2, -picture.height / 2); pen.setTransform(1, 0, 0, 1, 0, 0)
        }
      }
      const over = root.querySelector('[data-over]')
      if (over?.width > 1) { pen.globalAlpha = 1; pen.drawImage(over, 0, 0, canvas.width, canvas.height) }
      pen.globalAlpha = 1
      credit()
      return canvas
    },
    /** Everything it keeps is let go. */
    close() { words.clear(); sheet.items.length = 0; canvas.width = canvas.height = 1 },
  }
}
