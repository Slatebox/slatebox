// The page of scripts/library-sound.mjs, in the browser: presentations of the library on the live presenter and 3D stage, with the
// app's own sound (sound/talk.mjs) as somebody signed out hears it, and everything that goes to the speakers kept.
import { Slatebox } from 'slateboxjs'
import { mountSolidView } from 'solid-view'
import { createSolidEngine } from '../../web/app/imports/api/client/solidEngine.mjs'
import { mountPresentation } from '../../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import { mountLift } from '../../web/app/imports/ui/components/presentations/liftStage.mjs'
import { createTalkSound } from '../../web/app/imports/ui/components/presentations/sound/talk.mjs'

const { talks, worker } = window.HELD, bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const workerAt = URL.createObjectURL(new Blob([new TextDecoder().decode(bytes(worker))], { type: 'text/javascript' }))
const KEEP = 'registerProcessor("keep", class extends AudioWorkletProcessor { process([input]) { if (input[0]) this.port.postMessage([currentTime, input[0].slice(), (input[1] || input[0]).slice()]); return true } })'
const rest = (ms) => new Promise((done) => { setTimeout(done, ms) }), until = async (is, ms) => { const end = performance.now() + ms; while (performance.now() < end && !is()) await rest(20) }
const text = (floats) => { const raw = new Uint8Array(floats.buffer); let out = ''; for (let i = 0; i < raw.length; i += 32768) out += String.fromCharCode(...raw.subarray(i, i + 32768)); return btoa(out) }

/** Plays one from its first step to its last. steps: how long each stays, in ms; early: steps whose Next is pressed that long after they set out. */
window.playOne = async (slug, { stays = null, early = {}, back = null } = {}) => {
  const { slate, deck, sound: named } = talks[slug], kept = [], moves = []
  let ctx = null
  class Kept extends AudioContext { constructor(how) { super(how); ctx = this } }
  const real = AudioNode.prototype.connect
  let node = null
  AudioNode.prototype.connect = function connect(to, ...more) { if (ctx && to === ctx.destination && node && this !== node) real.call(this, node); return real.call(this, to, ...more) }
  // the keeper has to stand before the first note: the talk opens its engine inside apply, so one is opened here first and handed over
  const first = new Kept({ latencyHint: 'interactive' }); await first.audioWorklet.addModule(URL.createObjectURL(new Blob([KEEP], { type: 'text/javascript' })))
  node = new AudioWorkletNode(first, 'keep', { channelCount: 2, channelCountMode: 'explicit' }); node.port.onmessage = ({ data: [at, left, right] }) => { kept.push({ at, left, right }) }
  const quiet = first.createGain(); quiet.gain.value = 0; real.call(real.call(node, quiet) && quiet, first.destination)
  const sound = createTalkSound({ part: async () => { throw new Error('no bank here') }, Context: function handed() { return first } })
  const hooks = { ...sound.hooks, onMove(move) { sound.hooks.onMove(move); if (move.kind !== 'still' && move.kind !== 'cut') moves.push({ ...sound.last, kind: move.kind, step: move.step ?? null, at: move.at, ms: move.ms }) } }
  document.getElementById('host').replaceChildren()
  const presenter = await mountPresentation({ host: document.getElementById('host'), Slatebox, deck, slateJSON: slate, reduced: false, sound: hooks, lift: { load: async () => ({ mountLift: (stage) => mountLift(stage), mountView: mountSolidView, engine: createSolidEngine({ files: { worker: workerAt }, WorkerClass: class extends Worker { constructor(url) { super(url) } } }) }) } })
  await presenter.goTo(0, { instant: true }); sound.step(0, deck.steps.length)
  const said = await sound.apply(named), zero = first.currentTime, page = performance.now(); let went = []
  const go = async (to, wait) => { const from = performance.now(); went.push({ to: deck.steps[to].id, at: from - page }); const moving = presenter.goTo(to); sound.step(to, deck.steps.length); if (wait) await rest(wait); else { await moving; await until(() => performance.now() - from > (stays?.[to] ?? deck.steps[to].duration ?? 6000), 60000) } }
  await rest(stays?.[0] ?? deck.steps[0].duration ?? 5000)
  for (let to = 1; to < deck.steps.length; to += 1) { await go(to, early[deck.steps[to].id]); if (back === deck.steps[to].id) { await go(to - 1); await go(to) } }
  await rest(7000 + 6500)
  presenter.destroy(); sound.close(); AudioNode.prototype.connect = real
  const from = kept.filter(({ at }) => at >= zero), size = from.reduce((sum, { left }) => sum + left.length, 0), left = new Float32Array(size), right = new Float32Array(size)
  let i = 0, gaps = 0, was = null; for (const one of from) { if (was !== null && one.at - was > 0.0045) gaps += 1; was = one.at; left.set(one.left, i); right.set(one.right, i); i += one.left.length }
  return { said, plays: said.plays, rate: first.sampleRate, left: text(left), right: text(right), gaps, went, moves: moves.map((one) => ({ ...one, at: Math.round(one.at - page), seen: Math.round(one.seen - page), heard: Math.round(one.heard - page) })) }
}
window.isReady = true
