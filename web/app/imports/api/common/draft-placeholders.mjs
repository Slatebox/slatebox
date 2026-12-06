// A drawing the agent drafted whose notes say nothing: "placeholder", "TBD", "Node 1", "Text", "Lorem ipsum", "Goal 1 /
// Goal 2 / Goal 3", empty notes, or one text repeated on most of them (launch check 2026-12-05: on the ?ref=hn launch
// slate, 1 of 3 "Architecture diagram of our SaaS ..." asks came back as five notes that all said "placeholder", from
// the model's own answer). The conversation sends such a draft back once with what to write instead, and shows its
// usual failure rather than a preview of it when the second draft says nothing too (server/methods/ai/exec-chat.mjs).
// Pure, so the server and the tests read the same.

// Words that hold a place instead of saying something; a note made only of these (and sequence markers) says nothing.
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

const plain = (text) => String(text ?? '')
  .replace(/<[^>]*>/g, ' ')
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
 */
export const MIN_NOTES = 3
export function placeholderDrawing(nodes, { message = '' } = {}) {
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
  const junk = notes.filter((note) => placeholderText(note.text, asked) || repeated(note))
  if (junk.length * 3 < notes.length * 2) return null
  const examples = [...new Set(junk.map((note) => plain(note.text).replace(/\s+/g, ' ').trim() || '(empty)'))].slice(0, 3)
  return { notes: notes.length, junk: junk.length, examples }
}

/** What the agent is told when its drawing said nothing: what was wrong, and to write the real names. */
export function placeholderWhy(verdict) {
  const said = verdict.examples.map((text) => `"${text.slice(0, 40)}"`).join(', ')
  return `${verdict.junk} of its ${verdict.notes} notes are placeholders or empty (${said}), not real content. ` +
    'Write the real names, specific to the request, in every note (for an architecture, the actual components such as "Web app", "API", "Postgres"), never placeholder or generic text'
}
