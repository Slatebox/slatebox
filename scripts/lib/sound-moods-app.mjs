// The page with the ready moods (scripts/sound-moods.mjs), in the browser: each piece calm and full, on the app's own player
// (sound/song.mjs), and a mark for the ones somebody likes. window.HELD: [{ id, name, wish, plays, track, data }], inside the file.
import { songMusic } from '../../web/app/imports/ui/components/presentations/sound/song.mjs'
import { unpackSound } from '../../web/app/imports/api/common/sound-pack.mjs'

const moods = window.HELD, KEPT = 'slatebox-moods', LOUD = -20
const $ = (id) => document.getElementById(id), bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
let ctx = null, out = null, meter = null, on = null, timer = 0, asked = 0, liked = []
try { liked = JSON.parse(localStorage.getItem(KEPT) ?? '[]').filter((id) => moods.some((one) => one.id === id)) } catch { /* nothing was kept */ }
const say = (words) => { $('say').textContent = words }
const named = () => moods.filter(({ id }) => liked.includes(id))

function paint() {
  for (const one of document.querySelectorAll('[data-play]')) one.setAttribute('aria-pressed', String(on?.id === one.dataset.mood && on.part === one.dataset.play))
  for (const one of document.querySelectorAll('[data-like]')) { const yes = liked.includes(one.dataset.like); one.setAttribute('aria-pressed', String(yes)); one.querySelector('path').setAttribute('fill', yes ? 'currentColor' : 'none') }
  for (const one of document.querySelectorAll('article')) one.classList.toggle('on', on?.id === one.id)
  $('stop').disabled = !on; $('copy').disabled = !liked.length
  $('count').textContent = liked.length ? `${liked.length} marked` : 'None marked yet'
}
const pieces = new Map()
/** A piece is unpacked once, when it is first heard. */
function pieceOf(mood) {
  if (!pieces.has(mood.id)) pieces.set(mood.id, (async () => {
    const music = songMusic({ name: mood.id, bpm: mood.track.bpm, parts: mood.track.parts, level: LOUD - mood.track.loud, sound: async () => unpackSound(bytes(mood.data), mood.track.frames) }), gain = ctx.createGain()
    gain.connect(out); music.connect(gain); await music.load(ctx)
    return music
  })())
  return pieces.get(mood.id)
}
function stop() { clearInterval(timer); on?.music.stop(ctx.currentTime, 0.4); on = null }
async function play(mood, part) {
  if (on?.id === mood.id && on.part === part) { stop(); say('Stopped.'); paint(); return }
  const turn = (asked += 1)
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); meter = ctx.createAnalyser(); meter.fftSize = 8192; out.connect(meter); out.connect(ctx.destination) }
  await ctx.resume(); if (!pieces.has(mood.id)) say('One moment.')
  const music = await pieceOf(mood)
  if (turn !== asked) return
  const same = on?.id === mood.id
  if (!same) stop()
  clearInterval(timer)
  on = { id: mood.id, part, music }
  // in a talk the calm part fades after a minute without a press; here it is told again that somebody listens
  const go = () => music.play(part === 'calm' ? 'calm' : 'walk', ctx.currentTime + 0.12, { now: ctx.currentTime, step: 2 })
  go(); timer = setInterval(go, 20000)
  say(same ? `${mood.name}: the ${part} part comes in at the next bar.` : `Playing ${mood.name}, ${part}.`); paint()
}
function like(id) { liked = liked.includes(id) ? liked.filter((one) => one !== id) : [...liked, id]; try { localStorage.setItem(KEPT, JSON.stringify(liked)) } catch { say('This browser does not keep your marks. Copy them before you close the page.') } paint() }
async function copy() {
  const text = `My favorite moods: ${named().map(({ name }) => name).join(', ')}.`
  try { await navigator.clipboard.writeText(text) } catch {
    const field = document.createElement('textarea'); field.value = text; document.body.append(field); field.select(); const done = document.execCommand('copy'); field.remove()
    if (!done) { say(text); return }
  }
  say(`Copied. ${text}`)
}
for (const mood of moods) {
  for (const part of ['calm', 'full']) document.querySelector(`[data-mood="${mood.id}"][data-play=${part}]`).onclick = () => { play(mood, part).catch((error) => { console.error(error); say('This browser could not play it.') }) }
  document.querySelector(`[data-like="${mood.id}"]`).onclick = () => like(mood.id)
}
$('stop').onclick = () => { stop(); say('Stopped.'); paint() }; $('copy').onclick = copy
paint()
/** For the check of the page: how loud it is now, in dB. */
window.moods = { loud() { if (!meter) return -120; const all = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(all); return 10 * Math.log10(all.reduce((sum, v) => sum + v * v, 0) / all.length + 1e-12) }, playing: () => on && { id: on.id, part: on.part, plan: on.music.plan(), now: ctx.currentTime } }
