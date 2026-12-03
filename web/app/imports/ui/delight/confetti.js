// A burst of confetti over the page (ui/delight celebrate): a canvas laid over everything for a moment, which takes
// no clicks and removes itself. Loaded only when something is celebrated (import() from celebrate.js), never with
// the page. No library: about 2 KB.
const COLORS = ['#2d6cdf', '#2e7d32', '#f9a825', '#e53935', '#8e24aa', '#00acc1', '#ffb300']
const SIZES = { small: { pieces: 60, bursts: 1, spread: 0.6 }, medium: { pieces: 140, bursts: 2, spread: 0.9 }, big: { pieces: 220, bursts: 4, spread: 1.1 } }

export function burst({ size = 'medium', origin = null } = {}) {
  if (typeof document === 'undefined') return Promise.resolve(false)
  const plan = SIZES[size] ?? SIZES.medium
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.setAttribute('data-celebration', size)
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '2147483000' })
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const w = window.innerWidth, h = window.innerHeight
  canvas.width = w * ratio
  canvas.height = h * ratio
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) { canvas.remove(); return Promise.resolve(false) }
  ctx.scale(ratio, ratio)
  const pieces = []
  const launch = (cx, cy, count) => {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * plan.spread
      const speed = 7 + Math.random() * 9
      pieces.push({ x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
        w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, color: COLORS[(Math.random() * COLORS.length) | 0], life: 0 })
    }
  }
  const at = origin ?? { x: w / 2, y: h * 0.7 }
  for (let b = 0; b < plan.bursts; b++) {
    const spot = b === 0 ? at : { x: w * (0.2 + 0.6 * Math.random()), y: h * (0.5 + 0.3 * Math.random()) }
    setTimeout(() => launch(spot.x, spot.y, Math.round(plan.pieces / plan.bursts)), b * 260)
  }
  return new Promise((resolve) => {
    const started = performance.now()
    const frame = (now) => {
      ctx.clearRect(0, 0, w, h)
      for (const p of pieces) {
        p.life += 1
        p.vy += 0.28
        p.vx *= 0.985
        p.x += p.vx
        p.y += p.vy
        p.r += p.vr
        ctx.save()
        ctx.globalAlpha = Math.max(0, 1 - p.life / 150)
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r)))
        ctx.restore()
      }
      if (now - started < 2600 + plan.bursts * 260) requestAnimationFrame(frame)
      else { canvas.remove(); resolve(true) }
    }
    requestAnimationFrame(frame)
  })
}
