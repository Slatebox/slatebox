// How describe({ q }) finds methods from a person's words, best first. The same file twice: web/app/server/actions/
// describe-find.mjs and packages/slatebox-mcp/src/describe-find.js, byte for byte (scripts/describe-words.test.mjs).
//
// Until 2026-12-21 a method matched when any word was found anywhere inside its text, in alphabetical order, so "make a
// poster" found every method with an "a" in it and answered account.get. Now: whole words (slide finds slides and
// sharing finds share), the small words left out, a rare word counts for more than a common one, and a method's name
// and its `words` (find-words.mjs) for more than its summary. A word no method has is tried as the start or a part of one,
// so a half-typed "mermai" still finds Mermaid.

const SMALL = new Set(('a about all am an and any are as at be been but by can could did do does for from get give had has have here how i if in into is it its just let like ' +
  'make me my need new no not of off on one or our out over please put should show so some someone something that the their them then there these they thing this to two up us use ' +
  'using want was way we what when where which who will with would you your slate slates slatebox').split(' '))

// slides, slide -> slid; sharing, shared, share -> shar; boxes -> box
const stem = (word) => {
  if (word === 'canvas') return word // not Canva
  let w = word
  if (w.length > 3 && /[^s]s$/.test(w)) w = w.slice(0, -1)
  if (w.length > 5 && w.endsWith('our')) w = `${w.slice(0, -3)}or` // the British spelling finds the US one
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2)
  if (w.length > 3 && /[ey]$/.test(w)) w = w.slice(0, -1)
  if (w.length > 3 && /([bdglmnprt])\1$/.test(w)) w = w.slice(0, -1)
  return w
}
const split = (text) => String(text ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
// PowerPoint is powerpoint and power point; setAudience is set audience
const stems = (text) => new Set([...split(text), ...split(String(text ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2'))].map(stem))

// What each part of a method counts for: its name and the words people use for it, then its title, then the rest.
const FIELDS = [
  [5, (m) => m.name],
  [5, (m) => m.words],
  [4, (m) => m.title],
  [2, (m) => m.tool?.description],
  [1, (m) => m.summary],
]
const PART = 0.3

const read = new WeakMap()
function readAll(methods) {
  if (!read.has(methods)) read.set(methods, methods.map((method) => ({ method, fields: FIELDS.map(([weight, of]) => [weight, stems(of(method))]) })))
  return read.get(methods)
}

/** The words of a request that say something: the small ones are left out, unless there are no others. */
export function askedWords(q) {
  const all = split(q)
  const said = all.filter((word) => !SMALL.has(word))
  return [...new Set((said.length ? said : all).map(stem))]
}

// Who can open a slate is changed by a person, in its Share dialog: no method makes a slate public, lists who has access or
// changes one person's (scripts/agent-coverage.table.mjs names the gap). describe says so beside the methods it found, and
// only when a request is clearly about this slate's own access: it, this, my slate, board or link, with a word of access.
// The methods and their order are the ordinary ones. A request not recognized here loses the sentence and nothing else.
export const ACCESS_NEXT = 'Who can open a slate: a person changes this in the slate\'s Share dialog. No method makes a slate public, takes a public one back to private, lists who has access, or changes or removes one person, so give its owner the slate\'s link and say so. ' +
  'Methods change its unlisted link only: slates.issueInvite turns it on and slates.revokeInvite turns it off, and people added by name keep their access. ' +
  'For a page, a picture or the presentation of it that anyone can open without an account, links.share makes a link of its own, once the person agrees. ' +
  'A slate in a shared project also opens for the project\'s people: projects.access lists them and projects.share changes them.'

// A request is read in two steps. First its nouns become one capital letter each (the rest is lower case): the slate at hand
// S, a diagram or threat model D, its link L, "it" or "this" I, people P, everyone or nobody N, the public or the web W,
// a search engine G, an address E. Then short patterns are read on that. Patterns with every noun written out took several
// times as long to prepare, whatever was asked (scripts/describe-words.test.mjs keeps them short).
const GROUP = '(?:teams?|teammates?|coworkers?|colleagues?|class|students?|clients?|customers?|contractors?|boss|manager|company|organi[sz]ation|department|group|staff|family|friends?|guests?|partners?|investors?|parents?|sister|brother|wife|husband|mom|dad)'
const BETWEEN = '(?:(?!(?:on|of|in|from|for|to|with|at|and|or|is|are|about|a|an|this|that|these|my|our|the|can|see|open)\\b)[a-z0-9_-]+ )'
const END = "(?![a-z0-9_-]|'(?!s\\b))"
const NOUNS = [
  [/(?<!\S)[^\s@]+@[^\s@]+\.\w+/g, 'E'],
  [new RegExp(`(?<![\\w'-])(?:this|that|these|my|our|the) ${BETWEEN}{0,3}(?:slates?|(?:white)?boards?|canvas)${END}`, 'g'), 'S'],
  [new RegExp(`(?<![\\w'-])(?:this|that|these|my|our|the) ${BETWEEN}{0,3}(?:diagrams?|threat model)${END}`, 'g'), 'D'],
  [new RegExp(`(?<![\\w'-])(?:this|that|my|our|the) (?:share |sharing |old |invite |public )?link${END}`, 'g'), 'L'],
  [/\bthe (?:public|world|web|internet)\b/g, 'W'],
  [/\b(?:search engines?|google search|(?:google|bing)(?= (?:to|from|find|see|index)|$))/g, 'G'],
  [/\b(?:(?:any|every|no|some)[ -]?(?:one|body)|strangers|others|outsiders)\b/g, 'N'],
  [new RegExp(`\\b(?:people|guests|teammates|colleagues|coworkers|(?:my|our|the|their|other) (?:(?!(?:to|my|our|the)\\b)[a-z0-9_-]+ ){0,2}?${GROUP})\\b`, 'g'), 'P'],
  // "it" and "this" alone, never the "this" of "this visio file"
  [/\b(?:it|this|that)(?= (?:to|into|from|with|by|on|in|as|at|for|now|again|so|and|or|please|public|publicly|private|unlisted|confidential|visible|viewable|editable|accessible|view|read|invite|be|being|made|back|only|open|shared|up|down|off|too|here|yet|still|anymore|without|unless|until|if|when|is|hidden|right|online|but|stays?)\b| ,|$)/g, 'I'],
]
const T = "[SDL](?!')"
const X = "[SDLI](?!')"
const SEE = '(?:sees?|views?|opens?|reads?|edits?|changes?|access|finds?|touch|look at|get into|get to|seeing|viewing|opening|reading|editing|changing|accessing|finding|touching|looking at|getting into)'
const ACCESS = '(?:access|permissions?|rights|sharing|share settings|visibility|privacy)(?: settings?)?'
// One person by name: any word but these. An agent, an app or a thing on the slate is no person. After "let", "allow" and
// "give" a name may be typed small; elsewhere it has its capital ("I need time to read this board").
const NO_NAME = new Set(('a an the this that these those my our your his her their it its me us you i we each every all both agent agents bot bots app apps recipe recipes slatebox slack zoom github gitlab ' +
  'linear jira notion figma canva google teams claude chatgpt codex cursor gemini copilot user users customer customers data note notes box boxes arrow arrows line lines link links click clicks button buttons text timer').split(' '))
const WHO = "(?:(?:all )?[PN]|E|him|her|them|([a-z][a-z'-]*)(?: and ([a-z][a-z'-]*))?)"
const STATE = '(?:(?:to|be|being|as|back|from|a|not|made|set|still|now|currently|already|really|completely|both|or|public|private) ){0,5}?' +
  '(?:public|private|unlisted|confidential|(?:view|read|invite)[ -]only|(?:visible|open|hidden|accessible|limited|restricted) (?:only |just )?(?:to|from|for|on) (?:only |just )?(?:me|[PNWG])|(?:viewable|editable) by [PNW])' +
  '(?= (?:to|for|again|so|and|or|please|here|now|yet|instead|until|but|on|with|by|from|if|unless|when|then|right|only|outside|except|without|who)\\b| ,|$)' // not "a public api"
// What a slate says, all of it. A box on a diagram ("the bucket", "the admin page") is drawn there, and "public" is said of it.
const CONTENT = '(?:data|information|info|contents?|notes|details|everything)'
const OPENED = '(?:seen|viewed|opened|read|edited|accessed|found)'
const OF_IT_OR_SLATE = [
  `\\bwho(?:ever)?(?: else| all)? (?:can|could|may|gets to|is able to|should be able to|is allowed to|has permission to)(?: still| also| currently| now)? (?:${SEE}|comment on) (?:${X}|(?:[\\w-]+ ){0,4}?${CONTENT} on S)`,
  `(?<!\\b(?:ask|tell|remind|invite|show|teach|help|send|for|when|once|until|after|before|how do|how did|how would) )[PNWG](?: with L)?(?: (?:but|except) \\w+)? (?:(?!(?:how|where|what|why|which|and|then|but)\\b)[\\w'-]+ ){0,5}?${SEE} ${X}(?! (?:as|in|on|from)\\b)`,
  `\\bonly (?:[\\w-]+ ){1,5}?(?:can|could|should|may|to) ${SEE} ${X}|\\bonly (?:i|me|[PNE])(?: and (?:i|me|[PN]))? (?:can|should|may) have ${X}`,
  `\\b(?:can|could|does|did|will|should) (?:(?!(?:you|i|we|me|us|the|let|slatebox|agents?)\\b)[\\w-]+ ){1,5}?(?:see|view|find) ${X}`,
  `\\b(?:make|made|making|keep|keeping|set|turn|switch|change|leave|want|need|is|are|was|be|should|can|could|will) ${X} ${STATE}`,
  `(?<!\\b(?:on|in|inside) )${X} (?:is|was|became|went|should|must|needs|stays?|remains?) ${STATE}`,
  `\\b(?:make|turn|change|switch) I (?:into |to )?an? (?:public|private|unlisted|confidential) (?:slate|(?:white)?board|canvas)(?= ,|$| again| so| for)`,
  `\\b(?:is|are|keep) (?:[\\w-]+ ){0,3}?${CONTENT} (?:on S ${STATE}|visible to [PNW] on S)`,
  `\\b${ACCESS} (?:to|on|for|of) ${X}|\\b${ACCESS} from [SL](?!')|\\b[SD]'s ${ACCESS}(?= ,|$| for| to)`,
  `\\bhide ${X} from [PNWG]`,
  `\\bwho (?:[\\w']+ ){0,3}(?:(?:shared?|invited?) ${X} with|invited? to ${X}|${X} (?:been )?shared with)|\\b(?:is|are|was) (?:still )?${X} (?:still |already |currently )?shared(?= ,|$| with [PNW])|\\bshare ${X} publicly`,
  `\\bhow (?:private|public) is ${X}|\\bhow secure is [SL](?!')|\\b(?:limit|restrict|control|choose|decide|change) who (?:sees|views|opens|edits|reads|changes) ${X}|\\bwhat can [PN] with L do\\b`,
  `\\b(?:unpublish|unshare|stop sharing) ${X}`,
  `\\b(?:open|close) ${X} (?:up |off )?to [PNW]\\b`,
  `\\b(?:keep|lock|block|ban) (?:[PNWG]|E) (?:out of|off|from) ${X}|\\brestrict ${X} to [PN]|\\b(?:kick|boot|ban|uninvite) [\\w-]+ (?:out of|off of|off|from) ${X}|\\b(?:remove|take|drop) E (?:out of|off of|off|from) ${T}`,
  `\\b(?:hide|secure|publish|lock|lock down) ${T}(?: down)?(?= ,|$| so\\b)|\\bis ${T} locked|\\block I down(?= ,|$| so\\b| for [PN])`,
  `\\b(?:publish|put) ${T} (?:to|on|onto) W|\\b(?:publish|put) ${X} online|\\btake ${X} (?:off|down from) W`,
  // a person by name: only of the slate or its link, since "it" may be anything
  `\\b(?:let|letting|allow|allowing) (?:only |just )?${WHO} (?:to )?(?:only |just )?${SEE} ${T}|\\b(?:want|need) ${WHO} to (?:be able to |only |just ){0,2}${SEE} ${T}|\\b(?:stop|prevent|block) ${WHO} (?:from )?${SEE} ${T}`,
  `\\bgive ${WHO} (?:full |only |just )?(?:edit|editing|view|viewing|comment|commenting|read)(?:[ -]only)? (?:to|on|for) ${T}`,
  `\\b(?:change|make|switch|move|turn) [\\w-]+ (?:to |into )?(?:an? )?(?:viewer|editor)s? (?:on|of|for) ${T}|\\bas an? (?:viewer|editor) (?:on|of|for) ${T}|\\bturn (?:off|on) (?:editing|viewing|commenting) for [PN]|\\b[PN] on S who can ${SEE}`,
  `\\b${T} (?:to )?(?:be |been |being |is |gets? )?${OPENED} by ${WHO}`,
  `\\b(?:remove|take|get|throw|kick) (?:N|him|her|all (?:of )?(?:the )?(?:viewers|editors|collaborators|members)|an? (?:person|viewer|editor|collaborator|member)) (?:out of|off of|off|from) [SL](?!')`,
  `\\b(?:who are|list|show(?: me)?|see) (?:all )?(?:the )?(?:viewers|editors|collaborators) (?:on|of|for|in) ${T}(?= ,|$)`,
].join('|')
const OF_IT = new RegExp(OF_IT_OR_SLATE, 'g')
// "let guests comment but not edit": people, and what they may do, with nothing else named
const MAY = '(?:see|view|read|look|open|comment|edit|change|share|copy|download)'
const MAY_NOT = new RegExp(`\\b(?:let|allow|should|can|want) (?:only |just )?[PN] (?:to |can )?(?:only |just )?${MAY}(?: at)?(?: I)?(?: ,)? (?:but|and) not (?:to )?${MAY}(?: I)?$`)
// Said whole, with nothing else named: "change the permissions", "remove Sam's access", "who has access".
const OF_NOTHING_ELSE = new RegExp(`^(?:please |can you |could you |how do i |how can i |i want to )?(?:${[
  `(?:change|remove|revoke|take away|turn (?:off|on)|check|see|show(?: me)?|list|edit|update|stop|restrict|limit|end|manage|review) (?:(?:the|his|her|their|all|public|guest|link|edit|editing|view|viewing|[\\w-]+'s) ){0,3}${ACCESS}(?: (?:for|from) (?:[PN]|E)(?: outside P| except me)?)?`,
  '(?:give|allow) (?:[PN]|E) (?:(?:view|viewing|edit|editing|comment|full|read)[ -](?:only )?)?access',
  'who (?:else )?has (?:view|viewing|edit|editing|comment|full)(?:[ -]only)? (?:access|rights|permissions?)(?: here| to I)?',
  `turn (?:public access|${ACCESS}) off`,
  '(?:(?:list|show(?: me)?|see|tell me) )?(?:who|who else|[PN])(?: who| I)?(?: still| currently| already)? has access',
  `(?:(?:restrict|change|limit|control|choose|see|check|show(?: me)?) )?who (?:else )?can ${SEE}`,
  '(?:change|switch|make|move|demote|promote|downgrade|turn) (?!an? |the |my |me )[\\w-]+ (?:from |to |into )?(?:an? )?(?:editor|viewer)(?: to (?:an? )?(?:editor|viewer))?',
].join('|')})$`)
const OF_ANOTHER = /\b(?:agent|app|bot|room|course|class|project|folder|drive|file|recipe|tool|token|integration|library|site)s?'/
// One person, by address or as the name a slate is hidden from. "Remove Sam from this slate" isn't here: said of a box ("remove
// Redis from this slate") it reads the same, and that is the commonest edit there is.
const ONE_PERSON = /\b(?:[Rr]emove [^\s@]+@[^\s@]+ from|[Hh]ide(?= [^@]* from (?:[A-Z][a-z]+|[^\s@]+@[^\s@]+)$)) (?:this|that|my|our|the) (?:slates?|(?:white)?boards?|canvas|diagrams?|threat model)\b/
// "add a note saying who can see this", "start a timer and make it visible to everyone": it is the note's words, or the timer
const MAKING = /\b(?:draw|diagram|sketch|add|create|write|build|design|explain|say|saying|says|called|titled)\b.*(?<!(?:\band|\bthen|\bbut|,) )$/
const ANOTHER_THING = new RegExp(`\\b(?:an?|the|my|our|your|another|some) (?!(?:[\\w-]+ ){0,2}?(?:slates?|(?:white)?boards?|canvas|diagrams?|threat model|${GROUP}|flow ?chart|mind map|org chart|link|way)\\b)\\w`)
const HARD_TO_SEE = /\b(?:bigger|larger|small|smaller|tiny|darker|lighter|brighter|faint|blurry|zoom|font|contrast|legible|readable)\b/

// The request with its nouns marked, and its marks set apart.
function marked(q) {
  let said = ` ${String(q ?? '').slice(0, 400).replace(/\u2019/g, "'").toLowerCase()} `.replace(NOUNS[0][0], NOUNS[0][1])
    .replace(/\bwho's\b/g, 'who is').replace(/[.,;:!?()"]+/g, ' , ').replace(/\s+/g, ' ').replace(/(?: ,)* $/, '').trim()
    // what something is for says nothing of access ("add a title so everyone can see it"), but "make it so only we can" does
    .replace(/(?<!\b(?:make|set) (?:it|this)| (?:slate|board|whiteboard|canvas|diagram)(?= so (?:that )?(?:only|nobody|no one)\b)) so (?:that )?(?!that\b)[^,]*/g, '')
  for (const [noun, letter] of NOUNS.slice(1)) said = said.replace(noun, letter)
  return said
}

/** Whether a request is clearly about who can open the slate at hand. */
export function aboutThisSlatesAccess(q) {
  const said = marked(q)
  const asked = String(q ?? '').trim()
  if ((OF_NOTHING_ELSE.test(said) && !OF_ANOTHER.test(said)) || MAY_NOT.test(said) || ONE_PERSON.test(asked)) return true
  for (const match of said.matchAll(OF_IT)) {
    const before = said.slice(0, match.index)
    const small = /^(?:let|allow|give)/.test(match[0])
    const noName = (name) => NO_NAME.has(name) || !(small || asked.includes(name[0].toUpperCase() + name.slice(1)))
    if (match.slice(1).filter(Boolean).some(noName) || MAKING.test(before)) continue
    if (/[SDL]/.test(match[0]) || (!ANOTHER_THING.test(before) && !HARD_TO_SEE.test(said))) return true
  }
  return false
}
/** What to say beside the methods found: whose step it is when a request is about who can open this slate. */
export const nextFor = (q) => (aboutThisSlatesAccess(q) ? ACCESS_NEXT : null)
// security.set writes what a threat model says of its notes and lines. It never changes who sees or opens anything.
const SEE_OR_OPEN = /\b(?:who|whoever|anyone|everyone|nobody|allowed|locked?|see|sees|seeing|seen|view|views|viewing|open|opens|opening|read|reads|reading|access|visible|visibility|shared?|sharing|hide|hidden|private|public|unlisted|permissions?)\b/i

// Deleting the slate is no answer to a request about its people ("remove everyone from this board"): slates.delete comes first
// only when the slate is what goes.
const SLATE_GOES = /\b(?:delete|remove|trash|bin|discard|scrap|toss|erase|destroy|throw(?: away| out)?|get rid of) (?:(?!(?:from|off|out|on|in|of|and|access|[PN](?!'))\b)[\w'-]+ ){0,5}?(?:[SD]|slates?|boards?|whiteboards?|canvas|diagrams?)(?!'| (?:access|permissions?|rights|sharing)\b)/
const PEOPLE_OR_ACCESS = /\b(?:from|off|out of) [SDLI]\b|\b[PNE]\b|\b(?:access|permissions?|rights|sharing|private|public|unlisted|viewer|editor)\b/
const deletesOnly = (q) => { const said = marked(q); return SLATE_GOES.test(said) || !PEOPLE_OR_ACCESS.test(said) }

/** The methods of a list (every one, or an area's) that a request finds, best first, then by name. */
export function findMethods(methods, q) {
  const rows = readAll(methods)
  const words = askedWords(q)
  const score = new Map()
  for (const word of words) {
    const whole = (tokens) => (tokens.has(word) ? 1 : 0)
    const part = (tokens) => (word.length > 2 && [...tokens].some((token) => token.startsWith(word) || (word.length > 4 && token.includes(word))) ? PART : 0)
    for (const fit of [whole, part]) {
      const hits = []
      for (const { method, fields } of rows) {
        const best = Math.max(...fields.map(([weight, tokens]) => weight * fit(tokens)))
        if (best > 0) hits.push([method, best])
      }
      if (!hits.length) continue
      const rare = Math.log(1 + rows.length / hits.length)
      for (const [method, best] of hits) score.set(method, (score.get(method) ?? 0) + best * rare)
      break
    }
  }
  // Asked by its title, a method comes first. On a tie the nearest does: a method whose words hold three of the request's
  // in a row ("what can I import"), or by how much of its title was said ("library" is Library before Comment on a
  // library item).
  const asked = split(q)
  const plain = asked.join(' ')
  const runs = asked.slice(2).map((_, i) => ` ${asked.slice(i, i + 3).join(' ')} `)
  const titled = (method) => (split(method.title).join(' ') === plain ? 1 : 0)
  const near = (method) => {
    const people = ` ${split(method.words).join(' ')} `
    if (runs.some((run) => people.includes(run))) return 1
    const title = askedWords(method.title)
    return title.filter((word) => words.includes(word)).length / (title.length || 1)
  }
  for (const { method } of rows) if (titled(method) && !score.has(method)) score.set(method, 0)
  const found = [...score.entries()]
    .map(([method, points]) => ({ method, points, titled: titled(method), near: near(method) }))
    .sort((a, b) => b.titled - a.titled || b.points - a.points || b.near - a.near || a.method.name.localeCompare(b.method.name))
    .map(({ method }) => method)
  // the first method that may answer it goes to the front; the others keep their order, and none is taken out
  const wrong = ({ name }) => (name === 'security.set' && (SEE_OR_OPEN.test(q) || aboutThisSlatesAccess(q))) || (name === 'slates.delete' && !deletesOnly(q))
  if (!found.length || !wrong(found[0])) return found
  const best = found.findIndex((method) => !wrong(method))
  return best > 0 ? [found[best], ...found.slice(0, best), ...found.slice(best + 1)] : found.filter(({ name }) => name !== 'security.set')
}
