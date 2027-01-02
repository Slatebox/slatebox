// What is said while designs wait to be chosen, before it is known which one: whether it takes the one that is marked ("you choose",
// "looks good"), asks for another design altogether ("now a menu for the cafe"), or is somebody else's to answer. By rule, English. Pure.
// talk.mjs has what each comes to.
import { startAsk } from '../../../api/common/design/say.mjs'
import { plainDesign } from '../../../api/common/design/request.mjs'

const OPEN = '(?:(?:ok|okay|yes|yeah|yep|sure|great|well|hmm+|oh|um+|honestly|please|no|idk)[,.! ]+)*', END = '(?:[, ]+(?:please|pls|thanks|thank you|then))*[.! ]*'
const THEM = '(?: (?:one|of (?:them|these|those|the (?:three|two))|for (?:me|us)|it|them|that|the rest|the best(?: one)?|which(?: one)?|whichever|whatever))*'
const YOURS = [
  `(?:you|u|the agent|slatebox)(?: (?:can|should|may|could))? (?:choose|pick|decide|select)${THEM}`, `(?:choose|pick|decide|select)(?: one)? for (?:me|us)`, '(?:i )?(?:let|leave) (?:it to )?you(?: (?:choose|pick|decide))?', '(?:it[\'’]?s )?(?:up to you|your (?:choice|pick|call|turn))|dealer[\'’]?s choice',
  '(?:whatever|whichever)(?: one)?(?: (?:you (?:like|want|prefer|think(?: is (?:best|good|nice))?|choose|pick|decide)(?: (?:best|most))?|is (?:best|fine|good)|works))?', '(?:i )?(?:don[\'’]?t (?:mind|care|know which(?: one)?)|can[\'’]?t (?:choose|decide|pick)|have no idea|am not sure which(?: one)?)',
  '(?:i[\'’]?ll take |i (?:want|like) |use |take |keep |pick |choose |give me |go with |just )?(?:the |your )?(?:best|nicest|prettiest|marked|selected|highlighted|favou?rite|recommended)(?: (?:one|design|version))?(?: of (?:them|these|the three))?', '(?:just )?(?:any|either)(?: (?:one|of (?:them|these|those)))*(?: (?:is|are|will be) (?:fine|good|ok|okay))?', 'surprise (?:me|us)',
  '(?:whatever|whichever|anything)[,. ]+(?:you|u) (?:choose|pick|decide)',
].join('|')
const PLEASED = '(?:yes|yeah|yep|yup|sure|ok|okay|perfect|great|nice|lovely|beautiful|awesome|good|cool)|(?:it |that |this |that one |this one )?(?:looks?|sounds?|is|seems) (?:really |very )?(?:good|great|nice|perfect|lovely|fine|beautiful|awesome)|(?:i |we )?(?:really )?(?:love|like) (?:it|this|that|this one|that one)|(?:that|this|it)(?: one)?(?: works| will do|[\'’]s (?:it|the one|good|great|perfect|fine))|go (?:for it|ahead)|let[\'’]?s (?:go|do it|use it|do this)|(?:just )?do it|(?:use|take) (?:it|this|that|this one|that one)|all good|good to go'
const one = (source) => new RegExp(`^${OPEN}(?:${source})${END}$`, 'iu'), TAKE = one(YOURS), GOOD = new RegExp(`^(?:(?:${PLEASED})[,.! ]*)+${END}$`, 'iu'), KEEP = /^(?:ok(?:ay)?[, ]+)?keep (?:it|this|that|them|this one|that one)[.! ]*$/iu
const AND_THEN = new RegExp(`^${OPEN}(?:${YOURS}),? (?:but|and|just)(?: (?:make it|in|with))? (?<then>.{2,120})$`, 'iu')
/** Whether they leave it to the one that is marked: null, or { then? } what else they said ("you choose, but in green"). */
export function takesMarked(words) {
  if (TAKE.test(words) || GOOD.test(words) || KEEP.test(words)) return {}
  const { then } = AND_THEN.exec(words)?.groups ?? {}
  return then ? { then } : null
}
/** "Keep it" while other colors of a page of theirs are shown: the one marked, or the page as it is? */
export const isKeepIt = (words) => KEEP.test(words)

const NEXT = /^(?:(?:ok|okay|yes|great|thanks|thank you|cool|nice|now|next|then|also|and|actually|instead|please|sorry|no|wait|can you|could you|would you|can we|could we|let['’]?s|how about|what about|(?:i|we)(?:['’]d| would)?(?: also| now)? (?:want|need|like)(?: to)?|(?:i|we)['’]?d like)[,.!:]* )+/iu
/** Another design they ask for, plainly and by its name ("now a menu for the cafe"): their words without "now", or null. */
export function anotherDesign(words) {
  const bare = String(words).replace(NEXT, '').replace(/ instead(?=[.!?]*$)/i, '')
  if (/^(?:the|this|that) /i.test(bare) || /(?<!\p{L})(?:of|from|like|out of) (?:it|this|that|these|them|the (?:first|second|third|last|marked))(?: one)?[.!?]*$/iu.test(bare)) return null
  return startAsk(bare) ?? plainDesign(bare) ? bare : null
}
/** Something else to be made that is no design: "make a retro for our sprint", "draw a flow of our checkout". */
export const somethingElse = (words) => /^\s*(?:please\s+)?(?:now\s+)?(?:make|create|build|draw|start|set up)\s+(?:(?:me|us)\s+)?(?:an?|another|some)\s/iu.test(words)
// what is said of the ones that wait, or of a part of a page: "draw a cat on it", "make a bigger headline", "make a bit more room"
const OF_THEM = /(?<!\p{L})(?:on|to|in|into|onto|inside|behind|under|over|above|below|beside|around|between|next to|of|from|for|with) (?:it|them|this|that|these|those|all (?:three|of them))(?!\p{L})|(?<!\p{L})(?:on|to|in|into|onto|inside|behind|under|over|above|below|beside|around|between|next to|at) (?:the|its|their) (?:\p{L}+ )?(?:title|headline|heading|date|day|time|place|address|name|price|text|words?|lines?|page|design|flyer|poster|card|invitation|post|menu|newsletter|photo|picture|drawing|logo|background|border|corner|top|bottom|middle|left|right|first|second|third|last|marked)(?: one)?(?=\s*(?:$|[.,!?;:]|(?:of|and|in|on|please|too)(?!\p{L})))/iu
const A_PART = /^\S+ (?:(?:me|us) )?(?:an?|another|some|more) (?:[\p{L}-]+ ){0,2}(?:bit|little|tad|touch|lot|room|space|change|version|copy|border|frame|background|headline|heading|title|subtitle|line|text|words?|shadow|font|color|colour|size|one|ones|page|design)(?!\p{L})/iu
const DRAW = /^(?:draw|sketch|paint|illustrate)\s+(?!(?:(?:more|some)\s+)?attention(?!\p{L}))\S/iu
const SOME = /^(?:make|create|build|set up|start)\s+(?:(?:me|us)\s+)?(?:two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|several|a few)\s+(?:[\p{L}-]+\s+){0,2}(?:boxes|circles|notes|stick(?:y|ies)(?: notes)?|lanes|diagrams|charts|lists|boards|slides|steps|shapes)(?!\p{L})/iu
// "paint it blue", "draw the title in red", "make a nicer layout", "make a few lines bigger", "start an hour later"
const THE_ONES = /^\S+ (?:(?:me|us) )?(?:(?:it|them|this|that|these|those)(?!\p{L})|(?:the|its|their|all the) (?:\p{L}+ )?(?:titles?|headlines?|headings?|dates?|days?|times?|places?|address|names?|prices?|text|words?|lines?|page|designs?|photos?|pictures?|logo|background|borders?|corners?|colors?|colours?)(?!\p{L}))|^\S+ (?:an?|some|a few|another) (?:[\p{L}-]+ ){0,2}(?:lines|layout|style|look|photos?|pictures?|colors|colours|changes|versions)(?!\p{L})|^\S+ an? (?:bigger|larger|smaller|darker|lighter|brighter|warmer|cooler|nicer|cuter|bolder|softer|simpler|cleaner|different)(?!\p{L})|^start (?:an?|another|some) (?:[\p{L}-]+ )?(?:minutes?|hours?|days?|weeks?|months?)(?!\p{L})|(?<!\p{L})(?:less|more) attention(?!\p{L})|(?<!\p{L})(?:behind|around|over|across) (?:everything|the edges?|all of it)(?!\p{L})|(?<!\p{L})(?:instead of|all over)(?!\p{L})|(?<!\p{L})(?:bigger|larger|smaller)[.!?]*$/iu
/** Plainly a request of its own, and nothing of the finished designs that wait: "draw three boxes: Welcome, This week", "make a retro for our sprint". */
export function newAsk(words) {
  const bare = String(words).trim().replace(NEXT, '')
  return (DRAW.test(bare) || SOME.test(bare) || somethingElse(bare)) && !OF_THEM.test(bare) && !A_PART.test(bare) && !THE_ONES.test(bare)
}
/** What another part of Slatebox answers: a question, or a command that is no change of a design. */
export const forOthers = (words) => /^\s*(?:(?:please|ok|okay|and|so|but)[, ]+)*(?:(?:what|how|who|whose|where|why|when|which)(?!\p{L})(?!.{0,3} about )|(?:is|are|do|does|did|will|am) |(?:import|export|share|invite|connect|help|feedback|vote|search|sign|open|save|send|download|present|schedule)(?!\p{L}))/iu.test(words)
/** "I don't like any of them": others may be made, and what is wrong with these was not said. */
export const noneOfThem = (words) => /^(?:(?:hmm+|sorry|no|ok|okay)[,. ]+)*(?:(?:i |we )?(?:don['’]?t|do not|didn['’]?t) (?:really )?(?:like|love|want) (?:it|this|any(?: of (?:them|these|those))?|them|these|those|either(?: one)?)|(?:i |we )?hate (?:it|them|these|all of them)|none (?:of (?:them|these) )?(?:is|are|really )?.{0,12}(?:good|right|nice|great|it|work)|not (?:good|great|what i wanted|it|this|that|those|these|them|any of (?:them|these|those)))[.! ]*$/iu.test(words)

const NTH = { first: 1, '1st': 1, one: 1, 1: 1, second: 2, '2nd': 2, two: 2, 2: 2, middle: 2, center: 2, third: 3, '3rd': 3, three: 3, 3: 3, last: -1, left: 1, right: -1 }
const WHICH = new RegExp(`^${'(?:(?:ok|okay|yes|yeah|yep|sure|great|well|hmm+|oh|omg|um+|honestly|please|no|nah|actually|wait|sorry|i think|i guess|maybe|probably|definitely|let[\'’]?s (?:do|use|go with|take)|go with|give me|i(?:[\'’]?ll)? (?:like|love|want|prefer|choose|pick|take))[,.! ]+)*'}(?:(?:the )?(?<nth>first|second|third|last|middle|center|1st|2nd|3rd)(?: (?:one|design|version|option))?|(?:the )?(?:(?:number|option|design|version|no\\.?|nr\\.?) ?|#)(?<number>one|two|three|[123])|(?:the )?(?:one )?(?:on|to) the (?<side>left|right)|the one in the (?<mid>middle|center)|the (?<shade>dark|light|darker|darkest|lighter|lightest|bright|black|white) (?:one|design|version)|the (?<look>[\\p{L}]{3,12}) (?:one|design|version))${END}$`, 'iu')
/** While something else on the slate waits for its own Keep. */
export const KEEP_FIRST = 'Keep or discard what is on the slate first.'
/** Which of the ones that wait is meant, said by its number, its place or how dark it is: its place among them,
 * -1 when it is not plain which, or null when they mean something else. dark(item) → 0 to 1. */
export function whichOne(words, items, dark) {
  const { nth, number, side, mid, shade, look } = WHICH.exec(words)?.groups ?? {}, said = (nth ?? number ?? side ?? mid)?.toLowerCase()
  if (said) { const n = NTH[said], at = n < 0 ? items.length - 1 : n === 2 && /^(?:middle|center)$/.test(said) && items.length !== 3 ? -1 : n - 1; return items[at] ? at : -1 }
  if (!shade) return look && !/^(?:other|new|next|same|right|whole|best|nicest|prettiest|marked|selected|wrong|last|big|small)$/i.test(look) ? -1 : null
  const all = items.map(dark), [want, next] = [...all].sort((a, b) => (/^(?:dark|black)/i.test(shade) ? b - a : a - b))
  // (of two that are as dark as each other, neither is "the dark one")
  return all.some((one) => one === null) || Math.abs(want - (next ?? 0)) < 0.25 ? -1 : all.indexOf(want)
}
/** "Can I see more", "show me other ones". */
export const wantsMore = (words) => /^(?:(?:ok|okay|yes|no|hmm+|please)[, ]+)*(?:(?:can|could|may) (?:i|we|you) (?:please )?(?:see|have|get|make|show me)|show me|give me|i want to see|let me see|make|do|any)?\s*(?:(?:some|a few|three) )?(?:more|others|other (?:ones|options|designs)|different ones|new ones)(?: (?:options|designs|ones|of them))?(?: please)?[.!? ]*$/iu.test(words)

// ---- a question with one or two answers -----------------------------------------------------------------------------------------
const SURE = one('(?:yes|yeah|yep|yup|ya|y|sure|ok|okay|k|right|correct|exactly|please)(?:[, ]+(?:please|pls|do|do it|do that|add it|thanks|that|it is|that one|sure))*|(?:just )?(?:do|add|change|use|take) (?:it|that|this)|please do|go (?:ahead|for it)|sounds good|that works|why not|of course|absolutely|definitely|that[\'’]?s (?:it|right|the one)')
const NOT_IT = one('(?:no|nope|nah)(?:[, ]+(?:thanks|thank you|leave it|don[\'’]?t|not that|neither))*|neither(?: of (?:them|those))?|never ?mind|nvm|don[\'’]?t(?: (?:add|do|change) (?:it|that|anything))?|leave it(?: (?:out|off|as it is|like that))?|forget it')
const FIRST = one('(?:the )?(?:first|former)(?: (?:one|option|date|day|time))?|(?:the )?1st (?:one|option)|(?:option|number|no\\.?) ?(?:1|one)'), SECOND = one('(?:the )?(?:second|latter|last|other)(?: (?:one|option|date|day|time))?|(?:the )?2nd (?:one|option)|(?:option|number|no\\.?) ?(?:2|two)')
// what the question itself calls its two answers: the first and the second
const CALLED = [
  [/^Earlier or later\?/, '(?:make it |do |go )?(?:earlier|sooner|before)', '(?:make it |do |go )?(?:later|after)'],
  [/^The whole line, or only /, '(?:change )?(?:the )?whole (?:line|thing)|all of it|the line', '(?:just|only) (?:that|the (?:one )?word|it|this)(?: word| one)?|not the whole (?:line|thing)'],
  [/^Instead of |, or a line of its own\?$/, 'instead(?: of (?:it|that))?|replace it|swap (?:it|them)|change it', '(?:on )?(?:its own|a (?:new |separate )?line)(?: of its own| line)?|as well|both|add it|keep both|also'],
  [/^Take out .*, or add /, '(?:take|leave) (?:it|that) out|remove it|out', 'add (?:it|that)'],
  [/^Bigger, or in a stronger color\?/, '(?:make it )?(?:bigger|larger)', '(?:a |in a )?(?:stronger|darker|lighter)(?: colou?r)?|colou?r'],
  [/, or is it on that day alone\?$/, 'add (?:it|that)|(?:yes,? )?every week|weekly|still weekly', '(?:only |just )?(?:on )?that day(?: (?:alone|only))?|(?:just |only )?once|(?:just )?that one'],
  [/when it starts, or the only time\?/, '(?:when )?(?:it )?(?:starts?|the start)', '(?:the )?only (?:time|one)'],
  [/^Does it still end at /, '(?:yes|yeah|yep|it does|same end)(?: it does)?', '(?:no|nope|nah)(?:[, ]+(?:it (?:doesn[\'’]?t|ends later)|later))?'],
].map(([asks, first, second]) => [asks, one(first), one(second)])
// "5 am or 5 pm?": "pm", "5 pm", "in the evening". "At night" is 9 pm and 1 am; "noon" answers only where 12 was asked about, beside any
// other hour it is another time.
const HALF = one('(?:(?:it[\'’]?s|it is|make it|at) )*(?:(?<clock>\\d{1,2}(?::\\d{2})?) ?)?(?:(?<am>a\\.?m|(?:in )?(?:the )?morning)|(?<pm>p\\.?m|(?:in )?(?:the )?(?:afternoon|evening))|(?<night>(?:at )?night)|(?<twelve>midnight|noon))\\.?')
/**
 * What is said right after a question that offered what to say: { say } the one they mean, { none } neither, { which } a yes to a
 * question with two answers. Null when it is something else, which is read as it always is.
 */
export function answersIt(words, { ask, choices }) {
  const two = choices.length === 2 ? CALLED.find(([asks]) => asks.test(ask)) : null
  const [, asked] = choices.length === 2 ? /^(?:(\d{1,2}(?::\d{2})?) am or \1 pm|Midnight or noon)\?/.exec(ask) ?? [null, null] : [null, null], half = asked !== null ? HALF.exec(words)?.groups : null
  const hour = Number.parseInt(asked ?? '12', 10)
  if (half && (!half.clock || half.clock === (asked ?? '12')) && (!half.twelve || hour === 12)) return { say: choices[half.am || half.twelve === 'midnight' || (half.night && (hour === 12 || hour < 5)) ? 0 : 1] }
  for (const [i, how] of (two?.slice(1) ?? []).entries()) if (how.test(words)) return { say: choices[i] }
  if (NOT_IT.test(words)) return { none: true }
  if (choices.length > 1 && FIRST.test(words)) return { say: choices[0] }
  if (choices.length > 1 && SECOND.test(words)) return { say: choices[choices.length === 2 || !/last/i.test(words) ? 1 : choices.length - 1] }
  if (SURE.test(words)) return choices.length === 1 ? { say: choices[0] } : { which: true }
  return null
}
