// What the pages and the lists say of 3D, held to what the code does: the files and their needs, the limits, the words
// people may say in the conversation, the labels on the page. And what nothing may say until it has been done by hand.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MAKE, NEEDS_SIZE, ROWS } from '../web/app/imports/api/common/solids/page.mjs'
import { SOLID_FILE_FORMATS } from '../web/app/imports/api/common/solids/formats.mjs'
import { liftAsk } from '../web/app/imports/api/common/lift-ask.mjs'
import { LIFT_LOOKS, LIFT_MOVES } from '../web/app/imports/api/common/presentation-lift.mjs'
import { REST_LEAST, RUN_MOST } from '../web/app/imports/ui/components/presentations/liftPlan.mjs'
import { SOLID_WORK } from '../web/app/server/common/solid-worker.mjs'
import { CHECKS_PER_HOUR } from '../web/app/server/actions/solids/check.mjs'
import { EXPORTS_PER_HOUR } from '../web/app/server/actions/slate-export.mjs'
import { EXPORT_FILE_TTL_MS } from '../web/app/server/actions/export-files.mjs'
import { solidsOn } from '../web/app/imports/api/common/solids/flag.mjs'
import { SETTINGS } from '../self-host/rootfs/opt/slatebox/lib/settings.mjs'
import solidsCheck from '../web/app/server/actions/solids/check.mjs'
import solidsExport from '../web/app/server/actions/solids/export.mjs'
import solidsPicture from '../web/app/server/actions/solids/picture.mjs'
import { seededTalks } from '../web/app/imports/api/common/library-talks/index.mjs'
import prompts from '../web/app/server/ai-control/prompts/presentation.mjs'
import { presentationsLift } from '../web/app/server/actions/presentations.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const SLATES = read('docs/3d-slates.md'), TALKS = read('docs/3d.md'), LOG = read('CHANGELOG.md')
// 3D's entries in the changelog, in whichever section they stand: [Unreleased] until a release is cut, then that one's.
const [section = ''] = LOG.split(/\n(?=## \[)/).filter((part) => part.includes('\n- **A 3D view of every slate.**'))
const inLog = section.split(/\n(?=- |### )/).filter((entry) => entry.startsWith('- ') && /\b3D\b|\bSTEP\b/.test(entry)).join('\n')
const SAYS = { 'docs/3d-slates.md': SLATES, 'docs/3d.md': TALKS, 'CHANGELOG.md': inLog, 'the file list': MAKE.flatMap(({ files }) => files.map(({ label, about }) => `${label}: ${about}`)).join('\n'),
  ...Object.fromEntries([solidsCheck, solidsExport, solidsPicture, presentationsLift].map((action) => [action.id, `${action.title}. ${action.description}`])) }

test('the page of files lists every row the page offers, in its order, with what needs the real size', () => {
  const rows = SLATES.slice(SLATES.indexOf('| Row |')).split('\n').slice(2).map((line) => line.split('|').map((cell) => cell.trim())).filter((cells) => cells.length > 4).slice(0, ROWS.size)
  assert.deepEqual(rows.map((cells) => cells[1]), [...ROWS.values()].map(({ label }) => label.replace(/ \([^)]*\)$/, '')))
  assert.deepEqual(rows.map((cells) => cells[3]), [...ROWS.values()].map(({ format }) => (NEEDS_SIZE.has(format) ? 'Yes' : 'No')))
  assert.deepEqual([...new Set([...ROWS.values()].map(({ format }) => format))].sort(), [...SOLID_FILE_FORMATS].sort())
})

test('the limits on the page are the limits in the code', () => {
  for (const words of [`${CHECKS_PER_HOUR} checks an hour`, `${EXPORTS_PER_HOUR} exports an hour`, `${SOLID_WORK.timeoutMs / 1000} seconds`, `${EXPORT_FILE_TTL_MS / 60000} minutes`]) assert.ok(SLATES.includes(words), words)
  const count = ['zero', 'one', 'two', 'three', 'four', 'five']
  assert.ok(TALKS.includes(`At most ${count[RUN_MOST]} steps in a row are in 3D, with at least ${count[REST_LEAST]} flat ones before the next`))
})

test('what the page says to say in the conversation is understood', () => {
  const line = TALKS.split('\n').find((each) => each.startsWith('- **In Ask Slatebox:**')), asks = [...line.matchAll(/"([^"]+)"/g)].map((found) => found[1])
  assert.ok(asks.length >= 8)
  for (const ask of asks) assert.ok(liftAsk(ask), ask)
  assert.deepEqual(liftAsk('take the layers apart on step 4'), { want: 'on', step: 3, move: 'layers' })
  assert.deepEqual(liftAsk('make it flat again').want, 'off')
})

test('an agent is told the moves and looks it may send, and the one it may not is not among them', () => {
  const { move, look } = presentationsLift.input.properties
  assert.deepEqual(look.enum, [...LIFT_LOOKS])
  for (const each of move.enum) assert.ok(LIFT_MOVES.includes(each) && move.description.includes(each), each)
  assert.ok(!move.enum.includes('stand'))
})

test('a label in bold on the page is on the page of the app', () => {
  const ui = ['SolidStage', 'SolidCard', 'SolidCheck', 'SolidExport', 'SolidSize', 'SolidViews', 'SolidButton', 'SolidNotePanel'].map((name) => read(`web/app/imports/ui/components/solid/${name}.jsx`)).join('\n') + read('web/app/imports/ui/components/stylebar/NoteBar.jsx') + read('web/app/imports/ui/components/stylebar/MoreMenu.jsx') + read('web/app/imports/ui/components/slate/SlateOutputDialog.jsx')
  const people = SLATES.slice(SLATES.indexOf('## For people'), SLATES.indexOf('## What a note is'))
  const labels = [...people.matchAll(/\*\*([^*]+)\*\*/g)].map((found) => found[1]).filter((label) => !label.endsWith(':'))
  assert.ok(labels.length > 20)
  for (const label of labels) assert.ok(ui.includes(label), label)
})

test('3D is on, and the way to turn it off is one the self-hosted container takes: it refuses to start with a name it does not know', () => {
  assert.equal(solidsOn({}, {}), true)
  assert.ok(SETTINGS.includes('SLATEBOX_SETTINGS') && !SETTINGS.includes('SLATEBOX_3D'))
  for (const page of ['docs/3d-slates.md', 'docs/3d.md', 'CHANGELOG.md']) {
    const [, given] = /SLATEBOX_SETTINGS='(\{"solids"[^']*)'/.exec(read(page)) || []
    assert.equal(solidsOn({}, JSON.parse(given || '{}')), false, page)
  }
})

test('whoever runs a server is told the way its container takes wherever the words of AI control say how 3D is turned off', () => {
  const notes = prompts.filter(({ note }) => note?.includes('SLATEBOX_3D'))
  assert.deepEqual(notes.map(({ id }) => id), ['presentation.depth', 'presentation.points.looks'])
  for (const { id, note } of notes) assert.equal(solidsOn({}, JSON.parse(/SLATEBOX_SETTINGS=(\{.*\}), or SLATEBOX_3D=0 for an app started from source/.exec(note)?.[1] ?? '{}')), false, id)
})

test('3D is on: the changelog says so once, under Added, and the two pages are in the list of pages and are no draft', () => {
  assert.equal(LOG.split('**A 3D view of every slate.**').length, 2)
  // (a cut release has the hand-written groups one level down, under its Highlights: scripts/release.mjs sectionBody)
  const added = section.split(/\n(?=#{3,4} )/).find((group) => /^#{3,4} Added\n/.test(group) && group.includes('\n- **A 3D view of every slate.**')) ?? ''
  for (const start of ['A 3D view of every slate.', 'Make the part you drew.', 'Present in 3D.', 'The same for agents.', 'On your own server']) assert.ok(added.includes(`\n- **${start}`), start)
  const list = read('docs/README.md')
  for (const page of ['3d-slates.md', '3d.md']) {
    assert.ok(list.includes(`](${page})`), `docs/README.md has no row for ${page}`)
    assert.doesNotMatch(read(`docs/${page}`), /not finished|may still change/i, page)
  }
})

test('the changelog says how many 3D presentations a server puts in its library, and that they need 3D on', () => {
  const count = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][seededTalks('prod', true).length]
  assert.ok(inLog.includes(`\n- **${count} presentations in 3D are in the library,**`), count)
  assert.ok(inLog.includes('Until then nothing of 3D shows, and the 3D presentations are not in your library.'))
  assert.equal(seededTalks('prod', false).length, 0)
})

test('no page promises what has not been done', () => {
  // a named program only after a file was opened in it by hand (docs/3d-slates.md, Files)
  const NAMED = /\b(?:Fusion|SolidWorks|Onshape|FreeCAD|AutoCAD|Rhino|Blender|Unity|Unreal|Cura|PrusaSlicer|Bambu|LightBurn|KiCad|Revit|Archicad|SendCutSend|Xometry)\b/i
  const NEVER = [NAMED, /circuit ?boards?|\bPCBs?\b/i, /\bany (?:2D )?(?:drawing|picture|sketch|SVG|logo)\b/i, /\bthe (?:first|only) (?:canvas|whiteboard|tool|app)\b/i, /every (?:3D )?printer|any (?:3D )?printer/i, /\bconstruction documents\b/i, /\bAI\b/, /\b(?:Safari|Firefox|WebKit)\b/i] // (no browser is named before its own run is done)
  for (const [where, words] of Object.entries(SAYS)) {
    assert.ok(words.length > 40, where)
    for (const never of NEVER) assert.doesNotMatch(words, never, where)
  }
  assert.match(SLATES, /An SVG drawing is flat art .* does not become a round model\. In a file, a circle is a disc\./)
  assert.match(SLATES, /Nothing bends, and there are no toolpaths\./)
})
