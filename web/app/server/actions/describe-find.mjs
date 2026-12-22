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

// Who can open a slate, change it or find it. A slate is made public, and the people with access are listed, in the Share
// dialog alone: no method does either (scripts/agent-coverage.table.mjs names the gap). And security.* is what a threat
// model says of notes and lines, never who gets in. So a request about access is answered with the methods that change a
// slate's link, never security.*, and with a sentence that says whose the rest is.
const ABOUT_ACCESS = [
  /\b(?:public|publicly|private|unlisted|confidential|visib\w*|(?:view|read)[- ]only|access|permissions?|rights|sharing|unshare|invite[- ]only|unpublish|restrict|strangers?)\b/,
  /\bwho(?:'s|m)?\b.*\b(?:see|sees|view|views|open|opens|edit|shared?|find|read|look)\b/,
  /\bwho (?:can|could|may|should)\b.*\bchange\b/,
  /\b(?:any|every|no) ?(?:one|body)\b.*\b(?:sees?|seeing|views?|opens?|finds?|edits?|reads?|looks?)\b/,
  /\bonly\b.*\b(?:see|view|open|edit)\b/,
  /\b(?:un)?lock(?:ed)?\b|\bhide\b|\bto the (?:world|public|web)\b/,
  /\b(?:can'?t|cannot|don'?t want|not) .*\b(?:see|find|open|view|edit|seeing|looking|touch)\b/,
  /\b(?:stop|keep|prevent|block)\b.*\b(?:seeing|opening|viewing|editing|looking|out)\b/,
]
// ... unless it is about the access, or the public or private side, of something else, which has methods of its own.
const OF_SOMETHING_ELSE = /\b(?:courses?|class(?:es)?|rooms?|rounds?|ideas?|brainstorm\w*|projects?|folders?|drive|domains?|components?|recipes?|templates?|library|photos?|pictures?|images?|icons?|polls?|votes?|repos?|repositor\w+|github|training|lessons?|badges?|certificates?|notes?|shapes?|box(?:es)?|answers?|results?|tokens?|accounts?|slides?|decks?|presentations?|comments?|profile|cards?|calls?|meetings?|transcripts?|agents?|integrations?|tools?)\b/
const OF_A_THREAT_MODEL = /\b(?:threats?|trust|boundar\w+|stride|databases?|encrypt\w*|security (?:properties|slate|checks?)|(?:personal|patient|customer|health|payment|sensitive) data)\b/
const LINK_METHODS = ['slates.issueInvite', 'slates.revokeInvite', 'invites.email', 'invites.protect']
export const ACCESS_NEXT = 'Who can open a slate: slates.issueInvite turns on its link (anyone holding it gets the role you give) and slates.revokeInvite turns that link off. No method makes a slate public or lists who has access: its owner does both in the slate\'s Share dialog, so give them the slate\'s link and say so.'
// 'slate': who can open a slate. 'other': who can open something else. null: not about access.
function accessTo(q) {
  const said = String(q ?? '').toLowerCase().replace(/\u2019/g, "'")
  if (!ABOUT_ACCESS.some((ask) => ask.test(said)) || OF_A_THREAT_MODEL.test(said)) return null
  return OF_SOMETHING_ELSE.test(said) ? 'other' : 'slate'
}
/** What to say beside the methods found: whose step it is when a request is about who can open a slate. */
export const nextFor = (q) => (accessTo(q) === 'slate' ? ACCESS_NEXT : null)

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
  const access = accessTo(q)
  if (!access) return found
  const gates = found.filter((method) => !method.name.startsWith('security.'))
  if (access === 'other') return gates
  const ofLinks = gates.filter((method) => LINK_METHODS.includes(method.name))
  const rest = LINK_METHODS.flatMap((name) => methods.filter((method) => method.name === name && !ofLinks.includes(method)))
  return [...ofLinks, ...rest, ...gates.filter((method) => !LINK_METHODS.includes(method.name))]
}
