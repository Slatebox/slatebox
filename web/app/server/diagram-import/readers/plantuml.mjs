// PlantUML, the diagrams that are boxes and arrows: component, use case, deployment, state and
// simple activity diagrams (A --> B : label, [Component], (Use case), actor, node "X" { } as a
// frame, dashed and dotted arrows), and mind maps and work breakdowns (@startmindmap, @startwbs)
// as mind maps. Sequence, class, Gantt and the other kinds are refused by name. Preprocessor lines
// (!include, !define ...) are never followed or run. No positions: laid out again.
import { checkTime } from '../budget.mjs'
import { appendText, checkCounts, cleanText, color, IMPORT_LIMITS, refuse } from '../common.mjs'

export function sniffPlantUml(text) {
  return /^\s*(?:'[^\n]*\n\s*)*@start(uml|mindmap|wbs)\b/i.test(text)
}

const OTHER = [
  [/^@start(gantt)\b/i, 'Gantt chart'],
  [/^@start(json|yaml)\b/i, 'data diagram'],
  [/^@start(salt)\b/i, 'wireframe'],
  [/^@start(ditaa|dot|math|latex|chen|ebnf|regex|chronology|board|files|creole|sdl|nwdiag)\b/i, 'diagram of another kind'],
]
const SEQUENCE = /^(participant|activate|deactivate|autonumber|alt|loop|opt|par|ref over|return|destroy|create)\b/i
const CLASS = /^(class|abstract(\s+class)?|enum|annotation|struct|object|map|json)\s+\S/i
const BRANCHING = /^(if\s*\(|elseif|while\s*\(|endwhile|repeat\b|fork\b|split\b|switch\s*\(|endif|end fork)/i

const SHAPES = {
  component: 'rectangle', usecase: 'ellipse', actor: 'circle', node: 'rectangle', rectangle: 'rectangle', database: 'roundedrectangle',
  queue: 'roundedrectangle', cloud: 'ellipse', artifact: 'rectangle', interface: 'circle', state: 'roundedrectangle', agent: 'rectangle',
  storage: 'roundedrectangle', file: 'rectangle', folder: 'rectangle', frame: 'rectangle', package: 'rectangle', card: 'rectangle',
  boundary: 'circle', control: 'circle', entity: 'circle', label: 'rectangle', hexagon: 'hexagon', stack: 'rectangle', person: 'circle',
  process: 'roundedrectangle', action: 'roundedrectangle', collections: 'rectangle',
}
const FRAMES = new Set(['package', 'node', 'rectangle', 'folder', 'frame', 'cloud', 'database', 'component', 'state', 'card', 'together', 'namespace'])

// A bare name may hold dots (a.b) but never starts or ends with one, so a run of dots is the
// arrow's alone: no line can be matched in more than one way (which would take exponential time).
const ID = String.raw`(?:\[\*\]|\[[^\]\n]{1,500}\]|\([^)\n]{1,500}\)|:[^:\n]{1,500}:|"[^"\n]{1,500}"|[\p{L}\p{N}_$](?:[\p{L}\p{N}_.$]{0,248}[\p{L}\p{N}_$])?)`
// An arrow: ends (<, *, o, #, x, }, +, ^, |>), a body of -, . or = with an optional [style] or
// direction inside (the body's second part only after it, so its dashes split one way only).
const ARROW = String.raw`(<\|?|[*o#x}+^])?([-.=]+(?:(?:\[[^\]\n]*\]|left|right|up|down|le|ri|do|l|r|u|d)[-.=]*)?)(\|?>|[*o#x{+^])?`
// A line longer than this is no diagram statement PlantUML users write: skipped, never matched.
const MAX_LINE = 2000
// With more than this many characters in lines it does not read, a file is not one of these diagrams.
const MAX_UNREAD = 500000
// Nor one with more lines than this, empty ones and comments among them.
const MAX_LINES = 200000
const RELATION = new RegExp(String.raw`^(${ID})\s*(?:"[^"]*"\s*)?${ARROW}\s*(?:"[^"]*"\s*)?(${ID})\s*(?::\s*(.*))?$`, 'u')
// (these two read a line without spaces at its ends)
const DECLARE = new RegExp(String.raw`^(${Object.keys(SHAPES).join('|')})\s+(${ID})(?:\s+as\s+(${ID}))?(?:\s+(#[\w]+))?(?:\s*(\{))?$`, 'iu')
const SHORT = new RegExp(String.raw`^(\[[^\]\n]+\]|\([^)\n]+\)|:[^:\n]+:)(?:\s+as\s+([\p{L}\p{N}_.]+))?(?:\s+(#\w+))?$`, 'u')

/** Block comments /' ... '/ removed (keeping the line count), with indexOf: an unclosed one ends the file. */
function withoutBlockComments(source) {
  let out = ''
  let at = 0
  for (;;) {
    const open = source.indexOf("/'", at)
    if (open < 0) return out + source.slice(at)
    out += source.slice(at, open)
    const close = source.indexOf("'/", open + 2)
    const end = close < 0 ? source.length : close + 2
    out += source.slice(open, end).replace(/[^\n]/g, '')
    at = end
  }
}

const unwrap = (raw) => {
  const text = String(raw).trim()
  if (/^\[.*\]$/.test(text) || /^\(.*\)$/.test(text) || /^:.*:$/.test(text) || /^".*"$/.test(text)) return text.slice(1, -1)
  return text
}
const kindOf = (raw) => (/^\(.*\)$/.test(raw) ? 'usecase' : /^:.*:$/.test(raw) ? 'actor' : /^\[.*\]$/.test(raw) && raw !== '[*]' ? 'component' : null)
// PlantUML labels are plain text ("<" and "&" as written); \n starts a new line.
const words = (raw) => cleanText(String(raw).replace(/\\n/g, '\n'))

function readMindmap(lines, wbs) {
  // * (or + and - for the right and left sides), deeper with more; _ after the stars drops the box.
  const items = []
  let multi = null
  const add = (item) => {
    items.push(item)
    checkCounts(items.length + 1, 0)
  }
  for (const raw of lines) {
    checkTime()
    const line = raw.trim()
    if (multi) {
      if (/;\s*$/.test(line)) {
        multi.text = appendText(multi.text, line.replace(/;\s*$/, ''))
        add(multi)
        multi = null
      } else multi.text = appendText(multi.text, line)
      continue
    }
    const m = /^([*+-]+|#+)(_)?(?:\[#\w+\])?\s*(:)?(.*)$/.exec(line)
    if (!m || !line) continue
    const depth = m[1].length - 1
    if (m[3]) {
      multi = { depth, text: m[4].trim() }
      if (/;\s*$/.test(multi.text)) {
        multi.text = multi.text.replace(/;\s*$/, '')
        add(multi)
        multi = null
      }
      continue
    }
    add({ depth, text: m[4].trim() })
  }
  if (!items.length) refuse(`This ${wbs ? 'work breakdown' : 'mind map'} has no items.`)
  return items
}

/** Mind map items ({ depth, text }) as the mind map model, one root (or several around title). */
export function mindmapFromItems(items, title = 'Mind map') {
  const tops = []
  const stack = []
  items.forEach(({ depth, text, style }, index) => {
    const item = { id: `idea${index + 1}`, text: cleanText(text) || ' ', shape: 'default', children: [], ...(style && { style }) }
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop()
    if (stack.length) stack[stack.length - 1].item.children.push(item)
    else tops.push(item)
    stack.push({ depth, item })
  })
  if (tops.length === 1) return { type: 'mindmap', root: tops[0], title: tops[0].text, warnings: [] }
  return { type: 'mindmap', root: { id: 'idea0', text: title, shape: 'default', children: tops }, title, warnings: [] }
}

export function readPlantUml(text) {
  const source = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  // Block comments /' ... '/ removed, keeping the line count.
  const stripped = withoutBlockComments(source)
  const all = stripped.split('\n', MAX_LINES + 1)
  if (all.length > MAX_LINES) refuse(`This PlantUML file has more than ${MAX_LINES.toLocaleString('en-US')} lines. Split it into smaller diagrams.`, 'diagram_too_large')
  const start = all.findIndex((line) => /^\s*@start\w+/i.test(line))
  if (start < 0) refuse('This is not PlantUML: it has no @startuml.')
  const head = all[start].trim()
  const other = OTHER.find(([pattern]) => pattern.test(head))
  if (other) refuse(`Slatebox reads PlantUML diagrams of boxes and arrows, mind maps and work breakdowns. This is a ${other[1]}, so nothing was added.`, 'diagram_unsupported')
  const endAt = all.findIndex((line, k) => k > start && /^\s*@end\w+/i.test(line))
  const body = all.slice(start + 1, endAt < 0 ? undefined : endAt)
  let title = null
  if (/^@start(mindmap|wbs)\b/i.test(head)) {
    const wbs = /wbs/i.test(head)
    const kept = body.filter((line) => !/^\s*(!|'|skinparam|title|caption|header|footer|legend|end legend|left side|right side|<style>|<\/style>)/i.test(line))
    const named = body.map((line) => /^\s*title\s+(.+)$/i.exec(line)).find(Boolean)
    const model = mindmapFromItems(readMindmap(kept, wbs), named ? words(named[1]) : wbs ? 'Work breakdown' : 'Mind map')
    if (named) model.title = words(named[1])
    return model
  }
  const notes = new Map()
  const lines = []
  const groups = []
  const open = []
  const warnings = new Set()
  let direction = 'TB'
  let activity = null
  let skipping = null
  // Frames by the name they are known by (their alias, else their label): a line to that name ends on the frame.
  const frameByName = new Map()
  const note = (raw, kind) => {
    const text = String(raw).trim()
    const key = text === '[*]' ? null : unwrap(text)
    if (key === null) return null
    if (!notes.has(key) && frameByName.has(key) && !/^[[(:]/.test(text)) return frameByName.get(key).key
    if (!notes.has(key)) {
      if (notes.size >= IMPORT_LIMITS.notes) checkCounts(notes.size + groups.length + 1, 0)
      notes.set(key, { key, text: words(key), shape: SHAPES[kind || kindOf(text)] || 'rectangle', order: notes.size })
      if (open.length) open[open.length - 1].members.push(key)
    }
    return key
  }
  // [*] is a start (as the first end) or an end (as the second), one of each per frame.
  const startEnd = (which) => {
    const scope = open.length ? open[open.length - 1].key : 'top'
    const key = `${which}:${scope}`
    if (!notes.has(key)) {
      notes.set(key, { key, text: which === 'start' ? 'Start' : 'End', shape: 'circle', fill: which === 'start' ? '#1f2933' : '#ffffff', color: which === 'start' ? '#ffffff' : '#1f2933', order: notes.size })
      if (open.length) open[open.length - 1].members.push(key)
    }
    return key
  }
  let unread = 0
  for (const [index, raw] of body.entries()) {
    checkTime()
    if (notes.size > IMPORT_LIMITS.notes) checkCounts(notes.size + groups.length, 0)
    const line = raw.trim()
    const at = start + index + 2
    if (skipping) {
      if (skipping.test(line)) skipping = null
      continue
    }
    if (!line || line.startsWith("'")) continue
    if (line.length > MAX_LINE) {
      warnings.add(`Lines longer than ${MAX_LINE.toLocaleString('en-US')} characters are not read (the first: line ${at}).`)
      continue
    }
    if (/^!/.test(line)) {
      warnings.add('Preprocessor lines (!include, !define ...) are not read.')
      continue
    }
    if (/^(skinparam|hide|show|scale|caption|header|footer|allowmixing|allow_mixing|sprite|\$)/i.test(line)) {
      if (/\{\s*$/.test(line)) skipping = /^\}/
      continue
    }
    if (/^<style>/i.test(line)) {
      skipping = /^<\/style>/i
      continue
    }
    if (/^legend\b/i.test(line)) {
      skipping = /^end\s*legend/i
      continue
    }
    if (/^(note|rnote|hnote)\b/i.test(line)) {
      if (!/:/.test(line)) skipping = /^end\s*note/i
      warnings.add('Notes beside the diagram are not drawn.')
      continue
    }
    const titled = /^title\s+(.+)$/i.exec(line)
    if (titled) {
      title = words(titled[1])
      continue
    }
    if (/^left to right direction$/i.test(line)) {
      direction = 'LR'
      continue
    }
    if (/^top to bottom direction$/i.test(line)) {
      direction = 'TB'
      continue
    }
    if (SEQUENCE.test(line))
      refuse('Slatebox reads PlantUML diagrams of boxes and arrows, mind maps and work breakdowns. This is a sequence diagram, so nothing was added.', 'diagram_unsupported')
    if (CLASS.test(line) && /\{\s*$|^class\s/i.test(line))
      refuse('Slatebox reads PlantUML diagrams of boxes and arrows, mind maps and work breakdowns. This is a class diagram, so nothing was added.', 'diagram_unsupported')
    if (line === '}') {
      open.pop()
      continue
    }
    // Activity diagrams, the new syntax: start, :step;, stop, one after another.
    if (/^(start|stop|end)$/i.test(line) || /^:[\s\S]*;$/.test(line) || (activity && /^-+>.*;$/.test(line))) {
      activity ||= { last: null, label: '' }
      let key
      if (/^start$/i.test(line)) key = startEnd('start')
      else if (/^(stop|end)$/i.test(line)) key = startEnd('end')
      else if (/^-+>/.test(line)) {
        activity.label = words(line.replace(/^-+>\s*/, '').replace(/;$/, ''))
        continue
      } else {
        const textOf = line.slice(1, -1)
        key = `step${notes.size + 1}`
        notes.set(key, { key, text: words(textOf), shape: 'roundedrectangle', order: notes.size })
        if (open.length) open[open.length - 1].members.push(key)
      }
      if (activity.last) lines.push({ from: activity.last, to: key, label: activity.label, endArrow: true })
      activity.last = /^(stop|end)$/i.test(line) ? null : key
      activity.label = ''
      continue
    }
    if (BRANCHING.test(line)) refuse('Slatebox reads activity diagrams that go one step after another. This one branches (if, while, fork), so nothing was added: draw it as a component or state diagram, or in Mermaid.', 'diagram_unsupported')
    const declared = DECLARE.exec(line)
    if (declared) {
      const kind = declared[1].toLowerCase()
      const label = unwrap(declared[2])
      const alias = declared[3] ? unwrap(declared[3]) : null
      // "Label as Alias", or "Alias as \"Label\"" (a quoted or bracketed second part is the label).
      const [name, shown] = alias ? (/^["[(:]/.test(declared[3]) ? [label, alias] : [alias, label]) : [label, label]
      const fill = declared[4] ? color(declared[4].slice(1)) || color(declared[4]) : undefined
      if (declared[5] && FRAMES.has(kind)) {
        if (open.length >= IMPORT_LIMITS.depth) refuse(`Line ${at}: frames nest too deeply.`)
        // A package declared again beside the first is the same frame (PlantUML adds to it); one
        // declared inside a frame of the same name is a frame of its own.
        const again = frameByName.get(name)
        const reopen = again && !open.includes(again)
        const group = reopen ? again : { key: again ? `frame:${groups.length}:${name}` : `frame:${name}`, title: words(shown), members: [] }
        if (open.length && !open[open.length - 1].members.includes(group.key)) open[open.length - 1].members.push(group.key)
        if (!reopen) {
          groups.push(group)
          if (groups.length > IMPORT_LIMITS.notes) checkCounts(notes.size + groups.length, 0)
          if (!again) frameByName.set(name, group)
        }
        open.push(group)
        continue
      }
      if (!notes.has(name)) {
        notes.set(name, { key: name, text: words(shown), shape: SHAPES[kind] || 'rectangle', order: notes.size, ...(fill && { fill }) })
        if (open.length) open[open.length - 1].members.push(name)
      }
      continue
    }
    const together = /^(together|namespace)\b.*\{\s*$/i.exec(line)
    if (together) {
      // Grouping without a frame: what it holds belongs to the frame around it.
      open.push({ key: open[open.length - 1]?.key ?? null, members: open[open.length - 1]?.members ?? [], hidden: true })
      continue
    }
    const relation = RELATION.exec(line)
    if (relation) {
      const [, left, head1, body1, head2, right, label] = relation
      const from = left.trim() === '[*]' ? startEnd('start') : note(left)
      const to = right.trim() === '[*]' ? startEnd('end') : note(right)
      if (!from || !to) continue
      const style = (body1.match(/\[([^\]]*)\]/)?.[1] || '').toLowerCase()
      const dashed = /\./.test(body1.replace(/\[[^\]]*\]/, '')) || /dashed/.test(style)
      lines.push({
        from, to, label: label ? words(label) : '',
        startArrow: Boolean(head1) && head1 !== 'o' && head1 !== '*',
        endArrow: Boolean(head2) && head2 !== 'o' && head2 !== '*',
        dashed: dashed && !/dotted/.test(style),
        dotted: /dotted/.test(style),
      })
      if (lines.length > IMPORT_LIMITS.lines) checkCounts(0, lines.length)
      continue
    }
    const short = SHORT.exec(line)
    if (short) {
      const name = short[2] || unwrap(short[1])
      if (!notes.has(name)) {
        const fill = short[3] ? color(short[3].slice(1)) || color(short[3]) : undefined
        notes.set(name, { key: name, text: words(unwrap(short[1])), shape: SHAPES[kindOf(short[1])] || 'rectangle', order: notes.size, ...(fill && { fill }) })
        if (open.length) open[open.length - 1].members.push(name)
      }
      continue
    }
    const state = /^state\s+(\S+)\s*:\s*(.+)$/i.exec(line)
    if (state) {
      const key = note(state[1], 'state')
      if (notes.has(key)) notes.get(key).text = appendText(notes.get(key).text, words(state[2]))
      continue
    }
    const described = /^([\p{L}\p{N}_.]+)\s*:\s*(.+)$/u.exec(line)
    if (described && notes.has(described[1])) {
      notes.get(described[1]).text = appendText(notes.get(described[1]).text, words(described[2]))
      continue
    }
    warnings.add(`Some lines were not read (the first: line ${at}).`)
    unread += line.length
    if (unread > MAX_UNREAD) refuse('Most of this PlantUML file is nothing Slatebox reads. Split it into smaller diagrams.', 'diagram_too_large')
  }
  if (!notes.size) refuse('This PlantUML diagram holds nothing Slatebox draws as notes: boxes and the arrows between them.', 'diagram_empty')
  checkCounts(notes.size + groups.length, lines.length)
  return {
    type: 'graph', title, positioned: false, direction, warnings: [...warnings],
    notes: [...notes.values()].map(({ order, ...rest }) => ({ ...rest, fill: rest.fill ?? '#ffffff' })),
    lines,
    groups: groups.map(({ key, title: t, members }) => ({ key, title: t, members })),
  }
}
