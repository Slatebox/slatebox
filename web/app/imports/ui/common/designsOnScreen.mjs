/** The pages of designs on the slate as boxes on the screen { left, top, right, bottom }. engine: slate.v2. */
export function designsOnScreen(engine) {
  if (typeof engine?.worldToClient !== 'function') return []
  return (engine.getAllNodes?.() ?? []).map((node) => node.options).filter((o) => o?.page).map((o) => {
    const x = o.x ?? o.xPos, y = o.y ?? o.yPos, from = engine.worldToClient({ x, y }), to = engine.worldToClient({ x: x + o.width, y: y + o.height })
    return { left: from.x, top: from.y, right: to.x, bottom: to.y }
  })
}
