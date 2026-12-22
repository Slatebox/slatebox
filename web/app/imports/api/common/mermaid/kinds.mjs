// The Mermaid kinds read beyond flowcharts, mind maps and Gantt charts (parse.mjs):
//   classDiagram, stateDiagram(-v2), erDiagram  notes and lines: a class or an entity is one note
//                                               whose rows are its members or fields
//   C4Context ... C4Deployment, architecture-beta  notes in Living architecture's roles (shapes and
//                                               colors from architecture/roles.mjs); boundaries
//                                               and groups as frames
//   kanban                                      a team board (its columns as lanes, its items as cards)
//   quadrantChart                               an impact x effort board (each point a card at its scores)
// The note-and-line kinds read into the flowchart's model ({ nodes, edges, subgraphs }) with the
// slate shape and look of each note, so plan.mjs draws them as it draws a flowchart. Plain text
// work, safe on the server and in the browser.
import { roleShape, ROLE_LOOKS } from '../architecture/roles.mjs'
import { MERMAID_LIMITS, MermaidError, invalid, tooDeep, tooManyLines, tooManyNotes } from './errors.mjs'
import { decodeEntities } from './text.mjs'

/** Every kind Slatebox reads, as a sentence names them. */
export const MERMAID_KINDS_SAID =
  'flowcharts, mind maps, Gantt charts, class, state, entity relationship (ER), C4 and architecture diagrams, kanban boards and quadrant charts'

// A note's look for a kind's parts. Rows (a class's members, an entity's fields) read from the top left.
export const ROWS_STYLE = Object.freeze({ textXAlign: 'left', textYAlign: 'top' })
// A Mermaid note: a sticky note, joined to what it is about by a dotted line.
export const STICKY_STYLE = Object.freeze({ backgroundColor: '#fff4c2', borderColor: '#d4a017', foregroundColor: '#3b2f00', textXAlign: 'left' })
const DARK = '#1f2937'
// A state diagram's start and end, fork and join: small dark marks with no words (20 is the least a note's side may be).
export const MARK_STYLE = Object.freeze({
  start: { backgroundColor: DARK, borderColor: DARK, foregroundColor: '#ffffff' },
  end: { backgroundColor: DARK, borderColor: '#9ca3af', borderWidth: 5, foregroundColor: '#ffffff' },
  bar: { backgroundColor: DARK, borderColor: DARK, foregroundColor: '#ffffff' },
  choice: { backgroundColor: '#f8fafc', borderColor: DARK, foregroundColor: DARK },
})
export const MARK_SIZE = Object.freeze({ start: { width: 36, height: 36 }, end: { width: 40, height: 40 }, bar: { width: 140, height: 20 }, choice: { width: 60, height: 60 } })

// ─── Line ends written as words ─────────────────────────────────────────
// A slate's line has an arrow or none at each end and one label. A class relation's kind and an
// ER relationship's cardinality are written into that label, in words, so they show on the slate
// and an export writes them back: "extends", "part of: wheels [1 → many]".

export const CLASS_WORDS = Object.freeze({ extension: 'extends', realization: 'implements', composition: 'part of', aggregation: 'belongs to', lollipop: 'provides' })
const WORD_KINDS = Object.fromEntries(Object.entries(CLASS_WORDS).map(([kind, word]) => [word, kind]))

/** A label with the cardinality at each end of its line: `text [tail → head]`. */
export function withEnds(text, tail, head) {
  const t = `${tail ?? ''}`.trim()
  const h = `${head ?? ''}`.trim()
  if (!t && !h) return text
  return `${text ? `${text} ` : ''}[${t} → ${h}]`
}
/** A label read back: { text, tail, head } (tail and head null when it has no ends written). */
export function readEnds(label) {
  const all = `${label ?? ''}`
  // The ends are the last [ ... ] (found from the end, so a long label reads in one pass).
  const open = all.lastIndexOf('[')
  const m = open < 0 ? null : all.slice(open).match(/^\[([^[\]→]*)→([^[\]→]*)\]\s*$/)
  if (!m) return { text: all.trim(), tail: null, head: null }
  return { text: all.slice(0, open).trim(), tail: m[1].trim(), head: m[2].trim() }
}
/** A class line's label read back: { kind, text } (kind: a CLASS_WORDS key, or null). */
export function readClassWord(text) {
  const m = `${text ?? ''}`.match(/^(extends|implements|part of|belongs to|provides)(?::\s*([\s\S]*))?$/)
  return m ? { kind: WORD_KINDS[m[1]], text: (m[2] ?? '').trim() } : { kind: null, text: `${text ?? ''}`.trim() }
}

// ER cardinality: Mermaid's crow's feet, in words.
export const ER_LEFT = Object.freeze({ '|o': 'zero or one', '||': 'exactly one', '}o': 'zero or more', '}|': 'one or more' })
export const ER_RIGHT = Object.freeze({ 'o|': 'zero or one', '||': 'exactly one', 'o{': 'zero or more', '|{': 'one or more' })

// ─── Shared reading ─────────────────────────────────────────────────────

const ID = '[\\p{L}\\p{N}_]+(?:[.\\-][\\p{L}\\p{N}_]+)*'
const unquote = (text) => {
  const t = `${text ?? ''}`.trim()
  return /^"[\s\S]*"$/.test(t) || /^'[\s\S]*'$/.test(t) || /^`[\s\S]*`$/.test(t) ? t.slice(1, -1) : t
}
// Mermaid's <br> and \n in a label are line breaks; entity codes are their characters.
const words = (text) => decodeEntities(unquote(text).replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n')).trim()
const isIgnored = (line, extra = []) =>
  /^(accTitle|accDescr|classDef|class\s|style\s|linkStyle|click\s|link\s|callback\s|cssClass\s|hide\s|scale\s|UpdateElementStyle|UpdateRelStyle|UpdateBoundaryStyle|UpdateLayoutConfig|AddElementTag|AddRelTag|AddBoundaryTag|SHOW_LEGEND|HIDE_STEREOTYPE|LAYOUT_)/.test(line) ||
  extra.some((re) => re.test(line))

/** A store of notes, lines and frames that checks the slate's limits as it grows. */
function drawing() {
  const nodes = new Map()
  const edges = []
  const subgraphs = []
  const count = () => nodes.size + subgraphs.length
  return {
    nodes,
    edges,
    subgraphs,
    node(id, fields) {
      if (!nodes.has(id)) {
        if (count() >= MERMAID_LIMITS.notes) throw tooManyNotes()
        nodes.set(id, { id, text: id, shape: 'square', slateShape: 'rectangle', ...fields })
      }
      return nodes.get(id)
    },
    edge(edge) {
      if (edges.length >= MERMAID_LIMITS.lines) throw tooManyLines()
      edges.push({ text: '', type: 'arrow_point', stroke: 'normal', length: 1, ...edge })
    },
    frame(frame) {
      if (count() >= MERMAID_LIMITS.notes) throw tooManyNotes()
      subgraphs.push({ direction: null, ...frame })
      return subgraphs.at(-1)
    },
    framed: (id) => subgraphs.find((s) => s.id === id) ?? null,
    /** Refuses a name already given to a part or a frame here (else one of them would be lost). */
    unused(id, what, at) {
      const other = nodes.has(id) ? 'a part' : subgraphs.some((s) => s.id === id) ? 'a frame' : null
      if (other) throw invalid(`${id} already names ${other} here; give this ${what} its own name.`, at)
    },
  }
}

// A link Mermaid puts on a part (click, link, $link): https and http only, as a flowchart's click.
const webLink = (url) => (/^https?:\/\/\S+$/i.test(`${url ?? ''}`.trim()) ? `${url}`.trim() : null)

function model(type, d, { direction = 'TB', title = null, warnings = [] } = {}) {
  const frameIds = new Set(d.subgraphs.map((s) => s.id))
  return {
    type,
    direction,
    ...(title && { title }),
    nodes: [...d.nodes.values()].filter((n) => !frameIds.has(n.id)),
    edges: d.edges,
    subgraphs: d.subgraphs,
    warnings,
  }
}

const DIRECTIONS = { TB: 'TB', TD: 'TB', BT: 'BT', LR: 'LR', RL: 'RL' }

// ─── Class diagram ──────────────────────────────────────────────────────

const CLASS_NAME = '(`[^`]+`|[\\p{L}\\p{N}_$~]+)'
const CLASS_REL = new RegExp(
  `^${CLASS_NAME}\\s*(?:"([^"]*)"\\s*)?(<\\||\\*|o|<|\\(\\))?(--|\\.\\.)(\\|>|\\*|o|>|\\(\\))?\\s*(?:"([^"]*)"\\s*)?${CLASS_NAME}\\s*(?::\\s*(.*))?$`,
  'u'
)
const MARKER = { '<|': 'extension', '|>': 'extension', '*': 'composition', o: 'aggregation', '<': 'arrow', '>': 'arrow', '()': 'lollipop' }
/** A class name as shown: generics (~T~) as <T>, a `quoted name` without its marks. */
const className = (raw) => unquote(raw).replace(/~([^~]*)~/g, '<$1>')
const classKey = (raw) => unquote(raw).replace(/~[^~]*~/g, '')

function parseClass(lines, head) {
  const d = drawing()
  const classes = new Map()
  const warnings = []
  let direction = 'TB'
  let block = null // the class whose { ... } is open
  let namespace = null
  let notes = 0
  const ensure = (raw, line) => {
    const key = classKey(raw)
    if (!classes.has(key)) {
      const node = d.node(key, { text: className(raw), slateStyle: ROWS_STYLE, line })
      classes.set(key, { key, name: className(raw), annotation: null, members: [], node })
      if (namespace) namespace.nodes.push(key)
    }
    return classes.get(key)
  }
  const member = (cls, text) => {
    const m = text.trim()
    // Entity codes (#58; for a colon) are their characters, as Mermaid shows them.
    if (m) cls.members.push(decodeEntities(m.replace(/~([^~]*)~/g, '<$1>')))
  }
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if (block) {
      if (line === '}') block = null
      else if ((m = line.match(/^<<(.+)>>$/))) block.annotation = m[1].trim()
      else {
        // A member may close the block on its line: `+run() }`.
        const closing = line.endsWith('}')
        member(block, closing ? line.slice(0, -1) : line)
        if (closing) block = null
      }
      continue
    }
    if (line === '}') {
      if (!namespace) throw invalid('This } closes nothing.', at)
      namespace = null
    } else if ((m = line.match(/^direction\s+(\w+)$/))) direction = DIRECTIONS[m[1].toUpperCase()] || direction
    else if ((m = line.match(/^namespace\s+(\S+)\s*\{$/u))) {
      if (namespace) throw tooDeep()
      // A namespace written twice is one namespace, as Mermaid reads it.
      namespace = d.framed(`namespace:${m[1]}`) ?? d.frame({ id: `namespace:${m[1]}`, title: m[1], nodes: [], line: at })
    } else if ((m = line.match(new RegExp(`^class\\s+${CLASS_NAME}(?:\\s*\\["([^"]*)"\\])?(?:\\s*:::\\s*[\\w-]+)?\\s*(\\{)?\\s*(.*)$`, 'u')))) {
      const cls = ensure(m[1], at)
      // A class written inside a namespace is in it, wherever a line named it first.
      if (namespace && !d.subgraphs.some((f) => f.nodes.includes(cls.key))) namespace.nodes.push(cls.key)
      if (m[2] !== undefined) cls.name = words(m[2])
      if (m[3]) {
        const rest = m[4].trim()
        if (rest.endsWith('}')) for (const part of rest.slice(0, -1).split(/(?:(?<!\s)\s+)?;\s*/)) member(cls, part)
        else {
          if (rest) member(cls, rest)
          block = cls
        }
      } else if (m[4].trim()) throw invalid(`Couldn't read "${line}" as a class.`, at)
    } else if ((m = line.match(new RegExp(`^<<(.+)>>\\s*${CLASS_NAME}$`, 'u')))) ensure(m[2], at).annotation = m[1].trim()
    else if ((m = line.match(new RegExp(`^(?:click\\s+${CLASS_NAME}\\s+href|link\\s+${CLASS_NAME})\\s+"([^"]*)"`, 'u')))) {
      const url = webLink(m[3])
      if (url) ensure(m[1] ?? m[2], at).node.link = url
      else warnings.push(`The link on ${classKey(m[1] ?? m[2])} is not a web address and is left out.`)
    }
    else if ((m = line.match(/^note\s+for\s+(\S+)\s+"([\s\S]*)"$/u)) || (m = line.match(/^note\s+"([\s\S]*)"$/u))) {
      notes += 1
      const id = `note ${notes}`
      const text = words(m.length === 3 ? m[2] : m[1])
      d.node(id, { text, slateStyle: STICKY_STYLE, line: at, role: 'note' })
      if (m.length === 3) {
        ensure(m[1], at)
        d.edge({ from: id, to: classKey(m[1]), type: 'arrow_open', stroke: 'dotted' })
      }
    } else if ((m = line.match(CLASS_REL))) {
      const [, a, cardA, type1, link, type2, cardB, b, label] = m
      ensure(a, at)
      ensure(b, at)
      const markA = MARKER[type1] ?? null
      const markB = MARKER[type2] ?? null
      const dotted = link === '..'
      // The line points at the marked end; the kind of the mark is a word on it.
      let from = classKey(a)
      let to = classKey(b)
      let tail = cardA
      let headCard = cardB
      let type = 'arrow_open'
      if (markA && markB) type = 'double_arrow_point'
      else if (markA) {
        ;[from, to, tail, headCard] = [to, from, cardB, cardA]
        type = 'arrow_point'
      } else if (markB) type = 'arrow_point'
      const mark = markA ?? markB
      let word = null
      if (mark === 'extension') word = dotted ? CLASS_WORDS.realization : CLASS_WORDS.extension
      else if (mark && mark !== 'arrow') word = CLASS_WORDS[mark]
      const text = [word, label ? words(label) : ''].filter(Boolean).join(': ')
      d.edge({ from, to, text: withEnds(text, tail, headCard), type, stroke: dotted ? 'dotted' : 'normal' })
    } else if ((m = line.match(new RegExp(`^${CLASS_NAME}\\s*:\\s*(.*)$`, 'u')))) {
      const cls = ensure(m[1], at)
      if (/^<<.+>>$/.test(m[2].trim())) cls.annotation = m[2].trim().slice(2, -2).trim()
      else member(cls, m[2])
    } else if ((m = line.match(new RegExp(`^${CLASS_NAME}(?:\\s*:::\\s*[\\w-]+)?$`, 'u')))) ensure(m[1], at)
    else if (isIgnored(line, [/^title\s/])) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in a class diagram.`, at)
  }
  if (block) throw invalid(`The class ${block.name} opens { but never closes with }.`)
  if (namespace) throw invalid(`The namespace ${namespace.title} opens { but never closes with }.`, namespace.line)
  if (!classes.size) throw invalid('This class diagram has no classes yet.', head + 1)
  for (const cls of classes.values()) cls.node.text = [cls.annotation && `<<${cls.annotation}>>`, cls.name, ...cls.members].filter(Boolean).join('\n')
  return model('class', d, { direction, warnings })
}

// ─── State diagram ──────────────────────────────────────────────────────

const STATE_ID = `(\\[\\*\\]|${ID})`

function parseState(lines, head) {
  const d = drawing()
  const warnings = []
  const states = new Map()
  const stack = [] // open composite states
  let direction = 'TB'
  let notes = 0
  let regions = false
  const scope = () => stack.at(-1) ?? null
  const place = (id) => {
    const open = scope()
    if (open && !open.nodes.includes(id)) open.nodes.push(id)
  }
  const state = (raw, at, end = false) => {
    if (raw === '[*]') {
      const open = scope()
      const kind = end ? 'end' : 'start'
      const id = `[*]${kind}${open ? `@${open.id}` : ''}`
      if (!d.nodes.has(id)) {
        d.node(id, { text: '', slateShape: 'circle', slateStyle: MARK_STYLE[kind], size: MARK_SIZE[kind], role: kind, line: at })
        place(id)
      }
      return id
    }
    if (!states.has(raw)) {
      states.set(raw, { id: raw, label: raw, descriptions: [] })
      d.node(raw, { text: raw, slateShape: 'roundedrectangle', line: at })
      place(raw)
    }
    return raw
  }
  const mark = (id, kind, at) => {
    state(id, at)
    const node = d.nodes.get(id)
    const look = kind === 'choice' ? 'choice' : 'bar'
    Object.assign(node, { text: '', slateShape: kind === 'choice' ? 'diamond' : 'rectangle', slateStyle: MARK_STYLE[look], size: MARK_SIZE[look], role: kind })
  }
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if (line === '}') {
      if (!stack.length) throw invalid('This } closes no state.', at)
      stack.pop()
    } else if (line === '--') regions = true
    else if ((m = line.match(/^direction\s+(\w+)$/))) {
      const dir = DIRECTIONS[m[1].toUpperCase()] || null
      if (stack.length) scope().direction = dir
      else if (dir) direction = dir
    } else if ((m = line.match(new RegExp(`^note\\s+(left|right)\\s+of\\s+(${ID})\\s*(?::\\s*(.*))?$`, 'u')))) {
      const target = state(m[2], at)
      let text = m[3]
      if (text === undefined) {
        const body = []
        for (index += 1; index < lines.length && !/^\s*end\s+note\s*$/.test(lines[index]); index += 1) body.push(lines[index].trim())
        if (index >= lines.length) throw invalid('A note opens here but never closes with end note.', at)
        text = body.join('\n')
      }
      notes += 1
      const id = `note ${notes}`
      d.node(id, { text: words(text), slateStyle: STICKY_STYLE, role: 'note', side: m[1], line: at })
      place(id)
      d.edge({ from: id, to: target, type: 'arrow_open', stroke: 'dotted' })
    } else if ((m = line.match(new RegExp(`^state\\s+"([^"]*)"\\s+as\\s+(${ID})\\s*(\\{)?$`, 'u')))) {
      const id = state(m[2], at)
      states.get(id).label = words(m[1])
      if (m[3]) open(id, at)
    } else if ((m = line.match(new RegExp(`^state\\s+(${ID})(?:\\s*<<(fork|join|choice)>>)?(?:\\s*(\\{))?$`, 'u')))) {
      const id = state(m[1], at)
      if (m[2]) mark(id, m[2], at)
      if (m[3]) open(id, at)
    } else if ((m = line.match(new RegExp(`^state\\s+(${ID})\\s*:\\s*(.*)$`, 'u')))) states.get(state(m[1], at)).descriptions.push(words(m[2]))
    else if ((m = line.match(new RegExp(`^${STATE_ID}(?::::[\\w-]+)?\\s*-->\\s*${STATE_ID}(?::::[\\w-]+)?\\s*(?::\\s*(.*))?$`, 'u')))) {
      const from = state(m[1], at)
      const to = state(m[2], at, true)
      d.edge({ from, to, text: m[3] ? words(m[3]) : '' })
    } else if ((m = line.match(new RegExp(`^(${ID})\\s*:\\s*(.*)$`, 'u')))) states.get(state(m[1], at)).descriptions.push(words(m[2]))
    else if ((m = line.match(new RegExp(`^(${ID})(?::::[\\w-]+)?$`, 'u')))) state(m[1], at)
    else if (isIgnored(line, [/^title\s/])) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in a state diagram.`, at)
  }
  function open(id, at) {
    if (stack.length >= MERMAID_LIMITS.depth) throw tooDeep()
    const frame = d.subgraphs.find((s) => s.id === id) ?? d.frame({ id, title: id, nodes: [], line: at })
    stack.push(frame)
  }
  if (stack.length) throw invalid(`The state ${stack.at(-1).id} opens { but never closes with }.`, stack.at(-1).line)
  if (!d.nodes.size) throw invalid('This state diagram has no states yet.', head + 1)
  const frames = new Set(d.subgraphs.map((s) => s.id))
  for (const s of states.values()) {
    const text = [s.label, ...s.descriptions].join('\n')
    if (frames.has(s.id)) d.subgraphs.find((f) => f.id === s.id).title = text
    else if (!d.nodes.get(s.id).role) d.nodes.get(s.id).text = text
  }
  // A composite state's members are drawn in its frame; never in a frame inside, too.
  const claimed = new Set()
  for (const frame of [...d.subgraphs].reverse()) {
    frame.nodes = frame.nodes.filter((id) => !claimed.has(id) && id !== frame.id)
    frame.nodes.forEach((id) => claimed.add(id))
  }
  if (regions) warnings.push('Parallel regions (--) are drawn together in one frame.')
  return model('state', d, { direction, warnings })
}

// ─── Entity relationship diagram ────────────────────────────────────────

const ER_NAME = '("[^"]+"|[\\p{L}\\p{N}_][\\p{L}\\p{N}_\\-]*)'
const ER_REL = new RegExp(`^${ER_NAME}\\s*(\\|o|\\|\\||\\}o|\\}\\|)(--|\\.\\.)(o\\||\\|\\||o\\{|\\|\\{)\\s*${ER_NAME}\\s*:\\s*(.*)$`, 'u')
export const ER_ATTRIBUTE = /^(\S+)\s+(\S+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"([^"]*)")?\s*$/
/** An attribute as one row of its entity's note: `type name PK, FK "comment"`. */
// A comment is quoted as Mermaid reads one: its own quotes as ' (Mermaid's comment holds no ").
export const erRow = ({ type, name, keys = [], comment = '' }) => [type, name, keys.length ? keys.join(', ') : '', comment ? `"${`${comment}`.replace(/"/g, "'").replace(/\s+/g, ' ')}"` : ''].filter(Boolean).join(' ')

function parseEr(lines, head) {
  const d = drawing()
  const entities = new Map()
  let direction = 'TB'
  let block = null
  const ensure = (raw, at, alias) => {
    const key = unquote(raw)
    if (!entities.has(key)) entities.set(key, { key, name: key, rows: [], node: d.node(key, { text: key, slateStyle: ROWS_STYLE, line: at }) })
    if (alias) entities.get(key).name = words(alias)
    return entities.get(key)
  }
  const attribute = (entity, line, at) => {
    const m = line.match(ER_ATTRIBUTE)
    if (!m) throw invalid(`Couldn't read "${line.slice(0, 60)}" as a field (type name, then PK, FK or UK and a "comment").`, at)
    entity.rows.push(erRow({ type: m[1], name: m[2], keys: m[3] ? m[3].split(/\s*,\s*/) : [], comment: m[4] ?? '' }))
  }
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if (block) {
      if (line === '}') block = null
      else attribute(block, line, at)
      continue
    }
    if ((m = line.match(/^direction\s+(\w+)$/))) direction = DIRECTIONS[m[1].toUpperCase()] || direction
    else if ((m = line.match(ER_REL))) {
      const [, a, left, link, right, b, label] = m
      ensure(a, at)
      ensure(b, at)
      d.edge({ from: unquote(a), to: unquote(b), type: 'arrow_open', stroke: link === '..' ? 'dotted' : 'normal', text: withEnds(words(label), ER_LEFT[left], ER_RIGHT[right]) })
    } else if ((m = line.match(new RegExp(`^${ER_NAME}(?:\\s*\\[(\\s*"[^"]*"\\s*|[^\\]]*)\\])?(?:\\s*:::\\s*[\\w-]+)?\\s*(\\{)?\\s*(.*)$`, 'u')))) {
      const entity = ensure(m[1], at, m[2]?.trim())
      const rest = m[4].trim()
      if (m[3]) {
        if (rest === '}') continue
        if (rest.endsWith('}')) {
          for (const part of rest.slice(0, -1).split(/(?:(?<!\s)\s+)?;\s*/).filter(Boolean)) attribute(entity, part, at)
          continue
        }
        if (rest) attribute(entity, rest, at)
        block = entity
      } else if (rest) throw invalid(`Couldn't read "${line.slice(0, 60)}" in an ER diagram (A ||--o{ B : label).`, at)
    } else if (isIgnored(line, [/^title\s/])) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in an ER diagram.`, at)
  }
  if (block) throw invalid(`The entity ${block.name} opens { but never closes with }.`)
  if (!entities.size) throw invalid('This ER diagram has no entities yet.', head + 1)
  for (const e of entities.values()) e.node.text = [e.name, ...e.rows].join('\n')
  return model('er', d, { direction })
}

// ─── C4 ─────────────────────────────────────────────────────────────────

/** A part's look in Living architecture's roles: its shape, colors and size. Outside parts are dashed and gray. */
export function roleLook(role, { outside = false } = {}) {
  const look = ROLE_LOOKS[role] || ROLE_LOOKS.service
  const colors = outside ? ROLE_LOOKS.external.colors : look.colors
  return {
    slateShape: roleShape(role),
    slateStyle: { ...colors, ...(outside || look.dashed ? { borderStyle: 'dashed' } : {}) },
    minSize: look.size,
    role,
  }
}

// What each C4 element is, and which of its arguments is the technology.
const C4_ELEMENTS = {
  Person: ['actor', false], System: ['service', false], SystemDb: ['database', false], SystemQueue: ['queue', false],
  Container: ['service', true], ContainerDb: ['database', true], ContainerQueue: ['queue', true],
  Component: ['module', true], ComponentDb: ['database', true], ComponentQueue: ['queue', true],
  Node: ['container', true], Node_L: ['container', true], Node_R: ['container', true], Deployment_Node: ['container', true],
}
const C4_BOUNDARIES = new Set(['Boundary', 'Enterprise_Boundary', 'System_Boundary', 'Container_Boundary', 'Node', 'Node_L', 'Node_R', 'Deployment_Node'])
const C4_RELATIONS = /^(Bi)?Rel(Index)?(_Back)?(?:_(?:Neighbor|U|Up|D|Down|L|Left|R|Right))?$/

/** A macro's arguments: comma separated, "quoted" or bare; named ones ($tags="x") left out (c4Named reads them). */
function c4Args(text, at) {
  const out = []
  let i = 0
  while (i < text.length) {
    while (text[i] === ' ' || text[i] === '\t') i += 1
    let value = ''
    if (text[i] === '"') {
      const end = text.indexOf('"', i + 1)
      if (end < 0) throw invalid('A quoted value never ends.', at)
      value = text.slice(i + 1, end)
      i = end + 1
      while (i < text.length && text[i] !== ',') i += 1
    } else {
      const end = text.indexOf(',', i)
      value = text.slice(i, end < 0 ? text.length : end).trim()
      i = end < 0 ? text.length : end
    }
    i += 1
    out.push(value)
  }
  return out.filter((v) => !/^\$\w+\s*=/.test(v))
}
/** A macro's named argument ($link="https://..."), or null. */
function c4Named(text, name) {
  const m = text.match(new RegExp(`\\$${name}\\s*=\\s*"([^"]*)"`))
  return m ? m[1] : null
}

function parseC4(lines, head) {
  const d = drawing()
  const warnings = []
  const stack = []
  let title = null
  const place = (id) => {
    if (stack.length) stack.at(-1).nodes.push(id)
  }
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if (line === '}') {
      if (!stack.length) throw invalid('This } closes no boundary.', at)
      stack.pop()
    } else if ((m = line.match(/^title\s+(.*)$/))) title = words(m[1])
    else if ((m = line.match(/^(\w+)\s*\((.*)\)(?:\s*(\{))?$/))) {
      const [, macro, inside, opens] = m
      const args = c4Args(inside, at)
      const base = macro.replace(/_Ext$/, '')
      const outside = macro.endsWith('_Ext')
      if (opens && C4_BOUNDARIES.has(base)) {
        if (stack.length >= MERMAID_LIMITS.depth) throw tooDeep()
        const [id, label, type] = args
        if (!id) throw invalid(`${macro} needs a name.`, at)
        d.unused(id, 'boundary', at)
        const frame = d.frame({ id, title: [words(label || id), type && `[${words(type)}]`].filter(Boolean).join('\n'), nodes: [], line: at })
        place(id)
        stack.push(frame)
      } else if (Object.hasOwn(C4_ELEMENTS, base)) {
        const [role, withTech] = C4_ELEMENTS[base]
        const [id, label, third, fourth] = args
        if (!id) throw invalid(`${macro} needs a name.`, at)
        d.unused(id, 'element', at)
        const tech = withTech ? third : null
        const description = withTech ? fourth : third
        const text = [words(label || id), tech && `[${words(tech)}]`, description && words(description)].filter(Boolean).join('\n')
        const link = c4Named(inside, 'link')
        d.node(id, { text, line: at, ...roleLook(outside && role === 'service' ? 'external' : role, { outside }), ...(webLink(link) && { link: webLink(link) }) })
        if (link && !webLink(link)) warnings.push(`The link on ${id} is not a web address and is left out.`)
        place(id)
      } else if ((m = macro.match(C4_RELATIONS))) {
        const [, both, indexed, back] = m
        const list = indexed ? args.slice(1) : args
        let [from, to, label, tech] = list
        if (!from || !to) throw invalid(`${macro} needs two ends.`, at)
        if (back) [from, to] = [to, from]
        const text = [label && words(label), tech && `[${words(tech)}]`].filter(Boolean).join(' ')
        d.edge({ from, to, text, type: both ? 'double_arrow_point' : 'arrow_point' })
      } else if (isIgnored(macro)) continue
      else throw invalid(`Slatebox doesn't know the C4 element ${macro}.`, at)
    } else if (isIgnored(line)) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in a C4 diagram.`, at)
  }
  if (stack.length) throw invalid(`The boundary ${stack.at(-1).id} opens { but never closes with }.`, stack.at(-1).line)
  if (!d.nodes.size && !d.subgraphs.length) throw invalid('This C4 diagram has no elements yet.', head + 1)
  const known = new Set([...d.nodes.keys(), ...d.subgraphs.map((s) => s.id)])
  const lost = d.edges.filter((e) => !known.has(e.from) || !known.has(e.to)).length
  if (lost) warnings.push(`${lost} relation${lost === 1 ? ' names' : 's name'} an element that is not drawn, left out.`)
  d.edges.splice(0, d.edges.length, ...d.edges.filter((e) => known.has(e.from) && known.has(e.to)))
  return model('c4', d, { direction: 'TB', title, warnings })
}

// ─── Architecture (architecture-beta) ───────────────────────────────────

// Mermaid's built-in icons and common icon names, as Living architecture's roles.
const ICON_ROLES = [
  [/^(database|db)$|sql|dynamo|rds|postgres|mongo|aurora|cosmos/, 'database'],
  [/^disk$|s3|bucket|blob|storage/, 'objectstore'],
  [/^server$|ec2|vm|compute|host/, 'container'],
  [/^internet$/, 'external'],
  [/^cloud$/, 'cdn'],
  [/lambda|function/, 'function'],
  [/queue|sqs|pubsub|bus/, 'queue'],
  [/kafka|kinesis|stream/, 'stream'],
  [/cache|redis|memcache/, 'cache'],
  [/gateway|api-?gw/, 'gateway'],
  [/auth|cognito|identity|iam/, 'auth'],
  [/cdn|cloudfront/, 'cdn'],
  [/user|person|people/, 'actor'],
]
export const iconRole = (icon) => {
  const name = `${icon ?? ''}`.toLowerCase().replace(/^[\w-]+:/, (prefix) => (prefix === 'logos:' || prefix === 'mdi:' ? '' : prefix))
  return ICON_ROLES.find(([re]) => re.test(name))?.[1] ?? 'service'
}

// (An id may hold the dash a line is drawn with, so its length is bounded.)
const ARCH_ID = '([\\w-]{1,200})'
const ARCH_ITEM = new RegExp(`^(group|service)\\s+${ARCH_ID}(?:\\s*\\(([^)]*)\\))?(?:\\s*\\[([^\\]]*)\\])?(?:\\s+in\\s+${ARCH_ID})?$`)
const ARCH_JUNCTION = new RegExp(`^junction\\s+${ARCH_ID}(?:\\s+in\\s+${ARCH_ID})?$`)
// an edge's start: from{group}:R -[label]-> L:   (the name it goes to is read from the line's end)
const ARCH_FROM = new RegExp(`^${ARCH_ID}(?:\\{group\\})?(?::[LRTB])?\\s*(<)?-(?:\\[([^\\]]*)\\]-|-)(>)?\\s*(?:[LRTB]:)?$`)
const ARCH_TO = /(?<![\w-])([\w-]+)(?:\{group\})?$/

// (both ends have an id's length)
const archEnds = (edge) => (edge.from.length <= 200 && edge.to.length <= 200 ? edge : null)

/** One edge line: → { from, to, back, ahead, label } | null */
function archEdge(line) {
  const last = line.match(ARCH_TO)
  if (!last) return null
  const name = last[1]
  // a--b: all of it reads as one name, so the last -- parts it
  if (!last.index) {
    const at = name.lastIndexOf('--', name.length - 3)
    return at > 0 ? archEnds({ from: name.slice(0, at), to: name.slice(at + 2) }) : null
  }
  // the last run of name letters may begin with the line's own marks: R--b
  for (const own of [3, 2, 1, 0]) {
    const m = name.length > own && line.slice(0, last.index + own).match(ARCH_FROM)
    if (m) return archEnds({ from: m[1], to: name.slice(own), back: m[2], label: m[3], ahead: m[4] })
  }
  return null
}

function parseArchitecture(lines, head) {
  const d = drawing()
  const parents = []
  let title = null
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if ((m = line.match(/^title\s+(.*)$/))) title = words(m[1])
    else if ((m = line.match(ARCH_ITEM))) {
      const [, what, id, icon, label, parent] = m
      d.unused(id, what, at)
      if (what === 'group') d.frame({ id, title: words(label || id), nodes: [], line: at })
      else d.node(id, { text: words(label || id), line: at, ...roleLook(iconRole(icon)) })
      if (parent) parents.push([id, parent, at])
    } else if ((m = line.match(ARCH_JUNCTION))) {
      d.unused(m[1], 'junction', at)
      d.node(m[1], { text: '', slateShape: 'circle', slateStyle: MARK_STYLE.start, size: { width: 20, height: 20 }, role: 'junction', line: at })
      if (m[2]) parents.push([m[1], m[2], at])
    } else if ((m = archEdge(line))) {
      const { back, label, ahead } = m
      let { from, to } = m
      let type = 'arrow_open'
      if (back && ahead) type = 'double_arrow_point'
      else if (ahead) type = 'arrow_point'
      else if (back) {
        ;[from, to] = [to, from]
        type = 'arrow_point'
      }
      d.edge({ from, to, type, text: label ? words(label) : '' })
    } else if (isIgnored(line)) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in an architecture diagram.`, at)
  }
  if (!d.nodes.size && !d.subgraphs.length) throw invalid('This architecture diagram has no services yet.', head + 1)
  const frames = new Map(d.subgraphs.map((s) => [s.id, s]))
  for (const [id, parent, at] of parents) {
    const frame = frames.get(parent)
    if (!frame) throw invalid(`${id} is in ${parent}, which is not a group here.`, at)
    frame.nodes.push(id)
  }
  const known = new Set([...d.nodes.keys(), ...frames.keys()])
  const missing = d.edges.find((e) => !known.has(e.from) || !known.has(e.to))
  if (missing) throw invalid(`A line joins ${known.has(missing.from) ? missing.to : missing.from}, which is not a service, junction or group here.`)
  return model('architecture', d, { direction: 'LR', title })
}

// ─── Kanban ─────────────────────────────────────────────────────────────

/** Item text: `id[label]`, `[label]` or a bare label, with any @{ key: value } after it. */
function kanbanItem(content, at) {
  let text = content
  const meta = {}
  const whole = text.trimEnd()
  const from = whole.endsWith('}') ? whole.indexOf('@{', whole.lastIndexOf('}', whole.length - 2) + 1) : -1
  if (from >= 0) {
    text = whole.slice(0, from).trim()
    for (const part of whole.slice(from + 2, -1).split(',')) {
      const kv = part.match(/^\s*([\w-]+)\s*:([\s\S]*)$/)
      const value = kv?.[2].trim()
      if (value && !/[\n\r\u2028\u2029]/.test(value)) meta[kv[1]] = unquote(value)
    }
  }
  const m = text.match(/^([^[\s]*)\s*\[([\s\S]*)\]$/)
  if (m) return { id: m[1] || null, text: words(m[2]), meta, line: at }
  if (!text) throw invalid('An item has no words.', at)
  return { id: /^[\w-]+$/.test(text) ? text : null, text: words(text), meta, line: at }
}

function parseKanban(lines, head) {
  const columns = []
  let columnIndent = null
  let count = 0
  for (let index = head + 1; index < lines.length; index += 1) {
    const raw = lines[index].replace(/\t/g, '    ')
    if (!raw.trim()) continue
    const at = index + 1
    const indent = raw.length - raw.trimStart().length
    if (columnIndent === null) columnIndent = indent
    if (count >= MERMAID_LIMITS.notes) throw tooManyNotes()
    count += 1
    const item = kanbanItem(raw.trim(), at)
    if (indent <= columnIndent) columns.push({ ...item, cards: [] })
    else {
      if (!columns.length) throw invalid('An item sits under no column.', at)
      columns.at(-1).cards.push(item)
    }
  }
  if (!columns.length) throw invalid('This kanban board has no columns yet.', head + 1)
  return { type: 'kanban', columns, warnings: [] }
}

// ─── Quadrant chart ─────────────────────────────────────────────────────

function parseQuadrant(lines, head) {
  const chart = { type: 'quadrant', title: null, xAxis: null, yAxis: null, quadrants: {}, points: [], warnings: [] }
  const axis = (text) => {
    const [low, high] = text.split('-->').map((side) => side.trim())
    return { low: words(low ?? ''), high: words(high ?? '') }
  }
  for (let index = head + 1; index < lines.length; index += 1) {
    const line = lines[index].trim()
    const at = index + 1
    if (!line) continue
    let m
    if ((m = line.match(/^title\s+(.*)$/))) chart.title = words(m[1])
    else if ((m = line.match(/^x-axis\s+(.*)$/))) chart.xAxis = axis(m[1])
    else if ((m = line.match(/^y-axis\s+(.*)$/))) chart.yAxis = axis(m[1])
    else if ((m = line.match(/^quadrant-([1-4])\s+(.*)$/))) chart.quadrants[m[1]] = words(m[2])
    else if ((m = line.match(/:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/)) && m.index > 0) {
      const x = Number(m[1])
      const y = Number(m[2])
      if (![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) throw invalid('A point sits at [x, y], each from 0 to 1.', at)
      if (chart.points.length >= MERMAID_LIMITS.notes) throw tooManyNotes()
      chart.points.push({ name: words(line.slice(0, m.index).trimEnd().replace(/:::[\w-]+$/, '')), x, y, line: at })
    } else if (isIgnored(line)) continue
    else throw invalid(`Couldn't read "${line.slice(0, 60)}" in a quadrant chart.`, at)
  }
  return chart
}

/** The kinds kinds.mjs reads: a header and its reader (lines, the header's line index, the header). */
export const KIND_READERS = [
  [/^classDiagram(-v2)?\b/, parseClass],
  [/^stateDiagram(-v2)?\b/, parseState],
  [/^erDiagram\b/, parseEr],
  [/^C4(Context|Container|Component|Dynamic|Deployment)\b/, parseC4],
  [/^architecture(-beta)?\b/, parseArchitecture],
  [/^kanban\b/, parseKanban],
  [/^quadrantChart\b/, parseQuadrant],
]

/** The kinds read as notes and lines (into the flowchart's model). */
export const DRAWN_KINDS = Object.freeze(['class', 'state', 'er', 'c4', 'architecture'])
/** The kinds drawn as a smart component's board. */
export const BOARD_KINDS = Object.freeze(['kanban', 'quadrant'])

export { MermaidError }
