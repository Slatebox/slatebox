// A note can be hidden while a talk is open (a board gets its rule, or its answers are cleared): the steps were made with its
// words by then. They keep their places and say nothing of it any more.
import { withoutTags } from '../../../api/common/mermaid/text-scan.mjs'
import { answersIn } from '../../../api/common/answer-words.mjs'
import { HIDDEN_LINES, marksOf } from '../../../api/common/hidden-lines.mjs'

const notesOf = (layout) => {
  const out = new Map(), go = (nodes) => (nodes || []).forEach((node) => { out.set(String(node.nodeId), String(node.description ?? '').trim()); go(node.childrenNodes) })
  go(layout?.nodes)
  return out
}

/** The notes whose words the layout before has and the one now does not: id → those words. */
export function newlyHidden(before, now) {
  const next = notesOf(now)
  return new Map([...notesOf(before)].filter(([id, words]) => words && next.get(id) === ''))
}

const SAID = new Set(['narrative', 'kicker', 'caption', 'fine', 'headline', 'headlines', 'quote', 'number', 'numberLabel', 'title', 'subtitle', 'cta', 'closing', 'query', 'prompt', 'why', 'alt', 'text', 'still', 'say'])
// a color, a font, a place or a drawing is no line that is read, whatever numbers and words it has
const isRead = (text, key) => SAID.has(key) || (/\s/.test(text) && /\p{L}/u.test(text) && !/^\s*(?:<|[\w-]+\()/.test(text) && !/font|colou?r|background|gradient|style|transform|filter|path|^d$/i.test(key))

/**
 * Steps, a direction or any part of a deck, with every line that is read and told(line) left blank. Its other parts, and what
 * was given, stay as they are. mark(words): what to say beside each that it is hidden, not empty (hidden-lines.mjs).
 */
export function blanked(deck, told, mark = null) {
  const go = (value, key) => {
    if (typeof value === 'string') return value && isRead(value, key) && told(value) ? '' : value
    if (Array.isArray(value)) return value.map((one) => go(one, key))
    if (!value || typeof value !== 'object' || value instanceof Date) return value
    const out = Object.fromEntries(Object.entries(value).map(([name, one]) => [name, name === 'nodeIds' || name === 'sid' || name === HIDDEN_LINES ? one : go(one, name)]))
    if (!mark) return out
    const marks = {}
    for (const [name, one] of Object.entries(value)) {
      if (typeof one === 'string') { if (one && out[name] === '') marks[name] = mark(one) }
      else if (Array.isArray(one) && one.some((line, i) => typeof line === 'string' && line && out[name][i] === '')) marks[name] = one.map((line, i) => (typeof line === 'string' && line && out[name][i] === '' ? mark(line) : marksOf(value)[name]?.[i] ?? null))
    }
    return Object.keys(marks).length ? { ...out, [HIDDEN_LINES]: { ...marksOf(value), ...marks } } : out
  }
  return go(deck, '')
}

/** Steps, or the direction they were composed from, without the lines that give away one of those notes (newlyHidden). now: the layout without them. A page that sends them back sends what it had (hidden-lines.mjs). */
export const untold = (deck, lost, now = null) => (lost.size ? blanked(deck, answersIn([...lost.values()], [...notesOf(now).values()]), (was) => ({ was })) : deck)

/**
 * A deck planned while a board was answered, and kept, says what the board hides again since. → a function that leaves the
 * lines blank that give one of those notes away (answer-words.mjs), by its words now and as they were when the deck was
 * planned (layouts).
 *   nodes: the slate's notes as stored; hidden: the ids its boards hide (waiting-notes.mjs)
 * Its told(text): whether a line does.
 */
export function forgetting(nodes, hidden, layouts = []) {
  const now = new Map((nodes || []).map((node) => [String(node?.options?.id), node?.options ?? {}])), words = (options) => withoutTags(String(options.text ?? ''))
  const theirs = new Set([...now].filter(([id]) => hidden.has(id)).map(([, options]) => words(options)))
  for (const layout of layouts) if (layout) for (const [id, text] of notesOf(layout)) if (hidden.has(id)) theirs.add(text)
  // (a style's own titles and captions are no notes of the slate's: they may be written out of the hidden one)
  const told = answersIn([...theirs].filter((text) => text.trim()), [...now].filter(([id, options]) => !hidden.has(id) && !options.styleRole).map(([, options]) => words(options)))
  return Object.assign((deck, mark) => blanked(deck, told, mark), { told })
}

const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
/** The words on the lines that end on one of the notes `hidden`, unless a line in sight says the same (nodes: as stored). */
export function wordsOnTheirLines(nodes, hidden) {
  const theirs = new Set(), others = new Set()
  for (const node of nodes || []) for (const line of node?.relationships?.associations || []) {
    const words = oneLine(line?.label), ends = [node?.options?.id, line?.parentId, line?.childId]
    if (words) (ends.some((id) => id != null && hidden.has(String(id))) ? theirs : others).add(words)
  }
  return new Set([...theirs].filter((words) => !others.has(words)))
}
// What the engine draws for a line's words: a small plate and the text on it, side by side.
const LABEL = /<rect\b[^>]*?(?:\/>|>\s*<\/rect>)\s*<text\b[^>]*>((?:(?!<\/?text\b)[\s\S])*)<\/text>/g

/** A drawing as the server keeps it (well formed: plainDeckDrawing) without the notes `hidden`, the lines that end on them and what these
 *  say, or the pictures nothing left in it uses. said: those lines' words (wordsOnTheirLines), for words that do not stand beside their line. */
export function drawnWithout(svg, hidden, said = null) {
  if (typeof svg !== 'string' || !svg) return svg
  const TAG = /<(\/?)([\w:-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  // drops each element for which out(name, attributes) says so, with all it holds
  const dropping = (text, out) => {
    let left = '', from = 0, deep = 0
    for (const { 0: tag, 1: closes, 2: name, 3: attributes, 4: empty, index } of text.matchAll(TAG)) {
      if (!deep) {
        if (closes || !out(name, attributes)) continue
        left += text.slice(from, index)
        if (!empty) deep = 1
      } else if (closes) deep -= 1
      else if (!empty) deep += 1
      if (!deep) from = index + tag.length
    }
    return deep ? left : left + text.slice(from)
  }
  const plainId = (id) => id.replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const attribute = (attributes, name) => { const found = attributes.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return found ? plainId(found[1] ?? found[2]) : null }
  // (a line is its path, one for the pointer, and its words' plate and text)
  let line = ''
  const parts = dropping(svg, (name, attributes) => {
    const id = attribute(attributes, 'data-node-id')
    if (id != null) { line = ''; return hidden.has(id) }
    const ends = ['data-source-node-id', 'data-target-node-id'].map((end) => attribute(attributes, end))
    if (ends.some((end) => end != null)) { line = ends.some((end) => hidden.has(end)) ? 'path' : ''; return Boolean(line) }
    const theirs = (line === 'path' && (name === 'path' || name === 'rect')) || (line === 'rect' && name === 'text')
    line = theirs && name !== 'text' ? name : ''
    return theirs
  })
  const notes = said?.size ? parts.replace(LABEL, (all, text) => (said.has(oneLine(plainId(text.replace(/<[^>]*>/g, ' ')))) ? '' : all)) : parts
  // (whole ids: one may begin with another)
  const used = new Set([...notes.matchAll(/url\(\s*(?:&quot;|&apos;|&#39;|["'])?#([^)]*?)(?:&quot;|&apos;|&#39;|["'])?\s*\)/g), ...notes.matchAll(/\shref\s*=\s*["']#([^"']*)["']|:href\s*=\s*["']#([^"']*)["']/g)].map(([, one, two]) => plainId(one ?? two ?? '')))
  return dropping(notes, (name, attributes) => {
    const id = name === 'pattern' ? attribute(attributes, 'id') : null
    return id != null && !used.has(id)
  })
}
