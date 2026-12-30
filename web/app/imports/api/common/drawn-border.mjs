// How wide a note's border is drawn for the number it stores. The engine draws a named shape in the
// shape's own small box and stretches it to the note, its border with it (slateboxjs
// core/ShapeRegistry.ts evenOutline): on a larger note the same number is a thicker line. A plain
// rectangle shows the inner half of its line (the note's box cuts the rest); a rounded rectangle, a
// circle and an outline of a person's own are drawn at the note's own size. A drawing from another
// tool says how wide its lines are in pixels, so what reads and writes one goes through here.
const OWN_BOX = {
  rectangle: [100, 60, 0.5], ellipse: [100, 60, 1], diamond: [100, 100, 1], hexagon: [100, 86.6, 1], parallelogram: [100, 60, 1],
  trapezium: [100, 60, 1], triangle: [100, 87, 1], star: [100, 100, 1], rarrow: [100, 60, 1],
}

/** The pixels one unit of borderWidth is drawn wide on a note of this shape and size. */
export function borderPixels(shape, width, height) {
  const own = Object.hasOwn(OWN_BOX, shape) ? OWN_BOX[shape] : null
  if (!own || !(width > 0) || !(height > 0)) return 1
  return Math.min(width / own[0], height / own[1]) * own[2]
}

/** The borderWidth to store for a border `pixels` wide (0 to 100, as a note takes it). */
export const borderWidthFor = (pixels, shape, width, height) => Math.min(100, Math.round((pixels / borderPixels(shape, width, height)) * 1000) / 1000)
