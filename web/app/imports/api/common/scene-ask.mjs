// How a step of a presentation is seen in 3D, read from plain words: "show step 3 from the left", "softer shadows", "put
// stars behind step 4", "take 4 seconds to get to step 4", "use step 3's scene on steps 5 and 6". For lift-ask.mjs, which
// reads whether a step is in 3D at all. Pure.
//
//   sceneAsk(text, { presenting, stepIsNote }) → { want: 'scene' | 'auto' | 'copy' | 'add', step?, all?, set?, unset?, by?, to?, only? } | null
//     here, like, next   (copy) "the same angle as the step before": from the step `like` away from the one on the screen, or from `step`,
//                  onto `to`, onto the one `next` away ("use this angle on the next step"), or onto the one on the screen (step-words.mjs placed)
//     presenting   the words are said to a presentation on screen (the presenter's own box), so "warmer" and "closer" are
//                  about its step. On the canvas a note may be called "Step 3" too: there, words that would also change a
//                  note ("turn step 3", "a dark blue background on step 3") have to say 3D, scene, camera or angle, unless
//     stepIsNote   (3) → false: no note on the slate is called that, so "step 3" is the talk's
//
// The same box takes what the talk should say: "cut to 3 slides", "a warmer tone", "start from the back". So every word has
// to be one that is said of a scene (KNOWN): one that is not (numbers, story, title, notes, list) makes it no ask for a
// scene at all. And words that fit both ("cooler", "closer", "up") have to be all there is, or go with a scene's own word.

const STEP = /\b(?:step|slide)\s+(?:number\s+)?(\d{1,3})\b(?:['’]s)?/i
const OPENING = /\b(?:the\s+)?opening\b/i
const STEPS = /\b(?:steps?|slides?)\s+(?:number\s+)?\d{1,3}(?:['’]s)?(?:\s*(?:,|and|to|&|-)\s*\d{1,3})*\b/gi
const EVERY = /\b(?:every|all|each)\s+(?:of\s+)?(?:the\s+|my\s+)?(?:3[- ]?d\s+)?(?:steps?|slides?|scenes?)\b|\b(?:the\s+)?whole\s+(?:talk|presentation|deck)\b|\beverywhere\b/i
const THIS = /\b(?:this|the)\s+(?:step|slide|scene)\b/i
/** The step on the screen, pointed at: said of a note too, so it counts where the words are about a scene anyway. */
const POINTED = /\b(?:this|that)\s+one\b|\bhere\b/i
const CUE = /\b(?:3[- ]?d|scenes?|camera|angle)\b/i
/** Said about something to make or to write, not about how a step is seen. */
const TOPIC = /\b(?:presentation|deck|talk|slides?|diagram|map|chart|board|note|card|slate)\s+(?:about|on|for|covering|of)\s+(?!(?:step|slide)\b|this\b|every\b|all\b)|\b(?:draw|write|sketch|summari[sz]e|explain|translate|rename|delete|remove)\s+(?:a|an|the|step|this|that)\b(?!.*\b(?:background|space|stars|light|shadows?)\b)/i

const COLORS = { black: '#0b0b0f', white: '#ffffff', gray: '#6b7280', grey: '#6b7280', red: '#b91c1c', orange: '#ea580c', amber: '#d97706', yellow: '#facc15', gold: '#ca8a04', golden: '#ca8a04', green: '#15803d', teal: '#0f766e', cyan: '#0891b2', blue: '#2563eb', navy: '#0b1f4d', indigo: '#4338ca', purple: '#7e22ce', violet: '#7c3aed', pink: '#db2777', brown: '#7c4a21', beige: '#efe6d3', cream: '#f8f1e0', slate: '#334155', charcoal: '#1f2937' }
const DARK = { gray: '#1f2937', grey: '#1f2937', red: '#5f1010', orange: '#7c2d12', yellow: '#713f12', green: '#0b3d1f', teal: '#083f3b', cyan: '#083344', blue: '#0f2a5f', purple: '#3b0764', violet: '#2e1065', pink: '#5f0f38', brown: '#3b2210', indigo: '#1e1b4b' }
const LIGHT = { gray: '#e5e7eb', grey: '#e5e7eb', red: '#fecaca', orange: '#fed7aa', yellow: '#fef9c3', green: '#dcfce7', teal: '#ccfbf1', cyan: '#cffafe', blue: '#dbeafe', purple: '#f3e8ff', violet: '#ede9fe', pink: '#fce7f3', brown: '#e7d5c0', indigo: '#e0e7ff' }
const NAMES = Object.keys(COLORS).join('|')
const COLOR = new RegExp(String.raw`(#[0-9a-f]{6})\b|\b(?:(dark|deep|light|pale|soft)\s+)?(${NAMES})\b`, 'gi')
const colorsIn = (text) => [...text.matchAll(COLOR)].map(([, hex, how, name]) => (hex || ((/dark|deep/i.test(how || '') ? DARK : how ? LIGHT : COLORS)[name.toLowerCase()] ?? COLORS[name.toLowerCase()])).toLowerCase())

const FROM = { right: 0, 'upper right': 45, 'top right': 45, top: 90, back: 90, behind: 90, 'upper left': 135, 'top left': 135, left: 180, 'lower left': 225, 'bottom left': 225, front: 270, bottom: 270, 'lower right': 315, 'bottom right': 315 }
const SIDE = String.raw`((?:upper|lower|top|bottom)\s+(?:left|right)|left|right|top|above|overhead|bottom|back|behind|front)`
const LOOKS = [
  ['night', /\b(?:dark(?:er)?|dim(?:mer)?|night|moody|dramatic|spotlights?)\b/i], ['day', /\b(?:day ?light|day|bright(?:er)?)\b/i],
  ['dusk', /\b(?:dusk|evening|sunset)\b/i], ['paper', /\bpaper\b/i], ['drafting', /\b(?:drafting|blueprint)\b/i],
]
const ANGLES = [
  [/\b(?:from\s+(?:the\s+)?(?:behind|back)|the\s+back\s+of)\b/i, { turn: 180, tilt: 46 }],
  [/\b(?:straight\s+on|head[- ]on|from\s+(?:the\s+)?front)\b/i, { turn: 0, tilt: 38 }],
  [/\bfrom\s+(?:the\s+)?left\b/i, { turn: -32, tilt: 42 }],
  [/\bfrom\s+(?:the\s+)?right\b/i, { turn: 32, tilt: 42 }],
  [/\bfrom\s+(?:the\s+|one\s+)?side\b/i, { turn: -60, tilt: 60 }],
  [/\blow(?:er)?\s+(?:the\s+)?(?:angle|view|camera)\b|\bfrom\s+(?:below|low\s+down|the\s+ground)\b/i, { turn: -16, tilt: 68, lens: 0.8 }],
]
const KNOWN = new Set(`please can could would you i want need like let's let me us my just now again also too then so and or but is are be should it its it's this that the a an one some any of on in into to at for with by from as than
 more less much lot bit little touch slightly very far way all every each everywhere whole same not no without remove take away back once twice another second new number both only off switch
 use give make set put raise bring hide show see view views look play have keep change choose go goes get gets come comes move travel fly turn turned rotate spin swing orbit lean tilt zoom shift slide copy apply repeat add glide glides gliding cut swoop swoops swooping land lands landing shine cast coming
 opening step steps step's slide's scene scenes scene's slides talk presentation deck camera angle angles light lights lighting lit sun shadow shadows background backgrounds space sky stars starry night paper drafting blueprint ground picture stage slate slate's own 3d 3-d 2d color gradient automatic automatically slatebox slatebox's degrees degree deg seconds second secs sec s
 here previous next like
 left right top bottom front behind above below overhead up down upper lower low high higher side around round half straight on head-on ahead level closer nearer near further farther out forward backward flatter between after before through until
 soft softer softly hard harder strong stronger sharp sharper gentle gentler weak weaker deep deeper long longer short shorter warm warmer cool cooler cold colder dark darker dim dimmer bright brighter lighter pale moody dramatic spotlight spotlights day daytime daylight sunlight nighttime dusk evening sunset hour soften sharpen lengthen shorten dim brighten darken slow slowly slower quick quickly quicker fast faster
 ${Object.keys(COLORS).join(' ')}`.split(/\s+/))
const plainOf = (text) => String(text ?? '').replace(/[“”"]/g, ' ').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.!?\s]+$/, '')
/** Whether all of it is said of scenes: no word here that is about what the talk says. */
const known = (words) => words.toLowerCase().replace(/\bcolou?r\b/g, 'color').replace(/#[0-9a-f]{6}\b/g, ' ').replace(/\b[23][- ]?d\b/g, ' ').replace(/\d+(?:\.\d+)?\s*(?:°|'?s\b)?/g, ' ').split(/[\s,;:&()°-]+/).every((word) => !word || KNOWN.has(word))
/** All there is to say, on its own. */
const WARMER = /^(?:please\s+)?(?:(?:a\s+)?(?:little|bit|touch|lot)\s+|much\s+|slightly\s+)?(?:warmer|cooler|colder)(?:\s+please)?$/i
const LITTLE = /\b(?:a\s+(?:little|bit|touch)|slightly)\b/i
const MUCH = /\b(?:much|a\s+lot|far|way)\b/i

// The light's own words, in the order people say them: "softer shadows", "softer and longer shadows", "make the shadows
// a bit longer", "soften the shadows".
const FILL = String.raw`(?:(?:is|are|be|look|get|even|much|very|more|a|little|bit|touch|lot|slightly|and|\w+er\s+and)\s+)*`
const OF_TALK = String.raw`(?!\s+(?:talk|deck|presentation|slides?|steps?|scenes?)\b)`
const first = (how, what) => new RegExp(String.raw`\b(?:${how})(?:,?\s+and\s+\w+|,\s*\w+)?\s+(?:the\s+)?(?:${what})\b`, 'i')
const after = (how, what) => new RegExp(String.raw`\b(?:${what})\s+${FILL}(?:${how})\b${OF_TALK}`, 'i')
const SHADOW = 'shadows?', LIGHT_ = 'light(?:ing|s)?|sun(?:light)?'
const SOFT = 'soft(?:er)?|gentler?|weak(?:er)?', HARD = 'hard(?:er)?|strong(?:er)?|sharp(?:er)?|deep(?:er)?'
/** Each part of the light, said before or after its noun. `after` and the verbs only of a scene. */
const said = (how, what, verbs = null) => [first(how, what), new RegExp([after(how, what).source, ...(verbs ? [String.raw`\b(?:${verbs})\s+(?:up\s+)?(?:the\s+)?(?:${what})\b`] : [])].join('|'), 'i')]
const LONG = said('long(?:er)?', SHADOW, 'lengthen'), SHORT = said('short(?:er)?', SHADOW, 'shorten')
const SOFTER = said(SOFT, `${SHADOW}|light(?:ing)?`, 'soften'), HARDER = said(HARD, `${SHADOW}|light(?:ing)?`, 'sharpen')
const PALE = said('light(?:er)?|less|pale', SHADOW), DARKER = said('dark(?:er)?|more', SHADOW, 'darken')
const LOW = new RegExp(String.raw`\blow(?:er)?\s+(?:the\s+)?(?:light|sun)\b|\b(?:light|sun)\s+${FILL}(?:low(?:er)?|down)\b`, 'i')
const HIGH = new RegExp(String.raw`\b(?:high(?:er)?|raise)\s+(?:the\s+)?(?:light|sun)\b|\b(?:light|sun)\s+${FILL}(?:high(?:er)?|up)\b`, 'i')
const NO_SHADOWS = /\b(?:no|without|remove|hide|take\s+away|(?:turn|switch)\s+off)\s+(?:the\s+|all\s+|any\s+)*shadows?\b|\bshadows?\s+(?:off|away)\b/i
const SHADOWS_ON = /\b(?:turn|switch|put|bring|give|show)\b.*\b(?:on|back)\s+(?:the\s+)?shadows?\b|\b(?:turn|switch|put|bring|give)\b.*\bshadows?\s+(?:back|on)\b(?!\s+(?:every|all|each|this|the|step|slide)\b)/i
const LIGHTS_OFF = /\b(?:dim|darken|(?:turn|switch)\s+(?:off|down))\s+the\s+light(?:s|ing)?\b|\blights?\s+(?:off|down)\b/i
/** Where the light is moved to: "move the sun to the left", "the light behind it". */
const MOVED = new RegExp(String.raw`\b(?:light(?:ing)?|sun)\s+(?:(?:is|be|more|further|farther|over|all|the|way|a|bit|little|touch)\s+)*(?:(?:to|on|at|in)\s+(?:the\s+)?${SIDE}\b|(behind)\b)`, 'i')
/** "make it night", "turn step 3 into evening", "at sunset": of the step, never "a day in the life". */
const TIME = /^(?:please\s+)?(?:(?:make|turn|set|let|show)\s+(?:(?:it|this(?:\s+(?:one|step|slide|scene))?|the\s+(?:scene|step|slide|picture))\s+)?(?:be\s+|look\s+like\s+|into\s+|to\s+|at\s+|the\s+)*|at\s+)(night|day|evening|dusk|sunset)(?:\s*time)?(?:\s+(?:on|in|for|again|now|please))*$/i
const HOURS = { night: 'night', day: 'day', evening: 'dusk', dusk: 'dusk', sunset: 'dusk' }

/**
 * The wishes of one sentence, each on its own ("show step 2 from behind", "light it from the left"), or null where there is
 * one, or where a word says something of the talk.
 */
export function wishesOf(text) {
  const words = plainOf(text).replace(/[.!?](?=\s)/g, ';')
  if (!words || words.length > 160 || TOPIC.test(words) || !known(words.replace(/\b(?:flat|present|play)\b/gi, ' '))) return null
  const parts = words.split(/\s*[,;](?!\s*(?:and\s+)?\d)\s*(?:(?:and|but|then|also)\s+)*|\s+(?:and|but)\s+(?:(?:then|also)\s+)*(?!\d|then\b|also\b)|\s+then\s+|\s+with\s+(?=.*\b(?:light(?:ing)?|shadows?|sun|stars|background)\b)/i).filter(Boolean)
  return parts.length > 1 ? parts : null
}
/** Whether a wish names something only a scene has, so that it is not about what the talk says. */
export const ofScene = (words) => /\b(?:light(?:ing)?|shadows?|sun|camera|angle|background|3[- ]?d)\b/i.test(words)

/** Steps named in "5, 6 and 8" or "5 to 8", as the presenter's bar counts them: 0 is the opening. */
function numbers(text) {
  const out = []
  for (const [, a, b] of text.matchAll(/(\d{1,3})(?:\s*(?:to|through|-)\s*(\d{1,3}))?/g)) for (let n = Number(a); n <= Math.min(Number(b || a), Number(a) + 60); n += 1) out.push(n)
  return [...new Set(out)]
}

const ONE = String.raw`(?:step|slide|scene|one)`
/** Where a scene is taken from: "the step before", "the previous one", "step 2", "the opening". */
const PLACES = String.raw`(?:(?:the\s+)?(?:${ONE}\s+before(?:\s+(?:it|this)(?:\s+${ONE})?)?|previous(?:\s+${ONE})?|before$)|((?:the\s+)?(?:${ONE}\s+after(?:\s+(?:it|this)(?:\s+${ONE})?)?|next\s+${ONE}))|(?:step|slide)\s+(?:number\s+)?(\d{1,3})|((?:the\s+)?opening(?:\s+${ONE})?))`
const SOURCE = new RegExp(String.raw`\b(?:as|like|of|from)\s+(?:(?:on|in|at|for|of)\s+)?${PLACES}(?!\w)|\b(?:the\s+)?previous\s+${ONE}'s(?!\w)`, 'i')
const LIKE = new RegExp(String.raw`\b(?:as|like)\s+(?:(?:on|in|at|for|of)\s+)?${PLACES}(?!\w)`, 'i')
/** "Make step 3 the same as step 2", "like the step before": one step seen as another, all of its scene. */
const ALIKE = new RegExp(String.raw`^(?:please\s+)?(?:(?:make|show|set|have)\s+(?:(?:step|slide)\s+(?:number\s+)?\d{1,3}|(?:the\s+)?opening|this(?:\s+${ONE})?|it)\s+(?:look\s+|be\s+)?)?(?:(?:just|exactly)\s+)?(?:(?:the\s+)?same\s+as|like)\s+${PLACES}(?:\s+please)?$`, 'i')
const ONTO = new RegExp(String.raw`\b(?:on|to|for|in)\s+(?:the\s+)?(?:(next\s+${ONE}|${ONE}\s+after\b)|previous\s+${ONE}|${ONE}\s+before\b)`, 'i')
/** "The same angle as the step before", "use this angle on the next step", or null. pointed: whether the step on the screen may be meant without a word for it. */
function likeAsk(words, pointed) {
  const things = [...new Set([...words.replace(/\b(?:step|slide|scene)\s+(?:before|after)\b|\b(?:previous|next|this)\s+scene(?:'s)?\b(?=.*\b(?:angle|camera|light(?:ing)?|background)\b)/gi, ' ').matchAll(/\b(?:(scenes?|view)|(angles?|camera)|(light(?:ing)?)|(backgrounds?|space))\b/gi)].map(([, whole, angle, light]) => (whole ? '' : angle ? 'angle' : light ? 'light' : 'space')))]
  const alike = pointed && !things.length && ALIKE.test(words)
  if (!alike && (!things.length || !/\bsame\b|^(?:please\s+)?(?:use|copy|put|give|take|apply|repeat|show|set|make)\b/i.test(words))) return null
  const only = things.length === 1 && things[0] ? { only: things[0] } : {}
  // (the step after "as" or "like" is only read: of "the light of step 3 the same as step 2" it is step 3 that changes)
  const from = LIKE.exec(words) ?? SOURCE.exec(words)
  if (!from) {
    const onto = pointed && /\bthis\b|\bsame\b/i.test(words) && ONTO.exec(words)
    if (onto) return { want: 'copy', here: true, next: onto[1] ? 1 : -1, ...only }
    const named = pointed && /\bthis\s+(?:camera|angle|light|background|space|scene|view)/i.test(words), to = named ? numbers((words.match(STEPS) ?? []).join(' ')) : []
    return to.length ? { want: 'copy', to, ...only } : named && EVERY.test(words) ? { want: 'copy', ...only } : null
  }
  const rest = `${words.slice(0, from.index)} ${words.slice(from.index + from[0].length)}`
  const source = from[2] ? { step: Number(from[2]) } : from[3] ? { step: 0 } : { here: true, like: from[1] ? 1 : -1 }
  const every = EVERY.test(rest), to = every ? [] : [...(OPENING.test(rest) ? [0] : []), ...numbers((rest.match(STEPS) ?? []).join(' '))]
  if (to.length) return { want: 'copy', ...source, to, ...only }
  if (every) return { want: 'copy', ...source, all: true, ...only }
  return pointed || POINTED.test(rest) || THIS.test(rest) ? { want: 'copy', ...source, here: true, ...only } : null
}

/** The step a sentence names, or -1. */
const stepIn = (words) => Number(words.match(STEP)?.[1] ?? (OPENING.test(words) ? 0 : -1))

export function sceneAsk(text, { presenting = false, stepIsNote = null } = {}) {
  const said = plainOf(text)
  if (!said || said.length > 160 || TOPIC.test(said) || !known(said)) return null
  const like = likeAsk(said, presenting)
  if (like) return like
  const lightly = /\b(?:light(?:ing|s)?|sun(?:light)?|shadows?)\b/i.test(said), pointed = POINTED.test(said) && (presenting || lightly)
  // ("here" says which step, and nothing else)
  const words = pointed ? said.replace(/\s*\b(?:(?<!\bthe\s)right\s+)?here\b(?=\s*$)/i, /\b(?:get|go|come|move|travel|fly)(?:ing)?\s+(?:right\s+)?here$/i.test(said) ? ' to it' : '').trim() || said : said
  const n = stepIn(words)
  const every = EVERY.test(words)
  const at = n >= 0 ? { step: n } : every ? { all: true } : {}
  const named = n >= 0 || every || THIS.test(words) || pointed || presenting
  // the words can only be about a step of the talk
  const ours = presenting || (n >= 0 && stepIsNote?.(n) === false)
  const cue = ours || CUE.test(words)
  const oneStep = n >= 0 || THIS.test(words) || pointed

  // back to automatic
  if (/\bautomatic(?:ally)?\b/i.test(words) && (named || /\bscenes?\b/i.test(words)) && /^(?:please\s+)?(?:(?:make|set|put|turn|let|take|play|show)\s+)?(?:slatebox\s+(?:choose|set)\s+)?.{0,40}\bautomatic(?:ally)?(?:\s+(?:again|please))?$/i.test(words)) return { want: 'auto', ...(n >= 0 ? at : every || /\bscenes\b/i.test(words) ? { all: true } : {}) }

  // one more scene of a step
  if (/\badd\s+(?:another|one\s+more|a(?:\s+second|\s+new)?)\s+(?:scene|view|angle)\b/i.test(words) || /\b(?:show|see)\s+step\s+\d+\s+(?:once\s+)?(?:again|twice)\b.*\b(?:angle|side)\b/i.test(words)) return named ? { want: 'add', ...(n >= 0 && at) } : null

  // a step's scene on others
  const thing = words.match(/\b(scenes?|angles?|light(?:ing)?|backgrounds?|space|view)\b/i)?.[1].toLowerCase()
  const same = /\bsame\b/i.test(words), copies = /^(?:please\s+)?(?:use|copy|put|give|apply|repeat|show)\b/i.test(words)
  if (thing && (same || copies)) {
    const split = words.search(/\b(?:on|to|for|in)\s+(?:the\s+)?(?:every\b|all\b|each\b|steps?\b|slides?\b)/i)
    const [before, after] = split >= 0 ? [words.slice(0, split), words.slice(split)] : [words, '']
    const from = stepIn(before)
    const only = /^scene|^view/.test(thing) ? {} : { only: /^angle/.test(thing) ? 'angle' : /^light/.test(thing) ? 'light' : 'space' }
    if (after && (from >= 0 || same)) return { want: 'copy', ...(from >= 0 && { step: from }), ...(!EVERY.test(after) && { to: numbers(after) }), ...only }
  }

  const set = {}, unset = [], by = {}
  const rest = words.replace(STEPS, ' ').replace(/\s+/g, ' ') // no step's number among the degrees and seconds
  const light = {}

  // how the talk gets there
  const seconds = Number(rest.match(/\b(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)\b/i)?.[1]) || 0
  const pace = seconds ? seconds * 1000 : /\bslow(?:ly|er)?\b/i.test(words) ? 2600 : /\b(?:quick(?:ly|er)?|fast(?:er)?)\b/i.test(words) ? 800 : 0
  if (oneStep && /\bcut\s+(?:straight\s+|right\s+)?(?:in)?to\s+(?:(?:this|the)\s+)?(?:step|slide|scene)\b/i.test(words)) set.glide = { cut: true }
  else if (named && /\bswoop(?:s|ing)?\b/i.test(words)) set.glide = { feel: 'swoop', ...(seconds && { ms: seconds * 1000 }) }
  else if (named && /\b(?:glide|soft(?:ly)?\s+land(?:ing)?|land\s+softly)\b/i.test(words)) {
    const glide = { ...(pace && { ms: pace }), ...(/\bsoft(?:ly)?\b/i.test(words) && { feel: 'soft' }) }
    if (Object.keys(glide).length) set.glide = glide; else unset.push('glide')
  } else if (named && pace && /\b(?:slow|fast|quick)(?:er)?\s+(?:move|glide|way|flight)\b/i.test(words)) set.glide = { ms: pace }
  else if (named && seconds && /\b(?:get|go|come|move|travel|fly)(?:ing)?\s+(?:in)?to\b/i.test(words)) set.glide = { ms: seconds * 1000 }

  // what is behind it
  const behind = /(?<!\bfrom (?:the )?)\bbehind\b(?!\s*$)|\bbackground\b|\bspace\b/i.test(words)
  if (named || cue) {
    const own = /\b(?:the\s+)?slate's\s+own\s+(?:background|ground|color|space)\b/i.test(words) || (cue && /\b(?:no|remove\s+the|take\s+away\s+the)\s+(?:space|stars|background)\b/i.test(words))
    if (own) unset.push('space')
    else if (/\b(?:stars|starry|night\s+sky)\b/i.test(words) && (behind || cue)) set.space = { name: 'stars' }
    else if (behind && /\b(?:drafting|blueprint)\b/i.test(words)) set.space = { name: 'drafting' }
    else if (behind && /\bpaper\b/i.test(words)) set.space = { name: 'paper' }
    else if (behind && cue) {
      const colors = colorsIn(rest)
      if (colors.length > 1) set.space = { gradient: { type: 'linear', colors: colors.slice(0, 3), angle: 180 } }
      else if (colors.length) set.space = { color: colors[0] }
    }
  }

  // the light: "light step 3 from the left", "long shadows", "warmer light"
  const lit = /\b(?:light(?:ing|s)?|lit|sun(?:light)?|golden\s+hour|shadows?|day ?light|(?:night|dark|day|bright|dusk|evening|sunset|paper|drafting|blueprint)\s+look)\b/i.test(words)
  // without a step it is the whole of what is said, or 3D is named
  const plain = named || cue || /^(?:please\s+)?(?:(?:make|use|give|have|with|set|turn)\s+(?:me\s+|it\s+|the\s+)*)?(?:light|lighting|sun|shadows?|softer|harder|stronger|warmer|cooler|colder|long(?:er)?|short(?:er)?|no)\b.{0,40}$/i.test(words)
  // said the other way round ("make the shadows longer") it has to be of a scene: a slate may have a sun of its own
  const scene = named || cue
  const is = ([before, behind_]) => before.test(rest) || (scene && behind_.test(rest))
  const from = lit && words.match(new RegExp(String.raw`\b(?:(?:day|sun)?light(?:ing)?|lit|sun)\b.*\bfrom\s+(?:the\s+)?${SIDE}\b`, 'i'))
  const moved = lit && !from && scene ? words.match(MOVED) : null
  const side = (from?.[1] ?? moved?.[1] ?? moved?.[2])?.toLowerCase().replace(/\s+/g, ' ')
  const [none, back] = [lit && NO_SHADOWS.test(words), lit && scene && SHADOWS_ON.test(words)]
  if (lit && plain && !set.space) {
    if (side === 'above' || side === 'overhead') light.high = 86
    else if (side) light.from = FROM[side]
    if (is(LONG) || (scene && (LOW.test(rest) || /\bgolden\s+hour\b/i.test(rest)))) light.high = 25
    else if (is(SHORT) || (scene && HIGH.test(rest))) light.high = 75
    if (none) light.strength = 0
    else if (back) unset.push('light.strength')
    else if (is(SOFTER) || (scene && is(PALE))) light.strength = 0.5
    else if (is(HARDER) || (scene && is(DARKER))) light.strength = 1.6
    // "sunset light from the right" is both; "darker shadows" is no night
    if (scene && !back && light.strength === undefined) {
      const look = LOOKS.find(([, one]) => one.test(rest.replace(/\blight(?:ing|s)?\b/gi, ' ')))?.[0] ?? (LIGHTS_OFF.test(words) ? 'night' : /\bbrighten\s+the\s+light/i.test(words) ? 'day' : null)
      if (look) set.look = look
    }
  }
  const hour = ours && !lit && rest.match(TIME)?.[1].toLowerCase()
  if (hour && (oneStep || every || /\b(?:it|this|the|at|into)\b/i.test(rest))) set.look = HOURS[hour]
  // "make it warmer" may be its words: "warmer" alone, "make step 3 warmer" and "warmer light" are not
  const tinted = !set.space && (!set.look || side) && (lit ? plain : ours && (WARMER.test(words) || (oneStep && /\b(?:warmer|cooler|colder)\b/i.test(words))))
  if (tinted && /\bwarm(?:er)?\b/i.test(words)) light.warmth = 0.5
  if (tinted && /\bgolden\b/i.test(words)) light.warmth = 0.8
  if (tinted && /\b(?:cool(?:er)?|cold(?:er)?)\b/i.test(words)) light.warmth = -0.5
  if (Object.keys(light).length) set.light = light

  // the angle, which "light from the left" is not about
  const showing = named && !side && !none && !back
  if (showing) {
    const stop = ANGLES.find(([one]) => one.test(words))?.[1]
    const [, way] = rest.match(/\b(left|right)\b/i) || []
    const degrees = Number(rest.match(/(\d{1,3}(?:\.\d+)?)\s*(?:°|degrees?|deg\b)/i)?.[1]) || 0
    const much = LITTLE.test(words) ? 0.5 : MUCH.test(words) ? 2 : 1
    if (stop) Object.assign(set, stop)
    else if (cue && /\b(?:turn|rotate|spin|swing|orbit)\b/i.test(words)) {
      const sign = way?.toLowerCase() === 'left' ? -1 : 1
      if (/\b(?:around|all\s+the\s+way|half\s+way\s+round|round)\b/i.test(words) && !way) set.turn = 180
      else if (way && degrees) set.turn = sign * degrees
      else if (way) by.turn = sign * 15 * (/\bmore\b/i.test(words) ? 1 : much)
    } else if (presenting && /^(?:please\s+)?(?:(?:a\s+(?:little|bit|touch)|slightly|much|a\s+lot|some)\s+)?(?:more|further|farther)\s+to\s+the\s+(?:left|right)$/i.test(words)) {
      by.turn = (way.toLowerCase() === 'left' ? -15 : 15) * (LITTLE.test(words) ? 0.5 : MUCH.test(words) ? 2 : 1)
    } else if (/\b(?:lean|tilt)\b(?!\s+(?:more\s+)?(?:into|on)\b)/i.test(words) && (cue || /\blean\b/i.test(words))) {
      if (degrees) set.tilt = degrees
      else by.tilt = (/\b(?:less|forward|flatter|down(?:wards?)?)\b/i.test(words) ? -1 : 1) * 15 // (down: seen more from above)
    } else if (/\blook\s+down\s+(?:on|at)\b|^(?:please\s+)?from\s+above\b|\b(?:raise\s+the|higher)\s+(?:camera|angle|view)\b|\b(?:show|see|view)\b.*\bfrom\s+above\b/i.test(words)) set.tilt = 20
    if (/\b(?:closer|nearer|zoom\s+in)\b(?!\s+to\b)/i.test(words) && (cue || !/\bmove\b/i.test(words))) by.near = much === 2 ? 1.6 : 1.25
    else if (/\b(?:further|farther)\s+(?:away|back|out)\b|\bzoom\s+out\b/i.test(words)) by.near = much === 2 ? 0.625 : 0.8
    // a step can be moved up in the talk: up and down are said of the picture
    const picture = /\b(?:picture|camera|view|scene)\b/i.test(words)
    if (cue && !stop && /\b(?:move|shift|slide)\b/i.test(words) && (picture || n >= 0)) {
      const far = much === 0.5 ? 0.1 : 0.2
      if (way) by.x = way.toLowerCase() === 'left' ? -far : far
      if (picture && /\bup\b/i.test(rest)) by.y = far; else if (picture && /\bdown\b/i.test(rest)) by.y = -far
    }
    // "spin it around slowly": a scene stands still, so its pace is that of the way there
    if (pace && !set.glide && !unset.includes('glide') && (Object.keys(by).length || ['turn', 'tilt'].some((key) => key in set))) set.glide = { ms: pace }
  }

  if (!Object.keys(set).length && !unset.length && !Object.keys(by).length) return null
  return { want: 'scene', ...at, ...(Object.keys(set).length && { set }), ...(unset.length && { unset }), ...(Object.keys(by).length && { by }) }
}
