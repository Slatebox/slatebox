// Where the focus goes in the keyboard's answer row (CheckKeys.jsx, Round2Keys.jsx): its buttons are drawn anew when a
// chip is picked up or put down, so each step names the button that has the focus next. Named in a state, not in a ref:
// a ref can be read by the effect of a drawing before (the class's counts coming in as Enter is pressed), while the
// button it names is not there yet, and the focus is lost with the button it was on.
import React from 'react'

/**
 * shown: what the row asks (its question or board). When that changes by itself and takes the focused button with it, the
 * first of the new ones has the focus.
 * → { buttons, focusAt(index), row }: buttons is the ref the buttons go in, by index; row goes on the row's own element.
 */
export function useRowFocus(shown) {
  const buttons = React.useRef([])
  const inside = React.useRef(false)
  const before = React.useRef(shown)
  const [next, setNext] = React.useState(null)
  const focusAt = React.useCallback((index) => setNext({ index }), [])
  const row = React.useMemo(() => ({ onFocus: () => { inside.current = true }, onBlur: () => { inside.current = false } }), [])
  React.useEffect(() => { if (next) buttons.current[next.index]?.focus() }, [next])
  React.useEffect(() => {
    if (before.current === shown) return
    before.current = shown
    // (never taken from somewhere else on the page)
    if (inside.current && (!document.activeElement || document.activeElement === document.body)) focusAt(0)
  }, [shown, focusAt])
  return { buttons, focusAt, row }
}
