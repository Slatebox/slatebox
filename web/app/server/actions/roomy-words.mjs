// Words that stand at the left, right, top or bottom of a box an agent draws keep room to its edge. The canvas sets them
// 5 from it whatever their size, which reads as a mistake (12 of the first 14 slates coding agents made for us,
// 2026-12-28). The words are moved in by the plan itself (textOffset), so an open canvas, the stored slate and an undo
// have the same. The canvas breaks words into lines 14 narrower than their box, 5 of it on the side they stand at: moved
// 7 further in, the longest line still ends inside the box, also when the words are changed later. A box only: a heading
// without one stays on its line. What an agent placed itself (textOffset) is its own. Pure: the plan is never changed in
// place. scripts/roomy-words.test.mjs
const IN = 7
const SIDES = { left: 1, right: -1, top: 1, bottom: -1 }
const seen = (paint) => paint !== undefined && paint !== null && !/^(none|transparent|)$/i.test(String(paint))
const boxed = (style) => style.opacity !== 0 && (seen(style.backgroundColor) || Boolean(style.fillGradient) || (Number(style.borderWidth ?? 0) > 0 && style.borderOpacity !== 0))
const plain = (shape) => shape === undefined || /^(rounded)?rectangle$/i.test(String(shape))

function roomy(op) {
  if (op?.kind !== 'add_nodes' || !String(op.text ?? '').trim() || !plain(op.shape) || op.preset || op.media || op.photo || op.ink) return op
  const { style } = op
  if (!style || typeof style !== 'object' || style.textOffset !== undefined || !boxed(style)) return op
  const letter = Number(style.fontSize) > 0 ? Number(style.fontSize) : 14
  // (a low box has its words at its top and its foot at once)
  const x = SIDES[style.textXAlign] && !(op.width < 80) ? IN * SIDES[style.textXAlign] : 0
  const y = SIDES[style.textYAlign] && !(op.height < letter * 1.5 + 4 * IN) ? IN * SIDES[style.textYAlign] : 0
  return x || y ? { ...op, style: { ...style, textOffset: { x, y } } } : op
}

/** A canvas plan with room between the words of the boxes it adds and the edge they stand at. */
export function roomyPlan(plan) {
  if (!Array.isArray(plan?.operations)) return plan
  const operations = plan.operations.map(roomy)
  return operations.some((op, i) => op !== plan.operations[i]) ? { ...plan, operations } : plan
}
