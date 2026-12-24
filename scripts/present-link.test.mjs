// A presentation's link (/canvas/<id>?present=1) presents the slate once the canvas has drawn it whole: every board on it
// with its lanes. Started before that, the presenter planned a slate still being drawn (2026-12-23: a board alone was
// planned as empty and the Present card stayed blank; a board beside notes was planned from the notes alone).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lanesOnCanvas, PRESENT_LINK_WAIT_MS, workshopScenes } from '../web/app/imports/ui/components/presentations/workshopScenes.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const walk = {
  version: 1, title: 'Walk',
  lanes: [{ id: 'quay', label: 'At the quay' }, { id: 'market', label: 'Market square' }],
  cards: [{ id: 'ferry', label: 'Ferry horn', laneId: 'quay' }],
}
const engineWith = (ids) => ({ nodes: { one: (id) => (ids.includes(id) ? { options: { id } } : undefined) } })

test('the lanes are on the canvas only when every lane of every board is drawn', () => {
  const lanes = workshopScenes(walk).map((scene) => String(scene.nodeIds[0]))
  assert.equal(lanes.length, 2)
  assert.equal(lanesOnCanvas(engineWith([]), walk), false)
  assert.equal(lanesOnCanvas(engineWith(lanes.slice(0, 1)), walk), false)
  assert.equal(lanesOnCanvas(engineWith(lanes), walk), true)
  // many boards: a further board's lanes are waited for too
  const two = [{ id: 'main', workshop: walk }, { id: 'b2', workshop: walk }]
  const all = workshopScenes(two).map((scene) => String(scene.nodeIds[0]))
  assert.equal(all.length, 4)
  assert.equal(lanesOnCanvas(engineWith(lanes), two), false)
  assert.equal(lanesOnCanvas(engineWith(all), two), true)
  // a slate with no board has nothing to wait for; no engine yet is not drawn
  assert.equal(lanesOnCanvas(engineWith([]), null), true)
  assert.equal(lanesOnCanvas(null, walk), false)
})

test('the link waits for the drawn slate, then at most a few seconds, for whoever may press Present', () => {
  assert.equal(PRESENT_LINK_WAIT_MS, 8000)
  const canvas = read('../web/app/imports/ui/pages/Canvas.jsx')
  // the canvas says the slate is drawn whole: the slate, each board ready (or failed), and their lanes on the engine
  // (each board drawn and having said which of its notes wait: a talk started before would show what a board still hides)
  assert.match(canvas, /const drawnWhole = Boolean\(boardLoaded && boards\.every\(board => \(board\.ready && board\.hidesSettled\) \|\| board\.failure \|\| board\.unavailable\) &&\n\s+lanesOnCanvas\(slate\.current\?\.v2,/)
  const boardHook = read('../web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js')
  assert.match(boardHook, /setHidesSettled\(false\)\n\s+boardDrawn\(boardId, engine, board, \(\) => live\.current === board\)[^\n]*\n\s+\.finally\(\(\) => \{ if \(live\.current === board\) setHidesSettled\(true\) \}\)/)
  assert.match(boardHook, /ready: Boolean\(controller\),\n\s+hidesSettled,/)
  assert.match(canvas, /useEffect\(\(\) => \{ setDrawnFor\(drawnWhole \? id : null\) \}, \[drawnWhole, id\]\)/)
  const toolbar = read('../web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /const lanesDrawn = Boolean\(route && drawnFor === route\)/)
  assert.match(toolbar, /if \(!presentAsked \|\| !slate \|\| !\(\(lanesDrawn && \(live\.known \|\| overlayKind\)\) \|\| linkWaited\)\) return/)
  // a live presentation going on is followed; a tab already in it (its ticket kept) opens no private Present beside it
  assert.match(toolbar, /if \(live\.live\) live\.follow\(\)\n\s+else if \(!live\.joined\) startPresentation\(\)/)
  const hook = read('../web/app/imports/ui/components/presentations/useLivePresentation.jsx')
  assert.match(hook, /joined: active,/)
  assert.match(hook, /known: sub\.ready\(\) \}/)
  // no manager check: Present is pressed by viewers too, and the presenter itself decides who may plan (canAuthor)
  const effect = toolbar.slice(toolbar.indexOf("const presentAsked = search.get('present') === '1'"), toolbar.indexOf('// An agent\'s link to this slate\'s call'))
  assert.doesNotMatch(effect, /manage/)
  assert.match(effect, /rest\.delete\('present'\)/)
  // someone who may not manage the slate never plans: the presenter is opened with canAuthor from canManageSlate
  assert.match(read('../web/app/imports/ui/components/PresentSlateDialogue.jsx'), /const canAuthor = Boolean\(useAtomValue\(canManageSlate\)\)/)
})
