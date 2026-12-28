/**
 * The style a slate wears as people chose it: without the mark each write of it leaves for the slate's own record of what
 * styles wrote (options.style.mark: ui/components/presentations/styleRecord.mjs). The mark says nothing of the look, and
 * nothing without that record, so a copy, a sign-off and an undo step go without it.
 */
export function withoutStyleMark(style) {
  if (!style || typeof style !== 'object' || style.mark === undefined) return style
  const { mark: _mark, ...chosen } = style
  return chosen
}
