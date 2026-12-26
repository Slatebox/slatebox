// The cut-out on screen: the photo without its background, and the brush that keeps or removes an area. Plain canvas
// code with no framework, so the slate's card (CutOutDialog.jsx) and the page without an account (page/) share it.
//
// Every stroke is a step: undo draws the cut-out again from the first answer and repeats the steps that are left.
// Coordinates in a step are pixels of the photo, so they mean the same at any zoom and on any screen.

const make = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

const copyOf = (source) => {
  const canvas = make(source.width, source.height)
  canvas.getContext('2d').drawImage(source, 0, 0)
  return canvas
}

export const ZOOMS = [1, 2, 4, 8]

/** The largest file of at most `most` bytes: fileAt(scale) makes it, at full size first. */
export async function under(most, fileAt) {
  let scale = 1
  let file = await fileAt(scale)
  while (file.size > most && scale > 0.1) {
    scale *= Math.min(0.9, Math.sqrt(most / file.size))
    file = await fileAt(scale)
  }
  return file
}

/**
 * view: the canvas on the page; photo: a canvas of the photo at the size it is cut out at.
 * onChange({ undo, redo, empty, step }) hears every change.
 */
export function createEditor({ view, photo, onChange = () => {} }) {
  const { width, height } = photo
  const ctx = view.getContext('2d')
  let base = null
  let out = null
  let labels = null
  let steps = []
  let undone = []
  let showing = 'after'
  let mode = 'remove' // 'keep' | 'remove'
  let size = 0.06 // the brush's width, as a share of the photo's longer side
  let zoom = 1
  let middle = { x: width / 2, y: height / 2 }
  let pointer = null // where the brush is, in photo pixels
  let byKeys = false
  let live = null // the stroke being drawn
  let frame = 0
  let stamp = null
  const spare = make(8, 8)

  const radius = () => Math.max(2, (size * Math.max(width, height)) / 2)

  function stampOf(r) {
    if (stamp?.r === r) return stamp.canvas
    const side = Math.ceil(r) * 2 + 2
    const canvas = make(side, side)
    const c = canvas.getContext('2d')
    const ring = c.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, r)
    ring.addColorStop(0, '#000')
    ring.addColorStop(0.75, '#000')
    ring.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = ring
    c.fillRect(0, 0, side, side)
    stamp = { r, canvas }
    return canvas
  }

  function press(target, x, y, r, keep) {
    const brush = stampOf(r)
    const at = { x: Math.round(x - brush.width / 2), y: Math.round(y - brush.height / 2) }
    const c = target.getContext('2d')
    if (!keep) {
      c.globalCompositeOperation = 'destination-out'
      c.drawImage(brush, at.x, at.y)
      c.globalCompositeOperation = 'source-over'
      return
    }
    if (spare.width !== brush.width) { spare.width = brush.width; spare.height = brush.height }
    const s = spare.getContext('2d')
    s.globalCompositeOperation = 'copy'
    s.drawImage(brush, 0, 0)
    s.globalCompositeOperation = 'source-in'
    s.drawImage(photo, -at.x, -at.y)
    c.drawImage(spare, at.x, at.y)
  }

  // From one place to the next, close enough together that the edge is smooth.
  function draw(target, from, to, r, keep) {
    const far = Math.hypot(to.x - from.x, to.y - from.y)
    const count = Math.max(1, Math.ceil(far / Math.max(1, r / 4)))
    for (let i = 1; i <= count; i++) press(target, from.x + ((to.x - from.x) * i) / count, from.y + ((to.y - from.y) * i) / count, r, keep)
  }

  function partMask(id) {
    const canvas = make(labels.side, labels.side)
    const c = canvas.getContext('2d')
    const data = c.createImageData(labels.side, labels.side)
    for (let i = 0; i < labels.labels.length; i++) if (labels.labels[i] === id) data.data[i * 4 + 3] = 255
    c.putImageData(data, 0, 0)
    const large = make(width, height)
    large.getContext('2d').drawImage(canvas, 0, 0, width, height)
    return large
  }

  function apply(target, step) {
    const c = target.getContext('2d')
    if (step.kind === 'reset') {
      c.globalCompositeOperation = 'copy'
      c.drawImage(base, 0, 0)
      c.globalCompositeOperation = 'source-over'
    } else if (step.kind === 'part') {
      const mask = partMask(step.id)
      if (step.keep) {
        const m = mask.getContext('2d')
        m.globalCompositeOperation = 'source-in'
        m.drawImage(base, 0, 0)
        c.drawImage(mask, 0, 0)
      } else {
        c.globalCompositeOperation = 'destination-out'
        // twice, so its soft rim goes too
        c.drawImage(mask, 0, 0)
        c.drawImage(mask, 0, 0)
        c.globalCompositeOperation = 'source-over'
      }
    } else {
      press(target, step.points[0].x, step.points[0].y, step.r, step.keep)
      for (let i = 1; i < step.points.length; i++) draw(target, step.points[i - 1], step.points[i], step.r, step.keep)
    }
  }

  function empty() {
    if (!out) return true
    const small = make(64, 64)
    const c = small.getContext('2d', { willReadFrequently: true })
    c.drawImage(out, 0, 0, 64, 64)
    const { data } = c.getImageData(0, 0, 64, 64)
    for (let i = 3; i < data.length; i += 4) if (data[i] > 6) return false
    return true
  }

  const tell = () => onChange({ undo: steps.length > 0, redo: undone.length > 0, empty: empty(), step: steps.length, out: partsOut() })

  function add(step, drawn = false) {
    if (!drawn) apply(out, step)
    steps.push(step)
    undone = []
    paint()
    tell()
  }

  /** The parts taken out now, by number. */
  function partsOut() {
    const off = new Set()
    for (const step of steps) {
      if (step.kind === 'reset') off.clear()
      else if (step.kind === 'part') { if (step.keep) off.delete(step.id); else off.add(step.id) }
    }
    return [...off]
  }

  function replay() {
    out = copyOf(base)
    for (const step of steps) apply(out, step)
    paint()
    tell()
  }

  // ── The view ──────────────────────────────────────────────────────────────────────────────

  function placed() {
    const box = { w: view.width, h: view.height }
    const fit = Math.min(box.w / width, box.h / height)
    const scale = fit * zoom
    const half = { x: box.w / 2 / scale, y: box.h / 2 / scale }
    const hold = (at, span, room) => (room * 2 >= span ? span / 2 : Math.min(span - room, Math.max(room, at)))
    middle = { x: hold(middle.x, width, half.x), y: hold(middle.y, height, half.y) }
    return { scale, x: box.w / 2 - middle.x * scale, y: box.h / 2 - middle.y * scale }
  }

  function paintNow() {
    frame = 0
    const { scale, x, y } = placed()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.setTransform(scale, 0, 0, scale, x, y)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(showing === 'before' || !out ? photo : out, 0, 0)
    if (pointer && out && showing === 'after') {
      const r = radius()
      for (const [color, line] of [['rgba(0,0,0,.75)', 3], ['#fff', 1.5]]) {
        ctx.beginPath()
        ctx.arc(pointer.x, pointer.y, r, 0, Math.PI * 2)
        ctx.lineWidth = (line * (globalThis.devicePixelRatio || 1)) / scale
        ctx.strokeStyle = color
        ctx.stroke()
      }
    }
  }
  function paint() {
    if (!frame) frame = requestAnimationFrame(paintNow)
  }

  function resize() {
    const box = view.getBoundingClientRect()
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(box.width * ratio))
    const h = Math.max(1, Math.round(box.height * ratio))
    if (view.width !== w || view.height !== h) { view.width = w; view.height = h }
    paint()
  }

  const toPhoto = (event) => {
    const box = view.getBoundingClientRect()
    const { scale, x, y } = placed()
    return { x: (((event.clientX - box.left) / box.width) * view.width - x) / scale, y: (((event.clientY - box.top) / box.height) * view.height - y) / scale }
  }

  // ── Hand, pen and keys ────────────────────────────────────────────────────────────────────

  const fingers = new Map()
  let pinch = null

  function stopStroke(keepIt) {
    if (!live) return
    const step = live
    live = null
    if (keepIt) add(step, true)
    else replay()
  }

  function pinchOf() {
    const [a, b] = [...fingers.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
  }

  function down(event) {
    if (!out || showing === 'before' || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    view.focus({ preventScroll: true })
    try { view.setPointerCapture(event.pointerId) } catch { /* the pointer has already gone */ }
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (fingers.size === 2) {
      // a second finger: this was the start of a pinch, not a stroke
      stopStroke(false)
      pinch = { ...pinchOf(), zoom, middle }
      pointer = null
      return
    }
    if (fingers.size > 1) return
    byKeys = false
    pointer = toPhoto(event)
    live = { kind: 'stroke', keep: mode === 'keep', r: radius(), points: [pointer] }
    press(out, pointer.x, pointer.y, live.r, live.keep)
    paint()
  }

  function move(event) {
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch && fingers.size === 2) {
      const now = pinchOf()
      const box = view.getBoundingClientRect()
      zoom = Math.min(ZOOMS.at(-1), Math.max(1, pinch.zoom * (now.far / pinch.far)))
      const perPixel = view.width / box.width / placed().scale
      middle = { x: pinch.middle.x - (now.x - pinch.x) * perPixel, y: pinch.middle.y - (now.y - pinch.y) * perPixel }
      paint()
      return
    }
    if (!out || showing === 'before') return
    pointer = toPhoto(event)
    byKeys = false
    if (live) {
      const last = live.points.at(-1)
      if (Math.hypot(pointer.x - last.x, pointer.y - last.y) >= live.r / 6) {
        draw(out, last, pointer, live.r, live.keep)
        live.points.push(pointer)
      }
    }
    paint()
  }

  function up(event) {
    fingers.delete(event.pointerId)
    if (pinch) {
      if (!fingers.size) pinch = null
      return
    }
    stopStroke(event.type !== 'pointercancel')
    if (event.pointerType !== 'mouse') { pointer = null; paint() }
  }

  const leave = () => { if (!live && !byKeys) { pointer = null; paint() } }

  function key(event) {
    if (!out || showing === 'before') return
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      event.stopPropagation()
      if (event.shiftKey) api.redo()
      else api.undo()
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!by && event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    event.stopPropagation()
    if (!pointer) pointer = { ...middle }
    byKeys = true
    if (by) {
      const step = Math.max(1, radius() * (event.shiftKey ? 2 : 0.5))
      pointer = { x: Math.min(width, Math.max(0, pointer.x + by[0] * step)), y: Math.min(height, Math.max(0, pointer.y + by[1] * step)) }
      if (zoom > 1) middle = { ...pointer }
      paint()
    } else {
      add({ kind: 'stroke', keep: mode === 'keep', r: radius(), points: [{ ...pointer }] })
    }
  }

  const heard = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave], ['keydown', key]]
  for (const [name, fn] of heard) view.addEventListener(name, fn)
  view.style.touchAction = 'none'
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
  watch?.observe(view)
  resize()

  const api = {
    /** The answer: colors (w x h RGBA) and alpha (w x h bytes) from the worker, with the parts it found. */
    show({ colors, alpha, parts }) {
      base = make(width, height)
      for (let i = 0; i < alpha.length; i++) colors[i * 4 + 3] = alpha[i]
      base.getContext('2d').putImageData(new ImageData(colors, width, height), 0, 0)
      labels = parts ?? null
      steps = []
      undone = []
      replay()
    },
    /** A cut-out made before, opened again: its own picture, drawn at the photo's size. */
    showPicture(picture) {
      base = make(width, height)
      base.getContext('2d').drawImage(picture, 0, 0, width, height)
      labels = null
      steps = []
      undone = []
      replay()
    },
    setMode(next) { mode = next === 'keep' ? 'keep' : 'remove'; paint() },
    setSize(next) { size = Math.min(0.4, Math.max(0.005, next)); paint() },
    setShowing(next) { showing = next === 'before' ? 'before' : 'after'; paint() },
    setZoom(next) { zoom = Math.min(ZOOMS.at(-1), Math.max(1, next)); if (pointer && byKeys) middle = { ...pointer }; paint(); return zoom },
    zoom: () => zoom,
    part(id, keep) { if (labels) add({ kind: 'part', id, keep }) },
    undo() { if (steps.length) { undone.push(steps.pop()); replay() } },
    redo() { if (undone.length) { const step = undone.pop(); apply(out, step); steps.push(step); paint(); tell() } },
    /** Back to the first answer; a step like any other, so undo brings the strokes back. */
    reset() { if (steps.length) add({ kind: 'reset' }) },
    /** The cut-out as a PNG file, clear where the background was. */
    // most: bytes; a cut-out larger than that is drawn smaller until it fits.
    blob: ({ most = Infinity } = {}) => under(most, async (scale) => {
      let from = out
      if (scale < 1) {
        from = make(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
        const c = from.getContext('2d')
        c.imageSmoothingQuality = 'high'
        c.drawImage(out, 0, 0, from.width, from.height)
      }
      const file = await new Promise((resolve, reject) => { from.toBlob((b) => (b ? resolve(b) : reject(Object.assign(new Error('No picture came out.'), { code: 'memory' }))), 'image/png') })
      if (from !== out) { from.width = 1; from.height = 1 }
      return file
    }),
    destroy() {
      if (frame) cancelAnimationFrame(frame)
      watch?.disconnect()
      for (const [name, fn] of heard) view.removeEventListener(name, fn)
      // (a phone frees a canvas's memory only when it is made small)
      for (const canvas of [base, out, spare]) if (canvas) { canvas.width = 1; canvas.height = 1 }
      base = null
      out = null
    },
  }
  return api
}
