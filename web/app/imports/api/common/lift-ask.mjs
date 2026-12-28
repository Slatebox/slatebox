// "Present this in 3D", read from plain words: one reader for Ask Slatebox (chat-intents/share-present.mjs), the refine
// box and the brief of create_presentation. It reads how a presentation is shown, never what it is about: "a
// presentation about our 3D printer" asks for nothing here. Pure.
//
//   liftAsk(text, { presenting, stepIsNote }) → { want, step?, here?, which?, move?, look? } | null     presenting: said to the presentation on
//   screen; stepIsNote: see scene-ask.mjs
//     want  'on'    steps go into 3D (which ones: liftPlan.mjs); with `step`, that one, with `move` when one was named
//           'off'   flat again, all of it or one `step`
//           'calm'  3D that fades in and does not travel
//           'look'  another light: `look`
//           'undo'  (said to the presentation on screen) the last change taken back
//           'scene', 'copy', 'add', 'auto'   how a step is seen: scene-ask.mjs
//     step  as the presenter's bar counts it on the live canvas, where 3D plays: 0 is the opening, so it is the step's index too
//     here, which   "make this step flat", "make the last one flat": step-words.mjs, which reads all that is about 'off'
//     which, unsure   a no, a stop or a "get rid of" beside 3D that can't be read: it never turns 3D on, nothing is changed, and the person is asked
//     onlyThis   with here: "put this in 3D", which might have meant all of it, so the answer says how to ask for that
//     like, next   of a scene copied from or to a step beside the one on the screen: scene-ask.mjs
//     left  wishes of the same sentence that this does not do, as they were said ("make the shadows green")
//     more  true: the sentence says something of the talk itself too, which is for the agent
import { ofScene, sceneAsk, wishesOf } from './scene-ask.mjs'
import { ownWords } from './lift-no.mjs'
import { NO, QUESTION, saysHow, stepWords } from './step-words.mjs'

const D2 = String.raw`(?:2[- ]?d|two[- ]?d(?:imensions?|imensional)?)`
const D3 = String.raw`(?:3[- ]?d|three[- ]?d(?:imensions?|imensional)?)`
const re = (source) => new RegExp(source, 'i')
const HERE = String.raw`(?:(?:this|it|the|my|our|that)\s+)?(?:whole\s+|entire\s+)?(?:presentation|deck|talk|slides?|slide ?show|slate|board|canvas|it|this)?`
const HAS_3D = re(String.raw`\b${D3}\b`)
/** 3D as a thing, not a way of showing: "3D models", "our 3D printer". */
const THING = re(String.raw`\b${D3}[- ]+(?:print\w*|model\w*|assets?|files?|scan\w*|render\w*|game\w*|art|artists?|animat\w*|design\w*|tools?|software|engine\w*|graphics?|shapes?|objects?|parts?|movies?|films?|glasses|tv|cad|roadmap|team|product\w*|studio|world|maps?|charts?|viewers?|sensors?|cameras?)\b`)
const IN_3D = re(String.raw`\bin\s+(?:full\s+)?${D3}(?:\s+(?:mode|view))?\b`)
/** What follows is a topic: the words after it are not about how it is shown, unless they say "in 3D" at their end. */
const TOPIC = /\b(?:about|on|for|covering|regarding|explaining|of)\s+(?!(?:step|slide)\b|it\b|this\b|all\b|every\b)/i
const STEP = /\b(?:step|slide)\s+(?:number\s+)?(\d{1,3})\b/i
/** The step the bar counts as 0, by its name. */
const OPENING = /\b(?:the|on|show|make|put)\s+(?:the\s+)?(?:opening|cover)(?:\s+(?:step|slide|scene))?(?=\s*(?:$|[.!?,]|in\b|into\b|flat\b|2|3|to\b|back\b))/i
const AT_END = re(String.raw`\bin\s+(?:full\s+)?${D3}(?:\s+(?:mode|view))?(?:\s+(?:please|for me|now))?[.!?\s]*$`)

const LIGHTS = [
  ['night', /\b(?:dark(?:er)?|dim(?:mer)?|night|moody|dramatic|spotlights?)\b/i],
  ['day', /\b(?:day ?light|day|bright(?:er)?|light(?:er)?)\b/i],
  ['dusk', /\b(?:dusk|evening|sunset|warm(?:er)?)\b/i],
  ['paper', /\bpaper\b/i],
  ['drafting', /\b(?:drafting|blueprint)\b/i],
]
const MOVES = [
  ['layers', /\b(?:(?:take|pull|spread|move)\s+(?:the\s+)?(?:layers?|levels?|frames?)\s+apart|(?:show|separate|explode|split|spread)\s+(?:out\s+)?(?:the\s+)?layers?)\b/i],
  ['follow', /\b(?:follow|trace|light up|run (?:the )?light along)\s+(?:the\s+)?(?:links?|lines?|connections?|arrows?|flow|path)\b/i],
  ['hold', /\b(?:hold|lift|pick|raise|float)\s+(?:up\s+)?(?:the\s+)?(?:part|piece|bracket|plate|model|component)(?:\s+up)?\b/i],
  ['stand', /\bstand\s+(?:the\s+)?(?:notes?|cards?|them|it)\s+up\b|\bstand\s+up\s+the\s+(?:notes?|cards?)\b/i],
]

const UNSURE = Object.freeze({ want: 'on', which: true, unsure: true })
const ABOUT = /\b(?:about|covering|regarding|explaining)\b/i
/** A no that NO does not list, for it is one only beside a wish: "get rid of", "nobody wants", "has to go". */
const NO_TOO = /\b(?:rid|nope|nah|nobody|no\s+one|everything\s+but|anything\s+but|give\s+up|(?:has|have|must|needs?)\s+(?:to\s+)?go|makes?\s+\w+\s+(?:dizzy|sick))\b/i
/** "3D? nein", "3D aber nicht jetzt". */
const NO_GERMAN = /\b(?:nein|nicht|nichts|kein\w*|ohne|niemals)\b/i
/** Spoken of beside 3D in a short sentence, both are about how it plays: "no music but keep the 3D". */
const SOUND = /\b(?:music|sounds?|audio)\b/i
const WHY = /\b(?:why|how\s+come)\b/i
/** What says no to something else: "no, show it", "not flat", "no motion", "until the end". */
const OTHER_NO = [/^(?:no|nope|stop|wait|not? that)\s*[,:]\s*(?=\w)/i, /\b(?:not|never|no|instead\s+of|rather\s+than)\s+(?:so\s+|too\s+|in\s+|longer\s+)*(?:flat|2[- ]?d)\b/gi,
  /\b(?:no|without|less|not?\s+so\s+much)\s+(?:the\s+|any\s+)?(?:motion|movements?|moving|animations?|shadows?|lights?|sound|music)\b/gi, /\b(?:to|until|till|at|in)\s+the\s+end\b/gi]
/** Whether words about 3D have a no in them (what is a no to something else was set aside before: lift-no.mjs). */
function doubted(text) {
  const words = OTHER_NO.reduce((left, one) => left.replace(one, ' '), String(text ?? '').replace(/[“”"]/g, ' ').replace(/\s+/g, ' ').trim())
  const told = words.slice(0, ABOUT.exec(words)?.index ?? words.length)
  return NO.test(told) || NO_TOO.test(told) || NO_GERMAN.test(told)
}
/**
 * For a place where the only other reading is a new plan (the refine box): a question about 3D, or 3D with any no beside it
 * ("no music or 3D"), that liftAsk leaves to the agent → the ask that changes nothing and asks back, or null.
 */
export function liftUnsure(text) {
  const said = String(text ?? '').trim(), words = String(ownWords(text).text ?? '').trim()
  if (HAS_3D.test(said) && SOUND.test(said) && NO.test(said) && !THING.test(said) && !ABOUT.test(said) && said.split(/\s+/).length <= 9) return UNSURE
  return HAS_3D.test(words) && saysHow(words) && !ABOUT.test(words) && (doubted(words) || NO.test(words) || QUESTION.test(words)) ? UNSURE : null
}

/** options: { presenting } said to the presentation on the screen; { stepIsNote } whether "step 3" is a note of the slate. */
export function liftAsk(said, options = {}) {
  const own = ownWords(said)
  let ask = readAsk(said, options)
  // "in 3D, but don't change my words": read without the no that belongs to the words
  if (own.text !== said && (!ask || ask.want === 'on' || ask.want === 'off')) {
    ask = readAsk(own.text, options)
    if (ask && own.left.length) ask = { ...ask, left: [...(ask.left ?? []), ...own.left] }
  }
  if (ask?.want !== 'on') return ask
  // "why is this in 3D?" is a question, not a wish
  if (WHY.test(said) && !/\bwhy\s+(?:not|don['’]?t)\b/i.test(said)) return null
  return doubted(own.text) ? UNSURE : ask
}

/** Nothing but where the camera of a talk stands: "camera from the left", "a low camera angle". */
const CAMERA = new RegExp(String.raw`^(?:please\s+)?(?:(?:a|the)\s+)?(?:camera(?:\s+(?:angle|view))?\s+(?:from\s+(?:the\s+)?(?:left|right|front|back|side|behind|below)|straight\s+on|head[- ]on)|(?:straight[- ]on|head[- ]on|low(?:er)?)\s+camera(?:\s+(?:angle|view))?)(?:\s+(?:now|please))*[.!\s]*$`, 'i')

const ON_SCREEN = /\b(?:this|that)\s+(?:one|step|slide|scene)\b|\bhere\b/i

/** The shortest words, said to the presenter's own box: "3D", "this in 2D" (the step on screen), "all steps in 3D" (the talk), "night", "blue light". */
const PLEASE = String.raw`(?:\s+(?:here|now|please))*[.!\s]*$`
const SHORT = re(String.raw`^(?:please\s+)?(?:(?:now|here|this(?:\s+one)?)\s+)*(?:in(?:to)?\s+)?(?:(${D3})|${D2})(?:\s+on)?${PLEASE}`)
const SHORT_ALL = re(String.raw`^(?:please\s+)?(?:(?:make|put|show|play|present|turn|set)\s+)?(?:(?:all|every|each)(?:\s+of)?(?:\s+(?:the|my|our))?\s+(?:steps?|slides?|scenes?)|everything|all|the\s+(?:whole|entire)\s+(?:talk|presentation|deck|thing))\s+(?:(?:in(?:to)?|to)\s+)?(?:(${D3})|${D2})${PLEASE}`)
const SHORT_LIGHT = re(String.raw`^(?:please\s+)?(night|day|evening|dusk|sunset|bright(?:er)?|dark(?:er)?|dim(?:mer)?)(?:\s*time)?${PLEASE}`)
/** "Put this in 3D" is the step on the screen, as "make this flat" is; the answer says how to have it on all of them (liftApply.mjs). */
const THIS_IN_3D = re(String.raw`^(?:please\s+)?(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:make|turn|put|get|set|switch|bring)\s+(?:only\s+|just\s+)?this\s+(?:(?:in(?:to)?|to)\s+)?${D3}(?:\s+(?:here|now|please))*[.!?\s]*$`)
/** And its no: "don't put this in 3D", "this shouldn't be in 3D". */
const THIS_NOT_3D = re(String.raw`^(?:please\s+)?(?:(?:do\s+not|don['’]?t)\s+(?:make|turn|put|get|set|switch|bring)\s+this(?:\s+one)?|this(?:\s+one)?\s+(?:should\s+not|shouldn['’]?t|must\s+not|mustn['’]?t)\s+be|not\s+this(?:\s+one)?)\s+(?:(?:in(?:to)?|to)\s+)?${D3}${PLEASE}`)
/** "Make it darker", and nothing more: the light on the step, changed at once. With another wish in it it may be about the words. */
const MAKE_LIGHT = re(String.raw`^(?:please\s+)?make\s+(?:it|this(?:\s+(?:one|step|slide|scene))?)\s+(?:(?:a\s+(?:little|bit|lot)|slightly|much|even)\s+)?(bright(?:er)?|darker|dimmer)${PLEASE}`)
const UNDO = /^(?:please\s+)?(?:undo|take\s+(?:it|that|this)\s+back)(?:\s+(?:it|that|this|the\s+last\s+change))?(?:\s+please)?[.!\s]*$/i
const TINTED = re(String.raw`^(?:please\s+)?(?:(?:a|more|some)\s+)?(?:(blue|cyan|teal)|orange|amber|yellow)(?:r|er)?\s+light(?:ing|s)?${PLEASE}`)
function shortest(text) {
  const words = String(text ?? '').replace(/[\u201c\u201d"]/g, ' ').replace(/\s+/g, ' ').trim()
  const one = SHORT.exec(words), all = !one && SHORT_ALL.exec(words)
  if (UNDO.test(words)) return { want: 'undo' }
  if (one) return { want: one[1] ? 'on' : 'off', here: true }
  if (all) return all[1] ? { want: 'on', whole: true } : { want: 'off' }
  if (THIS_NOT_3D.test(words)) return { want: 'off', here: true }
  if (THIS_IN_3D.test(words)) return { want: 'on', here: true, onlyThis: true }
  const light = (SHORT_LIGHT.exec(words) ?? MAKE_LIGHT.exec(words))?.[1], tint = TINTED.exec(words)
  // (a light is warm or cool: it has no other colors)
  return light ? `${light} light` : tint ? (tint[1] ? 'cooler light' : 'warmer light') : null
}

function readAsk(said, options = {}) {
  const short = options.presenting ? shortest(said) : null
  if (short?.want) return short
  const text = short ?? said
  // read whole first: "turn off 3D but keep it on this step" is no wish and another one, "on this step, turn 3D off" is one
  const steps = stepWords(text)
  if (steps === null || (steps && !steps.left)) return steps
  const wishes = wishesOf(text)
  const all = wishes && allOf(wishes, options)
  if (!all) return oneOf(text, options)
  // more than one wish: no part of it, read on its own, may reach further than the step the sentence is about
  if (steps && (all.all || all.here !== steps.here || all.step !== steps.step || (all.want !== steps.want && !(steps.want === 'on' && all.want === 'scene')))) return steps
  return all.talk ? null : all
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const parts = ({ set = {}, by = {}, unset = [] }) => [...Object.entries(set).flatMap(([key, value]) => (key === 'light' ? Object.keys(value).map((one) => `light.${one}`) : [key])), ...Object.keys(by), ...unset]
/** Two wishes for one step as one, or null where they are for different steps, want different things or contradict each other. */
function together(a, b) {
  // "make it 3D and soften the light": light and space can be the whole talk's
  if (a.here || b.here) {
    // "put this step in 3D and light it from the left": both of the step on the screen
    if (a.step !== undefined || b.step !== undefined || a.all || b.all) return null
    const { here: _a, ...one } = a, { here: _b, ...two } = b
    const { all: _all, ...both } = together(one, two) ?? {}
    return both.want ? { ...both, here: true } : null
  }
  if (a.want === 'on' && !a.move && b.want === 'scene' && (a.step === undefined ? b.step === undefined && !parts(b).some((key) => ['turn', 'tilt', 'near', 'x', 'y'].includes(key)) : a.step === (b.step ?? a.step))) return { ...b, ...(a.step === undefined ? { all: true } : { step: a.step }) }
  if (b.want === 'on' && a.want === 'scene') return together(b, a)
  if (a.want !== 'scene' || b.want !== 'scene' || (a.step !== undefined && b.step !== undefined && a.step !== b.step) || (a.step !== undefined && b.all) || (a.all && b.step !== undefined)) return null
  const has = parts(a)
  if (parts(b).some((key) => has.includes(key))) return null
  const light = a.set?.light && b.set?.light ? { light: { ...a.set.light, ...b.set.light } } : {}
  const out = { ...a, ...b, ...((a.set || b.set) && { set: { ...a.set, ...b.set, ...light } }), ...((a.by || b.by) && { by: { ...a.by, ...b.by } }), ...((a.unset || b.unset) && { unset: [...(a.unset ?? []), ...(b.unset ?? [])] }) }
  return out
}
/** Several wishes in one sentence: one ask that does those for one step, and says which it leaves. Null: read it as one. */
function allOf(wishes, options) {
  const read = (words, on = false) => oneOf(words, on ? { ...options, presenting: true } : options)
  const found = [], left = []
  let open = '', named = false, talk = false
  const drop = (words) => { if (ofScene(words)) left.push(words); else talk = true }
  for (const words of wishes) {
    const ask = read(words, named)
    const last = found.at(-1)
    if (!ask && last && !open) {
      // "move the picture up and to the left": the second half needs the first
      const both = read(`${last.words} and ${words}`, named)
      if (both && !same(both, last.ask) && parts(last.ask).every((key) => parts(both).includes(key)) && same(both.step, last.ask.step)) found[found.length - 1] = { words: `${last.words} and ${words}`, ask: both }
      else drop(words)
      continue
    }
    const whole = open && read(`${open} and ${words}`, named)
    if (!ask && !whole) { open = open ? `${open} and ${words}` : words; continue }
    if (whole && !same(whole, ask)) found.push({ words: `${open} and ${words}`, ask: whole })
    else { if (open) drop(open); found.push({ words, ask }) }
    open = ''
    named ||= found.at(-1).ask.step !== undefined
  }
  if (open) drop(open)
  if (!found.length) return null
  let main = found[0].ask
  for (const { words, ask } of found.slice(1)) { const both = together(main, ask); if (both) main = both; else left.push(words) }
  // what may be about the talk goes to the agent; the rest comes along only where it can be nothing else
  if (talk && !found.some(({ words }) => oneOf(words, { ...options, presenting: false }) || /\b(?:show|see|view|light)\s+(?:it|this|me)\b/i.test(words))) return { talk: true }
  return { ...main, ...(left.length && { left }), ...(talk && { more: true }) }
}

function oneOf(text, { presenting = false, stepIsNote = null } = {}) {
  const words = String(text ?? '').replace(/[“”"]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!words || words.length > 2000) return null
  const steps = stepWords(text)
  if (steps !== undefined) return steps
  const step = Number(words.match(STEP)?.[1] ?? (OPENING.test(words) ? 0 : -1))
  const at = step >= 0 ? { step } : {}
  // calm and light are the whole talk's here: asked for one step, the agent reads it, and the other steps stay
  const ofOne = step >= 0 || /\b(?:this|that)\s+(?:one|step|slide|scene)\b/i.test(words)
  const about = TOPIC.exec(words)
  // the part that is about how to show it: all of it without a topic, else what comes before the topic, or a closing "in 3D"
  const told = about ? words.slice(0, about.index) : words
  const showing = !THING.test(told)

  if (showing && HAS_3D.test(told) && (/\b(?:calm(?:er)?|gentl(?:e|er|y)|still|less motion|no (?:motion|movement|moving)|slow(?:er)?)\b/i.test(told))) return ofOne ? null : { want: 'calm' }
  if (/^(?:use\s+)?(?:calm motion|less motion)(?:\s+please)?[.!?]*$/i.test(words)) return { want: 'calm' }

  if (!about || step >= 0) {
    const move = MOVES.find(([, words_]) => words_.test(words))?.[0]
    // "follow the links on step 3": a move is one step's, or it is said of 3D
    if (move && (step >= 0 || (HAS_3D.test(words) && showing))) return { want: 'on', ...at, move }
  }
  // how a step is seen; "darker 3D lighting", with no step, is the whole talk's look, below
  const seen = THING.test(words) ? null : sceneAsk(words, { presenting, stepIsNote })
  const whole = HAS_3D.test(words) && step < 0 && seen?.want === 'scene' && !seen.all && !seen.set?.space && !seen.set?.light?.from && !seen.set?.glide
  // "softer shadows on this step" in the chat, where no step is known here: placed() puts it in, and it is never the whole talk
  if (seen && !(whole && !presenting)) return !presenting && seen.step === undefined && !seen.all && ON_SCREEN.test(words) ? { ...seen, here: true } : seen
  // "camera from the left" in the chat: of one step, which placed() puts in, or the answer asks for. Only where that is all
  // that is said: "add a camera from the front" is about something to draw
  if (!seen && !presenting && CAMERA.test(words)) {
    const one = sceneAsk(words, { presenting: true, stepIsNote })
    if (one?.want === 'scene' && one.set?.turn !== undefined && one.set.tilt !== undefined) return { ...one, here: true }
  }
  const light = /\b(?:light(?:ing|s)?|look|scene)\b/i.test(told) || /^(?:make it\s+|use\s+)?day ?light[.!?]*$/i.test(told)
  if (light && ((showing && HAS_3D.test(told)) || /^(?:make it\s+|use\s+)?day ?light[.!?]*$/i.test(told))) {
    const plain = told.replace(/\blight(?:ing|s)\b/gi, ' ')
    const look = LIGHTS.find(([, words_]) => words_.test(plain))?.[0]
    if (look) return ofOne ? null : { want: 'look', look }
  }

  if (step >= 0 && IN_3D.test(words) && !THING.test(words.replace(IN_3D, ' '))) return { want: 'on', ...at }
  if (AT_END.test(words) && /\b(?:present|presentation|deck|slides?|slide ?show|talk|show|play|make|put|turn|open|see|view)\b/i.test(words) && !/\b(?:draw|diagram|sketch|chart|print|export|download|save)\b/i.test(told)) return { want: 'on' }
  if (!showing) return null
  if (re(String.raw`^(?:please\s+)?(?:present|show|play|make|put|turn|open|view|see)\s+${HERE}\s*(?:in(?:to)?|as|to)?\s*(?:a\s+)?${D3}(?:\s+(?:mode|view|presentation|deck|talk|slides?|slide ?show))?\b`).test(told)) return { want: 'on' }
  if (re(String.raw`\b(?:make|create|build|give me|i want|i(?:'|’)?d like|need|want)\b.{0,24}\b${D3}\s+(?:presentation|deck|talk|slides?|slide ?show)\b`).test(told)) return { want: 'on' }
  if (IN_3D.test(told) && /\b(?:present|play|presentation|deck|slides?|talk|show)\b/i.test(told)) return { want: 'on' }
  return null
}
