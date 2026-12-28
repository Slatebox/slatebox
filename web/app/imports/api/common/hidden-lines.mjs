// A line of a deck that is left blank because it gives away an answer a board on the slate still hides. The object it is a
// line of says so beside it: hiddenWords: { narrative: mark }, or a list of marks for a list of lines. Blank and marked is
// hidden; blank and not marked is empty. The mark is the server's (server/methods/hidden-decks.mjs), says nothing of the words
// and is all a page has to send back to have them kept. Where the page itself leaves a line blank, because a note was hidden
// while it was open, the mark is the line it had: { was }.
//
// Whatever makes steps out of others carries the marks along with the lines (carried). They are never saved, published,
// exported, sent to followers or to a model (withoutMarks). Pure.
export const HIDDEN_LINES = 'hiddenWords'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)
/** The marks beside an object's lines: { field: mark }. */
export const marksOf = (one) => (isObject(one?.[HIDDEN_LINES]) ? one[HIDDEN_LINES] : {})
/** Whether that line of it is hidden, not empty. */
export const isHiddenLine = (one, field) => Boolean(marksOf(one)[field]) && !String(one[field] ?? '').trim()

/** The marks of the lines another object takes over from this one, to spread into it. fields: { its field: this one's }. */
export function carried(from, fields) {
  const marks = Object.fromEntries(Object.entries(fields).filter(([, field]) => isHiddenLine(from, field)).map(([to, field]) => [to, marksOf(from)[field]]))
  return Object.keys(marks).length ? { [HIDDEN_LINES]: marks } : {}
}

/** An object made again from another keeps its hidden lines blank, whatever was written in their place. except: the lines meant to be new. */
export function heldBlank(out, from, except = []) {
  const marks = Object.fromEntries(Object.entries(marksOf(from)).filter(([field, mark]) => !except.includes(field) && (Array.isArray(mark) || isHiddenLine(from, field))))
  if (!Object.keys(marks).length) return out
  for (const [field, mark] of Object.entries(marks)) {
    if (!Array.isArray(mark)) out[field] = ''
    else out[field] = Array.from({ length: Math.max(mark.length, out[field]?.length ?? 0) }, (_, i) => (mark[i] && !from[field]?.[i] ? '' : out[field]?.[i] ?? ''))
  }
  out[HIDDEN_LINES] = marks
  return out
}

/** Whether a deck, or any part of one, has a line that is hidden. */
export const hasHiddenLines = (value) => (Array.isArray(value) ? value.some(hasHiddenLines) : isObject(value) && (Object.values(marksOf(value)).some(Boolean) || Object.values(value).some(hasHiddenLines)))

/** Every mark in a deck, or in any part of one. */
export const marksIn = (value) => (Array.isArray(value) ? value.flatMap(marksIn) : isObject(value) ? [...Object.values(marksOf(value)).flat().filter((mark) => typeof mark === 'string' && mark), ...Object.entries(value).flatMap(([key, one]) => (key === HIDDEN_LINES ? [] : marksIn(one)))] : [])

/** A deck, or any part of one, with other marks: the same presentation in another version. marks: { was: now } */
export function remarked(value, marks) {
  if (Array.isArray(value)) return value.map((one) => remarked(one, marks))
  if (!isObject(value)) return value
  const now = (mark) => (Array.isArray(mark) ? mark.map(now) : typeof mark === 'string' && Object.hasOwn(marks, mark) ? marks[mark] : mark)
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, key === HIDDEN_LINES && isObject(one) ? Object.fromEntries(Object.entries(one).map(([field, mark]) => [field, now(mark)])) : remarked(one, marks)]))
}

/** Whether a line that was sent hidden (sent, with its marks) is blank in what is kept of it (now): its words were not found. */
export function stillBlank(sent, now) {
  if (now == null) return false
  if (Array.isArray(sent)) return sent.some((one, i) => stillBlank(one, now[i]))
  if (!isObject(sent)) return false
  const empty = (line) => !String(line ?? '').trim()
  const blank = Object.entries(marksOf(sent)).some(([field, mark]) => (Array.isArray(mark) ? mark.some((part, i) => part && empty(now[field]?.[i])) : mark && empty(now[field])))
  return blank || Object.entries(sent).some(([key, one]) => key !== HIDDEN_LINES && stillBlank(one, now[key]))
}

/** A deck, or any part of one, without marks. */
export function withoutMarks(value) {
  if (Array.isArray(value)) return value.map(withoutMarks)
  if (!isObject(value)) return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== HIDDEN_LINES).map(([key, one]) => [key, withoutMarks(one)]))
}

/**
 * What came back of a deck, with the words of its hidden lines: find(mark) → the words, or null. Words written over a hidden
 * line stay, and written(mark, words) is told. A line whose words are not found is in lost. → { value, lost: [mark] }
 */
export function wordsBack(value, find, written = () => {}) {
  const lost = []
  const words = (mark) => {
    const found = typeof mark === 'string' || typeof mark?.was === 'string' ? find(mark) : null
    if (found == null) lost.push(mark)
    return found
  }
  const go = (one) => {
    if (Array.isArray(one)) return one.map(go)
    if (!isObject(one)) return one
    const out = Object.fromEntries(Object.entries(one).filter(([key]) => key !== HIDDEN_LINES).map(([key, part]) => [key, go(part)]))
    for (const [field, mark] of Object.entries(marksOf(one))) {
      if (!mark || !/^[A-Za-z]{1,24}$/.test(field)) continue
      if (Array.isArray(mark)) {
        const list = Array.isArray(out[field]) ? [...out[field]] : []
        mark.slice(0, 20).forEach((part, i) => { if (part && !String(list[i] ?? '').trim()) list[i] = words(part) ?? ''; else if (part) written(part, list[i]) })
        out[field] = Array.from(list, (line) => line ?? '')
      } else if (out[field] == null || (typeof out[field] === 'string' && !out[field].trim())) out[field] = words(mark) ?? ''
      else if (typeof out[field] === 'string') written(mark, out[field])
    }
    return out
  }
  return { value: go(value), lost }
}
