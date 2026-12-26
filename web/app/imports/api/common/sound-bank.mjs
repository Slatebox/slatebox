// The transition sounds a presentation can have: their names, what to say about each, and the words people use for them.
// Small and pure, so the chat, the server and the picker can all hold it. How each one sounds is in
// ui/components/presentations/sound/bank.mjs, which is fetched only when sound is on.
//
// A choice is { set, soft, dark, short }: one of the sets, and small changes to it in steps from -1 to 2 (soft -1 is a little
// louder, dark -1 brighter, short -1 longer). 0 is how the set was made. It is what a slate keeps.
//
//   soundSetAsk(text, was) → { set, soft, dark, short, found }    never throws; `found` says whether anything was understood
//   cleanSoundSet(value)   → a choice, whatever was stored
//   soundSetName(choice)   → "Wood, softer"

const row = (id, name, about, say) => Object.freeze({ id, name, about, say: Object.freeze(say) })
/** In the order they are shown. The first is what a talk has when sound is turned on. `say`: words that mean it, as people write them. */
export const SOUND_SETS = Object.freeze([
  row('slatebox', 'Slatebox', 'Moving air and a soft knock', ['slatebox', 'default', 'original', 'standard', 'usual', 'normal one', 'first one']),
  row('air', 'Soft air', 'Only a breath, no knock', ['soft air', 'air', 'airy', 'breath', 'breathy', 'breeze', 'breezy', 'wind', 'windy', 'whoosh', 'whooshes', 'swoosh', 'swooshes']),
  row('paper', 'Paper', 'A page that turns and lies down', ['paper', 'papery', 'page turn', 'page turning', 'turning page', 'turning pages', 'turning a page', 'cardboard', 'notebook', 'rustle', 'rustling']),
  row('wood', 'Wood', 'Small wooden bars and taps', ['wood', 'wooden', 'woody', 'woodblock', 'wood block', 'marimba', 'xylophone', 'bamboo']),
  row('glass', 'Glass', 'A clear, quiet ring', ['glass', 'glassy', 'crystal', 'crystals', 'chime', 'chimes', 'bell', 'bells', 'ice', 'icy']),
  row('tape', 'Tape', 'A cassette that starts and stops', ['tape', 'cassette', 'lo-fi', 'lofi', 'lo fi', 'vinyl', 'retro', 'vintage', 'old school']),
  row('water', 'Water', 'Drops and small bubbles', ['water', 'watery', 'drop', 'drops', 'droplet', 'droplets', 'drip', 'drips', 'bubble', 'bubbles', 'bubbly', 'rain', 'ocean', 'sea', 'splash']),
  row('piano', 'Felt piano', 'Soft, muted keys', ['felt piano', 'piano', 'keys', 'keyboard']),
  row('synth', 'Low synth', 'A warm, low hum', ['low synth', 'synth', 'synths', 'synthesizer', 'electronic', 'electro', 'techno', 'hum', 'humming', 'bass', 'bassy']),
  row('none', 'None', 'No transition sounds', ['none', 'nothing', 'silent', 'silence', 'mute', 'muted', 'no sound', 'no sounds', 'sounds off', 'sound off']),
])
const IDS = SOUND_SETS.map(({ id }) => id)
/** How far each small change goes. */
export const SOUND_CHANGES = Object.freeze({ soft: Object.freeze([-1, 2]), dark: Object.freeze([-1, 2]), short: Object.freeze([-1, 2]) })
const CHANGES = Object.keys(SOUND_CHANGES)

/** A choice that can be played, whatever was stored: an unknown set is the first one, a wild number the nearest step. */
export function cleanSoundSet(value) {
  const from = value && typeof value === 'object' ? value : { set: value }
  const step = (key) => { const [least, most] = SOUND_CHANGES[key], n = typeof from[key] === 'number' ? Math.round(from[key]) : 0; return Math.min(most, Math.max(least, n || 0)) }
  return { set: IDS.includes(from.set) ? from.set : IDS[0], soft: step('soft'), dark: step('dark'), short: step('short') }
}

const SAID = { soft: ['louder', 'softer', 'much softer'], dark: ['brighter', 'darker', 'much darker'], short: ['longer', 'shorter', 'much shorter'] }
/** A choice in words, for the chat and the picker: "Wood, softer and darker". */
export function soundSetName(value) {
  const choice = cleanSoundSet(value), { name } = SOUND_SETS.find(({ id }) => id === choice.set)
  const more = choice.set === 'none' ? [] : CHANGES.filter((key) => choice[key]).map((key) => SAID[key][choice[key] < 0 ? 0 : choice[key]])
  return more.length ? `${name}, ${more.length > 2 ? `${more.slice(0, -1).join(', ')} and ${more.at(-1)}` : more.join(' and ')}` : name
}

// ── words ──
/** What people say for more of each, and for less of it: [the one, the other], each as [plain word, "more" form]. */
const FEEL = {
  soft: [[['soft', 'quiet', 'gentle', 'subtle', 'calm', 'faint', 'light', 'low key', 'discreet'], ['softer', 'quieter', 'gentler', 'subtler', 'calmer', 'fainter', 'lighter', 'less volume', 'volume down', 'tone it down', 'turn it down', 'turn them down']], [['loud', 'strong', 'noisy', 'big', 'heavy', 'bold', 'intense'], ['louder', 'stronger', 'bigger', 'heavier', 'bolder', 'more volume', 'volume up', 'turn it up', 'turn them up']]],
  dark: [[['dark', 'warm', 'muffled', 'dull', 'mellow', 'round', 'deep'], ['darker', 'warmer', 'duller', 'mellower', 'rounder', 'deeper']], [['bright', 'sharp', 'harsh', 'shrill', 'crisp', 'clear', 'high', 'tinny', 'piercing'], ['brighter', 'sharper', 'harsher', 'crisper', 'clearer', 'higher']]],
  short: [[['short', 'quick', 'snappy', 'tight', 'brief', 'dry', 'abrupt'], ['shorter', 'quicker', 'snappier', 'tighter', 'briefer', 'drier', 'faster']], [['long', 'slow', 'echoey', 'drawn out', 'spacious', 'lingering'], ['longer', 'slower', 'more echo', 'more spacious']]],
}
const any = (words) => `(?:${[...words].sort((a, b) => b.length - a.length).map((word) => word.replace(/[-\s]+/g, '[-\\s]?')).join('|')})`
const found = (words) => new RegExp(`\\b${any(words)}\\b`, 'gi')
const SETS = SOUND_SETS.map(({ id, say }) => [id, any(say)])
const NAMES = `(?:${SETS.filter(([id]) => id !== 'none').map(([, words]) => words).join('|')})`
/** A set that is named to be left: "not glass", "instead of wood", "from paper to". */
const LEFT = [
  new RegExp(`\\b(?:instead of|rather than|anything but|other than|except|no more|not|no|without|less|stop(?: the)?|remove(?: the)?|lose(?: the)?|enough|tired of(?: the)?|hate(?: the)?|don'?t (?:like|want|use)(?: the)?)\\s+(?:like\\s+)?(?:the\\s+|a\\s+|any\\s+|so\\s+)?(${NAMES})\\b(?!\\s*(?:instead))`, 'gi'),
  new RegExp(`\\b(?:from|swap|replace|trade|exchange|change)\\s+(?:out\\s+)?(?:the\\s+|this\\s+)?(${NAMES})\\b(?=.{0,30}\\b(?:to|for|with|into|by)\\b)`, 'gi'),
]
const NONE = /\b(?:no|without|zero|kill|stop|remove|drop|mute|silence|disable|(?:turn|switch) off)\s+(?:all\s+|any\s+|the\s+|these\s+|more\s+)*(?:(?:transition|landing|move|movement|camera|extra)\s+)*(?:sounds?|effects?|noises?|sfx|knocks?|whoosh(?:es)?)\b(?!\s+of\b)|\b(?:turn|switch|shut)\s+(?:(?:it|them|this|that|all|everything|the|transition|landing|sounds?|effects?)\s+)+off\b/i
const AGAIN = /\b(?:reset|as (?:it|they) (?:was|were)|start over|undo (?:all )?(?:the )?changes|plain again|normal)\b/i
const OTHER = /\b(?:something|anything|try|give me|use|pick|play)\s+(?:else|different|new|another)\b|\banother\s+(?:one|set|sound)\b|\b(?:next|different|new)\s+(?:one|set|sounds?)\b|\bsurprise me\b/i
const MUCH = /\b(?:much|a lot|lots|way|far|very|really|super|extra|even more|as .{1,12} as possible)\s*$/i

const NOT = /\b(?:too|less|not|no|isn'?t|don'?t(?: (?:be|want|make) ?(?:it|them|that)?)?|nothing|never|without (?:being|getting))\s+(?:so\s+|too\s+|as\s+|very\s+|that\s+|much\s+|any\s+)?$/i

/** How far, and to which side, the words go for one kind of change; null when it is not said. */
function stepOf(text, key) {
  const both = FEEL[key].map(([plain, more], side) => {
    const way = side ? -1 : 1
    let step = 0
    for (const hit of text.matchAll(found([...more, ...plain]))) {
      const before = text.slice(0, hit.index), than = more.some((word) => new RegExp(`^${any([word])}$`, 'i').test(hit[0]))
      // "too dark", "not so dark", "less dark" ask for the other side; "not darker" asks for nothing
      const not = NOT.test(before)
      if (than && not) continue
      step = not ? -way : way * (MUCH.test(before) ? 2 : 1)
    }
    return step
  })
  return both[0] || both[1] || null
}

const SMALL = /\b(?:a|an|the|and|or|but|of|as|to|be|so|too|very|really|much|more|less|not|no|instead|rather|than|like|from|bit|little|lot|touch|slightly|some|even|any|please|kind|sort|made|sounding|sets?|ones?|from)\b/gi
/** Whether words are all about how these sounds are, and nothing else: "wooden", "much softer", "like paper but darker". */
export function onlySoundWords(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 200) return false
  const feel = Object.values(FEEL).flat(2).flat()
  let rest = text.replace(/[‘’]/g, "'")
  for (const [, is] of SETS) rest = rest.replace(new RegExp(`\\b${is}\\b`, 'gi'), ' ')
  return !/[\p{L}\d]/u.test(rest.replace(found(feel), ' ').replace(SMALL, ' '))
}

/**
 * What somebody means by a few words about the transition sounds: "wooden", "softer", "like paper but darker", "not so
 * loud", "none". It reads words that are already known to be about these sounds; whether they are is the chat's to say.
 * `was`: the choice there is now. A set that is named takes its place and keeps the small changes; changes add up, to the
 * end of their range. Words it doesn't know leave everything as it was, with found: false.
 */
export function soundSetAsk(text, was = null) {
  const now = cleanSoundSet(was)
  let words = ''
  try { words = typeof text === 'string' ? text.slice(0, 400).replace(/[“”"’]/g, (c) => (c === '’' ? "'" : ' ')).replace(/\s+/g, ' ').trim() : '' } catch { /* nothing was said, then */ }
  if (!words) return { ...now, found: false }

  if (NONE.test(words)) return { ...now, set: 'none', found: true }
  const left = new Set()
  // the "drops" people don't want in music are not water
  let rest = words.replace(/\b(?:big|huge|heavy|beat|bass)\s+drops?\b/gi, ' ')
  for (const re of LEFT) rest = rest.replace(re, (_, name) => { for (const [id, is] of SETS) if (new RegExp(`^${is}$`, 'i').test(name)) left.add(id); return ' ' })
  // the first set named, by where it stands; of two at one place the longer name ("soft air" is not "air")
  const named = SETS.flatMap(([id, is]) => { const hit = new RegExp(`\\b${is}\\b`, 'i').exec(rest); return hit ? [{ id, at: hit.index, long: hit[0].length }] : [] }).sort((a, b) => a.at - b.at || b.long - a.long)[0]
  const next = { ...now }
  let said = false
  if (named) { next.set = named.id; said = true } else if (left.size || OTHER.test(rest)) {
    // something else than this: the next one on the list that was not turned down
    const real = IDS.filter((id) => id !== 'none' && !left.has(id))
    if (left.has(now.set) || !left.size) next.set = IDS.slice(IDS.indexOf(now.set) + 1).find((id) => real.includes(id) && id !== now.set) ?? real[0]
    said = true
  }
  if (AGAIN.test(rest) || named?.id === IDS[0]) { Object.assign(next, { soft: 0, dark: 0, short: 0 }); said = true }
  // a name is not a change: the "soft" of "soft air", the "low" of "low synth"
  const feel = named ? `${rest.slice(0, named.at)} , ${rest.slice(named.at + named.long)}` : rest
  if (next.set !== 'none') for (const key of CHANGES) {
    const step = stepOf(feel, key)
    if (step) { next[key] = cleanSoundSet({ [key]: next[key] + step })[key]; said = true }
  }
  return { ...next, found: said }
}
