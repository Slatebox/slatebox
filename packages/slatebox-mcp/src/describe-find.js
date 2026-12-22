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
  'Methods change its unlisted link only: slates.issueInvite turns it on and slates.revokeInvite turns it off, and people added by name keep their access.'

const NOT_NEXT = '(?:on|of|in|from|for|to|with|at|and|or|is|are|about)'
const SLATE = '(?:slates?|(?:white)?boards?|canvas|diagrams?|threat model)'
const THIS_SLATE = `(?:(?:this|that|these|my|our|the) (?:(?!${NOT_NEXT}\\b)[\\w-]+ ){0,3}?${SLATE}|(?:this|that|my|our|the) (?:share |sharing |old |invite )?link)(?![\\w'-])`
// "it" and "this" alone, never the "this" of "this visio file"
const IT = '(?:it|this|that)(?= (?:to|from|with|by|on|in|as|at|for|now|again|so|and|or|please|public|publicly|private|unlisted|confidential|visible|view|read|invite|be|being|made|back|only|open|shared|up|off|too|here|yet|still|anymore|without|unless|until|if|when|is|hidden|right|online)\\b| ,|$)'
const GROUP = '(?:teams?|teammates?|coworkers?|colleagues?|class|students?|clients?|customers?|boss|manager|company|organi[sz]ation|department|group|staff|family|friends?|guests?|partners?|investors?|parents?|public|world|web|internet)'
const PEOPLE = `(?:(?:any|every|no|some)[ -]?(?:one|body)|people|strangers|others|outsiders|guests|teammates|colleagues|coworkers|(?:my|our|the|their|other) (?:[\\w-]+ ){0,2}?${GROUP})`
const SEE = '(?:sees?|views?|opens?|reads?|edits?|changes?|access|finds?|touch|look at|get into|get to|seeing|viewing|opening|reading|editing|changing|accessing|finding|touching|looking at|getting into)'
const ACCESS = '(?:access|permissions?|rights|sharing|visibility|privacy)(?: settings?)?'
const STATE = '(?:(?:to|be|being|as|back|from|a|not|made|set|still|now|currently|already|really|completely|both|or|public|private) ){0,5}?' +
  `(?:public|private|unlisted|confidential|(?:view|read|invite)[ -]only|(?:visible|open|hidden|accessible|limited|restricted) (?:to|from|for|on) (?:only |just )?(?:me|${PEOPLE}))` +
  '(?= (?:to|for|again|so|and|or|please|here|now|yet|instead|until|but|on|with|by|from|if|unless|when|then|right|only)\\b| ,|$)' // not "a public api"
// What a slate says, all of it. A box on a diagram ("the bucket", "the admin page") is drawn there, and "public" is said of it.
const CONTENT = '(?:data|information|info|contents?|notes|details|everything)'
const ON_THIS_SLATE = `on (?:(?:this|my|our|the) (?:(?!${NOT_NEXT}\\b)[\\w-]+ ){0,2}?(?:slate|(?:white)?board|canvas))(?![\\w'-])`
const accessOf = (it) => new RegExp([
  `\\bwho(?:ever)?(?: else| all)? (?:can|could|may|gets to|is able to|should be able to|is allowed to|has permission to)(?: still| also| currently| now)? ${SEE} (?:${it}|(?:[\\w-]+ ){0,4}?${CONTENT} ${ON_THIS_SLATE})`,
  `(?<!\\b(?:ask|tell|remind|invite|show|teach|help|send|for|when|once|until|after|before|how do|how did|how would) )\\b${PEOPLE} (?:(?!(?:how|where|what|why|which|and|then|but)\\b)[\\w'-]+ ){0,5}?${SEE} ${it}(?! (?:as|in|on|from)\\b)`,
  `\\bonly (?:[\\w-]+ ){1,5}?(?:can|could|should|may|to) ${SEE} ${it}`,
  `\\b(?:can|could|does|did|will|should) (?:(?!(?:you|i|we|me|us|the|let|slatebox|agents?)\\b)[\\w-]+ ){1,3}?(?:see|view|find) ${it}`,
  `\\b(?:make|making|keep|keeping|set|turn|switch|change|leave|want|need|is|are|was|be|should|can|could|will) ${it} ${STATE}`,
  `(?<!\\b(?:on|in|inside) )${it} (?:is|was|became|went|should|must|needs) ${STATE}`,
  `\\b(?:is|are|keep) (?:[\\w-]+ ){0,3}?${CONTENT} (?:${ON_THIS_SLATE} ${STATE}|visible to ${PEOPLE} ${ON_THIS_SLATE})`,
  `\\b${ACCESS} (?:to|on|for|of) ${it}|\\b(?:this|my|our|the) ${SLATE}'s ${ACCESS}(?= ,|$| for| to)`,
  `\\bhide ${it} from ${PEOPLE}`,
  `\\bwho (?:[\\w']+ ){0,3}(?:shared? ${it} with|${it} (?:been )?shared with)|\\bshare ${it} publicly`,
  `\\b(?:unpublish|unshare|stop sharing) ${it}`,
  `\\bopen ${it} (?:up )?to ${PEOPLE}\\b`,
  `\\b(?:keep|lock|block|ban) ${PEOPLE} (?:out of|off|from) ${it}|\\brestrict ${it} to ${PEOPLE}|\\b(?:kick|boot|uninvite) [\\w-]+ (?:out of|off of|off|from) ${it}`,
  `\\b(?:hide|secure|publish|lock|lock down) ${THIS_SLATE}(?: down)?(?= ,|$| so\\b)|\\bis ${THIS_SLATE} locked`,
].join('|'))
const OF_THIS_SLATE = accessOf(THIS_SLATE)
const OF_IT = accessOf(IT)
// Said whole, with nothing else named: "change the permissions", "remove Sam's access", "who has access".
const OF_NOTHING_ELSE = new RegExp(`^(?:please |can you |could you |how do i |how can i |i want to )?(?:${[
  `(?:change|remove|revoke|take away|turn (?:off|on)|check|see|show(?: me)?|list|edit|update|stop|restrict|limit|end|manage|review) (?:(?:the|his|her|their|all|public|guest|link|edit|editing|view|viewing|(?!(?:agent|app|bot|room|course|class|project|folder|drive|file|recipe|tool|token|integration|library|site)s?')[\\w-]+'s) ){0,3}${ACCESS}`,
  `turn (?:public access|${ACCESS}) off`,
  '(?:(?:list|show(?: me)?|see|tell me) )?(?:who|who else|everyone|everybody|people|anyone)(?: who| that)?(?: still| currently| already)? has access',
  `(?:(?:restrict|change|limit|control|choose|see|check|show(?: me)?) )?who (?:else )?can ${SEE}`,
  '(?:change|switch|make|move|demote|promote|turn) (?!an? |the |my |me )[\\w-]+ (?:from |to |into )?(?:an? )?(?:editor|viewer)(?: to (?:an? )?(?:editor|viewer))?',
].join('|')})$`)
// One person, by address or as the name a slate is hidden from. "Remove Sam from this slate" isn't here: said of a box ("remove
// Redis from this slate") it reads the same, and that is the commonest edit there is.
const ONE_PERSON = new RegExp(`\\b(?:[Rr]emove \\S+@\\S+ from|[Hh]ide(?= [^@]* from (?:[A-Z][a-z]+|\\S+@\\S+)$)) (?:this|that|my|our|the) ${SLATE}\\b`)
// "add a note saying who can see this", "start a timer and make it visible to everyone": it is the note's words, or the timer
const MAKING = /\b(?:draw|diagram|sketch|add|create|write|build|design|explain|say|saying|says|called|titled)\b.*(?<!(?:\band|\bthen|\bbut|,) )$/
const ANOTHER_THING = new RegExp(`\\b(?:an?|the|my|our|your|another|some) (?!(?:[\\w-]+ ){0,2}?(?:${SLATE}|${GROUP}|flow ?chart|mind map|org chart|link|way)\\b)\\w`)
const HARD_TO_SEE = /\b(?:bigger|larger|small|smaller|tiny|darker|lighter|brighter|faint|blurry|zoom|font|contrast|legible|readable)\b/

/** Whether a request is clearly about who can open the slate at hand. */
export function aboutThisSlatesAccess(q) {
  const asked = String(q ?? '').replace(/\u2019/g, "'").trim()
  // what something is for says nothing of access ("add a title so everyone can see it"), but "make it so only we can" does
  const said = ` ${asked.toLowerCase()} `.replace(/\bwho's\b/g, 'who is').replace(/[.,;:!?()"]+/g, ' , ').replace(/\s+/g, ' ').replace(/(?: ,)* $/, '').trim()
    .replace(/(?<!\b(?:make|set) (?:it|this)| (?:slate|board|whiteboard|canvas|diagram)(?= so (?:that )?(?:only|nobody|no one)\b)) so (?:that )?(?!that\b)[^,]*/g, '')
  if (OF_NOTHING_ELSE.test(said) || ONE_PERSON.test(asked)) return true
  const named = OF_THIS_SLATE.exec(said)
  if (named && !MAKING.test(said.slice(0, named.index))) return true
  const it = OF_IT.exec(said)
  if (!it) return false
  const before = said.slice(0, it.index)
  return !MAKING.test(before) && !ANOTHER_THING.test(before) && !HARD_TO_SEE.test(said)
}
/** What to say beside the methods found: whose step it is when a request is about who can open this slate. */
export const nextFor = (q) => (aboutThisSlatesAccess(q) ? ACCESS_NEXT : null)
// security.set writes what a threat model says of its notes and lines. It never changes who sees or opens anything.
const SEE_OR_OPEN = /\b(?:who|whoever|anyone|everyone|nobody|allowed|locked?|see|sees|seeing|seen|view|views|viewing|open|opens|opening|read|reads|reading|access|visible|visibility|shared?|sharing|hide|hidden|private|public|unlisted|permissions?)\b/i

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
  if (found[0]?.name !== 'security.set' || !SEE_OR_OPEN.test(q)) return found
  const [set, next, ...rest] = found
  return next ? [next, set, ...rest] : []
}
