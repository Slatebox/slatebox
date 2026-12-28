// Whether two copies of one slate (presentationDeck.mjs playerSlateCopy) show the same: the slate as it is stored, and as the
// page that publishes it sent it. They differ when that page has a change that is not saved, or was opened before someone
// else's. The page's own export names what a stored note leaves to the canvas (a color never chosen, a font size): that is no
// difference. The values are the ones the canvas fills in (slateboxjs core/Slate.ts, Node.ts; same-copy.test.mjs holds them to
// it). One that is missing here can only make two copies differ, and the slate's drawing is published then. Pure.
import { isDeepStrictEqual } from 'node:util'

const NOTE = {
  rotate: { rotationAngle: 0 }, fontSize: 14, fontFamily: 'Arial, sans-serif', textXAlign: 'center', textYAlign: 'middle',
  textOffset: { x: 0, y: 0 }, textOpacity: 1, backgroundColor: '#f0f0f0', borderColor: '#cccccc', borderWidth: 1, isLocked: false,
}
const ARTWORK = { ...NOTE, backgroundColor: 'none', borderWidth: 0 }
const LINE = {
  lineColor: '#666666', lineWidth: 3, lineType: 'bezier', lineCurviness: 0.1, lineCurveType: 'cubic', lineDash: 'solid', lineEffect: '', lineOpacity: 1,
  isStraightLine: false, showChildArrow: true, showParentArrow: false,
}
const BACKGROUND = { backgroundColor: '#ffffff', backgroundColorAsGradient: false }
// The parts of a background's gradient are drawn only while it is one (slateboxjs containerBackground.ts, solid-stage.ts). An open
// slate names them always (slateBackground.mjs defaultContainerStyle).
const GRADIENT = ['backgroundGradientType', 'backgroundGradientColors', 'backgroundGradientStrategy', 'backgroundGradientAngle', 'backgroundGradientStops']
function backgroundShown(own) {
  const background = { ...BACKGROUND, ...own }
  if (!background.backgroundColorAsGradient) GRADIENT.forEach((part) => delete background[part])
  return background
}

// (styleStep: whose a style's note is, for a deck that does not show it. A page that has no slate's original can't tell it)
function noteShown({ options: { styleStep: _whose, ...options }, relationships }) {
  const color = options.fontColor ?? options.foregroundColor ?? '#000000' // (the canvas draws the first)
  const shape = options.shape ?? options.shapeHint ?? 'rectangle' // (as here; its export has the one it draws under both names: core/compat.ts)
  return {
    ...(options.svgContent ? ARTWORK : NOTE), ...options, shape, shapeHint: shape, foregroundColor: color, fontColor: color,
    lines: (relationships?.associations ?? []).map((line) => ({ ...LINE, parentId: options.id, ...line })),
  }
}
const shown = (copy) => {
  const { options, nodes } = JSON.parse(copy)
  return { background: backgroundShown(options.containerStyle), space3d: options.space3d ?? {}, notes: nodes.map(noteShown) }
}
/** Both are JSON strings, or null for one that could not be made. */
export const sameCopy = (stored, sent) => Boolean(stored && sent) && (stored === sent || isDeepStrictEqual(shown(stored), shown(sent)))
