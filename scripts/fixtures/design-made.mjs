// Pages as the design steps leave them on a slate (server/design): the words set by its own layout, each a note of its own that is
// called "Words", and a drawing in its named colors. For the tests of what people say of a design that was just made. The words and
// the drawings were written for these tests.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { composeDesign } from '../../web/app/server/design/page.mjs'
import { readDrawing } from '../../web/app/server/design/drawing.mjs'
import { canvasOf, writesFor } from '../../web/app/server/design/runs.mjs'
import { designSpec } from '../../web/app/imports/api/common/design/request.mjs'
import { DESIGN_FONTS_HERE } from './design-page.mjs'

const at = (n, left, top, width, height, align = 'left', on = 'page') => [n, { left, top, width, height, align, on }]
const flower = (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>A yellow flower over a green band</title><g id="back"><rect x="0" y="0" width="${w}" height="${h * 0.22}" fill="second"/></g><g id="main"><circle cx="${w * 0.8}" cy="${h * 0.11}" r="${w * 0.07}" fill="main"/><circle cx="${w * 0.8}" cy="${h * 0.11}" r="${w * 0.03}" fill="loud"/></g></svg>`
const jug = (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>A blue jug</title><g id="main"><path d="M${w * 0.62} ${h * 0.6} L${w * 0.9} ${h * 0.6} L${w * 0.94} ${h * 0.92} L${w * 0.58} ${h * 0.92} Z" fill="main"/><rect x="${w * 0.66}" y="${h * 0.55}" width="${w * 0.2}" height="${h * 0.05}" fill="second"/></g></svg>`
const TYPE = { move: 'type', idea: 'Their words, set large.', picture: '', touch: '', empty: '', art: { left: 0, top: 0, width: 100, height: 100, off: [] }, places: new Map() }
const PAGES = {
  // an invitation: a name, a day, an hour, a home
  gloria: { kind: 'invitation', words: [['Mom’s 70th birthday', 'headline'], ['Her name is Gloria. No gifts, please.', 'second'], ['Saturday, January 30', 'small'], ['at 5 pm', 'small'], ['Our house\n418 Larch Street', 'small']],
    colors: { page: '#fff4df', words: '#201a38', main: '#f2b13a', second: '#2f7d4f', loud: '#e4533b' }, pair: 'exact', draw: flower, places: [at(1, 8, 30, 84, 22), at(2, 8, 60, 80, 8), at(3, 8, 72, 60, 4), at(4, 8, 77, 40, 4), at(5, 8, 84, 60, 7)] },
  // a flyer with a price, two hours, a number to call and a drawing
  pottery: { kind: 'flyer', words: [['Pottery for beginners', 'headline'], ['Tuesday, January 12', 'second'], ['1 to 3 pm', 'second'], ['$20 a person', 'small'], ['Studio Nine, 41 Canal Street', 'small'], ['Call 555-0142', 'small']],
    colors: { page: '#f7efdc', words: '#1b2a4a', main: '#2b62b8', second: '#c4643f', loud: '#c8372d' }, pair: 'block', draw: jug, places: [at(1, 6, 6, 88, 30), at(2, 6, 42, 60, 6), at(3, 6, 50, 60, 6), at(4, 6, 64, 40, 4), at(5, 6, 70, 40, 6), at(6, 6, 80, 40, 4)] },
  // a poster for an evening with somebody whose name is easily written wrong
  nora: { kind: 'poster', words: [['Nora Lindqvist', 'headline'], ['An evening of piano', 'second'], ['Friday, March 5 at 7:30 pm', 'small'], ['Union Hall, 12 Canal Street', 'small'], ['Tickets $12 at the door', 'small'], ['Reply to nora@example.com', 'small']],
    colors: { page: '#23492f', words: '#f7efdc', main: '#c39a3a', second: '#c39a3a', loud: '#e8c874' }, pair: 'quiet-serif', places: [at(1, 8, 10, 84, 40), at(2, 8, 56, 60, 6), at(3, 8, 68, 70, 4), at(4, 8, 74, 70, 4), at(5, 8, 80, 60, 4), at(6, 8, 88, 60, 4)] },
  // a sale: shares of a price, and no hour
  coats: { kind: 'flyer', words: [['Winter coats 40% off', 'headline'], ['Boots 25% off', 'second'], ['Ends Sunday, January 24', 'second'], ['Hattie & Sons Outfitters', 'small']],
    colors: { page: '#b81e24', words: '#ffffff', main: '#ffffff', second: '#ffffff', loud: '#ffd34d' }, pair: 'block', places: [at(1, 6, 6, 88, 48), at(2, 6, 60, 60, 6), at(3, 6, 70, 60, 8), at(4, 6, 90, 60, 4)] },
  // something that comes round every week: a day and no date
  chess: { kind: 'flyer', words: [['Chess night', 'headline'], ['Tuesdays, 7 to 10', 'second'], ['Hollis Street Library', 'second']],
    colors: { page: '#1f4433', words: '#f7efdc', main: '#c39a3a', second: '#c39a3a', loud: '#e8c874' }, pair: 'block', places: [at(1, 6, 8, 80, 20), at(2, 6, 40, 60, 6), at(3, 6, 52, 60, 6)] },
}
export const MADE = Object.keys(PAGES)

const notesOf = (which, other = {}) => {
  const { kind, words, colors, pair, draw, places } = { ...PAGES[which], ...other }, design = designSpec([`Make a ${kind}`], { id: kind, label: kind })
  const idea = { ...TYPE, ...(draw && { move: 'edges', picture: 'a drawing' }), colors, pair, places: new Map(places) }
  const drawing = draw ? readDrawing(draw(design.page.width, design.page.height), design.page) : null
  return { kind, design, notes: composeDesign({ idea, words: words.map(([text, level], i) => ({ n: i + 1, text, level, by: 'them' })), design, drawing: drawing?.drawing ?? drawing }).notes }
}
/** The notes of one of them as they are stored once it is kept, its page first. */
export function made(which) {
  const { kind, design, notes } = notesOf(which)
  const [{ input }] = writesFor({ label: kind, message: '', design }, notes, { nodes: [] }, 's1', { pages: true })
  return applyPlanToJSON({ options: { id: 's' }, nodes: [] }, input.plan, { fonts: DESIGN_FONTS_HERE }).slate.nodes
}
const LOOKS = [['Marigold', {}], ['Night', { colors: { page: '#1c2340', words: '#fff4df', main: '#f2b13a', second: '#4c7fd0', loud: '#e4533b' } }], ['Leaf', { colors: { page: '#dfe9d8', words: '#17301f', main: '#c8372d', second: '#2f7d4f', loud: '#e4a63b' }, pair: 'block' }]]
/** A server that is a stand-in: three of one design side by side, as a run hands them to the page that asked. finish: the one chosen is looked at once more. */
export function kitchen(which, { finish = false, runs = { run2: 'pottery' } } = {}) {
  const takesOf = (kind, id) => LOOKS.map(([name, other], i) => {
    const { design, notes } = notesOf(kind, other), { width } = design.page
    return { n: i + 1, name, also: [], ours: null, left: [], labels: [], canvas: canvasOf({ label: kind, design, page: { x: i * (width + 100), y: 0, id: `${id}-take${i + 1}` } }, notes) }
  })
  const takes = takesOf(which, 'run1'), other = Object.fromEntries(Object.entries(runs).map(([id, kind]) => [id, takesOf(kind, id)]))
  let picked = null, after = 0
  return { takes, runs: other, async call(method, _share, id, seen) {
    const mine = other[id] ?? takes
    if (method === 'designPick') { picked = seen; return finish ? 'finish' : 'made' }
    if (method !== 'designProgress') return null
    if (picked && finish) { after += 1; return after < 2 ? { state: 'running', step: 'finish', n: 3 } : { state: 'made', n: picked, canvas: mine[picked - 1].canvas, labels: [], ours: null, left: [] } }
    return seen >= 3 ? { state: 'choose', step: 'look', n: 3 } : { state: seen >= 2 ? 'choose' : 'running', step: 'draw', n: seen + 1, takes: [mine[seen]] }
  } }
}
