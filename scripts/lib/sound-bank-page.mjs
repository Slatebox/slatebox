// The bank of transition sounds in a browser with nothing else on the page: it works sounds out ahead, as fast as it can,
// for scripts/sound-bank.mjs and scripts/sound-bank-sound.test.mjs (window.bank).
import { bankEffects, tryOut } from '../../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { createPlayer, filmClock } from '../../web/app/imports/ui/components/presentations/sound/player.mjs'
import { LANDS } from '../../web/app/imports/ui/components/presentations/sound/grid.mjs'

const RATE = 48000
const engine = (seconds) => new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE)
/** Both sides after each other, as 32-bit numbers in base64. */
async function packed(ctx) {
  const sound = await ctx.startRendering(), raw = new Uint8Array(sound.length * 8)
  for (const side of [0, 1]) raw.set(new Uint8Array(sound.getChannelData(side).buffer), side * sound.length * 4)
  let text = ''
  for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768))
  return btoa(text)
}
const room = (ctx, effects, out, space) => { const send = ctx.createGain(), echo = ctx.createConvolver(); echo.normalize = false; echo.buffer = effects.echo; send.gain.value = space; out.connect(send).connect(echo).connect(ctx.destination) }

window.bank = {
  LANDS,
  /** One moment by itself, in the room it stands in: part 'way' or 'land' of a move that sets out at .2 s; or 'open' (1.2 s long), or 'bell'. */
  async one({ choice, part, kind = 'lift', ms = 1400, size = 0.6, side = 0.5, seed, seconds = 3.2, bent = 0 }) {
    const ctx = engine(seconds), effects = bankEffects(choice, { seed }), heard = ctx.createGain(), away = ctx.createGain(), at = 0.2
    await effects.load(ctx)
    heard.connect(ctx.destination); room(ctx, effects, heard, part === 'way' ? 0.8 : 0.6)
    if (part === 'open') effects.breath({ out: heard, at, seconds: 1.2 })
    else if (part === 'bell') effects.play({ out: away, hit: heard, at: at - 0.45 * (ms / 1000), move: { kind: 'move', seconds: ms / 1000, size: 0, hops: 1, hits: false, land: 1 } })
    else effects.play({ out: part === 'way' ? heard : away, hit: part === 'land' ? heard : away, at, move: { kind, seconds: ms / 1000, size, side, land: (LANDS[kind] * ms) / 1000, bent } })
    return packed(ctx)
  },
  /** Moves one after another through the real player, as [{ at (ms), kind, ms, size, side, hops }]. */
  async talk({ choice, moves, seconds }) {
    const ctx = engine(seconds), effects = bankEffects(choice), clock = filmClock(), player = createPlayer({ ctx, clock }), lands = []
    await effects?.load(ctx)
    player.use({ music: null, effects })
    for (const move of moves) { clock.set(move.at); player.onMove(move); lands.push(player.last.at) }
    return { sound: await packed(ctx), lands }
  },
  async tried({ choice }) { const ctx = engine(4.6), effects = bankEffects(choice); await effects.load(ctx); tryOut({ ctx, effects, at: 0.05 }); return packed(ctx) },
  /** What a set costs while a presentation runs, in ms: to make ready, and to plan one move. */
  async cost({ choice }) {
    const ctx = engine(60), effects = bankEffects(choice), from = performance.now()
    await effects.load(ctx)
    const ready = performance.now() - from, each = []
    for (let k = 0; k < 24; k += 1) { const t = performance.now(); effects.play({ out: ctx.createGain(), hit: ctx.createGain(), at: k * 2, move: { kind: ['lift', 'move', 'settle'][k % 3], seconds: 1.4, size: 0.8, side: 0.4, hops: k % 3 ? 0 : 3, land: 0.86 } }); each.push(performance.now() - t) }
    return { ready, plan: each.slice(3).sort((a, b) => a - b).at(-4) }
  },
}
