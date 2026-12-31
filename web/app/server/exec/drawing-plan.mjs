// The agent's own plan for a drawing, written anew where our measuring changes it (drawing-air.mjs), before it is shown. Pure:
// scripts/first-drawings.test.mjs.
//
//   withPlaces(operations, more): where notes and lines go (update_nodes, update_connections that come after the plan) told in the very
//     operation that makes them. A plan holds 50 operations: a flowchart of fifteen steps has 34 of its own, and fifteen more for
//     its places were too many, so it was left as drawn, its words under its notes (2026-12-31).
//   listSides(nodes, before): the lines from a branch to its ideas, all on the side away from the center.
//   withBranches(operations, nodes, before): the ideas of a mind map each on their branch. An agent joins them one behind the other
//     (Rooms, Welcome table, Classroom displays), as if one led to the next.
import { namedKindOf } from '../../imports/api/common/start-kind.mjs'
import { CONNECTOR_STYLE_KEYS, NODE_STYLE_KEYS } from 'slateboxjs/operations'

const PLACE = new Set(['x', 'y', 'width', 'height']), STYLE = new Set(NODE_STYLE_KEYS), LINE = new Set(CONNECTOR_STYLE_KEYS)
const listed = (op, end) => (Array.isArray(op?.[end]?.ids) ? op[end].ids : null)
const pairsOf = (op) => listed(op, 'from').flatMap((from) => listed(op, 'to').filter((to) => to !== from).map((to) => [from, to]))
const key = (from, to) => JSON.stringify([from, to])

/** The operations that make one note each at a place of its own, by its id: none that a later one names, or could. */
function madeAlone(operations) {
  const made = new Map()
  operations.forEach((op, index) => {
    // (notes without a place of their own go beside what stands there: that must not have moved yet)
    if (op?.kind === 'add_nodes' && ![op.x, op.y].every(Number.isFinite)) made.clear()
    else if (op?.kind === 'add_nodes' && op.ids?.length === 1 && (op.count ?? 1) === 1 && op.ink === undefined) made.set(op.ids[0], index)
    else if (op?.kind !== 'add_nodes' && op?.kind !== 'connect_nodes' && op?.kind !== 'update_slate') {
      if (op?.kind === 'update_connections' || op?.kind === 'disconnect_nodes') return
      if (Array.isArray(op?.target?.ids)) for (const id of op.target.ids) made.delete(id)
      else made.clear()
    }
  })
  return made
}

export function withPlaces(operations, more) {
  const next = [...operations], made = madeAlone(operations), rest = []
  // (a line that something later in the plan speaks of keeps its own words)
  const joins = operations.some((op) => op?.kind === 'update_connections') ? [] : operations.map((op, index) => ({ op, index })).filter(({ op }) => op?.kind === 'connect_nodes' && listed(op, 'from') && listed(op, 'to'))
  // (of two notes joined both ways a change goes to both lines: told in the making of one it would reach that one only)
  const ways = new Set(joins.flatMap(({ op }) => pairsOf(op).map((pair) => key(...pair)))), back = (pair) => key(...JSON.parse(pair).reverse())
  for (const op of more) {
    const ids = listed(op, 'target')
    if (op.kind === 'update_nodes' && ids && Object.keys(op.changes).every((name) => PLACE.has(name) || STYLE.has(name))) {
      for (const id of ids.filter((one) => made.has(one))) {
        const at = made.get(id), place = Object.fromEntries(Object.entries(op.changes).filter(([name]) => PLACE.has(name))), look = Object.fromEntries(Object.entries(op.changes).filter(([name]) => !PLACE.has(name)))
        next[at] = { ...next[at], ...place, ...(Object.keys(look).length && { style: { ...next[at].style, ...look } }) }
      }
      const left = ids.filter((id) => !made.has(id))
      if (left.length) rest.push({ ...op, target: { ids: left } })
      continue
    }
    if (op.kind === 'update_connections' && Object.keys(op.changes).every((name) => LINE.has(name)) && listed(op, 'from') && listed(op, 'to')) {
      const wanted = new Set(pairsOf(op).map((pair) => key(...pair)))
      for (const join of joins) {
        const pairs = pairsOf(join.op).map((pair) => key(...pair))
        if (!pairs.length || !pairs.every((pair) => wanted.has(pair) && !ways.has(back(pair)))) continue
        next[join.index] = { ...next[join.index], style: { ...next[join.index].style, ...op.changes } }
        for (const pair of pairs) wanted.delete(pair)
      }
      if (wanted.size) rest.push(op)
      continue
    }
    rest.push(op)
  }
  return [...next, ...rest]
}

/** Whether the person's own words say how lines run ("straight lines", "gerade Linien", "líneas rectas"). */
export const linesAsked = (said) => /(?<!\p{L})(?:straight(?! (?:away|to|into|forward|from|after))|gerade[nr]? (?:linien?|pfeile?|striche?)|(?:l[ií]neas?|flechas?|linhas?|setas?|linee|frecce) (?:rect|ret|dirit)\p{L}*|(?:lignes?|flèches?) droites?|curv\p{L}*|kurv\p{L}*|geschwungen\p{L}*|courb\p{L}*|right.angled?|rechtwinklig\p{L}*|orthogonal\p{L}*)(?!\p{L})/iu.test(String(said ?? ''))

/**
 * The lines whose form the plan says itself (straight, square, curved): it stays, and only their sides may change. Bezier is how a line is
 * drawn that nobody said anything of, so it counts only where they spoke of curves. → formed(from, to)
 */
export function formedIn(operations, said = '') {
  const curves = /\bcurv|\bkurv|\bgebogen|\bgeschwungen|\bcourb/i.test(said), pairs = new Set()
  for (const op of operations) {
    const form = (op?.kind === 'connect_nodes' ? op.style : op?.kind === 'update_connections' ? op.changes : null)?.lineType
    if (form && (form !== 'bezier' || curves) && listed(op, 'from') && listed(op, 'to')) for (const pair of pairsOf(op)) pairs.add(key(...pair))
  }
  return (from, to) => pairs.has(key(from, to))
}

const FEW = 120, REACH = 400 // a slate of so many notes is looked at whole; of a larger one what stands this near
/**
 * Of a large slate, the notes a drawing on it can have to do with: those it names, those it is joined to, and those near it all.
 * nodes: the slate as the plan leaves it; before: the ids that were on it. → the ids to keep of those, or null: all of them
 */
export function nearBy(nodes, before, operations) {
  if (before.size <= FEW) return null
  const boxes = new Map(nodes.filter((node) => node?.options).map(({ options: o }) => [o.id, { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }]))
  const named = new Set(operations.flatMap((op) => ['target', 'from', 'to'].flatMap((end) => listed(op, end) ?? [])).filter((id) => before.has(id)))
  const drawn = [...boxes.values()].filter((o) => !before.has(o.id) || named.has(o.id))
  if (!drawn.length) return null
  const x = Math.min(...drawn.map((o) => o.x)), y = Math.min(...drawn.map((o) => o.y)), width = Math.max(...drawn.map((o) => o.x + o.width)) - x, height = Math.max(...drawn.map((o) => o.y + o.height)) - y
  // (a drawing may grow by this much as it gets its room: drawing-air.mjs)
  const wide = Math.max(REACH, width * 0.7), high = Math.max(REACH, height * 0.7)
  return new Set([...before].filter((id) => { const o = boxes.get(id); return named.has(id) || (o && o.x < x + width + wide && o.x + o.width > x - wide && o.y < y + height + high && o.y + o.height > y - high) }))
}

/** That part of a slate, its lines between the notes that are kept. */
export const partOf = (nodes, keep) => nodes.filter((node) => keep.has(node.options?.id)).map((node) => (node.relationships?.associations
  ? { ...node, relationships: { ...node.relationships, associations: node.relationships.associations.filter((line) => keep.has(line.parentId) && keep.has(line.childId)) } } : node))

// Words that give things an order: one of them alone where it can mean nothing else, or two that go together ("first ..., then ...", "step 1 ... step 2").
const ORDER = new RegExp(`(?<!\\p{L})(?:${[
  'one after (?:the other|another)', 'in (?:this|that|the right|the following) order', 'in order(?= of |\\s*[:(–—-])', '(?:them|these|those|ideas|steps|joined|listed|shown) in order(?! to )', 'in sequence', 'step by step', 'followed by', '(?:as|in) a chain', 'chained',
  'nacheinander', 'der reihe nach', 'in (?:dieser|folgender) reihenfolge', 'schritt für schritt', 'gefolgt von', 'als kette',
  'uno (?:tras|detrás de) otro', 'en este orden', 'en orden(?=\\s*[:(–—-])', 'paso a paso', 'seguid[oa]s? (?:de|por)', 'en cadena',
  'l.un après l.autre', 'dans (?:cet|l.)\\s?ordre', 'étape par étape', 'suivie?s? (?:de|par)', 'en chaîne',
  'um (?:após|atrás) (?:do )?(?:o )?outro', 'nesta ordem', 'passo a passo', 'em cadeia',
  'uno dopo l.altro', 'in quest.\\s?ordine', 'seguit[oaie] da', 'a catena',
].join('|')})(?!\\p{L})`, 'iu')
const FIRST = /(?<!\p{L})(?:first|firstly|start with|zuerst|zunächst|erst|primero|d.abord|premièrement|primeiro|prima|per prima cosa)(?!\p{L})/iu
const THEN = /(?<!\p{L})(?:then|next(?! (?:steps?|year|month|week|term|season|summer|winter|spring|fall|time|door|to|generation|level)(?!\p{L}))|after that|afterwards|finally|dann|danach|anschließend|zuletzt|luego|después|por último|puis|ensuite|enfin|depois|em seguida|poi|dopo|infine)(?!\p{L})/giu
// ("form, then fee": not what is to happen with the drawing, "then share it", and not "if ..., then ...")
const AND_THEN = /(?:,|;|(?<!\p{L})(?:and|und|y|et|e))\s*(?:then|dann|luego|puis|depois|poi)(?!\p{L})/iu
const DO_THEN = /(?<!\p{L})(?:then|next|after that|afterwards|finally|dann|danach|luego|después|puis|ensuite|depois|poi)\s*,?\s+(?:please\s+)?(?:share|send|export|show|make|add|give|save|open|present|turn|put|ask|tell|let|print|color|colour|teile|schick|sende|zeig|mach|speicher|druck|comparte|envía|muestra|guarda|haz|partage|envoie|montre|enregistre|fais|compartilh|envi|mostr|salv|condividi|invia|salva)\p{L}*/giu
const CONDITION = /(?<!\p{L})(?:if|when|wenn|falls|si|se|quando|cuando|quand)(?!\p{L})[^.!?\n]*$/iu
// (1. 2., 1) 2), 1: 2:, a) b), step 1 ... step two; not a time, 1:30 or "at 1:", nor a number, 1.5)
const COUNTED = /(?<![^\s(:;,])(?<!(?<!\p{L})(?:at|um|las?|às?|alle|ore)\s)1[.):](?!\d)[\s\S]*?(?<![^\s(:;,])2[.):](?!\d)|(?<![^\s(:;,])a\)[\s\S]*?(?<![^\s(:;,])b\)|\u2460[\s\S]*?\u2461/iu
const STEPS = /(?<!\p{L})(step|schritt|paso|étape|passo|etapa|passaggio)\s*(?:1|one|eins|uno|une?|um)(?![\p{L}\d])[\s\S]*?(?<!\p{L})\1\s*(?:2|two|zwei|dos|deux|dois|due)(?![\p{L}\d])/iu
export function inOrder(text) {
  const words = text.replace(DO_THEN, ' '), then = words.search(AND_THEN)
  return ORDER.test(words) || COUNTED.test(words) || STEPS.test(words) || (FIRST.test(words) && words.search(FIRST) < words.search(THEN)) || (words.match(THEN)?.length ?? 0) > 1 || (then >= 0 && !CONDITION.test(words.slice(0, then)))
}

/** Whether they asked for a mind map, by the latest kind they named: one whose ideas they gave an order ("form > fee > badge", "first ..., then ...", "1. 2. 3.") keeps its lines. An order counts from where they first asked for it, not one named earlier in the talk. */
export function isMindMap(told) {
  const words = told.filter((text) => typeof text === 'string'), kinds = words.map((content) => namedKindOf([{ role: 'user', content }])?.id)
  if (kinds.findLast(Boolean) !== 'mindmap') return false
  const other = kinds.findLastIndex((kind) => kind && kind !== 'mindmap'), its = words.slice(kinds.indexOf('mindmap', other + 1))
  return !/->|=>|[→⇒➜>]/.test(its.join('\n')) && !its.some(inOrder)
}

const near = (a, b, by) => Math.abs(a - b) <= by
/** Ideas of one kind: as large, of one color, and in a list: under each other, or beside each other below or above their branch (away from it in a row, one may well be a part of the other). */
function alike(options, branch) {
  const [first, ...others] = options, middle = (o, at, size) => (o[at] ?? o[at === 'x' ? 'xPos' : 'yPos']) + o[size] / 2
  if (!others.every((o) => o.shape === first.shape && o.backgroundColor === first.backgroundColor && o.fontSize === first.fontSize && near(o.width, first.width, first.width / 3) && near(o.height, first.height, first.height / 2))) return false
  const list = (at, size) => others.every((o) => near(middle(o, at, size), middle(first, at, size), first[size] / 4))
  return list('x', 'width') || (list('y', 'height') && !near(middle(branch, 'y', 'height'), middle(first, 'y', 'height'), (branch.height + first.height) / 2))
}

const SET_IN = 40, LANE = 30, APART = 24 // how far ideas stand in from their branch's edge, how far out of it their lines run, and what is left free beside that
/** The ideas of one list at even distances, the one next to its branch where it is: one whose words took two lines had come close to the next. */
function evenly(ideas, own) {
  const down = ideas[0].y >= own.y + own.height, order = [...ideas].sort((a, b) => (down ? a.y - b.y : b.y - a.y))
  const gaps = order.slice(1).map((o, i) => (down ? o.y - order[i].y - order[i].height : order[i].y - o.y - o.height)), gap = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
  const set = [order[0]]
  for (const o of order.slice(1)) { const last = set.at(-1); set.push({ ...o, y: Math.round(down ? last.y + last.height + gap : last.y - gap - o.height) }) }
  return ideas.map((o) => set.find((one) => one.id === o.id))
}

/**
 * A mind map's lists hang from the side of their branch that looks away from the center, all ideas alike: the branch's own line comes to
 * the other side and crosses none of them. Where all branches stand in one row above or below the center, that line comes from there, and
 * every list hangs on the left. The ideas are set in from their branch's edge, as in an outline, and stand at even distances; lists side
 * by side move apart, away from the center, until those lines have room; where they can't, everything stays as it is. nodes: the slate as the plan leaves it;
 * keeps(from, to): a line whose sides are the agent's own; formed(from, to): one whose form is (formedIn). → operations to go after the plan's own
 */
export function listSides(nodes, before, keeps = () => false, formed = () => false) {
  const boxes = new Map(nodes.filter((node) => node?.options && !node.options.isComment).map(({ options: o }) => [o.id, { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }]))
  const lines = nodes.flatMap((node) => node?.relationships?.associations ?? []), leads = new Set(lines.map((line) => line.parentId)), mid = (b) => b.x + b.width / 2
  const wing = (own, center) => mid(own) < mid(center)
  /** Whether a center's branches all stand in one row, above or below it. */
  const inRow = (center) => {
    const all = lines.filter((line) => line.parentId === center.id).map((line) => boxes.get(line.childId)).filter(Boolean)
    return all.every((one) => !level(one, center) && all.every((other) => level(one, other)))
  }
  const level = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height, beside = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width
  const lists = [...leads].flatMap((id) => {
    const into = lines.filter((line) => line.childId === id), own = boxes.get(id), center = boxes.get(into[0]?.parentId)
    const out = lines.filter((line) => line.parentId === id), ideas = out.map((line) => boxes.get(line.childId)).filter(Boolean)
    if (into.length !== 1 || !own || !center || ideas.length < 2 || ideas.length !== out.length) return []
    if (out.some((line) => keeps(id, line.childId) || before.has(line.childId) || leads.has(line.childId))) return []
    // (a list: every idea under the branch, or every one above it, one below the other)
    if (!ideas.every((o) => o.y >= own.y + own.height) && !ideas.every((o) => o.y + o.height <= own.y)) return []
    if (ideas.some((o) => Math.abs(mid(o) - mid(own)) > own.width / 2 || ideas.some((other) => other !== o && level(o, other)))) return []
    const left = wing(own, center) || inRow(center), set = evenly(ideas, own).map((o) => ({ ...o, x: left ? own.x + SET_IN : own.x + own.width - SET_IN - o.width })), all = [own, ...set]
    const x = Math.min(...all.map((o) => o.x)) - (left ? LANE : 0), y = Math.min(...all.map((o) => o.y))
    return [{ id, own, ideas: set, left, outward: wing(own, center), x, y, width: Math.max(...all.map((o) => o.x + o.width)) + (left ? 0 : LANE) - x, height: Math.max(...all.map((o) => o.y + o.height)) - y, by: 0 }]
  })
  if (!lists.length) return []
  // Lists on one level move apart: the two next to the center half each, and those further out as far as the one before them.
  const placed = [], reach = (list) => ({ ...list, x: list.x + list.by - APART / 2, width: list.width + APART })
  for (const list of [...lists].sort((a, b) => (a.outward === b.outward ? (a.outward ? b.x - a.x : a.x - b.x) : a.outward ? -1 : 1))) {
    for (const other of placed.filter((one) => level(one, list) && beside(reach(one), reach(list)))) {
      if (list.outward) list.by = Math.min(list.by, other.x + other.by - APART - list.x - list.width)
      else if (!other.outward) list.by = Math.max(list.by, other.x + other.by + other.width + APART - list.x)
      else {
        const over = (other.x + other.by + other.width + APART - list.x - list.by) / 2
        for (const one of placed.filter((each) => level(each, list))) one.by -= over
        list.by += over
      }
    }
    placed.push(list)
  }
  if (lists.some((list) => list.by && before.has(list.id))) return []
  const now = new Map(lists.flatMap((list) => [list.own, ...list.ideas].map((o) => [o.id, { ...o, x: Math.round(o.x + list.by) }])))
  // (a frame round a list still holds all of it)
  const holds = (frame, list) => [list.own, ...list.ideas].map((o) => now.get(o.id)).every((o) => frame.x <= o.x && frame.y <= o.y && frame.x + frame.width >= o.x + o.width && frame.y + frame.height >= o.y + o.height)
  const others = [...boxes.values()].filter((o) => !now.has(o.id))
  if (lists.some((list) => others.some((o) => !holds(o, list) && level(o, list) && beside(o, { x: list.x + list.by, width: list.width })))) return []
  return [
    ...[...now.values()].map((o) => ({ o, was: boxes.get(o.id) })).filter(({ o, was }) => o.x !== was.x || o.y !== was.y).map(({ o, was }) => ({ kind: 'update_nodes', target: { ids: [o.id] }, changes: { x: o.x, ...(o.y !== was.y && { y: o.y }) } })),
    ...lists.map((list) => ({ kind: 'update_connections', from: { ids: [list.id] }, to: { ids: list.ideas.map((o) => o.id) }, changes: { ...(!list.ideas.some((o) => formed(list.id, o.id)) && { lineType: 'orthogonal' }), fromEnd: list.left ? 'left' : 'right', toEnd: list.left ? 'left' : 'right' } })),
  ]
}

/** nodes: the slate as the plan leaves it; before: the ids that were on it. → operations, the same ones where no idea hangs on another. */
export function withBranches(operations, nodes, before) {
  if (operations.some((op) => op?.kind === 'update_connections' || op?.kind === 'disconnect_nodes' || op?.kind === 'delete_nodes')) return operations
  const byId = new Map(nodes.filter((node) => node?.options).map((node) => [node.options.id, node.options]))
  const lines = nodes.flatMap((node) => node?.relationships?.associations ?? []).filter((line) => byId.has(line.parentId) && byId.has(line.childId))
  const under = new Map(), over = new Map()
  for (const line of lines) { under.set(line.parentId, [...(under.get(line.parentId) ?? []), line]); over.set(line.childId, [...(over.get(line.childId) ?? []), line]) }
  const branchOf = new Map() // (the line from one idea to the next: the branch it belongs to)
  for (const [center, out] of under) {
    if (over.has(center) || out.length < 2) continue
    for (const { childId: branch } of out) {
      const ideas = []
      let at = branch
      while (under.get(at)?.length === 1 && over.get(at)?.length === 1 && ideas.length < byId.size) {
        const [line] = under.get(at)
        if (line.label) { ideas.length = 0; break }
        at = line.childId
        ideas.push(at)
      }
      if (ideas.length < 2 || under.has(at) || over.get(at).length !== 1 || ideas.some((id) => before.has(id)) || !alike(ideas.map((id) => byId.get(id)), byId.get(branch))) continue
      ideas.slice(1).forEach((id, i) => branchOf.set(key(ideas[i], id), branch))
    }
  }
  if (!branchOf.size) return operations
  const next = [], joined = new Map()
  for (const op of operations) {
    const pairs = op?.kind === 'connect_nodes' && listed(op, 'from') && listed(op, 'to') ? pairsOf(op) : null
    if (!pairs?.length) { next.push(op); continue }
    const { from: _from, to: _to, ids, ...same } = op, look = JSON.stringify(same), hung = pairs.map(([from, to]) => [branchOf.get(key(from, to)) ?? from, to])
    if (ids && hung.every(([from], i) => from === pairs[i][0])) { next.push(op); continue }
    // (the lines of one branch that look alike go in one operation; a line's own name goes: it said which two it joined)
    for (const [from, to] of hung) {
      const name = key(from, look), had = joined.get(name)
      if (had) { if (!had.to.ids.includes(to)) had.to.ids.push(to); continue }
      const made = { ...same, from: { ids: [from] }, to: { ids: [to] } }
      joined.set(name, made)
      next.push(made)
    }
  }
  return next
}
