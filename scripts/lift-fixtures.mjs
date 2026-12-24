// Slates and decks for the checks of a presentation that goes into 3D (present-lift-*.test.mjs): each a kind of slate
// people present. { slate, deck, step } where `step` is one that goes into 3D. Pure.
import { createRequire } from 'node:module'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { cameraDeck, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'

const COLORS = ['#dbeafe', '#fde68a', '#bbf7d0', '#fecaca', '#e9d5ff', '#c7d2fe']
export const note = (id, text, x, y, w, h, extra = {}, from = []) => ({
  options: { id, text, xPos: x, yPos: y, width: w, height: h, vectorPath: 'rectangle', shape: 'rectangle', backgroundColor: '#dbeafe', foregroundColor: '#111827', borderWidth: 0, fontSize: 22, fontFamily: 'Arial', ...extra },
  relationships: { associations: [] },
  from: [from].flat(),
})
// a line is kept on the note it leaves, as the canvas saves it
const joined = (nodes) => nodes.map(({ from: _from, ...node }) => ({ ...node, relationships: { associations: nodes.filter((other) => other.from?.includes(node.options.id)).map(({ options: { id } }) => ({ id: `${node.options.id}->${id}`, parentId: node.options.id, childId: id, isStraightLine: true, lineColor: '#475569', lineWidth: 3, lineOpacity: 1, lineType: 'straight', showChildArrow: true, showParentArrow: false })) } }))
export const doc = (nodes, containerStyle = { backgroundColor: '#ffffff' }, more = {}) => ({ options: { name: 'Lift', containerStyle, ...more }, nodes: joined(nodes) })
const step = (nodeIds, narrative, lift, more = {}) => ({ nodeIds, narrative, duration: 3000, ...more, ...(lift && { lift }) })
export const worn = (slate, id, direction) => { const made = wearStyle(JSON.stringify(slate), id, { direction }); return { slate: made.slate, deck: made.deck } }
export const plain = (slate, points) => ({ slate, deck: cameraDeck(slate, points) })

export const systemMap = () => doc([
  note('web', 'Web app', 0, 0, 240, 120), note('api', 'API', 400, 0, 240, 120, { backgroundColor: '#fde68a' }, 'web'),
  note('db', 'Database', 800, -140, 240, 120, { backgroundColor: '#bbf7d0', vectorPath: 'roundedrectangle' }, 'api'),
  note('queue', 'Queue', 800, 140, 240, 120, { backgroundColor: '#fecaca' }, 'api'), note('mail', 'Email', 1200, 140, 240, 120, { backgroundColor: '#e9d5ff' }, 'queue'),
])
const direction = (style, liftStep = 1) => ({ style: { id: style }, title: 'How it works', closing: 'Thank you', steps: [
  { layout: 'overview', nodeIds: ['web', 'api', 'db', 'queue', 'mail'], caption: 'Everything' },
  { layout: 'group', nodeIds: ['api', 'db', 'queue'], caption: 'Every request goes through one API' },
  { layout: 'group', nodeIds: ['queue', 'mail'], caption: 'Email waits in a queue' },
  { layout: 'focus', nodeIds: ['db'], caption: 'One database' },
].map((each, k) => (k === liftStep || k === liftStep + 1 ? { ...each, lift: {} } : each)) })

const GRID = Array.from({ length: 12 }, (_, k) => note(`r${k}`, ['Import from Miro', 'Phone editing', 'Team rooms', 'Offline', 'Voice notes', 'Print', 'Not this year', 'Classes', 'Badges', 'Audit log', 'Exports', 'Plugins'][k], (k % 4) * 260, Math.floor(k / 4) * 170, 220, 130, { backgroundColor: COLORS[k % 6] }))
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#0f766e"/><circle cx="120" cy="80" r="50" fill="#fbbf24"/></svg>')}`

/** A board with its lanes, and cards on it: the library's Start, stop, continue. */
function board() {
  const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
  const { slate } = librarySlateContent(LIBRARY_SLATES.find(({ slug }) => slug === 'start-stop-continue-retro'), applyPlanToJSON)
  const ids = slate.nodes.map((node) => node.options.id)
  return { ...plain(slate, [step(ids, 'The board'), step(ids, 'The board in 3D', {}), step(ids.slice(0, 2), 'Close')]), step: 1 }
}

export const FIXTURES = {
  board,
  system: () => ({ ...plain(systemMap(), [step(['web', 'api', 'db', 'queue', 'mail'], 'All of it'), step(['api', 'db', 'queue'], 'The middle', { move: 'follow' }), step(['queue', 'mail'], 'Email', {}), step(['db'], 'Data')]), step: 1 }),
  roadmap: () => ({ ...plain(doc(GRID), [step(GRID.map((n) => n.options.id), 'The year'), step(['r0', 'r1', 'r2'], 'Three bets', {}), step(['r6'], 'Not this year')]), step: 1 }),
  part: () => ({ ...plain(doc([note('plate', 'Bracket', 0, 0, 640, 360, { backgroundColor: '#94a3b8' }), note('h1', '', 70, 130, 100, 100, { vectorPath: 'ellipse', shape: 'ellipse', backgroundColor: '#ffffff', solidKind: 'cut' }), note('h2', '', 470, 130, 100, 100, { vectorPath: 'ellipse', shape: 'ellipse', backgroundColor: '#ffffff', solidKind: 'cut' }), note('say', 'M8 bolts go here', 820, 120, 240, 110, {}, 'plate')]), [step(['plate', 'say'], 'The part'), step(['plate', 'h1', 'h2'], 'Two holes', { move: 'hold' }), step(['say'], 'Bolts')]), step: 1 }),
  longWords: () => ({ ...plain(doc([0, 1, 2].map((k) => note(`w${k}`, 'Every change is written down with who made it, when, and why, so that a question asked in a year still has an answer.', k * 420, 0, 380, 260, { backgroundColor: COLORS[k], fontSize: 24 }))), [step(['w0', 'w1', 'w2'], 'Words'), step(['w0', 'w1'], 'Two', {}), step(['w2'], 'One')]), step: 1 }),
  pictures: () => ({ ...plain(doc([note('p', '', 0, 0, 240, 160, { image: PICTURE, imageOrigWidth: 240, imageOrigHeight: 160, backgroundColor: '#0f766e' }), note('q', 'What it shows', 320, 0, 260, 160, { backgroundColor: '#fde68a' }, 'p'), note('z', 'Later', 700, 0, 200, 160)]), [step(['p', 'q', 'z'], 'Pictures'), step(['p', 'q'], 'One', {}), step(['z'], 'Later')]), step: 1 }),
  gradient: () => ({ ...plain({ ...systemMap(), options: { name: 'Lift', containerStyle: { backgroundColor: '90-#1e3a8a-#7c3aed' } } }, [step(['web', 'api', 'db', 'queue', 'mail'], 'All of it'), step(['api', 'db'], 'Two', {}), step(['mail'], 'Email')]), step: 1 }),
  // worn styles: their captions are real notes, which stay on the same pixels; Voyage rolls the camera
  stage: () => { const { slate, deck } = worn(systemMap(), 'stage', direction('stage')); return { slate, deck, step: deck.steps.findIndex((s) => s.lift) } },
  voyage: () => { const { slate, deck } = worn(systemMap(), 'voyage', direction('voyage')); return { slate, deck, step: deck.steps.findIndex((s) => s.lift) } },
  editorial: () => { const { slate, deck } = worn(systemMap(), 'editorial', direction('editorial')); return { slate, deck, step: deck.steps.findIndex((s) => s.lift) } },
}

/** Many notes, for how smoothly it moves (present-lift-speed.mjs): a grid of joined notes, a group in the middle in 3D. */
const crowd = (count) => () => {
  const across = Math.ceil(Math.sqrt(count * 1.6))
  const nodes = Array.from({ length: count }, (_, k) => note(`n${k}`, `Note ${k + 1}`, (k % across) * 260, Math.floor(k / across) * 170, 200, 110, { backgroundColor: COLORS[k % COLORS.length] }, k % across ? `n${k - 1}` : []))
  const middle = Math.floor(count / 2 / across) * across + Math.floor(across / 2)
  const all = nodes.map((each) => each.options.id)
  return { ...plain(doc(nodes), [step(all, 'All of it'), step(all, 'All of it in 3D', {}), step([`n${middle}`, `n${middle + 1}`, `n${middle + 2}`], 'The middle', {}), step(['n0', 'n1'], 'The start')]), step: 1 }
}
export const BIG = { notes200: crowd(200), notes1000: crowd(1000) }
