// What a presentation with a timetable shows over its slate: named pointers that replay how it was made, words as they are typed, a
// drawing as it is drawn, a note that is dragged, dots, Keep, a chip, and the small lights of a flat step. One canvas, drawn again
// for each picture from what is on at that second (film.mjs) and nothing else, so any second is the same picture, and looking
// around takes all of it along. Nobody is here: no pointer is a person in the room, nothing is sent and nothing is kept.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (u) => { const c = clamp(u); return c ** 3 * (10 - 15 * c + 6 * c * c) }
const FACE = 'Manrope, system-ui, sans-serif', FULL = Math.PI * 2, CONFETTI = ['#e5452f', '#ffc83d', '#7c5cd6', '#ff8a5c', '#2fa36b']
const DOWN = 'rgba(0, 0, 0, 0.35)'

/** root: the presenter's; size(): its { w, h }; noteOf(id): { box, options, el }, or null; film: readFilm's; calm: less motion asked for. */
export function createOver({ root, size, noteOf, film, calm = false }) {
  const doc = root.ownerDocument, win = doc.defaultView, canvas = doc.createElement('canvas'), pen = canvas.getContext('2d')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none'
  canvas.setAttribute('aria-hidden', 'true'); canvas.dataset.over = ''
  root.append(canvas)
  let blank = true, where = null, small = null
  const written = new Map(), drawn = new Map()
  let unread = false // (a note the slate has not drawn yet has no words to measure: the picture is asked for once more)

  // ── what the slate itself says of a note's words and lines: every letter where the slate has it ──
  const toSlate = (el) => { let svg = el.ownerSVGElement; while (svg?.ownerSVGElement) svg = svg.ownerSVGElement // (a shape may stand in a picture of its own)
    const out = svg?.getScreenCTM(), own = el.getScreenCTM(); return out && own ? out.inverse().multiply(own) : null
  }
  /** The lines of a note's words: { rows: [{ text, x, y, m }], font, size, color }, or null while they can't be measured. */
  function wordsOf(id) {
    if (written.has(id)) return written.get(id)
    const rows = []
    try {
      for (const el of noteOf(id)?.el?.querySelectorAll('text') ?? []) {
        const all = el.getNumberOfChars(), text = el.textContent, m = all && toSlate(el)
        if (!m || text.length !== all) continue
        const { fontWeight, fontStyle, fontFamily, fontSize, fill, dominantBaseline } = win.getComputedStyle(el), size = parseFloat(fontSize), central = [dominantBaseline, el.firstElementChild?.getAttribute('dominant-baseline')].includes('central')
        for (let i = 0; i < all; i += 1) {
          const { x, y } = el.getStartPositionOfChar(i), last = rows.at(-1)
          if (last?.el === el && Math.abs(last.y - y) < size * 0.3) last.text += text[i]; else rows.push({ el, text: text[i], x, y, m, size, central, font: `${fontStyle} ${fontWeight} ${size}px ${fontFamily}`, fill })
        }
      }
    } catch { return null }
    if (!rows.length) return null
    // (a slate's words hang by their middle; a pen writes on the line under them)
    pen.save()
    for (const row of rows) { pen.font = row.font; const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x'); if (row.central) row.y += (up - down) / 2 }
    pen.restore()
    written.set(id, rows)
    return rows
  }
  /** The paths a drawing is made of, as the slate draws them. */
  function strokesOf(id) {
    if (drawn.has(id)) return drawn.get(id)
    const out = []
    try {
      for (const el of noteOf(id)?.el?.querySelectorAll('path') ?? []) {
        const look = win.getComputedStyle(el), { fill, fillOpacity } = look, m = toSlate(el), d = el.getAttribute('d'), wide = parseFloat(look.strokeWidth)
        const stroke = wide > 0 && Number(look.strokeOpacity) !== 0 ? look.stroke : 'none' // (a border of no width is no line)
        if (!d || !m || ((fill === 'none' || /, 0\)$/.test(fill) || Number(fillOpacity) === 0) && stroke === 'none')) continue
        out.push({ path: new win.Path2D(d), long: el.getTotalLength(), fill, stroke, wide, m })
      }
    } catch { return null }
    if (!out.length) return null
    drawn.set(id, out)
    return out
  }

  // ── places ──
  const at = (x, y, z = 0) => where.at(x, y, z)
  const topOf = (id) => (where.top ? where.top(id) + 0.5 : 0)
  /** Everything drawn in `draw` is in the slate's own units, on it at that height, however it is turned; x, y: a place near it. */
  function onSlate(x, y, z, draw) {
    const o = at(x, y, z), a = at(x + 10, y, z), b = at(x, y + 10, z)
    pen.save()
    pen.transform((a.x - o.x) / 10, (a.y - o.y) / 10, (b.x - o.x) / 10, (b.y - o.y) / 10, o.x, o.y); pen.translate(-x, -y)
    draw()
    pen.restore()
  }
  const unit = (x = 0, y = 0, z = 0) => { const a = at(x, y, z), b = at(x + 10, y, z), c = at(x, y + 10, z); return Math.sqrt(Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))) / 10 }
  const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2]
  const disc = (x, y, r) => { pen.beginPath(); pen.arc(x, y, Math.max(0, r), 0, FULL) }
  const pill = (x, y, w, h, r = h / 2) => { pen.beginPath(); pen.roundRect(x, y, w, h, r) }
  const lift = (blur, down) => { pen.shadowColor = DOWN; pen.shadowBlur = blur; pen.shadowOffsetY = down }
  const plain = () => { pen.shadowColor = 'transparent' }

  // ── a hand ──
  /** The arrow and its name, at a place on the screen. */
  function pointer({ title, color, agent, pressed = 0, strength = 1 }, x, y) {
    const { w, h } = size(), tall = h > w, s = clamp((tall ? w / 1080 : h / 1080) * (tall ? 2.1 : 1.7), 0.95, 1.9)
    pen.font = `700 14px ${FACE}`
    const wide = title ? pen.measureText(title).width + (agent ? 33 : 18) : 0, room = (15 + wide) * s
    // on a narrow screen a name stays whole at the edge, and one further out is not there
    const left = tall ? clamp(x, 8, w - room - 8) : x, seen = strength * (tall ? clamp(1 - (Math.abs(x - left) - room * 0.8) / 90) : 1)
    if (seen <= 0 || left < -room || left > w + 20 || y < -60 || y > h + 20) return
    pen.save(); pen.translate(left, y)
    if (pressed > 0) { pen.globalAlpha = seen * pressed * 0.55; pen.strokeStyle = '#fff'; pen.lineWidth = 3 * s; disc(0, 0, (8 + 18 * (1 - pressed)) * s); pen.stroke() }
    pen.globalAlpha = seen; pen.scale(s * (1 - 0.14 * pressed), s * (1 - 0.14 * pressed)); lift(8 * s, 2 * s)
    pen.fillStyle = color; pen.strokeStyle = '#fff'; pen.lineWidth = 1.6; pen.lineJoin = 'round'
    pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(5.5, 20); pen.lineTo(9.5, 11.5); pen.lineTo(18.5, 8.5); pen.closePath(); pen.fill(); plain(); pen.stroke()
    if (title) {
      pill(13, 19, wide, 24); pen.fill(); pen.fillStyle = '#fff'; pen.textAlign = 'left'; pen.textBaseline = 'alphabetic'
      if (agent) { pen.beginPath(); for (let k = 0; k < 8; k += 1) { const a = (k * Math.PI) / 4, r = k % 2 ? 2.2 : 6.2; pen.lineTo(27 + r * Math.sin(a), 31 - r * Math.cos(a)) } pen.closePath(); pen.fill() }
      pen.fillText(title, agent ? 37 : 22, 36)
    }
    pen.restore()
  }
  /** Where a hand is on the screen: it goes from place to place in a small bow, as an arm does. */
  const reach = ({ x, y, z, bow }) => { const p = at(x, y, z), { h } = size(); return { x: p.x, y: p.y - bow * 14 * clamp(h / 1080, 0.5, 1) } }
  const people = film.timetable.hands ?? []

  // ── each kind ──
  const DRAW = {
    type({ note, share }) {
      const rows = wordsOf(note), box = noteOf(note)?.box
      if (!rows && box) unread = true
      if (!rows || !box || (share >= 1 && where.lights)) return // (on the flat slate its own words are there again)
      let left = Math.round(rows.reduce((sum, { text }) => sum + text.length, 0) * (calm ? 1 : share)), end = null
      onSlate(...middle(box), topOf(note), () => rows.forEach(({ text, x, y, m, font, fill, size: high }, k) => {
        const now = text.slice(0, left); left -= now.length
        if (!now && k) return
        pen.save(); pen.transform(m.a, m.b, m.c, m.d, m.e, m.f); pen.font = font; pen.fillStyle = fill; pen.textAlign = 'left'; pen.textBaseline = 'alphabetic'
        pen.fillText(now, x, y); end = { m, x: x + pen.measureText(now).width, y, high, fill }
        pen.restore()
      }))
      if (share < 1 && end && !calm) onSlate(...middle(box), topOf(note), () => { const { m, x, y, high, fill } = end; pen.transform(m.a, m.b, m.c, m.d, m.e, m.f); pen.fillStyle = fill; pen.fillRect(x + high * 0.06, y - high * 0.78, high * 0.07, high) })
    },
    cursor({ note }, { t }) {
      const rows = wordsOf(note), box = noteOf(note)?.box
      if (!rows && noteOf(note)?.options.text) unread = true
      if (!box || (!calm && (t * 1.6) % 1 > 0.55)) return
      const last = rows?.at(-1)
      onSlate(...middle(box), topOf(note), () => {
        if (!last && noteOf(note).options.text) return
        if (!last) { const high = (Number(noteOf(note).options.fontSize) || 24); pen.fillStyle = '#14262e'; pen.fillRect(middle(box)[0], middle(box)[1] - high / 2, high * 0.07, high); return }
        const { m, x, y, size: high, text, font, fill } = last
        pen.transform(m.a, m.b, m.c, m.d, m.e, m.f); pen.font = font; pen.fillStyle = fill; pen.textAlign = 'left'; pen.fillRect(x + pen.measureText(text).width + high * 0.08, y - high * 0.78, high * 0.07, high)
      })
    },
    draw({ note, share }) {
      const strokes = strokesOf(note), box = noteOf(note)?.box, u = share * (strokes?.length ?? 0)
      if (!strokes && box && !calm) unread = true
      if (!strokes || !box || calm) return
      onSlate(...middle(box), topOf(note), () => { pen.lineJoin = pen.lineCap = 'round'; strokes.forEach(({ path, long, fill, stroke, wide, m }, n) => {
        const part = u - n
        if (part <= 0) return
        pen.save(); pen.transform(m.a, m.b, m.c, m.d, m.e, m.f)
        // the line first, then what it holds
        if (fill !== 'none') { pen.globalAlpha = clamp((part - 0.45) / 0.5); pen.fillStyle = fill; pen.fill(path) }
        if (part < 1.6 || stroke !== 'none') { pen.globalAlpha = stroke !== 'none' ? 1 : clamp(1.6 - part); pen.strokeStyle = stroke !== 'none' ? stroke : '#fff6e8'; pen.lineWidth = stroke !== 'none' ? wide : long / 160; pen.setLineDash([long * clamp(part / 0.8), long * 2]); pen.stroke(path) }
        pen.restore()
      }) })
    },
    grow({ place: [x, y, z], start: [a, b] = [0, 0], color = '#5b6470', width = 8, share }) {
      if (calm) return
      const u = ease(share), p = at(a, b, z), q = at(a + (x - a) * u, b + (y - b) * u, z)
      pen.strokeStyle = color; pen.lineCap = 'round'; pen.lineWidth = width * unit(a, b, z); pen.beginPath(); pen.moveTo(p.x, p.y); pen.lineTo(q.x, q.y); pen.stroke()
    },
    cover({ place: [x, y, z], r, color, note, by, at: from, to }, { t }) {
      const high = note ? topOf(note) : z, wide = r * clamp((to - t) / 0.12) * clamp((t - from) / 0.001), ends = by && where.color ? [-1, 1].map((k) => at(x + by[0] * k, y + by[1] * k, high)) : null
      pen.fillStyle = color
      // (in 3D what is beside it says how light it is there)
      if (ends) { const seen = ends.map(({ x: a, y: b }) => where.color(a, b)); if (seen.every(Boolean)) { const g = pen.createLinearGradient(ends[0].x, ends[0].y, ends[1].x, ends[1].y); g.addColorStop(0, seen[0]); g.addColorStop(1, seen[1]); pen.fillStyle = g } }
      pen.beginPath(); for (let k = 0; k < 40; k += 1) { const p = at(x + wide * Math.cos((k * FULL) / 40), y + wide * Math.sin((k * FULL) / 40), high); pen.lineTo(p.x, p.y) } pen.closePath(); pen.fill()
    },
    rays({ place: [x, y, z], color, at: from, to }, { t }) {
      if (calm) return
      pen.globalAlpha = clamp(Math.min((t - from) / 0.05, (to - t) / 0.14)); pen.fillStyle = color
      onSlate(x, y, z, () => { pen.translate(x, y); for (const side of [0, Math.PI]) for (const lean of [-0.35, 0, 0.35]) { pen.save(); pen.rotate(side + lean); pen.fillRect(43, -6, 54, 12); pen.restore() } })
    },
    burst({ place, at: from, to }, { t }) {
      if (calm) return
      const u = t - from, o = at(...place), k = unit(...place)
      for (let n = 0; n < 34; n += 1) {
        const a = n * 2.39996, v = 230 + ((n * 97) % 190), go = 1 - Math.exp(-u * 3.2), s = (1 + ((n * 31) % 7) / 10) * k
        pen.save(); pen.globalAlpha = clamp((to - 0.15 - t - ((n * 13) % 10) * 0.03) / 0.45)
        pen.translate(o.x + Math.cos(a) * v * go * k * 0.87, o.y + ((Math.sin(a) * v - 120) * go * 0.87 + 210 * u * u) * k)
        pen.rotate(n + u * (3 + (n % 5)) * (n % 2 ? 1 : -1)); pen.scale(1, Math.cos(u * (5 + (n % 4)) + n)); pen.fillStyle = CONFETTI[n % 5]; pen.fillRect(-10 * s, -5.5 * s, 20 * s, 11 * s)
        pen.restore()
      }
    },
    shade({ at: from, to, up = 0.55, down = 0.8, strength = 0.5 }, { t }) { const { w, h } = size(); pen.fillStyle = `rgba(3, 8, 20, ${clamp(strength * Math.min(ease(up ? (t - from) / up : 1), down ? clamp((to - t) / down) : 1)).toFixed(3)})`; pen.fillRect(0, 0, w, h) },
    /** A chip somebody carries: the note itself, on the tip of the hand. */
    chip({ note, hand }, { hands }) {
      const one = noteOf(note), who = hands.find((h) => h.hand === hand)
      if (!one || !who || calm) return
      const p = reach(who), k = unit(who.x, who.y, who.z), { options, box: { width, height } } = one, w = width * k, h = height * k
      const { x, y } = one.box, own = strokesOf(note)
      pen.translate(p.x, p.y); lift(18, 8); pen.fillStyle = options.backgroundColor || '#fff'
      if (own) { pen.scale(k, k); pen.translate(-x - width / 2, -y - height / 2); for (const { path, fill, m } of own) if (fill !== 'none') { pen.save(); pen.transform(m.a, m.b, m.c, m.d, m.e, m.f); pen.fillStyle = fill; pen.fill(path); pen.restore() } pen.translate(x + width / 2, y + height / 2); pen.scale(1 / k, 1 / k) } else { pill(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.12); pen.fill() }
      plain()
      if (options.text) { pen.fillStyle = options.foregroundColor || '#14262e'; pen.font = `700 ${(Number(options.fontSize) || 24) * k}px ${options.fontFamily || FACE}`; pen.textAlign = 'center'; pen.textBaseline = 'middle'; String(options.text).split('\n').slice(0, 3).forEach((row, i, all) => pen.fillText(row, 0, (i - (all.length - 1) / 2) * (Number(options.fontSize) || 24) * k * 1.2)) }
    },
    /** The hand that drags a note has hold of it (the note goes there itself: drive.mjs). */
    drag({ note, hand, by, share }, { hands }) {
      const one = noteOf(note)
      if (!one || calm || hands.some((h) => h.hand === hand)) return
      const left = 1 - ease(share), [x, y] = middle(one.box), p = at(x - by[0] * left, y - by[1] * left + one.box.height * 0.2, topOf(note))
      pointer({ ...people[hand], pressed: 0.35 }, p.x, p.y)
    },
    /** A person's dot on a note: it drops in, and stays while the step does. */
    dot({ note, n = 0, hand, at: from }, { t }) {
      const one = noteOf(note)
      if (!one) return
      const { x, y, width, height } = one.box, r = Math.min(width, height) * 0.075, u = calm ? 1 : clamp((t - from) / 0.22), many = Math.max(1, Math.floor((width - r) / (r * 2.6)))
      onSlate(...middle(one.box), topOf(note), () => { pen.fillStyle = people[hand]?.color ?? '#1d6fe0'; pen.strokeStyle = '#fff'; pen.lineWidth = r * 0.24; disc(x + r * 1.6 + (n % many) * r * 2.6, y + height - r * 1.6 - Math.floor(n / many) * r * 2.6, r * (u < 1 ? 1.35 * Math.sin(u * 2.3) : 1)); pen.fill(); pen.stroke() })
    },
    /** A suggestion: a dashed frame with its Keep, until somebody presses it. */
    keep({ note, at: when }, { t }) {
      const one = noteOf(note), after = t - when
      if (!one || after > 0.45) return
      const { x, y, width, height } = one.box, high = Math.max(22, Math.min(width, height) * 0.2), gone = clamp(after / 0.45), push = clamp(1 - Math.abs(after) / 0.12)
      pen.globalAlpha = 1 - gone
      onSlate(...middle(one.box), topOf(note), () => {
        const grow = calm ? 0 : gone * high * 0.5
        pen.strokeStyle = '#6d28d9'; pen.lineWidth = high * 0.09; if (after < 0) pen.setLineDash([high * 0.34, high * 0.24])
        pill(x - high * 0.2 - grow, y - high * 0.2 - grow, width + high * 0.4 + 2 * grow, height + high * 0.4 + 2 * grow, high * 0.3); pen.stroke(); pen.setLineDash([])
        pen.font = `700 ${high * 0.55}px ${FACE}`; const wide = pen.measureText('Keep').width + high * 0.9
        pen.translate(x + width - wide / 2, y + height + high * 0.75); pen.scale(1 - 0.1 * push, 1 - 0.1 * push)
        pen.fillStyle = '#6d28d9'; pill(-wide / 2, -high / 2, wide, high); pen.fill(); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText('Keep', 0, high * 0.03)
      })
    },
    /** The box somebody asks the agent in: their sentence, who types, and Send. It stands where the words it takes the place of do. */
    ask({ note, step, at: from, to, sent = to, hand, share, seen: strong = 1 }, { t }) {
      const one = noteOf(note)
      if (!one) return
      const { options, box } = one, flat = where.flat(step), a = flat(box.x, box.y), zoom = (flat(box.x + 10, box.y).x - a.x) / 10, high = (Number(options.fontSize) || 24) * zoom * 0.86, pad = high * 0.55, tall = high * 1.24
      const rows = String(options.text || '').split('\n'), who = people[hand]
      const seen = (calm ? 1 : clamp((t - from) / 0.2)) * strong
      pen.globalAlpha = seen
      pen.textAlign = 'left'; pen.textBaseline = 'alphabetic'; pen.font = `700 ${high}px ${FACE}`
      const wide = Math.max(...rows.map((row) => pen.measureText(row).width)) + pad * 2, foot = high * 1.15, all = rows.length * tall + pad * 1.5 + foot
      lift(high * 0.7, high * 0.2); pen.fillStyle = '#fff'; pill(a.x, a.y, wide, all, high * 0.42); pen.fill(); plain()
      let left = Math.round(rows.join('').length * (calm ? 1 : share)), end = [a.x + pad, a.y + pad * 0.7 + tall * 0.78]
      pen.fillStyle = '#14262e'
      rows.forEach((row, k) => { const now = row.slice(0, left), y = a.y + pad * 0.7 + tall * (k + 0.78); left -= now.length; if (now) { pen.fillText(now, a.x + pad, y); end = [a.x + pad + pen.measureText(now).width, y] } })
      if (t < sent && !calm) pen.fillRect(end[0] + high * 0.08, end[1] - high * 0.78, high * 0.07, high * 0.98)
      const mid = a.y + all - pad * 0.45 - foot / 2, r = high * 0.5, push = calm ? 0 : clamp(1 - Math.abs(t - sent) / 0.13)
      pen.font = `700 ${high * 0.5}px ${FACE}`; pen.fillStyle = '#5b6b73'; pen.fillText('Ask Slatebox', a.x + pad, mid + high * 0.18)
      if (who?.title) { const x = a.x + pad + pen.measureText('Ask Slatebox').width + high * 0.4, tag = pen.measureText(who.title).width + high * 0.5; pen.fillStyle = who.color; pill(x, mid - high * 0.37, tag, high * 0.74); pen.fill(); pen.fillStyle = '#fff'; pen.fillText(who.title, x + high * 0.25, mid + high * 0.18) }
      pen.translate(a.x + wide - pad * 0.7 - r, mid); pen.scale(1 - 0.16 * push, 1 - 0.16 * push); pen.fillStyle = '#14262e'; disc(0, 0, r); pen.fill()
      pen.strokeStyle = '#fff'; pen.lineWidth = r * 0.2; pen.lineCap = pen.lineJoin = 'round'; pen.beginPath(); pen.moveTo(0, r * 0.45); pen.lineTo(0, -r * 0.45); pen.moveTo(-r * 0.36, -r * 0.1); pen.lineTo(0, -r * 0.45); pen.lineTo(r * 0.36, -r * 0.1); pen.stroke()
    },
  }
  /** The light of a flat step: warm, and soft at its edge. (In 3D the engine draws it, behind and in front of things.) */
  function glow({ place: [x, y, z], r = 60, strength }) {
    const o = at(x, y, z), wide = r * unit(x, y, z), g = pen.createRadialGradient(o.x, o.y, 0, o.x, o.y, Math.max(1, wide)), s = clamp(strength, 0, 1.4)
    for (const [stop, a] of [[0, 0.85], [0.12, 0.5], [0.4, 0.2], [0.7, 0.05], [1, 0]]) g.addColorStop(stop, `rgba(255, 214, 122, ${clamp(a * s)})`)
    pen.fillStyle = g; disc(o.x, o.y, wide); pen.fill()
  }
  /** A beam that lies on the flat slate: brightest along its middle. */
  function beam({ place: [x, y], turn, long, wide = 200, strength }) {
    const s = clamp(strength), half = wide / 2
    onSlate(x, y, 0, () => {
      pen.translate(x, y); pen.rotate((turn * Math.PI) / 180)
      const g = pen.createLinearGradient(0, -half, 0, half)
      for (const [stop, a] of [[0, 0], [0.3, 0.12], [0.5, 0.42], [0.7, 0.12], [1, 0]]) g.addColorStop(stop, `rgba(255, 232, 170, ${a * s})`)
      pen.fillStyle = g; pen.fillRect(0, -half, long, wide)
    })
  }
  // what lies on the slate first, then what is in the air, then who does it
  const ORDER = ['cover', 'grow', 'draw', 'type', 'cursor', 'dot', 'keep', 'rays', 'burst', 'ask', 'shade', 'chip', 'drag']

  return {
    /** now: film.at's; how: { at(x, y, z) → a place on the screen, flat(step) → (x, y) → the same on that step as it stands flat, top(id)?, color(x, y)?, lights: whether they are drawn here } → whether a note was not there to be read yet */
    draw(now, how) {
      const { w, h } = size(), dpr = Math.min(2, win.devicePixelRatio || 1), lights = how.lights ? film.lightsAt(now.t, calm).filter(({ kind, strength }) => kind !== 'shaft' && strength > 0) : [], hands = calm ? [] : now.hands
      if (!now.cues.length && !hands.length && !lights.length) { if (!blank) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, canvas.width, canvas.height); blank = true } return false }
      const [wide, high] = [Math.round(w * dpr), Math.round(h * dpr)]
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high }
      where = how; blank = unread = false
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, wide, high); pen.setTransform(dpr, 0, 0, dpr, 0, 0)
      for (const one of lights) (one.kind === 'beam' ? beam : glow)(one)
      for (const kind of ORDER) for (const cue of now.cues) if (cue.kind === kind) { pen.save(); DRAW[kind](cue, now); pen.restore() }
      for (const hand of hands) { const p = reach(hand); pointer(hand, p.x, p.y) }
      return unread
    },
    /** What the eye sees of the 3D picture at a place, as a color: read in the same turn it was drawn in. */
    sample(from, x, y) {
      const { w, h } = size()
      if (x < 2 || y < 2 || x > w - 2 || y > h - 2) return null
      if (!small) { small = doc.createElement('canvas').getContext('2d', { willReadFrequently: true }); small.canvas.width = small.canvas.height = 1 }
      const k = from.width / w
      small.clearRect(0, 0, 1, 1); small.drawImage(from, x * k - 1, y * k - 1, 3, 3, 0, 0, 1, 1)
      const [r, g, b, a] = small.getImageData(0, 0, 1, 1).data
      return a < 250 ? null : `rgb(${r}, ${g}, ${b})`
    },
    /** Another size of screen, other places for the words. */
    forget() { written.clear(); drawn.clear(); blank = false },
    destroy() { canvas.remove() },
  }
}
