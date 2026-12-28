const real = (box) => Boolean(box) && [box.left, box.top, box.right, box.bottom].every(Number.isFinite) && box.right > box.left && box.bottom > box.top

/** The canvas as the person sees it: without what the phone's keyboard covers (view: window.visualViewport). */
export function seenCanvas(canvas, view = null) {
  if (!real(canvas)) return null
  const { left, right, top, bottom } = canvas
  if (!view || !(view.height > 0)) return { left, right, top, bottom }
  const from = view.offsetTop || 0
  const seen = { left, right, top: Math.max(top, from), bottom: Math.min(bottom, from + view.height) }
  return real(seen) ? seen : { left, right, top, bottom }
}
