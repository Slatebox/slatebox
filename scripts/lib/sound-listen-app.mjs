// The listening page (scripts/sound-listen.mjs), in the browser: a talk on the live presenter and 3D stage with the app's own
// sound (sound/talk.mjs) and a few pieces of music to change between, and a button for each set of transition sounds.
// window.HELD: { talk, worker, songs: { id: { name, about, track, data } } }, all inside the file.
import { Slatebox } from 'slateboxjs'
import { mountPresentation } from '../../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import { mountLift } from '../../web/app/imports/ui/components/presentations/liftStage.mjs'
import { createSolidEngine } from '../../web/app/imports/api/client/solidEngine.mjs'
import { createTalkSound } from '../../web/app/imports/ui/components/presentations/sound/talk.mjs'
import { LEVELS, LOUDNESS } from '../../web/app/imports/api/common/slate-sound.mjs'
import { SOUND_SETS } from '../../web/app/imports/api/common/sound-bank.mjs'
import { mountSolidView } from 'solid-view'

const { talk, worker, songs } = window.HELD, $ = (id) => document.getElementById(id)
const PART = 768 * 1024, bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const workerAt = URL.createObjectURL(new Blob([new TextDecoder().decode(bytes(worker))], { type: 'text/javascript' }))
const music = { ...Object.fromEntries(Object.entries(songs).map(([id, one]) => [id, { ...one, sound: { music: 'made', made: { id, name: one.name, wish: '' }, track: { id, ...one.track, pieces: Math.ceil((one.data.length * 3) / 4 / PART) } } }])), own: { name: 'Slatebox music', about: 'Our own score', sound: { music: 'own', made: null } }, none: { name: 'No music', about: 'Only the transition sounds', sound: { music: 'none', made: null } } }
const held = { music: Object.keys(music)[0], set: 'slatebox', level: 0, heard: false }
// a part is a whole number of three bytes, so that its base64 is a cut of the whole's
const part = async (id, index) => { const all = songs[id].data, size = PART / 3 * 4; return all.slice(index * size, (index + 1) * size) }
const sound = createTalkSound({ part })
const soundNow = () => ({ on: true, ...music[held.music].sound, level: held.level, effects: { set: held.set } })
let presenter = null, lift = null, timers = [], stopped = 0
const steps = talk.deck.steps.length, say = (words) => { $('say').textContent = words }

function paint() {
  document.querySelectorAll('[data-music]').forEach((one) => one.setAttribute('aria-pressed', String(one.dataset.music === held.music)))
  document.querySelectorAll('[data-use]').forEach((one) => one.setAttribute('aria-pressed', String(one.dataset.use === held.set)))
  $('sound').setAttribute('aria-pressed', String(held.heard)); $('sound').textContent = held.heard ? 'Sound is on' : 'Turn sound on'
  $('back').disabled = !presenter || presenter.index() === 0; $('next').disabled = !presenter || presenter.index() === steps - 1
  $('level').textContent = `Volume: ${LOUDNESS[held.level] ?? 'normal'}`; $('quieter').disabled = held.level <= LEVELS[0]; $('louder').disabled = held.level >= LEVELS[1]
  $('where').textContent = presenter ? `Step ${presenter.index() + 1} of ${steps}` : ''
}
async function hear() {
  $('sound').disabled = true; say('One moment.')
  sound.mute(false)
  const { ok, say: said } = await sound.apply(soundNow())
  held.heard = ok; $('sound').disabled = false; say(ok ? said || `Playing: ${music[held.music].name}.` : said); paint()
  return ok
}
const halt = () => { timers.forEach(clearTimeout); timers = [] }
async function go(to) { if (to < 0 || to >= steps) return; const moving = presenter.goTo(to); sound.step(to, steps); await moving; paint() }
async function alone() {
  halt()
  if (!held.heard && !(await hear())) return
  document.querySelectorAll('video').forEach((film) => film.pause())
  await go(0); await lift?.warm(1); await lift?.warm(2)
  let at = 6000
  for (let to = 1; to < steps; to += 1) { const step = to; timers.push(setTimeout(() => { void go(step) }, at)); at += to === steps - 1 ? 0 : 9000 }
  timers.push(setTimeout(() => say('The end: the music closes by itself.'), at + 7000))
}
const button = (into, attrs, words, about) => { const one = document.createElement('button'); for (const [k, v] of Object.entries(attrs)) one.setAttribute(k, v); const b = document.createElement('b'); b.textContent = words; one.append(b); if (about) { const small = document.createElement('small'); small.textContent = about; one.append(small) } into.append(one); return one }
for (const [id, { name, about }] of Object.entries(music)) button($('music'), { 'data-music': id }, name, about).onclick = async () => { held.music = id; paint(); await hear() }
let playing = null
for (const { id, name, about } of SOUND_SETS) {
  const row = document.createElement('div'); row.className = 'set'; $('bank').append(row)
  const words = document.createElement('div'); words.innerHTML = '<b></b><small></small>'; words.children[0].textContent = name; words.children[1].textContent = about; row.append(words)
  if (id !== 'none') { const play = button(row, { 'data-play': id, 'aria-label': `Play ${name}` }, 'Play'); play.onclick = async () => { clearTimeout(stopped); if (playing) playing.firstChild.textContent = 'Play'; if (playing === play) { sound.hush(); playing = null; return } playing = play; play.firstChild.textContent = 'Stop'; try { const long = await sound.tryOut({ set: id }); stopped = setTimeout(() => { play.firstChild.textContent = 'Play'; playing = null }, long * 1000) } catch { play.firstChild.textContent = 'Play'; playing = null } } }
  button(row, { 'data-use': id, 'aria-label': `Use ${name} in the talk` }, 'Use in the talk').onclick = async () => { held.set = id; paint(); if (held.heard) await hear() }
}
$('sound').onclick = async () => { if (held.heard) { held.heard = false; sound.mute(true); say('Sound is off.'); paint() } else await hear() }
for (const [id, by] of [['quieter', -1], ['louder', 1]]) $(id).onclick = async () => { held.level += by; paint(); if (held.heard) await hear() }
$('back').onclick = () => { halt(); void go(presenter.index() - 1) }; $('next').onclick = () => { halt(); void go(presenter.index() + 1) }; $('alone').onclick = alone
document.addEventListener('keydown', (event) => { if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest('video')) return; const run = { ArrowRight: $('next'), ArrowLeft: $('back'), m: $('sound') }[event.key]; if (run && !run.disabled) { event.preventDefault(); run.click() } })
document.querySelectorAll('video').forEach((film) => { film.onplay = () => { halt(); if (held.heard) { held.heard = false; sound.mute(true); say('Sound is off while a film plays.'); paint() } } })
presenter = await mountPresentation({ host: $('host'), Slatebox, deck: talk.deck, slateJSON: talk.slate, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, sound: sound.hooks, lift: { load: async () => ({ mountLift: (stage) => (lift = mountLift(stage)), mountView: (host, options) => mountSolidView(host, options), engine: createSolidEngine({ files: { worker: workerAt }, WorkerClass: Worker }) }) } })
await presenter.goTo(0, { instant: true })
paint(); window.listen = { sound, held, go, alone, presenter }
