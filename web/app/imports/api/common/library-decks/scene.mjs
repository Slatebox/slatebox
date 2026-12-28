// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A catalog deck with a drawing that stands up. The deck stays what it is (its cards, its quotes, its sources); where
// depth says something its flat cards cannot, a scene drawn with the kit of the 3D presentations (library-talks/kit.mjs)
// stands on the same slate, and the camera goes there in the middle of the deck.
//
//   build: inDepth(() => ENTRY, { draw, at: { scale, x, y }, drop: [ids], shift: [[ids, x, y]], steps: [...] })
//     draw   () => the scene: a talk(), its drawing and the steps that show it
//     at     where on the deck's slate the scene lies, and how large
//     drop   notes of the deck the scene takes the place of (their lines go too)
//     shift  notes of the deck that lie somewhere else beside the scene, and by how much
//     steps  the whole journey, in order: 'id' a step of the deck as it is; { id, ... } the same with something changed (or a
//            step of its own, with a focus); { scene: 'id', move, reason } a step of the scene
//     telling () => a board (told.mjs): the steps before and after the scene, with few large words; { told: 'id' } is one of
//            them. Such a deck shows one thing at a time (`scenes`), and every step has the time its words need.
//
// On a server where 3D is off the deck is built as it always was: entry.ops() and entry.steps, nothing of this.
import { solidsHere } from '../solids/flag.mjs'
import { talkDeck, talkOpens } from '../library-talks/kit.mjs'
import { placed } from '../library-talks/placed.mjs'
import { buildDeck, creditsOf, deckOf, drawSlate } from './kit.mjs'
import { timed } from './reading.mjs'
import { boardOpens, toldStep } from './told.mjs'

/** The deck with its scene: { slate, deck }. */
export function sceneDeck(entry, { draw, at, drop = [], shift = [], telling, steps }, apply) {
  const w = placed(draw(), at), b = telling?.(), gone = new Set(drop), drawn = new Set(w.ids)
  const kept = entry.ops().filter((op) => (op.kind === 'add_nodes' ? !gone.has(op.ids[0]) : ![...op.from.ids, ...op.to.ids].some((id) => gone.has(id))))
  for (const [ids, x, y] of shift) for (const op of kept) if (op.kind === 'add_nodes' && ids.includes(op.ids[0])) { op.x += x; op.y += y }
  for (const op of kept) if (op.kind === 'add_nodes' && drawn.has(op.ids[0])) throw new Error(`${entry.slug}: the deck and its scene both have a note ${op.ids[0]}`)
  const slate = drawSlate({ ...entry, ops: () => [...kept, ...w.ops, ...(b?.ops || [])] }, apply), all = slate.nodes.map(({ options }) => String(options.id))
  const flat = [...kept, ...(b?.ops || [])].filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0])
  const risen = new Map(talkDeck(w).steps.map((step) => [step.id, step])), before = new Map(entry.steps.map((step) => [step.id, step]))
  const plain = steps.filter((step) => !step.scene && !step.told).map((step) => (typeof step === 'string' ? { id: step } : step)).map((step) => ({ ...before.get(step.id), ...step }))
    .map((step) => ({ ...step, hide: [...(step.hide || []), ...w.ids] }))
  const laid = new Map(deckOf({ ...entry, steps: plain }, slate, { credits: creditsOf(kept) }).steps.map((step) => [step.id, step]))
  const journey = steps.map((step) => {
    if (step.told) return toldStep(b.stepOf(step.told) ?? (() => { throw new Error(`${entry.slug}: nothing is told as ${step.told}`) })(), { all })
    if (!step.scene) return laid.get(typeof step === 'string' ? step : step.id)
    const { scene, move, reason, deep } = step, one = risen.get(scene)
    if (!one) throw new Error(`${entry.slug}: its scene has no step ${scene}`)
    return { ...one, move, reason, hide: [...one.hide, ...flat], ...(deep && { deep }) }
  })
  const deck = { ...deckOf({ ...entry, steps: [] }, slate), steps: journey }
  if (!b) return { slate, deck }
  // whose icons there are is said once, on the last step, which has room for it
  const used = [...new Set(Object.values(creditsOf([...kept, ...b.ops])).filter(Boolean))].slice(0, 6), last = journey.length - 1
  if (used.length) journey[last] = { ...journey[last], credits: used }
  return { slate, deck: { ...deck, scenes: true, steps: timed(journey, new Map(slate.nodes.map(({ options }) => [String(options.id), options.text]))) } }
}

/** What a visitor sees first of a deck with its scene, as data and undrawn (boardOpens in told.mjs says what for). */
function sceneOpens(entry, { draw, at, drop, shift, telling, steps }) {
  const [first] = steps, count = steps.length
  if (first.told) return { ...boardOpens(entry, [telling(), [first.told]]), count }
  if (first.scene) return { ...talkOpens(placed(draw(), at), first.scene), count }
  // a step of the deck as it is: all of its drawing, as where 3D is off
  return { count, step: first, drop, shift, ops: entry.ops(), steps: entry.steps }
}

/** entry.build of a deck with a scene: with it where 3D is on, as it always was where it is off. */
export const inDepth = (entry, scene) => Object.assign((apply, on = solidsHere()) => (on ? sceneDeck(entry(), scene, apply) : buildDeck(entry(), apply)), { opens: () => sceneOpens(entry(), scene) })
