// Pictures in a talk, only when somebody asks (owner, 2026-12-24: a talk of three notes came with star charts nobody wanted).
// Two readings of words, by code and never by a model, so no plan can put a picture in a talk by itself: whether what a person
// or an agent said asks for pictures, and whether there is a subject to picture at all. The rule for words: a picture goes, or one
// is searched for, only when a sentence is plainly that, in one of the complete forms below. Whatever else it says of pictures,
// those there stay, none comes, and one line says so (`left`): the worst mistake is one more press. Pure: the server keeps the rule with
// it (methods/presentations.js), the page shows reasons with it.

const ONE = '(?:picture|photo|photograph|image|pic|illustration)'
const MANY = '(?:pictures|photos|photographs|images|pics|illustrations|photography|imagery)'
const PICTURES = `(?:${MANY}|${ONE})`
const re = (...parts) => new RegExp(parts.join('|'), 'gi')

// Words about something else. One picture with a noun behind it only says what kind of thing that is ("a photo booth").
const OTHER = re(
  `\\b(?:big|bigger|whole|full|clear|complete|overall|brand|self|docker|container|disk|disc|system|base|mirror)[\\s-]+${ONE}s?\\b(?!\\s+of\\b)`,
  '\\bpicture\\s+(?:this|that|yourself|it|how|what)\\b', `\\bpaint(?:s|ed|ing)?\\s+(?:[\\w'-]+\\s+){0,3}?${ONE}s?\\b`,
  `\\b${ONE}[ \\t-]+(?!(?:of|for|from|on|onto|in|into|per|to|at|with|without|and|or|that|which|showing|shows|please|here|there|each|every|by|behind|beside|next|is|was|be|would|could|should|as|instead|too|again|back|out|away|off|so|if|when|where|because|but|then|now|larger|bigger|smaller|darker|lighter|about|above|below|under|over|only|yes|no|\\w+ly)\\b)[a-z]`,
  `\\b${MANY}\\s+(?:columns?|tables?|tabs?|folders?|fields?|sections?|pages?|librar(?:y|ies)|polic(?:y|ies)|apps?|frames|teams?|files?|uploads?|search|traffic|budgets?|rights|albums?|editors?|contests?|business|studios?)\\b`,
)
// A subject about pictures, not a wish for them: "how to add photos to a listing", "what parents need to know about photos"
const TOPIC = re(
  `\\b(?:how|why|what|which)\\b(?!\\s+about\\b)(?:(?!\\b(?:and|then|but|also)\\s+(?:please\\s+)?(?:add|use|include|put|find|give|show|with)\\b)[^,.;:!?\\n])*\\b${PICTURES}\\b`,
  `\\b(?:when|where)\\s+(?:to|we|you|they|i|people|teams?|customers?)\\s+(?:(?!with\\b|and\\b)[\\w'-]+\\s+){1,4}?${PICTURES}\\b`,
  `\\b(?:(?:the|those|these|each|every|all)\\s+(?:steps?|notes?|slides?|parts?|ones?|cards?)|work|working|deal|dealing)\\s+with\\s+(?:[\\w'-]+\\s+){0,2}?${PICTURES}\\b`,
)
const TOPIC_ENDS = re(`\\b(?:start|begin|end)\\s+with\\s+(?:[\\w'-]+\\s+){0,2}?${PICTURES}\\b`) // (of a new talk; one that is there may be asked to)

// What may stand between a verb and its pictures ("the two old"): never another wish, a comma or a place
const VERBS = 'add|adding|insert|include|including|use|using|find|fetch|grab|pull|get|generate|put|make|making|show|showing|give|move|keep|leave|change|then|but|instead'
const PLACES = 'except|besides|without|nor|not|about|on|onto|to|of|for|from|in|into|by|is|are|was|were|that|over|under|at|with|as|where|when|between|behind|beside|around|if|so|how|what|which|why|know'
const PART_OF = '(?:that\\s+|(?:all\\s+but\\s+(?:one|two|three|\\d+)|half|(?:the\\s+)?rest|all|both|one|any|some|each|none|most|lots|plenty|(?:a\\s+)?(?:couple|few|set|row|bunch|pair|lot))\\s+of\\s+)?'
const gap = (not = '', apart = '\\s+') => `${apart}${PART_OF}(?:(?!(?:${VERBS}|${PLACES}${not && `|${not}`})\\b)[\\w'-]+${apart}){0,5}?`
const NOT = "(?:don'?t|do\\s+not|does\\s+not|doesn'?t|didn'?t|did\\s+not|won'?t|will\\s+not|wouldn'?t|would\\s+not|never|not|nobody|no\\s+one|without|avoid|stop|instead\\s+of|rather\\s+than|no\\s+need\\s+to|needn'?t|shouldn'?t|should\\s+not|must\\s+not|mustn'?t|can'?t|cannot)"
/** Any words of the same clause. */
const ON = '(?:(?![.,;:!?\\n]|\\b(?:but|then|so|instead)\\b)[^])*?'
// "Why don't you …?" and "can't you …?" ask for it
const POLITE_NOT = /\bwhy\s+(?:don'?t|not)\s+(?:(?:you|we)\s+)?(?=(?:just\s+)?(?:add|use|include|put|find|get|show|remove|delete|drop|take|change|replace|swap)\b)|\b(?:can|could|would|won)'?t\s+you\s+/gi
// Asked to leave them as they are: "don't change the pictures", "without losing the photos", "the text must not cover the images".
// A "not" anywhere before it in the clause counts: "I didn't ask you to remove the pictures".
const HANDS_ON = '(?:chang|touch|los(?:e|ing)|remov|delet|eras|drop|mov|alter|replac|swap|switch|cover|overlap|crop|resiz|edit|modif|mess(?:ing)?\\s+with|hid(?:e|ing)|tak(?:e|ing)|cut|get(?:ting)?\\s+rid\\s+of|shrink|rearrang|reorder|redo|block|obscur|ditch|scrap|strip|leav(?:e|ing)\\s+out)'
const KEEP = re(`\\b${NOT}\\s${ON}\\b${HANDS_ON}\\w*${gap()}${PICTURES}\\b`, `\\bno\\s+changes?\\s+to${gap()}${PICTURES}\\b`)
// Asked to have them back
const BACK = re(`\\b(?:bring|get|put|add|want|give)\\s+(?:me\\s+|us\\s+)?(?:[\\w'-]+\\s+){0,3}?${PICTURES}\\s+back\\b(?!\\s+(?:on|to|in|at)\\b)`, `\\b(?:bring\\s+back|restore|undo\\s+removing|undo\\s+the\\s+removal\\s+of)${gap()}${PICTURES}\\b`)
// Asked for no new ones; NONE: and for none at all
const NO_NEW = re(`\\b(?:no|without|minus|skip|zero)\\s+(?:[\\w'-]+\\s+){0,2}?${PICTURES}\\b`, `\\b${NOT}\\s+(?:(?:go|going|try|trying)\\s+and\\s+|(?!and\\b)[\\w'-]+\\s+){0,5}?(?:add|us|want|need|includ|show|put|hav|like|search|find|fetch|grab|pull\\s+in|get|giv|generat|mak|insert|bring)\\w*${gap()}${PICTURES}\\b`)
const NONE = new RegExp(`^(?:(?:no|without|minus|skip|zero)|(?:don'?t|do\\s+not|never|avoid|stop)\\s+(?:us|want|need|includ|show|hav)\\w*)\\s+(?:(?:any|the|all|of|these|those|such)\\s+){0,3}${PICTURES}$`, 'i')
// "Not the pictures" speaks of leaving them out of a change
const NOT_THESE = re(`\\bnot\\s+(?:(?:the|these|those|any|all|of|my|our|your)\\s+){0,3}${PICTURES}\\b`)
// Asked to take some out, or to change some; what follows says which ("on step 3", "of the bridge", "except the first")
const WHICH = '(?:\\s+(?:on|from|in|at|of|showing|about|except|but|apart|other)\\b[^.,;!?\\n]*?(?=\\s+(?:and|then|but|to|into|with)\\s|[.,;!?\\n]|$))?'
const OUT = '(?:remove|removing|delete|deleting|erase|drop|lose|hide|cut|ditch|scrap|strip|take\\s+(?:out|away|off)|get\\s+rid\\s+of|leave\\s+out|take|leave)'
const OTHERS_FOR = '(?:chang(?:e|ing)|swap|replace|switch|update|refresh|redo|exchange)(?:\\s+out)?'
const TAKE_OUT = re(
  `\\b(?:remove|removing|delete|deleting|erase|drop|lose|hide|cut|ditch|scrap|strip|take\\s+(?:out|away|off)|get\\s+rid\\s+of|leave\\s+out)${gap()}${PICTURES}\\b${WHICH}`,
  `\\b(?:take|leave|cut)${gap()}${PICTURES}\\s+(?:out|away|off)\\b${WHICH}`,
)
// (where the next wish begins: "a boat | and make it shorter")
const DOES = '(?:please\\s+|then\\s+)?(?:make|remove|change|keep|use|add|give|put|shorten|cut|move|set|turn|delete|drop|start|end|let|show|replace)\\b'
const NEXT = `(?=\\s+(?:and|then|but)\\s+${DOES}|[.;!?\\n]|$)`
const CHANGE = re(`\\b${OTHERS_FOR}${gap()}${PICTURES}\\b${WHICH}(?:\\s+(?:to|into|with)\\s+([^.,;!?\\n]{2,120}?)(?:${NEXT}|(?=,)))?`)
const WHOLE_TALK = '\\s+(?:from|in|on|of)\\s+(?:(?:the|this|my|our|all|whole|entire)\\s+)*(?:talk|presentation|deck|slide\\s?show|slides|steps|show|everything)'
// ---- a plain command: only then do all of a talk's pictures go. Whatever else stands near one, nothing goes and one sentence asks.
const STARTS = /[.,;:!?\n()–—]|\s-\s|\b(?:and|but|then|so|also)\b/i
const COURTESY = "(?:(?:please|pls|plz|just|now|ok|okay|first|kindly|maybe|instead|hey|hi|hello|actually|simply|finally|slatebox)\\s+)*"
const COMMAND = new RegExp(`^\\s*${COURTESY}(?:(?:can|could|would|will)\\s+(?:you|u|we)\\s+|(?:i|we)(?:\\s+(?:want|need|would\\s+like|would\\s+love)|'d\\s+(?:like|love))\\s+(?:you\\s+)?to\\s+|let'?s\\s+)?${COURTESY}$`, 'i')
const CONDITION = /\b(?:if|when|whenever|unless|where|wherever|whether|once|until)\b/i
const DONE = /^\s*(?:(?:please|now|too|entirely|completely|altogether|again|as\s+well|for\s+now|thanks|thank\s+you|instead|this\s+time|at\s+all|everywhere)\b\s*)*(?=$|[.,;:!?\n()–—]|-\s|(?:and|but|then|because|since)\b)/i
const NTH = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|\\d+(?:st|nd|rd|th)?'
const EXCEPTION = new RegExp(`^[^.;!?\\n]*?\\b(?:except|excluding|apart\\s+from|aside\\s+from|other\\s+than|unless|if|when|where)\\b|\\b(?:(?:keep|leave)\\s+(?:[\\w'-]+\\s+){0,3}?|(?:not|only|just)\\s+(?:the\\s+(?:[\\w-]+\\s+)?)?)(?:ones?|cover|those|them|${PICTURES}|(?:${NTH})(?:\\s+(?:two|three))?\\s*(?=$|[.,;!?\\n]))(?!\\w)|\\b(?:not|only|just)\\s+(?:on|in|from)\\b`, 'i')
const clauseBefore = (before) => before.split(STARTS).pop()
const commanded = (before) => COMMAND.test(clauseBefore(before) + (/\s$/.test(before) || !before ? '' : ' ')) && !CONDITION.test(before.split(/[.;!?\n]/).pop())
const ends = (after) => DONE.test(after) && !EXCEPTION.test(after) && !TAKEN_BACK.test(after)
// "Remove the pictures, except the first": the exception belongs to it
const EXCEPT_SAID = new RegExp(`^\\s*,?\\s*(?:(?:but|and)\\s+)?(?:except|excluding|apart\\s+from|aside\\s+from|other\\s+than|unless|if|when|not|only|just|keep|leave)\\b[^.,;!?\\n]*?(?:(?=,)|${NEXT})`, 'i')
const BUT_FOR = /\b(?:except|apart\s+from|other\s+than|but\s+(?!one\b|two\b|three\b|\d))/i
/** The rest of a clause, which says more of the pictures before it ("… that don't fit"). */
const clauseAfter = (after) => (DONE.test(after) ? '' : /^[^.,;:!?\n]*?(?=[.,;:!?\n]|\s+(?:and|but|then|so)\s|$)/.exec(after)[0])
/** Whether words that name pictures mean every one of the talk's: nothing but "the", "all" and the like may say which. */
const EVERY = new RegExp(`^(?:${OUT}|${OTHERS_FOR})\\s+(?:(?:(?:all|each|every|the|these|those|any|of|its|existing|current|present)\\s+)*${MANY}|(?:each|every|any)\\s+(?:single\\s+)?(?:one\\s+of\\s+the\\s+${MANY}|${ONE}))(?:\\s+(?:out|away|off))?(?:${WHOLE_TALK})?$`, 'i')
const everyOne = (said, after = '') => EVERY.test((/\b(?:new|other|different|better)\b/i.test(after) ? said.replace(/\bold\s+/i, '') : said).trim())
// "Make it plain, without pictures" is one; "the notes without pictures" and "there are no pictures" are not
const WITHOUT_LEAD = new RegExp(`\\b(?:remov|delet|drop|cut|hid|tak)\\w*|\\b(?:the|those|these|each|every|any|all|some|steps?|notes?|slides?|parts?|ones?|cards?|nodes?|people|there|are|is|was|were|has|have|had|got|sees?|why|who|how|which|what)\\b`, 'i')
const plainlyWithout = (said, before) => {
  const lead = clauseBefore(before)
  if (!/^(?:no|without|minus|skip|zero)\b/i.test(said)) return /^\s*(?:(?:please|just|but|really|i|we)\s+)*$/i.test(lead)
  const rest = lead.replace(/\b(?:the|this|my|our)\s+(?:whole\s+|entire\s+)?(?:talk|deck|presentation|thing)\b|\b(?:should|must|to)\s+(?:have|be)\b/gi, ' ').replace(/\bthere(?=\s*$)/i, ' ')
  return rest.trim().split(/\s+/).length <= 8 && !WITHOUT_LEAD.test(rest)
}
const ON_A_STEP = /^\s+(?:on|in|for|from|at)\s+(?:[\w'-]+\s+){0,3}?(?:steps?|slides?|title|cover)\b(?:\s+(?:card|slide|page|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b)?/i
// "Change the pictures to black and white", "swap the pictures on step 2 and step 3": how they look or stand, no wish for others
const LOOKS = /^(?:be|black|white|gr[ae]y\w*|sepia|round\w*|square\w*|small\w*|big\w*|large\w*|dark\w*|light\w*|bright\w*|full|half|left|right|top|bottom|circles?|(?:the|a|an)\s+(?:left|right|top|bottom|side|back|front|circle|square|smaller|bigger|larger|darker|lighter|wider|different\s+(?:size|place|shape|style|color)))\b/i
const LOOKS_AFTER = /^(?:'|\s+(?:so|by|a\s+(?:bit|little)|slightly|sizes?|positions?|order|styles?|colou?rs?|shapes?|around|round|places)\b)/i
const EACH_OTHER = new RegExp(`^(?:each\\s+other|one\\s+another|the\\s+(?:one|other|${NTH}|${PICTURES})\\b|that\\b|(?:step|slide)\\b)`, 'i')
const AND_ANOTHER = new RegExp(`^\\s+and\\s+(?:on\\s+)?(?:the\\s+)?(?:(?:step|slide)s?\\b|(?:${NTH})\\b|one\\b)[^.,;:!?\\n]*?(?=[.,;:!?\\n]|\\s+(?:and|but|then|so)\\s|$)`, 'i')
/** … and nothing but another place: "and step 3", "and the last one". */
const AND_PLACE = new RegExp(`\\s+and\\s+(?:on\\s+)?(?:the\\s+)?(?:(?:step|slide)\\s+\\S+|(?:${NTH})(?:\\s+(?:one|step|slide|${ONE}))?)\\s*$`, 'i')
// Fewer of them, or gone, without a word on which
const FEWER = re(`\\b(?:fewer|less)\\s+${PICTURES}\\b`, `\\b${PICTURES}\\s+(?:should|must|can|have\\s+to|need\\s+to)\\s+(?:go|be\\s+(?:gone|removed|deleted|taken\\s+out))(?=\\s*(?:$|[.,;!?\\n]))`)
/** Every find of `pattern` read with the words before and after it, and taken out; read(...) answers how much more goes with it, or null: it stays. */
function takeOut(text, pattern, read) {
  let out = '', from = 0
  pattern.lastIndex = 0
  for (let found = pattern.exec(text); found; found = pattern.exec(text)) {
    const end = found.index + found[0].length
    const more = read(found, text.slice(0, found.index), text.slice(end))
    if (more === null) continue
    out += `${text.slice(from, found.index)} ; `
    from = pattern.lastIndex = end + (more || 0)
  }
  return out + text.slice(from)
}

// The person's own ("my photos", "the pictures already on the slate") are on the talk's notes, and no wish for new ones.
const OWN = re(
  `\\b(?:my|our|your|his|her|their|own)\\s+(?:own\\s+)?(?:[\\w'-]+\\s+){0,2}?${PICTURES}\\b`,
  `\\b(?:the|these|those|only|use|using|show)\\s+(?:only\\s+)?(?:the\\s+)?${PICTURES}\\s+(?:(?:that|which)\\s+(?:are|is)\\s+)?(?:already\\s+)?(?:on|from|in)\\s+(?:my|the|this|our)\\s+(?:slate|board|canvas|notes?)\\b`,
)
// ---- what asks for new ones: a plain wish, from the start of its clause to its end
const TALK = '(?:it|this|the\\s+(?:talk|deck|presentation|slides|story)|(?:each|every)\\s+(?:step|slide))'
const HOW_MANY = '(?:(?:an?|some|any|more|another|new|other|different|better|a\\s+few|few|many|several|lots\\s+of|plenty\\s+of|one|two|three|four|five|\\d+)\\s+){0,2}'
const KIND = '(?:(?:real|nice|good|great|beautiful|stock|color|colou?rful|black-and-white|warm|clear|striking|historic|historical|old|modern|simple|matching|fitting|relevant|suitable)\\s+){0,2}'
const NEW_ONES = `${HOW_MANY}${KIND}${PICTURES}\\b`
const ADDS = '(?:add|insert|include|generate|create|find|fetch|grab|pull\\s+in|search\\s+for|look\\s+for|bring\\s+in|put\\s+in|throw\\s+in)'
const SHOWS = '(?:use|show|put|get|have)'
const WANTS = `(?:(?:i|we)(?:\\s+(?:want|need|would\\s+like|would\\s+love)|'d\\s+(?:like|love))(?:\\s+to\\s+(?:see|have))?|(?:we|${TALK})\\s+could\\s+use|${TALK}\\s+(?:needs?|(?:should|must)\\s+have)|(?:can|could|may)\\s+(?:i|we|you|u|${TALK})\\s+(?:please\\s+)?(?:have|get|show|include|use)|give\\s+(?:me|us|them|${TALK})|it\\s+would\\s+be\\s+(?:nice|good|great|lovely|helpful|better)\\s+to\\s+(?:have|see|get|add))`
const WISH = re(`\\b(?:${WANTS}|${ADDS}|${SHOWS})\\s+(?:(?:me|us)\\s+)?${NEW_ONES}`, `\\b(?:make|do|tell|show|present|keep)\\s+${TALK}\\s[^.,;:!?\\n]*?\\bwith\\s+${NEW_ONES}`, `\\b(?:with|plus)\\s+${NEW_ONES}`, `(?<![\\w'-])${NEW_ONES}`)
const ON_STEPS = '(?:to|on|in|for)\\s+(?:(?:each|every|all|more|most|some|both|the|its|first|second|third|last|other|opening|next|\\d+|one|two|three)\\s+){0,3}(?:it|this|them|steps?|slides?|title|cover|talk|deck|presentation)\\b(?:\\s+\\d+)?'
const WISH_ENDS = new RegExp(`^(?:\\s*(?:$|[.,;:!?\\n)–—])|\\s+-\\s|\\s+in(?=\\s*(?:$|[.,;:!?\\n]))|\\s+(?:(?:please|pls|plz|thanks|thx|here|now|too|instead|again|as\\s+well|if\\s+(?:possible|you\\s+can)|where\\s+(?:they|it)\\s+fits?|from\\s+the\\s+(?:web|internet)|(?:that|which)\\s+shows?|showing|about|per\\s+(?:step|slide)|and|but|then|so|for|of(?!\\s+(?:my|me|us|mine)\\b))\\b|${ON_STEPS}))`, 'i')
const AT_STEPS = new RegExp(`^\\s+${ON_STEPS}`, 'i')
// "Show photos and text side by side" arranges those there; "use photos and make it bolder" asks
const AND_THINGS = new RegExp(`^\\s+and\\b(?!\\s+${DOES})`, 'i')
// The person's own, or those on the slate: the talk has them on its notes
const OWN_PLACE = /\b(?:my|our)\s+(?:own\s+)?(?:slate|board|notes?|canvas|computer|phone|files?|desktop|album|uploads?)\b|\bown\b|\balready\b|\bexisting\b|\buploaded\b|\battached\b|\b(?:on|from|in)\s+(?:the|this)\s+(?:slate|board|canvas|notes?)\b/i
const TAKEN_BACK = /\bno\s*[,.!]|\bnope\b|\bnever\s*mind\b|\bforget\s+(?:it|that)\b|\brather\s+not\b|\bon\s+second\s+thought\b/i
const sentenceOf = (after) => /^[^.;!?\n]*/.exec(after)[0]
/** A question that asks us for nothing: "Remove the pictures?" (but "Can you remove the pictures?" does). */
const wonders = (before, said, after) => /^[^.;!\n]*\?/.test(after) && !/\b(?:can|could|would|will|may|please)\b/i.test(before.split(/[.;!?\n]/).pop() + said)
function wishes(before, said, after) {
  const lead = clauseBefore(before), bare = !new RegExp(`^(?:${WANTS}|${ADDS}|${SHOWS}|make|do|tell|show|present|keep|with|plus)\\b`, 'i').test(said)
  // (a word on its own only as a sentence: in "bigger titles, photos, quotes" it asks for nothing)
  if (bare && !/(?:^|[.;:!?\n])\s*(?:please\s+|maybe\s+)?$/i.test(before)) return false
  if (!commanded(before) || (/^(?:with|plus)\b/i.test(said) && lead.trim())) return false
  if (AND_THINGS.test(after) && new RegExp(`^${SHOWS}\\b`, 'i').test(said)) return false
  return WISH_ENDS.test(after) && !wonders(before, said, after) && !TAKEN_BACK.test(after) && !OWN_PLACE.test(said + sentenceOf(after))
}
const WOULD_BE = new RegExp(`^\\s*${NEW_ONES}\\s+(?:would|might)\\s+(?:be\\s+(?:nice|good|great|lovely|helpful|better)|help)\\b`, 'i')
const ILLUSTRATE = /^\s*(?:please\s+)?illustrate\s+(?:it|this|each|every)\b/i
const NEW_AFTER = /\b(?:add|find|use|get)\s+(?:some\s+)?(?:new|other|different|better)\s+ones\b/i

// What a new talk is made from says a great deal about its matter, pictures among it ("Learning Spanish with pictures"). A topic
// asks only behind a comma or as its own sentence ("…, with photos", "Add photos of the river"), a brief only as an order to us.
const PLAIN = '(?:(?:an?|some|more|a\\s+few|few|many|lots\\s+of|plenty\\s+of|one|two|three|four|five|\\d+|real|nice|good|great|beautiful|big|large|stock|color|warm|clear|matching|fitting|relevant)\\s+){0,3}'
const APART = '(?:^|[.,;:!?\\n(–—]\\s*|\\s-\\s+)(?:(?:and|but|also|please)\\s+)*'
const WISHED = `${PLAIN}${PICTURES}\\b(?=\\s*(?:$|[.,;:!?\\n)])|\\s+(?:of|and|for|per|please|showing|on\\s+(?:each|every))\\b)`
const ASKS_SUBJECT = new RegExp(`${APART}(?:with|plus|add|include|use)\\s+${WISHED}`, 'i')
const ASKS_BRIEF = new RegExp([
  `${APART}(?:(?:with|plus|add|include|insert|use|find|fetch|grab|pull\\s+in|show)|(?:i|we)(?:\\s+would|'d)\\s+(?:like|love)|i\\s+(?:want|need)|(?:can|could)\\s+(?:you|we|it)\\s+(?:please\\s+)?(?:add|include|use|have|find|fetch|grab|pull\\s+in)|${TALK}\\s+(?:should|must|could)\\s+(?:have|use|include|show)|${TALK}\\s+needs)\\s+${WISHED}`,
  // "Keep it short and add images", "Make it short with photos"
  `${APART}(?:keep|make|give|do|tell|show|present|start|end|focus|be)\\b[^.;:!?\\n]*?\\band\\s+(?:please\\s+)?(?:add|include|use)\\s+${WISHED}`,
  `${APART}(?:keep|make|do|tell|show|present)\\s+${TALK}\\b[^.;:!?\\n]*?\\bwith\\s+${WISHED}`,
  `\\band\\s+(?:please\\s+)?(?:add|include|use|find|fetch|grab|pull\\s+in)\\s+${WISHED}`,
  // "We need images in the intro", "it would be nice to see photos of the city"
  `${APART}(?:(?:i|we)\\s+(?:want|need)|it\\s+would\\s+be\\s+(?:nice|good|great|lovely|helpful)\\s+to\\s+(?:have|see|get))\\s+${PLAIN}${PICTURES}\\b`,
  `^\\s*${PICTURES}\\s*(?::|[.!]*\\s*$)`,
].join('|'), 'i')
// ---- the same in a few other languages people write to the agent in. "My" and "the" pictures are no wish for new ones.
const END = '(?=$|[\\s.,;:!?])'
const FOTOS = '(?:fotos?|fotografías?|fotografias?|imágenes|imagen|imagens|bilder|bildern|bild|immagini)'
const PHOTOS_FR = '(?:photos?|images?|illustrations?)'
const ANY_FOTOS = `(?:${FOTOS}|${PHOTOS_FR})${END}`
const THESE = '(?:mis?|tus?|sus?|las|los|la|el|nuestr\\S+|mein\\S*|unser\\S*|die|den|der|dem|dies\\S+|les|mes|nos|ces|ses|tes|as|os|minhas?|nossas?|le|i|gli|mie|nostre|queste|est[ae]s|essas|no|ne|pas|nicht|kein\\S*)'
const between = `(?:(?!${THESE}\\s)[^\\s.,;:!?]+\\s+){0,3}?`
const POR = '(?:agrega|agregar|añade|añadir|incluye|incluir|pon|poner|con|adiciona|adicionar|inclua|com|mit|füge|zeige|aggiungi|aggiungere|quiero|queremos|quisiera|möchten?|hätten?|ich\\s+will|wir\\s+wollen|quero|queremos|vorrei|voglio)'
const AVEC = "(?:ajoute[rz]?|inclus|incluez|avec|mets|mettre|mettez|veux|voudrais|voulons)"
const ENDS_ABROAD = "(?=\\s*(?:$|[.,;:!?])|\\s+(?:del?|da|do|dos|das|des|du|d'\\S+|von|vom|di|della|y|und|et|e|en\\s+cada|auf\\s+jede\\S*|sur\\s+chaque|hinzu|dazu|por\\s+favor|bitte|s'il)(?=$|[\\s.,;:!?]))"
const WISH_ABROAD = `(?:${POR}\\s+${between}${FOTOS}|${AVEC}\\s+${between}${PHOTOS_FR})${ENDS_ABROAD}`
const ELSEWHERE = new RegExp(`(?:^|\\s)${WISH_ABROAD}|(?:^|\\s)(?:bilder|fotos)\\s+(?:hinzufügen|einfügen|dazu)${END}|(?:^|[.,;:!?])\\s*(?:(?:mehr|noch|ein|paar|más|mas|più)\\s+)*(?:bilder|fotos|imágenes|immagini)\\s*,?\\s*(?:bitte|por\\s+favor|per\\s+favore)${END}`, 'iu')
const ELSEWHERE_APART = new RegExp(`(?:^|[.,;:!?\\n])\\s*(?:(?:bitte|por\\s+favor|per\\s+favore)\\s+)?${WISH_ABROAD}`, 'iu')
const NONE_ABROAD = new RegExp(`^(.*?)(?:(?:^|\\s)(?:sin|ohne|sans|senza|sem|kein\\S*|pas\\s+de|no(?=\\s+${FOTOS}))\\s+)((?:[^\\s]+\\s+)?)${ANY_FOTOS}(.*)$`, 'iu')
const NOT_ABROAD = new RegExp(`(?:^|\\s)(?:ne|n'\\S+|pas|nicht|não|non|nie|niemals|jamais|nunca)(?=\\s|$)|(?:^|\\s)no\\s+(?:\\S+\\s+){1,3}?${FOTOS}${END}`, 'iu')
const VERB_OUT_ABROAD = '(?:quit(?:a|ar|e|en)|elimin(?:a|ar|e)|borr(?:a|ar|e)|sac(?:a|ar)|remueve|remov(?:a|er)|retir(?:a|ar|e|er|ez)|tir(?:a|ar|e(?=\\s+as?\\s))|entfern(?:e|en)|lösch(?:e|en)|enl[eè]ve[rz]?|supprime[rz]?|rimuov(?:i|ere)|togli(?:ere)?)'
const ALL_ABROAD = '(?:(?:todas|todos|alle|toutes|tous|tutte|tutti|las|los|die|les|le|as|os|i|gli)\\s+)*'
const PLEASE_ABROAD = "(?:por\\s+favor|bitte|s'il\\s+(?:te|vous)\\s+pla[iî]t|per\\s+favore)"
const OUT_ABROAD = new RegExp(`(?:^|\\s)${VERB_OUT_ABROAD}\\s.*${ANY_FOTOS}|${ANY_FOTOS}.*\\s(?:${VERB_OUT_ABROAD}|weg|raus)${END}`, 'iu')
const PLAIN_OUT_ABROAD = new RegExp(`^\\s*(?:${PLEASE_ABROAD}\\s+)?(?:${VERB_OUT_ABROAD}\\s+${ALL_ABROAD}(?:${FOTOS}|${PHOTOS_FR})|${ALL_ABROAD}(?:bilder|fotos)\\s+(?:${PLEASE_ABROAD}\\s+)?(?:entfernen|löschen|weg|raus))(?:\\s+${PLEASE_ABROAD})?\\s*$`, 'iu')
const EXCEPT_ABROAD = /(?:^|\s)(?:excepto|menos|salvo|außer|sauf|tranne|exceto|aber|pero|mais|solo|nur)(?=\s)/iu
/** One clause in another language: 'all', 'none' (no new ones), 'keep', 'ask' (some go, not clear which), or null. */
function abroad(clause, everything) {
  if (!new RegExp(`(?:^|\\s)${ANY_FOTOS}`, 'iu').test(clause)) return null
  const without = NONE_ABROAD.exec(clause)
  if (without) {
    const [, lead, more, tail] = without
    const plain = !tail.trim() && (!more.trim() || new RegExp(`^${THESE}\\s+$`, 'iu').test(more)) && lead.trim().split(/\s+/).length <= 4
      && !new RegExp(`(?:^|\\s)(?:${THESE}|${VERB_OUT_ABROAD})(?=\\s|$)`, 'iu').test(lead) && !WITHOUT_LEAD.test(lead)
    return plain ? 'all' : more.trim() ? 'none' : 'keep'
  }
  if (NOT_ABROAD.test(clause)) return 'keep'
  if (OUT_ABROAD.test(clause)) return PLAIN_OUT_ABROAD.test(clause) && !EXCEPT_ABROAD.test(everything) ? 'all' : 'ask'
  return null
}

const ASKED = { subject: ASKS_SUBJECT, brief: ASKS_BRIEF }
const FRESH = /\b(?:other|different|better)\s/i
const MORE = /\b(?:add|insert|include|more)\b/i
const SINGLE = new RegExp(`\\b(?:an?|another|one(?:\\s+more)?)\\s+(?:[\\w-]+\\s+){0,2}?${ONE}$`, 'i')
const MENTIONS = new RegExp(`\\b${PICTURES}\\b|(?:^|\\s)${ANY_FOTOS}`, 'iu')
// "Keep the pictures", "leave the photos as they are": it is what happens, so nothing needs saying
const STAY = new RegExp(`\\b(?:keep|leave)\\s+(?:(?:all|the|these|those|my|our|its|of|every|existing|current)\\s+)*${PICTURES}(?:\\s+(?:alone|untouched|unchanged|in|there|the\\s+same|(?:as|where)\\s+(?:they\\s+are|it\\s+is|is)))?(?=\\s*(?:$|[.,;:!?\\n]|and\\b|but\\b|then\\b))`
  + `|(?:^|[.,;:!?\\n])\\s*(?:lass|lassen|behalte|deja|dejar|mant[eé]n|garde[rz]?|laisse[rz]?|mantieni|lascia|mantenha|deixa|deixe)\\s+(?:(?:todas|todos|alle|toutes|tous|tutte|las|los|die|les|as|os|le|i)\\s+)*${ANY_FOTOS}(?:\\s+(?:como\\s+est[aá]n|como\\s+est[aã]o|wie\\s+sie\\s+sind|comme\\s+(?:elles|ils)\\s+sont|come\\s+sono))?(?=\\s*(?:$|[.,;:!?\\n]))`, 'giu')
const NOTHING_ELSE = /^(?:[\s;,.!?]|\b(?:please|just|now|ok|okay|thanks|thank\s+you|can\s+you|could\s+you|and)\b)*$/i
/**
 * What a person's or an agent's own words say of a talk's pictures. kind: 'change' (words about a talk that is there), 'brief'
 * or 'subject' (what a new one is made from). →
 * ask: 'add' (find new ones), 'none' (no new ones), 'some' (only those named are changed, or go), null (nothing is said of
 *   them: no new one comes, and none goes);
 * all: every picture there goes (with 'add', others come in their place): only by a plain command; one: a single new one is
 *   asked for;
 * out, change: the words that name which go, or are changed ("the second picture"); unclear: some are to go or to change and
 *   the words can't say which: none does, and the person is asked; subject: what new ones show;
 * left: something else is wanted of the pictures, nothing was done about it, and the person is told so;
 * alone: nothing else is asked.
 */
export function pictureWish(words, { kind = 'change' } = {}) {
  const there = kind === 'change'
  const out = [], change = []
  let back = false, none = false, all = false, swap = false, unclear = false, wanted = false, instead = ''
  // some are named, or (`vague`) said to be some without a word that tells which
  const some = (list, said, vague) => { list.push(said.trim()); if (vague) unclear = true; return 0 }
  let left = String(words ?? '').replace(/[’‘]/g, "'").replace(new RegExp(`(["“']|\\bword\\s+)${PICTURES}(?:["”']|(?=\\s))`, 'gi'), ' ')
  const text = left
  left = left.replace(/[^.,;:!?\n]+/g, (clause) => {
    const said = abroad(clause, text)
    if (!said || (said === 'ask' && !there)) return clause
    if (said === 'all') { all = true; none = true } else if (said === 'none') none = true
    else if (said === 'ask') some(out, clause, true)
    return ' '
  })
  left = left.replace(OTHER, ' ').replace(POLITE_NOT, ' please ').replace(TOPIC, ' ').replace(KEEP, ' ; ').replace(NOT_THESE, ' ; ')
  if (!there) left = left.replace(TOPIC_ENDS, ' ')
  left = takeOut(left, NO_NEW, ([said], before, after) => {
    if (!NONE.test(said)) { none = true; return 0 }
    const plain = plainlyWithout(said, before), place = plain && ON_A_STEP.exec(after)
    if (place) { if (there) some(out, `the pictures${place[0]}`); return place[0].length }
    if (plain && ends(after)) { all = true; none = true } else if (plain) wanted = true // ("don't show the pictures so small")
    return 0
  })
  if (there) {
    left = takeOut(left, BACK, ([said], before, after) => { if (commanded(before) && !wonders(before, said, after)) back = true; return 0 })
    left = takeOut(left, FEWER, ([said]) => some(out, said, true))
    left = takeOut(left, TAKE_OUT, ([said], before, after) => {
      const every = everyOne(said, after)
      if (every && commanded(before) && ends(after) && !wonders(before, said, after)) { all = true; none = true; return 0 }
      const also = (every && EXCEPTION.test(after) && EXCEPT_SAID.exec(after)?.[0]) || AND_ANOTHER.exec(after)?.[0] || clauseAfter(after)
      some(out, said + also, every || BUT_FOR.test(said + also) || !commanded(before) || TAKEN_BACK.test(after) || wonders(before, said, after))
      return also.length
    })
    left = takeOut(left, CHANGE, ([said, into], before, after) => {
      const which = into ? said.slice(0, -into.length).replace(/\s+(?:to|into|with)\s+$/i, '') : said
      const also = into ? '' : AND_ANOTHER.exec(after)?.[0] || ''
      if (into ? LOOKS.test(into) : LOOKS_AFTER.test(after)) return into ? 0 : clauseAfter(after).length
      if (/^(?:swap|switch|exchange)/i.test(said) && (also || EACH_OTHER.test(into || '') || (!into && /\band\b/i.test(said)))) return also.length
      const every = everyOne(which)
      if (every && commanded(before) && (into ? !TAKEN_BACK.test(after) && !EXCEPTION.test(after) : ends(after)) && !wonders(before, said, after)) swap = true
      else {
        const more = also || (into ? '' : clauseAfter(after))
        some(change, which + more, every || !commanded(before) || TAKEN_BACK.test(after) || wonders(before, said, after))
        if (more) return more.length
      }
      instead ||= into && (pictureSubject(into) || (/^(?:an?|the)\s/i.test(into) && clearSubject([into]) ? into.trim() : ''))
      return 0
    })
  }
  let asks = back || swap, one = false, others = false, subject = ''
  if (there) {
    left = left.replace(OWN, (said) => said.replace(/\s/g, '\u00a0')) // (kept in one piece: none of it is a wish)
    left = takeOut(left, WISH, ([said], before, after) => {
      if (/\u00a0/.test(said) || !wishes(before, said, after)) return null
      const place = AT_STEPS.exec(after)?.[0], fresh = FRESH.test(said) && !MORE.test(said) && new RegExp(`${MANY}$`, 'i').test(said)
      // "Better pictures for step 3": those there are changed
      if (fresh && place) return some(change, `change the pictures${place}`) || place.length
      asks = true
      if (fresh) others = true
      if (SINGLE.test(said) && !/^\s+(?:per|(?:to|on|for|in|at)\s+(?:each|every|all|more|the\s+steps))\b/i.test(after)) one = true
      subject ||= pictureSubject(said + after)
      return /^\s+(?:please|here|now|too|instead|again|as\s+well)\b/i.exec(after)?.[0].length || 0
    })
    asks ||= WOULD_BE.test(left) || ILLUSTRATE.test(left) || ELSEWHERE.test(left) || ((all || out.length > 0) && NEW_AFTER.test(left))
  } else {
    left = left.replace(OWN, ' ')
    asks = ASKED[kind].test(left) || ELSEWHERE_APART.test(left)
    subject = (asks && pictureSubject(left)) || ''
  }
  const named = out.length + change.length > 0
  return {
    ask: asks ? 'add' : named ? 'some' : none ? 'none' : null,
    all: !unclear && (all || swap || others), one,
    out: out.join('; '), change: change.join('; '), unclear,
    subject: subject || instead || '',
    left: there && !asks && !named && !all && (wanted || MENTIONS.test(left.replace(STAY, ' '))),
    alone: NOTHING_ELSE.test(left) && ![...out, ...change].some((said) => /\band\b/i.test(said.replace(AND_PLACE, ''))),
  }
}

/** pictureWish's ask alone. */
export const pictureAsk = (words, more) => pictureWish(words, more).ask

/** Whether pictures are all these words ask for ("add photos of the river"): the talk itself then stays as it is when none can come. */
export function onlyPictures(words) {
  const said = String(words ?? '').trim()
  return pictureAsk(said) === 'add' && said.split(/\s+/).length <= 14 && !/[.;,\n]\s*\S|\band\b/i.test(said)
}

/** What the words say the pictures show ("add photos of the river at dawn": "the river at dawn"), '' when they don't. */
export function pictureSubject(words) {
  const found = new RegExp(`\\b${PICTURES}\\s*(?::|\\b(?:of|showing|about)\\b)\\s*([^.;!?\\n]{2,120}?)${NEXT}`, 'i').exec(String(words ?? ''))
  return found && clearSubject([found[1]]) ? found[1].trim() : ''
}

// ---- is there a subject? ---------------------------------------------------------------------------------------------

const NOTHING = new Set(('a an and are as at be but by can do for from has have he her his how i in into is it its me my no not of on or our she so that the their them then there these they this those to too up us was we were what when where which who why will with you your '
  + 'test tests testing tested tester note notes node nodes box boxes untitled title text slate slide slides board draft new hello hey hi yes okay ok done lorem ipsum dolor sit amet foo bar baz qux todo tbd tba wip thing things stuff something anything item items idea ideas topic topics placeholder example examples sample blah etc main sub child parent root center middle left right top bottom start end begin here '
  + 'one two three four five six seven eight nine ten first second third fourth fifth last next more other another some all none step steps part parts section group').split(' '))
const wordsOf = (text) => String(text ?? '').normalize('NFKC').match(/[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu) || []
/** Letters somebody hit, not a word: asdf, sdfg, qwerty, dfgh, aaaa, xkjk. */
function mashed(word) {
  const w = word.toLowerCase()
  if (/^[asdfghjkl]+$/.test(w) && /sd|ds\w|df|fd|fg|gf|hj|jk|kj|jh|gh|kl[^aeiou]|lk/.test(w)) return true
  if (/qwe|rty[uiq]|tyu|yui|uiop|poiu|zxc|xcv|cvb|vbn|bnm/.test(w)) return true
  if (/(.)\1\1/.test(w) || /^(..+?)\1\1+$/.test(w)) return true
  return !/[aeiouyàáâãäåæèéêëìíîïòóôõöøœùúûüýÿ]/.test(w)
}
/** The words of some text that say something: real ones, no filler, nothing hit by chance. */
export const subjectWords = (texts) => [texts].flat().flatMap(wordsOf).filter((word) => {
  if (/[^\p{Script=Latin}\p{M}'’-]/u.test(word)) return true // (another script: read as it is)
  if (word.length < 3 || NOTHING.has(word.toLowerCase())) return false
  // a short name in capitals among other words is one (CRM, NHS)
  return /^[A-Z]{3,5}$/.test(word) && !/ASD|SDF|DFG|FGH|GHJ|HJK|JKL|QWE|ZXC/.test(word) ? true : !mashed(word)
})
/** Whether these texts say what a picture could show. */
export const clearSubject = (texts) => subjectWords(texts).length > 0

const stem = (word) => word.toLowerCase().replace(/['’]s$/, '').replace(/(?:ing|ers?|ies|es|s|y)$/, '')
/** Whether a search names something the subject names. */
export function fitsSubject(query, texts) {
  const about = new Set(subjectWords(texts).map(stem))
  return subjectWords([query]).some((word) => about.has(stem(word)))
}

// ---- what a reason says ----------------------------------------------------------------------------------------------

const INSIDE = /\b(?:notes?|nodes?|central|connections?|segments?|slates?|steps?|slides?|layouts?|decks?|audience|viewers?|kicker|caption)\b/i
/** A picture's reason as a person reads it: the planner's, unless it talks of notes and steps; then `instead`. */
export const plainReason = (why, instead = '') => (why && !INSIDE.test(why) ? String(why) : String(instead))

// ---- what is said when none came -------------------------------------------------------------------------------------

export const NO_SUBJECT = 'The notes don\'t say what to picture, so no pictures were added. What should the pictures show? For example: "add photos of a river".'
export const NONE_FOUND = 'No fitting pictures were found, so the presentation keeps its drawn art. Say what they should show, for example: "add photos of a river".'
export const NO_NEW_FOUND = 'No fitting new picture was found. Say what it should show, for example: "add a photo of a river".'
export const NO_PICTURES_GUEST = 'Pictures need an account, which is free. The presentation keeps its drawn art.'
export const NO_PICTURES_HERE = 'Pictures are not available here, so the presentation keeps its drawn art.'
export const WHICH_PICTURE = 'Which picture do you mean? Name its step, for example "remove the picture on step 3", or use the buttons under the pictures.'
export const NO_ROOM_LEFT = 'The new steps have no room for every picture. The version before still has them all.'
export const NO_PICTURES_THERE = 'This presentation has only its style\'s own drawn art. To get pictures, say what they should show, for example: "add photos of a river".'
export const SOME_FOUND = 'Fitting new pictures were found for some of them only, so the others stay as they were.'
export const LEFT_AS_THEY_ARE = 'The pictures stay as they were. To change them, press "Add images" or "Remove all" beside the styles.'
export const LEFT_WITHOUT = 'No pictures were added. To get some, press "Add images" beside the styles, or say for example "add photos of a river".'
export const TAKEN_OUT = 'Taken out. The version before still has every picture: open it under "View previous versions".'
export const TITLE_PICTURE_KEPT = 'This style shows no picture on the title card, and no step has room for it. The presentation keeps it, for a style that has one.'
export const NO_PICTURES_TODAY = 'This presentation has found as many new pictures as it can today. Try again tomorrow.'
