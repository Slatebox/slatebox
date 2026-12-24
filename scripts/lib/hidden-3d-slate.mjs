// A slate for the checks of what 3D leaves out (hidden-in-3d-*.test.mjs): two notes its boards show only once they are answered.
// Each thing that must not be seen has a hue of its own: the note's shape, its words, what a style wrote out of it, its line,
// and the single note of a further board. `clue` is a note everybody sees. Pure.
export const HUES = { shape: 0, words: 300, art: 180, line: 240, lone: 55, clue: 120 }
export const SEEN = Object.keys(HUES).filter((name) => name !== 'clue')

const board = (at, card, notes) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: card, label: 'Chip', laneId: at }],
  quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: [card] }] },
  behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes }] } })
/** Its first board hides `answer`, a further one the single note `lone`. */
export const boards = (at) => ({ main: { workshop: board(at, 'chip', ['answer']), origin: { x: 0, y: 3000 } }, b2: { workshop: board(at, 'chop', ['lone']), origin: { x: 0, y: 6000 } } })
export const held = (at) => { const { main, b2 } = boards(at); return { creative: { revision: 1, model: { kind: 'workshop', workshop: main.workshop } }, boards: { b2: { revision: 1, model: { kind: 'workshop', workshop: b2.workshop }, origin: b2.origin } } } }
const note = (id, text, x, y, backgroundColor, more = {}) => ({ options: { id, text, xPos: x, yPos: y, width: 260, height: 160, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor, foregroundColor: '#222222', borderWidth: 0, fontSize: 40, fontFamily: 'Arial', opacity: 1, ...more }, relationships: { associations: [] } })
const line = (from, to, more = {}) => ({ id: `${from}-${to}`, parentId: from, childId: to, lineColor: '#777777', lineWidth: 10, ...more })
/** whole: with the notes that are hidden; else a slate that never had them. */
export function slateOf(whole) {
  const ask = note('ask', 'Your turn', 0, 0, '#e5e5e5'), clue = note('clue', 'Clue', 800, 0, '#00c000')
  ask.relationships.associations = [line('ask', 'clue', { lineOpacity: 1 }), ...(whole ? [line('ask', 'answer', { lineColor: '#0000ff', label: 'Zebra' })] : [])]
  const secret = [note('answer', 'Quokkas grew 42%', 400, 300, '#ff0000', { foregroundColor: '#ff00ff', fontColor: '#ff00ff', width: 300 }), note('quote', '42%', 0, 400, '#00d8d8', { styleRole: 'number' }), note('lone', 'Zebra', 900, 400, '#ffea00')]
  return { options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' }, space3d: { v: 1, mmPerUnit: 0.1, unit: 'mm', thickness: 30 } }, nodes: [ask, clue, ...(whole ? secret : [])] }
}
export const ALL = ['ask', 'answer', 'clue', 'quote', 'lone']
