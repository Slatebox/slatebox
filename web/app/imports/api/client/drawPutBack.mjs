// What slates.undo or slates.redo put back exactly as it was stored (a run's `putBack`, server/actions/slate-put-back.mjs),
// drawn on an open canvas as it is, in place of that run's plan: a plan holds only values within an agent's limits, so
// its drawing of a very thin note, or of a second line between two notes, is not what was stored.

/** The collaboration packages that draw `putBack`: the notes first, then what needs them drawn. */
export function putBackPackages(putBack) {
  const { notes = [], lines = [], changed = [], relined = [], order = null } = putBack || {}
  const packages = []
  for (const { id, options } of changed) {
    if ('shape' in options) packages.push({ type: 'onNodeShapeChanged', data: { id, shape: options.shape ?? undefined, vectorPath: options.vectorPath ?? undefined, fillRule: options.fillRule ?? undefined, textBox: options.textBox ?? null, shapeRef: options.shapeRef ?? undefined } })
    if ('width' in options) packages.push({ type: 'onNodeResized', data: { id, width: options.width, height: options.height } })
    if ('text' in options) packages.push({ type: 'onNodeTextChanged', data: { id, text: options.text ?? '' } })
  }
  for (const line of lines) packages.push({ type: 'addRelationship', data: { ...line } })
  for (const { id, parentId, changes } of relined) for (const [prop, val] of Object.entries(changes)) packages.push({ type: 'onLinePropertiesChanged', data: { id: parentId, associationId: id, prop, val } })
  if (order && notes.length) packages.push({ type: 'onNodeToFront', data: { id: notes[0].id, order } })
  return { notes: notes.map((options) => ({ type: 'onNodeAdded', data: { nodeOptions: { ...options } } })), then: packages }
}

/** Draws it on this canvas alone (nothing is sent or saved: the server holds it). `as`: see SlateOperationListener. */
export async function drawPutBack({ slate, putBack, as }) {
  const engine = slate.v2 ?? slate
  const { notes, then } = putBackPackages(putBack)
  // One note or line this canvas can't draw stops none of the others, as in a plan (the engine's applySlateOperations).
  const each = (packages) => {
    for (const pkg of packages) try { slate.collab.invoke([pkg]) } catch (error) { console.warn('What came back could not be drawn whole.', pkg.type, error) }
  }
  const draw = async () => {
    each(notes)
    // a line waits for the notes it joins: a new note is drawn a moment after it is made
    await Promise.allSettled(notes.map(({ data }) => engine.nodes?.one?.(data.nodeOptions.id)?.ready))
    each(then)
  }
  if (as === 'own' && typeof engine.ownStep === 'function') return engine.ownStep(draw)
  if (as !== 'own' && typeof engine.othersChange === 'function') return engine.othersChange(draw)
  return draw()
}
