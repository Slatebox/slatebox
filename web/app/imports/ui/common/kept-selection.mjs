/**
 * The notes selected on the canvas, through a time when its person could not edit: what was selected is let go of then, and
 * the slate is drawn anew when they can again. engine: the engine slate (getSelectedNodes, selectNodes, getNode).
 *   take(engine)  remembers what is selected now, if anything is
 *   back(engine)  selects it again, as far as it is still there and nothing else was chosen meanwhile
 */
export function keptSelection() {
  let ids = []
  const chosen = (engine) => engine?.getSelectedNodes?.() ?? []
  return {
    take(engine) {
      const now = chosen(engine).map((node) => node.options?.id).filter(Boolean)
      if (now.length) ids = now
    },
    back(engine) {
      const nodes = chosen(engine).length ? [] : ids.map((id) => engine?.getNode?.(id)).filter(Boolean)
      ids = []
      if (nodes.length) engine.selectNodes?.(nodes, false)
    },
  }
}
