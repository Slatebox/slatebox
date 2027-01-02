// The course bar bound to the presenter (a hook; .jsx so plain node tests load it, as usePlaceItems.jsx). The
// presenter (livePresenter.mjs, learn mode) reports each move through its onStep callback; the bar reflects it (lit
// segment, breadcrumb, palette) and, once the camera settles, the stop is visited and saved. A click on a reached segment drives the presenter there; Close saves the place, then leaves.
// Stop and resume (course-resume.mjs): attach cuts to the saved stop and puts the camera back where the learner left
// it exploring; explore() saves the camera on an explore pause (learn mode); Close saves the camera too when it is away
// from the stop. The place is the server's (learn.courseStep), so it follows the learner to a second device.
//
//   const course = useCourseBar({ tour, eras, title, start: { at, atStep, seen, cam, beat }, isMet, progress, left, onSave, onClose, minutes })
//   (minutes: the course's, for the bar's "Stop 1 of 47 · about 50 min" line; grouped: the quick run counts a badge
//   check's questions as one stop on that line)
//   (camera journeys: each settled beat is saved with its stop, and attach cuts to the saved beat; the bar fills the
//   current stop's segment by the beats played)
//   (left: course-play.mjs stopsLeft, what the badge still needs: those stops are drawn unfinished)
//   mountLiveDeck({ ..., deck: tour, onStep: course.onStep }).then(course.attach)   // attach cuts to the saved stop
//   onSave(index, { leave, cam })   // courseSaver({ call: learnApi.player.step, itemId, tour, stepIds })
//   <CourseBar bar={course.bar} type={script.type} onGo={course.go} onClose={course.close} />
import { useCallback, useMemo, useRef, useState } from 'react'
import { canGo, canReturn, courseBarModel, startState, visit } from '../../../api/common/learn/course-bar.mjs'

const ALWAYS_MET = () => true
const NO_START = Object.freeze({})
const seedOf = (tour, start) => `${tour?.steps?.length || 0}|${start?.at || ''}|${start?.atStep || ''}|${(start?.seen || []).length}|${start?.cam ? JSON.stringify(start.cam.viewbox || null) : ''}|${start?.beat || ''}`

export default function useCourseBar({ tour, eras, title, start = NO_START, isMet = ALWAYS_MET, progress = null, left = null, onSave = null, onClose = null, minutes = null, grouped = false }) {
  const [state, setState] = useState(() => startState(tour, start))
  const live = useRef(state)
  live.current = state
  // where the camera is in the current stop's beats (camera journeys): { beat, beats, id }
  const [beatOn, setBeatOn] = useState({ beat: 0, beats: 1, id: null })
  const beatRef = useRef(beatOn)
  beatRef.current = beatOn
  const presenter = useRef(null)
  // the camera a resume put back: the stop's settle saves it again (not the stop's own framing) until the learner moves
  const resumed = useRef(null)
  const hooks = useRef({})
  hooks.current = { onSave, onClose, isMet, tour }
  // The page usually loads the course (tour and saved place) after its first render. Until the presenter is attached,
  // a tour or saved place that arrives later re-seeds the start, so attach still cuts to where the learner left off.
  const seeded = useRef(seedOf(tour, start))
  const seed = seedOf(tour, start)
  if (seeded.current !== seed && !presenter.current) {
    seeded.current = seed
    const fresh = startState(tour, start)
    live.current = fresh
    setState(fresh)
  }

  /** The presenter's onStep: the bar lights the target at once; a settled stop is visited and saved. */
  const onStep = useCallback(({ index, flying, beat = 0, beats = 1, beatId = null, rest = 0 }) => {
    const now = hooks.current.tour
    if (!now?.steps?.[index]) return
    // rest: the stop's rest beat (its board on screen from there on: the keyboard answer row waits for it)
    const on = { beat, beats, id: beatId, rest }
    beatRef.current = on
    setBeatOn((had) => (had.beat === beat && had.beats === beats && had.id === beatId && had.rest === rest ? had : on))
    if (flying) {
      setState((had) => (had.index === index ? had : { ...had, index }))
      return
    }
    setState((had) => visit(had, index, now))
    const cam = resumed.current?.index === index ? resumed.current.cam : null
    if (!cam) resumed.current = null
    // the beat the camera rests on is the saver's to read (courseSaver beatOf): saved with the stop
    Promise.resolve(hooks.current.onSave?.(index, cam ? { cam } : undefined)).catch(() => {})
  }, [])

  /**
   * The mounted presenter: kept for the moves, and cut straight to where the learner left off: the stop, then the
   * camera they left at while exploring (no flight: a cut, as reduced motion wants).
   */
  const attach = useCallback((controller) => {
    presenter.current = controller
    if (!controller) return controller
    const cam = live.current.cam
    resumed.current = cam?.viewbox ? { index: live.current.index, cam: { viewbox: cam.viewbox } } : null
    // on the very beat they left on (camera journeys); a beat this version no longer has lands on the stop's rest
    Promise.resolve(controller.goTo(live.current.index, { instant: true, beat: live.current.beat || 'rest' }))
      .then(() => { if (cam?.viewbox && presenter.current === controller && controller.index?.() === live.current.index) return controller.look?.(cam.viewbox) })
      .catch(() => {})
    return controller
  }, [])

  /** An explore pause (learn mode): the place is saved with the camera where the learner is looking. */
  const explore = useCallback((viewbox = null) => {
    const box = viewbox || presenter.current?.view?.() || null
    if (!box) return Promise.resolve(null)
    return Promise.resolve(hooks.current.onSave?.(live.current.index, { cam: { viewbox: box } })).catch(() => null)
  }, [])

  /** A segment clicked: only a reached stop, never past an unmet gate. → whether it moved. */
  const go = useCallback((i) => {
    if (!canGo(hooks.current.tour, { ...live.current, isMet: hooks.current.isMet }, i) || !presenter.current) return false
    presenter.current.goTo(i)
    return true
  }, [])

  /** Back to the question (after a Review): a stop already reached, never held by the bar's gate. → whether it moved. */
  const back = useCallback((i) => {
    if (!canReturn(hooks.current.tour, live.current, i) || !presenter.current) return false
    presenter.current.goTo(i)
    return true
  }, [])

  /**
   * Close: the place is saved (the server keeps the stop, and the camera when the learner is away from the stop's own
   * framing), then the page leaves, even if saving failed.
   */
  const close = useCallback(async () => {
    const box = presenter.current?.view?.() || null
    try { await hooks.current.onSave?.(live.current.index, { leave: true, ...(box && { cam: { viewbox: box } }) }) } catch { /* the last settled move was saved */ }
    hooks.current.onClose?.()
  }, [])

  const bar = useMemo(() => courseBarModel({ beat: beatOn.beat, beats: beatOn.beats, minutes, grouped, title, eras, tour, index: state.index, reached: state.reached, visited: state.visited, isMet, progress, left }),
    [title, eras, tour, state, isMet, progress, left, beatOn, minutes, grouped])

  // beatNow: where the camera is in the current stop's beats right now (read by the saver as a move settles)
  const beatNow = useCallback(() => beatRef.current, [])
  return { bar, onStep, attach, go, back, close, explore, index: state.index, reached: state.reached, beat: beatOn, beatNow }
}
