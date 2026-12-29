// An infographic as an editable PowerPoint file (.pptx): one slide the size of the infographic's
// frame, every note drawn as a real PowerPoint shape (docs/infographics-contract.md §7, P2-1).
//   Shapes: p:sp, a preset outline for the plain shapes (rectangle, rounded rectangle, ellipse) and
//     custGeom for everything else (the polygon shapes and a note's own path), so a shape stays a
//     shape in PowerPoint, Keynote, Google Slides and Canva, never a picture of one.
//   Fills: solid (backgroundColor) and gradFill (the engine's fillGradient: linear at its angle, or
//     radial from its center), with the note's opacity.
//   Shadows: one outerShdw from the engine's ELEVATION_LAYERS (PowerPoint keeps one outer shadow per
//     shape: the wide layer, with both layers' strength). Glow: a:glow.
//   Text: real runs in the note's own font family, size, weight (bold from 600), italic, letter
//     spacing, line height and color, each paragraph in its own (textLines); uppercase as PowerPoint's
//     All caps, so the words stay the words the person wrote. Lowercase and capitalize are written as
//     the drawn characters. The words sit where the canvas puts them (the engine's textArea: the
//     shape's calm part, the note's textInset, textOffset), and a long word the canvas shrinks to
//     keep whole is written at that size (the caller measures it: fitted).
//   Scale: a slate larger than PowerPoint's largest slide is drawn smaller, everything on it alike:
//     boxes, words, insets, borders, corners, shadows and glows.
//   Pictures: artwork, icons and the hero as p:pic, the SVG itself (svgBlip) with a PNG fallback, the
//     way PowerPoint 365 saves an SVG; a raster picture as its PNG or JPEG, never stretched: whole inside
//     its note, or cropped to it (imageFit cover), cut to the note's own outline with its border and
//     shadow, as the canvas shows it, and any words on it over it. A photo that could not be had
//     keeps its note, and is said. The same photo on several notes is in the file once.
//   No native chart objects: a bar is a shape, as it is on the slate.
//   Background: the slate's color or gradient as the slide's background; its glows as soft radial
//     shapes behind everything. Paper grain is left out (said in the warnings).
//   Sections: the notes of one section, in a row, become one group, so they move together.
//   Lines: each line between two notes on the path the canvas draws it (curved, elbow or straight,
//     given as SVG path data by the caller: server/common/slate-export-svg.mjs lineGeometry), as an
//     open custGeom shape with its color, width, dash and opacity; its arrowheads as filled
//     triangles (a shape every importer keeps, where a line end's arrow is not); its label as a text
//     box on the canvas's chip. The three are one group, painted where the canvas paints lines: over
//     the frames (a boundary, a lane: the caller's under ids), under every other note.
//
// Everything lives inside infographicPptxBuilder(), which reads nothing from outside itself (no
// imports, no module-level names), like export-pptx.mjs's pptxBuilder: the server may build a file in
// a worker thread from its own source. scripts/infographic-pptx.test.mjs evaluates the source on its
// own and refuses any outside name. Given the same slate and date, the bytes are the same.

export function infographicPptxBuilder() {
  const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  // One canvas unit (a CSS pixel at 1x) in EMU: 914,400 to the inch at 96 to the inch.
  const PX = 9525
  // PowerPoint's slide size limits, in EMU: 1 inch to 56 inches a side.
  const MIN_SIDE = 914400
  const MAX_SIDE = 51206400
  const MAX_TEXT = 300000
  const MAX_SHAPES = 2000
  const MAX_LINES = 3000
  const SVG_BLIP_EXT = '{96DAC541-7B7A-43D3-8B79-37D633B846F1}'
  const SVG_NS = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main'
  // The engine's two-layer shadows (slateboxjs/operations ELEVATION_LAYERS), copied so this builder
  // stays self-contained; scripts/infographic-pptx.test.mjs keeps the copy equal to the engine's.
  const ELEVATION_LAYERS = {
    e0: [],
    e1: [{ dx: 0, dy: 1, blur: 1, opacity: 0.08 }, { dx: 0, dy: 4, blur: 6, opacity: 0.08 }],
    e2: [{ dx: 0, dy: 2, blur: 2, opacity: 0.08 }, { dx: 0, dy: 8, blur: 12, opacity: 0.1 }],
    e3: [{ dx: 0, dy: 3, blur: 3, opacity: 0.1 }, { dx: 0, dy: 14, blur: 20, opacity: 0.12 }],
    e4: [{ dx: 0, dy: 4, blur: 4, opacity: 0.12 }, { dx: 0, dy: 22, blur: 32, opacity: 0.14 }],
  }
  // The polygon shapes, as shares of the note's box (server/common/slate-export-svg.mjs POLYGONS).
  const POLYGONS = {
    star: [[0.5, 0], [0.618, 0.382], [1, 0.382], [0.691, 0.618], [0.809, 1], [0.5, 0.764], [0.191, 1], [0.309, 0.618], [0, 0.382], [0.382, 0.382]],
    triangle: [[0.5, 0], [1, 1], [0, 1]],
    pentagon: [[0.5, 0], [0.976, 0.381], [0.794, 1], [0.206, 1], [0.024, 0.381]],
    hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
    octagon: [[0.293, 0], [0.707, 0], [1, 0.293], [1, 0.707], [0.707, 1], [0.293, 1], [0, 0.707], [0, 0.293]],
    trapezium: [[0.2, 0], [0.8, 0], [1, 1], [0, 1]],
    parallelogram: [[0.2, 0], [1, 0], [0.8, 1], [0, 1]],
    rarrow: [[0, 0.25], [0.7, 0.25], [0.7, 0], [1, 0.5], [0.7, 1], [0.7, 0.75], [0, 0.75]],
    larrow: [[1, 0.25], [0.3, 0.25], [0.3, 0], [0, 0.5], [0.3, 1], [0.3, 0.75], [1, 0.75]],
    diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  }
  // The engine's rounded rectangle corner, in canvas units (ShapeRegistry ROUNDED_RECT_RADIUS).
  const ROUNDED_RADIUS = 10
  // The engine's text padding inside a note (Node.ts: 12 across, 10 down, split per side).
  const PAD_X = 6
  const PAD_Y = 5
  const DEFAULTS = { fontSize: 14, fontFamily: 'Arial', fontColor: '#000000', borderColor: '#cccccc', borderWidth: 1, backgroundColor: '#f0f0f0' }

  // eslint-disable-next-line no-control-regex
  const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
  const xmlText = (value, max = MAX_TEXT) =>
    String(value ?? '')
      .slice(0, max)
      .replace(/[\u000B\u000C]/g, ' ')
      .replace(FORBIDDEN, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
  const encoder = new TextEncoder()
  const utf8 = (text) => encoder.encode(text)
  const int = (n) => Math.round(Number(n) || 0)
  const emu = (px) => int(px * PX)
  const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback)
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

  // ---- colors ---------------------------------------------------------------------------------

  const NAMED = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', navy: '000080', teal: '008080', silver: 'C0C0C0', maroon: '800000', olive: '808000', lime: '00FF00', aqua: '00FFFF', cyan: '00FFFF', fuchsia: 'FF00FF', magenta: 'FF00FF', pink: 'FFC0CB', brown: 'A52A2A' }
  const hex2 = (n) => clamp(int(n), 0, 255).toString(16).padStart(2, '0').toUpperCase()
  function hslToRgb(h, s, l) {
    const a = s * Math.min(l, 1 - l)
    const f = (n) => {
      const k = (n + h / 30) % 12
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    }
    return [f(0) * 255, f(8) * 255, f(4) * 255]
  }
  /** A CSS color as { hex: 'RRGGBB', alpha: 0..1 }, or null for none, transparent or a color it cannot read. */
  function colorOf(raw) {
    const value = String(raw ?? '').trim().toLowerCase()
    if (!value || value === 'none' || value === 'transparent') return null
    let m = value.match(/^#([0-9a-f]{3,8})$/)
    if (m) {
      const h = m[1]
      if (h.length === 3 || h.length === 4) {
        const [r, g, b, a] = h.split('').map((c) => parseInt(c + c, 16))
        return { hex: hex2(r) + hex2(g) + hex2(b), alpha: h.length === 4 ? a / 255 : 1 }
      }
      if (h.length === 6 || h.length === 8) return { hex: h.slice(0, 6).toUpperCase(), alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 }
      return null
    }
    m = value.match(/^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)$/)
    if (m) {
      const channel = (v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v))
      const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
      return { hex: hex2(channel(m[1])) + hex2(channel(m[2])) + hex2(channel(m[3])), alpha: clamp(alpha, 0, 1) }
    }
    m = value.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)$/)
    if (m) {
      const [r, g, b] = hslToRgb(parseFloat(m[1]) % 360, parseFloat(m[2]) / 100, parseFloat(m[3]) / 100)
      const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
      return { hex: hex2(r) + hex2(g) + hex2(b), alpha: clamp(alpha, 0, 1) }
    }
    if (NAMED[value]) return { hex: NAMED[value], alpha: 1 }
    return null
  }
  const srgb = (color, extraAlpha = 1) => {
    const alpha = clamp((color.alpha ?? 1) * extraAlpha, 0, 1)
    return alpha >= 0.999 ? `<a:srgbClr val="${color.hex}"/>` : `<a:srgbClr val="${color.hex}"><a:alpha val="${int(alpha * 100000)}"/></a:srgbClr>`
  }

  // ---- fills ----------------------------------------------------------------------------------

  /**
   * An older fill as text ("a-b", "90-a-b:20-c") taken apart: the engine's own olderFill (slateboxjs/operations), copied so
   * this builder stays self-contained; scripts/older-fills.test.mjs keeps the copy equal to the engine's.
   */
  function olderFill(fill) {
    const short = fill.length < 99
    let colors = (short ? fill.split(/-(?![^()]*\))/) : fill.split('-')).filter(Boolean)
    const turn = colors.length > 1 && /^\s*\d+(\.\d+)?\s*$/.test(colors[0]) ? Number(colors.shift()) : 0
    if (!short) colors = colors.slice(0, 1)
    const last = colors.length - 1
    const places = colors.map((color) => /:(\d+(?:\.\d+)?)\s*$/.exec(color)?.[1])
    const at = places.map((place, i) => (place ? Math.min(1, Number(place) / 100) : i === last && i ? 1 : i ? NaN : 0))
    const stops = colors.map((color, i) => {
      if (i) {
        let next = i
        while (!(at[next] >= 0)) next++
        at[i] = Math.max(at[i - 1], Math.min(1, at[i - 1] + (at[next] - at[i - 1]) / (next - i + 1)))
      }
      return { offset: at[i], color: places[i] ? color.slice(0, color.lastIndexOf(':')) : color }
    })
    return { angle: (360 - (turn % 360)) % 360, stops }
  }

  /** The engine's NoteGradient (or an older fill's) as { type, angle, center, stops }, or null. */
  function gradientOf(o) {
    const g = o.fillGradient
    if (g && typeof g === 'object' && Array.isArray(g.stops) && g.stops.length >= 2) {
      const stops = g.stops
        .map((stop) => ({ offset: clamp(num(stop?.offset, 0), 0, 1), color: colorOf(stop?.color), opacity: clamp(num(stop?.opacity, 1), 0, 1) }))
        .filter((stop) => stop.color)
      if (stops.length >= 2)
        return { type: g.type === 'radial' ? 'radial' : 'linear', angle: num(g.angle, 90), center: { x: clamp(num(g.center?.x, 0.5), 0, 1), y: clamp(num(g.center?.y, 0.5), 0, 1) }, stops }
    }
    const older = olderFill(typeof o.backgroundColor === 'string' ? o.backgroundColor : '')
    const stops = older.stops.map((stop) => ({ offset: stop.offset, color: colorOf(stop.color), opacity: 1 })).filter((stop) => stop.color)
    return stops.length >= 2 ? { type: 'linear', angle: older.angle, center: { x: 0.5, y: 0.5 }, stops } : null
  }
  function gradFill(gradient, extraAlpha = 1) {
    const stops = gradient.stops.map((stop) => `<a:gs pos="${int(stop.offset * 100000)}">${srgb(stop.color, stop.opacity * extraAlpha)}</a:gs>`).join('')
    if (gradient.type === 'radial') {
      const { x, y } = gradient.center
      return `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst><a:path path="circle"><a:fillToRect l="${int(x * 100000)}" t="${int(y * 100000)}" r="${int((1 - x) * 100000)}" b="${int((1 - y) * 100000)}"/></a:path></a:gradFill>`
    }
    // The engine's angle runs clockwise from left-to-right (90 = top to bottom), as PowerPoint's does.
    const angle = ((int(gradient.angle) % 360) + 360) % 360
    return `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst><a:lin ang="${angle * 60000}" scaled="0"/></a:gradFill>`
  }
  function fillOf(o) {
    const alpha = clamp(num(o.opacity, 1), 0, 1)
    const gradient = gradientOf(o)
    if (gradient) return gradFill(gradient, alpha)
    // (an older fill may be one color with an angle: "90-#fff")
    const color = colorOf(olderFill(String(o.backgroundColor ?? DEFAULTS.backgroundColor)).stops[0]?.color)
    return color ? `<a:solidFill>${srgb(color, alpha)}</a:solidFill>` : '<a:noFill/>'
  }
  function lineOf(o, fit = 1) {
    const width = num(o.borderWidth, DEFAULTS.borderWidth)
    const color = colorOf(o.borderColor ?? DEFAULTS.borderColor)
    if (!(width > 0) || !color) return '<a:ln><a:noFill/></a:ln>'
    const opacity = clamp(num(o.borderOpacity, 1), 0, 1) * clamp(num(o.opacity, 1), 0, 1)
    const style = String(o.borderStyle || '')
    const dash = style === 'dashed' || style === '-' || style === '--' ? 'dash' : style === 'dotted' || style === '.' ? 'sysDot' : style === '--.' || style === '-.' ? 'dashDot' : null
    return `<a:ln w="${Math.max(1, emu(width * fit))}"><a:solidFill>${srgb(color, opacity)}</a:solidFill>${dash ? `<a:prstDash val="${dash}"/>` : ''}</a:ln>`
  }
  function effectsOf(o, fit = 1) {
    const parts = []
    const glow = o.glow && typeof o.glow === 'object' ? o.glow : null
    const glowColor = glow ? colorOf(glow.color) : null
    if (glowColor) parts.push(`<a:glow rad="${emu(clamp(num(glow.radius, 8), 1, 60) * fit)}">${srgb(glowColor, clamp(num(glow.opacity, 0.5), 0, 1))}</a:glow>`)
    const layers = ELEVATION_LAYERS[o.elevation] || []
    if (layers.length) {
      // One outer shadow: the wide layer's offset and blur, as strong as both layers together.
      const wide = layers[layers.length - 1]
      const strength = clamp(layers.reduce((sum, layer) => sum + layer.opacity, 0), 0, 1)
      const shadow = colorOf(o.shadowColor || '#0b1220') || { hex: '0B1220', alpha: 1 }
      const dist = Math.hypot(wide.dx, wide.dy)
      const dir = dist ? ((int((Math.atan2(wide.dy, wide.dx) * 180) / Math.PI) % 360) + 360) % 360 : 90
      parts.push(`<a:outerShdw blurRad="${emu(wide.blur * fit)}" dist="${emu(dist * fit)}" dir="${dir * 60000}" algn="t" rotWithShape="0">${srgb(shadow, strength)}</a:outerShdw>`)
    }
    // A sticky note's post-it shadow (server/infographics/export.mjs hands the note over as its outline), as the canvas draws it: 4 below, soft for 2, black at half strength.
    else if (o.stickyShadow) parts.push(`<a:outerShdw blurRad="${emu(4)}" dist="${emu(4)}" dir="5400000" algn="t" rotWithShape="0">${srgb({ hex: '000000', alpha: 1 }, 0.5)}</a:outerShdw>`)
    return parts.length ? `<a:effectLst>${parts.join('')}</a:effectLst>` : ''
  }

  // ---- geometry -------------------------------------------------------------------------------

  // An SVG path's commands as absolute segments: M, L, C, Z (Q, S, T, H, V and A become L or C).
  function pathSegments(d) {
    const tokens = String(d || '').match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []
    const out = []
    let i = 0
    let cmd = null
    let x = 0
    let y = 0
    let sx = 0
    let sy = 0
    let lastC = null
    let lastQ = null
    const isCmd = (t) => /^[A-Za-z]$/.test(t)
    const next = () => Number(tokens[i++])
    const has = (n) => i + n <= tokens.length && tokens.slice(i, i + n).every((t) => !isCmd(t))
    while (i < tokens.length) {
      if (isCmd(tokens[i])) cmd = tokens[i++]
      if (!cmd) return []
      const rel = cmd === cmd.toLowerCase()
      const C = cmd.toUpperCase()
      if (C === 'Z') {
        out.push({ c: 'Z' })
        x = sx
        y = sy
        lastC = lastQ = null
        cmd = null
        continue
      }
      const n = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C]
      if (!n || !has(n)) return out
      const v = Array.from({ length: n }, next)
      const ax = (k) => (rel ? x + v[k] : v[k])
      const ay = (k) => (rel ? y + v[k] : v[k])
      if (C === 'M') {
        x = ax(0); y = ay(1); sx = x; sy = y
        out.push({ c: 'M', p: [x, y] })
        cmd = rel ? 'l' : 'L'
        lastC = lastQ = null
      } else if (C === 'L' || C === 'H' || C === 'V') {
        if (C === 'L') { x = ax(0); y = ay(1) } else if (C === 'H') x = rel ? x + v[0] : v[0]
        else y = rel ? y + v[0] : v[0]
        out.push({ c: 'L', p: [x, y] })
        lastC = lastQ = null
      } else if (C === 'C' || C === 'S') {
        let c1
        let c2
        let end
        if (C === 'C') { c1 = [ax(0), ay(1)]; c2 = [ax(2), ay(3)]; end = [ax(4), ay(5)] } else {
          c1 = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y]
          c2 = [ax(0), ay(1)]
          end = [ax(2), ay(3)]
        }
        out.push({ c: 'C', p: [...c1, ...c2, ...end] })
        lastC = c2
        lastQ = null
        ;[x, y] = end
      } else if (C === 'Q' || C === 'T') {
        let q
        let end
        if (C === 'Q') { q = [ax(0), ay(1)]; end = [ax(2), ay(3)] } else {
          q = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y]
          end = [ax(0), ay(1)]
        }
        out.push({ c: 'C', p: [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y), end[0] + (2 / 3) * (q[0] - end[0]), end[1] + (2 / 3) * (q[1] - end[1]), ...end] })
        lastQ = q
        lastC = null
        ;[x, y] = end
      } else if (C === 'A') {
        const end = [ax(5), ay(6)]
        for (const seg of arcToCubics(x, y, v[0], v[1], v[2], v[3], v[4], end[0], end[1])) out.push(seg)
        ;[x, y] = end
        lastC = lastQ = null
      }
    }
    return out
  }
  // An elliptical arc as cubic Béziers (the SVG implementation notes' center parameterization).
  function arcToCubics(x1, y1, rx, ry, angle, large, sweep, x2, y2) {
    if (x1 === x2 && y1 === y2) return []
    rx = Math.abs(rx)
    ry = Math.abs(ry)
    if (!rx || !ry) return [{ c: 'L', p: [x2, y2] }]
    const phi = (angle * Math.PI) / 180
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const dx = (x1 - x2) / 2
    const dy = (y1 - y2) / 2
    const px = cos * dx + sin * dy
    const py = -sin * dx + cos * dy
    const lambda = (px * px) / (rx * rx) + (py * py) / (ry * ry)
    if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda) }
    const sign = Number(large) === Number(sweep) ? -1 : 1
    const sq = Math.max(0, (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px))
    const coef = sign * Math.sqrt(sq)
    const cxp = (coef * rx * py) / ry
    const cyp = (-coef * ry * px) / rx
    const cx = cos * cxp - sin * cyp + (x1 + x2) / 2
    const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
    const vec = (ux, uy, vx, vy) => {
      const dot = ux * vx + uy * vy
      const len = Math.hypot(ux, uy) * Math.hypot(vx, vy)
      const a = Math.acos(clamp(dot / len, -1, 1))
      return ux * vy - uy * vx < 0 ? -a : a
    }
    const t1 = vec(1, 0, (px - cxp) / rx, (py - cyp) / ry)
    let dt = vec((px - cxp) / rx, (py - cyp) / ry, (-px - cxp) / rx, (-py - cyp) / ry)
    if (!Number(sweep) && dt > 0) dt -= 2 * Math.PI
    if (Number(sweep) && dt < 0) dt += 2 * Math.PI
    const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)))
    const step = dt / parts
    const k = (4 / 3) * Math.tan(step / 4)
    const at = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]
    const d = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos]
    const out = []
    for (let n = 0; n < parts; n += 1) {
      const a = t1 + n * step
      const b = a + step
      const [ax, ay] = at(a)
      const [bx, by] = at(b)
      const [dax, day] = d(a)
      const [dbx, dby] = d(b)
      out.push({ c: 'C', p: [ax + k * dax, ay + k * day, bx - k * dbx, by - k * dby, bx, by] })
    }
    return out
  }
  /** custGeom for segments drawn into a w x h box (EMU): the path's own bounds are stretched to the box, as the engine stretches it. */
  // The curve's own bounds (a cubic's control points may lie outside it), as the engine fits a path to its note.
  function curveBounds(segments) {
    const xs = []
    const ys = []
    let at = null
    const cubicExtrema = (p0, p1, p2, p3) => {
      const a = -p0 + 3 * p1 - 3 * p2 + p3
      const b = 2 * (p0 - 2 * p1 + p2)
      const c = p1 - p0
      const ts = []
      if (Math.abs(a) < 1e-12) {
        if (Math.abs(b) > 1e-12) ts.push(-c / b)
      } else {
        const disc = b * b - 4 * a * c
        if (disc >= 0) ts.push((-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a))
      }
      return ts.filter((t) => t > 0 && t < 1).map((t) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3)
    }
    for (const seg of segments) {
      if (seg.c === 'M' || seg.c === 'L') {
        at = [seg.p[0], seg.p[1]]
        xs.push(at[0])
        ys.push(at[1])
      } else if (seg.c === 'C') {
        const [x1, y1, x2, y2, x, y] = seg.p
        if (at) {
          xs.push(...cubicExtrema(at[0], x1, x2, x))
          ys.push(...cubicExtrema(at[1], y1, y2, y))
        }
        at = [x, y]
        xs.push(x)
        ys.push(y)
      }
    }
    if (!xs.length) return null
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  function custGeom(segments, w, h, bounds = null, { open = false } = {}) {
    const box = bounds || curveBounds(segments)
    if (!box) return null
    const minX = box.x
    const minY = box.y
    const spanX = box.w || 1
    const spanY = box.h || 1
    const pt = (x, y) => `<a:pt x="${int(((x - minX) / spanX) * w)}" y="${int(((y - minY) / spanY) * h)}"/>`
    const body = segments.map((seg) => {
      if (seg.c === 'M') return `<a:moveTo>${pt(seg.p[0], seg.p[1])}</a:moveTo>`
      if (seg.c === 'L') return `<a:lnTo>${pt(seg.p[0], seg.p[1])}</a:lnTo>`
      if (seg.c === 'C') return `<a:cubicBezTo>${pt(seg.p[0], seg.p[1])}${pt(seg.p[2], seg.p[3])}${pt(seg.p[4], seg.p[5])}</a:cubicBezTo>`
      return '<a:close/>'
    }).join('')
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${int(w)}" h="${int(h)}"${open ? ' fill="none"' : ''}>${body}</a:path></a:pathLst></a:custGeom>`
  }
  /** A rounded rectangle's corner radius in canvas units, or 0. */
  const radiusOf = (name) => (name === 'stickynote' ? 3 : name === 'roundedrectangle' ? ROUNDED_RADIUS : 0)
  const outlineName = (o) => String(o.vectorPath || o.shape || 'rectangle').trim()
  /** An ellipse in a w x h box as four curves. */
  function ellipseSegments(cx, cy, rx, ry) {
    const k = 0.5522847498
    return [
      { c: 'M', p: [cx + rx, cy] },
      { c: 'C', p: [cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry] },
      { c: 'C', p: [cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy] },
      { c: 'C', p: [cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry] },
      { c: 'C', p: [cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy] },
      { c: 'Z' },
    ]
  }
  /** The note's outline: { xml, kind } where kind is preset, polygon, path or box (an unknown named shape, drawn as its box). w and h in EMU, already scaled by fit. */
  function geometryOf(o, w, h, fit = 1) {
    const raw = outlineName(o)
    const name = raw.toLowerCase()
    if (/^m/i.test(raw)) {
      const xml = custGeom(pathSegments(raw), w, h)
      if (xml) return { xml, kind: 'path' }
    }
    // A circle on a note that is not square stays round, in the middle, as the canvas draws it.
    if (name === 'circle' && Math.abs(w - h) > 0.01 * Math.min(w, h)) {
      const r = Math.min(w, h) / 2
      return { xml: custGeom(ellipseSegments(w / 2, h / 2, r, r), w, h, { x: 0, y: 0, w, h }), kind: 'path' }
    }
    if (name === 'ellipse' || name === 'circle') return { xml: '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>', kind: 'preset' }
    if (name === 'roundedrectangle' || name === 'stickynote') {
      const adj = clamp(int(((radiusOf(name) * PX * fit) / Math.max(1, Math.min(w, h))) * 100000), 0, 50000)
      return { xml: `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom>`, kind: 'preset' }
    }
    if (POLYGONS[name]) {
      const pts = POLYGONS[name]
      const segments = [{ c: 'M', p: pts[0] }, ...pts.slice(1).map((p) => ({ c: 'L', p })), { c: 'Z' }]
      // Polygons are drawn on their unit box, so one that does not touch an edge keeps its place.
      return { xml: custGeom(segments, w, h, { x: 0, y: 0, w: 1, h: 1 }), kind: 'polygon' }
    }
    return { xml: '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', kind: name === 'rectangle' || name === 'rect' || name === 'square' ? 'preset' : 'box' }
  }

  /** The note's outline as closed polygons in a w x h box (any unit), curves as short straight steps. radius: a rounded corner in that unit. */
  function outlinePolygons(o, w, h, radius) {
    const raw = outlineName(o)
    const name = raw.toLowerCase()
    let segments = null
    let box = { x: 0, y: 0, w, h }
    if (/^m/i.test(raw)) {
      segments = pathSegments(raw)
      box = curveBounds(segments)
    }
    if (!segments || !box) {
      box = { x: 0, y: 0, w, h }
      if (name === 'circle') segments = ellipseSegments(w / 2, h / 2, Math.min(w, h) / 2, Math.min(w, h) / 2)
      else if (name === 'ellipse') segments = ellipseSegments(w / 2, h / 2, w / 2, h / 2)
      else if (POLYGONS[name]) segments = [...POLYGONS[name].map(([x, y], i) => ({ c: i ? 'L' : 'M', p: [x * w, y * h] })), { c: 'Z' }]
      else {
        const r = Math.min(radiusOf(name) ? radius : 0, w / 2, h / 2)
        const k = r * (1 - 0.5522847498)
        segments = r
          ? [{ c: 'M', p: [r, 0] }, { c: 'L', p: [w - r, 0] }, { c: 'C', p: [w - k, 0, w, k, w, r] }, { c: 'L', p: [w, h - r] }, { c: 'C', p: [w, h - k, w - k, h, w - r, h] }, { c: 'L', p: [r, h] }, { c: 'C', p: [k, h, 0, h - k, 0, h - r] }, { c: 'L', p: [0, r] }, { c: 'C', p: [0, k, k, 0, r, 0] }, { c: 'Z' }]
          : [{ c: 'M', p: [0, 0] }, { c: 'L', p: [w, 0] }, { c: 'L', p: [w, h] }, { c: 'L', p: [0, h] }, { c: 'Z' }]
      }
    }
    const at = (x, y) => [((x - box.x) / (box.w || 1)) * w, ((y - box.y) / (box.h || 1)) * h]
    const polygons = []
    let now = null
    for (const seg of segments) {
      if (seg.c === 'M') polygons.push((now = [at(seg.p[0], seg.p[1])]))
      else if (seg.c === 'L' && now) now.push(at(seg.p[0], seg.p[1]))
      else if (seg.c === 'C' && now) {
        const p0 = now[now.length - 1]
        const [p1, p2, p3] = [at(seg.p[0], seg.p[1]), at(seg.p[2], seg.p[3]), at(seg.p[4], seg.p[5])]
        for (let i = 1; i <= 16; i += 1) {
          const t = i / 16
          const u = 1 - t
          now.push([0, 1].map((k) => u ** 3 * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t ** 3 * p3[k]))
        }
      }
    }
    return polygons.filter((points) => points.length > 2)
  }
  /** One polygon cut to an upright box (Sutherland-Hodgman). */
  function cutToBox(points, { x, y, w, h }) {
    let out = points
    for (const [axis, limit, sign] of [[0, x, 1], [0, x + w, -1], [1, y, 1], [1, y + h, -1]]) {
      const input = out
      out = []
      input.forEach((point, i) => {
        const before = input[(i + input.length - 1) % input.length]
        const inside = (p) => (p[axis] - limit) * sign >= 0
        if (inside(point) !== inside(before)) {
          const t = (limit - before[axis]) / (point[axis] - before[axis])
          out.push([0, 1].map((k) => before[k] + t * (point[k] - before[k])))
        }
        if (inside(point)) out.push(point)
      })
    }
    return out
  }
  /** The part of a w x h note's outline that lies on a photo smaller than it, as the photo's own outline (box: the photo's place on the note, EMU). */
  function photoOutline(o, { w, h }, box, fit) {
    const plain = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
    const cut = outlinePolygons(o, w, h, ROUNDED_RADIUS * PX * fit).map((points) => cutToBox(points, box)).filter((points) => points.length > 2)
    const area = (points) => Math.abs(points.reduce((sum, [x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; return sum + x * ny - nx * y }, 0) / 2)
    if (!cut.length || (cut.length === 1 && area(cut[0]) > 0.9995 * box.w * box.h)) return plain
    const segments = cut.flatMap((points) => [...points.map((p, i) => ({ c: i ? 'L' : 'M', p })), { c: 'Z' }])
    return custGeom(segments, box.w, box.h, box) || plain
  }

  // ---- text -----------------------------------------------------------------------------------

  // Notes whose link badge sits in the top right corner: the words keep clear of it (the engine's cornerBadged).
  const CORNER_SHAPES = ['rectangle', 'rect', 'square', 'roundedrectangle', 'stickynote']
  /**
   * Where the canvas puts a note's words (the engine's textArea, placeArea and centerText), in canvas units, as the text
   * insets of its PowerPoint shape: { left, right, top, bottom, wrap (the width the canvas wraps at), room (the width
   * PowerPoint has), area: { w, h } (what the words must fit) }. textBox: a custom outline's calm area, measured by the
   * caller when the note keeps none.
   */
  function textPlaceOf(o, textBox = null) {
    const { w: W, h: H } = boxOf(o)
    const path = String(o.vectorPath || '').trim()
    const shape = String(o.shape && o.shape !== 'custom' ? o.shape : /^m/i.test(path) ? 'custom' : path || 'rectangle').toLowerCase()
    const custom = shape === 'custom' && (o.fillRule === 'evenodd' || o.fillRule === 'nonzero' || o.textBox !== undefined || Boolean(o.shapeRef))
    const t = o.textInset && typeof o.textInset === 'object' ? o.textInset : {}
    const side = (v) => clamp(num(v, 0), 0, 0.45)
    const [il, ir, it, ib] = [side(t.left), side(t.right), side(t.top), side(t.bottom)]
    const narrowed = (a) => ({ x: a.x + a.w * il, y: a.y + a.h * it, w: a.w * (1 - il - ir), h: a.h * (1 - it - ib) })
    let area
    let place
    if (custom) {
      const given = o.textBox || textBox
      const b = given && [given.x, given.y, given.w, given.h].every((v) => typeof v === 'number' && Number.isFinite(v)) ? given : { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
      area = narrowed({ x: b.x * W, y: b.y * H, w: b.w * W, h: b.h * H })
      place = area
    } else {
      const share = shape.includes('diamond') ? 0.6 : shape.includes('triangle') ? 0.55 : shape.includes('star') ? 0.5 : shape.includes('ellipse') || shape.includes('circle') ? 0.82 : 1
      const badge = o.link?.show && o.link.data && !o.svgContent && W >= 140 && (CORNER_SHAPES.includes(shape) || /^m\s*[\d.]+[\s,]+0\s*h\s*[\d.]+/i.test(path)) ? 28 : 0
      area = narrowed({ x: (W * (1 - share)) / 2 + badge, y: (H * (1 - share)) / 2, w: W * share - 2 * badge, h: H * share })
      place = narrowed({ x: 0, y: 0, w: W, h: H })
    }
    const wrap = Math.max(24, area.w - 14)
    // A v1 note's textOffset is a measurement (it has a width or height), never a nudge.
    const nudge = o.textOffset && typeof o.textOffset === 'object' && o.textOffset.width === undefined && o.textOffset.height === undefined ? o.textOffset : {}
    const dx = num(nudge.x, 0)
    const dy = num(nudge.y, 0)
    // PowerPoint's words may take two units more than the canvas's: its letters are not measured the same.
    const slack = 2
    let left
    let right
    if (o.textXAlign === 'left') {
      left = place.x + PAD_Y + dx
      right = W - left - wrap - slack
    } else if (o.textXAlign === 'right') {
      right = W - (place.x + place.w - PAD_Y + dx)
      left = W - right - wrap - slack
    } else {
      const center = place.x + place.w / 2 + dx
      left = center - (wrap + slack) / 2
      right = W - center - (wrap + slack) / 2
      if (right < 0) { left -= right; right = 0 } else if (left < 0) { right -= left; left = 0 }
    }
    let top = PAD_Y
    let bottom = PAD_Y
    if (o.textYAlign === 'top') top = place.y + PAD_Y + dy
    else if (o.textYAlign === 'bottom') bottom = H - (place.y + place.h - PAD_Y + dy)
    else {
      const off = 2 * (place.y + place.h / 2 + dy) - H
      if (off > 0) top += off
      else bottom -= off
    }
    // A preset outline keeps words inside its own text rectangle already; a path's is its whole box.
    const outline = /^m/i.test(outlineName(o)) ? '' : outlineName(o).toLowerCase()
    const round = outline === 'ellipse' || (outline === 'circle' && Math.abs(W - H) <= 0.01 * Math.min(W, H))
    const ownX = round ? W * 0.146447 : Math.min(radiusOf(outline), W / 2, H / 2) * 0.292893
    const ownY = round ? H * 0.146447 : Math.min(radiusOf(outline), W / 2, H / 2) * 0.292893
    const keep = (v, own, size) => clamp(v - own, 0, size * 0.9)
    const out = { left: keep(left, ownX, W), right: keep(right, ownX, W), top: keep(top, ownY, H), bottom: keep(bottom, ownY, H) }
    return { ...out, wrap, room: Math.max(1, W - 2 * ownX - out.left - out.right), area: { w: area.w, h: area.h } }
  }

  const plainFamily = (family) => String(family || DEFAULTS.fontFamily).split(',')[0].trim().replace(/^['"]|['"]$/g, '') || DEFAULTS.fontFamily
  function weightOf(o) {
    if (o.fontWeight === 'bold') return 700
    if (o.fontWeight === 'normal' || o.fontWeight === undefined || o.fontWeight === null) return 400
    return clamp(num(o.fontWeight, 400), 100, 900)
  }
  // What the words look like drawn: lowercase and capitalize are written out; uppercase stays the
  // person's words with PowerPoint's All caps on.
  function drawnText(text, transform) {
    if (transform === 'lowercase') return text.toLowerCase()
    if (transform === 'capitalize') return text.replace(/(^|[\s\-–—/(“"'])(\p{L})/gu, (m, lead, ch) => lead + ch.toUpperCase())
    return text
  }
  // The language a line of words is marked with, by its script, so a program that lacks the font picks one that
  // has the letters; and whether its first letter runs right to left (Arabic, Hebrew), for typing in it.
  const SCRIPTS = [
    [/[\u3040-\u30ff\uff66-\uff9d]/, 'ja-JP'], [/[\uac00-\ud7af\u1100-\u11ff]/, 'ko-KR'], [/[\u3400-\u9fff\uf900-\ufaff]/, 'zh-CN'],
    [/[\u0590-\u05ff]/, 'he-IL'], [/[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufefc]/, 'ar-SA'], [/[\u0900-\u097f]/, 'hi-IN'], [/[\u0e00-\u0e7f]/, 'th-TH'],
  ]
  const FIRST_LETTER = /\p{L}/u
  const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
  function scriptOf(words) {
    const found = SCRIPTS.find(([letters]) => letters.test(words))
    return { lang: found ? found[1] : 'en-US', rtl: RIGHT_TO_LEFT.test(FIRST_LETTER.exec(words)?.[0] ?? '') }
  }
  /** The note's words: insets, and one paragraph a line, each in its own size, color and weight. scale: how much the canvas shrinks them. */
  function textBodyOf(o, { fit = 1, scale = 1, textBox = null } = {}) {
    const words = String(o.text ?? '').replace(/\r\n?/g, '\n')
    const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[o.textYAlign] || 'ctr'
    const algn = { left: 'l', center: 'ctr', middle: 'ctr', right: 'r', justify: 'just' }[o.textXAlign] || 'ctr'
    const place = textPlaceOf(o, textBox)
    const bodyPr = `<a:bodyPr wrap="square" lIns="${emu(place.left * fit)}" tIns="${emu(place.top * fit)}" rIns="${emu(place.right * fit)}" bIns="${emu(place.bottom * fit)}" anchor="${anchor}" rtlCol="0"><a:noAutofit/></a:bodyPr>`
    if (!words.trim()) return `<p:txBody>${bodyPr}<a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>`
    // A note's opacity is its shape's (the engine draws the text of an opacity-0 text box in full): the words follow
    // textOpacity only, so the compiler's transparent text boxes keep their text.
    const textAlpha = clamp(num(o.textOpacity, 1), 0, 1)
    const family = xmlText(plainFamily(o.fontFamily), 64)
    const spacing = num(o.letterSpacing, 0)
    const transform = o.textTransform
    const cap = transform === 'uppercase' ? ' cap="all"' : ''
    const italic = o.fontStyle === 'italic' ? ' i="1"' : ''
    const noteSize = clamp(num(o.fontSize, DEFAULTS.fontSize), 1, 4000)
    const noteColor = colorOf(o.fontColor ?? o.foregroundColor ?? DEFAULTS.fontColor) || { hex: '000000', alpha: 1 }
    const noteWeight = weightOf(o)
    const own = Array.isArray(o.textLines) ? o.textLines : []
    const shrunk = fit * clamp(num(scale, 1), 0.05, 1)
    // The run a paragraph is written in: the note's, or what the paragraph itself says.
    const lookOf = (i) => {
      const style = own[i] && typeof own[i] === 'object' ? own[i] : {}
      const size = (num(style.fontSize, 0) > 0 ? clamp(num(style.fontSize, 0), 1, 4000) : noteSize) * shrunk * 0.75 * 100
      const weight = style.weight ? (style.weight === 'bold' ? 700 : 400) : noteWeight
      const color = (style.color && colorOf(style.color)) || noteColor
      return { sz: clamp(int(size), 100, 400000), spc: spacing ? ` spc="${clamp(int(spacing * size), -400000, 400000)}"` : '', bold: weight >= 600 ? 1 : 0, color }
    }
    const lineHeight = num(o.lineHeight, 0)
    const lnSpc = lineHeight ? `<a:lnSpc><a:spcPct val="${clamp(int((lineHeight / 1.2) * 100000), 50000, 400000)}"/></a:lnSpc>` : ''
    const paragraphs = drawnText(words.slice(0, MAX_TEXT), transform).split('\n')
    const body = paragraphs.map((line, i) => {
      const { lang, rtl } = scriptOf(line)
      const { sz, spc, bold, color } = lookOf(i)
      const run = line ? `<a:r><a:rPr lang="${lang}" sz="${sz}" b="${bold}"${italic}${cap}${spc} dirty="0"><a:solidFill>${srgb(color, textAlpha)}</a:solidFill><a:latin typeface="${family}"/><a:ea typeface="${family}"/><a:cs typeface="${family}"/></a:rPr><a:t>${xmlText(line)}</a:t></a:r>` : ''
      return `<a:p><a:pPr algn="${algn}"${rtl ? ' rtl="1"' : ''}>${lnSpc}</a:pPr>${run}<a:endParaRPr lang="${lang}" sz="${sz}"/></a:p>`
    }).join('')
    return `<p:txBody>${bodyPr}<a:lstStyle/>${body}</p:txBody>`
  }

  // ---- zip (stored entries) -------------------------------------------------------------------

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    return table
  })()
  function crc32(bytes) {
    let c = 0xffffffff
    for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  function dosTime(date) {
    const d = date instanceof Date && !Number.isNaN(+date) ? date : new Date(Date.UTC(2026, 0, 1))
    const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2)
    const day = ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()
    return { time, day }
  }
  function* zip(files, date) {
    const { time, day } = dosTime(date)
    const locals = []
    const centrals = []
    let offset = 0
    for (const file of files) {
      yield
      const name = utf8(file.name)
      const data = file.data
      const crc = crc32(data)
      const local = new Uint8Array(30 + name.length)
      const lv = new DataView(local.buffer)
      lv.setUint32(0, 0x04034b50, true)
      lv.setUint16(4, 20, true)
      lv.setUint16(6, 0x0800, true)
      lv.setUint16(8, 0, true)
      lv.setUint16(10, time, true)
      lv.setUint16(12, day, true)
      lv.setUint32(14, crc, true)
      lv.setUint32(18, data.length, true)
      lv.setUint32(22, data.length, true)
      lv.setUint16(26, name.length, true)
      local.set(name, 30)
      const central = new Uint8Array(46 + name.length)
      const cv = new DataView(central.buffer)
      cv.setUint32(0, 0x02014b50, true)
      cv.setUint16(4, 20, true)
      cv.setUint16(6, 20, true)
      cv.setUint16(8, 0x0800, true)
      cv.setUint16(10, 0, true)
      cv.setUint16(12, time, true)
      cv.setUint16(14, day, true)
      cv.setUint32(16, crc, true)
      cv.setUint32(20, data.length, true)
      cv.setUint32(24, data.length, true)
      cv.setUint16(28, name.length, true)
      cv.setUint32(42, offset, true)
      central.set(name, 46)
      locals.push(local, data)
      centrals.push(central)
      offset += local.length + data.length
    }
    const centralSize = centrals.reduce((sum, c) => sum + c.length, 0)
    const end = new Uint8Array(22)
    const ev = new DataView(end.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(8, files.length, true)
    ev.setUint16(10, files.length, true)
    ev.setUint32(12, centralSize, true)
    ev.setUint32(16, offset, true)
    const out = new Uint8Array(offset + centralSize + 22)
    let at = 0
    for (const part of [...locals, ...centrals, end]) {
      out.set(part, at)
      at += part.length
    }
    return out
  }

  // ---- the slide ------------------------------------------------------------------------------

  const isPng = (bytes) => bytes && bytes.length > 7 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  const isJpeg = (bytes) => bytes && bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  /** A PNG's or JPEG's own size in pixels, from its header, or null. */
  function pixelsOf(bytes) {
    const at = (i, n) => { let v = 0; for (let k = 0; k < n; k += 1) v = v * 256 + (bytes[i + k] ?? 0); return v }
    let size = null
    if (isPng(bytes) && bytes.length > 24) size = { w: at(16, 4), h: at(20, 4) }
    for (let i = 2; isJpeg(bytes) && !size && i + 9 < bytes.length && bytes[i] === 0xff; i += 2 + at(i + 2, 2)) {
      const kind = bytes[i + 1]
      if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) size = { w: at(i + 7, 2), h: at(i + 5, 2) }
    }
    return size && size.w > 0 && size.h > 0 ? size : null
  }
  /**
   * Where a photo lies on its note, never stretched: cropped to the note (cover: the shares cut off each side, for
   * a:srcRect), or whole inside it, centered (a smaller box). A size that cannot be read keeps the note's box. A circle
   * on a note that is not square is the photo's box itself, as on the canvas.
   */
  function photoPlace(o, bytes, note) {
    let { x, y, w, h } = note
    if (outlineName(o).toLowerCase() === 'circle' && w !== h) {
      const side = Math.min(w, h)
      x += int((w - side) / 2)
      y += int((h - side) / 2)
      w = h = side
    }
    const size = pixelsOf(bytes)
    const whole = { box: { x, y, w, h }, crop: '', whole: true }
    if (!size) return whole
    const wide = size.w / size.h / (w / h)
    if (Math.abs(wide - 1) < 0.005) return whole
    if (o.imageFit === 'cover') {
      const cut = int((1 - (wide > 1 ? 1 / wide : wide)) * 50000)
      return { ...whole, crop: wide > 1 ? `<a:srcRect l="${cut}" r="${cut}"/>` : `<a:srcRect t="${cut}" b="${cut}"/>` }
    }
    const fw = wide > 1 ? w : Math.max(1, int(w * wide))
    const fh = wide > 1 ? Math.max(1, int(h / wide)) : h
    return { box: { x: x + int((w - fw) / 2), y: y + int((h - fh) / 2), w: fw, h: fh }, crop: '', whole: false }
  }
  // x/y before the stored xPos/yPos, as the engine's notePos reads a note (this builder imports nothing: copied)
  const boxOf = (o) => ({ x: num(o.x ?? o.xPos, 0), y: num(o.y ?? o.yPos, 0), w: Math.max(1, num(o.width, 100)), h: Math.max(1, num(o.height, 60)) })
  const meets = (a, b) => a.x < b.x + b.width && a.x + a.w > b.x && a.y < b.y + b.height && a.y + a.h > b.y

  /** The slide's background: the slate's gradient (its stops, or its colors) or color. */
  function backgroundOf(cs = {}) {
    const stops = Array.isArray(cs.backgroundGradientStops) && cs.backgroundGradientStops.length >= 2
      ? cs.backgroundGradientStops.map((s) => ({ offset: clamp(num(s?.offset, 0), 0, 1), color: colorOf(s?.color), opacity: clamp(num(s?.opacity, 1), 0, 1) })).filter((s) => s.color)
      : cs.backgroundColorAsGradient && Array.isArray(cs.backgroundGradientColors)
        ? cs.backgroundGradientColors.map(colorOf).filter(Boolean).map((color, i, all) => ({ offset: all.length > 1 ? i / (all.length - 1) : 0, color, opacity: 1 }))
        : []
    if (stops.length >= 2) {
      const radial = cs.backgroundGradientType === 'radial'
      // The slate's angle is a CSS angle (0 runs bottom to top, 90 left to right).
      const css = Number.isFinite(Number(cs.backgroundGradientAngle)) && cs.backgroundGradientAngle !== null ? Number(cs.backgroundGradientAngle) : cs.backgroundGradientStrategy === 'horizontal' ? 90 : 180
      return gradFill({ type: radial ? 'radial' : 'linear', angle: css - 90, center: { x: 0.5, y: 0.5 }, stops })
    }
    const color = colorOf(cs.backgroundColor)
    return color ? `<a:solidFill>${srgb(color)}</a:solidFill>` : '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>'
  }

  /**
   * The slate as an editable PPTX, made a little at a time: it stops (yield) after each note, line and file in it, so a
   * caller can let others in between. slateToEditablePptx makes it in one go.
   * @param slate the slate as saved ({ options: { name, containerStyle, infographic? }, nodes: [{ options }] })
   * @param {{ frame: {x,y,width,height}, title?: string, date?: Date, pictures?: Record<string, {svg?: string, png?: Uint8Array, jpeg?: Uint8Array}> }} opts
   *   frame: the artboard (record.frame.box); pictures: each picture note's art by note id, the SVG
   *   (artwork, icons) with its PNG fallback, or a raster picture's bytes. A picture note with none
   *   is drawn as its box and said in the warnings.
   *   lines: each line between two notes in canvas units ({ id, from, to, d, color, width, dash,
   *   opacity, start, end, label, labelAt, labelSize, labelWidth }: slate-export-svg.mjs
   *   lineGeometry); under: the ids of the notes painted under the lines (frames).
   *   fitted: what the caller measured of a note's words, by note id ({ scale?: how much the canvas
   *   shrinks them, textBox?: a custom outline's calm area }); said: the ids of the pictures the
   *   caller already says are left out, and why.
   * → { bytes: Uint8Array, shapes: number, lines: number, pictures: number, warnings: string[], width: number, height: number }
   */
  function* editablePptxSteps(slate, { frame, title = '', date = null, pictures = {}, lines = [], under = [], fitted = {}, said = [] } = {}) {
    if (!frame || !(frame.width > 0) || !(frame.height > 0)) throw new Error('The infographic has no frame to make a slide from.')
    const warnings = new Set()
    // A frame larger than PowerPoint's largest slide is drawn smaller, in proportion: everything on it, words included.
    const fit = Math.min(1, MAX_SIDE / emu(frame.width), MAX_SIDE / emu(frame.height))
    const slideW = clamp(emu(frame.width * fit), MIN_SIDE, MAX_SIDE)
    const slideH = clamp(emu(frame.height * fit), MIN_SIDE, MAX_SIDE)
    if (fit < 1) warnings.add('This is larger than PowerPoint\'s largest slide, so the slide is drawn smaller in proportion.')
    const E = (px) => int(px * PX * fit)
    // A frame thinner than PowerPoint's smallest slide sits in its middle.
    const X = (px) => E(px - frame.x) + Math.max(0, int((slideW - emu(frame.width * fit)) / 2))
    const Y = (px) => E(px - frame.y) + Math.max(0, int((slideH - emu(frame.height * fit)) / 2))
    const media = []
    const rels = []
    let rid = 2 // rId1 is the layout
    let shapeId = 2
    let pictureCount = 0
    const nodes = (Array.isArray(slate?.nodes) ? slate.nodes : []).map((n) => n?.options).filter((o) => o && o.id !== undefined && o.id !== null)
    const cs = slate?.options?.containerStyle || {}
    // A note given a drawing keeps its old words, and the canvas shows them no more: no name or warning says them either.
    const isDrawing = (o) => Boolean(o.svgContent || (!o.image && (o.artwork || Object.hasOwn(pictures, String(o.id)))))
    const shownWords = (o) => (isDrawing(o) ? '' : String(o.text ?? ''))
    const drawn = []
    if (cs.backgroundGrain) warnings.add('Paper grain is left out: PowerPoint has no grain.')
    // The background's glows: soft radial shapes under everything.
    for (const glow of Array.isArray(cs.backgroundGlows) ? cs.backgroundGlows.slice(0, 4) : []) {
      const color = colorOf(glow?.color)
      const r = num(glow?.radius, 0)
      if (!color || !(r > 0)) continue
      const x = num(glow.x, 0) - r
      const y = num(glow.y, 0) - r
      const fill = gradFill({ type: 'radial', center: { x: 0.5, y: 0.5 }, stops: [{ offset: 0, color, opacity: clamp(num(glow.opacity, 0.5), 0, 1) }, { offset: 1, color, opacity: 0 }] })
      drawn.push({ section: null, under: true, xml: `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId}" name="Background glow ${shapeId}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${X(x)}" y="${Y(y)}"/><a:ext cx="${E(2 * r)}" cy="${E(2 * r)}"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>` })
      shapeId += 1
    }
    // One file for each different picture, however many notes show it.
    const kept = new Map()
    const embed = (data, ext) => {
      const key = `${ext} ${data.length} ${crc32(data)}`
      const same = (kept.get(key) || []).find((entry) => entry.data.every((byte, i) => byte === data[i]))
      if (same) return same.id
      const id = `rId${rid++}`
      const name = `image${media.length + 1}.${ext}`
      media.push({ name: `ppt/media/${name}`, data, ext })
      rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`)
      kept.set(key, [...(kept.get(key) || []), { id, data }])
      return id
    }
    const saidIds = new Set([...said].map(String))
    const isHidden = (o) => o.hidden === true || o.isHidden === true
    const hiddenIds = new Set(nodes.filter(isHidden).map((o) => String(o.id)))
    const underIds = new Set((Array.isArray(under) ? under : [...(under || [])]).map(String))
    for (const o of nodes) {
      yield
      if (drawn.length >= MAX_SHAPES) {
        warnings.add(`Only the first ${MAX_SHAPES} notes are drawn.`)
        break
      }
      const box = boxOf(o)
      if (!meets(box, frame)) continue
      if (isHidden(o)) continue
      if (shownWords(o).length > MAX_TEXT) warnings.add(`A note keeps its first ${MAX_TEXT.toLocaleString('en-US')} letters. The rest of its words are left out.`)
      const x = X(box.x)
      const y = Y(box.y)
      const w = Math.max(1, E(box.w))
      const h = Math.max(1, E(box.h))
      const rot = num(o.rotate?.rotationAngle, 0)
      const xfrmOf = (b) => `<a:xfrm${rot ? ` rot="${int((((rot % 360) + 360) % 360) * 60000)}"` : ''}><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.w}" cy="${b.h}"/></a:xfrm>`
      const xfrm = xfrmOf({ x, y, w, h })
      const role = typeof o.sbRole === 'string' ? o.sbRole : ''
      const section = o.sbPart && typeof o.sbPart.section === 'string' ? o.sbPart.section : null
      // The name PowerPoint's Selection pane lists: an infographic part by its role and id, a note by its words.
      const label = xmlText(role ? `${role} ${o.id}` : shownWords(o).replace(/\s+/g, ' ').trim().slice(0, 60) || (isDrawing(o) ? 'Drawing' : `Note ${o.id}`), 120)
      const art = Object.hasOwn(pictures, String(o.id)) ? pictures[String(o.id)] : undefined
      const isPicture = Boolean(o.svgContent || o.artwork || o.image || art)
      const isPhoto = Boolean(o.image && !o.svgContent)
      const raster = !isPicture ? null : art?.png && isPng(art.png) ? { bytes: art.png, ext: 'png' } : art?.jpeg && isJpeg(art.jpeg) ? { bytes: art.jpeg, ext: 'jpeg' } : null
      const words = fitted[String(o.id)] || {}
      const textBody = (options) => textBodyOf(options, { fit, scale: words.scale, textBox: words.textBox })
      // A picture that could not be had keeps its note: its outline, color, border and words.
      if (isPicture && !raster && !saidIds.has(String(o.id))) warnings.add('Some pictures could not be drawn and are left out. Their notes are kept.')
      const parts = []
      const asShape = (fill, { named = label, effects = effectsOf(o, fit), text = '' } = {}) => {
        const { xml: geom, kind } = geometryOf(o, w, h, fit)
        if (kind === 'box') warnings.add('Some notes\' outlines have no PowerPoint shape and are drawn as their boxes.')
        return `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="${named}"${o.sbAccent ? ` descr="${xmlText(String(o.sbAccent), 20)}"` : ''}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm}${geom}${fill}${lineOf(o, fit)}${effects}</p:spPr>${textBody({ ...o, text })}</p:sp>`
      }
      if (!isPicture) parts.push(asShape(fillOf(o), { text: o.text }))
      else if (!raster) {
        // (artwork's own words are not drawn on the canvas)
        parts.push(asShape(fillOf(o), { text: isPhoto ? o.text : '' }))
      } else {
        // A picture note's own box is drawn only when it is painted with a gradient: art sits on it.
        if (o.fillGradient && gradientOf(o)) parts.push(asShape(fillOf(o)))
        pictureCount += 1
        const pngRid = embed(raster.bytes, raster.ext)
        const svgRid = typeof art.svg === 'string' && art.svg.trim().startsWith('<') ? embed(utf8(art.svg), 'svg') : null
        const svgExt = svgRid ? `<a:extLst><a:ext uri="${SVG_BLIP_EXT}"><asvg:svgBlip xmlns:asvg="${SVG_NS}" r:embed="${svgRid}"/></a:ext></a:extLst>` : ''
        const alpha = clamp(num(o.opacity, 1), 0, 1)
        const id = shapeId++
        // A photo as the canvas shows it; artwork is drawn at its note's own size already.
        const photo = isPhoto ? photoPlace(o, raster.bytes, { x, y, w, h }) : null
        const outline = photo?.whole ? geometryOf(o, photo.box.w, photo.box.h, fit).xml : photo ? photoOutline(o, { w, h }, { ...photo.box, x: photo.box.x - x, y: photo.box.y - y }, fit) : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
        const border = photo ? (photo.whole ? lineOf(o, fit) : '<a:ln><a:noFill/></a:ln>') + effectsOf(o, fit) : ''
        parts.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${label}"${o.sbAccent ? ` descr="${xmlText(o.sbAccent === 'raster' ? 'Agent-drawn image' : String(o.sbAccent), 40)}"` : ''}/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${pngRid}">${alpha < 1 ? `<a:alphaModFix amt="${int(alpha * 100000)}"/>` : ''}${svgExt}</a:blip>${photo?.crop ?? ''}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${photo ? xfrmOf(photo.box) : xfrm}${outline}${border}</p:spPr></p:pic>`)
        const said = String(o.text ?? '').trim()
        // A photo smaller than its note: the note's own outline and border over it, with the words in it.
        if (photo && !photo.whole) parts.push(asShape('<a:noFill/>', { named: said ? `${label} (words)` : `${label} (outline)`, effects: '', text: o.text }))
        // The words on a photo that fills its note: a text box over it (a picture holds no text of its own).
        else if (photo && said) parts.push(`<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="${label} (words)"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>${textBody(o)}</p:sp>`)
      }
      // A photo and what lies on it move together.
      if (isPhoto && parts.length > 1) {
        const at = `<a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/>`
        parts.splice(0, parts.length, `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${shapeId++}" name="${label} (photo)"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${at}<a:chOff x="${x}" y="${y}"/><a:chExt cx="${w}" cy="${h}"/></a:xfrm></p:grpSpPr>${parts.join('')}</p:grpSp>`)
      }
      if (parts.length) drawn.push({ section, under: underIds.has(String(o.id)), xml: parts.join(''), box: { x, y, w, h } })
    }
    // The lines: each an open path, its arrowheads and its label, as one group.
    const lineXml = []
    const named = new Map(nodes.map((o) => [String(o.id), shownWords(o).replace(/\s+/g, ' ').trim().slice(0, 40) || (isDrawing(o) ? 'Drawing' : String(o.id))]))
    const dashOf = (dash) => (dash === 'dashed' ? 'dash' : dash === 'dotted' ? 'sysDot' : null)
    const triangle = (tip) => {
      const cos = Math.cos(num(tip.angle, 0))
      const sin = Math.sin(num(tip.angle, 0))
      const size = Math.max(1, num(tip.size, 10))
      const bx = num(tip.x, 0) - size * cos
      const by = num(tip.y, 0) - size * sin
      const half = size * 0.4
      return [[num(tip.x, 0), num(tip.y, 0)], [bx - half * sin, by + half * cos], [bx + half * sin, by - half * cos]]
    }
    // A shape drawn from canvas-unit segments: placed at their bounds, its path in EMU.
    const pathShape = (segments, name, spPr, { open = false, bounds = null } = {}) => {
      const box = bounds || curveBounds(segments)
      if (!box) return null
      const w = Math.max(1, E(box.w))
      const h = Math.max(1, E(box.h))
      const geom = custGeom(segments, w, h, box, { open })
      const x = X(box.x)
      const y = Y(box.y)
      return { xml: `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="${xmlText(name, 120)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>${geom}${spPr}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`, box: { x, y, w, h } }
    }
    let lineCount = 0
    for (const line of Array.isArray(lines) ? lines : []) {
      yield
      if (lineCount >= MAX_LINES) {
        warnings.add(`Only the first ${MAX_LINES} lines are drawn.`)
        break
      }
      // A line to a hidden note is hidden with it, label and all.
      if (hiddenIds.has(String(line?.from)) || hiddenIds.has(String(line?.to))) continue
      const segments = pathSegments(line?.d)
      const bounds = segments.length > 1 ? curveBounds(segments) : null
      if (!bounds) {
        warnings.add('Some lines could not be drawn and are left out.')
        continue
      }
      if (!meets({ x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h }, frame)) continue
      const color = colorOf(line.color) || { hex: '333333', alpha: 1 }
      const alpha = line.opacity === null || line.opacity === undefined ? 1 : clamp(num(line.opacity, 1), 0, 1)
      const width = clamp(num(line.width, 3), 0.25, 100)
      const dash = dashOf(line.dash)
      const ends = `${named.get(String(line.from)) ?? line.from} to ${named.get(String(line.to)) ?? line.to}`
      const parts = []
      const stroke = pathShape(segments, `Line ${ends}`, `<a:noFill/><a:ln w="${Math.max(1, E(width))}" cap="rnd"><a:solidFill>${srgb(color, alpha)}</a:solidFill>${dash ? `<a:prstDash val="${dash}"/>` : ''}<a:round/></a:ln>`, { open: true, bounds })
      parts.push(stroke)
      for (const [which, tip] of [['end', line.end], ['start', line.start]]) {
        if (!tip) continue
        const pts = triangle(tip)
        const seg = [{ c: 'M', p: pts[0] }, { c: 'L', p: pts[1] }, { c: 'L', p: pts[2] }, { c: 'Z' }]
        parts.push(pathShape(seg, `Arrowhead (${which}) ${ends}`, `<a:solidFill>${srgb(color, alpha)}</a:solidFill><a:ln><a:noFill/></a:ln>`))
      }
      if (line.label && line.labelAt) {
        const size = clamp(num(line.labelSize, 13), 4, 200)
        const lw = Math.max(size, num(line.labelWidth, String(line.label).length * size * 0.55))
        const lx = num(line.labelAt.x, 0) - lw / 2 - 5
        const ly = num(line.labelAt.y, 0) - size / 2 - 4
        const x = X(lx)
        const y = Y(ly)
        const w = Math.max(1, E(lw + 10))
        const h = Math.max(1, E(size + 8))
        const adj = clamp(int(((3 * PX * fit) / Math.max(1, Math.min(w, h))) * 100000), 0, 50000)
        const sz = clamp(int(size * fit * 0.75 * 100), 100, 400000)
        const words = xmlText(String(line.label).replace(/\s+/g, ' ').trim(), 400)
        parts.push({
          xml: `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="${xmlText(`Line label ${ends}`, 120)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom><a:solidFill>${srgb({ hex: 'FFFFFF', alpha: 0.85 }, alpha)}</a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${sz}" b="0" dirty="0"><a:solidFill>${srgb({ hex: '333333', alpha: 1 }, alpha)}</a:solidFill><a:latin typeface="Roboto"/><a:ea typeface="Roboto"/><a:cs typeface="Roboto"/></a:rPr><a:t>${words}</a:t></a:r><a:endParaRPr lang="en-US" sz="${sz}"/></a:p></p:txBody></p:sp>`,
          box: { x, y, w, h },
        })
      }
      const shown = parts.filter(Boolean)
      const bx = Math.min(...shown.map((p) => p.box.x))
      const by = Math.min(...shown.map((p) => p.box.y))
      const bw = Math.max(1, Math.max(...shown.map((p) => p.box.x + p.box.w)) - bx)
      const bh = Math.max(1, Math.max(...shown.map((p) => p.box.y + p.box.h)) - by)
      const descr = line.label ? ` descr="${xmlText(String(line.label), 200)}"` : ''
      lineXml.push(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${shapeId++}" name="${xmlText(`Line ${ends}`, 120)}"${descr}/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${bx}" y="${by}"/><a:ext cx="${bw}" cy="${bh}"/><a:chOff x="${bx}" y="${by}"/><a:chExt cx="${bw}" cy="${bh}"/></a:xfrm></p:grpSpPr>${shown.map((p) => p.xml).join('')}</p:grpSp>`)
      lineCount += 1
    }
    // A section's notes in a row become one group (the stacking order stays as it is). As the canvas
    // paints them: the frames at the back, then the lines, then every other note.
    const grouped = (list) => {
      const tree = []
      for (let i = 0; i < list.length; ) {
        const section = list[i].section
        let j = i + 1
        while (section && j < list.length && list[j].section === section) j += 1
        const run = list.slice(i, j)
        if (section && run.length > 1) {
          const bx = Math.min(...run.map((d) => d.box.x))
          const by = Math.min(...run.map((d) => d.box.y))
          const bw = Math.max(...run.map((d) => d.box.x + d.box.w)) - bx
          const bh = Math.max(...run.map((d) => d.box.y + d.box.h)) - by
          const off = `<a:off x="${bx}" y="${by}"/><a:ext cx="${Math.max(1, bw)}" cy="${Math.max(1, bh)}"/>`
          tree.push(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${shapeId++}" name="${xmlText(`Section ${section}`, 120)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${off}<a:chOff x="${bx}" y="${by}"/><a:chExt cx="${Math.max(1, bw)}" cy="${Math.max(1, bh)}"/></a:xfrm></p:grpSpPr>${run.map((d) => d.xml).join('')}</p:grpSp>`)
        } else {
          tree.push(...run.map((d) => d.xml))
        }
        i = j
      }
      return tree
    }
    yield
    const tree = [...grouped(drawn.filter((d) => d.under)), ...lineXml, ...grouped(drawn.filter((d) => !d.under))]
    const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    const slideXml = `${head}<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${backgroundOf(cs)}<a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${tree.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
    const slideRels = `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${rels.join('')}</Relationships>`
    const name = xmlText(title || slate?.options?.name || 'Infographic', 200)
    const stamp = (date instanceof Date && !Number.isNaN(+date) ? date : new Date(Date.UTC(2026, 0, 1))).toISOString().replace(/\.\d{3}Z$/, 'Z')
    const exts = new Set(media.map((m) => m.ext))
    const files = [
      ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.has('png') ? '<Default Extension="png" ContentType="image/png"/>' : ''}${exts.has('jpeg') ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}${exts.has('svg') ? '<Default Extension="svg" ContentType="image/svg+xml"/>' : ''}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`],
      ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
      ['docProps/core.xml', `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${name}</dc:title><dc:creator>Slatebox</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`],
      ['docProps/app.xml', `${head}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Slatebox</Application><Slides>1</Slides></Properties>`],
      ['ppt/presentation.xml', `${head}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="${slideW}" cy="${slideH}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>`],
      ['ppt/_rels/presentation.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/></Relationships>`],
      ['ppt/presProps.xml', `${head}<p:presentationPr ${NS}/>`],
      ['ppt/viewProps.xml', `${head}<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`],
      ['ppt/tableStyles.xml', `${head}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`],
      ['ppt/slideMasters/slideMaster1.xml', `${head}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`],
      ['ppt/slideMasters/_rels/slideMaster1.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`],
      ['ppt/slideLayouts/slideLayout1.xml', `${head}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`],
      ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`],
      ['ppt/theme/theme1.xml', `${head}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Slatebox"><a:themeElements><a:clrScheme name="Slatebox"><a:dk1><a:srgbClr val="111827"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="F59E0B"/></a:accent2><a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="EF4444"/></a:accent4><a:accent5><a:srgbClr val="8B5CF6"/></a:accent5><a:accent6><a:srgbClr val="14B8A6"/></a:accent6><a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme><a:fontScheme name="Slatebox"><a:majorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Slatebox"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`],
      ['ppt/slides/slide1.xml', slideXml],
      ['ppt/slides/_rels/slide1.xml.rels', slideRels],
    ].map(([n, text]) => ({ name: n, data: utf8(text) }))
    yield
    for (const m of media) files.push({ name: m.name, data: m.data })
    const bytes = yield* zip(files, date)
    return { bytes, shapes: drawn.length, lines: lineCount, pictures: pictureCount, warnings: [...warnings], width: slideW, height: slideH }
  }

  /** The slate as an editable PPTX in one go (see editablePptxSteps). */
  function slateToEditablePptx(slate, opts) {
    const steps = editablePptxSteps(slate, opts)
    for (;;) {
      const step = steps.next()
      if (step.done) return step.value
    }
  }

  return { PPTX_MIME, MAX_TEXT, ELEVATION_LAYERS, POLYGONS, colorOf, olderFill, pathSegments, geometryOf, gradientOf, textPlaceOf, slateToEditablePptx, editablePptxSteps }
}

/** Where the canvas puts a note's words, and the room PowerPoint has for them (see infographicPptxBuilder's textPlaceOf). */
export const textPlaceOf = (o, textBox) => infographicPptxBuilder().textPlaceOf(o, textBox)
/** The editable PPTX of an infographic slate (see infographicPptxBuilder's slateToEditablePptx). */
export const slateToEditablePptx = (slate, opts) => infographicPptxBuilder().slateToEditablePptx(slate, opts)
/** The same file a little at a time (see infographicPptxBuilder's editablePptxSteps). */
export const editablePptxSteps = (slate, opts) => infographicPptxBuilder().editablePptxSteps(slate, opts)
export const INFOGRAPHIC_PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
