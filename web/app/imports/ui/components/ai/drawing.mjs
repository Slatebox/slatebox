// A drawing that came to nothing: the one button that goes on from there. The meter's refusal has its own way (Get Pro, a
// balance, save your work), else the same words are asked again. One place for the slate's card and the runner's notice.
export function drawingWayOn(drawing, payAction) {
  const again = typeof drawing?.retry === 'function' ? { label: 'Try again', run: drawing.retry } : null
  if (!drawing?.refusal) return again
  return payAction(drawing.refusal, { from: 'draft', retry: drawing.retry, reason: drawing.text }) ?? again
}
