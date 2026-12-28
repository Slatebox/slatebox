// The sound of a slate's presentation: what is kept, what each person sees of it, and what words in the chat ask of it.
// Small and pure: the page, the chat and the server hold the same one.
//
// Kept for the slate (server/sound/core.mjs), the same for everybody who presents it:
//   { on, music: 'own' | 'made' | 'bank' | 'none', piece?, own?, cues?, level, effects: { set, soft, dark, short }, made: null | { id, name, wish } }
// `piece` is a name from the bank (bank-pieces.mjs): one of our own scores with 'own' (none is the first of them), one that was
// made once and is kept with 'bank'. `own` goes with such a one: the score of ours that whoever may not hear it hears, where its first owner
// chose one (a copy of a library presentation, item-sound.mjs); without it the bank says which. `cues`: what is special about the way into a step.
// `level` is how loud the music is, in steps of STEP_DB from 0, for our own music and a made piece alike.
// Off until somebody turns it on. Then it is remembered. Kept in a browser only, about the person: whether they turned it on
// for this slate or heard it here before, and whether they muted it (startsMuted).
import { aimOf, cleanPiece, pieceOf } from './bank-pieces.mjs'
import { cleanCues, cleanOwn } from './item-sound.mjs'
import { cleanSoundSet, onlySoundWords, SOUND_SETS, soundSetAsk, soundSetName } from './sound-bank.mjs'
import { readWish, VIBES } from './music-wish.mjs'
import { wordOf, wordsOf } from './music-words.mjs'

export const MUSIC = Object.freeze(['own', 'made', 'bank', 'none'])
export const OWN_MUSIC = 'Slatebox music'
/** Said wherever a new piece can be asked for, before the press: what it takes of what somebody has. And while it is made. */
export const MUSIC_COUNTS = 'It counts like a generated picture.', MAKING_MUSIC = 'Making your music. It takes about a minute; you can go on.'
/** How far the music can be turned down and up, and how much one step is, in dB. */
export const LEVELS = Object.freeze([-3, 2]), STEP_DB = 4
export const cleanLevel = (value) => { const n = typeof value === 'number' ? Math.round(value) : 0; return Math.min(LEVELS[1], Math.max(LEVELS[0], n || 0)) }
export const LOUDNESS = { '-3': 'very quiet', '-2': 'much quieter', '-1': 'quieter', 1: 'louder', 2: 'much louder' }
export const SILENT = Object.freeze({ on: false, music: 'own', level: 0, effects: Object.freeze(cleanSoundSet(null)), made: null })
const word = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '')

/** Whatever was stored, as something that can be played. A piece that isn't there any more is our own music. */
export function cleanSlateSound(value) {
  const from = value && typeof value === 'object' ? value : {}, id = typeof from.made?.id === 'string' && /^[\w-]{1,64}$/.test(from.made.id) ? from.made.id : null
  const music = MUSIC.includes(from.music) ? from.music : 'own', piece = cleanPiece(from.piece), own = music === 'bank' && piece ? cleanOwn(from.own) : null, cues = cleanCues(from.cues)
  return { on: from.on === true, music: (music === 'made' && !id) || (music === 'bank' && !piece) ? 'own' : music, ...(piece && { piece }), ...(own && { own }), ...(cues && { cues }), level: cleanLevel(from.level), effects: cleanSoundSet(from.effects), made: id ? { id, name: word(from.made.name, 60) || 'Made for this slate', wish: word(from.made.wish, 300) } : null }
}
/** In words, for the chat and the button: "Warm lo-fi, with Wood transitions". `called`: the name of a piece only the server knows. */
export function soundWords(value, called = null) {
  const { on, music, piece, level, effects, made } = cleanSlateSound(value)
  if (!on) return 'Sound is off.'
  const named = music === 'made' ? made.name : music === 'none' ? '' : called ?? pieceOf(piece)?.name ?? OWN_MUSIC, plays = named && level ? `${named}, ${LOUDNESS[level]}` : named, lands = effects.set === 'none' ? '' : `${soundSetName(effects)} transitions`
  return plays && lands ? `${plays}, with ${lands}.` : plays ? `${plays}, no transition sounds.` : lands ? `${lands}, no music.` : 'Sound is on, but nothing is chosen.'
}

/**
 * Whether a person's presenting begins muted, with the button lit. The slate's sound was turned on by somebody: nobody else's
 * computer makes a noise in a room before its own person has said so once. mine: what this browser remembers of this slate:
 * { heard: they turned it on or unmuted here, muted: they muted it } or null.
 */
export function startsMuted(sound, mine) { return !cleanSlateSound(sound).on || mine?.heard !== true || mine?.muted === true }

// ── the chat ──
// Most of what people write is about the slate, and a slate can be about music: "make the music department bigger", "add a music
// budget line", "beat the competition". So a sentence is only taken for the sound when all of it is about the sound: each
// form below is matched from its first word to its last, and what a form leaves open has to be a mood (music-words.mjs) or
// a word about the transition sounds (sound-bank.mjs). Anything else, and anything with a second wish in it, goes on.
const DET = String.raw`(?:(?:the|this|that|these|those|my|our|your|its|some|any|all|a|an|a (?:little )?bit of|a little|more|slatebox)\s+)*`
const M = String.raw`(?:(?:background\s+)?(?:music|soundtrack)|background\s+(?:tune|song|beat|track|sound)|lo-?\s?fi\s+beats?)`
const S = String.raw`(?:sounds?|audio)`
const E = String.raw`(?:(?:transition|landing|movement|camera)\s+(?:sounds?|noises?|effects?)|sound\s?effects?|whoosh(?:es)?|swoosh(?:es)?|sfx|knocks?|sounds|noises)`
const AMOUNT = String.raw`(?:(?:a (?:little |tiny )?(?:bit|little|touch|tad|lot)|much|way|far|slightly|somewhat|some|even|still|really|very|just)\s+)*`, AFTER = String.raw`(?:\s+(?:a (?:little |tiny )?(?:bit|little|touch|tad|lot)|some|slightly))?`
const only = (...forms) => new RegExp(`^(?:${forms.join('|')})$`, 'i')
const CHANGE = '(?:make|turn|set|change|switch|have|keep|let)'
/** Asking for some: "add", "play me", "I'd like". */
const WANT = String.raw`(?:add|play|put(?: on| in)?|use|try|get|find|give|have|want|need|like|start|with|include|pick|choose|switch to|change (?:it )?to|make|create|generate|compose|bring back|go back to|back to|turn on|switch on)(?:\s+(?:me|us|it))?`
const AFTER_IT = String.raw`(?:\s+(?:back|on|in|playing|instead|again))*`

/** What is loud, or in the way, for whom: "for my voice", "over me". */
const WHOM = String.raw`(?:(?: (?:for|over|under|behind|against|compared (?:to|with)))(?: (?:my|our|the|this|a|his|her|their))? (?:voice|speech|speaking|talking|speaker|presenter|talk|presentation|room|audience|people|everyone|ears?|me|us))?`
const NEVER = String.raw`(?:(?:i |we )?(?:don'?t|do not|never) (?:want|need|play|use|add|put(?: on| in)?|include|start|have)|stop playing)`
const OFF = only(`(?:turn|switch|shut) off ${DET}${S}(?: and ${DET}${M})?`, `(?:turn|switch|shut) ${DET}${S}(?: and ${DET}${M})? off`, `(?:mute|silence|stop|kill|disable|remove) ${DET}${S}`, `(?:mute|silence) ${DET}(?:presentation|talk|slides|deck)`, `(?:no|without|${NEVER}) ${DET}${S}(?: at all)?`, `${S} off`)
const ON = only(`(?:turn|switch) on ${DET}${S}(?: and ${DET}(?:${M}|${E}))?`, `(?:turn|switch) ${DET}${S}(?: and ${DET}(?:${M}|${E}))?(?: back)? on`, `${S} on`, `unmute ${DET}(?:${S}|presentation|talk|slides|deck)`, `(?:add|use|play|put|put in|with|give it) ${DET}${S}`, `play (?:it|this) with ${DET}${S}(?: on)?`)
const NO_MUSIC = only(`(?:no|without|stop|remove|drop|kill|lose|cut|mute|silence|disable|turn off|switch off|get rid of|take (?:out|away|off)|${NEVER}) ${DET}${M}(?: at all)?`, `(?:turn|switch) ${DET}${M} off`, `${M} off`, `(?:only|just) ${DET}(?:${E})`)
const STILL = only(`(?:no|without|stop|remove|drop|kill|lose|cut|mute|silence|disable|turn off|switch off|get rid of|take (?:out|away|off)|${NEVER}) ${DET}${E}(?: at all)?`, `(?:turn|switch) ${DET}${E} off`, `${E} off`)
/** What people say for less of it, and for more. `than`: the word that alone says "than now". */
const LESS = { word: '(?:quiet(?:er)?|soft(?:er)?|lower|less loud|not (?:so|as|too) loud|fainter)', than: '(?:quieter|softer)', turn: 'down', do: 'lower|reduce|soften|decrease|quiet|quieten', too: String.raw`(?:too )?(?:loud|distracting|overpowering|overwhelming|intrusive|deafening)|too (?:strong|noisy|much)|louder than (?:me|us|(?:my|our|the) (?:voice|speaker|presenter))|in the way|drowning (?:me|us|everyone|everything|my voice) out` }
const MORE = { word: '(?:loud(?:er)?|higher|stronger|less quiet)', than: 'louder', turn: 'up', do: 'raise|increase|boost', too: 'too (?:quiet|soft|low|faint)|not loud enough' }
const louder = (what, { word: how, than, turn, do: does, too }) => only(
  `${CHANGE} ${DET}${what}(?: volume)?(?: to)?(?: be| sound)? ${AMOUNT}${how}${AFTER}`, `(?:${does}) ${DET}(?:volume of ${DET})?${what}(?: volume)?${AFTER}`,
  `(?:turn|bring|crank|tone|dial) ${turn} ${DET}${what}${AFTER}`, `(?:turn|bring|crank|tone|dial) ${DET}${what}(?: volume)? (?:back )?${AMOUNT}${turn}${AFTER}`,
  `${AMOUNT}${how} ${what}`, `${DET}${what} ${AMOUNT}${than}`, `${DET}${what} (?:is|sounds|seems|feels|gets) ${AMOUNT}(?:${too})${WHOM}`, `${DET}${what} (?:should|has to|needs to|must|could) be ${AMOUNT}${how}`,
)
/** "I can't hear myself over the music." */
const DROWNED = only(`(?:(?:i|we|you|they|people) (?:can'?t|cannot|can not|can hardly|can barely)|(?:nobody|no one) can) (?:really )?hear (?:me|us|myself|ourselves|each other|my voice|the speaker|anything|a word)(?: i say)? (?:over|with|through|because of|for) ${DET}${M}`, `(?:don'?t|do not) (?:play|have|make) ${DET}${M} (?:so|too|that|this) loud(?:ly)?`)
const ALL = '(?:sound|audio|volume)', VOLUME = [[true, louder(M, LESS), louder(M, MORE)], [false, louder(ALL, LESS), louder(ALL, MORE)]]
/** Which way it should go: { music: only that, or the sound as a whole, way: -1 or 1 }, or null. "Increase volume" is a goal on a slate; "the volume" is ours. */
function volumeOf(bare) {
  if (DROWNED.test(bare)) return { music: true, way: -1 }
  if (/^\w+ volume$/i.test(bare)) return null
  for (const [music, down, up] of VOLUME) { if (down.test(bare)) return { music, way: -1 }; if (up.test(bare)) return { music, way: 1 } }
  return null
}
/** The same wish said twice: "the music is distracting, tone it down". */
const IT = String.raw`(?:(?:and|so|please|just|can you|could you) )*(?:turn|tone|bring|dial|take) it (?:back )?`, TWICE = [new RegExp(`^(?<what>.+?)[,.;!]* ${IT}(?<way>down|up)${AFTER}$`, 'i'), new RegExp(`^${IT}(?<way>down|up)${AFTER}[,.;!]* (?:because )?(?<what>.+)$`, 'i')]
const MUCH = /\b(?:(?<!too )much|a lot|way|far|very|really)\b/i
const OWN = only(`(?:${WANT} )?${DET}(?:slatebox(?:'s)?|own|default|original|standard|built[- ]?in|first|usual|normal)(?: own)? ${M}${AFTER_IT}`)
const PLAIN = only(`(?:${WANT}|some) ${DET}${M}${AFTER_IT}`, `(?:turn|switch) ${DET}${M}(?: back)? on`)
const OTHER = only(`(?:${WANT} |change )?${DET}(?:different|other|another|new|fresh)(?: piece of| kind of| sort of)? ${M}`, `(?:change|replace|describe) ${DET}${M}`, `(?:make|create|generate|compose) ${DET}${M}`)
/** A piece that is there already: the one that suits what the slate says, and after it the next. Neither is made, and neither costs anything. */
const SUITS = String.raw`(?:that |which |to )?(?:fits?|suits?|match(?:es)?|goes (?:well )?with|go (?:well )?with|right for|fitting for)`, ITS = String.raw`(?: (?:(?:the|this|my|our) )?(?:slate|board|presentation|talk|deck|subject|topic|content|it|this|theme))?`
const FITS_IT = only(`(?:${WANT} )?${DET}(?:background )?(?:${M}|song|track|tune|sounds?) ${SUITS}${ITS}`, `(?:${WANT} )?${DET}(?:fitting|matching|suitable) ${M}(?: for${ITS})?`, `(?:${WANT} )?something ${SUITS}${ITS}`, `(?:pick|choose|find) ${DET}${M}(?: for (?:me|us|it|this|the slate))?`)
const NEXT_ONE = only(`(?:${WANT} |play |hear )?(?:another|(?:a|the) (?:different|next|new|other)|next)(?: one| piece| song| track| tune)`, String.raw`(?:something|anything) (?:else|different)`)
/** Music for something: "music for a launch", and, where the sound was spoken of just now, "something for a launch". What it is for has to be a subject the bank knows, with hardly a word beside it (aimOf). */
const FOR_IT = only(`(?:${WANT} )?${DET}(?:${M}|song|track|tune) (?:for|to go with) (?<what>.+)`), SOMETHING_FOR = only(`(?:${WANT} |play )?(?:something|one|music) (?:for|to go with) (?<what>.+)`), SOMETHING_THAT = only(`(?:${WANT} |play )?something (?:(?:that is|that's) )?(?<how>.+)`)
/** What stands on a slate or in an office, whatever music is for it. */
const NO_TALK = /\b(?:budget|departments?|teams?|lists?|agenda|rooms?|teachers?|box(?:es)?|notes?|cards?|sections?|columns?|rows?|boards?|diagrams?|charts?|maps?|tables?|slates?|band|playlist|staff|committee)\b/i
/** → the words when all of them say what the bank can pick by, otherwise null. `felt`: how it feels counts too. */
const aimed = (text, { felt = false } = {}) => { const said = String(text ?? '').trim(), { subject, group, left } = aimOf(said); return said && !NO_TALK.test(said) && (subject ? left <= 1 : felt && group && left === 0) ? said : null }
/** "Use the music from my last talk." */
const TALK = '(?:talk|presentation|deck|slate|one|time)', LAST_TALK = only(`(?:${WANT} )?${DET}(?:same )?(?:${M}|${S}|song|track|tune) (?:(?:from|of|as|as in|as on|as for|like|like in|in) )?(?:(?:i|we) (?:used|had|played) (?:in |on |for |with )?)?${DET}(?:last|previous|other|earlier) ${TALK}(?: (?:again|here))?`)
/** Another piece, and what it should be: "different music, not so sad". */
const OTHER_BUT = only(`(?:(?:${WANT}|change) )?${DET}(?:different|other|another|new|fresh)(?: piece of| kind of| sort of)? ${M}(?:, ?| (?=(?:but|that|which|with|without|like|no|not|less|more)\\b))(?<more>.+)`)
/** What somebody does not want can follow anywhere: "music without drums", "calm music but no piano". */
const LEAVES = String.raw`(?:(?:and|but) )?(?:(?:that|which) )?(?:please )?(?:without|w\/o|with no|with zero|with less|minus|sans|no|not|less|except|free of|has no|is not|isn'?t|does not have|doesn'?t have|(?:i |we )?(?:really )?(?:don'?t|do not|can'?t|cannot|hate|dislike|never)|anything but|leav(?:e|ing) out|skip|avoid)`
const MOOD_FIRST = only(`(?:${WANT} )?${DET}(?<first>.+?) ${M}${AFTER_IT}(?<tail>,? (?:(?:that|which) (?:is|feels|sounds|has)|with|like|and|but|${LEAVES}) .+|, .+)?`)
const NOT_IN_IT = only(`(?:(?:${CHANGE}|${WANT}) )?${DET}${M}${AFTER_IT},? (?<no>${LEAVES} .+)`, `${DET}${M} (?<no2>(?:should|must|can|could|may|does|do|has|is|needs)(?:n'?t| not| never) .+)`), NOT_THAT = only(`(?:don'?t|do not|never) play ${DET}(?<kind>.+?) ${M}`)
const THE = '(?:the|this|that|my|our|your)', OUT_OF_IT = only(`(?:take|leave|keep|cut|get|strip) (?<what>.+?) out of ${THE} ${M}`, `(?<no>.+?) (?:in|from) ${THE} ${M}`)
/** After these the words can only be about how it sounds. After a plain verb the next word has to be a mood. */
const MOOD_SAID = only(`(?:(?:${CHANGE}|${WANT}|describe) )?${DET}${M} ?(?::|(?:should|must|has to|needs to|to) (?:be|sound|feel)|(?:that|which)(?: (?:is|feels?|sounds?)|'s)|(?:feel|sound)s?|is(?= (?:(?:a (?:little |tiny )?bit|a little|much|way|far|just|still|really) )*too\\b)|with(?!out\\b)|(?=like\\b|in the style of\\b)) ?(?<said>.+)`)
const MOOD_NEXT = only(`${CHANGE} ${DET}${M} (?:into |to |be )*(?<next>.+)`)
const SET_FIRST = only(`(?:${WANT} )?${DET}(?<first>.+?) (?:${E}|sound)(?:(?:,| but| and)? (?<more>.+))?`), SET_NEXT = only(`${CHANGE} ${DET}${E} (?:sound |feel |into |to |be )*(?<next>.+)`, `${DET}${E} (?:should (?:be|sound)|(?:are|is|sound) (?=.*\\btoo\\b)) ?(?<said>.+)`)
const SET_PLAIN = only(`(?:add|with|use|play|include|put in|turn on|switch on|want) ${DET}(?!sounds$|noises$)${E}`, `(?:turn|switch) ${DET}${E}(?: back)? on`), SET_OTHER = only(`(?:${WANT} |change )?${DET}(?:different|other|another|new) ${E}`)

/** "Play something mellow while I talk": no music is named, but nothing else is played behind a voice. */
const PLAYS = only(String.raw`play (?:(?:me|us) )?(?:something|some|a (?:little|bit of))(?: that(?:'s| is| sounds| feels))? (?<mood>.+)`), BEHIND = /\bin the background\b|\bbehind (?:me|us|my voice)\b|\bunderneath\b|\bwhile (?:i|we)(?: am| are|'m|'re)? (?:present|talk|speak)/i
/** "Could the music be warmer?" */
const COULD = new RegExp(`^(?:could|can|should|would|may) (${DET}(?:${M}|${ALL})) (?:be|sound|feel) (?=\\S)`, 'i')
/** When a transition sound is heard: the only time there is. */
const LANDS = /\b(?:when|whenever|each time|every time|as) (?:it|the camera|the view|the slide|we|i|you) (?:lands?|arrives?|moves?|stops?|gets there)\b/gi
const LEADS = /^(?:(?:hey|ok(?:ay)?|please|now|and|also|so|well|can you|could you|would you|will you|let'?s|just|we need to)\s*,?\s+)+/i
/** "I'd like to hear", "I want": wanting some; "I want to make": making. */
const WISHES = /^i(?:(?:'d| would)(?: really)? (?:like|love)|(?: really)? (?:want|need))( (?:you )?to(?: have| hear)?)?\s+/i
const TAILS = /(?:[\s,]+(?:please|thanks|thank you|now|for now|for me|too|as well|ok(?:ay)?))+$/i
const HERE = /\b(?:(?:for|to|in|on|with|behind|under|of|during|throughout) (?:the|this|my|our|a) (?:(?:whole|entire) )?(?:presentation|talk|deck|slides?|slide ?show|slate|movie|film)|while (?:i|we)(?: am| are|'m|'re)? (?:present|presenting|talk|talking|speak|speaking)|in the background|underneath)\b/gi
/** A drawing, a slate, a file or a thing on the slate is not the sound of the talk; nor is a sentence that goes on to ask for something else. */
const TOPIC = /\b(?:diagram|mind ?map|flow ?chart|timeline|chart|table|board|slates?|note|sticky|template|cards?|columns?|rows?|list|plan|course|quiz|workshop|essay|summary|poster|flyer|invitation|logo|picture|image|video|icons?|shapes?|playlist|genres?|industry|lessons?|festival|theory|history|class(?:es)?|app|store|label|labels|awards?|box(?:es)?|title|text|font|arrows?|lines?|steps?|sections?|page|department|team|budget|roles?|teachers?|groups?|menu|button|header|link|names?|first|second|third|last)\b|\b(?:about|explaining|covering|next to|between|below|above)\b|\b(?:and|then|also|but)\s+(?:please\s+)?(?:add|change|put|remove|delete|move|draw|write|create|connect|rename|turn|give|show|set|start|play|make|invite|send|share|export)\b/i

/** Our own names for them, as the buttons say them: "sounds between steps", "music & sounds". */
const BETWEEN = /\b(?:sounds?|noises?|effects?) (?:in )?between (?:(?:the|my|our) )?(?:steps?|scenes?|slides?|stops?)\b/gi, BOTH = /\b(?:background )?music (?:and|&|\+) (?:the )?(?:transition sounds?|sound effects?|sfx|sounds?|effects)\b/gi
const HOW_ALONE = /^(?:(?:make|play|have) it )?(?:(?:a|an|little|bit|much|even|lot) )*(?<how>[a-z]+er)$/i

const SAYS_NO = /^(?:no|not|too|less|never|without|nothing|isn'?t|aren'?t|shouldn'?t)$/i
/** all: each word says a mood, or no, or holds two that do together; how: the first that does says how, not what; ends: the last word is one. */
function allMood(text) {
  const words = wordsOf(text).map((one) => (SAYS_NO.test(one) ? { is: 'glue' } : wordOf(one))), moods = words.filter(({ is }) => is === 'mood')
  return { all: words.every(({ is }) => is === 'mood' || is === 'glue'), how: moods[0]?.of === 'how' || moods[0]?.of === 'kind', ends: words.at(-1)?.is === 'mood' }
}
const made = (mood) => { const { wish, say, check, ask } = readWish(mood); return { on: true, music: 'made', wish, mood, ...(say ? { say } : {}), ...(check ? { check } : {}), ...(ask ? { ask } : {}) } }
/** Whether all of it is about what the music should not have: then it is for the music, whatever else a slate is about. */
const leavesOut = (text) => { const { out, ask, check, left } = readWish(text); return !check && (out.length > 0 || Boolean(ask) || left.length > 0) }
const setOf = ({ set, soft, dark, short }) => ({ on: true, effects: { set, soft, dark, short } })

/**
 * What a message asks of the presentation's sound: { on?, music?: 'own' | 'none' | 'made', piece?: 'fits' | 'another' | an id, about?: what the piece should suit, reuse?: 'last', level?, wish?, mood?, say?, effects? }, or null
 * when it is about something else, or about something else too. was: the slate's sound now. `made` with a wish wants a new
 * piece, which costs something: whoever reads this asks before it is made. A plain mood ("calm music") takes one that is there, free;
 * its `mood` is for a button that has a new one made. Its words went through readWish, and `say` is
 * what that has to tell; `mood` is their own words, which the server reads the same way and says it itself. `ask`: it is not clear
 * what they want left out (readWish); `after`: what was said before this was about the sound, so "another one" is too; `check`: some words were not understood. Neither is ever made before the person has seen it.
 */
export function soundAsk(text, was = null, { after = false } = {}) {
  const words = word(text, 400).replace(/[‘’]/g, "'").replace(BETWEEN, 'transition sounds').replace(BOTH, 'sound')
  // "another one" is about the sound only where the sound was spoken of just now
  if (after) {
    const next = words.replace(/[.!?\s]+$/, '').replace(LEADS, '').replace(TAILS, '').trim(), how = after === true && HOW_ALONE.exec(next)?.groups.how
    // "make it warmer", right after the music: a warmer piece; "quieter" is its volume
    if (how) { const change = soundAsk(`make the music ${how}`, was); if (change?.level !== undefined) return change; if (aimed(how, { felt: true })) return { on: true, piece: 'fits', about: how } }
    const about = aimed(SOMETHING_FOR.exec(next)?.groups.what) ?? aimed(SOMETHING_THAT.exec(next)?.groups.how, { felt: true })
    if (NEXT_ONE.test(next)) return { on: true, piece: 'another' }
    // in the refine box ('next') "something for a launch" is as likely about the steps
    if (about && after !== 'next') return { on: true, piece: 'fits', about }
  }
  if (!words || !/\b(?:music|soundtrack|sounds?|audio|volume|beats?|tune|song|track|whoosh|whooshes|swoosh|swooshes|sfx|noises?|knocks?|effects?|mute|unmute|silence|play (?:(?:me|us) )?(?:something|some|a (?:little|bit)))\b/i.test(words)) return null
  let bare = words.replace(/[.!?\s]+$/, '').replace(LEADS, '').replace(WISHES, (_, to) => (!to || /have|hear/i.test(to) ? 'want ' : '')).replace(HERE, ' ').replace(LANDS, ' ').replace(/\s+/g, ' ').replace(/\s+([,;:])/g, '$1').trim()
  bare = bare.replace(TAILS, '').replace(/[\s,;]+$/, '').replace(COULD, '$1 should be ')
  const twice = TWICE.map((one) => one.exec(bare)?.groups).find(Boolean), much = MUCH.test(bare)
  const before = twice && volumeOf(twice.what)
  // "too quiet, turn it down": nobody knows
  if (before && before.way !== (/down/i.test(twice.way) ? -1 : 1)) return null
  if (before) bare = twice.what
  if (LAST_TALK.test(bare)) return { on: true, reuse: 'last' }
  if (FITS_IT.test(bare)) return { on: true, piece: 'fits' }
  const forWhat = aimed(FOR_IT.exec(bare)?.groups.what)
  if (forWhat) return { on: true, piece: 'fits', about: forWhat }
  if (!bare || bare.split(' ').length > 30 || /[.;!?]\s+\S/.test(bare) || TOPIC.test(bare)) return null
  const now = cleanSlateSound(was), clauses = bare.split(/\s*,\s*/)
  // "mute it, no sound"
  if (OFF.test(bare) || (clauses.length > 1 && clauses.some((one) => OFF.test(one)) && clauses.every((one) => OFF.test(one) || /^(?:mute|silence)(?: it)?$/i.test(one)))) return { on: false }
  if (NO_MUSIC.test(bare)) return { music: 'none' }
  if (STILL.test(bare)) return { effects: { ...now.effects, set: 'none' } }
  const volume = volumeOf(bare)
  if (volume) {
    const by = volume.way * (much ? 2 : 1), level = cleanLevel(now.level + by)
    // the sound is both: the music and what is heard as the camera lands
    return volume.music ? { level } : { level, effects: cleanSoundSet({ ...now.effects, soft: now.effects.soft - by }) }
  }
  if (ON.test(bare)) return { on: true }
  if (OWN.test(bare)) return { on: true, music: 'own' }
  if (/\b(?:piece|song|track|tune)$/i.test(bare) && NEXT_ONE.test(bare)) return { on: true, piece: 'another' }
  if (OTHER.test(bare)) return { on: true, music: 'made', wish: '' }
  const more = OTHER_BUT.exec(bare)?.groups.more
  if (more) { const { wish, ask, check } = readWish(more); if ((wish || ask) && !check) return made(more) }
  const plays = BEHIND.test(words) && PLAYS.exec(bare)?.groups.mood
  if (plays && allMood(plays).all && allMood(plays).ends) return made(plays)
  if (PLAIN.test(bare)) return now.music === 'none' && now.piece ? { on: true, piece: now.piece } : { on: true, music: now.music === 'none' ? 'own' : now.music }
  if (SET_PLAIN.test(bare)) return setOf(now.effects.set === 'none' ? cleanSoundSet(SOUND_SETS[0].id) : now.effects)
  if (SET_OTHER.test(bare)) return setOf(soundSetAsk('something else', now.effects))
  const said = MOOD_SAID.exec(bare)?.groups.said
  if (said) { const { wish, ask, left } = readWish(said); if (wish || ask || left.some((why) => why !== 'other')) return made(said) }
  const no = NOT_IN_IT.exec(bare)?.groups, taken = OUT_OF_IT.exec(bare)?.groups, away = no?.no ?? no?.no2 ?? (taken?.what ? `without ${taken.what}` : taken?.no)
  if (away && leavesOut(away)) return made(away)
  const kind = NOT_THAT.exec(bare)?.groups.kind
  if (kind && readWish(`not ${kind}`).out.length && leavesOut(`not ${kind}`)) return made(`not ${kind}`)
  const next = MOOD_NEXT.exec(bare)?.groups.next
  if (next) { const [start] = next.split(/,|\s(?:with|like|without|that|which)\s/i), is = allMood(start); if ((SAYS_NO.test(next.split(' ')[0]) && leavesOut(next)) || (is.all && is.how && !/^(?:(?:more|much|a|bit|little)\s+)*(?:wide|full|open|clear|golden|pastel|neon|colou?rful|bold|strong|plain|empty|busy|short)/i.test(start))) return made(next) }
  const first = MOOD_FIRST.exec(bare)?.groups
  if (first && !/^(?:no|not|without|less|never)\b/i.test(first.first)) { const is = allMood(first.first); if (!first.tail && is.all && is.ends && aimed(first.first, { felt: true }) && first.first.split(' ').length <= 3) return { on: true, piece: 'fits', about: first.first, mood: first.first }; if (is.all && is.ends) return made(`${first.first}${(first.tail ?? '').replace(/^,? (?:(?:that|which) (?:is|feels|sounds)|with|like|and)(?= )(?! (?:no|zero|less)\\b)/i, ',')}`) }
  const set = SET_NEXT.exec(bare)?.groups, feel = set?.next ?? set?.said
  if (feel && onlySoundWords(feel)) { const ask = soundSetAsk(feel, now.effects); if (ask.found) return setOf(ask) }
  const named = SET_FIRST.exec(bare)?.groups
  if (named && onlySoundWords(named.first) && (!named.more || onlySoundWords(named.more))) { const ask = soundSetAsk([named.first, named.more].filter(Boolean).join(', '), now.effects); if (ask.found) return setOf(ask) }
  return null
}
export { VIBES }
/** Other music was asked for, and nothing about how it should be. */
export const plainlyOther = (heard) => Boolean(heard) && !heard.wish && !heard.ask && !heard.say && !heard.check

/**
 * What the box that refines a presentation does with words about its sound. A piece costs something, so it never makes one: the
 * words go where they are seen, and the person presses there. → null when they are not about the sound, or
 *   { change }                 ask for this, now: it costs nothing
 *   { say, field? }            tell them this; `field`: the words to put under Music & sounds
 */
export function refineSound(text, sound) {
  // here nearly all of it is about the steps: "another one" is one of those, unless a piece from the bank plays
  const heard = soundAsk(text, sound, { after: sound?.on && sound.piece ? 'next' : false })
  if (!heard) return null
  const { on, music, piece, about, reuse, level, wish, say, effects, ask } = heard
  if (music !== 'made') return { change: { ...(on === undefined ? {} : { on }), ...(music ? { music } : {}), ...(piece ? { piece } : {}), ...(about ? { about } : {}), ...(reuse ? { reuse } : {}), ...(level === undefined ? {} : { level }), ...(effects ? { effects } : {}) } }
  if (!sound?.canDescribe && plainlyOther(heard)) return { change: { on: true, piece: 'another' } }
  if (!sound?.canDescribe) return { say: sound?.why || 'Music can not be made from a description here.' }
  if (ask) return { say: [say, ask.text, ask.ways.length ? `Say "${ask.ways[0].wish}" or "${ask.ways[1].wish}".` : ''].filter(Boolean).join(' ') }
  if (!wish) return { say: [say, 'Say what mood the music should have, like "warm and slow".'].filter(Boolean).join(' ') }
  return { field: wish, say: [say, 'Your words are under Music & sounds. Press Make it there.'].filter(Boolean).join(' ') }
}
