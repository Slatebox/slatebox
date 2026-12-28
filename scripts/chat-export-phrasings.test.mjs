// "Turn this into a PowerPoint I can download" opened the import file chooser (TEST walk, 2026-12-21). A file of the slate is
// exported only when the person asks for one to take away; naming a format isn't enough (team lead, the same day). Each
// sentence goes through the chat's own router (chat-intents/route.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'

const routed = (say) => { const r = routeChatIntent(say); return [r?.match?.intent ?? null, r?.match?.args?.format ?? null] }

const EXPORTS = {
  pptx: [
    'Turn this into a PowerPoint I can download', 'turn this slate into a PowerPoint file', 'Convert this slate to a PowerPoint file', 'put this into a PowerPoint I can share',
    'make a PowerPoint from this', 'make me a PowerPoint of this slate', 'I need this as a PowerPoint', 'can I get this as a PowerPoint?', 'how do I export this to PowerPoint?',
    'give me a PowerPoint version of this', 'give me a PowerPoint I can edit', 'download this as a PowerPoint so I can share it with my team', 'export this to PowerPoint to send to my boss',
    'I need a PowerPoint of this board', 'save this as PowerPoint slides', 'download the slides', 'send me this as a pptx',
  ],
  pdf: ['Turn this into a PDF I can print', 'convert this to a PDF file', 'make a PDF of this', 'I need this as a PDF', 'can I have this as a PDF?', 'save this as a PDF I can email', 'get me a PDF of this slate', 'download as PDF', 'send me a PDF',
    'save a copy as PDF', 'save a copy of this as a PDF', 'download a copy of this slate as a PDF'],
  png: ['convert this to a png I can download', 'export as PNG', 'save it as a picture', 'save as PNG', 'save a copy as PNG', 'download an image of this', 'export this as an image', 'make a PNG of this'],
  svg: ['export this slate to SVG'],
  excalidraw: ['turn this into an Excalidraw file'],
  drawio: ['convert this to a draw.io file', 'give me the draw.io file'],
}

// a format named for another reason: neither a download nor an import
const NOTHING = [
  'put this in the PDF column', 'have this in the PowerPoint lane', 'put it in the PowerPoint box', 'change it to say PDF', 'change the board to PDF colors',
  'turn this into a PDF workflow', 'I want this as a PDF checklist', 'convert this to keynote speech', 'create a png icon of this', 'turn this into a PowerPoint about cats',
  'can I get a PowerPoint into this slate?',
  // a picture of the slate may be one to draw: the agent answers
  'Create an image of this', 'generate a picture of this board', 'make an image of this slate', 'make me a picture of this', 'I want a picture of this board',
  'save a copy', 'save a copy of the PDF note',
  // and thirty more like them
  'turn this into a PowerPoint', 'convert this to PDF steps', 'make this the PDF lane', 'make a PDF approval flow', 'make a PowerPoint about our Q3 results',
  'move this to the PDF group', 'put the PDF note on the left', 'I need a PDF review step', 'I want a PowerPoint column', 'give me a PDF approval process',
  'give me three PDF examples', 'get this into the PDF section', 'get the PDF team on the board', 'send me through the PDF steps', 'save the PDF idea for later',
  'export compliance PDF rules', 'download speed of a PDF server', 'have this as a PDF heading', 'I need this as a PowerPoint outline', 'make this as a PDF style card',
  'turn this into a picture of a castle', 'turn this into an image gallery', 'create a picture of this team', 'change this to a PowerPoint template box', 'make a png logo for this',
  'convert this to a PDF parser diagram', 'I want this to say PowerPoint', 'make a card that says export as PDF', 'add a step called download the PDF', 'label it PDF export',
  'draw how a PDF is made', 'rename this to PowerPoint', 'turn this into an org chart', 'turn this into a timeline I can share',
]

test('asking for a file to take away is an export, however it is said', () => {
  const wrong = Object.entries(EXPORTS).flatMap(([format, says]) => says.map((say) => [say, ...routed(say), format]))
    .filter(([, intent, got, format]) => intent !== 'export.download' || got !== format)
  assert.deepEqual(wrong, [])
  assert.ok(Object.values(EXPORTS).flat().length >= 30)
  assert.equal(routed('convert this to a mermaid diagram')[0], 'export.mermaid')
})

test('a format named for any other reason downloads nothing and opens no import', () => {
  assert.ok(NOTHING.length >= 41)
  assert.deepEqual(NOTHING.map((say) => [say, routed(say)[0]]).filter(([, intent]) => ['export.download', 'import.file'].includes(intent)), [])
})

test('a file that comes in is never a download', () => {
  assert.notEqual(routed('make a slate from this PowerPoint')[0], 'export.download')
  const says = ['import this PowerPoint', 'import a PowerPoint', 'turn this PowerPoint into a slate', 'convert my Visio to a slate', 'open this drawio', 'bring in my pptx',
    'add this file', 'convert this file into a slate', 'import my PowerPoint to this slate', 'turn this Lucidchart into a slate']
  assert.deepEqual(says.map((say) => [say, routed(say)[0]]).filter(([, intent]) => intent !== 'import.file'), [])
})

test('a long message is read at once', () => {
  const start = performance.now()
  for (const say of [`turn this into ${'a '.repeat(3000)}`, `make ${'of this '.repeat(1500)}`, `${'to share '.repeat(1500)}x`, `turn this${' '.repeat(8000)}x`, `give me ${'a pdf of this '.repeat(900)}`]) routeChatIntent(say)
  assert.ok(performance.now() - start < 500, `${performance.now() - start} ms`)
})

// ─── The kinds a file comes in, said beside its format (2026-12-21) ─────
const asked = (say) => { const r = routeChatIntent(say)?.match; return r?.intent === 'export.download' ? r.args : null }

const KINDS = [
  [{ format: 'pptx', editable: true }, ['Give me this as a PowerPoint I can edit', 'give me a PowerPoint I can edit', 'download an editable PowerPoint', 'export this as an editable PowerPoint', 'I need this as a PowerPoint we can edit', 'download this as a PowerPoint with editable notes', 'a PowerPoint I can edit', 'an editable PowerPoint please', 'a PowerPoint of this I can edit']],
  [{ format: 'svg', editable: true }, ['export this as an SVG for design tools', 'download an SVG for Figma', 'give me an SVG I can edit in Illustrator', 'save this as an SVG to open in Affinity', 'give me an editable SVG', 'copy this for Figma', 'copy to Figma', 'copy this as an SVG for Figma', 'an SVG for design tools', 'an SVG I can edit in Illustrator']],
  [{ format: 'png', clear: true }, ['export this as a PNG with a clear background', 'download as a transparent PNG', 'save this as a PNG with no background', 'give me a PNG with a transparent background']],
  [{ format: 'png', selected: true }, ['export the selected notes as a PNG', 'download only the selected notes as a PNG', 'save my selection as a picture', 'the selected notes as a PNG', 'a PNG of the selected notes', 'just the selected notes as a picture']],
  [{ format: 'png', clear: true, selected: true }, ['export the selected notes as a PNG with a clear background', 'the selected notes as a PNG with a clear background']],
  [{ format: 'pdf', paper: 'a2' }, ['export this as a PDF on A2', 'download an A2 PDF', 'give me a PDF on A2 paper', 'a PDF on A2', 'an A2 PDF']],
  [{ format: 'pdf', selected: true }, ['export the selection as a pdf', 'download the selected notes as a PDF', 'selected notes only as a PDF']],
  [{ format: 'svg', selected: true }, ['export the selected notes as an svg']],
  [{ format: 'svg', selected: true, editable: true }, ['export the selected notes as an SVG for design tools']],
  [{ format: null, selected: true }, ['download the selected notes', 'export my selection']],
  // asked for, though the file cannot be it: kept, so the card can say so
  [{ format: 'pdf', editable: true }, ['give me an editable pdf', 'export this as a PDF I can edit']],
  [{ format: 'pptx', selected: true }, ['export the selected notes as a PowerPoint']],
  [{ format: 'pdf', paper: '24x36' }, ['export this as a PDF on 24 x 36 in paper', 'download a 24x36 PDF', 'save this as a PDF at 24 by 36 inches']],
]

test('the kind of file is said in plain words: editable, for a design tool, a clear background, the selected notes, the paper', () => {
  const wrong = KINDS.flatMap(([want, says]) => says.map((say) => [say, asked(say), want])).filter(([, got, want]) => { try { assert.deepEqual(got, want); return false } catch { return true } })
  assert.deepEqual(wrong, [])
  // a kind the format does not come in is left out, and a plain ask stays plain
  assert.deepEqual(asked('download as PowerPoint'), { format: 'pptx' })
  assert.deepEqual(asked('export this slate to SVG'), { format: 'svg' })
  // words about editing that ask for no file stay with the drawing
  for (const say of ['make this editable', 'edit the selected notes', 'put this on A2', 'give the selected notes a clear background', 'make an editable list of design tools', 'copy the Figma note', 'a PDF', 'a PowerPoint about cats', 'an editable diagram', 'an image with a clear background', 'the selected notes', 'an editable SVG pipeline', 'a poster on A2', 'an A2 PDF about our launch'])
    assert.equal(asked(say), null, say)
})

test('each kind runs the Export dialog\'s own file: the server\'s editable PowerPoint, or a drawing of the open slate', async () => {
  const { downloadCall } = await import('../web/app/imports/api/common/chat-intents/export.mjs')
  assert.deepEqual(downloadCall('pptx', 's1', { editable: true }), { action: 'slates.editablePowerPoint', input: { shareId: 's1' }, tool: 'export_infographic' })
  assert.deepEqual(downloadCall('pdf', 's1', { paper: 'a4' }), { action: 'exports.slate', input: { shareId: 's1', format: 'pdf', paper: 'a4' }, tool: 'export_slate' })
  assert.deepEqual(downloadCall('pdf', 's1', { paper: 'a1' }).draw, { format: 'pdf', paper: 'a1' })
  assert.deepEqual(downloadCall('svg', 's1', { editable: true }).draw, { format: 'svg', editable: true })
  assert.deepEqual(downloadCall('png', 's1', { clear: true, editable: true }).draw, { format: 'png', clear: true })
  const { PDF_PAPERS } = await import('../web/app/imports/ui/components/slate/exportOptions.mjs')
  for (const paper of ['a1', 'a2', 'a3', 'a4', '18x24', '24x36']) {
    assert.ok(PDF_PAPERS.includes(paper))
    assert.equal(asked(`export this as a PDF on ${paper}`)?.paper, paper)
  }
})

test('what was asked for and the file cannot be is said, with what can: never dropped', async () => {
  const { downloadCall, unmetKinds } = await import('../web/app/imports/api/common/chat-intents/export.mjs')
  assert.deepEqual(unmetKinds('pdf', { editable: true }), ['A PDF cannot be edited. For a file you can edit, pick PowerPoint (Editable notes) or SVG (For design tools).'])
  assert.deepEqual(unmetKinds('pptx', { selected: true }), ['The PowerPoint file has the whole slate. For the selected notes only, pick PDF, PNG or SVG.'])
  assert.deepEqual(unmetKinds('pdf', { clear: true, selected: true }), ['Only a PNG can have a clear background.'])
  assert.deepEqual(unmetKinds('png', { paper: 'a2', clear: true }), ['Only a PDF comes on a paper size.'])
  for (const [format, kinds] of [['pptx', { editable: true }], ['svg', { editable: true, selected: true }], ['drawio', { editable: true }], ['pdf', {}], [null, { selected: true }]]) assert.deepEqual(unmetKinds(format, kinds), [], format)
  assert.deepEqual(downloadCall('pdf', 's1', { selected: true }).draw, { format: 'pdf', selected: true })
  assert.deepEqual(downloadCall('pdf', 's1', { selected: true, paper: 'a4' }).draw, { format: 'pdf', selected: true, paper: 'a4' }, 'some notes are only drawn here')
  assert.deepEqual(downloadCall('svg', 's1', { selected: true }).draw, { format: 'svg', selected: true })
  assert.deepEqual(downloadCall('pdf', 's1', { editable: true }), { action: 'exports.slate', input: { shareId: 's1', format: 'pdf' }, tool: 'export_slate' })
})
