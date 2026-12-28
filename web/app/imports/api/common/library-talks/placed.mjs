// A 3D presentation's drawing laid somewhere else on the slate, larger or smaller (library-decks/scene.mjs puts one into a deck).
const r1 = (v) => Math.round(v * 10) / 10

const FOOT = 0.03, GAP = 0.09
const around = (list, side, size) => [Math.min(...list.map((b) => b[side])), Math.max(...list.map((b) => b[side] + b[size]))]
/**
 * The phone's screen of a step in 3D whose words stand at its foot: what rises there goes up, where nothing is written. On the slate the
 * words lie under what the step holds, so that a phone without 3D has it over them too (`under`: and under these notes, which it does not hold).
 */
function underneath({ box: [x, , width, height], at: [left] }, words, held) {
  const [top, end] = around(words, 'y', 'height'), y = around(held, 'y', 'height')[1] + width * GAP
  return { box: [x, y + end - top - height * (1 - FOOT), width, height], at: [left, y] }
}

/** A scene laid somewhere else on the slate, larger or smaller: its notes, how high they stand, its frames. */
export function placed(w, { scale = 1, x = 0, y = 0 } = {}) {
  const size = (v) => r1(v * scale), box = ([a, b, c, d]) => [a * scale + x, b * scale + y, c * scale, d * scale]
  for (const op of w.ops) {
    if (op.kind !== 'add_nodes') { op.style.lineWidth = size(op.style.lineWidth); continue }
    ;[op.x, op.y, op.width, op.height] = box([op.x, op.y, op.width, op.height]).map(r1)
    const { solid, ...style } = op.style
    op.style = { ...style, fontSize: size(style.fontSize), borderWidth: size(style.borderWidth), ...(solid && { solid: { ...solid, ...(solid.thickness !== undefined && { thickness: size(solid.thickness) }), ...(solid.base !== undefined && { base: size(solid.base) }) } }) }
  }
  for (const [id, b] of w.boxes) { const [bx, by, width, height] = box([b.x, b.y, b.width, b.height]); w.boxes.set(id, { x: bx, y: by, width, height }) }
  for (const step of w.steps) {
    step.frame = box(step.frame)
    step.phone = { ...step.phone, box: box(step.phone.box), at: box([...step.phone.at, 0, 0]).slice(0, 2) }
    if (step.lift && step.tall === 'b') step.phone = { ...step.phone, ...underneath(step.phone, step.own.map((id) => w.boxes.get(id)), w.ids.filter((id) => [...(step.hold || step.see || ['*']), ...(step.under || [])].some((name) => (name.endsWith('*') ? id.startsWith(name.slice(0, -1)) : name === id))).map((id) => w.boxes.get(id))) }
  }
  return w
}
