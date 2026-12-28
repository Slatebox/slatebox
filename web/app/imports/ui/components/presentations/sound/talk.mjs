// A slate's sound while it is presented: fetches and prepares the music and the transition sounds, starts them in a press, and
// joins them to the camera (player.mjs). Whatever fails here leaves the talk as it is without sound: a made piece that can't
// be fetched becomes our own score, and a browser that gives no sound says so once. Fetched when sound is turned on.
//
//   createTalkSound({ part, up, win }) → { apply(sound), mute(on), step(index, count), tryOut(set), tryMusic(one), hush(), close(), hooks }
//     part(id, index)   → a promise of one part of a piece that was made, for this slate or for the bank, as base64
//     up                → whether the drawing stands in 3D already
//     apply answers { ok, plays: 'own' | 'made' | 'bank' | 'none', say }
import { FIRST_PIECE, standIn } from '../../../../api/common/bank-pieces.mjs'
import { CUES } from '../../../../api/common/item-sound.mjs'
import { cleanSlateSound, STEP_DB } from '../../../../api/common/slate-sound.mjs'
import { unpackSound } from '../../../../api/common/sound-pack.mjs'
import { bankEffects, tryOut } from './bank.mjs'
import { scoreMusic } from './music.mjs'
import { createPlaces } from './places.mjs'
import { createPlayer, pageClock } from './player.mjs'
import { FIRST_LIGHT } from './score.mjs'
import { loadScore } from './scores/index.mjs'
import { songMusic } from './song.mjs'

/** How loud a piece is meant to be, in LUFS: as our own score is. And all of it together, as a factor. */
export const LOUD = -20
/** In a talk somebody speaks over it, so all music is this many dB under how it plays in a film; a person can turn it up or down from there. */
const BED = -6
/** Seconds at the last step before the music comes to its close, when nobody goes on. */
const CLOSES = 7
/** Where a score of ours is named beside a made piece, that one plays at once and the piece takes over when it is there; after so many seconds it is not waited for any more. */
const WAITS = 20
/** A talk that never rises is only calm music, and that fades after a minute: a step after so many seconds begins it again. */
const FADED = 58
export const NO_SOUND = 'This browser gives no sound now. The presentation plays without it.'
export const NOT_THERE = 'The music could not be loaded. Slatebox music plays.'

/** Seconds of a piece of ours that are played to choose by: flat first, then as it is in 3D. A made one comes ready cut (server/sound/sample.mjs). */
const TRIES = [4, 9.5]

const bytesOf = (base64) => { const text = atob(base64), out = new Uint8Array(text.length); for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i); return out }
const turn = () => new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); done() }; port2.postMessage(0) })
/** The page gets a turn once drawing has gone on for 5 ms: the camera never waits for the music. */
const paced = (win) => { let since = win.performance.now(); return async () => { if (win.performance.now() - since > 5) { await turn(); since = win.performance.now() } } }

/** All parts of a made piece, four at a time. */
export async function fetchTrack(track, part) {
  const parts = new Array(track.pieces)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(4, track.pieces) }, async () => { while (next < track.pieces) { const index = next; next += 1; parts[index] = bytesOf(await part(track.id, index)) } }))
  const data = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0))
  let at = 0
  for (const one of parts) { data.set(one, at); at += one.length }
  return unpackSound(data, track.frames)
}

export function createTalkSound({ part, up = false, win = globalThis.window, Context = win.AudioContext ?? win.webkitAudioContext }) {
  let ctx = null, out = null, tried = null, tries = 0, player = null, music = null, effects = null, places = null, seen = null, plays = null, score = FIRST_LIGHT, has = '', moved = 0, closing = 0, trying = null, used = null, hushed = false, ended = false, muted = false, over = false, asked = 0, coming = null, cues = null
  const now = () => win.performance.now()

  async function open() {
    if (!ctx) {
      ctx = new Context({ latencyHint: 'interactive' })
      out = ctx.createGain(); out.connect(ctx.destination)
    }
    // some browsers neither start it nor say no
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((_, no) => { win.setTimeout(() => no(new Error('the sound engine does not start')), 2500) })])
  }
  const songOf = (sound) => {
    const key = `${sound.music}:${sound.track.id}`
    if (coming?.key !== key) {
      const made = songMusic({ name: sound.music, piece: sound.music === 'bank' ? sound.piece : null, bpm: sound.track.bpm, parts: sound.track.parts, level: LOUD - sound.track.loud, sound: () => fetchTrack(sound.track, part) })
      const mine = (coming = { key, song: made.load(ctx).then(() => made) })
      // one that did not come is asked for again the next time
      mine.song.catch(() => { if (coming === mine) coming = null })
    }
    return coming
  }
  /** Takes the place of our score at a bar line, once it is there and nothing moves. If it comes too late, or not at all, our score goes on, and nobody is told. */
  async function takeOver(sound, here) {
    const since = now(), { key, song } = songOf(sound), sleep = (ms) => new Promise((done) => { win.setTimeout(done, ms) })
    let made, next
    try { made = await song; next = bankEffects(sound.effects, { bells: FIRST_LIGHT.bells }); await next?.load(ctx) } catch { return }
    if (now() - since > WAITS * 1000) return
    for (;;) {
      if (!here()) return
      // our own last chord is let ring: after it, only somebody who goes on hears the other
      const turn_ = ended ? null : now() - moved > FADED * 1000 ? { part: null } : player.turnAt()
      if (turn_) {
        music = made; effects = next; plays = key; score = FIRST_LIGHT; has = JSON.stringify([sound.effects, score.bells])
        player.use({ music, effects, places, ...turn_ }); used = { music, effects, level: sound.level }
        return
      }
      await sleep(ended ? 400 : 60)
    }
  }
  async function prepare(asks) {
    const fetched = asks.music === 'made' || asks.music === 'bank', key = fetched && asks.track ? `${asks.music}:${asks.track.id}` : null
    // our own score first, where one is named: nobody waits for a file
    const early = Boolean(key && asks.own && plays !== key && (!player || plays === `own:${asks.own}`)), sound = early ? { ...asks, music: 'own', piece: asks.own } : asks
    let say = '', which = fetched && (early || !key) ? 'own' : sound.music
    const own = () => (standIn(sound.piece) === FIRST_PIECE ? 'own' : `own:${standIn(sound.piece)}`)
    let wants = which === 'own' ? own() : key ?? which
    if (wants !== plays) {
      let made = null
      if (which === 'made' || which === 'bank') {
        try { made = await songOf(sound).song } catch { made = null; which = 'own'; wants = own(); say = NOT_THERE }
      }
      if (which === 'own') { score = await loadScore(sound.piece); made = scoreMusic(score, { pause: paced(win) }); await made.load(ctx) } else score = FIRST_LIGHT
      music = made; plays = wants
    }
    if (!places) { places = createPlaces({ pause: paced(win) }); await places.load(ctx) }
    const set = JSON.stringify([sound.effects, score.bells])
    if (set !== has) { effects = bankEffects(sound.effects, { bells: score.bells }); await effects?.load(ctx); has = set }
    return { plays: which, say, early }
  }
  /** The slate's sound, from now on. The first time in a press: a browser lets nothing sound before one. */
  async function apply(value) {
    const sound = { ...cleanSlateSound(value), track: value?.track ?? null }, turnOf = (asked += 1)
    try {
      await open()
      const { early, ...said } = await prepare(sound)
      // asked again, or left, while it was loading: the last one counts
      if (over || turnOf !== asked) return { ok: true, ...said }
      const first = !player
      player ??= createPlayer({ ctx, out, clock: pageClock(ctx, win) })
      player.volume(BED + STEP_DB * sound.level)
      // Louder and quieter are never more than that: music that has faded away stays silent, and is that loud when it comes back.
      // So are other transition sounds. The same choice pressed once more, or sound that was off, begins the music again.
      const same = used?.music === music && used?.effects === effects, only = used?.music === music && (used.effects !== effects || used.level !== sound.level)
      const again = hushed || (!only && (ended || now() - moved > FADED * 1000))
      if (first || !same || again) player.use({ music, effects, places, again })
      // before the first bar, and after the last chord, using it is not enough to hear it
      if (first || (again && ended)) { player.begin(now() + 60); moved = now(); ended = false }
      if (first && seen) player.onAir(seen)
      if (first && up) player.onMove({ kind: 'still', up: true })
      used = { music, effects, level: sound.level }; hushed = false
      if (muted) player.mute(true)
      cues = sound.cues ?? null
      if (early) void takeOver(sound, () => !over && turnOf === asked)
      return { ok: true, ...said }
    } catch (error) {
      console.warn('no sound:', error?.message)
      return { ok: false, plays: 'none', say: NO_SOUND }
    }
  }
  const api = {
    apply,
    /** With the camera (livePresenter.mjs `sound`): nothing here ever holds it up. */
    hooks: {
      timeFor: (kind, usual, more) => (player && !muted ? player.timeFor(kind, usual, more) : usual),
      onMove(move) {
        const { kind } = move
        if (kind === 'lift' || kind === 'move') up = true; else if (kind === 'settle' || (kind === 'cut' && move.up === false)) up = false; else if (kind === 'still') up = Boolean(move.up)
        if (!player) return
        if ((kind === 'flight' || kind === 'slide') && now() - moved > FADED * 1000) player.begin(now() + 250)
        moved = now(); ended = false
        player.onMove({ ...move, cue: CUES[cues?.[move.step]] })
      },
      /** A talk that goes to each thing: how long each has in a run, what is called and when, and what the air is (player.mjs). */
      runFor: (count, usual, more) => (player && !muted ? player.runFor(count, usual, more) : { each: usual, first: more?.first ?? usual }),
      onCall(call) { player?.onCall(call) },
      onAir(what) { seen = what; player?.onAir(what) },
    },
    get up() { return up },
    get plays() { return plays },
    /** When the last move was seen to land and when it is heard, for checks (player.mjs `last`). */
    get last() { return player ? { ...player.last } : null },
    /** `soft`: it was muted by a press, and comes back where the music is by then. */
    mute(on) { if (trying?.music) api.hush(); muted = on; hushed ||= on; player?.mute(on); return muted },
    /** Which step is shown: at the last one the music comes to its own end, unless somebody goes on. */
    step(index, count) {
      win.clearTimeout(closing)
      // with less motion no move is told: the music that has faded comes back with the step itself
      if (player && index >= 0 && now() - moved > FADED * 1000) { player.begin(now() + 60); moved = now(); ended = false }
      if (count > 1 && index === count - 1) closing = win.setTimeout(() => { player?.finish(now() + 400); moved = -Infinity; ended = true }, CLOSES * 1000)
    },
    /** One set of the bank, played once: also while nothing else sounds. → a promise of the seconds it takes */
    async tryOut(set) {
      api.hush()
      await open()
      const one = bankEffects({ ...set }, { bells: FIRST_LIGHT.bells })
      if (!one) return 0
      await one.load(ctx)
      trying = tryOut({ ctx, out, effects: one })
      return trying.seconds
    },
    /**
     * A few seconds of a piece of music, calm and then full, as loud as this talk would have it: { piece } one of ours, or { sample } the
     * promise of a made one's { data, loud }: the engine is started in the press itself, not when that arrives. What plays here is silent meanwhile. → a promise of the seconds it takes; 0 when something else was asked for by then
     */
    async tryMusic({ piece, sample = null, level = 0 }) {
      api.hush()
      const mine = (tries += 1)
      await open()
      const { data = null, loud = LOUD } = (await sample) ?? {}
      if (over || mine !== tries) return 0
      let seconds = 0, stop = null
      const gain = ctx.createGain(); gain.gain.value = 10 ** ((BED + STEP_DB * level) / 20)
      if (data) {
        const bytes = bytesOf(data), { left, right, rate } = unpackSound(bytes, bytes.length), buffer = ctx.createBuffer(2, left.length, rate), source = ctx.createBufferSource()
        buffer.copyToChannel(left, 0); buffer.copyToChannel(right, 1)
        source.buffer = buffer; gain.gain.value *= 10 ** ((LOUD - loud) / 20)
        source.connect(gain); source.start(); seconds = buffer.duration; stop = () => source.stop(ctx.currentTime + 0.06)
      } else {
        if (tried?.piece !== piece) { const music_ = scoreMusic(await loadScore(piece), { pause: paced(win) }); await music_.load(ctx); if (over || mine !== tries) return 0; tried = { piece, music: music_ } }
        const { music: one } = tried, at = ctx.currentTime + 0.06, bars = Math.max(1, Math.round(TRIES[0] / one.bar)), turns = at + bars * one.bar, ends = at + TRIES[1]
        one.connect(gain); one.play('calm', at, { now: ctx.currentTime, fresh: true }); one.play('walk', turns, { now: turns - 0.2, step: 2 })
        gain.gain.setValueAtTime(gain.gain.value, ends - 0.6); gain.gain.linearRampToValueAtTime(0, ends)
        seconds = TRIES[1]; stop = () => one.stop(ctx.currentTime, 0.06)
      }
      if (over || mine !== tries) { stop(); return 0 }
      gain.connect(out); player?.mute(true)
      const back = win.setTimeout(() => api.hush(), seconds * 1000)
      trying = { music: true, stop() { win.clearTimeout(back); try { stop() } catch { /* over */ } const was = gain; win.setTimeout(() => was.disconnect(), 150); if (!over) player?.mute(muted) } }
      return seconds
    },
    hush() { tries += 1; trying?.stop(); trying = null },
    close() { over = true; win.clearTimeout(closing); api.hush(); player?.close(); const old = ctx; ctx = null; player = null; if (old) win.setTimeout(() => { old.close().catch(() => {}) }, 250) },
  }
  return api
}
