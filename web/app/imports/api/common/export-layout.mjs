// Where a slate goes on paper: the one set of page sums the browser's downloads (Export ▸ PDF, a
// presentation's PDF) and the agents' export (exports.slate, exports.presentation) both use, so a
// person and their agent get the same pages. Pure: no DOM, no renderer, no pdf-lib.
//   Paper: Letter (8.5 × 11 in) or A4, in points (72 to the inch), with a half-inch margin. The Export
//   dialog also offers poster papers (A3 to A1, 18 × 24 and 24 × 36 in): LARGE_PAPERS, drawn in the browser.
//   Fit: the whole slate on one page, as large as the margins allow, centered.
//   Tiled: the slate at true size (96 canvas px to the inch) over as many pages as it needs, in
//   reading order; a slate that would take more than MAX_TILES pages is drawn smaller until it fits.
//   Deck: one 16:9 page per presentation step: where the player's camera comes to rest on it.
// Every export is free, on every plan, and carries no footer or mark of ours.

export const PAPERS = Object.freeze({
  letter: Object.freeze([612, 792]),
  a4: Object.freeze([595.28, 841.89]),
})
export const PAPER_IDS = Object.freeze(Object.keys(PAPERS))
// Posters: the browser's downloads only (the server's drawing is held to a page's worth of pixels, and the
// agents' export_slate names its two papers).
export const LARGE_PAPERS = Object.freeze({
  a3: Object.freeze([841.89, 1190.55]),
  a2: Object.freeze([1190.55, 1683.78]),
  a1: Object.freeze([1683.78, 2383.94]),
  '18x24': Object.freeze([1296, 1728]),
  '24x36': Object.freeze([1728, 2592]),
})
const paperSize = (paper) => PAPERS[paper] || LARGE_PAPERS[paper] || PAPERS.letter
export const LAYOUTS = Object.freeze(['fit', 'tiled'])
export const PNG_SCALES = Object.freeze([1, 2, 4])
export const MARGIN_PT = 36
export const MAX_TILES = 48
// A slide: 13.333 × 7.5 in, the size presentation programs use for 16:9.
export const DECK_PAGE = Object.freeze([960, 540])
export const DECK_ASPECT = DECK_PAGE[0] / DECK_PAGE[1]
// How sharp a page's picture is: dots per inch of paper.
export const PRINT_DPI = 200
const PT_PER_PX = 72 / 96

const finite = (n) => typeof n === 'number' && Number.isFinite(n)
export const validBox = (box) =>
  Boolean(box) && [box.x, box.y, box.width, box.height].every(finite) && box.width > 0 && box.height > 0

/** The page for a paper and orientation ('portrait', 'landscape' or 'auto': the slate's own shape). */
export function pageSize(paper = 'letter', orientation = 'auto', content = null) {
  const [w, h] = paperSize(paper)
  const landscape = orientation === 'landscape' || (orientation === 'auto' && validBox(content) && content.width > content.height)
  return landscape ? [h, w] : [w, h]
}

/** The whole slate on one page: where its picture goes, in points from the page's top left. */
export function fitPage(content, { paper = 'letter', orientation = 'auto', margin = MARGIN_PT } = {}) {
  if (!validBox(content)) throw new RangeError('fitPage needs the slate\'s bounds')
  const [pw, ph] = pageSize(paper, orientation, content)
  const scale = Math.min((pw - 2 * margin) / content.width, (ph - 2 * margin) / content.height)
  const width = content.width * scale
  const height = content.height * scale
  return {
    size: [pw, ph],
    frame: { ...content },
    place: { x: (pw - width) / 2, y: (ph - height) / 2, width, height },
    // canvas px → picture px for a sharp print
    pixelScale: pixelScaleFor(scale),
  }
}

const pixelScaleFor = (ptPerUnit) => (ptPerUnit * PRINT_DPI) / 72

function tileGrid(content, [pw, ph], margin, ptPerUnit) {
  const tileW = (pw - 2 * margin) / ptPerUnit
  const tileH = (ph - 2 * margin) / ptPerUnit
  return { tileW, tileH, cols: Math.max(1, Math.ceil(content.width / tileW - 1e-9)), rows: Math.max(1, Math.ceil(content.height / tileH - 1e-9)) }
}

/**
 * The slate over several pages at true size, left to right, then down. Each page shows one tile of
 * the slate (frame, in canvas units) at the page's top left inside the margin. 'auto' picks the
 * orientation that takes fewer pages (portrait when equal). Past MAX_TILES pages it is drawn smaller.
 */
export function tilePages(content, { paper = 'letter', orientation = 'auto', margin = MARGIN_PT, maxTiles = MAX_TILES } = {}) {
  if (!validBox(content)) throw new RangeError('tilePages needs the slate\'s bounds')
  const [w, h] = paperSize(paper)
  const sizes = orientation === 'portrait' ? [[w, h]] : orientation === 'landscape' ? [[h, w]] : [[w, h], [h, w]]
  let best = null
  for (const size of sizes) {
    let ptPerUnit = PT_PER_PX
    let grid = tileGrid(content, size, margin, ptPerUnit)
    while (grid.cols * grid.rows > maxTiles) {
      ptPerUnit /= 1.25
      grid = tileGrid(content, size, margin, ptPerUnit)
    }
    const count = grid.cols * grid.rows
    if (!best || count < best.count || (count === best.count && ptPerUnit > best.ptPerUnit)) best = { size, grid, ptPerUnit, count }
  }
  const { size, grid, ptPerUnit } = best
  const pages = []
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const frame = { x: content.x + col * grid.tileW, y: content.y + row * grid.tileH, width: grid.tileW, height: grid.tileH }
      pages.push({
        size: [...size],
        frame,
        place: { x: margin, y: margin, width: grid.tileW * ptPerUnit, height: grid.tileH * ptPerUnit },
        pixelScale: pixelScaleFor(ptPerUnit),
        row,
        col,
      })
    }
  }
  return { pages, rows: grid.rows, cols: grid.cols, trueSize: ptPerUnit === PT_PER_PX }
}

/**
 * One deck page: the whole 16:9 page holds a step's settled view, the part of the slate on screen
 * once the player's camera has landed on the step (presentationCamera.settledView, the engine's own
 * camera sums). frame is the screen's rectangle in canvas units; with roll the slate under it is
 * turned by roll degrees about its centre, and bounds is the level box that holds all of it.
 */
export function deckPage(view) {
  const [pw, ph] = DECK_PAGE
  const frame = { x: view.x, y: view.y, width: view.width, height: view.height }
  const roll = finite(view.roll) ? view.roll : 0
  return {
    size: [pw, ph],
    frame,
    roll,
    bounds: roll && validBox(view.bounds) ? { ...view.bounds } : { ...frame },
    place: { x: 0, y: 0, width: pw, height: ph },
    pixelScale: pixelScaleFor(pw / frame.width),
  }
}

/**
 * The pages of a slate's PDF: one fitted page, or tiles. trueSize is false when tiles were asked for
 * but the slate is too large for MAX_TILES pages at true size, so it is drawn smaller (say so).
 */
export function slatePages(content, { layout = 'fit', paper = 'letter', orientation = 'auto' } = {}) {
  if (layout !== 'tiled') return { pages: [fitPage(content, { paper, orientation })], trueSize: true }
  const { pages, trueSize } = tilePages(content, { paper, orientation })
  return { pages, trueSize }
}

/** What a person and their agent are told when tiles could not be true size. */
export const SMALLER_TILES_NOTE = `Too large for ${MAX_TILES} pages at true size: saved smaller.`

/** Two boxes overlap (touching counts), with slack canvas units around the second. */
export const boxesMeet = (a, b, slack = 0) =>
  a.x <= b.x + b.width + slack && a.x + a.width >= b.x - slack && a.y <= b.y + b.height + slack && a.y + a.height >= b.y - slack

/** A download's file name: the slate's name (or "slate"), lower-case words joined by _, then its address. */
export function exportFileName(name, shareId, ext, suffix = '') {
  const base = String(name || 'slate').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase().slice(0, 80) || 'slate'
  const id = String(shareId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
  return `${base}${suffix ? '_' + suffix : ''}${id ? '_' + id : ''}.${ext}`
}
