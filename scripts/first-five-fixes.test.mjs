// Small things a person meets in the first minutes: words, whose board it is, where a message goes,
// and whose sentence the chat shows.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildingLine, firstSlatePlan } from '../web/app/imports/api/common/first-slate.mjs'
import { FIRST_RUN_GREETING, JOINED_GREETING, firstRunGreeting } from '../web/app/imports/api/common/first-slate-starters.mjs'

const source = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('the building line reads as a sentence', () => {
  assert.equal(buildingLine('Our week'), 'Building our week…')
  assert.equal(buildingLine('Launch plan'), 'Building your launch plan…')
  assert.equal(buildingLine(null), 'Building your board…')
  assert.doesNotMatch(buildingLine(firstSlatePlan({ job: 'week' }).title), /your our/)
})

test('someone the slate was shared with is never told the board is theirs', () => {
  assert.equal(firstRunGreeting({}, { own: true }), FIRST_RUN_GREETING)
  for (const firstRun of [{}, { welcome: 'hn' }, { welcome: 'hn', key: 'welcome.ecosystem' }]) {
    assert.equal(firstRunGreeting(firstRun, { own: false }), JOINED_GREETING)
    assert.doesNotMatch(firstRunGreeting(firstRun, { own: false }), /yours/)
  }
  assert.match(source('imports/ui/pages/Canvas.jsx'), /<WorkshopConversation[\s\S]{0,260}isOwner=\{Boolean\(viewer\.userId && viewer\.userId === /)
})

test('a message sits under the header, on the app’s own surface', () => {
  const main = source('client/main.jsx')
  assert.match(main, /message\.place !== 'course' && \{ top: \{ xs: 68, sm: 76 \} \}/)
  assert.match(main, /message\.severity === 'info' && \{ bgcolor: 'background\.paper'/)
})

test('a click on the canvas draws no ring round it; the keyboard still sees one', () => {
  const css = source('imports/ui/common/main.css')
  assert.match(css, /#slateCanvas > svg:focus:not\(:focus-visible\) \{ outline: none; \}/)
  assert.doesNotMatch(css, /#slateCanvas(?: >)? svg:focus(?:-visible)? *\{ *outline: *none/)
})

test('the canvas tools say agent, not AI', () => {
  for (const file of ['shapes/ShapeMaker.jsx', 'stylebar/AskAboutNote.jsx', 'stylebar/MoreMenu.jsx', 'stylebar/NoteBar.jsx']) {
    const words = source('imports/ui/components/' + file).split('\n').filter(line => !/^\s*(\/\/|\*|\/\*|import)/.test(line)).join('\n')
    assert.doesNotMatch(words, /\b(?:with|as|other) AI\b/, file)
  }
})

test('the brief Slatebox drew from is never shown as their words, also when it was refused and is asked again', () => {
  const canvas = source('imports/ui/components/NativeCanvasConversation.jsx'), board = source('imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(canvas, /!refusal\.beside && !refusal\.quiet && <ChatTurn who="you"/)
  assert.equal(canvas.match(/setRefusal\([^\n]*message,shown[,}]/g).length, canvas.match(/setRefusal\([^\n]*message,shown,quiet[,}]/g).length, 'every refusal says whose words they were')
  assert.match(canvas, /ask\(pending\.message,\{shown:pending\.shown,quiet:pending\.quiet\}\)/)
  assert.match(canvas, /ask\(refusal\.message,\{shown:refusal\.shown,quiet:refusal\.quiet\}\)/)
  assert.equal(board.match(/submit\((?:pending|payRefusal)\.message, null, \{ quiet: (?:pending|payRefusal)\.quiet \}\)/g).length, 2)
})

test('a note made to be written in goes away again when it is left empty with Escape', async () => {
  const asked = []
  const { addNoteAt } = await import('../web/app/imports/ui/common/newNote.mjs')
  const node = { ready: Promise.resolve(), editor: { startInline: (options) => asked.push(options) } }
  addNoteAt({ v2: { addNode: () => node, selectNodes: () => {} } }, { x: 0, y: 0 })
  await node.ready
  await null
  assert.deepEqual(asked, [{ fresh: true }])
  assert.match(source('imports/ui/pages/Canvas.jsx'), /shape\?\.key === 'addText'\) added\.editor\?\.startInline\?\.\(\{ fresh: true \}\)/)
})
