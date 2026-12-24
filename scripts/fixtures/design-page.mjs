import { FAMILIES } from '../../web/app/imports/api/common/design/fonts/catalog.mjs'
/** The fonts a slate with the design studio offers. */
export const DESIGN_FONTS_HERE = FAMILIES.map(({ name }) => name)
// A wedding invitation as it is stored on a slate, with a story and a photo beside it: what the design tests read.
const node = (options) => ({ options: { opacity: 1, borderWidth: 0, ...options } })
const words = (id, page, text, box, more = {}) => node({ id, text, pageId: page, groupId: `${page}-group`, xPos: box[0], yPos: box[1], width: box[2], height: box[3], backgroundColor: 'transparent', foregroundColor: '#3b1f14', fontFamily: 'Lora', fontSize: 14, fontWeight: 400, textXAlign: 'middle', textYAlign: 'middle', ...more })
export const birdSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><path d="M10 60 Q50 0 90 60 Z" fill="var(--main, #c8372d)"/><path d="M30 60 L50 30 L70 60 Z" fill="var(--main-dark, #8f2219)"/></svg>'
export const drawing = (id, page, box, title, more = {}) => node({ id, text: '', pageId: page, groupId: `${page}-group`, xPos: box[0], yPos: box[1], width: box[2], height: box[3], backgroundColor: 'transparent', foregroundColor: '#000000', sbRole: 'art', partName: title, svgContent: birdSvg, artwork: { svg: birdSvg, fit: 'meet', align: 'xMidYMid', title, tokens: { main: '#c8372d', 'main-dark': '#8f2219' } }, ...more })

/** The front of an invitation, 5 x 7 inches at 100, 100. real: false gives a page drawn before pages were notes. */
export function invitation({ id = 'inv', x = 100, y = 100, real = true, name = 'Invitation', set = undefined, first = false, index = 0 } = {}) {
  const nodes = [
    node({ id, text: '', sbRole: 'background', groupId: `${id}-group`, xPos: x, yPos: y, width: 480, height: 672, backgroundColor: '#f7efe2', foregroundColor: '#3b1f14', page: { v: 1, unit: 'in', w: 5, h: 7, dpi: 300, bleed: 0.125, margin: 0.25, safe: null }, pageName: name, pageIndex: index, ...(set && { pageSet: set }), ...(first && { set: { v: 1 } }) }),
    drawing(`${id}-bird`, id, [x + 160, y + 60, 160, 128], 'A red bird among apples'),
    words(`${id}-names`, id, 'Wren & Otis', [x + 48, y + 230, 384, 80], { fontSize: 44, fontWeight: 700 }),
    words(`${id}-line`, id, 'are getting married', [x + 90, y + 320, 300, 30], { fontSize: 18 }),
    words(`${id}-date`, id, 'Saturday, June 12 at 2 pm', [x + 90, y + 400, 300, 30]),
    words(`${id}-place`, id, 'in the orchard', [x + 76, y + 440, 300, 30]),
    words(`${id}-rsvp`, id, 'Reply by May 1 to wren@example.com', [x + 90, y + 600, 300, 30], { fontSize: 11 }),
  ]
  if (!real) for (const { options } of nodes) for (const key of ['page', 'pageName', 'pageIndex', 'pageSet', 'pageId', 'partName']) delete options[key]
  return nodes
}
/** Two more pages of the same set: the details, and the back with a map. */
export const back = () => [
  node({ id: 'det', text: '', sbRole: 'background', groupId: 'det-group', xPos: 100, yPos: 1700, width: 480, height: 672, backgroundColor: '#f7efe2', foregroundColor: '#3b1f14', page: { v: 1, unit: 'in', w: 5, h: 7, dpi: 300, bleed: 0.125, margin: 0.25 }, pageName: 'Details', pageIndex: 1, pageSet: 'inv' }),
  words('det-words', 'det', 'Dinner and dancing after', [180, 2000, 300, 40]),
  node({ id: 'bak', text: '', sbRole: 'background', groupId: 'bak-group', xPos: 100, yPos: 900, width: 480, height: 672, backgroundColor: '#f7efe2', foregroundColor: '#3b1f14', page: { v: 1, unit: 'in', w: 5, h: 7, dpi: 300, bleed: 0.125, margin: 0.25 }, pageName: 'Back', pageIndex: 2, pageSet: 'inv' }),
  drawing('bak-map', 'bak', [180, 1000, 300, 300], 'A map of the lane'),
]
/** An Instagram story with a photo. */
export function story({ id = 'sto', x = 800, y = 100, set = undefined } = {}) {
  return [
    node({ id, text: '', sbRole: 'background', groupId: `${id}-group`, xPos: x, yPos: y, width: 1080, height: 1920, backgroundColor: '#12343b', foregroundColor: '#ffffff', page: { v: 1, unit: 'px', w: 1080, h: 1920, dpi: 72, bleed: 0, margin: 60, safe: null }, pageName: 'Story', pageIndex: 0, ...(set && { pageSet: set }) }),
    node({ id: `${id}-photo`, text: '', pageId: id, groupId: `${id}-group`, slot: 'picture', partName: 'photo', xPos: x + 90, yPos: y + 200, width: 900, height: 900, backgroundColor: 'transparent', image: 'https://example.com/dog.jpg', imageOrigWidth: 1600, imageOrigHeight: 1200, imageCrop: { x: 0.125, y: 0, w: 0.75, h: 1 } }),
    words(`${id}-title`, id, 'Open day', [x + 90, y + 1200, 900, 200], { fontSize: 140, foregroundColor: '#ffffff', fontFamily: 'Anton' }),
    words(`${id}-when`, id, 'Sunday, May 9 from noon', [x + 90, y + 1430, 900, 90], { fontSize: 48, foregroundColor: '#f4a3b4' }),
  ]
}
/** Two notes of a board, that are no page at all. */
export const board = () => [
  node({ id: 'n1', text: 'Went well', xPos: 2400, yPos: 100, width: 200, height: 120, backgroundColor: '#ffe45c', foregroundColor: '#000000', fontSize: 16 }),
  node({ id: 'n2', text: 'To improve', xPos: 2650, yPos: 110, width: 200, height: 120, backgroundColor: '#ffe45c', foregroundColor: '#000000', fontSize: 16 }),
]
