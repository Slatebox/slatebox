// The separate things found in a photo, named by where they are ("Left", "Middle", "Right"), as a person would say
// it without knowing what each one is. part, parts: { id, x, y, w, h } as fractions of the picture. Pure.
export function partName(part, parts) {
  const middle = (p) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 })
  const spread = (key) => Math.max(...parts.map((p) => middle(p)[key])) - Math.min(...parts.map((p) => middle(p)[key]))
  const along = spread('x') >= spread('y') ? 'x' : 'y'
  const order = [...parts].sort((a, b) => middle(a)[along] - middle(b)[along] || a.id - b.id)
  const at = order.findIndex((p) => p.id === part.id)
  const [first, last] = along === 'x' ? ['Left', 'Right'] : ['Top', 'Bottom']
  if (at === 0) return first
  if (at === order.length - 1) return last
  return order.length === 3 ? 'Middle' : `${at + 1} of ${order.length}`
}
