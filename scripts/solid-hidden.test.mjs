// A note a board shows only once it is answered is in nothing 3D makes before that, and in all of it from then on: an
// agent's check, picture and file, a published talk, the page's own view, files and stage. Who sees it on the canvas (who
// may edit) sees it in the view. The canvas itself, with a real board: solid-hidden-canvas.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { hiddenNotes, hiddenSettled, hideInFiles, unseenUntilDrawn } from '../web/app/imports/ui/common/hiddenNotes.mjs'
import { cleanCopy, stageCopy } from '../web/app/imports/ui/components/presentations/stageCopy.mjs'
import { liveSlate } from '../web/app/imports/ui/components/solid/liveSlate.mjs'
import { libraryPlayRow } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'
import { deckAsHiddenNow, libraryContentAsShown } from '../web/app/imports/api/common/hidden-copy.mjs'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { solidNote, solidWorld } from './solid-world.mjs'

const ANSWER = 'Forty-two quokkas'
const says = (value) => /quokka/i.test(typeof value === 'string' ? value : JSON.stringify(value))
/** A board that shows the note `answer` once its question is answered. at: where the chip is ('tray': not answered yet). */
const board = (at) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
/** Where a slate keeps it: its first board, or a further one. */
const PLACES = {
  first: (at) => ({ creative: { revision: 1, model: { kind: 'workshop', workshop: board(at) } } }),
  further: (at) => ({ boards: { b2: { revision: 1, model: { kind: 'workshop', workshop: board(at) }, origin: { x: 0, y: 5000 } } } }),
}
const nodes = () => {
  const list = [solidNote('intro', { text: 'Your turn' }), solidNote('two', { text: 'Second', xPos: 200 }), solidNote('answer', { text: ANSWER, xPos: 900, yPos: 600 })]
  list[0].relationships.associations = [{ id: 'l1', parentId: 'intro', childId: 'answer' }, { id: 'l2', parentId: 'intro', childId: 'two' }]
  return list
}
const SIZED = { options: { space3d: { v: 1, mmPerUnit: 0.1, unit: 'mm', thickness: 30 } } }

for (const [which, held] of Object.entries(PLACES)) test(`an agent's or a person's check, picture and file leave out what the ${which} board hides, and say so; answered, it is in them`, async (t) => {
  const w = await solidWorld(t)
  const agent = await w.principalFor()
  for (const [at, there] of [['tray', false], ['yes', true]]) for (const who of [agent, w.owner]) {
    const shareId = `s-${at}-${who.kind}`
    if (!w.slate(shareId)) w.put(shareId, nodes(), { ...SIZED, ...held(at) })
    const run = async (id, input) => (await w.registry.run(who, id, { shareId, ...input })).body
    const checked = await run('solids.check')
    assert.deepEqual([checked.partCount, says(checked), checked.size.x], there ? [3, true, 100] : [2, false, 30], `${at}, ${who.kind}`)
    const told = checked.issues.filter(({ code }) => code === 'notes_hidden')
    assert.deepEqual(told.map(({ level, noteIds, message }) => [level, noteIds, message]), there ? [] : [['warn', [], '1 note stays hidden until its board is answered, and out of this.']])
    const picture = await run('solids.picture', { width: 320 }), file = await run('solids.export', { format: 'obj' })
    assert.deepEqual([picture.size.x, file.size.x, file.bodies], there ? [100, 100, 3] : [30, 30, 2])
    assert.deepEqual([picture.issues, file.warnings].map((list) => list.some(({ code }) => code === 'notes_hidden')), [!there, !there])
    assert.equal(file.fileName.includes('draft'), false)
    // asked for by name, the answer is why not, and not that there is no such note
    const named = run('solids.check', { ids: 'intro,answer' })
    if (there) assert.equal((await named).partCount, 2)
    else await assert.rejects(named, (error) => error.status === 404 && error.message === 'This note stays hidden until its board is answered, and out of 3D until then: answer. Leave it out of ids.' && error.details.noteIds.join() === 'answer')
  }
})

test('a published talk has none of it while 3D is on, a version published before the board was cleared included; with 3D off the copy is as it was', () => {
  for (const [which, held] of Object.entries(PLACES)) for (const [at, there] of [['tray', false], ['yes', true]]) {
    const slate = { options: { name: 'Plan' }, nodes: nodes(), ...held(at) }, on = JSON.parse(playerSlateCopy(slate, { solids: true }))
    assert.deepEqual([on.nodes.length, says(on), on.nodes[0].relationships.associations.length], there ? [3, true, 2] : [2, false, 1], `${which} ${at}`)
    assert.equal(says(playerSlateCopy(slate, { solids: false })), there, 'with 3D off too')
    const row = { _id: 'p', slateJSON: playerSlateCopy({ options: slate.options, nodes: slate.nodes }, { solids: true }) }, now = deckAsHiddenNow(row, held(at))
    assert.deepEqual([says(now.slateJSON), JSON.parse(now.slateJSON).nodes[0].relationships.associations.length], there ? [true, 2] : [false, 1])
    if (there) assert.equal(now, row)
  }
  assert.equal(deckAsHiddenNow(null, null), null)
  // and a library item's, whether its deck has a copy of its own or plays over the item's slate
  for (const [at, there] of [['tray', false], ['yes', true]]) for (const own of [true, false]) {
    const slate = { options: { name: 'Plan' }, nodes: nodes(), ...PLACES.first(at) }
    const content = { slate, deck: { viewpoints: [{ nodeIds: ['intro'], narrative: 'Start' }], ...(own && { slateJSON: JSON.stringify({ options: {}, nodes: nodes() }) }) } }, before = JSON.stringify(content)
    const row = libraryPlayRow(libraryContentAsShown(content))
    assert.deepEqual([says(row.slateJSON), row.viewpoints.length], [there, 1], `${at}, ${own ? 'its own copy' : 'the slate'}`)
    assert.equal(JSON.stringify(content), before)
  }
  assert.match(readFileSync(new URL('../web/app/imports/ui/pages/Present.jsx', import.meta.url), 'utf8'), /if \(solidsHere\(\) && content\?\.deck\) content = await import\('\.\.\/\.\.\/api\/common\/hidden-copy\.mjs'\)/)
  // both ways a talk reaches a visitor go through them
  const source = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.match(source, /let presentation = await deckGivenOut\(await publishedDeckOf\(slateDetails\), /)
  assert.match(source, /playerSlate\(\{ \.\.\.\(await plainSetInTurns\(slate\)\), creative: saved\?\.creative, boards: saved\?\.boards \}, \{ ownPhotos \}\)/)
})

// ---- the page -------------------------------------------------------------------------------------

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
/** The canvas's engine as far as these read it: notes with their elements, as the engine marks them. */
function canvas(t, list = nodes()) {
  const { window } = new JSDOM('<div id="slate"></div>'), was = globalThis.MutationObserver
  globalThis.MutationObserver = window.MutationObserver
  t.after(() => { globalThis.MutationObserver = was; window.close() })
  const element = window.document.getElementById('slate')
  const all = list.map((node) => { const el = element.appendChild(window.document.createElement('g')); el.setAttribute('data-node-id', node.options.id); return { ...node, id: node.options.id, svgGroup: { node: el } } })
  const one = (id) => all.find((node) => node.id === id)
  const v2 = { element, options: {}, nodes: { allNodes: all, one }, getNode: one, isDerivedNode: () => false, exportJSON: (some = all) => JSON.stringify({ options: {}, nodes: some.map(({ options, relationships }) => ({ options, relationships })) }) }
  /** As the board shows it to this person: 0 not at all, 0.55 faint (who may edit), 1 (answered). */
  const show = (opacity, el = one('answer').svgGroup.node) => { if (opacity === 1) el.removeAttribute('opacity'); else el.setAttribute('opacity', String(opacity)); el.setAttribute('data-workshop-reveal', '') }
  return { v2, show }
}
const idsOf = (slate) => slate.nodes.map(({ options }) => options.id)

test('the view shows what this person sees on the canvas: nothing of the note or its line until the board shows it, and both the moment it does', async (t) => {
  const { v2, show } = canvas(t)
  show(0)
  const live = liveSlate(v2)
  let moved = 0
  const stop = live.watch(() => { moved += 1 })
  assert.deepEqual([idsOf(live.get()), says(live.get()), live.get().nodes[0].relationships.associations.map(({ id }) => id), live.hides('answer')], [['intro', 'two'], false, ['l2'], true])
  assert.equal(live.get().nodes[0], live.get().nodes[0], 'a note is the same object until it changes')
  show(1); await null
  assert.deepEqual([moved, idsOf(live.get()), live.get().nodes[0].relationships.associations.length, live.hides('answer')], [1, ['intro', 'two', 'answer'], 2, false])
  show(0); await null
  assert.deepEqual([moved, idsOf(live.get())], [2, ['intro', 'two']], 'and is gone again once the board is cleared')
  show(0.55); await null
  assert.deepEqual([moved, idsOf(live.get())], [3, ['intro', 'two', 'answer']], 'who may edit sees it faint there, and so has it here')
  stop()
  show(0); await null
  assert.equal(moved, 3)
  assert.equal(live.changed(['two']), true, 'read again for another note, it says that more than that note is to be drawn')
  assert.equal(live.changed(['two']), false)
})

test('before its board is drawn a waiting note is in no view; a file has it only once the board as saved is answered, whoever makes it', async (t) => {
  const { v2, show } = canvas(t), slate = { v2 }, page = v2.element.ownerDocument, css = globalThis.CSS
  globalThis.CSS ??= { escape: String } // (a page has it)
  unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate, page)
  t.after(() => { unseenUntilDrawn([], slate, page); globalThis.CSS = css })
  assert.deepEqual([idsOf(liveSlate(v2).get()), [...hiddenNotes(slate)]], [['intro', 'two'], ['answer']])
  let waits = ['answer']
  t.after(hideInFiles(v2, 'main', () => waits))
  show(0.55)
  const [view, file] = [liveSlate(v2), liveSlate(v2, { forFile: true })]
  let again = 0
  t.after(file.watch(() => { again += 1 }))
  assert.deepEqual([idsOf(view.get()), idsOf(file.get())], [['intro', 'two', 'answer'], ['intro', 'two']])
  waits = []
  hiddenSettled(v2)
  assert.deepEqual([again, idsOf(file.get())], [1, ['intro', 'two', 'answer']])
})

test('the stage of a talk has an empty place for it and no line to it, a worn style\'s copy and a PDF\'s pages too, and takes its copy again once it is shown', (t) => {
  const { v2 } = canvas(t), slate = { v2 }
  const whole = stageCopy(slate)
  assert.equal(says(whole), true)
  let waits = ['answer']
  t.after(hideInFiles(v2, 'main', () => waits))
  for (const copy of [stageCopy(slate), cleanCopy(whole, slate), cleanCopy(JSON.parse(whole), v2)]) {
    const { nodes: [intro, , place] } = JSON.parse(copy)
    assert.equal(says(copy), false)
    assert.deepEqual([place.options.id, place.options.xPos, place.options.width, place.options.opacity, intro.relationships.associations.map(({ id }) => id)], ['answer', 900, 100, 0, ['l2']])
  }
  waits = []
  assert.equal(says(stageCopy(slate)), true)
  // where the page makes one of these copies, it is one of them
  const read = (file) => readFileSync(new URL(`../web/app/imports/${file}`, import.meta.url), 'utf8')
  const presenter = read('ui/components/PresentSlate.jsx')
  assert.match(presenter, /const stageJSON = useCleanStage\(curPresentation\.slateJSON, slate\)/)
  assert.match(read('ui/components/presentations/FollowPresentation.jsx'), /const stageJSON = useCleanStage\(presentation\.slateJSON, slate\)/)
  // and what a step in 3D stands on is that very copy, whatever the page was given (its words where the screen has them)
  assert.match(read('ui/components/presentations/livePresenter.mjs'), /const presented = presentedSlate\(slateJSON\)[\s\S]*const asPlaced = \(\) => \(!deck\.scenes \|\| !homes\.size \? presented : \{ \.\.\.presented, nodes: presented\.nodes\.map[\s\S]*mountLift\(\{\n[^\n]*slate: asPlaced\(\), deck,/)
  assert.match(read('ui/components/slate/slatePdf.js'), /openLiftStills\(\{ engine, \.\.\.lifts, slateJSON: cleanCopy\(lifts\.slateJSON, engine\) \}\)/)
})

test('the page says which notes wait, with 3D on or off, before its boards are drawn and as each board is saved', () => {
  const read = (file) => readFileSync(new URL(`../web/app/imports/${file}`, import.meta.url), 'utf8')
  assert.match(read('api/client/createSlate.js'), /slateBoards\(loaded\)[\s\S]*?\n {2}unseenUntilDrawn\(hiding, slate\)\n/)
  const hook = read('ui/components/workshop/useWorkshopOnCanvas.js')
  assert.match(hook, /const hides = revealRule\(workshop \?\? \{\}\)\?\.notes/)
  assert.match(hook, /hideInFiles\(engine, boardId, \(\) => ids, \(\) => art\)/)
  assert.match(hook, /ids = waitingOn\(workshop\); art = quotingArt; hiddenSettled\(engine\)/)
  assert.match(hook, /boardDrawn\(boardId, engine, board, /)
})

test('files in 3D are for who may manage the slate; a copy of a slate takes nothing along of what the slate remembers for its room', async () => {
  const canvasPage = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvasPage, /const manageNow = useAtomValue\(canManageSlate\)/)
  assert.deepEqual(canvasPage.match(/canExport=\{[^}]*\}/g), ['canExport={manageNow}'])
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/solid/SolidButton.jsx', import.meta.url), 'utf8'), /canExport = false/)
  const { copyDocument } = await import('../web/app/server/actions/slate-copy.mjs')
  const source = { _id: 'a', shareId: 'a', userId: 'ana', options: { name: 'Bracket', ...SIZED.options }, nodes: [solidNote('hole', { solidKind: 'cut', solidDepth: 6 })], solidGone: [{ id: 'gone', solidKind: 'cut' }], roomTime: 40 }
  const copy = copyDocument(source, { id: 'b', shareId: 'b', user: { _id: 'ben' }, now: new Date(0) })
  assert.deepEqual(['solidGone' in copy, 'roomTime' in copy], [false, false])
  assert.deepEqual([copy.options.space3d, copy.nodes[0].options.solidKind, copy.nodes[0].options.solidDepth], [SIZED.options.space3d, 'cut', 6], 'its 3D goes along')
  assert.deepEqual([source.solidGone.length, source.roomTime], [1, 40])
})
