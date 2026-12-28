// Which steps a sentence means when it makes a talk flat or puts it in 3D: "make this step flat", "turn 3D off", "on step 3,
// no 3D". The whole talk only where the sentence means the whole talk and names or points at no step. Pure; read by
// lift-ask.mjs.
//
//   stepWords(text) → undefined   nothing of this is asked: go on reading
//                     null        for the agent: about a note or a picture, a question, "don't", or a no that can't be read
//                     { want: 'off' | 'on' | 'calm', step?, here?, which?, left? }
//     step   as the presenter's bar counts it: 0 is the opening
//     here   the step on the screen ("this step", "that one", "here")
//     which  a step that cannot be told from the words ("the last one", "steps 3 and 4", "all but this"): nothing is
//            changed, and sayWhich is the answer
//     left   what else the sentence asks for, in its own words: not done
//     unsure 3D and a no in one, and not clear which is meant (lift-ask.mjs): nothing is changed, and sayWhich asks
//     neither, nor a step: the whole talk ('off' and 'calm' only; the whole talk in 3D is lift-ask.mjs's)

const D3 = String.raw`(?:3[- ]?d|three[- ]?d(?:imensions?|imensional)?)`
const D2 = String.raw`(?:2[- ]?d|two[- ]?d(?:imensions?|imensional)?)`
const re = (source, flags = 'i') => new RegExp(source, flags)
const COUNT = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const PLACE = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth']
const STEP = String.raw`(?:step|slide(?!\s*show)|scene)`
const NUMBER = String.raw`(?:\d{1,3}|${COUNT.join('|')})(?![-\s]?d\b)`
const ORDER = String.raw`(?:${PLACE.join('|')}|\d{1,3}(?:st|nd|rd|th))`
const OPENING = String.raw`the\s+(?:opening|cover)(?:\s+${STEP})?`
const TALK = String.raw`(?:whole|entire|presentation|talk|deck|slides|slide ?show|slate|board|canvas|thing)`

const FLAT = re(String.raw`\b(?:flat(?:ten(?:ed)?)?|${D2})\b`)
/** A flat something: "a flat rate", "flat design", "flat earth". */
const FLAT_THING = re(String.raw`\bflat\s+(?!again\b|rather\b|than\b|please\b|now\b|too\b|and\b|or\b|on\b|for\b|in\b|at\b|so\b|to\b|while\b|when\b|but\b|here\b|there\b|mode\b|view\b|version\b|instead\b|like\b|because\b|as\b|if\b|from\b|until\b|after\b|before\b|except\b|everywhere\b|all\b|this\b|that\b|the\s+whole\b|${STEP}s?\b|${TALK}\b|it\b)\w`)
const NOT_FLAT = re(String.raw`(?:,\s*|\band\s+|\bbut\s+)?\b(?:not|never|isn['’]?t|less)\s+(?:so\s+|too\s+|in\s+)?(?:flat|${D2})\b`)
const FROM_FLAT = re(String.raw`\bfrom\s+(?:flat|${D2})\s+(?:in)?to\s+(?=${D3})`)
const VERB = /\b(?:present|make|show|play|put|turn|keep|go|goes|back|leave|set|flatten|switch|bring|get|stay|stays|lay|return|want|prefer|plays?|is|be)\b/i
const HAS_3D = re(String.raw`\b${D3}\b`)
const THING_3D = re(String.raw`\b${D3}[- ]+(?:print\w*|model\w*|assets?|files?|scan\w*|render\w*|game\w*|art|artists?|design\w*|tools?|software|engine\w*|graphics?|shapes?|objects?|parts?|movies?|films?|glasses|tv|cad|roadmap|team|product\w*|studio|world|maps?|charts?|viewers?|sensors?|cameras?)\b`)
const MOTION = /\b(?:motion|movements?|moving|animations?)\b/i
/** "3D instead of flat", "flat rather than in 3D": what is not wanted is no ask of its own. */
const refused = (what) => re(String.raw`(?:,\s*)?\b(?:instead\s+of|rather\s+than|than)\s+(?:(?:being|having|showing|presenting|playing|it|this|to|be|in|as|the)\s+)*${what}\b,?`, 'gi')
const NO_FLAT = refused(String.raw`(?:flat|${D2})`), NO_3D = refused(D3)
function chosen(words) {
  if (!HAS_3D.test(words) || !FLAT.test(words) || FLAT_THING.test(words) || THING_3D.test(words)) return words
  const flat = words.replace(NO_3D, ' '), solid = words.replace(NO_FLAT, ' ')
  return (flat !== words && FLAT.test(flat) ? flat : solid !== words && HAS_3D.test(solid) ? solid : words).replace(/\s+/g, ' ').trim()
}
/** Whether words say how a talk is shown (3D, 2D, flat), whatever they ask for: so they never end a live talk or move it. */
export const saysHow = (words) => [HAS_3D, re(String.raw`\b${D2}\b`)].some((what) => what.test(words)) ? !THING_3D.test(words) : FLAT.test(words) && !FLAT_THING.test(words)
/** "Stop presenting in 2D": a no to flat, which asks for no flat step. */
const STOP_FLAT = re(String.raw`\b(?:stop|quit|end|finish|close|exit)\s+(?:(?:showing|putting|playing|presenting|having|using|doing|being|the|my|our|it|this|that|everything|live|in|as|${TALK}|${STEP}(?:\s+(?:number\s+)?${NUMBER})?)\s+)*(?:flat|${D2})\b`)
/** "turn off the 3D", "not in 3D", "no 3D", "take 3D away", "3D effects off". */
const OFF = re([
  String.raw`\b(?:(?:turn|switch)(?:ed)?\s+off|stop(?:ped)?|end|exit|quit|remove|disable|undo|cancel|kill|drop|skip|ditch|scrap|hide|lose|get\s+rid\s+of|give\s+up(?:\s+on)?|(?:take|leave)\s+(?:off|away|out)|out\s+of|without|enough(?:\s+of)?|not|no)(?:\s+(?:the|all|any|more|this|that|in|of|with|using|having|showing|presenting|playing|doing|being|full|it))*\s+${D3}\b`,
  String.raw`\b(?:do\s+not|don['’]?t)\s+(?:want|need|like)(?:\s+(?!not\b|to\b)\w+){0,4}?\s+${D3}\b`,
  // "stop the presentation in 3D"
  String.raw`\b(?:stop|quit)\s+(?:(?:the|my|our|it|this|that|everything|live|whole|entire|${TALK}|(?:(?:this|that)\s+)?${STEP}(?:\s+(?:number\s+)?${NUMBER})?)\s+)+(?:in|as)\s+${D3}\b`,
  // "stop showing step 3 in 3D", "remove step 3 from 3D", "take this step out of 3D"
  String.raw`\b(?:stop|quit)\s+(?:showing|putting|playing|presenting|having|using|doing)\b[^,;]*\b(?:in|as)\s+${D3}\b`,
  String.raw`\b(?:remove|take|get|pull|bring|drop)\b[^,;]*\b(?:from|out\s+of)\s+${D3}\b`,
  String.raw`\b${D3}(?:\s+(?:mode|view|scenes?|steps?|effects?|look|motion|movements?|moving|animations?|stuff|completely|fully|entirely|totally|all|back|right))*\s+(?:off|away|out)\b(?!-)`,
].join('|'))
/** "3D without motion", "stop the movement in 3D". */
const STILL = /\b(?:no|without|stop|remove|disable|(?:turn|switch)\s+off)\s+(?:the\s+|any\s+|all\s+|more\s+)*(?:3[- ]?d\s+)?(?:motion|movements?|moving|animations?)\b/i
/** A no of any kind: with one that OFF does not read, a sentence never puts a step in 3D. */
export const NO = /\b(?:no|not|none|nothing|never|nor|without|away|(?<!\b(?:zoom\w*|lay|laid|spread\w*|spin\w*|fan\w*)\s+)out|off|less|hate|dislike|hide|exit|end|stop\w*|quit|remove|undo|cancel|disable|drop|skip|kill|revert|reset|lose|ditch|avoid|scrap|clear|forget|neither|enough|sick|too\s+much|bad(?:ly)?|broken|dizzy|(?:back|step\s+\w+|this|it)\s+from|cannot|dont|wont|cant|\w+n['’]t)\b/i
/** "Leave 3D here": out of it, or as it is? */
const LEAVE = re(String.raw`\bleave\s+(?:the\s+)?${D3}\b`)
/** What follows is what a talk is about, not how it is shown. */
const ABOUT = /\b(?:about|on|for|covering|regarding|explaining|of)\s+(?!(?:step|slide|scene)s?\b|the\s+(?:step|slide|scene|last|next|first|opening|current)\b|it\b|this\b|that\b|here\b|all\b|every\b)/i
const LIGHT = /\b(?:shadows?|lights?|lighting|sun|stars|background)\b/i
const TOPIC = /\b(?:about|covering|regarding|explaining)\b/i

const NEVER = re(String.raw`\b(?:don['’]?t|do\s+not|never|shouldn['’]?t|mustn['’]?t)\s+(?:(?:ever|just|please|you|want\s+to)\s+)*(?:make|turn|put|show|present|play|keep|go|set|leave|switch|flatten|disable|remove|stop|bring|be)\b.*\b(?:flat(?:ten)?|${D2}|${D3})\b`)
/** "Don't show step 3 in 3D", "this shouldn't be in 3D": step 3, not in 3D. */
const DONT_3D = re(String.raw`^(?:please\s+)?((?:it|this|that|the\s+${TALK}|(?:this\s+)?${STEP}(?:\s+${NUMBER})?)\s+)?(?:do\s+not|don['’]?t|never|should\s+not|shouldn['’]?t|must\s+not|mustn['’]?t)\s+(?:ever\s+)?(?:present|show|play|put|make|be)\b\s*([^,]*?)\s*\b(?:in(?:to)?\s+)?${D3}(\s+(?:please|again|now|any\s?more))*$`)
export const QUESTION = /^(?:please\s+)?(?:how|why|what|when|where|who|which|is|are|was|does|do|did|should)\b/i
/** "Leave the others alone" asks for nothing. */
const STAY = /\b(?:keep|leave|stay|stays|unchanged|alone)\b/i
/** "Show 3D off to the team." */
const BOAST = re(String.raw`\bshow(?:ing)?\s+(?:(?:the|our|my|this|your)\s+)?${D3}\s+off\b`)

/** What is on a step, or something else of the slate. */
const THINGS = /\b(?:notes?|sticky|stickies|pictures?|images?|photos?|buttons?|cards?|box(?:es)?|shapes?|icons?|logos?|texts?|words?|captions?|titles?(?!\s+(?:step|slide|scene))|headings?|lines?|arrows?|frames?|drawings?|diagrams?|tables?|charts?|lists?)\b/i
const REF = String.raw`(?:(?:this|that|the\s+current|current)\s+(?:${STEP}|one)|${STEP}s?\s+(?:number\s+)?${NUMBER}|${OPENING}|(?:${ORDER}|last|final|next|previous)(?:\s+(?:${STEP}|one))?)`
const SEVERAL = re([
  String.raw`\b${REF}\s*(?:,|and|or|&|to|through|until|[-–])\s*(?:the\s+)?(?:${REF}|${NUMBER})\b`,
  String.raw`\b(?:${ORDER}|last|next|previous)\s+(?:${NUMBER}|few|couple|half)\b`,
  String.raw`\b(?:these|those|some|both|half|most|several|few|other)\s+(?:of\s+)?(?:(?:the|my|our)\s+)?(?:${NUMBER}\s+)?(?:${STEP}s?|ones?)\b`,
].join('|'))
const PART = re([
  String.raw`\b(?:except|apart\s+from|other\s+than|elsewhere|(?:everywhere|everything|anything|all|every\s+\w+)\s+(?:else|but)|the\s+(?:rest|others?)|others?)\b`,
  String.raw`\b(?:(?<!\b(?:remove|take|drop|strip|clear|delete|get|turn|switch)\b[^,]*${D3}[^,]*\s)from|from(?=.*\b(?:on|onwards?|forward|to|until|till)\b)|after|before|until|till|up\s+to|past)\s+(?:(?:this|that|the|here|now)\b|${STEP}s?\b|${ORDER}\b)`,
  String.raw`\b(?:last|final|closing|ending|previous|next|penultimate|earlier|later|middle|remaining)\s+(?:${STEP}s?|one|part)\b`,
  String.raw`\bthe\s+(?:end|ending|intro|introduction|middle|overview|conclusion|summary)\b`,
].join('|'))
/** "this step", "that one"; and, where nothing else is said, "here" and "make this flat" ("present this flat" is the talk). */
const THIS_STEP = re(String.raw`\b(?:(?:this|that|the\s+current|current|the)\s+(?:very\s+|same\s+)?${STEP}|(?:this|that)\s+one)\b(?!\s+(?:number\s+)?\d+\b(?![-\s]?d\b))`)
const HERE = /(?<!\b(?:everyone|everybody|people|all|us|those|team|room|class|audience)\s+(?:in\s+)?)\bhere\b/i
const THIS = re(String.raw`\b(?:make|turn|put|keep|get|set|leave|flatten|switch|bring)\s+(?:only\s+|just\s+)?(?:this|that)\b(?=\s*(?:$|[.!?,]|(?:back|in|into|to|again|please|now|completely|totally|fully|flat|not|${D2}|${D3})\b))`)
/** "The budget step": one with a name of its own. */
const NAMED = re(String.raw`\bthe\s+(?:\w+\s+){1,3}${STEP}\b`)
/** What says nothing against the whole talk; with any other word in it a sentence is not about that. */
const PLAIN = re(String.raw`\b(?:(?:end|exit|quit|ditch|scrap|hide|lose|give\s+up(?:\s+on)?|enough(?:\s+of)?)(?=\s+(?:the\s+|this\s+|all\s+)*${D3})|${D3}|${D2}|flat(?:ten(?:ed)?)?|${TALK}|please|can|could|would|will|should|must|you|we|i|i['’]?(?:d|ll|m)|want|need|like|love|prefer|to|do|don['’]?t|just|only|now|again|back|in|into|as|be|is|it|its|it['’]?s|them|all|the|a|an|of|my|our|your|this|that|everything|everywhere|every|each|${STEP}s?|completely|fully|entirely|totally|mode|view|version|effects?|look|stuff|normal|plain|simple|regular|ordinary|so|then|ok|okay|hey|let['’]?s|let|make|made|turn(?:ed)?|show|present|play|plays|showing|presenting|playing|using|having|doing|being|rather|live|put|keep|go|goes|set|leave|switch(?:ed)?|bring|get|rid|stay|stays|lay|return|take|have|off|away|stop|without|remove|undo|cancel|kill|drop|skip|no|not|more|any|anymore|disable|out|on|for|everyone|everybody|people|moment|while|today|instead|but|mean|meant|actually|oh|yes|thanks|thank|here|too|also|from|slatebox|and|or|at|once|entirely|right|way|style|number)\b`, 'gi')
/** "For the investors", at the end. */
const AUDIENCE = /\bfor\s+(?:(?:the|our|my)\s+)?\w+\s*$/i
const bare = (words) => words.replace(PLAIN, ' ').replace(/[^\p{L}\p{N}]+/gu, '')

const count = (word, list) => (/^\d/.test(word) ? parseInt(word, 10) : list.indexOf(word.toLowerCase()) + 1)
const numbersIn = (words) => [
  ...[...words.matchAll(re(String.raw`\b${STEP}s?\s+(?:number\s+)?(${NUMBER})\b`, 'gi'))].map(([, n]) => count(n, COUNT)),
  ...[...words.matchAll(re(String.raw`\b(${ORDER})\s+(?:${STEP}|one)\b`, 'gi'))].map(([, n]) => count(n, PLACE)),
  ...(re(String.raw`\b${OPENING}(?!\s+(?!${STEP}|${D3}|${D2})[a-z]*(?:s|ing)?\s+(?:step|slide)\b)`).test(words) ? [0] : []),
]

/** What part of a sentence asks for: 'off', 'on', 'calm' or ''. */
function wantOf(words) {
  const told = words.slice(0, TOPIC.exec(words)?.index ?? words.length)
  if (FLAT.test(told) && !FLAT_THING.test(told) && (VERB.test(told) || /^(?:(?:and|but)\s+)?flat(?:\s+(?:again|please|now))*$/i.test(told) || re(String.raw`\b(?:${REF}|here)\b`).test(told))) return 'off'
  if (!HAS_3D.test(told) || THING_3D.test(told)) return ''
  if (LIGHT.test(told)) return 'on'
  if (OFF.test(told)) return re(String.raw`\b${D3}\s+(?:motion|movements?|moving|animations?)\b`).test(told) ? 'calm' : 'off'
  return STILL.test(told) ? 'calm' : 'on'
}
/** The step some words name: { step }, { here }, { which }, or null for none. */
function namedIn(words) {
  if (PART.test(words)) return { which: true }
  const numbers = [...new Set(numbersIn(words))]
  if (numbers.length) return numbers.length === 1 ? { step: numbers[0] } : { which: true }
  if (THIS_STEP.test(words)) return { here: true }
  return NAMED.test(words) ? { which: true } : null
}
/** Words without the step they name. */
const nameless = (words) => words.replace(re(String.raw`\b(?:${REF}|${PART.source}|number)\b`, 'gi'), ' ')
/** Which step some words are about, as namedIn; {} for the whole talk, null for something else. */
function whereOf(words, want = 'off') {
  if (THINGS.test(words)) return null
  const named = namedIn(words)
  if (named) return named
  if (bare(words.replace(AUDIENCE, ' '))) return null
  // ("turn this into 3D" is the talk)
  return HERE.test(words) || (want !== 'on' && THIS.test(words)) ? { here: true } : {}
}
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other)
/** The one step several parts of a sentence name, { which } where they name more, or null for none. */
const oneOf = (steps) => (steps.length ? (steps.every((one) => same(one, steps[0])) ? steps[0] : { which: true }) : null)
/** What a part that does not say what to do points at: "right here", "go back", "this looks bad". */
const pointed = (words) => (/^(?:and\s+)?(?:for\s+|right\s+|in\s+)?here$/i.test(words) ? { here: true }
  : /^(?:go\s+)?(?:back|forward|on|next|previous)(?:\s+one)?$/i.test(words) || re(String.raw`\b(?:this|that)\b(?!\s+(?:\w+\s+)?${TALK}\b)`).test(words) ? { which: true } : null)
const isStep = (one) => Boolean(one && Object.keys(one).length)

export function stepWords(text) {
  const all = String(text ?? '').replace(/[“”"]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!all || all.length > 2000) return undefined
  const found = []
  // the step the sentences so far name
  let before = null
  for (const said of String(text).replace(/[“”"]/g, ' ').split(/[.;!?\n]+/).map((one) => chosen(one.replace(/\s+/g, ' ').trim()).replace(DONT_3D, '$1$2 not in 3D').trim()).filter(Boolean)) {
    if (NEVER.test(said) || BOAST.test(said)) return null
    // "in 3D, not flat", "from flat to 3D"
    const sentence = HAS_3D.test(said) ? said.replace(FROM_FLAT, 'in ').replace(NOT_FLAT, ' ').replace(/\s+/g, ' ').trim() : said
    if (NOT_FLAT.test(sentence) || STOP_FLAT.test(sentence)) return null
    if (SEVERAL.test(sentence)) {
      const want = wantOf(sentence)
      if (want && QUESTION.test(sentence)) return null
      if (want === 'on' && NO.test(sentence)) return null
      if (want) { found.push(want === 'calm' ? { want } : { want, which: true }); continue }
    }
    const parts = sentence.split(/\s*[,:]\s*|\s+[-–]+\s+|\s+(?:and|then)\s+|(?<!\b(?:all|everything|everywhere|anything|every\s+\w+))\s+but\s+/i).map((one) => one.trim()).filter(Boolean)
    const asks = parts.map((words) => ({ words, want: wantOf(words) })), some = asks.filter(({ want }) => want === 'off' || want === 'calm')
    const others = asks.filter((one) => !some.includes(one))
    // the one step the other parts name ("on step 3, turn 3D off"), or the sentences before
    const named = (list) => oneOf(list.map(({ words }) => namedIn(words) ?? pointed(words)).filter(Boolean))
    if (!some.length) {
      // the whole talk in 3D is read elsewhere; here only a step of it, said with nothing else
      const [on] = asks.filter(({ want }) => want === 'on')
      const shown = on && on.words.slice(0, ABOUT.exec(on.words)?.index ?? on.words.length)
      if (on && LEAVE.test(shown)) return null
      if (on && NO.test(shown) && !MOTION.test(shown) && !LIGHT.test(shown)) return null
      if (!on || TOPIC.test(sentence)) { before = oneOf(asks.map(({ words }) => namedIn(words)).filter(Boolean)) ?? before; continue }
      const own = whereOf(on.words, 'on')
      // "make it 3D but not the opening"
      if (!isStep(own) && others.some(({ words }) => words !== on.words && NO.test(words) && namedIn(words))) return null
      const where = isStep(own) ? own : own && (named(others.filter((one) => one !== on)) ?? own)
      if (isStep(where) && !bare(nameless(sentence)) && !QUESTION.test(sentence)) found.push({ want: 'on', ...where })
      continue
    }
    if (QUESTION.test(sentence)) return null
    const [{ want }] = some
    // "stop the movement on step 3": calm is the whole talk's, so it is the agent's to say
    if (want === 'calm') { if (asks.some(({ words }) => namedIn(words) ?? pointed(words))) return null; found.push({ want }); continue }
    const wheres = some.map(({ words }) => whereOf(words)), steps = wheres.filter(isStep)
    if (!steps.length && wheres.some((one) => !one)) return null
    // "turn off 3D but keep it on this step"
    const kept = others.some(({ words }) => /\b(?:keep|leave|stay|stays|not|only|3[- ]?d)\b/i.test(words) && (namedIn(words) || HERE.test(words)))
    const own = oneOf(steps)
    // "look at this note and make it flat"
    const first = asks.indexOf(some[0])
    if (!own && asks.slice(0, first).some(({ words }) => THINGS.test(words))) return null
    const where = own ?? (kept ? { which: true } : named(others) ?? before ?? {})
    const left = asks.filter((one, k) => k > first && !one.want && bare(nameless(one.words)) && !STAY.test(one.words)).map(({ words }) => words.replace(/^(?:and|but|then)\s+/i, ''))
    // "and step 4 3D"
    left.push(...others.filter((one) => one.want === 'on' && !STAY.test(one.words) && isStep(namedIn(one.words)) && !same(namedIn(one.words), where)).map(({ words }) => words))
    found.push({ want, ...where, ...(left.length && { left }) })
    before = oneOf(asks.map(({ words }) => namedIn(words)).filter(Boolean)) ?? before
  }
  return found.find(({ step, here, which }) => step !== undefined || here || which) ?? found[0]
}

/** The answer where the step is not known. */
export const sayWhich = ({ want, unsure }) => (unsure
  ? 'Should this be in 3D or not? Say "3D off" or "show it in 3D". Nothing was changed.'
  : want === 'on'
  ? 'Say which step by its number, as in "show step 3 in 3D". Nothing was changed.'
  : want === 'copy' ? 'Say which steps by their numbers, as in "the same angle on step 3 as on step 2". Nothing was changed.'
  : want === 'scene' ? 'Say which step by its number, as in "show step 3 from the left". Nothing was changed.'
  : 'Say which step by its number, as in "show step 3 in 2D", or say "present this in 2D". Nothing was changed.')
/** What was not done of what was asked, as one sentence, or ''. */
export const leftWords = (left) => (left?.length ? ` Not done: ${left.map((one) => `"${one}"`).join(', ')}.` : '')
/** Words said to the presentation on the screen that name no step are about the one it is on ("closer", "back to automatic"). */
export const pointedAt = (ask) => (ask && ['scene', 'copy', 'add', 'auto'].includes(ask.want) && ask.step === undefined && !ask.all && !ask.here ? { ...ask, here: true, ...(ask.want === 'copy' && !ask.to && { all: true }) } : ask)
/** An ask with the step on the screen (from 0; below 0 or none: no step is there) put in, or null where the step is not known. */
export function placed({ here, which, left: _left, like, next, ...ask }, onScreen) {
  if (ask.want === 'copy' && here) {
    // from one step to another, one of them told from the one on the screen
    if (!(onScreen >= 0)) return null
    const { all, ...copy } = ask, step = like !== undefined ? onScreen + like : ask.step ?? onScreen
    return { ...copy, step, ...(!all && !ask.to && { to: [onScreen + (next ?? 0)] }) }
  }
  if (!here && !which) return ask
  return here && onScreen >= 0 ? { ...ask, step: onScreen } : null
}
