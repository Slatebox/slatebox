// Every file of a slate that leaves the server is made from slatePicture (web/app/server/common/slate-picture.mjs):
// its drawings are in it and what it leaves out is said, whichever way it was asked for. Each product is run here as
// its action runs it; the two that only run inside Meteor are held to the one function that makes the file.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { exportInfographicFile } from '../web/app/server/infographics/export.mjs'
import { infographicDrawing } from '../web/app/server/actions/infographics/export.mjs'
import { makeDeckFile } from '../web/app/server/actions/presentations.mjs'
import { canvaFileOf } from '../web/app/server/actions/slate-canva.mjs'
import exportSlate from '../web/app/server/actions/slate-export.mjs'
import { createExportLane } from '../web/app/server/common/slate-export.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const note = (id, x, o = {}) => ({ options: { id, xPos: x, yPos: 0, width: 100, height: 100, text: '', ...o }, relationships: { associations: [] } })
const ART = { fit: 'meet', align: 'xMidYMid', viewBox: [0, 0, 10, 10], tokens: {} }
const slate = {
  _id: 'i', shareId: 'Poster1', userId: 'owner', options: { name: 'Poster' },
  nodes: [
    note('art', 0, { svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#c81e5a"/></svg>', artwork: ART }),
    note('bad', 200, { svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script/></svg>', artwork: ART }),
    note('words', 400, { text: 'side b', textTransform: 'uppercase' }),
  ],
}
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
// A 1 by 1 JPEG, for the pages a PDF binds.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')
const world = () => {
  const drawn = []
  const files = []
  return {
    drawn, files,
    deps: {
      exportLane: createExportLane(),
      appOrigin: () => 'https://app.example',
      exportFiles: { put: async (file) => { files.push(file); return { ticket: 'A'.repeat(43), expiresAt: 1 } } },
      latestPresentation: async () => null,
      publishedPresentation: async () => null,
      renderSvgToPng: async (svg, opts) => { drawn.push(svg); return { png: opts.jpeg ? JPEG : PNG, width: 10, height: 10 } },
    },
  }
}
const person = { kind: 'person', userId: 'owner' }
const looksRight = (svg, made) => {
  assert.match(svg, /data-note="art"><svg x="0" y="0" width="100" height="100"[\s\S]*#c81e5a/, 'its drawing is in place')
  assert.match(made.warnings.join(' '), /1 drawing is left out/)
}
const textOf = (bytes) => new TextDecoder().decode(bytes)

test('export_slate: PNG, PDF and SVG', async () => {
  for (const format of ['png', 'pdf', 'svg']) {
    const { deps, drawn, files } = world()
    const answer = await exportSlate.handler(person, { shareId: 'Poster1', format }, { deps, resource: slate })
    looksRight(format === 'svg' ? textOf(files[0].bytes) : drawn[0], answer)
  }
})

test('a presentation\'s PDF and PowerPoint file', async () => {
  for (const format of ['pdf', 'pptx']) {
    const { deps, drawn } = world()
    const row = { _id: 'p', name: 'Deck', userId: 'owner', viewpoints: [{ nodeIds: ['art'], narrative: 'One' }] }
    const made = await makeDeckFile(person, deps, slate, row, format, Date.now() + 60_000)
    looksRight(drawn[0], made)
  }
})

test('a Canva graphic', async () => {
  const { made } = await canvaFileOf(person, world().deps, slate, 'graphic', Date.now() + 60_000)
  looksRight(textOf(made.bytes), made)
})

test('an infographic\'s SVG and PNG', async () => {
  const { deps, drawn } = world()
  const svg = await exportInfographicFile(slate, { format: 'svg' }, infographicDrawing(deps))
  looksRight(textOf(svg.bytes), svg)
  const png = await exportInfographicFile(slate, { format: 'png' }, infographicDrawing(deps))
  looksRight(drawn[0], png)
})

// Only these may read a slate without its drawings, or make a file from a picture they were handed.
const PLAIN_VIEW = {
  'web/app/server/mcp/slate-view.mjs': 'the view itself, and the default a test draws with',
  'web/app/server/actions/slate-view.mjs': 'show_slate: its page draws notes and lines, not drawings',
  'web/app/server/actions/course-view.mjs': 'show_course: the same page of notes and lines',
  'web/app/server/actions/slate-canva.mjs': 'only how far the lines reach, for the frame of the slide; the drawings go in on their own',
  'web/app/server/mcp/meteor.js': 'show_slate\'s refresh',
  'web/app/server/infographics/export.mjs': 'the lines of an editable PowerPoint file, whose drawings go in on their own',
  'web/app/server/first-load/canvas-shell-board.mjs': 'the first paint of a public slate leaves a drawing\'s place empty',
}
const MAKES_FILES = { 'web/app/server/common/slate-export.mjs': 'where it is defined', 'web/app/server/actions/slate-export.mjs': 'makeSlateFile', 'web/app/server/shared-links/draw.mjs': 'the picture a link keeps, made by slatePicture without a board\'s own notes' }

test('nothing else on the server makes a picture of its own: the Drive save and an infographic\'s preview call makeSlateFile', () => {
  const files = ['web/app/server', 'enterprise'].flatMap((dir) => readdirSync(join(root, dir), { recursive: true })
    .filter((name) => /\.m?js$/.test(name) && !name.includes('node_modules')).map((name) => join(dir, name)))
  assert.ok(files.length > 200)
  const code = Object.fromEntries(files.map((file) => [file, readFileSync(join(root, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')]))
  const using = (name) => files.filter((file) => new RegExp(`\\b${name}\\b`).test(code[file]))
  assert.deepEqual(using('slateViewModel').sort(), Object.keys(PLAIN_VIEW).sort())
  assert.deepEqual(using('exportSlateFile').sort(), Object.keys(MAKES_FILES).sort())
  assert.match(code['web/app/server/actions/slate-export.mjs'], /const picture = await slatePicture\(slateForFile\(slate\), undefined, \{ pause: exportTurns\(\{ deadline \}\) \}\)\n[\s\S]{0,900}exportSlateFile\(picture, \{/)
  // (the slate as it is drawn, less the waiting words of an empty photo place)
  assert.match(code['web/app/server/actions/slate-view.mjs'], /export const slateForFile = \(slate\) => withoutPlaceWords\(drawnSlate\(slate\)\)/)
  assert.match(code['enterprise/server/meteor.js'], /renderSlate:[\s\S]{0,250}makeSlateFile\(slate, \{/)
  assert.match(code['web/app/server/infographics/meteor.js'], /await makeSlateFile\(slate, \{ format: 'png', scale: 1 \}\)/)
})
