// What the table of design actions (table.mjs) does with a sentence, a press or an agent's answer: one reading, one run, and what is
// offered for what is selected. Loaded once a slate has a page or a design is asked for.
import { readableFont } from '../offered-font.mjs'
import { act } from './act.mjs'
import { readAsk } from './say.mjs'
import { nextPage } from './next-page.mjs'
import { kindOf, readPages } from './pages.mjs'
import { shapeOn } from './photo-shapes.mjs'
import { DESIGN_ACTIONS, actionOf } from './table.mjs'

export { DESIGN_ACTIONS, actionOf }

/** The action a sentence plainly asks for: { id, input, target } or null, when the agent should read it (say.mjs). */
export const matchDesignAction = (text, ctx) => readAsk(text, ctx)

// (a new line takes the font of the words beside it: a design in the library has its fallbacks written in, and a plan takes a font's name)
const named = (ops) => ops.map((op) => {
  const at = ['style', 'changes'].find((key) => op[key]?.fontFamily)
  return at ? { ...op, [at]: { ...op[at], fontFamily: readableFont(op[at].fontFamily) } } : op
})
/** One action on a slate, by the same call for a press, a sentence and an agent (act.mjs). `lands` is always said. */
export function runDesignAction(id, input, ctx) {
  const known = actionOf(id)
  const out = known ? act(id, input ?? {}, ctx) : null
  if (!out) return null
  return { ...out, ...(out.ops && { ops: named(out.ops) }), ...(out.plans && { plans: out.plans.map(named) }), ...(out.takes && { takes: out.takes.map((take) => (take.ops ? { ...take, ops: named(take.ops) } : take)) }), id, lands: out.takes ? 'takes' : out.ops ? out.lands ?? 'now' : out.card ? 'card' : out.lands ?? known.lands }
}

// ---- what is offered to press ----------------------------------------------------------------------------------------

const say = (label, ask = label) => Object.freeze({ label, ask })
/** The sentences offered above the message box for what is selected: never a promise this Slatebox cannot keep. */
export function sentencesFor(selected, { pages = [], can = {} } = {}) {
  if (!selected) return []
  const { kind, page, notes } = selected
  if (kind === 'page') {
    const photo = page.parts.some((o) => kindOf(o) === 'photo')
    const other = nextPage((pages.length ? pages : [page]).map(({ size }) => size))
    if (!page.parts.length) return [say('Add a headline', 'add "Your headline"'), say('Use our photo'), say('Put it on dark green')]
    return [say('Make it warmer'), ...(photo ? [say('Try other colors')] : [say('Use our photo')]), ...(other ? [say(`Make a ${other} of it`, `a ${other} of this`)] : []), page.size.unit === 'px' ? say('Download it') : say('Get it ready to print')]
  }
  if (kind === 'photo') return [...(can.cutOut ? [say('Cut it out')] : [say('Crop it closer')]), say('Swap it for another'), ...(page ? [say(shapeOn(notes[0]) === 'circle' ? 'Mirror it' : 'Put it in a circle'), say('Fill the page', 'fill the page with it')] : [])]
  if (kind === 'words') return page ? [say('Another font'), ...(thisIsTop(page, notes[0]) ? [say('Make it bigger', 'bigger')] : [say('Match the names', page.parts.some((o) => /&| and /.test(o.text ?? '')) ? 'match the names' : 'match the headline')]), say('Change the color', 'another color')] : []
  if (kind === 'drawing') return [say('Draw it again'), say('Use our colors'), say('Bigger')]
  if (kind === 'several') return page ? [say('Line them up'), ...(notes.length > 2 ? [say('Space them evenly')] : []), say('Group them')] : []
  return []
}
const thisIsTop = (page, o) => Number(o.fontSize) >= Math.max(...page.parts.map((p) => Number(wordsSize(p))))
const wordsSize = (o) => (String(o.text ?? '').trim() ? o.fontSize ?? 12 : 0)

/** The rows that make sense for what is selected, for the agent's list and the bars. */
export function actionsFor(selected, { can = {} } = {}) {
  const on = new Set(['slate', ...(selected ? [selected.kind] : []), ...(selected && selected.kind !== 'page' ? ['thing', ...(selected.page ? ['page'] : [])] : [])])
  return DESIGN_ACTIONS.filter((one) => on.has(one.on) && (!one.needs || can[one.needs]))
}

/** What to press by hand, for a sentence nothing here matched while no agent is on: never "I cannot do that". */
export function byHand(selected, { can = {} } = {}) {
  const kind = selected?.kind
  if (kind === 'photo') return `By hand: Crop, with its shapes,${can.cutOut ? ' Cut out' : ''} and Swap are above the photo, and its corners make it bigger.`
  if (kind === 'words') return 'By hand: the font, size and color are above the words. Double-click them to type.'
  if (kind === 'drawing') return 'By hand: Swap and Colors are above the drawing, and its corners make it bigger.'
  if (kind === 'page') return 'By hand: Size, Look and Download are in the page’s bar. Double-click any words to change them.'
  if (kind === 'several') return 'By hand: Arrange and Group are above them, and dragging shows lines to line up with.'
  return 'By hand: press the page or anything on it, and what you can change shows above it.'
}
/** What an agent is told it can do to a page (the in-app design_action), one line for each. */
export const actionList = (can = {}) => DESIGN_ACTIONS.filter((one) => one.on !== 'choose' && !['start', 'undo'].includes(one.id) && (!one.needs || can[one.needs])).map(({ id, says }) => `${id}: ${says.join('; ')}`).join('\n')
export { readPages }
