// A price nobody has given yet reads 0.00 on a finished page (samples.mjs), and the note that holds it has the slot 'words': a
// design made it to be filled. Something may really be free, though. So a 0.00 that a person writes over something else is their
// price, and its note stops waiting: by hand (Canvas.jsx), and in a plan, by chat or from an agent (executeSlateOperations.js on the
// page, slate-operations.mjs on the server). A design that writes a 0.00 of its own names the slot with it (ready/again.mjs). Small:
// the canvas page loads it. Pure but for the page's own note.

/** The price nobody has given. Rows with nothing given may name real dishes, so a page looks like a menu: their price is what says so. */
export const NO_PRICE = '0.00'
const NOT_PRICED = /(?:^|· )(?:0\.)?00$/
const plainly = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
/** Whether a text is, or ends in, a price nobody has given. */
export const notPriced = (text) => NOT_PRICED.test(plainly(text))
const waits = (o) => o?.slot === 'words'

/** nodes: the slate's notes ({ options }). → the plan, in which a 0.00 written over something else takes its note's slot with it. */
export function withTheirPrices(nodes, plan) {
  const operations = plan?.operations ?? []
  const priced = (op) => op?.kind === 'update_nodes' && typeof op.changes?.text === 'string' && notPriced(op.changes.text) && op.changes.design?.slot === undefined && Array.isArray(op.target?.ids)
  if (!operations.some(priced)) return plan
  const by = new Map((nodes ?? []).map((node) => [node?.options?.id, node?.options]))
  const out = operations.flatMap((op) => {
    const ids = priced(op) ? op.target.ids.filter((id) => waits(by.get(id)) && !notPriced(by.get(id).text)) : []
    if (!ids.length) return [op]
    if (ids.length === op.target.ids.length) return [{ ...op, changes: { ...op.changes, design: { ...op.changes.design, slot: null } } }]
    return [op, { kind: 'update_nodes', target: { ids }, changes: { design: { slot: null } } }]
  })
  return { ...plan, operations: out }
}

let plans = 0
const running = new Set(), says = (id, text) => `${id}\n${plainly(text)}`
/**
 * Draws a plan on this page: the words it writes are the plan's, not typed. The engine tells of some later, when the note they go on
 * is drawn: until all of the plan is there (`applied` of what draw gives), each 0.00 it writes on a note is known as its own.
 * nodes: the slate's notes before it, whose words a copy has.
 */
export function drawnAsPlan(draw, plan = null, nodes = []) {
  // (a note it adds has its words beside its ids, one it changes among its changes)
  const own = new Set((plan?.operations ?? []).flatMap((op) => [[op?.ids, op?.text], [op?.target?.ids, op?.changes?.text]].flatMap(([ids, text]) => (typeof text === 'string' && notPriced(text) && Array.isArray(ids) ? ids.map((id) => says(id, text)) : []))))
  // (the engine names copies in the order their notes are stacked in)
  for (const op of plan?.operations ?? []) if (op?.kind === 'duplicate_nodes' && op.ids?.length) {
    const of = new Set(op.target?.ids ?? []), from = [...(nodes ?? [])].map((node) => node?.options).filter((o) => of.has(o?.id))
    if (from.length === op.ids.length) from.forEach((o, i) => { if (notPriced(o.text)) own.add(says(op.ids[i], o.text)) })
  }
  const done = () => { running.delete(own) }
  if (own.size) running.add(own)
  plans += 1
  try {
    const drawn = draw()
    Promise.resolve(drawn?.applied).then(done, done)
    return drawn
  } catch (error) { done(); throw error } finally { plans -= 1 }
}
/** Words typed on this page: { id, text }, told once the note holds them and before they are saved. slate: the page's. */
export function typedPrice(slate, { id, text } = {}) {
  if (plans || !notPriced(text) || [...running].some((own) => own.has(says(id, text)))) return
  const note = (slate?.v2 ?? slate)?.nodes?.one?.(id), last = slate?.saveBase?.notes?.get(id)?.['options.text']
  // (a dish and its price in one note: the words beside a 0.00 of ours may change, and it is still ours)
  if (!waits(note?.options) || (plainly(text) !== NO_PRICE && notPriced(last ? JSON.parse(last) : ''))) return
  const change = { type: 'onNodeOptionsChanged', data: { id, options: { slot: null } } }
  slate.collab?.exe(change) // eslint-disable-line new-cap
  slate.collab?.send(change)
}
