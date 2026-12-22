// A slate as a Mermaid class, state or ER diagram (export.mjs slateToMermaid, format class, state
// or er). Each note is read the way the import draws one (kinds.mjs): a class or an entity is a
// note whose first line is its name and whose other lines are its members or fields; a state
// diagram's start and end are small dark circles, a choice an empty diamond, a fork or join a thin
// empty bar; a sticky note joined to a part by a dotted line is a Mermaid note. A line's label
// carries a class relation's kind and an ER relationship's cardinality in words. Any slate can be
// written this way; what a kind cannot say is named in warnings.
import { CLASS_WORDS, ER_ATTRIBUTE, ER_LEFT, ER_RIGHT, MARK_STYLE, STICKY_STYLE, erRow, readClassWord, readEnds } from './kinds.mjs'
import { encodeLabel } from './text.mjs'

const lower = (v) => `${v ?? ''}`.toLowerCase()
const isSticky = (note) => lower(note.look.fill) === lower(STICKY_STYLE.backgroundColor)
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Names for parts: the part's own words where Mermaid takes them as a name, else a short code. */
function namer(prefix, reserved, allowed = /^[A-Za-z_][A-Za-z0-9_]*$/) {
  const used = new Set()
  let n = 0
  return (wanted) => {
    const w = `${wanted ?? ''}`
    if (allowed.test(w) && !reserved.has(w.toLowerCase()) && !used.has(w)) {
      used.add(w)
      return { id: w, own: true }
    }
    let id
    do id = `${prefix}${(n += 1)}`
    while (used.has(id))
    used.add(id)
    return { id, own: false }
  }
}

/** The notes and frames of a slate's graph, each frame with the notes it holds. */
function partsOf(graph) {
  const frames = graph.frames.members
  const byId = new Map(graph.notes.map((n) => [n.id, n]))
  const top = graph.notes.filter((n) => !graph.frames.parent.has(n.id))
  const reading = (a, b) => a.box.y - b.box.y || a.box.x - b.box.x || a.order - b.order
  const kids = (id) => (frames.get(id) || []).map((k) => byId.get(k)).sort(reading)
  return { byId, frames, top: top.sort(reading), kids, isFrame: (id) => frames.has(id) }
}

const textLines = (text) => `${text ?? ''}`.split('\n').map((l) => l.trim()).filter(Boolean)
const dirLine = (direction) => `  direction ${direction === 'TD' ? 'TB' : direction}`
// A quoted value Mermaid reads in a note or a label: no raw quotes or line breaks.
const inQuotes = (text) => `"${encodeLabel(text)}"`
// Words written bare after a colon (a member, a state's description, a line's label): every
// character Mermaid could read as syntax there is an entity code (the readers decode them), so
// any note's words are Mermaid that Mermaid reads. A # is a code only where it would start one
// (#35;), so a member's # (protected) stays as written.
const BARE_CODES = { '"': '#quot;', '%': '#37;', '\\': '#92;', ':': '#58;', ';': '#59;', '{': '#123;', '}': '#125;', '<': '#lt;', '>': '#gt;', '`': '#96;', '|': '#124;' }
export function bare(text) {
  const out = `${text ?? ''}`.replace(/\s+/g, ' ').trim().replace(/#(?=[A-Za-z0-9]+;)|["%\\:;{}<>`|]/g, (c) => (c === '#' ? '#35;' : BARE_CODES[c]))
  // As encodeLabel: Mermaid cuts the last ; of a line holding style or classDef and an entity code.
  return out.replace(/style/g, '#115;tyle').replace(/classDef/g, '#99;lassDef')
}

/** Lines from a part: its direction (from, to) by its arrows; both = true when it has both or none. */
function ends(line) {
  if (line.parentArrow && !line.childArrow) return { from: line.to, to: line.from, headed: true, both: false }
  return { from: line.from, to: line.to, headed: line.childArrow, both: line.childArrow === line.parentArrow }
}

// ─── Class diagram ──────────────────────────────────────────────────────

const CLASS_RESERVED = new Set(['class', 'namespace', 'note', 'direction', 'end', 'classdef', 'style', 'click', 'link', 'callback', 'cssclass', 'classdiagram'])
const CLASS_MARK = { extension: '<|', realization: '<|', composition: '*', aggregation: 'o', lollipop: '()' }

export function writeClass(graph, { direction, header }) {
  const parts = partsOf(graph)
  const warnings = []
  const out = [`${header}classDiagram`, dirLine(direction)]
  const name = namer('C', CLASS_RESERVED)
  const ids = new Map()
  const decls = []
  const stickies = graph.notes.filter((n) => isSticky(n) && !parts.isFrame(n.id))
  const classNotes = graph.notes.filter((n) => !isSticky(n) && !parts.isFrame(n.id))
  for (const note of classNotes) {
    const lines = textLines(note.text)
    let annotation = null
    if (/^<<.+>>$/.test(lines[0] ?? '')) annotation = lines.shift().slice(2, -2).trim()
    const shown = lines.shift() || 'Class'
    // A generic name (List<T>) is written as Mermaid writes it (List~T~), its name without it.
    const generic = shown.match(/^([A-Za-z_][A-Za-z0-9_]*)<([^<>]+)>$/)
    const { id, own } = name(generic ? generic[1] : shown)
    ids.set(note.id, id)
    const head = own ? `class ${id}${generic ? `~${generic[2]}~` : ''}` : `class ${id}[${inQuotes(shown)}]`
    const members = lines.map((m) => `${id} : ${bare(m.replace(/<([^<>]*)>/g, '~$1~'))}`)
    decls.push({ note, lines: [head, ...(annotation ? [`<<${annotation}>> ${id}`] : []), ...members] })
  }
  // Frames as namespaces (one level: a frame inside a frame is written into the outer one).
  const inFrame = new Map()
  let nested = 0
  const collect = (frameId, root) => {
    for (const kid of parts.kids(frameId)) {
      if (parts.isFrame(kid.id)) {
        nested += 1
        collect(kid.id, root)
      } else inFrame.set(kid.id, root)
    }
  }
  const tops = graph.notes.filter((n) => parts.isFrame(n.id) && !graph.frames.parent.has(n.id))
  for (const frame of tops) collect(frame.id, frame.id)
  for (const decl of decls.filter((d) => !inFrame.has(d.note.id))) out.push(...decl.lines.map((l) => `  ${l}`))
  const spaceName = namer('Namespace', CLASS_RESERVED)
  for (const frame of tops) {
    const held = decls.filter((d) => inFrame.get(d.note.id) === frame.id)
    if (!held.length) continue
    const title = textLines(frame.text)[0] || 'Namespace'
    out.push(`  namespace ${spaceName(title.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|(?<!_)_+$/g, '')).id} {`)
    for (const decl of held) out.push(...decl.lines.filter((l) => l.startsWith('class ')).map((l) => `    ${l}`))
    out.push('  }')
    // Members and annotations go after the block (Mermaid reads them by name).
    for (const decl of held) out.push(...decl.lines.filter((l) => !l.startsWith('class ')).map((l) => `  ${l}`))
  }
  if (nested) warnings.push(`${plural(nested, 'frame')} inside another ${nested === 1 ? 'is' : 'are'} written into the outer namespace: Mermaid namespaces do not nest.`)

  let relations = 0
  let skipped = 0
  const noteLines = new Set()
  for (const sticky of stickies) {
    const joined = graph.lines.filter((l) => l.from === sticky.id || l.to === sticky.id)
    const about = joined.length === 1 ? ids.get(joined[0].from === sticky.id ? joined[0].to : joined[0].from) : null
    if (about) noteLines.add(joined[0])
    else skipped += joined.length
    out.push(`  note ${about ? `for ${about} ` : ''}${inQuotes(sticky.text)}`)
  }
  for (const line of graph.lines) {
    if (noteLines.has(line) || (line.from && stickies.some((s) => s.id === line.from || s.id === line.to))) continue
    const a = ids.get(line.from)
    const b = ids.get(line.to)
    if (!a || !b) {
      skipped += 1
      continue
    }
    const { text: worded, tail, head } = readEnds(line.label)
    const { kind, text } = readClassWord(worded)
    const link = line.dash || kind === 'realization' ? '..' : '--'
    const label = text ? ` : ${bare(text)}` : ''
    const card = (c) => (c ? `"${c.replace(/"/g, "'")}" ` : '')
    const { from, to, headed, both } = ends(line)
    const [tailId, headId] = [ids.get(from), ids.get(to)]
    // With a kind, the mark is at the line's head; without, the arrows say it.
    const tailCard = from === line.from ? tail : head
    const headCard = from === line.from ? head : tail
    let written
    if (kind) written = `${headId} ${card(headCard)}${CLASS_MARK[kind]}${link} ${card(tailCard)}${tailId}`
    else if (both && line.childArrow) written = `${tailId} ${card(tailCard)}<${link}> ${card(headCard)}${headId}`
    else if (headed) written = `${tailId} ${card(tailCard)}${link}> ${card(headCard)}${headId}`
    else written = `${tailId} ${card(tailCard)}${link} ${card(headCard)}${headId}`
    out.push(`  ${written.replace(/\s+/g, ' ')}${label}`)
    relations += 1
  }
  if (skipped) warnings.push(`${plural(skipped, 'line')} joining a frame, a note or an open end ${skipped === 1 ? 'is' : 'are'} left out: class relations join two classes.`)
  return { text: out.join('\n'), counts: { notes: classNotes.length, lines: relations, subgraphs: tops.length, warnings } }
}

// ─── State diagram ──────────────────────────────────────────────────────

const STATE_RESERVED = new Set(['state', 'note', 'direction', 'end', 'as', 'classdef', 'class', 'style', 'click', 'statediagram'])

function stateKind(note, graph) {
  if (isSticky(note)) return 'note'
  if (`${note.text}`.trim()) return 'state'
  const ins = graph.lines.filter((l) => l.to === note.id).length
  const outs = graph.lines.filter((l) => l.from === note.id).length
  if (note.shape === 'circle') {
    if (lower(note.look.stroke) === lower(MARK_STYLE.end.borderColor)) return 'end'
    if (lower(note.look.stroke) === lower(MARK_STYLE.start.borderColor)) return 'start'
    return outs === 0 && ins > 0 ? 'end' : 'start'
  }
  if (note.shape === 'diamond') return 'choice'
  if (note.box.height <= 24) return outs > 1 && ins <= 1 ? 'fork' : 'join'
  return 'state'
}

export function writeState(graph, { direction, header }) {
  const parts = partsOf(graph)
  const warnings = []
  const out = [`${header}stateDiagram-v2`, dirLine(direction)]
  const name = namer('S', STATE_RESERVED)
  const kinds = new Map(graph.notes.map((n) => [n.id, parts.isFrame(n.id) ? 'composite' : stateKind(n, graph)]))
  const ids = new Map()
  for (const note of graph.notes) {
    const kind = kinds.get(note.id)
    if (kind === 'start' || kind === 'end') ids.set(note.id, '[*]')
    else if (kind !== 'note') ids.set(note.id, name(textLines(note.text)[0] ?? '').id)
  }
  // Each line is written in the innermost block holding both its ends (a start or end in a
  // composite state belongs to that block).
  const chain = (id) => {
    const up = []
    for (let at = graph.frames.parent.get(id); at !== undefined; at = graph.frames.parent.get(at)) up.push(at)
    return up
  }
  const homeOf = (a, b) => {
    const mine = kinds.get(a) === 'composite' ? [a, ...chain(a)] : chain(a)
    const theirs = new Set(kinds.get(b) === 'composite' ? [b, ...chain(b)] : chain(b))
    // A start or end lives in its own block; the line goes there.
    if (['start', 'end'].includes(kinds.get(a))) return chain(a)[0] ?? null
    if (['start', 'end'].includes(kinds.get(b))) return chain(b)[0] ?? null
    return mine.find((f) => theirs.has(f) && f !== a && f !== b) ?? null
  }
  const linesIn = new Map()
  const notesIn = new Map()
  const push = (map, key, value) => (map.get(key) || map.set(key, []).get(key)).push(value)
  let loose = 0
  let skipped = 0
  const noteLines = new Set()
  for (const note of graph.notes.filter((n) => kinds.get(n.id) === 'note')) {
    const joined = graph.lines.filter((l) => l.from === note.id || l.to === note.id)
    const other = joined.length === 1 ? (joined[0].from === note.id ? joined[0].to : joined[0].from) : null
    if (other && ids.has(other) && kinds.get(other) !== 'start' && kinds.get(other) !== 'end') {
      noteLines.add(joined[0])
      const side = graph.notes.find((n) => n.id === other)?.box.x > note.box.x ? 'left' : 'right'
      const body = textLines(note.text)
      push(notesIn, graph.frames.parent.get(other) ?? null, body.length === 1 ? [`note ${side} of ${ids.get(other)} : ${bare(body[0])}`] : [`note ${side} of ${ids.get(other)}`, ...body.map((l) => `  ${bare(l)}`), 'end note'])
    } else {
      // A note about nothing (or many things) is written as a state of its own.
      kinds.set(note.id, 'state')
      ids.set(note.id, name('').id)
      loose += 1
    }
  }
  let unheaded = 0
  for (const line of graph.lines) {
    if (noteLines.has(line)) continue
    if (!ids.has(line.from) || !ids.has(line.to) || kinds.get(line.from) === 'note' || kinds.get(line.to) === 'note') {
      skipped += 1
      continue
    }
    const { from, to, both } = ends(line)
    if (both) unheaded += 1
    const label = bare(line.label)
    push(linesIn, homeOf(from, to), `${ids.get(from)} --> ${ids.get(to)}${label ? ` : ${label}` : ''}`)
  }
  const write = (notes, depth) => {
    const pad = '  '.repeat(depth)
    for (const note of notes) {
      const kind = kinds.get(note.id)
      const id = ids.get(note.id)
      if (kind === 'start' || kind === 'end' || kind === 'note') continue
      if (kind === 'choice' || kind === 'fork' || kind === 'join') {
        out.push(`${pad}state ${id} <<${kind}>>`)
        continue
      }
      const [first = '', ...rest] = textLines(note.text)
      const own = id === first
      if (kind === 'composite') {
        out.push(`${pad}state ${own ? id : `${inQuotes(first)} as ${id}`} {`)
        write(parts.kids(note.id), depth + 1)
        for (const l of notesIn.get(note.id) || []) out.push(...l.map((x) => `${pad}  ${x}`))
        for (const l of linesIn.get(note.id) || []) out.push(`${pad}  ${l}`)
        out.push(`${pad}}`)
      } else out.push(`${pad}${own ? id : `state ${inQuotes(first)} as ${id}`}`)
      for (const l of rest) out.push(`${pad}${id} : ${bare(l)}`)
    }
  }
  write(parts.top, 1)
  for (const l of notesIn.get(null) || []) out.push(...l.map((x) => `  ${x}`))
  for (const l of linesIn.get(null) || []) out.push(`  ${l}`)
  if (loose) warnings.push(`${plural(loose, 'sticky note')} joined to no one state ${loose === 1 ? 'is' : 'are'} written as ${loose === 1 ? 'a state' : 'states'}.`)
  if (unheaded) warnings.push(`${plural(unheaded, 'line')} with no arrow or two ${unheaded === 1 ? 'is' : 'are'} written as a transition from ${unheaded === 1 ? 'its' : 'their'} first note.`)
  if (skipped) warnings.push(`${plural(skipped, 'line')} joining a note or an open end ${skipped === 1 ? 'is' : 'are'} left out.`)
  const states = [...kinds.values()].filter((k) => k !== 'note').length
  return { text: out.join('\n'), counts: { notes: states, lines: [...linesIn.values()].reduce((s, l) => s + l.length, 0), subgraphs: [...kinds.values()].filter((k) => k === 'composite').length, warnings } }
}

// ─── ER diagram ─────────────────────────────────────────────────────────

// Words Mermaid's ER reader takes as keywords where an entity's name goes (its cardinality words too).
const ER_RESERVED = new Set(['direction', 'erdiagram', 'style', 'classdef', 'class', 'end', 'title', 'subgraph', 'acctitle', 'accdescr', 'one', 'many', 'only', 'zero', 'or', 'more', 'to', 'optionally', 'u', 'pk', 'fk', 'uk'])
// A field's type and name as Mermaid's ER reader takes them (its ATTRIBUTE_WORD).
// PK, FK and UK are its keys, never a type or a name.
const ER_WORD = /^(?!(?:PK|FK|UK)$)[*A-Za-z_][A-Za-z0-9\-_[\]()]*$/i
/** A row's words as one field name Mermaid reads: ASCII letters, digits, _ and -, starting with a letter or _. */
const erName = (row) => {
  const name = row.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^[_-]+|(?<![_-])[_-]+$/g, '').slice(0, 60)
  return !name ? 'field' : /^[A-Za-z_]/.test(name) && !/^(PK|FK|UK)$/i.test(name) ? name : `_${name}`
}
const LEFT_OF = Object.fromEntries(Object.entries(ER_LEFT).map(([sym, word]) => [word, sym]))
const RIGHT_OF = Object.fromEntries(Object.entries(ER_RIGHT).map(([sym, word]) => [word, sym]))

export function writeEr(graph, { direction, header }) {
  const parts = partsOf(graph)
  const warnings = []
  const out = [`${header}erDiagram`, dirLine(direction)]
  // An entity's own name may hold a dash (LINE-ITEM), as Mermaid's do.
  const name = namer('E', ER_RESERVED, /^[A-Za-z_][A-Za-z0-9_-]*$/)
  const ids = new Map()
  let coerced = 0
  const entities = graph.notes.filter((n) => !parts.isFrame(n.id))
  for (const note of entities) {
    const [shown = 'Entity', ...rows] = textLines(note.text)
    const { id: entity, own } = name(shown)
    ids.set(note.id, entity)
    const head = own ? entity : `${entity}[${inQuotes(shown)}]`
    const fields = rows.map((row) => {
      const m = row.match(ER_ATTRIBUTE)
      if (m && ER_WORD.test(m[1]) && ER_WORD.test(m[2])) return erRow({ type: m[1], name: m[2], keys: m[3] ? m[3].split(/(?:(?<!\s)\s+)?,\s*/) : [], comment: m[4] ?? '' })
      // Any other row is a string field named from its words, the row itself kept as its comment.
      coerced += 1
      return erRow({ type: 'string', name: erName(row), comment: row })
    })
    if (fields.length) out.push(`  ${head} {`, ...fields.map((f) => `    ${f}`), '  }')
    else out.push(`  ${head} {`, '  }')
  }
  let unknown = 0
  let skipped = 0
  let relations = 0
  for (const line of graph.lines) {
    const a = ids.get(line.from)
    const b = ids.get(line.to)
    if (!a || !b) {
      skipped += 1
      continue
    }
    const { text, tail, head } = readEnds(line.label)
    if (!LEFT_OF[tail] || !RIGHT_OF[head]) unknown += 1
    const left = LEFT_OF[tail] ?? '}o'
    const right = RIGHT_OF[head] ?? 'o{'
    out.push(`  ${a} ${left}${line.dash ? '..' : '--'}${right} ${b} : ${inQuotes(text)}`)
    relations += 1
  }
  const frames = graph.notes.filter((n) => parts.isFrame(n.id)).length
  if (frames) warnings.push(`${plural(frames, 'frame')} ${frames === 1 ? 'is' : 'are'} left out: an ER diagram has no groups.`)
  if (coerced) warnings.push(`${plural(coerced, 'row')} that ${coerced === 1 ? 'is' : 'are'} not a field (type name, then PK, FK or UK and a "comment") ${coerced === 1 ? 'is' : 'are'} written as a string field, its words kept as the comment.`)
  if (unknown) warnings.push(`${plural(unknown, 'line')} without cardinality in words ([exactly one → zero or more]) ${unknown === 1 ? 'is' : 'are'} written as zero or more at both ends.`)
  if (skipped) warnings.push(`${plural(skipped, 'line')} joining a frame or an open end ${skipped === 1 ? 'is' : 'are'} left out.`)
  return { text: out.join('\n'), counts: { notes: entities.length, lines: relations, subgraphs: 0, warnings } }
}

export { CLASS_WORDS }
