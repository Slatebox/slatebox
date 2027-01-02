// A drawing the agent drafted whose notes say nothing: "placeholder", "TBD", "Node 1", "Text", "Lorem ipsum", "Goal 1 /
// Goal 2 / Goal 3", empty notes, or one text repeated on most of them (launch check 2026-12-05: on the ?ref=hn launch
// slate, 1 of 3 "Architecture diagram of our SaaS ..." asks came back as five notes that all said "placeholder", from
// the model's own answer). The conversation sends such a draft back once with what to write instead, and shows its
// usual failure rather than a preview of it when the second draft says nothing too (server/methods/ai/exec-chat.mjs).
// Pure, so the server and the tests read the same.

// Words that hold a place instead of saying something; a note made only of these (and sequence markers) says nothing.
import { withoutTags } from './mermaid/text-scan.mjs'
const FILLER = new Set(['placeholder', 'placeholders', 'tbd', 'tba', 'tbc', 'todo', 'fixme', 'lorem', 'ipsum', 'dolor', 'sit', 'amet',
  'text', 'label', 'node', 'note', 'item', 'box', 'element', 'entry', 'untitled', 'sample', 'example', 'dummy', 'insert', 'enter',
  'your', 'here', 'type', 'add', 'click', 'edit', 'new', 'title', 'heading', 'subtitle', 'description', 'content', 'xxx', 'xx',
  'na', 'none', 'empty', 'blank', 'something', 'stuff', 'foo', 'bar', 'baz', 'name', 'goes'])
// Words that name a piece without saying what it is: a placeholder only when counted off ("Goal 1", "Step B", "Phase two").
const COUNTED = new Set(['goal', 'idea', 'step', 'task', 'option', 'thing', 'point', 'topic', 'piece', 'part', 'module', 'component',
  'stage', 'phase', 'section', 'group', 'block', 'tile', 'service', 'layer', 'category', 'feature', 'question', 'answer', 'column',
  'row', 'lane', 'card', 'shape', 'object', 'unit', 'process', 'system', 'action', 'milestone', 'objective', 'item', 'node', 'box'])
const SPELLED = new Set('one two three four five six seven eight nine ten eleven twelve first second third fourth fifth sixth seventh eighth ninth tenth'.split(' '))
const ROMAN = new Set('ii iii iv v vi vii viii ix x xi xii'.split(' '))
const marker = (word) => /^#?\d{1,3}$/.test(word) || /^[a-z]$/.test(word) || /^\d{1,3}(st|nd|rd|th)$/.test(word) || SPELLED.has(word) || ROMAN.has(word)

const plain = (text) => withoutTags(String(text ?? ''))
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&[a-z]+;|&#\d+;/gi, ' ')
const normalized = (text) => plain(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Whether one note's words hold a place instead of saying something. `asked`: the person's request, normalized: words
 * the person wrote themselves ("add notes TBD and Later") are theirs to have.
 */
export function placeholderText(text, asked = '') {
  const said = normalized(text)
  if (!said) return true
  if (/^lorem ipsum\b/.test(said) || said === 'n a') return true
  if (asked && ` ${asked} `.includes(` ${said} `)) return false
  const words = said.split(' ')
  // a number or letter alone numbers a piece ("1" … "9" on printable pieces): words of their own elsewhere say what it is
  if (words.every((word) => FILLER.has(word) || marker(word))) return !words.every(marker)
  const counted = words.some(marker)
  return counted && words.every((word) => marker(word) || COUNTED.has(word) || COUNTED.has(word.replace(/s$/, '')) || FILLER.has(word))
}

// A note with no words that is a picture, a video, ink, or an icon set on another note (architecture-look.mjs: its
// role icon is a wordless note grouped onto the note it names) says what it is without words.
const wordless = (options = {}) => Boolean(options.image || options.photo || options.media || options.ink || options.groupId)

/**
 * The drafted notes of a drawing (the nodes it adds, as the save holds them), judged: null when they say something,
 * else { notes, junk, examples } when at least MIN_NOTES were drawn and two thirds or more of them are empty, generic
 * placeholders, or texts each repeated three times or more (TEST sample 2026-12-05: a title over
 * five empty boxes, 2 of 10 asks). Pictures, videos, ink and icons are not judged. `message`: the person's request.
 * `blanks`: marked blanks belong in it (facts only the person has: "[name], [role]" in every box of an org chart).
 */
export const MIN_NOTES = 3
const HOLLOW = /\b(?:placeholder|tbd|tba|todo|lorem)\b/i
export function placeholderDrawing(nodes, { message = '', blanks = false } = {}) {
  if (!Array.isArray(nodes)) return null
  const asked = normalized(message)
  const notes = nodes
    .map((node) => ({ text: node?.options?.text ?? node?.text ?? '', options: node?.options || {} }))
    .filter((note) => normalized(note.text) || !wordless(note.options))
  if (notes.length < MIN_NOTES) return null
  const counts = new Map()
  notes.forEach((note) => {
    const said = normalized(note.text)
    if (said) counts.set(said, (counts.get(said) ?? 0) + 1)
  })
  // Every text repeated three times or more counts, not only the most repeated one (canvas effort A/B 2026-12-05,
  // h1-mm3: 19 notes that were "Goals & Outcomes" x9 and "What success looks like" x9 under a title passed, since 9 of
  // 19 is under two thirds).
  // Beside the most repeated text, a repeated one-word value ("Yes", "No", "High" in a comparison grid's cells) is a
  // table's value, not filler: only texts of two words or more count there.
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['']
  const repeated = (note) => {
    const said = normalized(note.text)
    return (counts.get(said) ?? 0) >= 3 && (said === top || said.includes(' '))
  }
  const marked = (note) => blanks && bracketBlanks(note.text).some((blank) => !HOLLOW.test(blank))
  const junk = notes.filter((note) => !marked(note) && (placeholderText(note.text, asked) || repeated(note)))
  if (junk.length * 3 < notes.length * 2) return null
  const examples = [...new Set(junk.map((note) => plain(note.text).replace(/\s+/g, ' ').trim() || '(empty)'))].slice(0, 3)
  return { notes: notes.length, junk: junk.length, examples }
}

/** What the agent is told when its drawing said nothing: what was wrong, and to write the real names (`blanks`: or to mark what only the person knows). */
export function placeholderWhy(verdict, { blanks = false } = {}) {
  const said = verdict.examples.map((text) => `"${text.slice(0, 40)}"`).join(', ')
  return `${verdict.junk} of its ${verdict.notes} notes are placeholders or empty (${said}), not real content. ` + (blanks
    ? 'Where only the person knows what belongs there, leave a marked blank that says what it is, such as [name] or [amount], in their language, and make none up; write every other note in full'
    : 'Write the real names, specific to the request, in every note (for an architecture, the actual components such as "Web app", "API", "Postgres"), never placeholder or generic text')
}

// ─── Bracketed placeholders ─────────────────────────────────────────────────────────────────────────────────────────
// A drawing whose notes leave blanks in square brackets for the person to fill: "Owners: Product [Name]", "[Metric 1]",
// "Year goal: [One sentence — what will be true by the end of Q4?]" (c19 PROD walk 2026-12-06, "Make a product roadmap
// for next year with four quarters": 25 notes, most of them bracketed blanks). The words around them say something, so
// placeholderDrawing passes such a drawing; a blank in brackets is never content. The conversation sends it back once
// with what to write instead, and when the next draft still has them, rewrites each into plain words (unbracketText).
//
// What is not a blank: a checkbox ("[ ]", "[x]"), a footnote or a number ("[1]", "[0, 1]"), a link's words ("[docs](url)"),
// an elision ("[…]", "[...]"), an editor's "[sic]", and words the person wrote in brackets themselves.
const BRACKETED = /\[([^[\]\n]{1,160})\](?!\()/g
const NOT_A_BLANK = /^(\s*|[xX✓✔]|\d+([,;\s–-]+\d+)*|\.{2,}|…|sic|citation needed)$/i
// The words that mark a blank as an instruction to the reader ("describe the focus", "e.g. ...", "your team"), and
// the generic slot words a blank names ("Name", "Owner", "Metric 1", "Feature or launch 2").
const INSTRUCTION = /\b(describe|insert|enter|add|fill|write|replace|your|e\.g\.?|eg|tbd|tba|todo|optional|one sentence|one line|placeholder|here)\b/i
const SLOT = new Set(['name', 'names', 'owner', 'owners', 'person', 'people', 'team', 'date', 'dates', 'deadline', 'metric', 'metrics', 'kpi', 'kpis',
  'target', 'value', 'number', 'amount', 'budget', 'goal', 'goals', 'theme', 'focus', 'milestone', 'milestones', 'feature', 'features', 'launch',
  'launches', 'release', 'dependency', 'dependencies', 'risk', 'risks', 'mitigation', 'initiative', 'initiatives', 'project', 'projects', 'objective',
  'objectives', 'result', 'results', 'outcome', 'outcomes', 'task', 'tasks', 'item', 'items', 'step', 'steps', 'title', 'description', 'detail', 'details',
  'quarter', 'month', 'week', 'year', 'company', 'product', 'customer', 'customers', 'segment', 'region', 'link', 'url', 'email', 'or', 'and', 'of', 'a', 'an', 'the'])

const lower = (text) => String(text ?? '').normalize('NFKC').toLowerCase()

/** The bracketed blanks in one note's words (the person's own bracketed words in `asked` excepted). → ['[Name]', …] */
export function bracketBlanks(text, asked = '') {
  const said = plain(text)
  const own = lower(asked)
  const found = []
  for (const match of said.matchAll(BRACKETED)) {
    const inner = match[1].trim()
    if (NOT_A_BLANK.test(inner) || !/\p{L}{2,}/u.test(inner)) continue
    if (own && own.includes(lower(match[0]))) continue
    found.push(match[0])
  }
  return found
}

/**
 * The drafted notes of a drawing with bracketed blanks in them: null when there are none, else { notes, blanks,
 * examples } (notes: how many notes have one; blanks: how many there are; examples: up to three).
 */
export function bracketDrawing(nodes, { message = '' } = {}) {
  if (!Array.isArray(nodes)) return null
  let notes = 0
  const all = []
  for (const node of nodes) {
    const blanks = bracketBlanks(node?.options?.text ?? node?.text ?? '', message)
    if (!blanks.length) continue
    notes += 1
    all.push(...blanks)
  }
  if (!all.length) return null
  return { notes, blanks: all.length, examples: [...new Set(all)].slice(0, 3) }
}

/** What the agent is told when its drawing left bracketed blanks: what was wrong, and to write the real content. */
export function bracketWhy(verdict) {
  const said = verdict.examples.map((text) => `"${text.slice(0, 50)}"`).join(', ')
  return `${verdict.notes} of its notes leave bracketed blanks for the person to fill in (${said}). ` +
    'Write the real, specific content in every note instead, never a blank in square brackets: a plausible example the person can change, ' +
    'or leave the detail out'
}

const sentence = (text) => {
  const t = text.trim()
  return t ? t[0].toUpperCase() + t.slice(1) : t
}

/**
 * One bracketed blank in plain words (the deterministic fallback when the agent left them twice): a question the blank
 * asks is kept as the question ("[One sentence — what will be true by the end of Q4?]" → "What will be true by the end
 * of Q4?"); a slot it names is said to be open ("[Name]" → "Name to be decided", "[Metric 1]" → "Metric to be decided",
 * "[Theme: describe the focus]" → "Theme to be decided"); a blank that gives an example is the example; any other
 * bracketed words lose their brackets.
 */
export function unbracketBlank(inner) {
  // a blank that gives its own example is that example ("[e.g. 20% more sign-ups]" → "20% more sign-ups")
  const example = /^\s*(e\.?g\.?|for example|such as|example)[:,]?\s+(.+)$/i.exec(String(inner))
  if (example) return sentence(example[2])
  const parts = String(inner).split(/\s*(?:[:—–]|\s-\s)\s*/).map((p) => p.trim()).filter(Boolean)
  const question = parts.find((p) => /\?$/.test(p) && !/^one (sentence|line)$/i.test(p))
  if (question) return sentence(question.replace(/^(one (sentence|line)|e\.g\.?)\s*/i, ''))
  const instructed = parts.length > 1 || INSTRUCTION.test(inner)
  // the slot's own words, without the words that tell the reader what to do ("Your team name here" → "team name")
  const head = (parts.find((p) => !INSTRUCTION.test(p)) ?? parts[0] ?? '')
    .replace(new RegExp(INSTRUCTION.source, 'gi'), ' ').replace(/\s+/g, ' ').trim()
    .replace(/\s+(#?\d{1,3}|[a-z])$/i, '').trim()
  const counted = /\s(#?\d{1,3}|[A-Z])$/.test(String(parts[0] ?? '').trim())
  const words = lower(head).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const slot = words.length > 0 && words.every((w) => SLOT.has(w))
  if (!head) return 'to be decided'
  return instructed || counted || slot ? `${sentence(head)} to be decided` : head
}

/** A note's words with every bracketed blank rewritten in plain words (unbracketBlank); other words unchanged. */
export function unbracketText(text, asked = '') {
  const blanks = new Set(bracketBlanks(text, asked))
  if (!blanks.size) return text
  return String(text).replace(BRACKETED, (whole, inner) => (blanks.has(whole) ? unbracketBlank(inner) : whole))
}

/** A plan's operations with every note text in them unbracketed (any `text` field, at any depth); the rest as it was. */
export function unbracketOperations(operations, asked = '') {
  const walk = (value, key) => {
    if (typeof value === 'string') return key === 'text' ? unbracketText(value, asked) : value
    if (Array.isArray(value)) return value.map((item) => walk(item, null))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]))
    return value
  }
  return Array.isArray(operations) ? operations.map((op) => walk(op, null)) : operations
}
