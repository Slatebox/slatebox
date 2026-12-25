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
/** What another part of Slatebox answers: a question, or a command that is no change of a design. */
export const forOthers = (words) => /^\s*(?:(?:please|ok|okay|and|so|but)[, ]+)*(?:(?:what|how|who|whose|where|why|when|which)(?!\p{L})(?!.{0,3} about )|(?:is|are|do|does|did|will|am) |(?:import|export|share|invite|connect|help|feedback|vote|search|sign|open|save|send|download|present|schedule)(?!\p{L}))/iu.test(words)
/** "I don't like any of them": others may be made, and what is wrong with these was not said. */
export const noneOfThem = (words) => /^(?:(?:hmm+|sorry|no|ok|okay)[,. ]+)*(?:(?:i |we )?(?:don['’]?t|do not|didn['’]?t) (?:really )?(?:like|love|want) (?:it|this|any(?: of (?:them|these|those))?|them|these|those|either(?: one)?)|(?:i |we )?hate (?:it|them|these|all of them)|none (?:of (?:them|these) )?(?:is|are|really )?.{0,12}(?:good|right|nice|great|it|work)|not (?:good|great|what i wanted|it|this|that|those|these|them|any of (?:them|these|those)))[.! ]*$/iu.test(words)
