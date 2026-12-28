// Which steps of a presentation go into 3D when somebody asks for it, and how each does (docs/3d.md). One pure sum over
// the deck as the player plays it: the same answer on the page and on the server, no agent asked, nothing to pay.
//
//   liftPlan({ deck, slate, boards }) → { lifts: Map step → lift, why }
//     deck     a deck with a box for each step (presentationBake.mjs playableDeck)
//     boards   where the slate's smart components are ({ x, y, width, height }): a step on one stays flat
//     asked    Map step → lift: what the agent that planned the talk wants in 3D, and why it is only a wish: it saw the
//              notes' words and places, not what stands on what. Kept where the rules hold, with the move the notes can make
//     why      with no step to lift, the sentence to show; else null
//
// A step goes into 3D where depth says something: the camera comes in, a part has a hole, notes are joined, a drawing has
// layers. A drawing or a photo stands up like a filled note. Words and charts stay flat, the first step and the last always do, and the talk comes back to flat for at least
// two steps between one run in 3D and the next: up and down on every step wears an audience out.
import { MOVES, drawnToScale, holds, layersOf, moveOf, slateParts } from './liftMoves.mjs'
import { liftedStep } from '../../../api/common/presentation-lift.mjs'
import { settledView } from './presentationCamera.mjs'
import { slateNoteBoxes } from './presentationDim.mjs'

export const WHY_FLAT = Object.freeze({
  words: 'This slate is mostly words, and words read best in 2D.',
  few: 'This slate has too few filled notes to lift.',
  boards: 'This presentation plays on boards, which stay in 2D.',
})
/** The longest run of steps in 3D, and the fewest flat steps between two runs. */
export const RUN_MOST = 3
export const REST_LEAST = 2

const FLAT_LAYOUTS = new Set(['title', 'cover', 'finale', 'compare', 'quote', 'bigNumber'])
const SCREEN = { aspect: 1440 / 810, height: 810 }
const WORDS_MOST = 12
const DEPTH_LEAST = 3

const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const rgb = (color) => {
  const value = String(color ?? '').trim().replace('#', '')
  const hex = /^[0-9a-f]{3}$/i.test(value) ? value.replace(/./g, '$&$&') : value
  return /^[0-9a-f]{6}/i.test(hex) ? [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) : null
}
const wordsIn = (text) => String(text ?? '').replace(/<[^<>]*>/g, ' ').split(/\s+/).filter(Boolean).length

export function liftPlan({ deck, slate, boards = [], asked = null }) {
  const steps = deck?.steps || []
  const { nodes, links } = slateParts(slate)
  const { boxes } = slateNoteBoxes(slate?.nodes || [])
  const ground = rgb(String(slate?.options?.containerStyle?.backgroundColor ?? '').match(/#[0-9a-f]{3,6}/i)?.[0]) || [255, 255, 255]
  const decor = new Set((deck?.decor || []).map(String))
  const filled = (id) => {
    const o = nodes.get(id)
    const fill = String(o.backgroundColor ?? '')
    if (o.solidKind === 'flat' || Number(o.opacity ?? 1) <= 0) return false
    // a drawing stands up in relief and a photo on a panel, whatever is behind them
    if (o.svgContent || o.image) return true
    if (!fill || /^(transparent|none)$/i.test(fill)) return false
    if (/^\d+-#|^gradient/i.test(fill)) return true
    const color = rgb(fill)
    return Boolean(color) && color.some((part, k) => Math.abs(part - ground[k]) > 10)
  }
  // notes that hold others: the layers of a drawing
  const plain = [...nodes.keys()].filter((id) => !decor.has(id) && !nodes.get(id).styleRole && boxes.get(id)?.width > 0)
  const frameOf = layersOf(plain, boxes)
  const isHole = (id) => nodes.get(id).solidKind === 'cut' && plain.some((other) => nodes.get(other).solidKind !== 'cut' && holds(boxes.get(other), boxes.get(id)))

  let before = null
  const seen = steps.map((step, index) => {
    const view = settledView(step, SCREEN)
    const scale = SCREEN.height / view.height
    const hidden = new Set((step.hide || []).map(String))
    const inView = plain.filter((id) => !hidden.has(id) && meets(boxes.get(id), view.bounds))
    const lit = Array.isArray(step.lit) ? new Set(step.lit.map(String)) : null
    const notes = lit ? inView.filter((id) => lit.has(id)) : inView
    const solid = notes.filter((id) => filled(id) || isHole(id))
    const hole = notes.some(isHole)
    const joined = links.some(({ from, to }) => notes.includes(from) && notes.includes(to))
    const layers = [...new Set(notes.map(frameOf).filter(Boolean))]
    const crossed = links.some(({ from, to }) => { const [a, b] = [frameOf(from), frameOf(to)]; return a && b && a !== b && layers.includes(a) && layers.includes(b) })
    const come = before && scale > before * 1.2
    before = scale
    const out = { index, notes, solid, hole, joined, layers, crossed, scale, layout: step.layout, board: (step.box ? boards : []).some((board) => meets(board, step.box)) }
    out.score = (come ? 3 : 0) + (hole ? 3 : 0) + (joined ? 2 : 0) + (layers.length >= 2 ? 2 : 0) + (notes.length >= 3 && notes.length <= 9 ? 1 : 0)
    out.words = notes.map((id) => wordsIn(nodes.get(id).text)).filter(Boolean)
    out.smallest = Math.min(Infinity, ...notes.filter((id) => wordsIn(nodes.get(id).text)).map((id) => (Number(nodes.get(id).fontSize) || 14) * scale))
    return out
  })
  // (on a slate drawn to scale nothing is held up or taken apart unless a person asks: its heights are true ones)
  const scaled = drawnToScale(slate)
  const moveFor = (one) => (one.hole && !scaled ? 'hold' : one.layers.length >= 2 && one.crossed && !scaled ? 'layers' : one.joined ? 'follow' : 'rise')
  const legible = (one, move, least) => one.smallest * Math.cos((MOVES[moveOf({ move })].tilt * Math.PI) / 180) * 0.9 >= least
  const fits = (one, { last = false, only = false, most = 12, least = 14, few = false } = {}) => {
    const edge = only ? false : one.index === 0 || (one.index === steps.length - 1 && !last)
    return !edge && !FLAT_LAYOUTS.has(one.layout) && !one.board
      && one.solid.length >= (one.hole || few ? 1 : 2) && one.notes.length <= most && one.solid.length >= one.notes.length * 0.6
      && one.words.reduce((sum, n) => sum + n, 0) <= WORDS_MOST * Math.max(1, one.words.length)
      && legible(one, moveFor(one), least)
  }

  if (asked) {
    const able = seen.filter((one) => asked.has(one.index) && fits(one, { most: 60, least: 12 }))
    const can = { rise: () => true, hold: (one) => !scaled && one.solid.length > 0, follow: (one) => one.joined, layers: (one) => !scaled && one.layers.length >= 2 }
    const used = new Set()
    return { why: null, lifts: new Map(pick(able, steps.length, false).flat().map((one) => {
      const lift = asked.get(one.index), wish = moveOf(lift)
      // a part is held up, and layers come apart, once each in a talk
      const move = can[wish]?.(one) && !(used.has(wish) && (wish === 'hold' || wish === 'layers')) ? wish : one.joined ? 'follow' : 'rise'
      used.add(move)
      const { move: _was, ...rest } = lift
      return [one.index, move === 'rise' ? rest : { ...rest, move }]
    })) }
  }

  // the strict rules, then looser ones, one at a time, until something fits; at last, on a slate of a note or two, a step
  // that shows a single filled note
  const tries = [{}, ...(steps.length === 2 ? [{ last: true }] : []), ...(steps.length === 1 ? [{ only: true }] : []), { most: 60 }, { least: 12 }, ...(plain.length <= 2 ? [{ few: true, only: steps.length === 1, least: 12 }] : [])]
  for (const [round, looser] of tries.entries()) {
    const able = seen.filter((one) => fits(one, looser))
    if (!able.length) continue
    const deep = able.filter((one) => one.score >= DEPTH_LEAST)
    const picked = pick(looser.few ? able : deep.length ? deep : [able.reduce((best, one) => (one.score > best.score ? one : best))], steps.length, round > 0)
    return { lifts: movesOf(picked), why: null }
  }
  const boarded = seen.filter((one) => one.board).length
  const wordy = (one) => one.solid.length >= (plain.length <= 2 ? 1 : 2) && one.solid.length >= one.notes.length * 0.6
    && (one.words.reduce((sum, n) => sum + n, 0) > WORDS_MOST * Math.max(1, one.words.length) || !legible(one, moveFor(one), 12))
  const why = boarded && boarded >= seen.length / 2 ? WHY_FLAT.boards : seen.some(wordy) ? WHY_FLAT.words : WHY_FLAT.few
  return { lifts: new Map(), why }

  /** Runs of neighbors, the best first, with flat steps between them, and never more than half of the talk. */
  function pick(list, count, loose) {
    const runs = []
    for (const one of list) {
      const run = runs[runs.length - 1]
      if (run && run[run.length - 1].index === one.index - 1) run.push(one)
      else runs.push([one])
    }
    const total = (run) => run.reduce((sum, one) => sum + one.score, 0)
    // of a long run, the best stretch
    const best = runs.map((run) => {
      if (run.length <= RUN_MOST) return run
      const cuts = Array.from({ length: run.length - RUN_MOST + 1 }, (_, k) => run.slice(k, k + RUN_MOST))
      return cuts.reduce((a, b) => (total(b) > total(a) ? b : a))
    }).sort((a, b) => total(b) - total(a) || a[0].index - b[0].index)
    const kept = []
    const room = loose ? count : Math.max(1, Math.floor(count / 2))
    for (const run of best) {
      const used = kept.reduce((sum, each) => sum + each.length, 0)
      const cut = run.slice(0, room - used)
      if (!cut.length) break
      const [from, to] = [cut[0].index, cut[cut.length - 1].index]
      if (kept.every((each) => from - each[each.length - 1].index > REST_LEAST || each[0].index - to > REST_LEAST)) kept.push(cut)
    }
    return kept.sort((a, b) => a[0].index - b[0].index)
  }
  /** A move for each step: a part is held up and layers come apart once each in the talk, and never before the slate has risen. */
  function movesOf(runs) {
    const lifts = new Map()
    const used = new Set()
    for (const run of runs) run.forEach((one, place) => {
      let move = moveFor(one)
      if ((move === 'layers' && ((run.length > 1 && place === 0) || used.has(move))) || (move === 'hold' && used.has(move))) move = one.joined ? 'follow' : 'rise'
      used.add(move)
      lifts.set(one.index, move === 'rise' ? {} : { move })
    })
    return lifts
  }
}

/**
 * What to say once steps go into 3D: '3D on steps 3 to 5. It opens in 2D and comes back to 2D.' (count: the talk's steps, with
 * the opening.) They are counted as the presenter's bar counts them on the live canvas, where 3D plays: the opening is 0.
 */
export function liftWords(indexes, count = Infinity) {
  const steps = [...indexes].sort((a, b) => a - b), numbered = steps.filter((n) => n > 0)
  const runs = []
  for (const n of numbered) { const run = runs[runs.length - 1]; if (run && run[1] === n - 1) run[1] = n; else runs.push([n, n]) }
  const said = runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a} and ${b}` : `${a} to ${b}`))
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0]
  const names = [steps[0] === 0 && 'the opening', list && `${numbered.length === 1 ? 'step' : 'steps'} ${list}`].filter(Boolean)
  const flat = [steps[0] > 0 && 'opens in 2D', steps[steps.length - 1] < count - 1 && 'comes back to 2D'].filter(Boolean)
  return `3D on ${names.join(' and ')}.${flat.length ? ` It ${flat.join(' and ')}.` : ''}`
}

/** What the agent that planned a talk asked for in 3D, held to the same rules as Slatebox's own choice: the change for withLifts. */
export function plannedLifts({ deck, slate, boards = [] }) {
  const asked = new Map((deck?.steps || []).flatMap((step, index) => { const lift = liftedStep(step); return lift ? [[index, lift]] : [] }))
  if (!asked.size) return []
  const { lifts } = liftPlan({ deck, slate, boards, asked })
  return [...asked.keys()].map((step) => ({ step, lift: lifts.get(step) ?? null }))
}
