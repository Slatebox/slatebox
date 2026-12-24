// The part of a slate a link's preview shows, when the slate wears a style: the person's notes, large, with the style's
// decoration behind them (a ring or a sky many times their size would leave the notes as specks). A slate without
// decoration is pictured whole, as it is drawn (null).
import { notePos } from 'slateboxjs/operations'
import { isDecoration } from './presentationBake.mjs'
import { overviewBox, rotatedBounds, WORN_OVERVIEW } from './presentationFraming.mjs'

/** A link preview's shape, wide by high. */
export const PREVIEW_ASPECT = 1200 / 630

/** → { x, y, width, height } on the canvas, or null: `nodes` are the slate's notes ({ options }). */
export function previewFrame(nodes = []) {
  const { box, worn } = overviewBox(nodes.filter((node) => node?.options).map((node) => ({
    box: rotatedBounds({ ...notePos(node.options), width: Number(node.options.width), height: Number(node.options.height) }, Number(node.options.rotate?.rotationAngle) || 0),
    art: isDecoration(node),
  })))
  if (!worn || !box) return null
  const width = Math.max(box.width, box.height * PREVIEW_ASPECT) / WORN_OVERVIEW.fill
  const height = width / PREVIEW_ASPECT
  return { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2, width, height }
}
