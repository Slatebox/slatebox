// The roads a new board takes through the server and the library's pictures, each held where it is walked: a board shown
// before Keep, a slate opened from a link, the budget starter and a library picture wear the studio look (Workshop.look);
// a lesson's board does not. And a turned phone gives a board the columns it is first drawn with.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { catalogPreset } from 'slateboxjs/catalog'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { nativeSlateStarters } from '../web/app/imports/api/common/creativeSlates.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/native-conversation.js')
const { stillSlate } = await import('../web/app/imports/ui/components/library/gallery/LibraryStill.jsx')

const { db } = meteor, ANA = 'a'.repeat(17), as = { userId: ANA, connection: { id: 'conn', clientAddress: '127.0.0.1', httpHeaders: {} } }
const plain = () => validateWorkshop(catalogPreset('team-board'))
const boardOf = (slate) => slate.creative.model.workshop
beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: ANA, isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
})

test('a board the chat shows before Keep is marked, as the one Keep adds is', async () => {
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: ANA, orgId: null, nodes: [], options: { name: 'Mine' }, revision: 0 })
  const shown = await meteor.call('nativeCanvas.preview', as, 'share1', 'Add a team board', [], null, {})
  assert.ok(shown.canvas.workshop.lanes.length > 1)
  assert.equal(shown.canvas.workshop.look, 'studio')
})

test('a slate a person opens with a board of their own, or with the budget, has it marked', async () => {
  const stored = async (kind, query, n) => { const shareId = await meteor.call('creativeSlates.create', as, kind, query, String(n).repeat(17)); return db.slates.findOne({ shareId }) }
  assert.equal(plain().look, undefined)
  assert.equal(boardOf(await stored('workshop', 'draft:' + JSON.stringify(plain()), 1)).look, 'studio')
  const budget = await nativeSlateStarters.get('diagram').readFragment('#brief=Plan+a+pilot+budget&source=pilot-budget')
  assert.match(boardOf(budget).title, /\$600 launch budget/)
  assert.equal(boardOf(budget).look, 'studio')
})

test('a component’s picture in the library is the board a copy of it will be', () => {
  assert.equal(boardOf(stillSlate({ kind: 'component', workshop: plain() }, 'Team board')).look, 'studio')
})

test('no lesson’s board is marked: it keeps the lesson’s own look', () => {
  const boards = LIBRARY_COURSES.flatMap((entry) => Object.values(coursePackContent(entry).content.steps)).map(({ slate }) => slate?.creative?.model?.workshop).filter(Boolean)
  assert.ok(boards.length > 20, String(boards.length))
  assert.deepEqual(boards.filter((board) => board.look), [])
})

test('a turned phone, or a window made wider, lays the board out by the rule it was first drawn by', () => {
  const hook = readFileSync(new URL('../web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js', import.meta.url), 'utf8')
  assert.match(hook, /const wanted = kit \? kits\.boardLayoutFor\(next\) : columnLayout\(next, board\.value\)/)
  assert.match(hook, /if \(rewrap\) board\.setLayout\(wanted\)/)
})
