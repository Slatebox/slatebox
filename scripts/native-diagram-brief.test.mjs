import { strict as assert } from 'node:assert'
import test from 'node:test'
import { nativeBriefGraph, nativeBriefPaths, nativeFlowchartFromBrief, nativeSlateFromBrief, readCreationBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { nativeDrawingContext } from '../web/app/imports/api/common/native-graph-draft.mjs'
import callStatus from '../web/app/imports/api/common/call-status-slate.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'

function read(brief, extra = {}) {
  return readCreationBrief('#' + new URLSearchParams({ brief, ...extra }))
}

test('one create link defaults to drawing and recognizes an explicit request for play', () => {
  assert.equal(read('Draw a flow from Request to Review').play, false)
  assert.equal(read('Build an interactive map of our returns').play, true)
  assert.equal(read('How should returns work?', { play: '1' }).play, true)
  assert.throws(() => readCreationBrief('#brief=one&brief=two'))
  assert.throws(() => read('Question', { source: 'unrecognized' }))
  assert.throws(() => read('Question', { source: 'call-status', play: '1' }))
})

test('free diagrams reuse shared steps on several paths and preserve original brief', () => {
  const { brief } = read('Draw a flow from Request to Review to Approve\nReview -> Ask finance\nReview → Approve')
  const board = nativeSlateFromBrief(brief)
  assert.equal(board.options.creationBrief, brief)
  assert.equal(board.creative, undefined)
  assert.deepEqual(board.nodes.map(n => n.options.text), ['Request', 'Review', 'Approve', 'Ask finance'])
  assert.deepEqual(board.nodes[1].relationships.associations.map(edge => edge.childId), ['step-3', 'step-4'])
  assert.throws(() => nativeSlateFromBrief('Review → '))
})

test('source-backed diagram opens with the source nodes and edges, and can carry another path', () => {
  const original = nativeSlateFromBrief('What should support tell someone starting a new call during the outage?', 'call-status')
  assert.deepEqual(original.nodes, callStatus.nodes)
  assert.equal(original.nodes.flatMap(n => n.relationships.associations).length, 4)
  const custom = nativeSlateFromBrief('New session → Open support ticket', 'call-status')
  assert.equal(custom.options.briefSource, 'call-status')
  assert.equal(custom.nodes.length, 6)
  assert.equal(custom.nodes.find(n => n.options.id === 'new-session').relationships.associations.length, 2)
  assert.equal(callStatus.nodes.length, 5)
})

test('a source-backed instruction stays in the opening message and out of the drawing context', () => {
  const brief = 'Draw exactly seven notes. Copy the five short notes from the existing connected diagram with their exact labels and all their directed arrows. Add two independent notes named On-call owner and Incident log. Omit this request itself from the diagram.'
  const board = nativeSlateFromBrief(brief, 'call-status')
  assert.equal(board.options.creationBrief, brief)
  assert.equal(board.options.briefSource, 'call-status')
  assert.deepEqual(board.nodes, callStatus.nodes)
  const context = nativeDrawingContext(board, brief)
  assert.deepEqual(context.notes.map(note => note.text).sort(), callStatus.nodes.map(node => node.options.text).sort())
  assert.equal(context.connections.length, 4)
})

test('a named source accepts pasted evidence lines and a path through a source note', () => {
  const brief = 'Incident log\r\nOn-call owner\r\nNew session -> Offer a callback'
  const board = nativeSlateFromBrief(brief, 'call-status')
  assert.equal(board.options.creationBrief, brief)
  const added = board.nodes.slice(callStatus.nodes.length)
  assert.deepEqual(added.map(node => node.options.text), ['Incident log', 'On-call owner', 'Offer a callback'])
  assert.ok(board.nodes.find(node => node.options.id === 'new-session').relationships.associations.some(edge => edge.childId === added[2].options.id))
  assert.deepEqual(added.slice(0, 2).map(node => node.relationships.associations), [[], []])
})

test('the retired Friday sample is not a source', () => {
  assert.throws(() => read('What can still ship on Friday?', { source: 'friday-launch' }), /Unknown source/)
})

test('preserves pasted notes and rejects an incomplete or oversized brief', () => {
  assert.deepEqual(nativeSlateFromBrief('Support noticed timeouts\r\nCalls stayed connected').nodes.map(n => n.options.text),
    ['Support noticed timeouts', 'Calls stayed connected'])
  // Restated (6,000 characters, 2026-12-26)
  for (const value of ['', ' '.repeat(20), 'x'.repeat(6001), 'unsafe<tag>']) assert.throws(() => read(value))
})

test('collaboration and budget examples use the same Create slate URL', async () => {
  const { nativeSlateStarters } = await import('../web/app/imports/api/common/creativeSlates.mjs')
  const open = (brief, source) => nativeSlateStarters.get('diagram').readFragment('#' + new URLSearchParams({brief, source}))
  const investigation = await open('Sign-in is down. Which customers still have access, and what should support tell everyone else?', 'sign-in-outage')
  assert.equal(investigation.nodes.length, 6)
  assert.equal(investigation.options.briefSource, 'sign-in-outage')
  const budget = await open('Compare two launch experiments', 'pilot-budget')
  assert.equal(budget.creative.model.kind, 'workshop')
  assert.equal(budget.creative.revision, 0)
  assert.equal(budget.options.creationBrief, 'Compare two launch experiments')
  assert.ok(budget.creative.model.workshop.cards.length)
})

test('a brief row names a source note that wraps over two lines', () => {
  const board = nativeSlateFromBrief('can’t open a workspace → Offer a callback', 'sign-in-outage')
  const blocked = board.nodes.find(node => node.options.id === 'blocked')
  assert.equal(blocked.options.text, 'Can’t open\na workspace')
  const added = board.nodes.at(-1)
  assert.equal(added.options.text, 'Offer a callback')
  assert.ok(blocked.relationships.associations.some(edge => edge.childId === added.options.id))
  assert.equal(board.nodes.filter(node => /can’t open/i.test(node.options.text)).length, 1)
})

// The create_slate tool's own example (owner, 2026-12-02): in claude.ai it drew a diagonal staircase with
// crossing and parallel lines, small words, and the viewer titled it "Visit site".
const SIGNUP = [
  'Visit site -> Sign up -> Send verification email -> Email delivered?',
  'Email delivered? -> Verify email -> Onboarding -> Create first slate',
  'Email delivered? -> Email bounced -> Prompt to correct email address -> Send verification email',
].join('\n')
const boxOf = (o) => ({ x: o.xPos, y: o.yPos, w: o.width, h: o.height })
const middle = (b) => [b.x + b.w / 2, b.y + b.h / 2]
const linesOf = (board) => board.nodes.flatMap((n) => n.relationships.associations.filter((a) => a.parentId === n.options.id))
const textOf = (board) => new Map(board.nodes.map((n) => [n.options.id, n.options.text]))
function crosses([p, q], b, pad = 4) {
  for (let t = 0.02; t <= 0.98; t += 0.01) {
    const x = p[0] + (q[0] - p[0]) * t
    const y = p[1] + (q[1] - p[1]) * t
    if (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad) return true
  }
  return false
}

test('the signup flow is a layered flowchart: one column down, a labelled decision, the loop beside it, each line once', () => {
  const board = nativeFlowchartFromBrief(SIGNUP, null, { name: 'Signup flow' })
  const text = textOf(board)
  const note = (words) => board.nodes.find((n) => n.options.text === words).options
  assert.equal(board.options.name, 'Signup flow')
  assert.equal(board.options.creationBrief, SIGNUP)
  assert.deepEqual(board.nodes.map((n) => n.options.text), ['Visit site', 'Sign up', 'Send verification email', 'Email delivered?',
    'Verify email', 'Onboarding', 'Create first slate', 'Email bounced', 'Prompt to correct email address'])
  // The decision is a diamond; every step a rounded card, its words at the slate's own note size.
  for (const { options: o } of board.nodes) {
    assert.equal(o.shapeHint, o.text === 'Email delivered?' ? 'diamond' : 'roundedrectangle', o.text)
    assert.ok(o.fontSize >= 18 && o.width >= 150 && o.height >= 76, o.text)
  }
  // Each pair of steps joined once; the decision's two lines read Yes and No.
  const lines = linesOf(board).map((a) => [text.get(a.parentId), text.get(a.childId), a.label ?? null])
  assert.deepEqual(lines.map(([a, b]) => a + ' -> ' + b).sort(), [
    'Email bounced -> Prompt to correct email address', 'Email delivered? -> Email bounced', 'Email delivered? -> Verify email',
    'Onboarding -> Create first slate', 'Prompt to correct email address -> Send verification email', 'Send verification email -> Email delivered?',
    'Sign up -> Send verification email', 'Verify email -> Onboarding', 'Visit site -> Sign up',
  ])
  assert.deepEqual(lines.filter(([, , label]) => label).map(([, b, label]) => [b, label]), [['Verify email', 'Yes'], ['Email bounced', 'No']])
  // Layers top-down: every line but the one looping back runs down to the next layer, never across or up.
  for (const a of linesOf(board)) {
    const [from, to] = [boxOf(note(text.get(a.parentId))), boxOf(note(text.get(a.childId)))]
    if (text.get(a.childId) === 'Send verification email' && text.get(a.parentId).startsWith('Prompt')) assert.ok(to.y + to.h < from.y)
    else assert.ok(to.y >= from.y + from.h + 40, text.get(a.parentId) + ' -> ' + text.get(a.childId))
  }
  // The opening steps stand in one column (no staircase); the two branches side by side in one layer.
  const column = ['Visit site', 'Sign up', 'Send verification email'].map((w) => middle(boxOf(note(w)))[0])
  assert.ok(Math.max(...column) - Math.min(...column) <= 1, String(column))
  assert.equal(note('Verify email').yPos, note('Email bounced').yPos)
  assert.ok(note('Verify email').xPos + note('Verify email').width < note('Email bounced').xPos)
  // No two notes overlap, and no line runs through a note it does not join (the loop back included).
  const boxes = board.nodes.map((n) => [n.options.id, boxOf(n.options)])
  for (const [i, [, a]] of boxes.entries()) for (const [, b] of boxes.slice(i + 1)) {
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
  }
  for (const a of linesOf(board)) {
    const ends = [middle(boxOf(note(text.get(a.parentId)))), middle(boxOf(note(text.get(a.childId))))]
    const through = boxes.filter(([id, b]) => id !== a.parentId && id !== a.childId && crosses(ends, b)).map(([id]) => text.get(id))
    assert.deepEqual(through, [], text.get(a.parentId) + ' -> ' + text.get(a.childId))
  }
  // One layout: drawn exactly where the Mermaid importer lays out the same flowchart written as Mermaid.
  const mermaid = diagramPlans(parseMermaid([
    'graph TD', 'a(Visit site) --> b(Sign up) --> c(Send verification email) --> d{Email delivered?}',
    'd -->|Yes| e(Verify email) --> f(Onboarding) --> g(Create first slate)', 'd -->|No| h(Email bounced) --> i(Prompt to correct email address) --> c',
  ].join('\n')), { origin: { x: 36, y: 32 } })
  const placed = mermaid.plans.flatMap((p) => p.operations).filter((op) => op.kind === 'add_nodes')
  assert.deepEqual(board.nodes.map((n) => boxOf(n.options)), board.nodes.map((n) => {
    const op = placed.find((o) => o.text === n.options.text)
    return { x: op.x, y: op.y, w: op.width, h: op.height }
  }))
})

test('a flowchart brief is named by name, else its title row, else its first step', () => {
  assert.equal(nativeFlowchartFromBrief(SIGNUP).options.name, 'Visit site')
  const titled = nativeFlowchartFromBrief('Signup flow:\n' + SIGNUP)
  assert.equal(titled.options.name, 'Signup flow')
  assert.equal(titled.nodes.length, 9)
  assert.ok(!titled.nodes.some((n) => /Signup flow/.test(n.options.text)))
  assert.equal(nativeFlowchartFromBrief('Intake -> Review', null, { name: '  Refund triage ' }).options.name, 'Refund triage')
  // A one-line brief ending in a colon is a step, not a title.
  assert.deepEqual(nativeFlowchartFromBrief('Ideas:').nodes.map((n) => n.options.text), ['Ideas:'])
  // A named source keeps its drawing, under the name given.
  const sourced = nativeFlowchartFromBrief('New session -> Open support ticket', 'call-status', { name: 'Call status' })
  assert.deepEqual(sourced.nodes, nativeSlateFromBrief('New session -> Open support ticket', 'call-status').nodes)
  assert.equal(sourced.options.name, 'Call status')
  const titledSource = nativeFlowchartFromBrief('Call status:\nNew session -> Open support ticket', 'call-status')
  assert.deepEqual(titledSource.nodes, sourced.nodes)
  assert.equal(titledSource.options.name, 'Call status')
  assert.equal(titledSource.options.creationBrief, 'Call status:\nNew session -> Open support ticket')
})

// The ways an agent writes a flowchart's name: none of them is drawn as a step.
test('a flowchart is named by "Name: X", a bare first row, or "X:" before the first path', () => {
  const texts = (board) => board.nodes.map((n) => n.options.text)
  for (const brief of [
    'Name: Signup flow\n' + SIGNUP,
    'Title: Signup flow\n' + SIGNUP,
    'Signup flow\n' + SIGNUP,
    'Signup flow.\n' + SIGNUP,
    'Signup flow: ' + SIGNUP,
  ]) {
    const board = nativeFlowchartFromBrief(brief)
    assert.equal(board.options.name, 'Signup flow', brief)
    assert.equal(board.nodes.length, 9, brief)
    assert.ok(texts(board).includes('Visit site'), brief)
    assert.ok(!texts(board).some((t) => /Signup flow/.test(t)), brief)
    assert.equal(board.options.creationBrief, brief)
  }
  // One row: the words before a colon name it, its path is drawn.
  const one = nativeFlowchartFromBrief('Release flow: Idea -> Draft -> Ship')
  assert.equal(one.options.name, 'Release flow')
  assert.deepEqual(texts(one), ['Idea', 'Draft', 'Ship'])
  // A numbered step keeps its words, as does a clock time.
  assert.deepEqual(texts(nativeFlowchartFromBrief('Step 1: Visit site -> Sign up')), ['Step 1: Visit site', 'Sign up'])
  assert.deepEqual(texts(nativeFlowchartFromBrief('9:00 standup -> Review')), ['9:00 standup', 'Review'])
  // A bare row among other bare rows is a note, and a bare question is a decision, not a name.
  assert.deepEqual(texts(nativeFlowchartFromBrief('Incident log\nOn-call owner\nPage -> Ack')), ['Incident log', 'On-call owner', 'Page', 'Ack'])
  assert.equal(nativeFlowchartFromBrief('Ready to ship?\nIdea -> Ship').options.name, 'Ready to ship?')
  assert.deepEqual(texts(nativeFlowchartFromBrief('Ready to ship?\nIdea -> Ship')), ['Ready to ship?', 'Idea', 'Ship'])
  // Beside a source, a bare first row is still a pasted note.
  const sourced = nativeFlowchartFromBrief('Incident log\nNew session -> Offer a callback', 'call-status')
  assert.ok(sourced.nodes.some((n) => n.options.text === 'Incident log'))
})

test('numbered rows lose their numbers, as dashed rows lose their dashes', () => {
  const board = nativeFlowchartFromBrief('Onboarding:\n1. Invite teammate -> Accept invite\n2) Accept invite -> Share slate')
  assert.equal(board.options.name, 'Onboarding')
  assert.deepEqual(board.nodes.map((n) => n.options.text), ['Invite teammate', 'Accept invite', 'Share slate'])
  assert.deepEqual(nativeBriefPaths('- A -> B\n10. B -> C'), [['A', 'B'], ['B', 'C']])
})

test('words on a line: ->|label|, Mermaid\'s -- label -->, and a yes or no written as a step', () => {
  const graph = nativeBriefGraph([
    'Paid? ->|yes| Ship',
    'Paid? -- no --> Send a reminder -> Paid?',
    'Stock left? -> no -> Reorder',
    'Stock left? -> Pack',
    'Pack -> Ship',
  ].join('\n'))
  const said = graph.edges.map((e) => [graph.steps.find((s) => s.id === e.from).text, graph.steps.find((s) => s.id === e.to).text, e.label])
  assert.deepEqual(said, [
    ['Paid?', 'Ship', 'Yes'], ['Paid?', 'Send a reminder', 'No'], ['Send a reminder', 'Paid?', ''],
    ['Stock left?', 'Reorder', 'No'], ['Stock left?', 'Pack', 'Yes'], ['Pack', 'Ship', ''],
  ])
  assert.deepEqual(graph.steps.filter((s) => s.decision).map((s) => s.text), ['Paid?', 'Stock left?'])
  // A hyphenated step is one step; the yes and no words leave the step list the conversation reads too.
  assert.deepEqual(nativeBriefPaths('Sign-up -> Check-in, then Follow-up'), [['Sign-up', 'Check-in', 'Follow-up']])
  assert.deepEqual(nativeBriefPaths('Ready? -> yes -> Go'), [['Ready?', 'Go']])
  // A row written twice, or a pair joined again, is one line; its words are the first given.
  const twice = nativeFlowchartFromBrief('A -> B -> C\nA -> B -> C\nB ->|again| C')
  assert.deepEqual(linesOf(twice).map((a) => [a.parentId, a.childId, a.label ?? null]), [['step-1', 'step-2', null], ['step-2', 'step-3', 'again']])
})
