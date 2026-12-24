import { useEffect, useRef } from 'react'

/**
 * Runs `then(value)` once a draw with a new `value` has reached the page, as useEffect(…, [value]) would.
 *
 * For a value worked out while drawing from something that moves by itself (the clock, the browser's storage). When state
 * is set to what it already was, React draws the part once and drops that draw, but keeps the draw's dependencies: an
 * effect whose dependency first changed there counts as run and never is. The guest's save card was lost that way on
 * 4 of 23 pages (TEST, 2026-12-24). What was last run for is kept here, by the effect itself.
 */
export default function useOnceDrawn(value, then) {
  const last = useRef(undefined)
  useEffect(() => {
    if (Object.is(last.current, value)) return
    last.current = value
    then(value)
  })
}
