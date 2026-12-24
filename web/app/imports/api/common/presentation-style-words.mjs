// The presentation style a person names in their own words: "make a presentation in the neon style", "a talk that looks
// like a chalkboard". Read here, by rule, so the style named is the style stored, whatever the
// planner would pick; no agent use. A topic is never a style, and keeps every word it has: a style's words are taken out
// only where they stand apart from it, before the topic ("a neon presentation about tides") or after a comma, a full stop
// or a dash at the very end ("... about tides. Use the neon style"). In "about tides in the neon style" the style is read
// too, and the topic keeps those words: they may be its own ("bars lit in the neon style"). Inside a topic nothing is read
// ("about a calm talk with your teen", "trends in web design"). A look there is none of is only read before the topic.
// Pure and small (the chat loads it): the ids and names are presentationStyles.mjs STYLES (a test compares them).

export const STYLE_NAMES = Object.freeze({
  voyage: 'Voyage', stage: 'Stage', editorial: 'Editorial', neon: 'Neon', sketch: 'Sketchbook', blueprint: 'Blueprint', journey: 'Journey', calm: 'Calm',
})
const IDS = Object.keys(STYLE_NAMES)

// a style's own name, or the words its picker describes it with
const OWN = Object.freeze({
  voyage: 'voyage|prezi|starry(?: map| sky)?', stage: 'stage|keynote', editorial: 'editorial|magazine', neon: 'neon', sketch: 'sketch ?book|sketchy|sketch|hand[- ]?drawn',
  blueprint: 'blue[- ]?prints?', journey: 'journey|road ?map', calm: 'calm|high[- ]contrast',
})
// other words for a look, and the closest style there is: the answer says it is the closest, never that it is the same
const NEAR = Object.freeze({
  voyage: 'outer space|space|galaxy|cosmic', stage: 'cinematic|cinema|dramatic', editorial: 'newspaper|print', neon: 'glowing|cyberpunk|synthwave|electric',
  sketch: 'chalk ?board|black ?board|white ?board|doodles?|comic(?: book)?', blueprint: 'technical drawing|engineering drawing', journey: 'treasure map|travel map', calm: 'minimalist|minimal|quiet|plain',
})
const NAME = {}
for (const id of IDS) NAME[id] = new RegExp(`^(?:${id}|${OWN[id]})$`, 'i')
const NEARLY = {}
for (const id of IDS) NEARLY[id] = new RegExp(`^(?:${NEAR[id]})$`, 'i')
const KNOWN = IDS.flatMap((id) => [OWN[id], NEAR[id]]).join('|')
const OWN_WORDS = IDS.map((id) => OWN[id]).join('|')
// "glowing neon", "a really bright neon": what is said around the name
const AROUND = /^(?:(?:an?|the|my|your|our|really|very|bright|bold|dark|glowing|cool|nice|classic|proper|slatebox)\s+)+|\s+(?:lights?|signs?|glow|look|style|theme)$/gi

/** One look's words → { id, near? } (near: the words that only come close), or null. */
export function lookOf(words) {
  const said = String(words ?? '').trim().toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ')
  for (const look of [said, said.replace(AROUND, '').trim()]) {
    const id = IDS.find((one) => NAME[one].test(look))
    if (id) return { id }
  }
  for (const look of [said, said.replace(AROUND, '').trim()]) {
    const id = IDS.find((one) => NEARLY[one].test(look))
    if (id) return { id, near: look }
  }
  return null
}

const KIND = '(?:style|look|theme|aesthetic|vibe|design)'
const DECK = '(?:presentation|deck|slide ?deck|slide ?show|slides|talk)'
const AROUND_WORD = '(?:(?:really|very|bright|bold|dark|glowing|cool|nice|classic|proper)\\s+)?'
const LIT = '(?:\\s+(?:lights?|signs?|glow))?'
// Each frame's last group is the look. `any`: words that are no style here count too, and are answered.
const FRAMES = [
  { any: true, re: new RegExp(`\\b(?:in|with|using|wearing)\\s+(?:an?\\s+|the\\s+|your\\s+)?((?:[\\w'-]+\\s+){0,2}?[\\w'-]+?)[\\s-]+${KIND}\\b(?!\\s+(?:process|system|team|review|guide|guidelines|thinking|sprint|workshop|council|agency|school)\\b)`, 'gi') },
  { any: true, re: new RegExp(`\\b(?:in|with|using)\\s+the\\s+${KIND}\\s+of\\s+(?:an?\\s+|the\\s+)?((?:[\\w'-]+\\s+){0,1}[\\w'-]+)`, 'gi'), known: true },
  { re: new RegExp(`(?:\\b(?:that|which|and|to|so it|make it|made to)\\s+)?\\b(?:looks?|looking|styled|drawn|designed)\\s+(?:like|as|in)\\s+(?:it(?:'|’)?s\\s+(?:on\\s+)?)?(?:an?\\s+|the\\s+)?(${AROUND_WORD}(?:${KNOWN})${LIT})\\b(?:\\s+${KIND}\\b)?`, 'gi') },
  { re: new RegExp(`\\b(?:like|as if on)\\s+an?\\s+(${AROUND_WORD}(?:${KNOWN})${LIT})\\s*(?=$|[,.!?;]|\\s(?:about|on|for|of)\\b)`, 'gi') },
  { re: new RegExp(`\\b${KIND}\\s*(?::|=|is|should be)\\s*(?:an?\\s+|the\\s+)?(${AROUND_WORD}(?:${KNOWN})${LIT})\\s*(?=$|[,.!?;]|\\s(?:about|on|for|of|and)\\b)`, 'gi') },
  { re: new RegExp(`\\bin\\s+(${AROUND_WORD}(?:${OWN_WORDS}|glowing)${LIT})\\s*(?=$|[,.!?;]|\\s(?:about|on|for|of)\\b)`, 'gi') },
]
// "a neon presentation". Stage, journey, road map and the looser words are as likely the topic there ("a road map deck").
const BEFORE_DECK = new RegExp(`\\b((?:glowing\\s+|bright\\s+)?(?:voyage|editorial|neon|sketch ?book|sketchy|sketch|hand[- ]?drawn|blue[- ]?print|calm|chalk ?board))(?:[- ]style[d]?)?\\s+(?=${DECK}\\b)`, 'gi')
const STYLED_DECK = new RegExp(`\\b(${AROUND_WORD}(?:${KNOWN}))[- ](?:style[d]?|themed?|look)\\s+(?=(?:new\\s+|short\\s+)?${DECK}\\b)`, 'gi')
const NOT_THIS = /\b(?:not|no|never|without|except|(?:any|no)thing but|avoid|don(?:'|’)?t(?: \w+)?|instead of|rather than|than|from)(?:\s+(?:in|with|use|using|the|a|an|like))*\s*$/i
// not a look of their own: "in the same style", "in our brand's style"
const NO_LOOK = /\b(?:same|this|that|own|another|other|different|new|any|which|what|whatever|brand(?:'s|’s|ed)?|company(?:'s|’s)?|its|their|his|her|my|our|current|existing|right|best|good|great|nice)\b/i

const tidy = (text) => text.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([,;])\s*(?=[,.!?;]|$)/g, '').trim()

function firstOf(text, frames) {
  let found = null
  for (const { re, any, known, made } of frames) {
    for (const match of text.matchAll(re)) {
      if (made && !TO_MAKE.test(text.slice(0, match.index))) continue
      if (NOT_THIS.test(text.slice(0, match.index))) continue
      const look = lookOf(match[1])
      if (!look && (!any || known || NO_LOOK.test(match[1]) || /design$/i.test(match[0]) || /^(?:an?|the)$/i.test(match[1]))) continue
      const one = { index: match.index, length: match[0].length, ...(look ? { style: look.id, ...(look.near && { near: look.near }) } : { unknown: match[1].trim().toLowerCase() }) }
      // a style that exists wins over one that doesn't; else the first said
      if (!found || (one.style && !found.style) || (Boolean(one.style) === Boolean(found.style) && one.index < found.index)) found = one
    }
  }
  return found
}

// Where a presentation's topic starts: the first of these after the words "presentation", "deck"...; "in the style of a
// magazine" and "as if it's on a chalkboard" are still the style.
const TOPIC = new RegExp(`(?<!\\b${KIND}\\s)(?<!(?:it's|it’s|its|as if|based)\\s)\\b(about|on|for|of|covering|explaining|introducing)\\s`, 'i')
const DECK_WORD = new RegExp(`\\b${DECK}\\b`, 'i')
// "a neon presentation" is one to make; "the neon presentation", "our calm talk" is one there is
const TO_MAKE = /(?:^|\s)(?:an?|another|more|new|short|quick|some|make|create|build|generate|draft|into)\s+$/i
const HEAD = [...FRAMES, { re: BEFORE_DECK, made: true }, { re: STYLED_DECK, made: true }]
// At the very end, said as a request of its own after a comma, a full stop or a dash: "... Use the neon style".
const LOOKS = `(${AROUND_WORD}(?:${KNOWN})${LIT})`
const APART = new RegExp(`(?:[,;:.!?\\n]|\\s[-–—])\\s*(?:(?:and|then|please)\\s+)*(?:${[
  `in\\s+(?:an?\\s+|the\\s+)?${LOOKS}\\s+${KIND}`,
  `(?:with|using)\\s+(?:the|your)\\s+${LOOKS}\\s+${KIND}`,
  `(?:use|make it|make it in|do it in|style it)\\s+(?:the\\s+|an?\\s+|your\\s+)?${LOOKS}(?:\\s+${KIND})?`,
  `like\\s+an?\\s+${LOOKS}`,
  `${KIND}\\s*(?::|=|is)?\\s*${LOOKS}`,
].join('|')})\\s*(?:please)?[\\s.!?]*$`, 'i')
// ... or only "in the neon style", which may as well be the topic's, so its words stay there (`whole`): a style's own name,
// and the word style, theme or look.
const PLAIN_END = new RegExp(`\\s(?:in|with|using)\\s+(?:the\\s+|your\\s+)?(${AROUND_WORD}(?:${OWN_WORDS}))\\s+(?:style|theme|look)\\s*(?:please)?[\\s.!?]*$`, 'i')
// "make a presentation, neon style": no topic it could belong to
const NO_TOPIC_END = new RegExp(`(?:[,;:.!?]|\\s[-–—])\\s*${LOOKS}(?:\\s+${KIND})?\\s*(?:please)?[\\s.!?]*$`, 'i')
// A topic longer than this is a document someone pasted: its last words are its own.
const SHORT_TOPIC = 200

function atEnd(words, from, topic) {
  const end = words.slice(from)
  if (end.length > SHORT_TOPIC) return null
  for (const re of [APART, ...(topic ? [] : [NO_TOPIC_END]), ...(/[.!?;\n]\s*\S/.test(end) ? [] : [PLAIN_END])]) {
    const match = end.match(re)
    if (!match || NOT_THIS.test(end.slice(0, match.index))) continue
    const look = lookOf(match.slice(1).find(Boolean))
    if (look) return { index: from + match.index, length: match[0].length, style: look.id, ...(look.near && { near: look.near }), ...(topic && re === PLAIN_END && { whole: true }) }
  }
  return null
}

// Asking for a presentation without a word for making one: "I want a presentation", "we need another short deck", "give me a
// slide deck". One that is there already ("the presentation") or a thing of one ("a presentation mode") is not asked for so.
export const WANTED = "(?:(?:i|we)\\s+(?:(?:really\\s+|just\\s+|also\\s+)?(?:want|need)|would\\s+(?:like|love))|(?:i|we)(?:'|’)d\\s+(?:like|love)|give\\s+(?:me|us))\\s+"
export const A_DECK = '(?:(?:an?|another|one\\s+more|some)\\s+)(?:(?:new|short|quick)\\s+)?(?:presentation|slide ?deck|pitch deck|deck|slide ?show|slides)\\b(?!\\s+(?:modes?|buttons?|links?|templates?|files?|views?|of\\s+cards)\\b)'

/**
 * The style a request for a presentation names, or null.
 * → { style, near?, rest, whole? } a style there is (near: the words it only comes close to), and the request without those
 *   words; whole: they stand at the end of the topic and may be its own, so the topic is read from the request as it was said;
 *   { unknown, rest } a look there is none of ("steampunk"), the request left as it is, for the planner to read.
 */
export function styleAsked(text) {
  const words = String(text ?? '')
  const deck = words.match(DECK_WORD)
  if (!deck) return null
  const after = deck.index + deck[0].length
  const topic = words.slice(after).match(TOPIC)
  const start = topic ? after + topic.index : words.length
  let found = firstOf(words.slice(0, start), HEAD)
  if (!found?.style) {
    // who it is for, then the topic: "for the board in the editorial style about revenue"
    const about = topic?.[1].toLowerCase() === 'for' ? words.slice(start).search(/\sabout\s/i) : -1
    found = (about > 0 && atEnd(words.slice(0, start + about), start, true)) || atEnd(words, topic ? start : after, Boolean(topic)) || found
  }
  if (!found) return null
  if (found.unknown) return { unknown: found.unknown, rest: words }
  return { style: found.style, ...(found.near && { near: found.near }), ...(found.whole && { whole: true }), rest: tidy(`${words.slice(0, found.index)} ${words.slice(found.index + found.length)}`) }
}

/**
 * One sentence about the style asked for, when what was made is not simply that: the closest one, none like it, or a slate
 * that takes none. '' when the style named is the style made (or none was named). asked: styleAsked's answer.
 */
export function styleSentence(asked, made) {
  if (!asked) return ''
  const plays = STYLE_NAMES[made]
  if (asked.unknown) return plays ? `Slatebox has no "${asked.unknown}" style, so the agent chose ${plays}.` : `Slatebox has no "${asked.unknown}" style.`
  if (!asked.style) return ''
  if (plays && made !== asked.style) return `It uses ${plays}, not ${STYLE_NAMES[asked.style]}.`
  if (!plays) return `The ${STYLE_NAMES[asked.style]} style needs at least three notes on the slate, so this one has no style yet.`
  return asked.near ? `Slatebox has no "${asked.near}" style, so it uses ${plays}, the closest one.` : ''
}
