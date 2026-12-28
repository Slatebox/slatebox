// The Export dialog's few options (PNG size, PDF pages and paper), remembered in this browser between
// visits, so the person who always wants 4x or A4 sets it once. Pure (the storage is handed in), so a
// test drives it; anything unreadable or unknown falls back to the defaults.
import { LARGE_PAPERS, PAPERS } from '../../../api/common/export-layout.mjs'

export const EXPORT_OPTIONS_KEY = 'sb.export.options'
export const PNG_SCALES = Object.freeze([1, 2, 4])
export const PDF_LAYOUTS = Object.freeze(['fit', 'tiled'])
export const PDF_PAPERS = Object.freeze([...Object.keys(PAPERS), ...Object.keys(LARGE_PAPERS)])

/** The options to start with: what was saved here, else 2x, one page, and the paper given (the locale's). */
export function readExportOptions(storage, paper = 'letter') {
  const base = { pngScale: 2, layout: 'fit', paper: PDF_PAPERS.includes(paper) ? paper : 'letter' }
  let saved = null
  try {
    saved = JSON.parse(storage?.getItem?.(EXPORT_OPTIONS_KEY) || 'null')
  } catch {
    saved = null
  }
  if (!saved || typeof saved !== 'object') return base
  return {
    pngScale: PNG_SCALES.includes(saved.pngScale) ? saved.pngScale : base.pngScale,
    layout: PDF_LAYOUTS.includes(saved.layout) ? saved.layout : base.layout,
    paper: PDF_PAPERS.includes(saved.paper) ? saved.paper : base.paper,
  }
}

/** Keep the options for next time (only the three known ones; a full or blocked storage is no error). */
export function writeExportOptions(storage, { pngScale, layout, paper } = {}) {
  try {
    storage?.setItem?.(EXPORT_OPTIONS_KEY, JSON.stringify({ pngScale, layout, paper }))
  } catch {
    // private mode or a full storage: the options hold for this visit only
  }
}
