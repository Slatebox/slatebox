// The page scripts/film-sound.mjs works a film's sound out in: the player of a talk (sound/player.mjs) on a clock that stands still.
import { pieceOf } from '../../web/app/imports/api/common/bank-pieces.mjs'
import { unpackSound } from '../../web/app/imports/api/common/sound-pack.mjs'
import { bankEffects } from '../../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { scoreMusic } from '../../web/app/imports/ui/components/presentations/sound/music.mjs'
import { createPlaces, PLACES } from '../../web/app/imports/ui/components/presentations/sound/places.mjs'
import { createPlayer, filmClock } from '../../web/app/imports/ui/components/presentations/sound/player.mjs'
import { songMusic } from '../../web/app/imports/ui/components/presentations/sound/song.mjs'
import { loadScore } from '../../web/app/imports/ui/components/presentations/sound/scores/index.mjs'
import { LOUD } from '../../web/app/imports/ui/components/presentations/sound/talk.mjs'

const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
const text = (floats) => { const raw = new Uint8Array(floats.buffer); let out = ''; for (let i = 0; i < raw.length; i += 32768) out += String.fromCharCode(...raw.subarray(i, i + 32768)); return btoa(out) }

/** plan: onStrokes' answer. `only`: 'music' | 'effects' | 'hits', for a check. → { left, right (32-bit, base64), rate, moves } */
window.filmSound = async ({ piece, effects: set, plan, airs = [], words = [], pack = null, only = null, rate = 48000 }) => {
  const ctx = new OfflineAudioContext(2, Math.ceil(plan.seconds * rate), rate), clock = filmClock(), player = createPlayer({ ctx, clock, stays: true }), made = pieceOf(piece)?.by === 'made', score = await loadScore(piece)
  const music = made ? songMusic({ name: piece, piece, bpm: pack.track.bpm, parts: pack.track.parts, level: LOUD - pack.track.loud, sound: async () => unpackSound(bytes(pack.data), pack.track.frames) }) : scoreMusic(score)
  let effects = bankEffects(set, { bells: score.bells })
  const places = createPlaces()
  await music.load(ctx); await effects?.load(ctx); await places.load(ctx, PLACES)
  if (only === 'hits' && effects) { const all = effects; effects = { get echo() { return all.echo }, load() {}, breath() {}, tick() {}, play: (how) => all.play({ ...how, out: ctx.createGain() }) } }
  player.use({ music: only === 'effects' || only === 'hits' ? null : music, effects: only === 'music' ? null : effects, places: only ? null : places })
  const { first, bar, legs, closes, seconds } = plan, events = [], put = (at, run) => events.push({ at: Math.max(0, at), run }), moves = []
  // music that was made begins so far into a bar that a bar line falls on the first landing; ours begins its first bar there
  put(0, () => player.begin(0, { from: made ? Math.ceil(first / bar) - first / bar : 3 }))
  put(first - Math.min(bar, 2.5), () => player.coming(first * 1000, { exact: true }))
  for (const [k, leg] of legs.entries()) {
    const kind = leg.kind, size = leg.size ?? (kind === 'move' ? 0.55 : 0.6)
    put(leg.at, () => { player.onMove({ kind, ms: leg.travel * 1000, at: leg.at * 1000, size, side: leg.side ?? 0, by: 'move', airy: kind === 'lift' ? 0 : -5, heard: leg.lands * 1000, travel: [0, 0.9], thins: leg.answer === true }); moves.push({ kind, seen: (leg.at + (leg.share ?? 0) * leg.travel), heard: leg.lands, at: player.last.at }) })
    for (const at of leg.calls) put(leg.at + 1e-4, () => player.onCall({ kind: 'pass', at: at * 1000, seconds: 0.4, counts: false }))
    if (leg.counts) put(leg.at + 1e-4, () => player.onCall({ kind: 'stop', at: leg.lands * 1000, seconds: Math.min(0.7, leg.travel), counts: true }))
    if (k === legs.length - 1) put(leg.at + 0.1, () => player.finish(leg.lands * 1000, { exact: true, bars: closes, until: seconds * 1000 }))
  }
  for (const { at, until } of words) put(at, () => player.words(at * 1000, until * 1000))
  for (const { at, ...what } of airs) put(at, () => player.onAir(what))
  for (const { at, run } of events.sort((a, b) => a.at - b.at)) { clock.set(at * 1000); run() }
  const sound = await ctx.startRendering()
  return { left: text(sound.getChannelData(0)), right: text(sound.getChannelData(1)), rate, moves }
}
