// What lies behind the notes, as a canvas can paint it: the slate's color, its gradient, its picture (whole, cut to fit, or tiled) and
// the paper's grain, read from what the engine put on the stage (slateboxjs core/containerBackground.ts). It stands still while the camera
// flies, and turns with it. An SVG that holds the page's own CSS would be shorter, and then Safari lets nobody read the picture.

/** 'a(b, c), d' → ['a(b, c)', 'd'] : commas inside brackets or quotes part nothing. Pure. */
export function layersOf(css) {
  const out = []
  let depth = 0, quote = '', from = 0
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i]
    if (quote) { if (c === quote && css[i - 1] !== '\\') quote = '' } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth += 1
    else if (c === ')') depth -= 1
    else if (c === ',' && !depth) { out.push(css.slice(from, i).trim()); from = i + 1 }
  }
  return [...out, css.slice(from).trim()].filter(Boolean)
}
/** One layer: { kind: 'linear', angle, stops } | { kind: 'radial', stops } | { kind: 'picture', url } | null. stops: [[color, 0..1]]. Pure. */
export function readLayer(css) {
  const picture = /^url\((["']?)([\s\S]*)\1\)$/.exec(css)
  if (picture) return { kind: 'picture', url: picture[2].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\\(.)/g, '$1') }
  const made = /^(linear|radial)-gradient\(([\s\S]*)\)$/.exec(css)
  if (!made) return null
  const parts = layersOf(made[2]), angle = /^(-?[\d.]+)deg$/.exec(parts[0])?.[1], side = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }[parts[0]]
  const colors = angle !== undefined || side !== undefined || /^(circle|ellipse|at )/.test(parts[0]) ? parts.slice(1) : parts
  const stops = colors.map((stop, k) => { const [, color, at] = /^([\s\S]*?)(?:\s+(-?[\d.]+)%)?$/.exec(stop); return [color, at === undefined ? k / Math.max(1, colors.length - 1) : Math.min(1, Math.max(0, Number(at) / 100))] })
  return { kind: made[1], stops, ...(made[1] === 'linear' && { angle: angle !== undefined ? Number(angle) : side ?? 180 }) }
}
/** A gradient as CSS lays it over a box: the line through its middle at the angle, as long as it takes to reach the corners. */
export function gradientOf(pen, { kind, angle, stops }, w, h) {
  const a = (angle * Math.PI) / 180, long = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)), x = (Math.sin(a) * long) / 2, y = (-Math.cos(a) * long) / 2
  const fill = kind === 'linear' ? pen.createLinearGradient(w / 2 - x, h / 2 - y, w / 2 + x, h / 2 + y) : pen.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
  // (a canvas goes to see-through by way of black where CSS goes by the color beside it)
  const near = (k) => /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec((stops[k - 1] ?? stops[k + 1])?.[0] ?? '')
  stops.forEach(([color, at], k) => { const beside = /^(transparent|rgba\(0, 0, 0, 0\))$/.test(color) && near(k); fill.addColorStop(at, beside ? `rgba(${beside[1]}, ${beside[2]}, ${beside[3]}, 0)` : color) })
  return fill
}

/**
 * el: the element that has the background; w, h: its size in the page's pixels; load(url): → a picture whose pixels may be read, or null
 * → paint(pen), which paints it over 0, 0, w, h, or null where it is one plain color (color is said beside it)
 */
export async function groundOf(el, { w, h, load }) {
  const style = getComputedStyle(el), color = style.backgroundColor, of = (value) => layersOf(value)
  const sizes = of(style.backgroundSize), repeats = of(style.backgroundRepeat), pick = (list, k) => list[k % list.length] ?? ''
  const layers = style.backgroundImage === 'none' ? [] : (await Promise.all(of(style.backgroundImage).map(async (css, k) => {
    const layer = readLayer(css)
    if (layer?.kind !== 'picture') return layer
    const image = await load(layer.url).catch(() => null)
    return image && { ...layer, image, size: pick(sizes, k), tiled: !/no-repeat/.test(pick(repeats, k)) }
  }))).filter(Boolean)
  if (!layers.length) return { color, paint: null }
  return { color, paint(pen) {
    for (const layer of [...layers].reverse()) {
      if (layer.kind !== 'picture') { pen.fillStyle = gradientOf(pen, layer, w, h); pen.fillRect(0, 0, w, h); continue }
      const { image, size, tiled } = layer, own = [image.naturalWidth || image.width, image.naturalHeight || image.height]
      const by = size === 'cover' ? Math.max(w / own[0], h / own[1]) : size === 'contain' ? Math.min(w / own[0], h / own[1]) : parseFloat(size) > 0 && size.includes('px') ? parseFloat(size) / own[0] : 1
      const [iw, ih] = [own[0] * by, own[1] * by]
      if (!tiled) { pen.save(); pen.beginPath(); pen.rect(0, 0, w, h); pen.clip(); pen.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih); pen.restore(); continue }
      if (iw < 2 || ih < 2) continue
      const from = [((w - iw) / 2) % iw - iw, ((h - ih) / 2) % ih - ih]
      for (let y = from[1]; y < h; y += ih) for (let x = from[0]; x < w; x += iw) if (x + iw > 0 && y + ih > 0) pen.drawImage(image, x, y, iw, ih)
    }
  } }
}
