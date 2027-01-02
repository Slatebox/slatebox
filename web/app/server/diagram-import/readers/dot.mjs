// Graphviz DOT (.dot, .gv): graph and digraph, nodes with their label, shape, style and colors,
// edges (a -> b -> c, a -> { b c }) with their label, style and arrow direction, default attribute
// statements, and cluster subgraphs as frames. Positions (pos) are not read: the notes are laid out
// again in the graph's rankdir. Read by a small parser: nothing in the file is run.
import { checkTime } from '../budget.mjs'
import { checkCounts, cleanText, color, HTML_CHARS, IMPORT_LIMITS, plainText, refuse, safeLink, stripTags } from '../common.mjs'

const MAX_TOKENS = 400000

/** What a DOT file says after its leading comments (// and # lines, /* blocks *\/), skipped with indexOf. */
function afterComments(text) {
  let rest = String(text ?? '').slice(0, 65536).replace(/^\ufeff/, '')
  for (;;) {
    rest = rest.trimStart()
    if (rest.startsWith('//') || rest.startsWith('#')) {
      const end = rest.indexOf('\n')
      if (end < 0) return ''
      rest = rest.slice(end + 1)
    } else if (rest.startsWith('/*')) {
      const end = rest.indexOf('*/', 2)
      if (end < 0) return ''
      rest = rest.slice(end + 2)
    } else return rest
  }
}

// graph or digraph, maybe strict, maybe its name, then "{" ("graph LR; A{x}" is Mermaid, not DOT).
export function sniffDot(text) {
  return /^(strict\s+)?(di)?graph(?:\s+(?:"[^"\n]{0,200}"|(?!\s)[\w.\u0080-\uffff]{1,200}))?\s*\{/i.test(afterComments(text))
}

// More than any graph's longest name or label (one is put together letter by letter).
const MAX_NAME = 1_000_000

function tokenize(text) {
  const tokens = []
  let i = 0
  const n = text.length
  let line = 1
  const fail = (message) => refuse(`Line ${line}: ${message}`)
  while (i < n) {
    const c = text[i]
    if (c === '\n') {
      line += 1
      i += 1
      continue
    }
    if (/\s/.test(c)) {
      i += 1
      continue
    }
    if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i += 1
      continue
    }
    if (c === '#' && (i === 0 || text[i - 1] === '\n')) {
      while (i < n && text[i] !== '\n') i += 1
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      if (end < 0) fail('A comment is never closed.')
      line += (text.slice(i, end).match(/\n/g) || []).length
      i = end + 2
      continue
    }
    if (tokens.length > MAX_TOKENS) refuse('The DOT file is too long to read.', 'diagram_too_large')
    if ('{}[];,=:'.includes(c)) {
      tokens.push({ t: c, line })
      i += 1
      continue
    }
    if (c === '-' && (text[i + 1] === '>' || text[i + 1] === '-')) {
      tokens.push({ t: 'edge', v: text.slice(i, i + 2), line })
      i += 2
      continue
    }
    if (c === '"') {
      let value = ''
      i += 1
      while (i < n && text[i] !== '"') {
        if (value.length > MAX_NAME) fail('A quoted name is too long.')
        if (text[i] === '\\' && text[i + 1] === '"') {
          value += '"'
          i += 2
        } else if (text[i] === '\\' && text[i + 1] === '\n') {
          i += 2
          line += 1
        } else {
          if (text[i] === '\n') line += 1
          value += text[i]
          i += 1
        }
      }
      if (i >= n) fail('A quoted name is never closed.')
      i += 1
      // "a" + "b" joins strings.
      tokens.push({ t: 'id', v: value, quoted: true, line })
      continue
    }
    if (c === '<') {
      let depth = 0
      const start = i
      for (; i < n; i += 1) {
        if (text[i] === '<') depth += 1
        else if (text[i] === '>') {
          depth -= 1
          if (depth === 0) break
        }
      }
      if (i >= n) fail('An HTML label is never closed.')
      tokens.push({ t: 'id', v: text.slice(start + 1, i), html: true, line })
      i += 1
      continue
    }
    if (c === '+' && tokens.length && tokens[tokens.length - 1].quoted) {
      tokens.push({ t: '+', line })
      i += 1
      continue
    }
    const m = /^(-?(?:\.\d+|\d+(?:\.\d*)?)|[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)/.exec(text.slice(i, i + 500))
    if (!m) fail(`Unexpected "${c}".`)
    tokens.push({ t: 'id', v: m[1], line })
    i += m[1].length
  }
  // "a" + "b" is one string.
  const joined = []
  for (let k = 0; k < tokens.length; k += 1) {
    if (tokens[k].t === '+' && joined.length && tokens[k + 1]?.quoted) {
      joined[joined.length - 1] = { ...joined[joined.length - 1], v: joined[joined.length - 1].v + tokens[k + 1].v }
      k += 1
    } else joined.push(tokens[k])
  }
  return joined
}

const SHAPES = {
  box: 'rectangle', rect: 'rectangle', rectangle: 'rectangle', square: 'rectangle', record: 'rectangle', component: 'rectangle',
  folder: 'rectangle', tab: 'rectangle', box3d: 'rectangle', note: 'rectangle', underline: 'rectangle',
  mrecord: 'roundedrectangle', cylinder: 'roundedrectangle', ellipse: 'ellipse', oval: 'ellipse', egg: 'ellipse',
  circle: 'circle', doublecircle: 'circle', point: 'circle', mcircle: 'circle', diamond: 'diamond', mdiamond: 'diamond',
  msquare: 'rectangle', hexagon: 'hexagon', octagon: 'hexagon', doubleoctagon: 'hexagon', tripleoctagon: 'hexagon',
  septagon: 'hexagon', pentagon: 'hexagon', parallelogram: 'parallelogram', trapezium: 'trapezium', invtrapezium: 'trapezium',
  house: 'trapezium', invhouse: 'trapezium', triangle: 'triangle', invtriangle: 'triangle', star: 'star',
  rarrow: 'rarrow', larrow: 'rarrow', cds: 'rarrow', rpromoter: 'rarrow', lpromoter: 'rarrow',
}
const TEXT_ONLY = new Set(['plaintext', 'plain', 'none'])
const DIRECTIONS = { TB: 'TB', LR: 'LR', BT: 'BT', RL: 'RL' }

// The attributes a graph is drawn from here (Graphviz knows some 170 more), and how much of each is read: twice a note's
// text of a label (an escape is two characters), a link's length of anything else.
const DRAWN = new Set(['label', 'xlabel', 'shape', 'style', 'fillcolor', 'color', 'fontcolor', 'url', 'href', 'dir', 'arrowhead', 'arrowtail', 'rankdir'])
const LABEL_CHARS = 2 * IMPORT_LIMITS.textChars
const VALUE_CHARS = 4000
const attribute = (key, token) => ({ value: String(token.v).slice(0, token.html ? HTML_CHARS : /label$/.test(key) ? LABEL_CHARS : VALUE_CHARS), html: Boolean(token.html) })

/** The text with `by` for each mark, up to what a label can show. */
function filled(text, mark, by) {
  const [first, ...rest] = text.split(mark)
  let out = first
  for (const part of rest) {
    if (out.length >= LABEL_CHARS) break
    out += by.slice(0, LABEL_CHARS) + part
  }
  return out
}

/** A DOT label as plain lines: \n \l \r end a line, \N is the node's name, \G the graph's; records lose their {|}. */
function labelText(attrs, name, graphName, record) {
  if (attrs.label === undefined) return name
  const { value, html } = attrs.label
  // (a label that does not name its node reads the same wherever it is used)
  const own = !html && value.includes('\\N') && name !== ''
  const key = record ? 'record' : 'text'
  if (!own && attrs.label[key] !== undefined) return attrs.label[key]
  const text = html ? plainText(value) : wordsOf(value, name, graphName, record)
  if (!own) attrs.label[key] = text
  return text
}

function wordsOf(value, name, graphName, record) {
  // A quoted or plain label is plain text: "latency < 100ms" stays as written.
  let text = filled(filled(value.replace(/\\[nlr]/g, '\n'), '\\N', name), '\\G', graphName || '').replace(/\\(.)/g, '$1')
  // A record's <port> names are not drawn.
  if (record) text = stripTags(text).replace(/[{}]/g, '').split('|').map((part) => part.trim()).filter(Boolean).join('\n')
  return cleanText(text)
}

export function readDot(text) {
  const tokens = tokenize(String(text).replace(/^﻿/, ''))
  let k = 0
  const peek = (offset = 0) => tokens[k + offset]
  const fail = (message) => refuse(`Line ${peek()?.line ?? tokens[tokens.length - 1]?.line ?? 1}: ${message}`)
  const take = (t) => {
    const token = peek()
    if (!token || token.t !== t) fail(t === 'id' ? 'A name is missing here.' : `Expected "${t}".`)
    k += 1
    return token
  }
  const isWord = (word) => peek()?.t === 'id' && !peek().quoted && String(peek().v).toLowerCase() === word
  if (isWord('strict')) k += 1
  if (!isWord('graph') && !isWord('digraph')) fail('A DOT file starts with graph or digraph.')
  const directed = String(take('id').v).toLowerCase() === 'digraph'
  const graphName = peek()?.t === 'id' ? take('id').v : ''
  const nodes = new Map()
  const edges = []
  const groups = []
  const graphAttrs = {}

  function attrList() {
    const attrs = {}
    while (peek()?.t === '[') {
      k += 1
      while (peek() && peek().t !== ']') {
        const key = String(take('id').v).toLowerCase()
        let token = { v: 'true' }
        if (peek()?.t === '=') {
          k += 1
          token = take('id')
        }
        if (DRAWN.has(key)) attrs[key] = attribute(key, token)
        if (peek()?.t === ',' || peek()?.t === ';') k += 1
      }
      take(']')
    }
    return attrs
  }

  const declare = (name, attrs, scope) => {
    if (!nodes.has(name)) {
      if (nodes.size >= IMPORT_LIMITS.notes) checkCounts(nodes.size + 1, 0)
      nodes.set(name, { name, attrs: { ...scope.node }, order: nodes.size })
    }
    Object.assign(nodes.get(name).attrs, attrs)
    for (const group of scope.groups) group.members.add(name)
    for (const named of scope.named) named.add(name)
    return name
  }

  // node_id: an id, maybe with :port or :port:compass (ports are not drawn).
  function nodeId() {
    const name = String(take('id').v)
    while (peek()?.t === ':') {
      k += 1
      take('id')
    }
    return name
  }

  // stmt_list inside { }, in a scope: default node and edge attributes, the frames it is inside,
  // and the subgraphs collecting the names said inside them.
  function statements(scope, depth) {
    if (depth > IMPORT_LIMITS.depth) fail('Subgraphs nest too deeply.')
    while (peek() && peek().t !== '}') {
      if (peek().t === ';' || peek().t === ',') {
        k += 1
        continue
      }
      statement(scope, depth)
    }
  }

  // A subgraph ("subgraph name { }" or "{ }"): the names said in it, and a frame when it is a cluster.
  function subgraph(scope, depth) {
    let name = ''
    if (isWord('subgraph')) {
      k += 1
      if (peek()?.t === 'id') name = String(take('id').v)
    }
    take('{')
    const own = new Set()
    const inner = { node: { ...scope.node }, edge: { ...scope.edge }, graph: {}, groups: [...scope.groups], named: [...scope.named, own] }
    let frame = null
    if (/^cluster/i.test(name)) {
      if (groups.length >= IMPORT_LIMITS.notes) checkCounts(groups.length + 1, 0)
      frame = { key: `cluster:${groups.length}:${name}`, title: '', members: new Set(), parents: scope.groups.map((g) => g.key) }
      groups.push(frame)
      inner.groups = [...scope.groups, frame]
    }
    statements(inner, depth + 1)
    take('}')
    if (frame) frame.title = inner.graph.label ? labelText({ label: inner.graph.label }, name, graphName) : name.replace(/^cluster_?/i, '')
    return [...own]
  }

  function endpoint(scope, depth) {
    if (peek()?.t === '{' || isWord('subgraph')) return subgraph(scope, depth)
    return [declare(nodeId(), {}, scope)]
  }

  function statement(scope, depth) {
    checkTime()
    const token = peek()
    if (token.t === 'id' && !token.quoted && ['graph', 'node', 'edge'].includes(String(token.v).toLowerCase()) && peek(1)?.t === '[') {
      k += 1
      const attrs = attrList()
      Object.assign(scope[String(token.v).toLowerCase()], attrs)
      if (String(token.v).toLowerCase() === 'graph' && scope.top) Object.assign(graphAttrs, attrs)
      return
    }
    if (token.t === 'id' && peek(1)?.t === '=') {
      k += 2
      const value = take('id')
      const key = String(token.v).toLowerCase()
      if (!DRAWN.has(key)) return
      scope.graph[key] = attribute(key, value)
      if (scope.top) graphAttrs[key] = scope.graph[key]
      return
    }
    const left = endpoint(scope, depth)
    if (peek()?.t !== 'edge') {
      // A node statement: its attributes.
      if (left.length === 1 && token.t === 'id') declare(left[0], attrList(), scope)
      return
    }
    const chain = [left]
    while (peek()?.t === 'edge') {
      k += 1
      chain.push(endpoint(scope, depth))
    }
    const attrs = { ...scope.edge, ...attrList() }
    for (let c = 0; c + 1 < chain.length; c += 1) {
      for (const from of chain[c]) for (const to of chain[c + 1]) {
        edges.push({ from, to, attrs })
        if (edges.length > IMPORT_LIMITS.lines) checkCounts(0, edges.length)
      }
    }
  }

  take('{')
  statements({ node: {}, edge: {}, graph: {}, groups: [], named: [], top: true }, 0)
  take('}')

  const value = (attrs, key) => (attrs[key] ? String(attrs[key].value) : '')
  const styles = (attrs) => value(attrs, 'style').toLowerCase().split(/[\s,]+/).filter(Boolean)
  const colorOf = (raw) => color(String(raw || '').split(/[:;]/)[0])
  const notes = []
  for (const node of nodes.values()) {
    const { attrs, name } = node
    const style = styles(attrs)
    if (style.includes('invis')) continue
    const raw = value(attrs, 'shape').toLowerCase() || 'ellipse'
    const record = raw === 'record' || raw === 'mrecord'
    const filled = style.includes('filled')
    // Graphviz fills a node only when its style says filled (fillcolor, else color, else light grey).
    const fill = filled ? colorOf(value(attrs, 'fillcolor') || value(attrs, 'color')) || '#d3d3d3' : undefined
    notes.push({
      key: name,
      text: labelText(attrs, name, graphName, record),
      shape: style.includes('rounded') && (SHAPES[raw] === 'rectangle' || !SHAPES[raw]) ? 'roundedrectangle' : SHAPES[raw] || 'rectangle',
      fill: fill ?? '#ffffff',
      stroke: colorOf(value(attrs, 'color')),
      color: colorOf(value(attrs, 'fontcolor')),
      ...(TEXT_ONLY.has(raw) && { textOnly: true }),
      ...(safeLink(value(attrs, 'url') || value(attrs, 'href')) && { link: safeLink(value(attrs, 'url') || value(attrs, 'href')) }),
    })
  }
  const shown = new Set(notes.map((n) => n.key))
  const lines = []
  for (const { from, to, attrs } of edges) {
    if (!shown.has(from) || !shown.has(to)) continue
    const style = styles(attrs)
    if (style.includes('invis')) continue
    const dir = value(attrs, 'dir').toLowerCase() || (directed ? 'forward' : 'none')
    const none = (key) => value(attrs, key).toLowerCase() === 'none'
    const label = attrs.label ? labelText(attrs, '', graphName) : attrs.xlabel ? labelText({ label: attrs.xlabel }, '', graphName) : ''
    lines.push({
      from, to, label,
      endArrow: (dir === 'forward' || dir === 'both') && !none('arrowhead'),
      startArrow: (dir === 'back' || dir === 'both') && !none('arrowtail'),
      dashed: style.includes('dashed'),
      dotted: style.includes('dotted'),
    })
  }
  // Frames: each cluster's own members (a node in two clusters belongs to the innermost one), inner clusters in outer ones.
  const claimed = new Set()
  const frames = []
  for (const group of [...groups].reverse()) {
    const members = [...group.members].filter((m) => shown.has(m) && !claimed.has(m))
    members.forEach((m) => claimed.add(m))
    frames.push({ key: group.key, title: group.title, members, parents: group.parents })
  }
  for (const frame of frames) {
    const parent = frame.parents[frame.parents.length - 1]
    if (parent) frames.find((f) => f.key === parent)?.members.push(frame.key)
  }
  checkCounts(notes.length + frames.length, lines.length)
  if (!notes.length) refuse('The DOT graph holds no nodes to draw.', 'diagram_empty')
  const rankdir = DIRECTIONS[value(graphAttrs, 'rankdir').toUpperCase()] || 'TB'
  const title = graphAttrs.label ? labelText({ label: graphAttrs.label }, '', graphName) : graphName || null
  return {
    type: 'graph', title: title || null, positioned: false, direction: rankdir, notes, lines,
    groups: frames.filter((f) => f.members.length).map(({ key, title: t, members }) => ({ key, title: t, members })),
    warnings: [],
  }
}
