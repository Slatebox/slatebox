// The course bar bound to the presenter (a hook; .jsx so plain node tests load it, as usePlaceItems.jsx). The
// presenter (livePresenter.mjs, learn mode) reports each move through its onStep callback; the bar reflects it (lit
// segment, breadcrumb, palette) and, once the camera settles, the stop is visited and saved. A click on a reached segment drives the presenter there; Close saves the place, then leaves.
//
//   const course = useCourseBar({ tour, eras, title, start: { at, seen }, isMet, percent, onSave, onClose })
//   mountLiveDeck({ ..., deck: tour, onStep: course.onStep }).then(course.attach)   // attach cuts to the saved stop
//   <CourseBar bar={course.bar} type={script.type} onGo={course.go} onClose={course.close} />
import { useCallback, useMemo, useRef, useState } from 'react'
import { canGo, courseBarModel, startState, visit } from '../../../api/common/learn/course-bar.mjs'

const ALWAYS_MET = () => true
const NO_START = Object.freeze({})
const seedOf = (tour, start) => `${tour?.steps?.length || 0}|${start?.at || ''}|${(start?.seen || []).length}`

export default function useCourseBar({ tour, eras, title, start = NO_START, isMet = ALWAYS_MET, percent = null, onSave = null, onClose = null }) {
  const [state, setState] = useState(() => startState(tour, start))
  const live = useRef(state)
  live.current = state
  const presenter = useRef(null)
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
  const onStep = useCallback(({ index, flying }) => {
    const now = hooks.current.tour
    if (!now?.steps?.[index]) return
    if (flying) {
      setState((had) => (had.index === index ? had : { ...had, index }))
      return
    }
    setState((had) => visit(had, index, now))
    Promise.resolve(hooks.current.onSave?.(index)).catch(() => {})
  }, [])

  /** The mounted presenter: kept for the moves, and cut straight to where the learner left off. */
  const attach = useCallback((controller) => {
    presenter.current = controller
    if (controller) controller.goTo(live.current.index, { instant: true })
    return controller
  }, [])

  /** A segment clicked: only a reached stop, never past an unmet gate. → whether it moved. */
  const go = useCallback((i) => {
    if (!canGo(hooks.current.tour, { ...live.current, isMet: hooks.current.isMet }, i) || !presenter.current) return false
    presenter.current.goTo(i)
    return true
  }, [])

  /** Close: the place is saved (the server keeps the stop), then the page leaves, even if saving failed. */
  const close = useCallback(async () => {
    try { await hooks.current.onSave?.(live.current.index, { leave: true }) } catch { /* the last settled move was saved */ }
    hooks.current.onClose?.()
  }, [])

  const bar = useMemo(() => courseBarModel({ title, eras, tour, index: state.index, reached: state.reached, visited: state.visited, isMet, percent }),
    [title, eras, tour, state, isMet, percent])

  return { bar, onStep, attach, go, close, index: state.index, reached: state.reached }
}
