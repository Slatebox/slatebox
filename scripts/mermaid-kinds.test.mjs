// Every Mermaid kind Slatebox reads beyond flowcharts, mind maps and Gantt charts (W1.2): class,
// state, ER, C4 and architecture diagrams as notes and lines; a kanban as a team board and a
// quadrant chart as an impact x effort board. Each reading is checked against Mermaid's own parser
// (mermaid-oracle.mjs), each board against the engine's own check, and class, state and ER go
// round the whole way: read, drawn on a slate by the engine's applier, written back as Mermaid
// (which Mermaid reads), read again, the same structure.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { diagramPlans, parseMermaid, slateToMermaid, MermaidError } from '../web/app/imports/api/common/mermaid/index.mjs'
import { MARK_STYLE, STICKY_STYLE, readEnds } from '../web/app/imports/api/common/mermaid/kinds.mjs'
import { boardOfChart } from '../web/app/imports/api/common/mermaid/boards.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { readMermaid, sniffMermaid } from '../web/app/server/diagram-import/readers/mermaid.mjs'
import { mermaidAccepts, mermaidKindStructure, mermaidModule } from './mermaid-oracle.mjs'
import { KIND_CASES, ROUND_TRIP_KINDS } from './mermaid-kind-cases.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = appRequire('slateboxjs/operations')
const { validateWorkshop } = appRequire('slateboxjs/workshops/model')
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')

/** Plans drawn on an empty slate by the engine's own applier. */
function drawnSlate(drawn, name = '') {
  let slate = { options: { name }, nodes: [] }
  for (const plan of drawn.plans) slate = applyPlanToJSON(slate, plan, { requireMatches: true }).slate
  return slate
}
const ops = (drawn) => drawn.plans.flatMap((p) => p.operations)
const added = (drawn) => ops(drawn).filter((op) => op.kind === 'add_nodes')
const noteNamed = (drawn, first) => added(drawn).find((op) => op.text.split('\n')[0] === first)
const linesOf = (drawn) => ops(drawn).filter((op) => op.kind === 'connect_nodes')
const textOf = (drawn, id) => added(drawn).find((op) => op.ids[0] === id)?.text

// ─── The structure a reading holds, by names (ids may differ after a round trip) ─────────

function structure(model) {
  const frames = new Map(model.subgraphs.map((s) => [s.id, s]))
  const nodes = new Map(model.nodes.map((n) => [n.id, n]))
  const frameOf = (id) => model.subgraphs.find((s) => s.nodes.includes(id))?.title?.split('\n')[0] ?? null
  const nameOf = (id) => {
    if (frames.has(id)) return `frame:${frames.get(id).title.split('\n')[0]}`
    const n = nodes.get(id)
    if (n.role && n.role !== 'note') return `[${['start', 'end'].includes(n.role) ? n.role : 'mark'}]@${frameOf(id) ?? ''}`
    return n.text.split('\n')[n.text.startsWith('<<') ? 1 : 0]
  }
  return {
    notes: model.nodes.filter((n) => !n.role || n.role === 'note').map((n) => `${n.role === 'note' ? 'note:' : ''}${n.text}`).sort(),
    marks: model.nodes.filter((n) => n.role && n.role !== 'note').map((n) => `${n.role === 'fork' || n.role === 'join' ? 'bar' : n.role}@${frameOf(n.id) ?? ''}`).sort(),
    frames: model.subgraphs.map((s) => `${s.title}:${s.nodes.map(nameOf).sort().join(',')}`).sort(),
    lines: model.edges.map((e) => `${nameOf(e.from)} -${e.type === 'arrow_open' ? '' : e.type === 'double_arrow_point' ? '<>' : '>'}${e.stroke === 'dotted' ? '.' : ''}- ${nameOf(e.to)} : ${e.text}`).sort(),
  }
}

test('a file is known as Mermaid whatever space its first line starts with, and a file of line breaks is read at once', () => {
  for (const space of ['', ' ', '\t', '\u00a0', '\u3000', '\f', '\v', '\u2003 ']) {
    assert.ok(sniffMermaid(`${space}flowchart LR\n A --> B`), JSON.stringify(space))
    assert.ok(sniffMermaid(`${space}\`\`\`mermaid\nflowchart LR\n A --> B\n\`\`\``), JSON.stringify(space))
    assert.ok(sniffMermaid(`${space}%% a note\n${space}flowchart LR\n A --> B`), JSON.stringify(space))
  }
  assert.ok(!sniffMermaid('- one\n- two'))
  for (const line of ['\n', '\r', '\r\n', '\u2028', ' \n']) {
    const t = performance.now()
    sniffMermaid(line.repeat(40000))
    assert.ok(performance.now() - t < 1000, JSON.stringify(line))
  }
})

// ─── Mermaid reads every case ──────────────────────────────────────────

test('every case is Mermaid that Mermaid itself reads', async () => {
  for (const [kind, text] of Object.entries(KIND_CASES)) assert.ok(await mermaidAccepts(text), kind)
})

// ─── Class diagrams ────────────────────────────────────────────────────

test('a class diagram: each class one note with its members as rows, the classes Mermaid reads', async () => {
  const model = parseMermaid(KIND_CASES.class)
  assert.equal(model.type, 'class')
  assert.equal(model.direction, 'LR')
  const oracle = await mermaidKindStructure(KIND_CASES.class)
  const ours = model.nodes.filter((n) => !n.role)
  // Every class Mermaid reads is a note, named as Mermaid names it, with the same members.
  assert.equal(ours.length, oracle.classes.length)
  for (const cls of oracle.classes) {
    const note = model.nodes.find((n) => n.id === cls.id)
    assert.ok(note, cls.id)
    const lines = note.text.split('\n')
    if (cls.annotations.length) assert.equal(lines.shift(), `<<${cls.annotations[0]}>>`, cls.id)
    const name = lines.shift()
    assert.equal(name.replace(/<[^>]*>$/, ''), cls.name.replace(/<[^>]*>$/, ''), cls.id)
    // Mermaid shows a method's return type after a colon (makeSound() : void); the note keeps it as written.
    assert.deepEqual(lines.sort(), cls.members.map((m) => m.replace(/\)\s*:\s*/, ') ')), cls.id)
  }
  assert.equal(model.nodes.find((n) => n.id === 'Duck').text, 'Duck<T>\n+swim()', 'a generic is shown as <T>')
  assert.equal(model.nodes.find((n) => n.id === 'Shape').text, '<<interface>>\nA shape with a label\n+area() double')
  // Every relation is a line (Mermaid's, plus the note's dotted line).
  assert.equal(model.edges.filter((e) => !e.from.startsWith('note')).length, oracle.relations.length)
  assert.deepEqual(model.subgraphs.map((s) => [s.title, s.nodes]), [['Sea', ['Fish', 'Coral']]], 'a class named first outside its namespace is still in it')
})

test('a class relation is a line pointing at its marked end, its kind and cardinality in words', () => {
  const drawn = diagramPlans(parseMermaid(KIND_CASES.class))
  assert.equal(drawn.kind, 'class')
  const line = (from, to) => linesOf(drawn).find((op) => op.from.ids[0] === from && op.to.ids[0] === to)
  assert.deepEqual(line('Duck', 'Animal').style, { label: 'extends', showParentArrow: false, showChildArrow: true })
  assert.equal(line('Fish', 'Animal').style.label, 'extends: swims')
  assert.equal(line('Duck', 'Shape').style.label, 'implements')
  assert.equal(line('Duck', 'Shape').style.lineDash, 'dotted')
  assert.equal(line('Feather', 'Duck').style.label, 'part of: has [many → 1]')
  assert.equal(line('Animal', 'Zoo').style.label, 'belongs to')
  assert.deepEqual(line('Duck', 'Water').style, { showParentArrow: false, showChildArrow: true, lineDash: 'dotted' })
  assert.deepEqual(line('Pond', 'Water').style, { showParentArrow: false, showChildArrow: false })
  // Members read from the top left; a Mermaid note is a sticky note on a dotted line.
  assert.equal(added(drawn).find((op) => op.ids[0] === 'Animal').style.textXAlign, 'left')
  const sticky = noteNamed(drawn, 'can fly')
  assert.equal(sticky.style.backgroundColor, STICKY_STYLE.backgroundColor)
  assert.equal(line(sticky.ids[0], 'Duck').style.lineDash, 'dotted')
  // The namespace is a frame drawn first, behind its classes.
  assert.equal(added(drawn)[0].text, 'Sea')
  assert.equal(drawn.frames, 1)
})

// ─── State diagrams ────────────────────────────────────────────────────

test('a state diagram: the states Mermaid reads, start and end as small circles, choice and fork as marks', async () => {
  const model = parseMermaid(KIND_CASES.state)
  assert.equal(model.type, 'state')
  const oracle = await mermaidKindStructure(KIND_CASES.state)
  // Mermaid lists the states at the top (a composite state's own are in its document).
  const named = oracle.states.filter((s) => !/_(start|end)$/.test(s.id))
  const inside = new Set(model.subgraphs.flatMap((s) => s.nodes))
  const ours = new Set([...model.nodes.filter((n) => !['start', 'end', 'note'].includes(n.role) && !inside.has(n.id)).map((n) => n.id), ...model.subgraphs.map((s) => s.id)])
  assert.deepEqual([...ours].sort(), named.map((s) => s.id).sort())
  assert.deepEqual(model.subgraphs.find((s) => s.id === 'Moving').nodes.filter((id) => !id.startsWith('[*]')).sort(), ['Fast', 'Slow'])
  assert.ok(oracle.states.find((s) => s.id === 'Moving').composite)
  for (const s of named.filter((x) => ['choice', 'fork', 'join'].includes(x.type))) assert.equal(model.nodes.find((n) => n.id === s.id).role, s.type)
  assert.equal(model.nodes.find((n) => n.id === 'Parked').text, 'Parked for the night\nengine off')
  assert.deepEqual(structure(model).marks, ['bar@', 'choice@', 'end@', 'end@Moving', 'start@', 'start@Moving'])
  const drawn = diagramPlans(model)
  const marks = added(drawn).filter((op) => op.text === '')
  const start = marks.find((op) => op.style.borderColor === MARK_STYLE.start.borderColor && op.shape === 'circle')
  const end = marks.find((op) => op.style.borderColor === MARK_STYLE.end.borderColor)
  assert.ok(start && end)
  assert.equal(end.style.borderWidth, 5)
  assert.ok(marks.some((op) => op.shape === 'diamond'))
  assert.ok(marks.some((op) => op.shape === 'rectangle' && op.height === 20 && op.width === 140), 'a fork is a thin bar')
  // The composite state is a frame holding its own start and end; a line to it ends at the frame.
  assert.equal(drawn.frames, 1)
  assert.ok(linesOf(drawn).some((op) => op.to.ids[0] === 'Moving' && op.style.label === 'push'))
})

// ─── ER diagrams ───────────────────────────────────────────────────────

test('an ER diagram: each entity one note with its fields as rows, cardinality in words as Mermaid reads it', async () => {
  const model = parseMermaid(KIND_CASES.er)
  assert.equal(model.type, 'er')
  const oracle = await mermaidKindStructure(KIND_CASES.er)
  for (const entity of oracle.entities) {
    const note = model.nodes.find((n) => n.id === entity.key)
    const [name, ...rows] = note.text.split('\n')
    assert.equal(name, entity.name)
    assert.equal(rows.length, entity.fields.length, entity.name)
    rows.forEach((row, k) => {
      const [type, field, keys, comment] = entity.fields[k]
      assert.ok(row.startsWith(`${type} ${field}`), row)
      for (const key of keys.split(',').filter(Boolean)) assert.match(row, new RegExp(`\\b${key}\\b`))
      if (comment) assert.ok(row.endsWith(JSON.stringify(comment)), row)
    })
  }
  assert.equal(model.edges.length, oracle.relationships.length)
  for (const rel of oracle.relationships) {
    const edge = model.edges.find((e) => e.from === rel.a && e.to === rel.b)
    assert.equal(edge.text, `${rel.label} [${rel.tail} → ${rel.head}]`)
    assert.equal(edge.stroke === 'dotted', rel.dashed, rel.label)
    assert.equal(edge.type, 'arrow_open')
  }
})

// ─── C4 and architecture ───────────────────────────────────────────────

test('a C4 diagram: its elements in Living architecture\'s shapes and colors, boundaries as frames, relations as lines', async () => {
  const model = parseMermaid(KIND_CASES.c4)
  assert.equal(model.type, 'c4')
  assert.equal(model.title, 'Internet banking containers')
  const oracle = await mermaidKindStructure(KIND_CASES.c4)
  assert.deepEqual(model.nodes.map((n) => n.id).sort(), oracle.shapes.map((s) => s.alias).sort())
  assert.equal(model.edges.length, oracle.rels.length)
  const role = (id) => model.nodes.find((n) => n.id === id).role
  assert.deepEqual(['customer', 'web', 'db', 'jobs', 'mail'].map(role), ['actor', 'service', 'database', 'queue', 'external'])
  const drawn = diagramPlans(model)
  assert.equal(noteNamed(drawn, 'Database').shape.name, 'cylinder', 'a database is a cylinder, as Living architecture draws one')
  assert.equal(noteNamed(drawn, 'Database').style.backgroundColor, ROLE_LOOKS.database.colors.backgroundColor)
  assert.equal(noteNamed(drawn, 'E-mail system').style.borderStyle, 'dashed', 'an outside system is dashed')
  assert.equal(textOf(drawn, 'web'), 'Web app\n[React]\nLets customers bank')
  assert.deepEqual(model.subgraphs.map((s) => [s.title, s.nodes]), [['Internet banking', ['web', 'db', 'jobs']]])
  const line = (from, to) => model.edges.find((e) => e.from === from && e.to === to)
  assert.equal(line('customer', 'web').text, 'Uses [HTTPS]')
  assert.equal(line('web', 'jobs').type, 'double_arrow_point')
  assert.ok(line('web', 'mail'), 'Rel_Back runs the other way')
})

test('an architecture diagram: services by their icons in Living architecture\'s roles, groups as frames', async () => {
  const model = parseMermaid(KIND_CASES.architecture)
  assert.equal(model.type, 'architecture')
  const oracle = await mermaidKindStructure(KIND_CASES.architecture)
  for (const service of oracle.services) assert.equal(model.nodes.find((n) => n.id === service.id).text, service.title)
  assert.deepEqual(model.subgraphs.map((s) => s.id).sort(), oracle.groups.map((g) => g.id).sort())
  assert.equal(model.edges.length, oracle.edges.length)
  const role = (id) => model.nodes.find((n) => n.id === id).role
  assert.deepEqual(['db', 'disk1', 'server', 'web', 'hub'].map(role), ['database', 'objectstore', 'container', 'external', 'junction'])
  assert.deepEqual(model.subgraphs.find((s) => s.id === 'api').nodes.sort(), ['data', 'hub', 'server'])
  assert.equal(model.edges.find((e) => e.from === 'web').type, 'arrow_point')
  const drawn = diagramPlans(model)
  assert.equal(drawn.frames, 2)
  assert.equal(noteNamed(drawn, 'Database').shape.name, 'cylinder')
})

// ─── Boards ────────────────────────────────────────────────────────────

test('a kanban is a team board: its columns as lanes, its items as cards, checked by the engine', async () => {
  const model = parseMermaid(KIND_CASES.kanban)
  const oracle = await mermaidKindStructure(KIND_CASES.kanban)
  const drawn = diagramPlans(model)
  assert.equal(drawn.kind, 'kanban')
  assert.equal(drawn.board.component, 'team-board')
  assert.deepEqual(drawn.plans, [], 'a board is saved as a board, not drawn as notes')
  const workshop = validateWorkshop(drawn.board.workshop)
  assert.equal(workshop.title, 'Sprint 12')
  assert.deepEqual(workshop.lanes.map((l) => l.label), oracle.columns.map((c) => c.label))
  assert.deepEqual(workshop.lanes.map((l) => l.id), ['todo', 'doing', 'review', 'done'])
  assert.deepEqual(workshop.cards.map((c) => [c.label, c.laneId]), [
    ['Write the docs · kim · High', 'todo'], ['Blog post', 'todo'], ['Design grammar · MC-2037', 'doing'], ['Ship it', 'done'],
  ])
  assert.deepEqual(workshop.behaviour.rules, [], 'an imported board starts with no rules')
  assert.equal(drawn.cards, 4)
  assert.equal(drawn.lanes, 4)
})

test('a quadrant chart is an impact × effort board: each point a card scored on the same side of the middle', async () => {
  const model = parseMermaid(KIND_CASES.quadrant)
  const oracle = await mermaidKindStructure(KIND_CASES.quadrant)
  const drawn = diagramPlans(model)
  assert.equal(drawn.board.component, 'impact-effort')
  const workshop = validateWorkshop(drawn.board.workshop)
  assert.deepEqual(workshop.cards.map((c) => c.label).sort(), [...oracle.points].sort())
  assert.deepEqual(workshop.nest.fields.map((f) => f.label), ['Reach', 'Engagement'])
  const scores = Object.fromEntries(workshop.cards.map((c) => [c.label, [c.fields.effort, c.fields.impact]]))
  assert.deepEqual(scores['Campaign B'], [4, 2], '0.45 stays on the low side (4), not rounded over the middle')
  assert.deepEqual(scores['Campaign C'], [6, 7])
  assert.deepEqual(scores['Campaign A'], [3, 6])
  assert.match(drawn.warnings.join('\n'), /“Need to promote” is Do now/)
  // An imported chart starts with no rules, as a kanban does: no square refuses a card.
  assert.deepEqual(workshop.behaviour.rules, [])
  const crowded = diagramPlans(parseMermaid('quadrantChart\n  a: [0.1, 0.9]\n  b: [0.2, 0.8]\n  c: [0.3, 0.7]\n  d: [0.4, 0.6]'))
  assert.deepEqual(validateWorkshop(crowded.board.workshop).behaviour.rules, [], 'four in Do now: no limit set by the import')
  assert.doesNotMatch(crowded.warnings.join('\n'), /Do now holds/)
  assert.deepEqual(crowded.board.workshop.nest.fields.map((f) => f.label), ['Effort', 'Impact'], 'no axes: the board\'s own names')
})

test('a kanban or quadrant chart past a board\'s limits is drawn as frames of notes, and says so', () => {
  const columns = Array.from({ length: 6 }, (_, k) => `  c${k}[Column ${k}]\n    i${k}[Item ${k}]`).join('\n')
  const wide = diagramPlans(parseMermaid(`kanban\n${columns}`))
  assert.equal(wide.board, undefined)
  assert.equal(wide.frames, 6)
  assert.equal(wide.notes, 6)
  assert.match(wide.warnings.join('\n'), /2 to 5 columns/)
  const points = Array.from({ length: 41 }, (_, k) => `  p${k}: [${(k % 10) / 10}, ${(k % 7) / 7}]`).join('\n')
  const many = diagramPlans(parseMermaid(`quadrantChart\n${points}`))
  assert.equal(many.board, undefined)
  assert.equal(many.notes, 41)
  assert.match(many.warnings.join('\n'), /up to 40 cards/)
  const one = diagramPlans(parseMermaid('kanban\n  todo[To do]\n    a[A]'))
  assert.equal(one.frames, 1, 'one column is no board')
  // A long card label is cut to what a board shows, with a warning.
  const long = diagramPlans(parseMermaid(`kanban\n  a[A]\n    x[${'word '.repeat(30)}]\n  b[B]`))
  assert.ok(validateWorkshop(long.board.workshop).cards[0].label.length <= 80)
  assert.match(long.warnings.join('\n'), /cut short/)
})

test('a kanban or quadrant chart from a file is drawn as frames; a board comes from Draw Mermaid', () => {
  const read = readMermaid(KIND_CASES.kanban)
  assert.equal(read.asFrames, true)
  assert.equal(read.subgraphs.length, 4)
  assert.match(read.warnings.join('\n'), /paste it into Draw Mermaid/)
})

// ─── Round trip: read, drawn, written, read again ───────────────────────

for (const kind of ROUND_TRIP_KINDS) {
  test(`a ${kind} diagram goes round: drawn on a slate, written back as Mermaid that Mermaid reads, the same structure`, async () => {
    const model = parseMermaid(KIND_CASES[kind])
    const slate = drawnSlate(diagramPlans(model), model.title ?? '')
    const out = slateToMermaid(slate, { format: kind })
    assert.equal(out.format, kind)
    assert.deepEqual(out.warnings, [], out.mermaid)
    assert.ok(await mermaidAccepts(out.mermaid), out.mermaid)
    const again = parseMermaid(out.mermaid)
    assert.equal(again.type, kind)
    assert.deepEqual(structure(again), structure(model), out.mermaid)
    // And once more: what was written writes the same text again.
    const second = slateToMermaid(drawnSlate(diagramPlans(again)), { format: kind })
    assert.deepEqual(structure(parseMermaid(second.mermaid)), structure(model))
    if (kind === 'er') {
      // Mermaid reads the written cardinality as the original's.
      const oracle = await mermaidKindStructure(out.mermaid)
      const first = await mermaidKindStructure(KIND_CASES.er)
      const ends = (o) => o.relationships.map((r) => `${r.a} ${r.tail}/${r.head} ${r.b} ${r.label} ${r.dashed}`).sort()
      assert.deepEqual(ends(oracle), ends(first))
    }
    if (kind === 'class') {
      const oracle = await mermaidKindStructure(out.mermaid)
      const first = await mermaidKindStructure(KIND_CASES.class)
      const members = (o) => o.classes.map((c) => `${c.name.replace(/<.*>$/, '')}:${c.annotations.join()}:${c.members.join('|')}`).sort()
      assert.deepEqual(members(oracle), members(first))
      const rels = (o) => o.relations.map((r) => `${r.title}:${r.cards.join('/')}`).sort()
      assert.deepEqual(rels(oracle), rels(first))
    }
  })
}

test('any slate with notes is written as a class, state or ER diagram; what a kind cannot say is a warning', async () => {
  const slate = {
    options: { name: 'Plain notes' },
    nodes: [
      { options: { id: 'a', text: 'Order service', xPos: 0, yPos: 0, width: 160, height: 80 }, relationships: { associations: [{ id: 'a->b', parentId: 'a', childId: 'b', label: 'calls', showChildArrow: true }] } },
      { options: { id: 'b', text: 'Billing\nkeeps all invoices', xPos: 300, yPos: 0, width: 160, height: 80 }, relationships: { associations: [] } },
    ],
  }
  for (const format of ['class', 'state', 'er']) {
    const out = slateToMermaid(slate, { format })
    assert.ok(await mermaidAccepts(out.mermaid), out.mermaid)
    assert.ok(out.formats.includes(format))
    assert.equal(out.notes, 2)
    assert.equal(out.lines, 1)
  }
  const er = slateToMermaid(slate, { format: 'er' })
  assert.match(er.mermaid, /^---\ntitle: "Plain notes"\n---\nerDiagram/)
  assert.match(er.warnings.join('\n'), /1 row that is not a field/)
  assert.match(er.warnings.join('\n'), /zero or more at both ends/)
  assert.throws(() => slateToMermaid({ options: {}, nodes: [] }, { format: 'class' }), (error) => error instanceof MermaidError && error.code === 'mermaid_unavailable')
})

test('ordinary notes of any words export as class, state and ER that Mermaid reads', async () => {
  const texts = [
    'Groceries\nDue: Friday\n2 eggs\nBuy milk!',
    'Café crème\nÜber {braces} and "quotes"\nsemi; colon: done',
    '42\n#hash %% not a comment\nback\\slash',
    '<<odd>>\nA <b>bold</b> idea\n[square] (round) ~tilde~',
    'end\nstate\nclass note',
    'one\nmany to\nPK',
    'title\ndirection LR',
    '日本語のメモ\n価格: 100円',
  ]
  const nodes = texts.map((text, k) => ({
    options: { id: `n${k}`, text, xPos: k * 220, yPos: (k % 2) * 160, width: 200, height: 120 },
    relationships: { associations: k ? [{ id: `n${k - 1}->n${k}`, parentId: `n${k - 1}`, childId: `n${k}`, label: k % 2 ? 'leads to: "next"; then' : 'x [1 → many]', showChildArrow: true }] : [] },
  }))
  const slate = { options: { name: 'Odd words' }, nodes }
  for (const format of ['class', 'state', 'er']) {
    const out = slateToMermaid(slate, { format })
    assert.ok(await mermaidAccepts(out.mermaid), `${format}\n${out.mermaid}`)
    assert.equal(out.notes, texts.length, format)
    // And reads back with the words as they were.
    if (format !== 'er') {
      const back = parseMermaid(out.mermaid).nodes.map((n) => n.text).join('\n')
      for (const words of ['Due: Friday', 'semi; colon: done', 'Über {braces} and "quotes"', '#hash %% not a comment', 'back\\slash', '価格: 100円']) assert.ok(back.includes(words), `${format}: ${words}\n${back}`)
    }
  }
  // An ER row that is not Mermaid's type and name is a string field, its words kept as the comment.
  const er = slateToMermaid(slate, { format: 'er' })
  assert.match(er.mermaid, /string Due_Friday "Due: Friday"/)
  assert.match(er.mermaid, /string _2_eggs "2 eggs"/)
  assert.match(er.warnings.join('\n'), /written as a string field, its words kept as the comment/)
})

test('a nested composite state goes round: Mermaid reads it, and it reads back the same', async () => {
  const text = 'stateDiagram-v2\n  [*] --> Active\n  state Active {\n    [*] --> Idle\n    state Busy {\n      [*] --> Working\n      Working --> Waiting : blocked\n      Waiting --> [*]\n    }\n    Idle --> Busy : job\n    Busy --> Idle\n  }\n  Active --> [*]'
  assert.ok(await mermaidAccepts(text))
  const model = parseMermaid(text)
  const out = slateToMermaid(drawnSlate(diagramPlans(model)), { format: 'state' })
  assert.ok(await mermaidAccepts(out.mermaid), out.mermaid)
  assert.deepEqual(structure(parseMermaid(out.mermaid)), structure(model), out.mermaid)
  // Mermaid's own document tree: each composite state, with the composite it sits in.
  const composites = async (source) => {
    const { db } = await (await mermaidModule()).mermaidAPI.getDiagramFromText(source)
    const found = []
    const walk = (doc, parent) => {
      for (const stmt of doc || []) {
        if (stmt.stmt === 'state' && stmt.doc?.length) {
          found.push(`${stmt.id} in ${parent}`)
          walk(stmt.doc, stmt.id)
        }
      }
    }
    walk(db.getRootDocV2().doc, 'root')
    return found.sort()
  }
  assert.deepEqual(await composites(text), ['Active in root', 'Busy in Active'])
  assert.deepEqual(await composites(out.mermaid), await composites(text), out.mermaid)
})

test('a name given twice: a namespace is one namespace; a boundary, group or part named twice is refused at its line', () => {
  const ns = parseMermaid('classDiagram\n  namespace N {\n    class A\n  }\n  namespace N {\n    class B\n  }')
  assert.deepEqual(ns.subgraphs.map((s) => [s.id, s.nodes]), [['namespace:N', ['A', 'B']]])
  assert.equal(diagramPlans(ns).plans.length > 0, true)
  for (const [text, line] of [
    ['C4Context\n  Boundary(b, "B") {\n    System(s, "S")\n  }\n  Boundary(b, "Again") {\n    System(t, "T")\n  }', 5],
    ['C4Context\n  Boundary(x, "X") {\n    System(x, "S")\n  }', 3],
    ['C4Context\n  System(a, "First")\n  System(a, "Second")', 3],
    ['architecture-beta\n  group g(cloud)[G]\n  service g(server)[S]', 3],
    ['architecture-beta\n  group g(cloud)[G]\n  group g(cloud)[Again]', 3],
    ['architecture-beta\n  service s(server)[S]\n  junction s', 3],
  ]) {
    assert.throws(() => parseMermaid(text), (error) => {
      assert.equal(error.code, 'mermaid_invalid', text)
      assert.equal(error.details?.line, line, text)
      assert.match(error.message, /already names/)
      return true
    })
  }
})

test('links on a class or a C4 part are kept on its note, as a flowchart\'s click is', () => {
  const cls = parseMermaid('classDiagram\n  class A\n  class B\n  click A href "https://example.com/a" "tip"\n  link B "https://example.com/b"\n  link A "javascript:alert(1)"')
  assert.equal(cls.nodes.find((n) => n.id === 'A').link, 'https://example.com/a')
  assert.equal(cls.nodes.find((n) => n.id === 'B').link, 'https://example.com/b')
  assert.match(cls.warnings.join('\n'), /link on A is not a web address/)
  const c4 = parseMermaid('C4Context\n  System(a, "A", "does it", $link="https://example.com/c4")\n  System(b, "B", $link="ftp://nope")')
  assert.equal(c4.nodes.find((n) => n.id === 'a').link, 'https://example.com/c4')
  assert.equal(c4.nodes.find((n) => n.id === 'b').link, undefined)
  assert.match(c4.warnings.join('\n'), /link on b is not a web address/)
  const slate = drawnSlate(diagramPlans(c4))
  assert.ok(slate.nodes.some((n) => JSON.stringify(n.options).includes('https://example.com/c4')))
})

test('a long line label reads its ends in one pass', () => {
  const label = `${'x '.repeat(50_000)}`
  const started = performance.now()
  assert.deepEqual(readEnds(`${label}[1 → many]`), { text: label.trim(), tail: '1', head: 'many' })
  assert.deepEqual(readEnds(`a${' '.repeat(100_000)}b`), { text: `a${' '.repeat(100_000)}b`, tail: null, head: null })
  assert.ok(performance.now() - started < 200, 'linear, not quadratic')
  assert.deepEqual(readEnds('part of: has [many → 1]'), { text: 'part of: has', tail: 'many', head: '1' })
  assert.deepEqual(readEnds('no ends [here]'), { text: 'no ends [here]', tail: null, head: null })
})

// ─── Refusals ──────────────────────────────────────────────────────────

test('sequence, pie and journey are still refused with their name; nothing is drawn', () => {
  for (const [text, kind] of [
    ['sequenceDiagram\n  A->>B: hi', 'sequence diagram'],
    ['pie title Pets\n  "Dogs" : 386', 'pie chart'],
    ['journey\n  title My day\n  section Go\n    Walk: 5: Me', 'user journey'],
  ]) {
    assert.throws(() => parseMermaid(text), (error) => {
      assert.equal(error.code, 'mermaid_unsupported')
      assert.match(error.message, new RegExp(`This is a ${kind}`))
      assert.match(error.message, /class, state, entity relationship \(ER\), C4 and architecture diagrams, kanban boards and quadrant charts/)
      return true
    })
  }
})

test('a mistake in each new kind names its line', () => {
  for (const [text, line, words] of [
    ['classDiagram\n  class A {\n    +x\n  class B', null, /never closes/],
    ['classDiagram\n  A <|-- B\n  ??? what', 3, /class diagram/],
    ['stateDiagram-v2\n  [*] --> A\n  state B {\n    C --> D\n', 3, /never closes/],
    ['erDiagram\n  A ||--o{ B : has\n  A {\n    justoneword\n  }', 4, /as a field/],
    ['C4Context\n  Person(a, "A")\n  Mystery(b, "B")', 3, /doesn't know the C4 element Mystery/],
    ['architecture-beta\n  service a(server)[A] in nowhere', 2, /not a group/],
    ['quadrantChart\n  A: [1.5, 0.2]', 2, /each from 0 to 1/],
    ['kanban\n', 1, /no columns/],
  ]) {
    assert.throws(() => parseMermaid(text), (error) => {
      assert.equal(error.code, 'mermaid_invalid', text)
      if (line) assert.equal(error.details?.line, line, text)
      assert.match(error.message, words, text)
      return true
    })
  }
})

// posture 2026-12-11, edges B12: the Mermaid dialog said "Ready: a impact × effort board".
test('the Mermaid dialog names each kind with the right article', async () => {
  const { aOrAn, withArticle } = await import('../web/app/imports/api/common/a-or-an.mjs')
  const { KIND_NAME } = await import('../web/app/imports/api/common/mermaid/plan.mjs')
  assert.equal(withArticle('impact × effort board'), 'an impact × effort board')
  assert.equal(withArticle('team board'), 'a team board')
  assert.equal(withArticle(KIND_NAME.er), 'an ER diagram')
  assert.equal(withArticle(KIND_NAME.c4), 'a C4 diagram')
  assert.equal(withArticle(KIND_NAME.architecture), 'an architecture diagram')
  assert.equal(withArticle(KIND_NAME.mindmap), 'a mind map')
  for (const [word, want] of [['hour-long plan', 'an'], ['user map', 'a'], ['SVG file', 'an'], ['one-pager', 'a'], ['outline', 'an'], ['', 'a']]) assert.equal(aOrAn(word), want, word)
  const dialog = readFileSync(new URL('../web/app/imports/ui/components/slate/MermaidDialog.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(dialog, /Ready: a \$\{|`A \$\{KIND_NAMES/, 'no hardcoded article before a name')
  assert.match(dialog, /Ready: \$\{withArticle\(BOARD_NAMES\[reading\.drawn\.board\.component\]\)\}/)
})
