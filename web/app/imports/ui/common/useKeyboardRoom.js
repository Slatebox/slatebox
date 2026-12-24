// A phone's keyboard lies over the page (iOS, and Android by default): what stands at the foot of the screen is under it.
// While someone types in `ref` (moved by its own style's `bottom`), how far that has to move up to stand on the keyboard, and how tall it may be.
import React from 'react'

/** win: the window; foot: where the element ends when it is not moved; top: what stays free above it. → { lift, room } or null: no keyboard over it. */
export function keyboardRoom(win, foot, top = 84) {
  const view = win?.visualViewport
  if (!view || win.innerHeight - view.height < 120) return null // (a toolbar coming or going is no keyboard)
  const lift = Math.round(foot - (view.offsetTop + view.height))
  return lift > 0 ? { lift, room: Math.max(220, Math.round(view.height - top)) } : null
}

export default function useKeyboardRoom(ref, on) {
  const [at, setAt] = React.useState(null)
  React.useEffect(() => {
    const view = on ? window.visualViewport : null
    if (!view) return undefined
    const follow = () => {
      const el = ref.current, typing = el?.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName)
      const next = typing ? keyboardRoom(window, el.getBoundingClientRect().bottom + (parseFloat(el.style.bottom) || 0)) : null
      setAt((was) => (next?.lift === was?.lift && next?.room === was?.room ? was : next))
    }
    const later = () => setTimeout(follow, 50) // (the focus has moved on by then)
    view.addEventListener('resize', follow)
    view.addEventListener('scroll', follow)
    document.addEventListener('focusin', later)
    document.addEventListener('focusout', later)
    return () => {
      view.removeEventListener('resize', follow)
      view.removeEventListener('scroll', follow)
      document.removeEventListener('focusin', later)
      document.removeEventListener('focusout', later)
      setAt(null)
    }
  }, [ref, on])
  return at
}
