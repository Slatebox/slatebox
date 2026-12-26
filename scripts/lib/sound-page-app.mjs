// The page of scripts/sound-page.mjs, in the browser: the live presenter and the 3D stage as they are in the app, with the
// player of music and effects joined to them. Also what the checks and the film drive (window.room).
import { Slatebox } from 'slateboxjs'
import { mountPresentation } from '../../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import { mountLift } from '../../web/app/imports/ui/components/presentations/liftStage.mjs'
import { createSolidEngine } from '../../web/app/imports/api/client/solidEngine.mjs'
import { createPlayer, filmClock, pageClock } from '../../web/app/imports/ui/components/presentations/sound/player.mjs'
import { scoreMusic } from '../../web/app/imports/ui/components/presentations/sound/music.mjs'
import { FIRST_LIGHT } from '../../web/app/imports/ui/components/presentations/sound/score.mjs'
import { ownEffects } from '../../web/app/imports/ui/components/presentations/sound/effects.mjs'
import * as grid from '../../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { songMusic } from '../../web/app/imports/ui/components/presentations/sound/song.mjs'
import { bankEffects } from '../../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { unpackSound } from '../../web/app/imports/api/common/sound-pack.mjs'
import { mountSolidView } from 'solid-view'

const { talks, worker, songs = {} } = window.HELD
/** How loud a piece of music is meant to be, in LUFS: as our own score is. */
const LOUD = -20
/** Whether this person asked for less motion. */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Mute is remembered in this browser, where it lets a page do that. */
const MUTE = 'slatebox-talk-sound-muted'
const kept = { get mute() { try { return localStorage.getItem(MUTE) === '1' } catch { return false } }, set mute(on) { try { localStorage.setItem(MUTE, on ? '1' : '0') } catch { /* for this visit, then */ } } }
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const workerAt = URL.createObjectURL(new Blob([new TextDecoder().decode(bytes(worker))], { type: 'text/javascript' }))
const engine = () => createSolidEngine({ files: { worker: workerAt }, WorkerClass: class extends Worker { constructor(url) { super(url) } } })
const turn = () => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); done() }; port2.postMessage(0) })
/** The page gets a turn once drawing has gone on for 5 ms. */
const paced = () => { let since = performance.now(); return async () => { if (performance.now() - since > 5) { await turn(); since = performance.now() } } }
/** The sounds, each { music, effects }: made or decoded for one sound engine. */
async function sets(ctx, which = ['ours'], pause = paced()) {
  const all = { silent: { music: null, effects: null } }
  if (which.includes('ours')) all.ours = { music: scoreMusic(FIRST_LIGHT, { pause }), effects: ownEffects({ bells: FIRST_LIGHT.bells }) }
  for (const [name, { track, data }] of Object.entries(songs)) if (which.includes(name)) all[name] = { music: songMusic({ name, bpm: track.bpm, parts: track.parts, level: LOUD - track.loud, sound: async () => unpackSound(bytes(data), track.frames) }), effects: bankEffects({ set: 'slatebox' }) }
  for (const { music, effects } of Object.values(all)) { await music?.load(ctx); await effects?.load(ctx) }
  return all
}

/**
 * A talk's sound without playing it: what happened, or what will, as [{ at (ms), do: 'begin' | 'coming' | 'move' | 'finish' | 'close', … }].
 * → { left, right, rate, moves }
 */
async function render({ which, seconds, events, stays = false, only = null, rate = 48000, bank = null }) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), clock = filmClock(), player = createPlayer({ ctx, clock, stays }), made = (await sets(ctx, [which], null))[which], moves = []
  if (bank) { made.effects = bankEffects(bank); await made.effects?.load(ctx) }
  if (only === 'hits') made.effects = hitsOnly(ctx, made.effects)
  player.use(only === 'effects' || only === 'hits' ? { effects: made.effects } : only === 'music' ? { music: made.music } : made)
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    clock.set(event.at)
    if (event.do === 'begin') player.begin(event.at, event)
    if (event.do === 'coming') player.coming(event.lands, event)
    if (event.do === 'finish') player.finish(event.lands, { ...event, until: seconds * 1000 })
    if (event.do === 'move') { if (event.kind !== 'cut' && !event.by) player.timeFor(event.kind, event.ms, event); player.onMove(event); moves.push({ ...player.last }) }
  }
  const sound = await ctx.startRendering()
  return { left: sound.getChannelData(0), right: sound.getChannelData(1), rate, moves }
}
/** As 16-bit samples in base64: a script takes them from here. */
async function rendered(asked) {
  const { left, right, rate, moves } = await render(asked), data = new Int16Array(left.length * 2), put = (v) => Math.round(Math.max(-1, Math.min(1, v * (asked.gain ?? 1))) * 32767)
  let most = 0, step = 0
  for (let i = 0; i < left.length; i += 1) { data[2 * i] = put(left[i]); data[2 * i + 1] = put(right[i]); most = Math.max(most, Math.abs(left[i]), Math.abs(right[i])); if (i) step = Math.max(step, Math.abs(left[i] - left[i - 1]), Math.abs(right[i] - right[i - 1])) }
  const raw = new Uint8Array(data.buffer)
  let text = ''
  for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768))
  return { pcm: btoa(text), rate, moves, most, step }
}

/** The same effects with nothing heard but the landings: for measuring when those come. */
const hitsOnly = (ctx, effects) => ({ echo: effects.echo, load: effects.load, breath() {}, play: (how) => effects.play({ ...how, out: ctx.createGain() }) })
/** Everything a player gives, kept: [{ at (s of the sound engine), left, right }] */
async function recorder(ctx) {
  const code = 'registerProcessor("keep", class extends AudioWorkletProcessor { process([input]) { if (input[0]) this.port.postMessage([currentTime, input[0].slice(), (input[1] || input[0]).slice()]); return true } })'
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
  const node = new AudioWorkletNode(ctx, 'keep', { channelCount: 2, channelCountMode: 'explicit' }), kept = [], quiet = ctx.createGain()
  quiet.gain.value = 0; node.connect(quiet).connect(ctx.destination)
  node.port.onmessage = ({ data: [at, left, right] }) => { kept.push({ at, left, right }) }
  return { node, kept }
}

const room = {
  ctx: null, player: null, presenter: null, view: null, lift: null, moves: [], which: 'silent', grid, render, rendered, sets, talks, hitsOnly, recorder, pageClock, createPlayer,
  async play(talk = 'system', { sound = true, start = 0 } = {}) {
    room.presenter?.destroy()
    // the last talk's stage is not this one's: whoever waits for a stage waits for the new one
    room.lift = null
    const { slate, deck } = typeof talk === 'string' ? talks[talk] : talk
    room.moves = []
    const hooks = {
      timeFor: (kind, usual, more) => room.player?.timeFor(kind, usual, more) ?? usual,
      onMove: (move) => { room.moves.push({ ...move, from: undefined, to: undefined, frames: move.from && move.to ? [move.from, move.to].map(({ frame, turn: t, tilt }) => ({ frame: { ...frame }, turn: t, tilt })) : null }); room.player?.onMove(move); room.onMove?.(move) },
    }
    room.presenter = await mountPresentation({
      host: document.getElementById('host'), Slatebox, deck, slateJSON: slate, reduced: calm, sound: sound ? hooks : null,
      lift: { load: async () => ({ mountLift: (stage) => (room.lift = mountLift(stage)), mountView: (host, options) => (room.view = mountSolidView(host, options)), engine: engine() }) },
    })
    await room.presenter.goTo(start, { instant: true })
    return deck.steps.length
  },
  /** In the press: a browser lets nothing sound before one. */
  async open(which = ['ours']) {
    room.ctx = new AudioContext({ latencyHint: 'interactive' })
    // some browsers neither start it nor say no
    await Promise.race([room.ctx.resume(), new Promise((_, no) => { setTimeout(() => no(new Error('the sound engine does not start')), 3000) })])
    room.player = createPlayer({ ctx: room.ctx })
    const from = performance.now()
    room.ready = await sets(room.ctx, which)
    room.took = performance.now() - from
    return room.took
  },
  use(which) { room.which = which; room.player?.use(room.ready?.[which] ?? { music: null, effects: null }) },
}
window.room = room

// ── the page a person opens ──
const say = document.getElementById('say'), bar = document.getElementById('bar'), cover = document.getElementById('cover')
if (cover) {
  const paint = () => {
    bar.querySelectorAll('[data-which]').forEach((one) => one.setAttribute('aria-pressed', String(one.dataset.which === room.which)))
    const mute = bar.querySelector('[data-mute]')
    mute.setAttribute('aria-pressed', String(Boolean(room.player?.muted))); mute.textContent = room.player?.muted ? 'Sound is off (M)' : 'Mute (M)'
  }
  const pick = (which) => { if (!room.ready[which]) return; room.use(which); paint() }
  let timers = []
  const halt = () => { timers.forEach(clearTimeout); timers = [] }
  const steps = () => talks.system.deck.steps.length
  async function go(to) { if (to >= 0 && to < steps()) await room.presenter.goTo(to) }
  /** The talk of the film, by itself. */
  async function alone() {
    halt()
    room.player?.use({ music: null, effects: null })
    await room.presenter.goTo(0, { instant: true })
    await room.lift?.warm(1); await room.lift?.warm(2)
    room.use(room.which)
    const from = performance.now() + 150, at = (ms, run) => timers.push(setTimeout(run, from + ms - performance.now()))
    room.player?.begin(from, { from: 1 })
    if (!calm) at(5000, () => room.player?.coming(from + 7500))
    at(6564, () => go(1)); at(11637, () => go(2)); at(19040, () => go(3))
    at(22200, () => room.player?.finish(from + 22500))
  }
  const press = {
    ArrowRight: () => { halt(); void go(room.presenter.index() + 1) }, ArrowLeft: () => { halt(); void go(room.presenter.index() - 1) },
    1: () => pick('ours'), 2: () => pick('silent'), p: alone, m: () => { if (room.player) { kept.mute = room.player.mute(); paint() } },
  }
  Object.assign(press, { ' ': press.ArrowRight, PageDown: press.ArrowRight, PageUp: press.ArrowLeft })
  room.onMove = ({ kind }) => {
    if (kind === 'cut' || kind === 'flight' || kind === 'still' || !room.player) return
    const { seen, heard, by } = room.player.last
    say.textContent = `${{ lift: 'Into 3D', move: 'Across', settle: 'Back to flat' }[kind]}: the hit is set for ${Math.round(heard - seen)} ms after the camera lands. ${by === 'move' ? 'The camera came to the beat.' : 'The music came to the camera.'}`
  }
  let open = false
  const begin = async () => {
    if (open) return
    open = true
    cover.querySelector('p').textContent = 'Drawing the music. One moment.'
    try {
      await room.open()
      if (kept.mute) room.player.mute(true)
    } catch (error) {
      // the talk is what people came for: it goes on without sound
      console.warn('no sound:', error)
      room.player = null; room.ready = { silent: { music: null, effects: null } }
      bar.querySelectorAll('[data-which]:not([data-which=silent]), [data-mute]').forEach((one) => { one.disabled = true })
      say.textContent = 'This browser gives no sound now. The talk plays without it.'
    }
    cover.remove()
    pick(room.player ? 'ours' : 'silent')
    room.player?.begin(performance.now() + 60)
  }
  cover.onclick = begin
  document.getElementById('host').onclick = () => press.ArrowRight()
  bar.onclick = ({ target }) => { const one = target.closest('button'); if (!one || !open || !room.ready) return; if (one.dataset.which) pick(one.dataset.which); else press[one.dataset.key]?.(); one.blur() }
  document.addEventListener('keydown', (event) => {
    const run = press[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (!open || !room.ready) { if (event.key === 'Enter' || event.key === ' ') void begin(); return }
    if (run) { event.preventDefault(); void run() }
  })
  void room.play('system')
}
room.isReady = true
