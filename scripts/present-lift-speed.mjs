// How smoothly a presentation goes into 3D and back, on the computer this runs on (it needs its graphics chip): the time
// from one frame to the next with the display's own limit off, through a lift, a move across in 3D and a settle.
// The gate (docs/3d.md): 200 notes, 95% of frames under 8.3 ms and none over 16.7; 1,000 notes, 95% under 16.7 and none
// over 33; with the processor slowed four times, 200 notes still 95% under 16.7.
// Run: node --import ./scripts/one-engine.mjs scripts/present-lift-speed.mjs   (exit 1: over a limit)
import { missing, openHarness } from './lib/lift-harness.mjs'

if (missing) { console.error(missing); process.exit(2) }
const CASES = [
  { name: 'notes200', slow: 1, most: 8.3, worst: 16.7 },
  { name: 'notes1000', slow: 1, most: 16.7, worst: 33 },
  { name: 'notes200', slow: 4, most: 16.7, worst: Infinity },
]
const harness = await openHarness({ big: true, args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
console.log(harness.renderer)
let over = 0
try {
  for (const { name, slow, most, worst } of CASES) {
    const tab = await harness.page()
    const runs = await tab.evaluate(async (name) => {
      const until = async (is, ms = 20000) => { const end = performance.now() + ms; while (performance.now() < end) { if (is()) return true; await new Promise((r) => setTimeout(r, 20)) } return false }
      const { step } = await window.play(name)
      await window.player.goTo(step); if (!await until(() => window.player.lifted())) return null
      await until(() => false, 1500)
      await window.player.goTo(step - 1); await until(() => !window.player.lifted()); await until(() => false, 2500)
      window.timed = async (to) => {
        const at = []; let on = true
        const each = (now) => { at.push(now); if (on) requestAnimationFrame(each) }
        requestAnimationFrame(each)
        await window.player.goTo(to)
        on = false
        return at.slice(1).map((now, k) => now - at[k])
      }
      return { step }
    }, name)
    if (!runs) { console.log(`${name}: its 3D was not ready in 20 s`); over += 1; await tab.context().close(); continue }
    const wire = await tab.context().newCDPSession(tab)
    if (slow > 1) await wire.send('Emulation.setCPUThrottlingRate', { rate: slow })
    for (const [move, to] of [['lift', runs.step], ['across', runs.step + 1], ['settle', runs.step + 2]]) {
      const frames = (await tab.evaluate((k) => window.timed(k), to)).sort((a, b) => a - b)
      await tab.waitForTimeout(700)
      const at = (share) => frames[Math.min(frames.length - 1, Math.floor(frames.length * share))] ?? 0
      const ok = frames.length > 20 && at(0.95) < most && at(1) < worst
      if (!ok) over += 1
      console.log(`${ok ? 'ok  ' : 'OVER'} ${name}${slow > 1 ? `, processor ${slow}x slower` : ''}, ${move}: ${frames.length} frames, half under ${at(0.5).toFixed(1)}, 95% under ${at(0.95).toFixed(1)}, longest ${at(1).toFixed(1)} ms (limits ${most}, ${worst})`)
    }
    await tab.context().close()
  }
} finally { await harness.close() }
process.exit(over ? 1 : 0)
