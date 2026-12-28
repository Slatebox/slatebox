import { useEffect, useMemo, useRef, useState } from 'react'
import { madeAs, workedOn } from '../../../api/common/presentation-lift.mjs'
import { STEP_PROBLEMS, changeSteps } from '../../../api/common/step-changes.mjs'
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { idField, newStepId, placeOfId, stepId } from '../../../api/common/step-ids.mjs'
import { changedRow, leftAlone, movedTo, pushed, putBack, saveLine, settled, undoEntry, undosFor, undosPast, unheard } from './sceneUndo.mjs'

const FORMS = ['viewpoints', 'deck', 'direction']
/** The talk as this page has just shown it: what comes back with the next render is the same. */
const shownNow = (talk) => ({ ...talk, shown: { viewpoints: talk.viewpoints, deck: talk.deck, direction: talk.direction } })
const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints || [])
/** The names of the steps after a change: one more step has the name of the one it follows. was, is: the steps before and after a change of which there are. */
const keysAfter = (keys, { addScene, steps }, was, is) => (steps ? is.map((step) => { const at = was.findIndex((one) => one === step || (stepId(step) && stepId(one) === stepId(step))); return at >= 0 && stepKey(was[at]) === stepKey(step) ? keys[at] : stepKey(step) }) : !addScene ? keys : addScene.gone ? keys.filter((_key, at) => at !== addScene.step) : keys.flatMap((key, at) => (at === addScene.step ? [key, key] : [key])))
const WORDS = {
  ...STEP_PROBLEMS,
  presentation_changed: 'This presentation was changed somewhere else. Open it again to work on it.',
  scene_changed: 'This scene was changed somewhere else since.',
  no_room: 'Another scene cannot go after this step.',
  step_worked_on: 'Somebody has written on this step since. Delete it yourself if you don\'t need it.',
  'slate-denied': 'You can no longer change this presentation.',
  'presentation-not-found': 'This presentation is no longer there.',
}

/**
 * What a person changes about the scenes of the presentation on screen (presentation-lift.mjs): shown at once, saved one
 * after another, taken back one at a time.
 * row: { viewpoints, deck, direction } as shown. saved(): the steps as the server has them, whose notes name a step. keep(next, standsAt): shows it;
 * standsAt(k): where the step at k stands in it, when steps the server would not have changed are put right.
 * send(change, steps): saves it, made to these steps, and answers `back`: what takes it back on the server. With no saved copy of the
 * talk yet (id: none) it throws: what is changed waits here, and again() sends it once there is one. land(step): where to look, once
 * steps came or went.
 * → { change, undo, canUndo, at (which change an Undo takes back now: another number after every change and every Undo, 0 for none), again, done, failed, words, waiting }
 */
export default function useSceneEdits({ id, row, saved, keep, send, land = () => {} }) {
  const now = useRef({ ...row, id, shown: row })
  // each step's name on the server: a note deleted since may be missing here
  const keys = useRef(null)
  // (read at once: a change the hand still held is kept in the same press that takes it back)
  const undos = useRef([])
  // the talk as the server was last known to have it, while changes are on their way (open: how many); a new one for each talk
  const sure = useRef({ row: null, keys: null, open: 0 })
  const names = () => {
    const steps = stepsOf(now.current)
    if (keys.current?.length !== steps.length) { const own = typeof saved === 'function' ? saved(steps) : saved; keys.current = (own?.length === steps.length ? own : steps).map(stepKey) }
    return keys.current
  }
  // (its deck may come after its viewpoints, which stay the same list then)
  if (FORMS.some((form) => now.current.shown[form] !== row[form])) {
    const was = now.current, next = { ...row, id, shown: row }
    const moved = (was.id === id || !was.id) && stepsOf(was).length ? movedTo(was, next) : { from: [] }
    // the same talk made again (a style, Revert to original, planned anew): its steps may stand elsewhere, and the undos go with them
    if (moved) {
      const { from, to } = moved, old = to && names()
      if (to) undos.current = undosFor(undos.current, to, next)
      sure.current = { row: null, keys: null, open: 0 }
      keys.current = from.some((at) => at >= 0) ? stepsOf(next).map((step, k) => (from[k] >= 0 && stepKey(step) === stepKey(stepsOf(was)[from[k]]) ? old[from[k]] : stepKey(step))) : null
    }
    now.current = next
  }
  // (a talk with no saved copy has one now: the same talk, and what waited goes there)
  if (!now.current.id && id) now.current = { ...now.current, id }
  useEffect(() => { keys.current = null }, [id])
  const keyAt = (index) => names()[index]
  // counts every change and every one taken back
  const turns = useRef(0)
  const [, setTurn] = useState(0)
  const setUndos = (list) => { undos.current = list; turns.current += 1; setTurn(turns.current) }
  const [state, setState] = useState({ waiting: 0, failed: 0, words: '' })
  const lastId = useRef(id)
  useEffect(() => {
    const was = lastId.current
    lastId.current = id
    if (!was) return
    line.drop()
    setUndos([]); setState({ waiting: 0, failed: 0, words: '' })
  }, [id])
  const sender = useRef(send)
  sender.current = send
  // by the change as it is sent: what is done with the server's answer, and what when it will not have it
  const sent = useRef(new WeakMap())
  const line = useMemo(() => saveLine(async (change) => {
    // (sent first, whoever listens: an Undo has nobody waiting for the answer)
    let reply
    try { reply = await sender.current?.(change, sent.current.get(change)?.from ?? stepsOf(now.current)) } catch (problem) { if (settled(problem)) sent.current.get(change)?.refused(); throw problem }
    sent.current.get(change)?.taken(reply)
  }, ({ waiting, failed, error }) => {
    if (error) console.error('A scene could not be saved:', error)
    setState((was) => ({ waiting, failed, words: failed ? 'Not saved.' : error ? WORDS[error.error] || 'This change could not be saved.' : waiting ? was.words : '' }))
  }), [])

  // (each change names its step: another window may have moved it by the time it is saved)
  const about = (one) => ({ ...one, ...idField(stepsOf(now.current)[one.step]) })
  const show = (asked, onBack = null, onRefused = null) => {
    const change = asked.steps ? { steps: asked.steps, kept: asked.kept, gone: asked.gone } : asked.addScene ? { addScene: about(asked.addScene) } : { scenes: asked.scenes.map(about) }
    const next = changedRow(now.current, change)
    if (!next) return false
    // read before the steps move
    const talk = sure.current, from = stepsOf(now.current)
    if (!talk.open) Object.assign(talk, { row: now.current, keys: names() })
    talk.open += 1
    const keyed = (one) => ({ ...one, notes: keyAt(one.step) })
    const named = change.steps ? { steps: 'put' in change.steps ? change.steps : change.steps.take ? { take: { ...change.steps.take, steps: change.steps.take.steps.map(keyed) } } : Object.fromEntries(Object.entries(change.steps).map(([kind, one]) => [kind, keyed(one)])) } : change.addScene ? { addScene: { ...change.addScene, notes: keyAt(change.addScene.step) } } : { scenes: change.scenes.map((one) => ({ ...one, notes: keyAt(one.step) })) }
    const were = names()
    now.current = shownNow({ ...now.current, ...next })
    keys.current = keysAfter(were, change, from, stepsOf(now.current))
    keep(next)
    turns.current += 1
    const made = now.current
    sent.current.set(named, {
      from,
      // what the server says takes a change back: more than this page knows of, where a step was raised somewhere else since
      taken(reply) {
        const row = { ...talk.row, ...(changedRow(talk.row, change) ?? made) }
        Object.assign(talk, { row, keys: keysAfter(talk.keys, change, stepsOf(talk.row), stepsOf(row)), open: talk.open - 1 })
        // (the server counts the steps it has, this page its own)
        const back = reply?.back?.map((one) => (stepId(one) ? { ...one, step: placeOfId(stepsOf(made), stepId(one)) } : one)).filter((one) => one.step >= 0)
        if (sure.current === talk) onBack?.(back ? { ...reply, back } : reply)
      },
      // what it will not have is not shown as if it had
      refused() {
        talk.open -= 1
        if (made.id && now.current.id !== made.id) return
        // (a line hidden or written since is no other talk: only its steps and scenes tell)
        const last = !movedTo(made, now.current)
        onRefused?.(last)
        const back = putBack({ sure: talk.row, made, now: now.current, change })
        if (!back) return
        if (last) keys.current = talk.keys
        const were = stepsOf(now.current)
        now.current = shownNow({ ...now.current, viewpoints: back.viewpoints, deck: back.deck ?? now.current.deck, direction: back.direction ?? now.current.direction })
        // (steps are here again or gone again: the one on screen stays there, wherever it stands now)
        const are = stepsOf(now.current), standsAt = (k) => { const on = were[k], at = on ? are.findIndex((one) => one === on || (stepId(on) && stepId(one) === stepId(on))) : -1; return at < 0 ? k : at }
        keep({ viewpoints: back.viewpoints, deck: back.deck, direction: back.direction }, change.steps ? standsAt : null)
      },
    })
    void line.save(named)
    return named // as it is sent
  }
  return {
    ...state,
    canUndo: undos.current.length > 0,
    at: () => (undos.current.length ? turns.current : 0),
    again: () => line.again(),
    /** Once every change so far is answered (what was not saved is sent again first): a style moves the steps, and one still waiting would go to another. */
    done: () => line.again(),
    /** Which steps there are (step-changes.mjs: take, make or show, each step by its number). → '' or why it could not be */
    steps(asked) {
      const own = stepsOf(now.current), [[kind, one]] = Object.entries(asked), about = (each) => ({ ...each, notes: stepKey(own[each.step]), ...idField(own[each.step]) })
      const steps = { [kind]: { ...(kind === 'take' ? { steps: one.steps.map(about) } : about(one)), id: newStepId(), ...(kind === 'make' && stepId(own[one.step]) && { as: newStepId() }) } }
      const { problem, gone, step } = changeSteps(now.current, steps)
      if (problem) return WORDS[problem]
      const entry = { steps: { put: gone.id }, kept: gone }
      if (!show({ steps, gone }, null, () => setUndos(undos.current.filter((each) => each !== entry)))) return WORDS.presentation_changed
      setUndos(pushed(undos.current, entry))
      land(step)
      return ''
    },
    /** { scenes: [{ step, set, unset, lift? }] } or { addScene: { step } }; → whether it could be */
    change(change) {
      const steps = stepsOf(now.current)
      const full = change.addScene ? { addScene: { ...change.addScene, ...(stepId(steps[change.addScene.step]) && { as: newStepId() }) } } : { scenes: change.scenes.map((one) => ({ ...one, notes: stepKey(steps[one.step]) })) }
      const entry = change.addScene ? { addScene: { step: change.addScene.step + 1, gone: true } } : undoEntry(now.current, full.scenes)
      // the server knows which steps it changed: an Undo takes back those, and no others
      const more = (reply) => {
        // what the server made of an added scene: that it is so still is asked before it goes (in an Undo already in line, too)
        if (change.addScene) { const was = reply?.back?.[0]?.was; if (was) for (const one of [entry, entry.gone]) if (one?.addScene) one.addScene.was = was; return }
        const extra = unheard(entry?.scenes, reply?.back), left = leftAlone(entry?.scenes, full.scenes, reply?.back)
        if (entry && left.length) {
          entry.scenes = entry.scenes.filter((one) => !left.includes(one.step))
          // taken back already, and next in line: it goes without them, and they are here again as they are there
          if (entry.gone) {
            entry.gone.scenes = entry.gone.scenes.filter((one) => !left.includes(one.step))
            const next = changedRow(now.current, { scenes: full.scenes.filter((one) => left.includes(one.step)) })
            now.current = shownNow({ ...now.current, ...next })
            keep(next)
          }
        }
        if (!extra.length) return
        // taken back already: these go back right behind it
        if (entry?.gone) { void line.save({ scenes: extra }); return }
        const named = extra.filter((one) => steps[one.step]).map((one) => ({ ...one, notes: stepKey(steps[one.step]) }))
        if (entry) entry.scenes = [...entry.scenes, ...named]; else setUndos(pushed(undos.current, { scenes: named }))
      }
      // (what was refused is not there to take back)
      if (!show(full, more, () => setUndos(undos.current.filter((one) => (one.of ?? one) !== entry)))) return false
      if (entry?.addScene) entry.addScene.was = madeAs(now.current, entry.addScene.step)
      if (entry) setUndos(pushed(undos.current, entry))
      return true
    },
    /** → why the last change stays, or '' */
    undo() {
      const back = undos.current.at(-1)
      if (!back) return ''
      const rest = undos.current.slice(0, -1), added = back.addScene
      if (back.steps) {
        const { problem, step } = changeSteps(now.current, back.steps, back.kept)
        // (a step made here that somebody has written on since stays, and the ones before it count it in)
        setUndos(problem === 'step_worked_on' ? undosPast(rest, back.kept.step) : rest)
        if (problem) { setState((was) => ({ ...was, words: WORDS[problem] })); return WORDS[problem] }
        show(back)
        land(step)
        return ''
      }
      // an added scene somebody has worked on since stays, here as on the server, and the ones before it count it in
      if (added && workedOn(now.current, added.step, added.was)) { setUndos(undosPast(rest, added.step)); setState((was) => ({ ...was, words: WORDS.step_worked_on })); return WORDS.step_worked_on }
      setUndos(rest)
      back.gone = show(back, null, (last) => { if (added && last) setUndos(undosPast(undos.current, added.step)) })
      return ''
    },
  }
}
