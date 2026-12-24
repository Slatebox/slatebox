// "Present this in 3D", read from plain words: one reader for Ask Slatebox (chat-intents/share-present.mjs), the refine
// box and the brief of create_presentation. It reads how a presentation is shown, never what it is about: "a
// presentation about our 3D printer" asks for nothing here. Pure.
//
//   liftAsk(text) → { want, step?, move?, look? } | null
//     want  'on'    steps go into 3D (which ones: liftPlan.mjs); with `step`, that one, with `move` when one was named
//           'off'   flat again, all of it or one `step`
//           'calm'  3D that fades in and does not travel
//           'look'  another light: `look`
//     step  counted from 0 (people count from 1)

const D3 = String.raw`(?:3[- ]?d|three[- ]?d(?:imensions?|imensional)?)`
const re = (source) => new RegExp(source, 'i')
const HERE = String.raw`(?:(?:this|it|the|my|our|that)\s+)?(?:whole\s+|entire\s+)?(?:presentation|deck|talk|slides?|slide ?show|slate|board|canvas|it|this)?`
const HAS_3D = re(String.raw`\b${D3}\b`)
/** 3D as a thing, not a way of showing: "3D models", "our 3D printer". */
const THING = re(String.raw`\b${D3}[- ]+(?:print\w*|model\w*|assets?|files?|scan\w*|render\w*|game\w*|art|artists?|animat\w*|design\w*|tools?|software|engine\w*|graphics?|shapes?|objects?|parts?|movies?|films?|glasses|tv|cad|roadmap|team|product\w*|studio|world|maps?|charts?|viewers?|sensors?|cameras?)\b`)
const IN_3D = re(String.raw`\bin\s+(?:full\s+)?${D3}(?:\s+(?:mode|view))?\b`)
/** "turn 3D off", "3D view off please": the off after the 3D. */
const D3_OFF = re(String.raw`\b${D3}(?:\s+(?:mode|view|scenes?|steps?))?\s+(?:back\s+)?off\b(?!-)`)
/** What follows is a topic: the words after it are not about how it is shown, unless they say "in 3D" at their end. */
const TOPIC = /\b(?:about|on|for|covering|regarding|explaining|of)\s+(?!(?:step|slide)\b|it\b|this\b|all\b|every\b)/i
const STEP = /\b(?:step|slide)\s+(?:number\s+)?(\d{1,3})\b/i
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

export function liftAsk(text) {
  const words = String(text ?? '').replace(/[“”"]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!words || words.length > 2000) return null
  const step = Number(words.match(STEP)?.[1]) || 0
  const at = step > 0 ? { step: step - 1 } : {}
  const about = TOPIC.exec(words)
  // the part that is about how to show it: all of it without a topic, else what comes before the topic, or a closing "in 3D"
  const told = about ? words.slice(0, about.index) : words
  const showing = !THING.test(told)

  if (/\b(?:flat|2[- ]?d)\b/i.test(told) && (/\b(?:present|make|show|play|put|turn|keep|go|back|leave|set)\b/i.test(told) || /^flat(?:\s+again)?[.!?]*$/i.test(told)) && !/\bflat\s+(?:design|icons?|rate|fee|colou?rs?|style|screw|roof|tax)/i.test(words)) return { want: 'off', ...at }
  if (showing && D3_OFF.test(told)) return { want: 'off', ...at }
  if (showing && HAS_3D.test(told) && /\b(?:turn off|stop|without|remove|no more|not in|switch off|disable)\b/i.test(told)) return /\bmotion|movement|moving\b/i.test(told) ? { want: 'calm' } : { want: 'off', ...at }
  if (showing && HAS_3D.test(told) && (/\b(?:calm(?:er)?|gentl(?:e|er|y)|still|less motion|no (?:motion|movement|moving)|slow(?:er)?)\b/i.test(told))) return { want: 'calm' }
  if (/^(?:use\s+)?(?:calm motion|less motion)(?:\s+please)?[.!?]*$/i.test(words)) return { want: 'calm' }

  if (!about || step > 0) {
    const move = MOVES.find(([, words_]) => words_.test(words))?.[0]
    // "follow the links on step 3": a move is one step's, or it is said of 3D
    if (move && (step > 0 || (HAS_3D.test(words) && showing))) return { want: 'on', ...at, move }
  }
  const light = /\b(?:light(?:ing|s)?|look|scene)\b/i.test(told) || /^(?:make it\s+|use\s+)?day ?light[.!?]*$/i.test(told)
  if (light && ((showing && HAS_3D.test(told)) || /^(?:make it\s+|use\s+)?day ?light[.!?]*$/i.test(told))) {
    const plain = told.replace(/\blight(?:ing|s)\b/gi, ' ')
    const look = LIGHTS.find(([, words_]) => words_.test(plain))?.[0]
    if (look) return { want: 'look', look }
  }

  if (step > 0 && IN_3D.test(words) && !THING.test(words.replace(IN_3D, ' '))) return { want: 'on', ...at }
  if (AT_END.test(words) && /\b(?:present|presentation|deck|slides?|slide ?show|talk|show|play|make|put|turn|open|see|view)\b/i.test(words) && !/\b(?:draw|diagram|sketch|chart|print|export|download|save)\b/i.test(told)) return { want: 'on' }
  if (!showing) return null
  if (re(String.raw`^(?:please\s+)?(?:present|show|play|make|put|turn|open|view|see)\s+${HERE}\s*(?:in(?:to)?|as|to)?\s*(?:a\s+)?${D3}(?:\s+(?:mode|view|presentation|deck|talk|slides?|slide ?show))?\b`).test(told)) return { want: 'on' }
  if (re(String.raw`\b(?:make|create|build|give me|i want|i(?:'|’)?d like|need|want)\b.{0,24}\b${D3}\s+(?:presentation|deck|talk|slides?|slide ?show)\b`).test(told)) return { want: 'on' }
  if (IN_3D.test(told) && /\b(?:present|play|presentation|deck|slides?|talk|show)\b/i.test(told)) return { want: 'on' }
  return null
}
