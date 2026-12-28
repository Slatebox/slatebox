// The slate's own background while a change to it waits for Keep: painted on the canvas as it will be, and as it was for "Before".
// The slate itself is not touched (nothing of it is saved, sent or undone): only the paint on its element is another one.
const shown = new WeakMap() // engine → { background, color: the element's own color before }

/** The background the canvas shows: the waiting one while it is on show, else the slate's. The canvas's own colors follow it (useCanvasTheme.js). */
export const shownGround = (engine) => (engine && shown.get(engine)?.background) ?? engine?.options?.containerStyle

/** Paint `background` (a containerStyle) on the engine's element, or the slate's own again with null. */
export function paintGround(engine, background) {
  if (!engine?.element || typeof engine.applyContainerStyle !== 'function') return
  const was = shown.get(engine)
  if (!background && !was) return
  if (background) shown.set(engine, { background, color: was ? was.color : engine.element.style.backgroundColor })
  else shown.delete(engine)
  const now = background ?? engine.options?.containerStyle ?? {}
  // the engine's own painter, with this background in place of the slate's; a picture that comes later paints again, if it is still on show
  const paint = () => {
    if ((shown.get(engine)?.background ?? null) !== (background ?? null)) return
    engine.applyContainerStyle.call({ options: { containerStyle: now }, element: engine.element, canvas: engine.canvas, applyContainerStyle: paint })
  }
  // (it leaves a color alone that a background does not name)
  if (!now.backgroundColor) engine.element.style.backgroundColor = background ? '' : was.color
  paint()
}
