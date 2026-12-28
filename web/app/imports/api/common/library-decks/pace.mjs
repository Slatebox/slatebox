// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The pace of a catalog deck that stays flat. Every step used to stand for the same 4.2 seconds and the camera panned from
// card to card; here a step has the time its new words need, and no two neighbors are alike.
//
//   - A step takes its move and then words / 3 + 1 second, never more than 3.5 seconds of standing. Only words the step
//     before did not show are counted; a wide view whose parts come next is a look, not something to read.
//   - "Your turn" keeps the time people need for an answer.
//   - After a pan comes no second pan: a push where the frame gets smaller, a pull where it gets larger, else a zoom.
//   - The camera tilts to the side twice in a deck, not four or five times: once early, once late.
//
// Used where 3D is on, like a deck's scene (scene.mjs): a server with it off keeps what it has published.
import { solidsHere } from '../solids/flag.mjs'
import { buildDeck } from './kit.mjs'

const MOVE = 1000, LONGEST = 3500, WIDE = 2900, ANSWER = 5200, APART = 400, SHORT = 900
const ASKS = /\byour turn\b/i
const area = ({ width, height }) => width * height
const count = (text) => String(text || '').split(/\s+/).filter(Boolean).length

/** The steps of a drawn deck at their own pace. `texts`: id → the words of that note. */
export function pacedSteps(steps, texts) {
  const rolled = steps.flatMap((step, i) => (step.camera.roll ? [i] : [])), kept = new Set([rolled[0], rolled.length > 1 ? rolled[rolled.length - 1] : undefined])
  const litOf = (step) => new Set(step.lit === 'all' ? texts.keys() : step.lit)
  let before = new Set(), last = 0, moved = ''
  return steps.map((step, i) => {
    const lit = litOf(step), next = steps[i + 1] && steps[i + 1].lit !== 'all' ? [...litOf(steps[i + 1])] : [], opens = next.length > 0 && next.length < lit.size && next.every((id) => lit.has(id)) && area(steps[i + 1].box) < area(step.box) * 0.7
    const words = [...lit].reduce((sum, id) => sum + (before.has(id) ? 0 : count(texts.get(id))), 0)
    const look = step.lit === 'all' || opens
    before = look ? new Set() : lit
    let duration = look ? WIDE : MOVE + Math.min(LONGEST, 1000 + Math.round((words / 3) * 1000))
    if (ASKS.test(step.kicker)) duration = Math.max(duration, ANSWER)
    else if (Math.abs(duration - last) < APART) duration = last >= LONGEST ? last - (i % 4 === 1 ? SHORT : APART) : last + APART
    last = duration
    const from = steps[i - 1]?.box, move = step.move === 'pan' && moved === 'pan' ? (area(step.box) < area(from) * 0.8 ? 'push' : area(step.box) > area(from) * 1.25 ? 'pull' : 'zoom') : step.move
    moved = move
    return { ...step, move, duration, camera: { ...step.camera, roll: kept.has(i) ? step.camera.roll : 0 } }
  })
}

/** entry.build of a flat deck: at its own pace where 3D is on, as it always was where it is off. */
export const inPace = (entry) => (apply, on = solidsHere()) => {
  const { slate, deck } = buildDeck(entry(), apply)
  return on ? { slate, deck: { ...deck, steps: pacedSteps(deck.steps, new Map(slate.nodes.map(({ options }) => [String(options.id), options.text]))) } } : { slate, deck }
}
