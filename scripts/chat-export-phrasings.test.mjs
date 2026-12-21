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
