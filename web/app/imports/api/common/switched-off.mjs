// "No music or 3D", "turn off the sound and the 3D": two switches in one sentence, for the box that refines a presentation.
// Each alone has its reader (lift-ask.mjs, slate-sound.mjs); this one only parts the sentence and lets them read. It takes a
// sentence that is nothing but switches, from its first word to its last. Any other goes on to them, and to being asked back
// about: "no music and 3D" may want the 3D. Pure.
//
//   switchedOff(text, sound) → { lift, change } | null     lift: what liftAsk says of the 3D part; change: what the sound is set to
//   takesBack(was, change) → what puts the sound back as it was, or null where a change is no switch or nothing was heard
import { liftAsk } from './lift-ask.mjs'
import { refineSound } from './slate-sound.mjs'

const D3 = String.raw`(?:3[- ]?d|three[- ]?d)`, SOUND = String.raw`(?:(?:background\s+)?music|soundtrack|sounds?|audio|sound\s?effects?|transition\s+sounds?)`
const THE = String.raw`(?:(?:the|any|all|my|our)\s+)*`, THING = String.raw`${THE}(?:${D3}|${SOUND})`
const DOES = String.raw`(?:(?:turn|switch|shut)\s+off|stop|disable|remove|drop|kill|get\s+rid\s+of|take\s+(?:out|away))`, NO = String.raw`(?:no|not|without|neither|(?:(?:i|we)\s+)?(?:don't|do\s+not)\s+(?:want|need|play|use))`
const PART = new RegExp(String.raw`^(?:(?<does>${DOES}|turn|switch|shut)\s+|(?<no>${NO})\s+)?(?<thing>${THING})(?<off>\s+(?:off|away))?$`, 'i')
const HAS_3D = new RegExp(String.raw`\b${D3}\b`, 'i'), HAS_SOUND = new RegExp(String.raw`\b${SOUND}\b`, 'i')

/** The things a sentence switches off, each once, or null where it may be about anything else. */
function things(text) {
  const words = String(text ?? '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().replace(/^(?:(?:please|now|just|can you|could you)\s+)+/i, '').replace(/[\s,.!]*(?:\b(?:please|thanks|now|at all|any ?more)[\s,.!]*)*$/i, '')
  if (words.length > 120 || !HAS_3D.test(words) || !HAS_SOUND.test(words)) return null
  const [first, ...rest] = words.split(/\s*(,\s*(?:and|or|nor)\s+|,\s*|\s(?:and|or|nor)\s+|[;&/])\s*/i)
  const parts = [{ said: first }]
  for (let k = 0; k < rest.length; k += 2) parts.push({ by: /or/i.test(rest[k]) ? 'or' : /and|&/i.test(rest[k]) ? 'and' : ',', said: rest[k + 1] })
  const read = parts.map(({ by, said }) => { const one = PART.exec(said)?.groups; return one && { by, thing: one.thing, does: one.does, no: one.no, off: one.off } })
  if (!read.every(Boolean)) return null
  // "turn the music and the 3D off", "music and 3D off": the word at the end is for all of them, where nothing but an "and" stands between
  const half = /^(?:turn|switch|shut)$/i, last = read.at(-1), ends = Boolean(last.off) && read.every(({ by, does, no }, k) => !no && (k ? by !== ',' && !does : !does || half.test(does)))
  let lead = null
  for (const one of read) {
    if (one.does && half.test(one.does) && !one.off && !ends) return null
    if (one.does || one.no) lead = one.no ? 'no' : 'does'
    // a no reaches over an "or" alone; what is done to one is done to the next over an "and" too
    else if (!one.off && !ends && !(lead && (one.by === 'or' || (lead === 'does' && one.by === 'and')))) return null
    else if (one.off) lead = 'does'
  }
  return read.map(({ thing }) => thing.replace(new RegExp(`^${THE}`, 'i'), ''))
}

/** See above. */
export function switchedOff(text, sound = null) {
  const named = things(text)
  const lift = named && liftAsk('turn 3D off', { presenting: true })
  if (!lift) return null
  const changes = named.filter((one) => !HAS_3D.test(one)).map((one) => refineSound(`no ${one}`, sound)?.change)
  if (!changes.length || !changes.every(Boolean)) return null
  // the music and the sounds of the way are all there is
  const change = changes.some(({ on }) => on === false) || (changes.some(({ music }) => music) && changes.some(({ effects }) => effects)) ? { on: false } : Object.assign({}, ...changes)
  return { lift, change }
}

/** See above. was: the slate's sound before it. */
export function takesBack(was, change) {
  if (!was?.on) return null
  if (change?.on === false) return { on: true }
  if (change?.music === 'none' && was.music !== 'none') return was.music !== 'made' && was.piece ? { piece: was.piece } : { music: was.music }
  return change?.effects?.set === 'none' && was.effects?.set !== 'none' && !change.music ? { effects: was.effects } : null
}
