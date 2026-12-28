// Join by phone, a reveal while the slate is being presented. The presenter plays a COPY of the slate made when it
// started, so Reveal used to leave a running presentation on the dashed "Results show here after the reveal" box
// while the canvas had the bars (TEST v2.10.2). Now the host's room panel says what the room drew
// (room-chrome.mjs drawnOnSlate → slatebox:room-drawn), PresentSlate waits for the canvas to draw it and takes a new
// copy (stageCopy.mjs whenDrawn), and the step on screen lights the new bars with the poll they belong to
// (presentationDim.mjs litWithGround: a room drawing lit anywhere is lit whole).
// Run: node --test scripts/rooms-presented-live.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { askCardPlan, askNoteIds, resultsPlan, shortKey } from '../web/app/imports/api/common/rooms/layout.mjs'
import { ACTIVITY_KINDS } from '../web/app/imports/api/common/rooms/activity.mjs'
import { litWithGround, slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { emphasis } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { sameOrient, whenDrawn } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'
import { drawnOnSlate } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'

const ASK = 'askLiveAAAAAA'
const asNode = (op) => ({ options: { id: op.ids[0], text: op.text || '', xPos: op.x, yPos: op.y, width: op.width, height: op.height, ...(op.style || {}) } })

/** The slate before the reveal (a heading, the question card, the empty results area) and the bars it draws. */
function slate() {
  const card = askCardPlan({ askId: ASK, kind: 'poll', publicPart: { question: 'Ship first?', options: ['Mobile', 'Search', 'Referral'] }, at: { x: 600, y: 0 } })
  const area = card.operations[2]
  const def = ACTIVITY_KINDS.get('poll')
  const part = def.validatePublic({ question: 'Ship first?', options: ['Mobile', 'Search', 'Referral'] }).value
  const answers = [0, 0, 1].map((c) => ({ choices: [c] }))
  const results = resultsPlan({ activity: { id: ASK, kind: 'poll', publicPart: part }, results: def.resultRows(def.recount(answers, part), part), area: { x: area.x, y: area.y, width: area.width, height: area.height } })
  const before = [{ options: { id: 'title', text: 'Q1 planning', xPos: 0, yPos: 0, width: 200, height: 80 } }, ...card.operations.map(asNode)]
  return { before, after: [...before, ...results.operations.map(asNode)], card: card.noteIds, bars: results.noteIds }
}

test('a deck made before the reveal lights the bars it never named: a room drawing lit anywhere is lit whole', () => {
  const { after, card, bars } = slate()
  const { boxes, labels } = slateNoteBoxes(after)
  const lit = litWithGround(card, boxes, { labels })
  for (const id of bars) assert.ok(lit.has(id), `${id} is lit with its poll`)
  assert.ok(!lit.has('title'), 'other notes stay dimmed')
  // The live stage writes those levels.
  const deck = { steps: [{ lit: 'all' }, { lit: [...card] }] }
  const levels = emphasis(deck, 1, after.map((n) => n.options.id), slateNoteBoxes(after))
  for (const id of [...card, ...bars]) assert.equal(levels.get(id), 1, `${id} is drawn at full strength`)
  assert.ok(levels.get('title') < 1)
})

test('drawnOnSlate: nothing before a reveal; a new key for each reveal and each questions drawing; a claim in progress is not one', () => {
  assert.equal(drawnOnSlate(null), null)
  assert.equal(drawnOnSlate({ activity: { id: ASK, status: 'open' } }), null)
  const ids = [`rr${shortKey(ASK)}-h`, `rr${shortKey(ASK)}-b0`]
  const revealed = drawnOnSlate({ activity: { id: ASK, status: 'revealed', revealedAt: 10, noteIds: ids } })
  assert.deepEqual(revealed.noteIds, ids)
  const next = drawnOnSlate({ activity: { id: 'askTwoAAAAAA', status: 'revealed', revealedAt: 20, noteIds: ['rrx-h'] } })
  assert.notEqual(next.key, revealed.key)
  const withQuestions = drawnOnSlate({ activity: { id: ASK, status: 'revealed', revealedAt: 10, noteIds: ids }, questionsDrawn: { at: 30, noteIds: ['rqa-h'] } })
  assert.notEqual(withQuestions.key, revealed.key)
  assert.deepEqual(withQuestions.noteIds, [...ids, 'rqa-h'])
  const claiming = drawnOnSlate({ activity: { id: ASK, status: 'open' }, questionsDrawn: { at: 30, claimAt: 40, noteIds: ['rqa-h'] } })
  assert.equal(claiming, null)
})

test('whenDrawn waits for the canvas to draw every note; gives up, or stops when closed', async () => {
  const have = new Set(['a'])
  const engine = { nodes: { one: (id) => (have.has(id) ? { id } : null) } }
  setTimeout(() => have.add('b'), 20)
  assert.equal(await whenDrawn(engine, ['a', 'b'], { tries: 20, delay: 5 }), true)
  assert.equal(await whenDrawn(engine, ['a', 'never'], { tries: 3, delay: 1 }), false)
  assert.equal(await whenDrawn(engine, ['never'], { tries: 50, delay: 1, alive: () => false }), false)
  assert.equal(await whenDrawn(engine, [], {}), false)
  assert.equal(sameOrient({ left: 1, top: 2, width: 3, height: 4 }, { left: 1.4, top: 2, width: 3, height: 4 }), true)
  assert.equal(sameOrient({ left: 1, top: 2, width: 3, height: 4 }, { left: 1, top: 2, width: 300, height: 4 }), false)
})

test('wiring: the host panel announces a drawing, and the presenter takes a new copy of the slate for the stage', () => {
  const chrome = fs.readFileSync(new URL('../web/app/imports/ui/components/rooms/RoomChrome.jsx', import.meta.url), 'utf8')
  assert.match(chrome, /drawnOnSlate\(room\)/)
  assert.match(chrome, /new CustomEvent\('slatebox:room-drawn', \{ detail: \{ shareId, noteIds: drawn\.noteIds \} \}\)/)
  const present = fs.readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  const at = present.indexOf("addEventListener('slatebox:room-drawn'")
  assert.ok(at > 0, 'PresentSlate listens for slatebox:room-drawn')
  const body = present.slice(present.lastIndexOf('useEffect(', at), at)
  assert.match(body, /whenDrawn\(/)
  assert.match(body, /await retakeStage\(slate, setCurPresentation,/)
  const retake = fs.readFileSync(new URL('../web/app/imports/ui/components/presentations/prepareSlateSurface.js', import.meta.url), 'utf8').split('export async function retakeStage')[1]
  assert.match(retake, /slateJSON: stageCopy\(slate\)/, 'the live stage gets a new copy (LiveStage remounts on the step it is on)')
  assert.match(retake, /slateSVG: surface\.svg/, 'the snapshot player too')
  const stage = fs.readFileSync(new URL('../web/app/imports/ui/components/presentations/LiveStage.jsx', import.meta.url), 'utf8')
  assert.match(stage, /\}, \[deck, slateJSON, slateKey, laid\?\.shape\]\)/, 'the live stage redraws when its slate copy changes, or the shape of a video it is seen in')
})
