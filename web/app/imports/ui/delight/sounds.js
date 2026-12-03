// Small, satisfying sounds for contributions (ui/delight): made in the page with Web Audio, no files. Off until the
// person turns them on (one setting for every component, kept in this browser).
const KEY = 'slatebox.delight.sounds'
const listeners = new Set()
let context = null

export function soundsOn() {
  try { return window.localStorage.getItem(KEY) === 'on' } catch { return false }
}

export function setSoundsOn(on) {
  try { window.localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* private mode: for this page only */ }
  for (const listener of listeners) listener(Boolean(on))
  if (on) play('pop')
}

/** Hear when the setting changes (another component's toggle): answers the unsubscribe. */
export function onSoundsChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Each sound: its notes (Hz), how long each lasts (s), the gap between them (s), its wave and how loud.
const TONES = {
  tick: { notes: [880], length: 0.06, gap: 0, wave: 'triangle', gain: 0.05 },
  pop: { notes: [660, 990], length: 0.05, gap: 0.04, wave: 'sine', gain: 0.06 },
  chime: { notes: [784, 1175], length: 0.12, gap: 0.07, wave: 'sine', gain: 0.06 },
  soft: { notes: [330, 294], length: 0.1, gap: 0.08, wave: 'sine', gain: 0.04 },
  fanfare: { notes: [523, 659, 784, 1047], length: 0.14, gap: 0.09, wave: 'triangle', gain: 0.06 },
}

/** Play one sound, if sounds are on. Never throws: a page that can't play sound plays none. */
export function play(name) {
  const tone = TONES[name]
  if (!tone || !soundsOn() || typeof window === 'undefined') return false
  try {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) return false
    context = context || new Context()
    if (context.state === 'suspended') context.resume?.()
    const start = context.currentTime + 0.01
    tone.notes.forEach((frequency, i) => {
      const at = start + i * tone.gap
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.type = tone.wave
      osc.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(tone.gain, at + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.length)
      osc.connect(gain).connect(context.destination)
      osc.start(at)
      osc.stop(at + tone.length + 0.02)
    })
    return true
  } catch { return false }
}
