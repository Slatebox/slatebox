// What asking for 3D does to a presentation: one place for the 3D button, Ask Slatebox, and an agent's words (the server's
// presentations.setLift and the brief of create_presentation), so all of them choose the same steps and say the same.
import { cameWith, cleanLift, liftScenes, liftedStep, liftedSteps, mayAddScene, patchedLift, sceneApplies, setByHand, withLifts, wrapTurn } from '../../../api/common/presentation-lift.mjs'
import { leftWords } from '../../../api/common/step-words.mjs'
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { darkBackground, plainBackground } from '../../../api/common/svg-values.mjs'
import { angleOf, lookSet } from './liftMoves.mjs'
import { liftPlan, liftWords } from './liftPlan.mjs'
import { stepName, stepNames } from './presentationSteps.mjs'
import { LEAN_TOP, sayScene } from './sceneStops.mjs'

/**
 * ask (lift-ask.mjs liftAsk), about one step (`step`, its index: the number on the presenter's bar) or the talk:
 *   { want: 'on' | 'off' | 'calm' | 'look', move?, look?, whole? }   whole (with 'on'): steps are chosen for the whole talk,
 *                                          also where some are in 3D already; those stay as they are. kept (with whole): so do
 *                                          those somebody put in 2D (the talk was planned again, and nobody asked for more)
 *   { want: 'scene', set?, unset?, by? }   how it is seen: fields of a lift to set, names to take off, and `by`: so much more
 *                                          (turn and tilt in degrees, near times, x and y added)
 *   { want: 'copy', to?: [steps], only? }  this step's angle, light and space on other steps ('to' left out: every one in 3D)
 *   { want: 'add' }                        this step once more after itself, to be seen another way
 *   { want: 'auto' }                       what was set by hand forgotten, and planned again
 * and with any of them `left`: what else was wished, which the sentence then says was not done.
 * deck.steps: the deck's steps as the player plays them (playableDeck); slate: { options, nodes }; boards: see liftPlan.
 * → { scenes: changes for sceneWrites and withScenes, add: a step's change for saveScenes or null, steps: the 0-based steps
 *     in 3D after it, say: one sentence, refused, lifts: the same as whole lifts (for a deck not kept yet) }
 */
export const applyLift = (what) => andSay(what.ask, apply(what))
/** What was done, and which wishes of the same sentence were not (ask.left). */
const andSay = ({ left, onlyThis }, done) => (done.refused || !(left?.length || onlyThis) ? done : { ...done, say: `${done.say}${onlyThis ? ` ${HOW_ALL}` : ''}${leftWords(left)}` })
/** After "put this in 3D", which is done to the step on the screen (lift-ask.mjs onlyThis). */
export const HOW_ALL = 'For the whole presentation, say "put all steps in 3D".'
function apply({ ask, deck, slate, boards = [] }) {
  const { steps } = deck
  const lookOn = (look) => lookSet(look, darkBackground(plainBackground(slate?.options?.containerStyle?.backgroundColor)))
  const row = { viewpoints: steps }
  const after = (lifts, say) => {
    const now = liftedSteps(withLifts(row, lifts).viewpoints)
    return { lifts, scenes: liftScenes(row, lifts), add: null, steps: now, say: say ?? (now.length ? liftWords(now, steps.length) : 'It plays in 2D.'), refused: false }
  }
  /** Changes of single fields, so nothing else about a step is written. */
  const changed = (scenes, say) => ({ ...after(scenes.filter((change) => sceneApplies(steps[change.step].lift, change)).map((change) => ({ step: change.step, lift: patchedLift(steps[change.step].lift, change) })).filter(({ step, lift }) => JSON.stringify(lift) !== JSON.stringify(cleanLift(steps[step].lift))), say), scenes })
  const refuse = (say) => ({ lifts: [], scenes: [], add: null, steps: liftedSteps(steps), say, refused: true })
  const change = (index, fields) => ({ step: index, notes: stepKey(steps[index]), ...fields })
  const onBoard = (index) => boards.some((board) => meets(board, steps[index].box))
  const flatBoard = (index) => refuse(`${stepName(index)} plays on a board, which stays in 2D.`)
  const at = Number.isInteger(ask.step) ? ask.step : null
  if (at !== null && [at, ...(ask.to ?? [])].some((index) => index < 0)) return refuse('There is no step before the opening.')
  const missing = [at, ...(Array.isArray(ask.to) ? ask.to : [])].some((index) => index !== null && !steps[index])
  if (missing) return refuse(steps.length > 1 ? `The last step is step ${steps.length - 1}.` : 'This presentation has no step but its opening.')
  const plan = () => liftPlan({ deck, slate, boards })
  /** A step that has no scene here gets this one, but where somebody gave it one elsewhere only `fields` are written. */
  const first = (index, lift, fields = {}) => [
    change(index, { lift: patchedLift(lift, { mark: false, ...fields }), only: 'flat' }),
    change(index, { mark: false, ...fields, unset: [...new Set([...(fields.unset ?? []), 'off'])], only: 'lifted' }),
  ]

  if (ask.want === 'auto') {
    // a scene that came with the talk (an author's own) is what a step goes back to, and one nobody touched stays
    const given = (index) => {
      const { auto, off, ...lift } = cleanLift(steps[index].lift) ?? {}
      return auto ? (auto.set ? { ...auto, auto } : { ...auto, chosen: '3d' }) : cameWith(lift) ? { ...lift, ...(off && { chosen: '3d' }) } : null
    }
    if (at !== null && given(at)) return JSON.stringify(cleanLift(given(at))) === JSON.stringify(cleanLift(steps[at].lift)) ? after([], `${stepName(at)} is automatic already.`) : after([{ step: at, lift: given(at) }], `${stepName(at)} is automatic again.`)
    const { lifts, why } = plan()
    // a talk whose author chose its scenes keeps its own flat steps too
    if (at === null && steps.some((_step, index) => given(index))) {
      const back = steps.flatMap((step, index) => (given(index) || setByHand(step.lift) ? [{ step: index, lift: given(index) ?? lifts.get(index) ?? null }] : [])).filter(({ step, lift }) => JSON.stringify(cleanLift(lift)) !== JSON.stringify(cleanLift(steps[step].lift)))
      return after(back, back.length ? 'All scenes are automatic again.' : 'All scenes are automatic already.')
    }
    // (its angle and light: a step that is in 3D because somebody wants it there stays in 3D, also when the talk is planned again)
    if (at !== null) return after([{ step: at, lift: { ...lifts.get(at), ...((!lifts.has(at) || cleanLift(steps[at].lift)?.chosen === '3d') && { chosen: '3d' }) } }], `${stepName(at)} is automatic again.`)
    // (where no step has to be in 3D, what was set by hand is forgotten all the same: each is as "This step" makes it)
    if (!lifts.size && steps.some((step) => setByHand(step.lift))) return after(steps.flatMap((step, index) => (cleanLift(step.lift)?.set ? [{ step: index, lift: liftedStep(step) ? { chosen: '3d' } : null }] : [])), 'All scenes are automatic again.')
    if (!lifts.size) return refuse(steps.some((step) => cleanLift(step.lift)) ? 'All scenes are automatic already.' : why)
    return after(steps.flatMap((step, index) => (lifts.has(index) || step.lift ? [{ step: index, lift: lifts.get(index) ?? null }] : [])), `All scenes are automatic again. ${liftWords([...lifts.keys()], steps.length)}`)
  }
  if (ask.want === 'add') {
    if (at === null) return refuse('Say after which step, as in "add another scene after step 3".')
    if (onBoard(at)) return flatBoard(at)
    if (!mayAddScene(steps, at)) return refuse(steps.length >= 40 ? 'A presentation has at most 40 steps.' : `${stepName(at)} is a title. Add a scene after a step with notes.`)
    return { ...after([], `${stepName(at + 1)} shows the same notes as ${lower(at)}. Turn it, and the presentation glides from one to the other.`), scenes: [], add: change(at) }
  }
  if (ask.want === 'copy') {
    if (at === null) return refuse('Say which step to copy from, as in "use step 3\'s scene on steps 5 and 6".')
    const from = liftedStep(steps[at])
    if (!from) return refuse(`${stepName(at)} plays in 2D, so it has no scene to copy.`)
    const to = (Array.isArray(ask.to) ? ask.to : liftedSteps(steps)).filter((index) => index !== at)
    const open = to.filter((index) => !onBoard(index))
    if (!open.length) return to.length ? flatBoard(to[0]) : refuse('Say on which steps, as in "use step 3\'s scene on steps 5 and 6".')
    const seen = ask.seen ?? angleOf(from, { place: placeInRun(steps, at) })
    const what = copied(from, seen, ask.only)
    const names = { angle: 'angle', light: 'light', space: 'background' }
    return changed(open.map((index) => change(index, { set: what.set, unset: [...what.unset, 'off'] })), `${stepNames(open)} ${open.length === 1 ? 'has' : 'have'} the ${ask.only ? names[ask.only] : 'scene'} of ${lower(at)}.`)
  }
  if (ask.want === 'scene') {
    const angled = [ask.set, ask.by].some((part) => part && ['turn', 'tilt', 'near', 'x', 'y', 'lens', 'spread'].some((key) => key in part))
    if (at === null && angled) return refuse('Say which step, as in "show step 3 from the left".')
    if (at !== null && onBoard(at)) return flatBoard(at)
    const some = liftedSteps(steps)
    const planned = at === null && !some.length ? plan() : null
    if (planned?.why) return refuse(planned.why)
    const which = at !== null ? [at] : planned ? [...planned.lifts.keys()] : some
    let said = null
    const scenes = which.flatMap((index) => {
      const was = planned ? planned.lifts.get(index) : cleanLift(steps[index].lift)
      const set = { ...ask.set, ...(ask.set?.look && !ask.set.light && lookOn(ask.set.look)), ...moreOf(ask.by, was, () => angleOf(was ?? {}, { place: placeInRun(steps, index) })) }
      // another look brings its own light, unless some of it is said with it
      const fields = { set, unset: [...new Set([...(ask.unset ?? []), 'off', ...(ask.set?.look && !ask.set.light ? ['light'] : [])])].filter((name) => !(name in set)), mark: true }
      said ??= ask.set?.look && !ask.set.light && !ask.by?.light ? { ...set, light: undefined } : set // (the light a look brings is that look)
      return planned ? first(index, was, fields) : [change(index, fields)]
    })
    const done = changed(scenes)
    const up = at !== null && !liftedStep(steps[at]) ? ' is in 3D now' : ''
    return { ...done, say: `${at !== null ? stepName(at) : stepNames(which)}${up}: ${sayScene(said, ask)}.` }
  }
  if (ask.want === 'off') {
    // every step that is in 3D by the time it is saved, also one raised somewhere this page has not heard of
    if (at === null) return changed(steps.map((_step, index) => change(index, { set: { off: true }, mark: false, only: 'lifted' })), 'It plays in 2D.')
    return liftedStep(steps[at]) ? changed([change(at, { set: { off: true } })], `${stepName(at)} plays in 2D.`) : changed([], `${stepName(at)} is in 2D already.`)
  }
  if (at !== null) {
    if (onBoard(at)) return flatBoard(at)
    if (ask.move === 'stand') return refuse(`Notes cannot stand up on their edge yet. Say "show ${lower(at)} in 3D" to raise them.`)
    const known = cleanLift(steps[at].lift)
    const own = lookOn(ask.look), look = { set: own, unset: [...(own.light ? [] : ['light']), 'off'], mark: true }
    if (ask.want === 'look') return changed(known ? [change(at, look)] : first(at, plan().lifts.get(at), look), `${stepName(at)}: ${sayScene({ look: ask.look })}.`)
    if (ask.want === 'calm') return changed([change(at, ask.on === false ? { unset: ['calm'] } : { set: { calm: true }, unset: ['off'] })])
    const { off: _off, ...was } = known || {}
    const move = ask.move ?? (was.move ? undefined : plan().lifts.get(at)?.move), raise = { set: { chosen: '3d', ...(move && { move }) }, unset: ['off'] }
    return changed(known ? [change(at, { ...raise, mark: false })] : first(at, move ? { move } : {}, { set: { chosen: '3d', ...(ask.move && { move }) } }))
  }
  // everything else is about the talk: its steps in 3D, chosen now if none are
  // the switch writes its own field and nothing else, on the steps that have a scene
  const fields = ask.want === 'look' ? { set: lookOn(ask.look) } : ask.want === 'calm' ? (ask.on === false ? { unset: ['calm'] } : { set: { calm: true } }) : {}
  const has = steps.map((step) => cleanLift(step.lift))
  // steps that 3D was turned off for with the whole talk come back with it; one that somebody put in 2D does not
  const back = has.map((lift) => Boolean(lift?.off && lift.chosen !== '2d'))
  // "present this in 3D" of a talk with none to bring back, also where a step of its own is in 3D: the others are chosen now
  if (ask.want === 'on' && (ask.whole || !back.includes(true))) {
    const { lifts, why } = plan()
    const more = [...lifts].filter(([index]) => !liftedStep(steps[index]) && !(ask.kept && has[index]))
    if (why && !liftedSteps(steps).length) return refuse(why)
    // (a step that has a scene and plays in 2D comes back as it was)
    return changed(more.flatMap(([index, lift]) => (has[index] ? [change(index, { unset: ['off'], mark: false })] : first(index, lift))))
  }
  if (liftedSteps(steps).length || back.includes(true)) {
    const on = ask.want === 'on' || !liftedSteps(steps).length
    return changed(has.flatMap((lift, index) => {
      // another look brings its own light
      const unset = [...(fields.unset ?? []), ...(on && back[index] ? ['off'] : []), ...(ask.want === 'look' && lift?.light && !fields.set.light ? ['light'] : [])]
      return lift && (fields.set || unset.length) ? [change(index, { ...fields, unset, mark: false, only: 'lifted' })] : []
    }))
  }
  const planned = plan()
  if (planned.why) return refuse(planned.why)
  return changed([...planned.lifts].flatMap(([index, lift]) => first(index, lift, fields)))
}

/** A step's place in its run of steps in 3D: every other one is seen from the other side (liftMoves.mjs angleOf). */
export const placeInRun = (steps, index) => { let k = 0; while (liftedStep(steps[index - k - 1])) k += 1; return k }

/** What goes along when a scene is copied: its angle, its light and its space, or one of them (`only`). seen: the angle it has now. */
export function copied(lift, seen, only = null) {
  const set = {}, unset = []
  const take = (names) => names.forEach((name) => { if (lift[name] === undefined) unset.push(name); else set[name] = lift[name] })
  if (!only || only === 'angle') Object.assign(set, { turn: seen.turn, tilt: seen.tilt, lens: seen.lens })
  if (!only || only === 'light') { take(['look', 'light']); if (set.light) unset.push('light') }
  if (!only || only === 'space') take(['space'])
  return { set, unset }
}

/** "A bit more" of what there is, as fields to set. */
function moreOf(by, was, seen) {
  if (!by) return {}
  const now = seen(), within = (v, min, max) => Math.min(max, Math.max(min, v)), out = {}
  if (by.turn) out.turn = wrapTurn(now.turn + by.turn)
  if (by.tilt) out.tilt = within(now.tilt + by.tilt, 12, LEAN_TOP)
  if (by.near) out.near = within((was?.near ?? 1) * by.near, 0.5, 2.5)
  for (const key of ['x', 'y']) if (by[key]) out[key] = within((was?.[key] ?? 0) + by[key], -1, 1)
  return out
}
const lower = (index) => (index ? `step ${index}` : 'the opening')

const meets = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** The steps in 2D that Slatebox would put in 3D too, were it asked to choose for the whole talk: what `whole` would raise. */
export const othersFor3D = (world) => [...liftPlan(world).lifts.keys()].filter((index) => !liftedStep(world.deck.steps[index]))
/** The same said of the step on screen (`here`, its index), where the words name no step: only that one. `whole` is of the talk. */
export const applyLiftHere = (what) => andSay(what.ask, applyHere({ ...what, ask: { ...what.ask, left: undefined, onlyThis: undefined } }))
function applyHere({ ask, here = null, deck, slate, boards = [] }) {
  const talk = here === null || ask.want === 'calm' || ask.whole || ask.all || (ask.want === 'look' && !liftedStep(deck.steps[here]))
  return applyLift({ ask: { ...(!talk && { step: here }), ...ask }, deck, slate, boards })
}
