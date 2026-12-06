// A section the agent left untitled (audit 2026-12-06: it showed as "Part 2" on its door, every kicker and the course
// page) is named from its own content: its first chapter's headline, else its first reading step's title, cut at a word
// to the title limit. Only a section with nothing to name it by stays "Part N". Pure: no Meteor, no React.

// Titles that name a kind of step, not what the section is about ("Check", "Question 3", "Before you start").
const GENERIC = /^(?:part|section|chapter|module|era|step|stop|check|quiz|question|knowledge check|recap|review|summary|exhibit|artifact|poll|reflection|before you start|overview|introduction|intro)(?:\s+\d+)?$/i
// "Part 2: Signals" or "Chapter 3 - Signals" → "Signals"
const NUMBERED = /^(?:part|section|chapter|module|era)\s+(?:\d+|[ivxlc]+)\s*[:.\-–—]\s*/i
// Kinds whose title says what the section teaches; a check's or a poll's title is a question about it.
const NAMING_KINDS = ['chapter', 'read', 'present', 'exhibit', 'artifact', 'video', 'quote']

const clean = (text, max) => {
  let line = String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(NUMBERED, '').replace(/[\s.:;,–—-]+$/, '')
  if (line.length > max) {
    const cut = line.slice(0, max + 1)
    const at = cut.lastIndexOf(' ')
    line = (at > max * 0.5 ? cut.slice(0, at) : line.slice(0, max)).replace(/[\s.:;,–—-]+$/, '')
  }
  return line
}

/**
 * The title for section n (1-based) from its steps: [{ kind, headline?, title? }]. kindName: a step whose title is only
 * its own kind ("chapter") names nothing. max: the title limit. → a title, never empty ("Part n" when nothing names it).
 */
export function sectionTitleFrom(steps, n, { max = 60 } = {}) {
  const list = Array.isArray(steps) ? steps.filter((step) => step && typeof step === 'object') : []
  const named = (value, step) => {
    const line = clean(value, max)
    if (!line || GENERIC.test(line) || line.toLowerCase() === String(step.kind || '').toLowerCase()) return ''
    return line
  }
  const ordered = [
    ...list.filter((step) => step.kind === 'chapter'),
    ...list.filter((step) => step.kind !== 'chapter' && NAMING_KINDS.includes(step.kind)),
  ]
  for (const step of ordered) {
    const line = named(step.headline, step) || named(step.title, step)
    if (line) return line
  }
  return `Part ${n}`
}
