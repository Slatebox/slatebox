// What people say of a design in their own everyday words, for the rows of say.mjs: "make his name bigger", "he is turning 6", "make it
// 30% off", and the reason they put behind it ("so I can print it here"). English. Pure.
import { alone } from './alone.mjs'
import { kindOf, thingsSaid, wordAt, wordsOf } from './pages.mjs'
import { daysIn, isReply, same, timesIn } from './facts.mjs'
import { saysLook } from './remarks.mjs'

const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const NTH = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth']
const WORD = COUNT.slice(1).join('|'), WORDTH = NTH.slice(1).join('|')
const ending = (n) => (n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th')
const texts = (page) => page.parts.filter((o) => kindOf(o) === 'words').map((o) => ({ o, text: String(o.text) }))

// ---- the words around it -------------------------------------------------------------------------------------------------
// "I think", "can we", "we should": how a wish starts
const LEAD = /^(?:(?:i|we) (?:think|guess|feel) (?:that )?(?:(?:you|we|it) should )?|(?:can|could|should|may) (?:we|i|it) (?:please |maybe |also )?|(?:i|we)(?:['’]d| would)? (?:want|like|love|need|prefer)(?: (?:you|it|this))? to (?:please |also )?|(?:i|we) (?:want|need) (?=(?:the|our|his|her|their|my) )|(?:we|you) (?:should|need to|have to|could) |let['’]?s |maybe |perhaps |(?:hmm+|hey|so|well|oh|um)[, ]+|just )+/iu
// "so I can print it here", "to print at home", "because he can't read it"
const REASON = /,? (?:so (?:that )?(?:i|we|you|they|he|she|it|people|everyone|everybody|guests|parents|kids|(?:the|our|my) \p{L}+)(?= )|because |since (?=i |we |it )|for (?:printing|the printer)(?!\p{L})|to (?:print|hang|hand|post|mail|frame)(?!\p{L})).*$/iu
// what a sentence says of somebody's name or of words that stand on the page ("make Leo bigger", "make his name bolder")
const THEIR_NAME = /(?<!\p{L})(?:his|her|their|(?:the|our|my) \p{L}+['’]s|(?!it['’]s|that['’]s)\p{L}+['’]s|(?!(?:this|its|has|is|was|as)(?!\p{L}))\p{L}{2,}s) (?=names?(?!\p{L}))/giu
const THE_ONE = /^(?:birthday (?:boy|girl|child|kid)|boy|girl|kid|child|baby|son|daughter|nephew|niece|grandson|granddaughter|bride|groom|couple)$/iu
const BARE = /^(make|set|put|move|turn|change|let) (?!(?:the|our|my|his|her|their|it|its|this|that|these|those|them|all|a|an|every|everything|me|us) )(?=(.{2,40}?) (?:(?:a (?:little|bit|lot)|much|way|slightly|even) )*(?:more )?(?:bigger|larger|smaller|bold(?:er)?|italic|underlined|darker|lighter|stand|pop|up|down|left|right|higher|lower|twice|to the (?:left|right|top|bottom|middle))(?!\p{L}))/iu
// "the name should be bigger", "we need the address bigger", "the date is too small", "put his name in red": what "make the … …" says
const LOOKS = '(?:bigger|larger|smaller|bold(?:er)?|darker|lighter|higher|lower)'
const WISH = new RegExp(`^(?:(?:i|we) (?:want|need|would like|['’]d like) )?(?<thing>(?:the|our|my) .{2,40}?|(?:text|words|letters)) (?:(?:should|must|could|has to|have to|needs? to|ought to) be |needs? to get )?(?<how>(?:(?:a (?:little|bit|lot)|much|way) )?${LOOKS})$`, 'iu')
const TOO = /^(?<thing>(?:the|our|my) .{2,40}?|(?:text|words|letters)) (?:is|are|looks?|seems?) (?:a (?:bit|little) |way |much |far )?(?:too|very|so) (?<how>small|tiny|little|big|large|huge|dark|light|pale)$/iu
const OTHER_WAY = { small: 'bigger', tiny: 'bigger', little: 'bigger', big: 'smaller', large: 'smaller', huge: 'smaller', dark: 'lighter', light: 'darker', pale: 'darker' }
// "change the address to bold", "the address should be at the bottom", "change Nora to pink": how the line is to look, or where it is to stand
const LOOK = /^(?:(?<size>(?:(?:a (?:little|bit|lot)|much|way) )?(?:bigger|larger|smaller))(?: (?:font|size|letters|lettering|type|text|print))?|(?<style>bold(?:er)?|italics?|underlined|(?:all )?(?:caps|capitals)|uppercase|lowercase|regular|upright)(?: (?:letters|lettering|text|type))?|(?<caps>(?:all )?capital letters)|(?:the )?(?:very )?(?<spot>(?:top|bottom)(?: (?:left|right))?(?: corner)?|middle|center|left|right)(?: side| hand side)?(?: of the page)?|(?<color>(?:dark |light |bright )?\p{L}+)(?: colou?r)?)$/iu
const PUT_AS = /^(?:make|change|turn|switch|set|put|have|write|print|move|do) (?<thing>.{2,40}?) (?:to be |to |into |in |at |on |be )(?:an? )?(?<look>.{3,30})$/iu, SHOULD = /^(?:(?:i|we) (?:want|need|would like|['’]d like) )?(?<thing>.{2,40}?) (?:(?:should|must|could|has to|have to|needs? to|ought to) (?:be|go|stand|sit)|to be) (?:(?:in|at|on) )?(?:an? )?(?<look>.{3,30})$/iu
const asLook = (words) => {
  const { thing: given, look } = PUT_AS.exec(words)?.groups ?? SHOULD.exec(words)?.groups ?? {}, { size, style, caps, spot, color } = LOOK.exec(look ?? '')?.groups ?? {}
  if (!given || !saysLook(look)) return null
  const thing = color ? given.replace(/ colou?r$/iu, '') : size ? given.replace(/ (?:font|size)$/iu, '') : given
  return spot ? `put ${thing} ${/^(?:left|right)$/i.test(spot) ? 'on' : 'at'} the ${spot}` : `make ${thing} ${size ?? style?.replace(/^italics$/i, 'italic') ?? (caps ? 'all caps' : color)}`
}
const asMake = (words) => {
  const { thing, how } = WISH.exec(words)?.groups ?? {}, { thing: too, how: much } = TOO.exec(words)?.groups ?? {}, the = (one) => (/^(?:the|our|my) /i.test(one) ? one : `the ${one}`)
  if (thing) return `make ${the(thing)} ${how}`
  if (too) return `make ${the(too)} ${OTHER_WAY[much.toLowerCase()]}`
  return words.replace(/(?<!\p{L})less (?:big|large)(?!\p{L})/iu, 'smaller').replace(/(?<!\p{L})less small(?!\p{L})/iu, 'bigger')
    .replace(/^(make) (?:everything|it all|all of it|all the things?) (?=(?:(?:a (?:little|bit|lot)|much|way) )?(?:bigger|larger|smaller)$)/iu, '$1 the words ').replace(/^(?:put|set|do|write|have) (.{2,40}) in (?:an? )?((?:dark |light |bright )?\p{L}+)(?: colou?r)?$/iu, 'make $1 $2')
}
/** The same sentence without what people say around it, to be read once more when nobody read it whole. [] when there is nothing to take away. */
export function otherwise(clean, page) {
  // ("mom's name is Kate" is not the name of the child on the page)
  const names = (words) => words.replace(THEIR_NAME, (whose) => { const person = whose.trim().replace(/^(?:the|our|my) /iu, '').replace(/(?:['’]s|s)$/iu, ''); return /^(?:his|her|their) $/i.test(whose) || THE_ONE.test(person) || page && texts(page).some(({ text }) => wordAt(text, person) >= 0) ? 'the ' : whose })
  const bare = (words) => { const [, , thing] = BARE.exec(words) ?? []; return thing && page && thingsSaid(page, `the ${thing}`).length === 1 ? words.replace(BARE, '$1 the ') : words }
  // ("make Nora pink": a line of the page by its own words)
  const named = (words) => { const [, verb, thing, rest] = /^(make|put) (?!(?:the|our|my|it|its|this|that|these|those|them|all) )(.{2,40}?) ((?:at|on) the .+|\S+(?: \S+)?)$/iu.exec(words) ?? []; return rest && page && saysLook(rest) && thingsSaid(page, `the ${thing}`).length === 1 ? `${verb} the ${thing} ${rest}` : words }
  const short = clean.replace(LEAD, ''), said = [short, clean.replace(REASON, ''), short.replace(REASON, '')].map((words) => names(words.trim())), out = said.flatMap((words) => [asMake(bare(words)), named(asLook(words) ?? words)])
  // (a wish may be said with a verb already: both are read)
  return [...new Set(out)].filter((words) => words && words !== clean)
}

// ---- whose it is -----------------------------------------------------------------------------------------------------------
const ONE_NAME = "(?:(?:Mrs?|Ms|Dr)\\.|\\p{Lu}(?:(?!['’]s(?!\\p{L}))[\\p{L}'’-])*)", CALLED = `${ONE_NAME}(?: (?:(?:and|&|y|und|et|e) )?${ONE_NAME}){0,4}`, BOTH = / (?:and|&|y|und|et|e) /u
export const ANY_NAME = new RegExp(`^${ONE_NAME}(?: (?:(?:and|&|y|und|et|e|de|la|the|of) )?${ONE_NAME}){1,3}$`, 'u')
const FEAST = /(?<!\p{L})(?:birthday|party|dinner|lunch|brunch|supper|drinks|sleepover|barbecue|bbq|shower|thank(?:s| you)|congrat\p{L}*|welcome|happy|merry|wedding|anniversary|christening|baptism|farewell|goodbye|leaving|retire\p{L}*|graduat\p{L}*|get well|good luck|save the date|you['’]re invited|sorry|miss you|love|lost|missing|found|we(?:['’]re| are)|closed|closing|hiring|wanted|please|cumplea[ñn]os|fiesta|boda|bautizo|gracias|anniversaire|f[êe]te|mariage|bapt[êe]me|merci|geburtstag|hochzeit|feier|taufe|danke|compleanno|festa|matrimonio|battesimo|grazie|(?:is|turns|turning|wird|cumple|f[êe]te ses|a|compie) \d{1,3})(?!\p{L})/iu
const WHOSE = [new RegExp(`(?:^| )at (?<name>${CALLED})(?=['’]s$)`, 'u'), new RegExp(`(?:^|[ ,])(?:[Cc]ongrat(?:ulation)?s|[Ww]elcome(?: to)?|[Tt]hank you|[Hh]appy \\p{L}+|[Gg]et well(?: soon)?|[Gg]ood luck|[Gg]oodbye|[Ff]arewell|[Ss]orry|[Mm]iss you|[Mm]erci|[Gg]racias|[Dd]anke|[Gg]razie),? (?!You(?!\\p{L}))(?<name>${CALLED})(?![\\p{L}\\p{N}])`, 'u'), new RegExp(`(?:^|[ ,])(?:[Ff]or|[Tt]o|[Dd]ear|[Hh]i|[Hh]ello|de|para|pour|di|per|f[üu]r|von) (?<name>${CALLED})[,.!]*$`, 'u'), new RegExp(`(?:[Aa]nswers to|[Cc]alled|[Nn]amed|[Nn]ame is) (?<name>${CALLED})`, 'u'), new RegExp(`(?:[ ])d['’](?<name>${CALLED})[,.!]*$`, 'u'), new RegExp(`, (?<name>${CALLED})[.!]*$`, 'u'), new RegExp(`^(?<name>${CALLED})(?=['’]s (?:\\d|\\p{L}+ )?.*(?:birthday|party|shower|wedding|christening|graduation)| (?:is|are|turns?|turning|wird|werden|cumple|cumplen|f[êe]te|a|compie) )`, 'u')]
/**
 * "Change the name to Sam", of a card or an invitation whose name stands in a line with other words ("Birthday party for Leo", "Dear Mrs Okafor,"):
 * { from } that name, on this page or on another side of it. { none } when it says an occasion and nobody's name. Null when the design has a place for the name.
 */
export function nameOn(pages, to) {
  const [page] = pages, words = (one) => one.parts.filter((o) => kindOf(o) === 'words' && wordsOf(o)), own = (o) => /^(?:name|first|second)$/i.test(o.partName ?? '')
  if (!page || words(page).some(own)) return null
  for (const one of pages) for (const o of words(one)) {
    const text = wordsOf(o).replace(/\s+/g, ' ').trim(), whole = own(o) || !FEAST.test(text) && ANY_NAME.test(text) && one === page && thingsSaid(page, 'the name').includes(o) ? text : null, name = whole ?? (FEAST.test(text) || /^to$/i.test(o.partName ?? '') || /(?<!\p{L})(?:[Aa]nswers to|[Cc]alled|[Nn]amed|[Nn]ame is) \p{Lu}/u.test(text) ? WHOSE.map((how) => how.exec(text)?.groups.name).find(Boolean) : null)
    // (one name for two is not what anybody meant)
    if (name) return BOTH.test(name) && !BOTH.test(to) ? { none: true } : { from: name.replace(/[.,!]+$/, '') }
  }
  return thingsSaid(page, 'the name').some((o) => FEAST.test(wordsOf(o))) ? { none: true } : null
}

// ---- how old somebody is ---------------------------------------------------------------------------------------------------
const AGES = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?<lead>is|turns|turning|will be|aged?|be) )(?<n>\\d{1,3}|${WORD})(?![\\p{L}\\p{N}%]|[:.]\\d| ?(?:[ap]\\.?m|o['’]clock|to |[-–] ?\\d))|(?<![\\p{L}\\p{N}$€£])(?<nth>\\d{1,3})(?<th>st|nd|rd|th)(?!\\p{L})|(?<!\\p{L})(?<worded>${WORDTH})(?= (?:birthday|b-?day|anniversary))|(?<![\\p{L}\\p{N}])(?<old>\\d{1,3}|${WORD})(?= (?:years? old|today|a[ñn]os|anos|ans|jahre)(?!\\p{L}))|(?<!\\p{L})(?<tells>cumple|wird|compie) (?<other>\\d{1,3})(?![\\p{N}.:]|\\p{L})(?! (?:a[ñn]os|anos))`, 'giu')
/** How old a page says somebody is: { o, text, as(n) } the words that say it, and the same for another age. Null when it says none, or two. */
export function ageOn(page) {
  const found = texts(page).filter(({ o }) => !isReply(o)).flatMap(({ o, text }) => {
    const taken = [...daysIn(text), ...timesIn(text)].map((one) => [one.index, one.index + one.text.length])
    return [...text.matchAll(AGES)].filter(({ index }) => !taken.some(([from, to]) => index >= from && index < to)).map(({ 0: whole, groups: { lead, n, nth, worded, old, other } }) => {
      const digits = n ?? old ?? other, is = nth ? Number(nth) : worded ? NTH.indexOf(worded.toLowerCase()) : COUNT.includes(digits.toLowerCase()) ? COUNT.indexOf(digits.toLowerCase()) : Number(digits)
      const like = (word, was) => (/^\p{Lu}/u.test(was) ? word.replace(/^./u, (letter) => letter.toUpperCase()) : word)
      const as = (next) => (nth ? `${next}${ending(next)}` : worded ? (NTH[next] ? like(NTH[next], worded) : `${next}${ending(next)}`) : `${lead || other ? `${whole.slice(0, whole.length - digits.length)}` : ''}${/^\d/.test(digits) || !COUNT[next] ? next : like(COUNT[next], digits)}`)
      return { o, text: whole, is, as }
    })
  })
  return found.length && found.every(({ is, text }) => is === found[0].is && text === found[0].text) ? found[0] : null
}
const OLD = new RegExp(`^(?<who>he|she|they|(?:(?:the|our|my|his|her) )?[\\p{L}'’-]+?(?: \\p{L}+)??)(?:['’](?:s|re))?(?: (?:is|are|was|will be|turns?|turned|gets?|just))*(?: (?:now|actually|really|only|already|going to be|turning))*(?: (?:his|her|their))? (?:(?<n>\\d{1,3}|${WORD})(?: years? old)?|(?<nth>\\d{1,3}(?:st|nd|rd|th)|${WORDTH})(?: birthday| b-?day)?)(?: (?:now|this year|this time|today|on the day))*$`, 'iu')
const WHO = /^(?:he|she|they|(?:the|our|my|his|her) (?:birthday (?:boy|girl|child|kid)|boy|girl|kid|child|son|daughter|baby|twins|mom|mum|dad|mother|father|grandma|grandpa|husband|wife|friend|nephew|niece|brother|sister))$/iu
/** "He is turning 6", "it's her 6th birthday", "Leo will be 6": { from, to } the words of the page and what they are now. Null when it is said of anything else. */
export function ageSaid(clean, page) {
  const match = OLD.exec(clean.replace(/^it['’]?s (?=(?:his|her|their|\p{L}+['’]?s) )/iu, 'he is ').replace(/^(?:make|change) it (?:to )?(?:(?:his|her|their) )?(?=(?:\d{1,3}(?:st|nd|rd|th)|\p{L}+(?:th|first|second|third))(?: birthday)?$)/iu, 'he is ').replace(/^he is \p{L}+['’]?s (?=\d|\p{L}+ (?:birthday|b-?day))/iu, (all) => (/^he is (?:his|her)/i.test(all) ? all : 'he is ')))
  if (!match || !page) return null
  const { who, n, nth } = match.groups, said = String(n ?? nth).toLowerCase().replace(/(?<=\d)(?:st|nd|rd|th)$/, ''), next = COUNT.includes(said) ? COUNT.indexOf(said) : NTH.includes(said) ? NTH.indexOf(said) : Number(said)
  // (a name is somebody the page is about; "the party is 6" is no age)
  if (!(next > 0 && next < 121) || !WHO.test(who) && !texts(page).some(({ o, text }) => /^(?:name|first|second|title|what|to)$/i.test(o.partName ?? '') && wordAt(text, who) >= 0)) return null
  const age = ageOn(page)
  return age ? { from: age.text, to: age.as(next), word: true } : null
}

// ---- a price, or how much is off ---------------------------------------------------------------------------------------------
const MONEY = '(?:[$€£] ?\\d[\\d,]*(?:\\.\\d{1,2})?|\\d[\\d,]*(?:[.,]\\d{1,2})? ?€|\\d[\\d,]*(?:\\.\\d{1,2})? (?:pounds|euros?|dollars|quid)(?!\\p{L})|\\d{1,3}p(?!\\p{L})|\\d{1,3} ?(?:%|percent))'
const kindOfSum = (sum) => (/%|percent/i.test(sum) ? '%' : 'money')
const sumsOf = (text) => [...String(text).matchAll(new RegExp(`(?<![\\p{L}\\p{N}.,])${MONEY}(?![\\p{L}\\p{N}])`, 'giu'))].map(({ 0: sum, index }) => ({ text: sum, index }))
const SUM = new RegExp(`^(?:(?:make|change|set|put|raise|lower|drop) )?(?:(?<what>.+?)(?:['’]s)?(?: price)?(?: (?:is|are|costs?|to|at|for|now|should be|will be))* )?(?<sum>${MONEY})(?<off> off)?(?: (?:now|instead|each|a piece|an? (?:hour|class|lesson|session|person|head|car|team|ticket|child|kid|adult|day|night|week|month|slice|cup|bag|jar|box|dozen)|per \\p{L}+|pp))*$`, 'iu')
/** "Make it 30% off", "cookies are $3 now": { from, to } where the page says one such sum, or one behind the words they name; { add } what stands nowhere on it yet. */
export function sumSaid(clean, page) {
  const match = page && SUM.exec(clean)
  if (!match) return null
  const { what, sum, off } = match.groups, thing = String(what ?? '').replace(/^(?:the|our|my) (?=\S)/iu, ''), its = !thing || /^(?:it|its|that|this|they|discount|sale|offer|price|ticket price|entry|admission)$/iu.test(thing)
  const all = texts(page).filter(({ o }) => !/^(?:dish|price) \d+$/i.test(o.partName ?? '')).flatMap(({ o, text }) => sumsOf(text).filter((one) => kindOfSum(one.text) === kindOfSum(sum)).map((one) => ({ ...one, o, all: text })))
  // ("20% should be 25%")
  const named = new RegExp(`^${MONEY}$`, 'iu').test(thing) && all.filter((one) => same(one.text) === same(thing))
  if (named) return named.length ? { from: named[0].text, to: sum, word: true } : null
  if (its) {
    if (!all.length) return off && kindOfSum(sum) === '%' ? { add: `${sum} off` } : null
    return all.every((one) => one.text === all[0].text) ? { from: all[0].text, to: sum, word: true } : null
  }
  // (the first sum after what it is for, with no other sentence between)
  const near = all.filter((one) => { const at = wordAt(one.all, thing); return at >= 0 && at < one.index && !/[.;\n]|[$€£%]/.test(one.all.slice(at, one.index)) })
  // ("all plants are 30% off", where it says "20% off all plants")
  const only = all.length === 1 && kindOfSum(sum) === '%' && wordAt(all[0].all.replace(/\s+/g, ' '), thing) > 0 ? all[0] : null
  if (!near.length && only) return { from: only.text, to: sum, word: true }
  if (near.length !== 1) return null
  const [one] = near, from = one.all.slice(wordAt(one.all, thing), one.index + one.text.length)
  return alone(from, 'u').test(one.all) ? { from, to: from.slice(0, from.length - one.text.length) + sum, word: true } : null
}

// ---- the code of an address ------------------------------------------------------------------------------------------------
const CODES = [/(?<![\p{L}\d])[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}(?![\p{L}\d])/iu, /(?<=\p{L},? )\d{5}(?:-\d{4})?(?![\p{L}\d])/u]
const CODE = /^(?:(?:change|set|make|update|fix|correct) )?(?:the |our )?(?:new |right |correct )?(?:post ?code|zip(?: ?code)?)(?: (?:is|to|should be|for it is))?(?: now)? (?<to>[A-Z\d]{2,5}(?:[ -]?[A-Z\d]{3,4})?)$/iu
/** "The postcode is LS1 5AB": { from, to } the one code of an address on the page. */
export function codeSaid(clean, page) {
  const to = CODE.exec(clean)?.groups.to, kind = to && CODES.find((code) => code.test(`x ${to}`))
  const found = kind ? [...new Set(texts(page).map(({ text }) => kind.exec(text)?.[0]).filter(Boolean))] : []
  return found.length === 1 ? { from: found[0], to: to.toUpperCase(), word: true } : null
}
/** The reason behind another word for one on the page is not printed: "flowers because we have no plants" → "flowers". */
export const noReason = (words) => words.replace(/,? (?:because|so (?:that )?(?:i|we|you|they|he|she|people|everyone|guests)) .+$/iu, '')
