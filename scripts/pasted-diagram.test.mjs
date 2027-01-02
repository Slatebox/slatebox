// A diagram pasted into "What should we make?" or Ask Slatebox goes to the importer, exact and with no agent; the words round it
// come after. Before (2026-12-31, live 2.98.1) the same text was drawn as typed steps: 11 broken notes for these 6.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MESSAGE_MAX } from '../web/app/imports/api/common/words-limit.mjs'
import { readFileSync } from 'node:fs'
import { showImported } from '../web/app/imports/ui/common/showImported.mjs'
import { asksAbout, pastedDiagram, pastedShown, pastedStopped } from '../web/app/imports/api/common/pasted-diagram.mjs'
import { firstTextPlan, textRoute } from '../web/app/imports/api/common/first-slate.mjs'
import { firstSlateContent, firstSlateDrawn, whereStopped } from '../web/app/server/first-slate-board.mjs'
import { pastedLayout } from '../web/app/server/pasted-layout.mjs'
import { nativeSlateStarters } from '../web/app/imports/api/common/creativeSlates.mjs'
import { slateFromBrief } from '../web/app/imports/api/common/brief-slate.mjs'
import { drawnAsTyped, nativeRequestKind, needsDrafting } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { diagramPlans } from '../web/app/imports/api/common/mermaid/plan.mjs'
import { PANE_WORDS } from '../web/app/imports/api/common/ask-pane.mjs'
import { importPasted, pasteIn } from '../web/app/imports/api/common/chat-intents/pasted-import.mjs'
import { asPasted, readShell } from '../web/app/imports/ui/pages/shellHandover.mjs'

const PARCEL = `flowchart TD
  A[Late parcel] --> B{Is it moving?}
  B -->|Yes| C[Send the new date]
  B -->|No, 3 days| D[Ask the carrier]
  D --> E{Lost?}
  E -->|Yes| F[Refund or new parcel]
  E -->|No| C`
const NOTES = ['Ask the carrier', 'Is it moving?', 'Late parcel', 'Lost?', 'Refund or new parcel', 'Send the new date']
const LINES = ['Ask the carrier > Lost?', 'Is it moving? > Ask the carrier: No, 3 days', 'Is it moving? > Send the new date: Yes',
  'Late parcel > Is it moving?', 'Lost? > Refund or new parcel: Yes', 'Lost? > Send the new date: No']
const layOut = pastedLayout(null, 'ana'), made = (text) => firstSlateDrawn(firstTextPlan(text), { layOut })
const textOf = (node) => node.options.text.replace(/\s+/g, ' ').trim()
function drawn(slate) {
  const names = new Map(slate.nodes.map((node) => [node.options.id, textOf(node)]))
  const lines = new Map(slate.nodes.flatMap((node) => (node.relationships?.associations ?? []).map((a) => [a.id, a])))
  return {
    notes: [...names.values()].sort(),
    lines: [...lines.values()].map((a) => `${names.get(a.parentId)} > ${names.get(a.childId)}${a.text || a.label ? `: ${a.text || a.label}` : ''}`).sort(),
  }
}
const fence = (body) => '```mermaid\n' + body + '\n```'

test('the diagram and the words round it are told apart', () => {
  const same = (text, words = '') => { const found = pastedDiagram(text); assert.equal(found?.source, PARCEL, text); assert.equal(found.words, words); assert.equal(found.kind, 'mermaid') }
  same(PARCEL)
  same(fence(PARCEL))
  same('```\n' + PARCEL + '\n```')
  same('Make this nicer: \n' + fence(PARCEL), 'Make this nicer')
  same('Make this nicer: ' + fence(PARCEL), 'Make this nicer')
  same('Make this nicer: ' + PARCEL, 'Make this nicer')
  same('Make this nicer:\n\n' + PARCEL, 'Make this nicer')
  same(PARCEL + '\n\nPlease make it look friendlier', 'Please make it look friendlier')
  same('Our flow.\n' + fence(PARCEL) + '\nAdd a step for customs.', 'Our flow.\nAdd a step for customs.')
  same(PARCEL.replace(/\n/g, '\r\n'))
  assert.equal(pastedDiagram('```mermaid\n' + PARCEL).source, PARCEL)
})

test('every kind of Mermaid is known by its own first line', () => {
  for (const text of [
    'mindmap\n  root((Offsite))\n    Travel\n    Food', 'gantt\n  title Move\n  section One\n  Pack :a1, 2026-01-01, 3d', 'sequenceDiagram\n  A->>B: Hi',
    'classDiagram\n  Animal <|-- Duck', 'stateDiagram-v2\n  [*] --> Still', 'erDiagram\n  A ||--o{ B : has', 'graph LR; A-->B', 'graph\n  A --> B',
    'kanban\n  Todo\n    [Write]', '%%{init: {"theme":"dark"}}%%\nflowchart LR\n  A --> B', '---\ntitle: Parcels\n---\nflowchart LR\n  A --> B', 'pie title Pets\n  "Dogs" : 3',
  ]) { const found = pastedDiagram(text); assert.equal(found?.source, text, text); assert.equal(found.words, '') }
})

test('words, lists and typed steps are no diagram text', () => {
  for (const text of [
    'Sign up -> Verify email -> Paid?', 'Paid? -> yes -> Ship\nPaid? -> no -> Remind', 'flowchart\nSign up -> Verify', 'Draw a flowchart: sign up → verify email', 'A --> B\nB --> C',
    'mindmap of our launch', 'Kanban\nTo do\nDoing', 'gantt\nfor the move', 'timeline\nMay: start', 'graph the sales of 2026', 'Make a graph TD style', '```\nnpm start\n```', '{"a": 1}', '',
  ]) assert.equal(pastedDiagram(text), null, text)
})

test('draw.io, Excalidraw, tldraw and PlantUML text go to their importers', () => {
  const xml = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>'
  assert.deepEqual(pastedDiagram(`Make this nicer: ${xml}`), { kind: 'file', fileName: 'pasted.drawio', called: 'draw.io', source: xml, words: 'Make this nicer', lines: 1 })
  const scene = '{"type":"excalidraw/clipboard","elements":[]}'
  assert.equal(pastedDiagram(scene).fileName, 'pasted.excalidraw')
  assert.equal(pastedDiagram(scene).source, scene)
  assert.equal(pastedDiagram('{"tldrawFileFormatVersion":1,"records":[]}').fileName, 'pasted.tldr')
  assert.equal(pastedDiagram('@startuml\nA -> B\n@enduml\nin blue').words, 'in blue')
})

test('the start page draws it as the importer does, with no agent', async () => {
  for (const text of [PARCEL, fence(PARCEL), 'Make this nicer: \n' + fence(PARCEL)]) {
    assert.equal(textRoute(text), 'structured')
    const plan = firstTextPlan(text)
    assert.equal(plan.route, 'diagram')
    assert.deepEqual(drawn(await made(text)), { notes: NOTES, lines: LINES })
  }
  // what the importer could not keep is said
  assert.match((await made('flowchart LR\n  A@{ shape: odd-one, label: "Pack" } --> B')).options.creationBrief, /drawn as a rectangle/)
  // a kanban chart opens as the board it is
  assert.equal((await made('kanban\n  Todo\n    [Write]\n  Done\n    [Plan]')).creative.model.workshop.lanes.length, 2)
})

test('a diagram the importer cannot read names its line, and nothing of it is drawn', async () => {
  const broken = PARCEL.replace('{Is it moving?}', '{Is it moving?')
  await assert.rejects(made(broken), (error) => error.code === 'diagram-unread' && /line \d/.test(error.message))
  await assert.rejects(made('pie title Pets\n  "Dogs" : 3'), (error) => error.code === 'diagram-unread' && /pie chart/.test(error.message))
  assert.match(whereStopped(broken), /line \d/)
  assert.equal(whereStopped(PARCEL), '')
  assert.match(pastedStopped({ called: 'Mermaid' }, 'Line 2: That arrow has no end.'), /^I read this Mermaid up to line 2: That arrow has no end\.$/)
})

test('typed steps are drawn as before', () => {
  assert.equal(textRoute('Sign up -> Verify -> Pay'), 'structured')
  assert.equal(firstTextPlan('Sign up -> Verify -> Pay').route, 'steps')
  assert.deepEqual(drawn(firstSlateContent(firstTextPlan('Sign up -> Verify -> Pay'))).notes, ['Pay', 'Sign up', 'Verify'])
  assert.equal(drawnAsTyped('Sign up -> Verify'), true)
  assert.equal(needsDrafting('Sign up -> Verify'), false)
})

test('an agent that gives create_slate Mermaid gets that diagram', async () => {
  assert.deepEqual(drawn(await slateFromBrief(PARCEL, null, { layOut })), { notes: NOTES, lines: LINES })
  await assert.rejects(slateFromBrief(PARCEL.replace('{Is it moving?}', '{Is it moving?'), null, { layOut }), /line \d/i)
})

test('Ask Slatebox never draws diagram text as typed steps: what the importer cannot read is the agent’s', () => {
  assert.equal(drawnAsTyped(PARCEL), false)
  assert.equal(needsDrafting(PARCEL), true)
  assert.equal(nativeRequestKind('flowchart TD\n  A[Add a workshop] --> B[Play the game]'), 'draw')
})

test('in the chat it is imported at once, and the words come after', async () => {
  const calls = []
  const call = async (method, input) => { calls.push([method, input]); return { ok: true, message: 'Imported a Mermaid flowchart: 6 notes, 6 lines.', revision: 4 } }
  const out = await importPasted(pastedDiagram('Make this nicer: ' + PARCEL), call, { shareId: 'abc' })
  assert.deepEqual(calls, [['slates.importMermaid', { mermaid: PARCEL, shareId: 'abc' }]])
  assert.deepEqual(out, { ok: true, reply: 'Imported a Mermaid flowchart: 6 notes, 6 lines.', then: 'Make this nicer' })
  // a kanban chart is a board there: Stop never says that Undo takes it off (PANE_WORDS.pasteLanded)
  const board = await importPasted(pastedDiagram(PARCEL), async () => ({ ok: true, message: 'Imported.', board: { lanes: 2 } }), { shareId: 'abc' })
  assert.doesNotMatch(PANE_WORDS.pasteLanded(board.then, board.board), /Undo/)
  assert.match(PANE_WORDS.pasteLanded(out.then, out.board), /Undo takes it off/)
  const bad = await importPasted(pastedDiagram(PARCEL), async () => { throw Object.assign(new Error('x'), { error: 'mermaid_invalid', reason: 'Line 2: That shape is never closed.' }) }, { shareId: 'abc' })
  assert.equal(bad.ok, false)
  assert.match(bad.reply, /line 2/)
  const scene = '{"type":"excalidraw","elements":[]}'
  await importPasted(pastedDiagram(scene), call, { shareId: 'abc' })
  // a guest is told what an account brings, and the paste is not lost to the agent; any other refusal is said as it is
  const guest = await importPasted(pastedDiagram(scene), async () => { throw Object.assign(new Error('x'), { error: 'registration_required', reason: 'Create an account to do this.' }) }, { shareId: 'abc' })
  assert.equal(guest.refused.error, 'guest')
  assert.match(guest.refused.reason, /Excalidraw/)
  const paused = await importPasted(pastedDiagram(PARCEL), async () => { throw Object.assign(new Error('x'), { error: 'rate_limited', reason: 'Wait a moment.' }) }, { shareId: 'abc' })
  assert.equal(paused.refused.reason, 'Wait a moment.')
  assert.deepEqual(calls.at(-1), ['slates.importDiagram', { text: scene, fileName: 'pasted.excalidraw', shareId: 'abc' }])
  assert.equal(pastedShown(pastedDiagram('Make this nicer: ' + PARCEL)), 'Make this nicer\n(Pasted diagram, 7 lines)')
})

test('a paste into the served page’s one-line box keeps its lines', () => {
  for (const flat of [PARCEL.replace(/\n/g, ' '), PARCEL.replace(/\n/g, '')]) {
    assert.equal(asPasted(flat, PARCEL), PARCEL)
    assert.equal(asPasted('Make this nicer: ' + flat, PARCEL), 'Make this nicer: \n' + PARCEL)
  }
  assert.equal(asPasted('something else', PARCEL), 'something else')
  assert.equal(asPasted('Plan the offsite', null), 'Plan the offsite')
})

test('a long paste is read as the file it became, any other file is not', () => {
  assert.equal(pasteIn('Make this nicer', { pasted: PARCEL }).words, 'Make this nicer')
  assert.equal(pasteIn('', { pasted: PARCEL }).words, '')
  assert.equal(pasteIn(PARCEL, { pasted: '' }), null)
  assert.equal(pasteIn('Draw it here', null), null)
})

test('the served page hands a message sent there on with the lines it was pasted with', () => {
  const at = { 'data-sb-paste': PARCEL, 'data-sb-sent': PARCEL.replace(/\n/g, ' ') }
  const shell = { getAttribute: (name) => at[name] ?? null, scrollTop: 0 }
  const read = readShell({ shell, input: { value: '', hasAttribute: () => false } }, { activeElement: null })
  assert.equal(read.sent, PARCEL)
  assert.equal(read.value, '')
})

test('a list under a drawing\u2019s name keeps its words', () => {
  for (const text of [
    'flowchart\nReceive (email)\nCheck (Anna)\nPay (bank)', 'graph\nSales (up 10%)\nCosts (down)', 'graph\nMonday -- sales\nTuesday -- costs', 'graph\n-- sales\n-- costs', 'graph\n---\nsales',
    'graph\nsales --only in May', 'graph\n|---|---|\n| a | b |', 'gantt\ntitle page\ncover', 'timeline\ntitle of the talk\nMay start', 'erDiagram', 'gitGraph:\nexplain this term', 'What is the difference between: flowchart TD',
    'pie\n"Apple": 3 cups',
  ]) assert.equal(pastedDiagram(text), null, text)
  for (const line of ['A --- B', 'A == yes ==> B', 'A -. no .-> B', 'A -- yes --> B', 'A ~~~ B', '\u00c9tape --> Fin', '(One) --o Two']) assert.ok(pastedDiagram('flowchart\n' + line), line)
})

test('a question about a diagram is the agent\u2019s, with the whole text', () => {
  for (const words of ['What does this do?', 'Why is this wrong?', 'Explain in one sentence, do not draw', 'Can you explain this', 'Don\u2019t import it yet, is step two right?', 'Is this right?', '\u00bfQu\u00e9 hace esto?', 'Hi, how does this end?', 'Tell me what is missing']) {
    assert.equal(asksAbout(words), true, words)
    assert.equal(pasteIn(`${words}\n${fence(PARCEL)}`), null, words)
    assert.equal(textRoute(`${words}\n${fence(PARCEL)}`), 'talk', words)
    assert.equal(firstTextPlan(`${words}\n${fence(PARCEL)}`).board, null, words)
  }
  for (const words of ['', 'Make this nicer', 'Can you make this nicer?', 'Could you draw this?', 'Draw this and add a step for customs', 'Our flow.', 'When it stands, color it blue', 'Is it possible to turn this blue?']) assert.equal(asksAbout(words), false, words)
})

test('a name above a diagram is no question: drawn, and its words go with it', () => {
  for (const words of ['Review process', 'Check in at the desk', 'How we handle a late parcel:', 'What we do when a parcel is late', 'Compare and approve quotes']) {
    assert.equal(asksAbout(words), false, words)
    assert.deepEqual([pasteIn(`${words}\n${PARCEL}`)?.source, pasteIn(`${words}\n${PARCEL}`)?.words], [PARCEL, words.replace(/:$/, '')], words)
  }
  for (const words of ['Review this', 'Check my flow', 'Compare these', 'How do we handle a late parcel', 'How we handle it, is that right?', 'What should we change', 'Review the diagram below',
    'Check for errors', 'Review for mistakes', 'Check if anything is missing', 'Review the steps', 'Review', 'Review.', 'Please review', 'Check carefully', 'Compare with last year', 'Review and suggest what is missing']) assert.equal(asksAbout(words), true, words)
})

test('what an import made comes into view, also where its notes take a while, and never over a view somebody moved', async () => {
  const slow = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
  const page = () => {
    const on = {}, notes = [{ options: { id: 'own' } }], engine = { fits: [], nodes: { allNodes: notes }, fitToContent() { engine.fits.push(notes.length) }, element: { addEventListener: (kind, say) => { on[kind] = say }, removeEventListener: (kind) => { delete on[kind] } } }
    return { engine, on, draw: (...ids) => notes.push(...ids.map((id) => ({ options: { id } }))) }
  }
  const ids = ['a', 'b', 'c', 'd'], timing = { step: 5, quiet: 60 }
  const late = page()
  showImported(() => late.engine, ids, timing)
  await slow(20); assert.deepEqual(late.engine.fits, [])
  late.draw('a', 'b'); await slow(40); late.draw('c'); await slow(40); late.draw('d'); await slow(20)
  assert.deepEqual(late.engine.fits, [3, 5], 'with the first notes, and with all of them')
  assert.deepEqual(Object.keys(late.on), [], 'nothing is listened for afterwards')
  const moved = page()
  showImported(() => moved.engine, ids, timing)
  moved.draw('a'); await slow(20); moved.on.wheel(); moved.draw('b', 'c', 'd'); await slow(20)
  assert.deepEqual([moved.engine.fits, Object.keys(moved.on)], [[2], []])
  const gone = page()
  showImported(() => gone.engine, ids, timing)
  gone.draw('a'); await slow(120); assert.deepEqual([gone.engine.fits, Object.keys(gone.on)], [[2], []], 'the rest never came')
})

test('the page is told what a pasted diagram made, and shows it; a board shows itself', async () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.equal(canvas.match(/revealPasted\(asked\)/g).length, 2, 'both conversations')
  for (const [made, imported] of [[{ revision: 4, created: ['a', 'b'], message: 'In.' }, ['a', 'b']], [{ revision: 4, created: ['a'], board: {}, message: 'In.' }, []]]) {
    let told = null
    await importPasted(pastedDiagram(PARCEL), async () => made, { shareId: 's', onKeeping: (asked) => { told = asked } })
    assert.deepEqual(await told, { revisions: [4], imported })
  }
})

test('a very long paste comes over whole from the served page', () => {
  const long = Array.from({ length: 60000 }, (_, at) => `word${at}`)
  assert.equal(asPasted('Read this: ' + long.join(' '), long.join('\n')), 'Read this: \n' + long.join('\n'))
  assert.equal(asPasted(long.join('') + ' and more', long.join('\r\n')), long.join('\n') + '\nand more')
})

test('a larger diagram is laid out as Import a diagram has it done, for each way in', async () => {
  const text = 'flowchart LR\n' + Array.from({ length: 90 }, (_, at) => `a${at} --> a${at + 1}`).join('\n'), jobs = []
  const elsewhere = async (job, about) => { jobs.push(about); return pastedPlans(job) }
  const pastedPlans = ({ source, options }) => diagramPlans(source.model, options)
  const there = pastedLayout(elsewhere, 'ana')
  assert.equal((await firstSlateDrawn(firstTextPlan(text), { layOut: there })).nodes.length, 91)
  assert.equal((await slateFromBrief(text, null, { layOut: there })).nodes.length, 91)
  assert.equal((await nativeSlateStarters.get('diagram').readFragment('#' + new URLSearchParams({ brief: text }), { layOut: there })).nodes.length, 91)
  assert.deepEqual(jobs, Array(3).fill({ person: 'ana', plan: false }))
  await assert.rejects(made(text), (error) => error.code === 'diagram-not-drawn' && error.status === 422)
  await assert.rejects(slateFromBrief(text), /cannot be laid out here/)
  assert.equal(whereStopped(text), '')
})

test('a heading above a diagram is its title: drawn at once, no agent, and a new slate is named after it', async () => {
  for (const [line, name] of [['# Late parcels', 'Late parcels'], ['## Refunds over 50 euros', 'Refunds over 50 euros'], ['**Late parcels**', 'Late parcels'], ['### How we handle a late parcel:', 'How we handle a late parcel'],
    ['**Review process**:', 'Review process'], ['## What happens when a parcel is late ##', 'What happens when a parcel is late'], ['# **Check-in flow**', 'Check-in flow']]) {
    for (const text of [`${line}\n${PARCEL}`, `${line}\n\n${fence(PARCEL)}`]) {
      const found = pasteIn(text)
      assert.deepEqual([found?.title, found?.words, found?.source], [name, '', PARCEL], line)
      assert.equal(textRoute(text), 'structured', line)
      const slate = await made(text)
      assert.deepEqual(drawn(slate), { notes: NOTES, lines: LINES }, line)
      assert.deepEqual([slate.options.name, slate.options.creationBrief], [name, `${name}\n(Pasted diagram, 7 lines)`])
      assert.equal((await slateFromBrief(text, null, { layOut })).options.name, name)
      assert.equal((await importPasted(found, async () => ({ ok: true, message: 'Imported.' }), { shareId: 'abc' })).then, '', 'nothing is left for the agent')
    }
  }
  assert.equal(pasteIn('', { pasted: `# Review process\n${PARCEL}` }).title, 'Review process')
  // the diagram's own title names the slate, and a line that only says it again asks nothing; a board without one takes the heading
  const titled = `---\ntitle: Late parcels\n---\n${PARCEL}`
  assert.equal((await made(`# Review process\n${titled}`)).options.name, 'Late parcels')
  assert.deepEqual([pasteIn(`Late parcels:\n${titled}`).title, pasteIn(`Late parcels:\n${titled}`).words], ['Late parcels', ''])
  assert.equal(pasteIn('Move\ngantt\n  title Move\n  section One\n  Pack :a1, 2026-01-01, 3d').words, '')
  assert.equal(pasteIn(`Hide the arrows\n${titled}`).words, 'Hide the arrows')
  assert.equal((await made('# Review process\nkanban\n  Todo\n    [Write]\n  Done\n    [Plan]')).options.name, 'Review process')
  // what is asked below still goes to the agent
  const both = pasteIn(`# Review process\n${PARCEL}\n\nAdd a step for customs`)
  assert.deepEqual([both.title, both.words], ['Review process', 'Add a step for customs'])
  assert.equal(pasteIn(`# Review process\n${PARCEL}\n\nWhat does this do?`), null)
  assert.equal(pasteIn(`# What is missing here?\n${PARCEL}`), null)
})

test('any other line above a diagram is never taken for its title: a wish has no question mark either, and all of it reaches the agent', () => {
  // doc-reader's wishes and remarks, 2026-12-31: 105 of them were once read as titles and lost
  const lines = [
    'The second box is wrong', 'Arrows go the wrong way', 'There is a mistake in the arrows', 'Spelling mistakes in here', 'The arrows cross',
    'Bigger boxes', 'Dark theme', 'Dark mode', 'Green boxes', 'Rounded corners', 'Icons on every step', 'One step per team', 'Swimlanes by team',
    'As a mind map', 'As a Gantt chart', 'As swimlanes', 'For a board meeting', 'For the CEO, one page', 'On one page', 'Needs a legal step',
    'Missing: a legal step', 'Customs step is missing', 'Our logo on top', 'Left to right', 'Landscape', 'Spanish version', 'Spanish',
    'German translation', 'Two columns', 'This in blue', 'We need a legal step', 'We are missing a step', 'You forgot customs',
    'Step two is out of date', 'Legal comes before customs', 'B goes to C, not D', 'Replace B by "Pack"', 'Stop after shipping', 'Fewer steps',
    'Shape it like a tree', 'Style it like our slides', 'Same colours as before', 'How about swimlanes', 'How about left to right',
    'What about customs', 'Why not swimlanes', 'Any mistakes', 'Any ideas', 'Thoughts', 'Feedback welcome', 'Opinions', 'Help', 'Fact check',
    'Proofread', 'Proofread this', 'Tell the story', 'Teach me this', 'Which step is slow', 'Turns blue on hover', 'Hide the arrows',
    'Number the steps', 'Break this into two', 'Ship this to my team', 'Send this to Anna', 'Assign each step to somebody', 'Rate this',
    'Evaluate this', 'Assess the risks', 'Analyze this', 'Analyse the flow', 'Estimate the time per step', 'Calculate the cost',
    'Prioritize the steps', 'Color by team', 'Discuss', 'Critique this', 'Verify this', 'Validate the flow', 'Optimize', 'Optimize this',
    'Debug this', 'Document this', 'Outline the steps', 'Pick icons', 'Choose nicer icons', 'Apply our brand', 'Attach a note to B', 'Put icons in',
    'Invite Anna', 'Take out B', 'Get rid of B', 'Cut the last step', 'Join B and C', 'Combine B and C', 'Reduce to five steps', 'Refine',
    'Rework this', 'Restyle', 'Redesign this', 'Redraw', 'Recreate this', 'Rebuild this', 'Transform into a table', 'Trim it', 'Space it out',
    'Spread it out', 'Center it', 'Bold the titles', 'Emphasize B', 'Annotate each step', 'Comment on this', 'Pros and cons of this',
    'Next steps for this', 'Risks of this approach', '日本語にして', 'Сделай короче', 'Tornalo azul', 'Gör den kortare',
    'Review process', 'How it works', 'Our flow.', '# ', '**', '#hashtag', '** **', '*Hide the arrows*', '**Hide** the arrows',
  ]
  for (const line of lines) for (const text of [`${line}\n${PARCEL}`, `${line}\n${fence(PARCEL)}`]) {
    const found = pasteIn(text), whole = pastedDiagram(text)
    assert.equal(whole.title, undefined, line)
    // either the agent has the whole text at once, or the words once the diagram stands
    if (found && /[\p{L}\p{N}]/u.test(line)) assert.equal(found.words, line.replace(/\s*[:,]$/, ''), line)
  }
})

test('long text is read at once, however it is made', () => {
  const fill = (piece, end = '') => piece.repeat(Math.ceil(MESSAGE_MAX / piece.length)).slice(0, MESSAGE_MAX - end.length) + end, third = Math.floor(MESSAGE_MAX / 18)
  const texts = {
    'a name on many lines, then one long line': 'graph\n'.repeat(third) + 'a'.repeat(MESSAGE_MAX - third * 6), 'a name and short lines': fill('graph\na\n'),
    ...Object.fromEntries(['gantt', 'pie', 'mindmap', 'timeline', 'sequenceDiagram', '```', '~~~'].map((name) => [`${name} on every line`, fill(`${name}\n`)])),
    'names inside a fence': `\`\`\`\n${fill('graph\n').slice(4)}`, 'a name and spaces': `graph${fill(' ', 'x').slice(5)}`, 'a fence and spaces': '~'.repeat(600) + fill(' ', '`').slice(600),
    'dashes': `graph\n${fill('-').slice(6)}`, 'dots': `graph\n${fill('a-.').slice(6)}`, 'spaces under a diagram': `graph TD\nA-->B\n\nhello you${fill('\u00a0', 'x').slice(25)}`, 'paragraphs under a diagram': `graph TD\nA-->B${fill('\n\nhello you').slice(14)}`,
  }
  for (const [name, text] of Object.entries(texts)) {
    assert.ok(text.length <= MESSAGE_MAX && text.length > MESSAGE_MAX - 40, `${name}: ${text.length}`)
    // (the quickest of three: another program on the machine may hold one of them up)
    const took = Math.min(...[1, 2, 3].map(() => { const from = performance.now(); pastedDiagram(text); return performance.now() - from }))
    assert.ok(took < 20, `${name}: ${took.toFixed(1)} ms`)
  }
})

test('long text is read at once with each name a diagram begins with', () => {
  const names = ['graph', 'graph TD', 'flowchart', 'flowchart LR', 'flowchart-elk TB', 'sequenceDiagram', 'classDiagram', 'classDiagram-v2', 'stateDiagram', 'stateDiagram-v2', 'erDiagram', 'quadrantChart', 'gitGraph', 'C4Context', 'C4Container',
    'C4Component', 'C4Dynamic', 'C4Deployment', 'requirementDiagram', 'architecture-beta', 'sankey-beta', 'xychart-beta', 'xychart-beta horizontal', 'block-beta', 'packet-beta', 'radar-beta', 'treemap-beta', 'mindmap', 'kanban', 'gantt', 'journey', 'timeline',
    'pie', 'pie showData', 'pie title', 'title', '---', '```', '```mermaid', '~~~', 'Draw it:', 'Draw this as a diagram']
  for (const name of names) for (const unit of [' ', '\u00a0', '\t ', '\n', ' \n', ';', ': ', '-', 'a', '`']) {
    const run = unit.repeat(MESSAGE_MAX).slice(0, MESSAGE_MAX - name.length - 20)
    for (const text of [`${run}${name}x`, `${name}${run}x`, `${name}\nA${run}B`, `${name}\nA --> B${run}x`, `Hello\n${name}${run};x`]) {
      const once = () => { const from = performance.now(); pastedDiagram(text); return performance.now() - from }, first = once()
      // (held up once by another program it is asked again, and the first that is slow ends the test)
      if (first > 30 && (first > 1000 || Math.min(once(), once()) > 30)) return assert.fail(`${JSON.stringify(text.slice(0, 30))}: ${first.toFixed(0)} ms`)
    }
  }
})

test('what follows a name decides, wherever it stands below it', () => {
  const far = '\nplain words'.repeat(40)
  assert.equal(pastedDiagram(`graph${far}\nA --> B`)?.source, `graph${far}\nA --> B`)
  assert.equal(pastedDiagram(`graph${far}\n--> B`), null, 'an arrow from nothing')
  assert.equal(pastedDiagram(`A --> B\ngraph${far}`), null, 'only what stands below it')
  assert.equal(pastedDiagram(`graph${far}\n%% A --> B`), null, 'a comment says nothing')
  assert.equal(pastedDiagram(`gantt\ntitle Plan${far}`), null)
  assert.ok(pastedDiagram(`gantt\ntitle Plan${far}\nPaint : 3d`))
  assert.equal(pastedDiagram('mindmap\n\n%% c\n  root\n    leaf')?.lines, 4)
  assert.equal(pastedDiagram('Draw it: graph TD \nA --> B')?.words, 'Draw it')
})
