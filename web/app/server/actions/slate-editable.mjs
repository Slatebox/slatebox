// slates.editablePowerPoint: any slate as a PowerPoint file people keep editing (Export > PowerPoint >
// Editable notes; "a PowerPoint I can edit" in Ask Slatebox). One slide holds the whole slate: each note a
// real shape with its words, its lines and arrowheads on the paths the canvas draws them, its photos
// embedded. An infographic slate is its page. The same file goes to Canva (slate-canva.mjs) and to Google
// Slides as an editable copy (enterprise/server/google). It never needs infographics to be on.
// The person's own click only (principals: person): an agent's export_infographic already makes this file.
import { notePos } from 'slateboxjs/operations'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForFile } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateForFile } from './slate-view.mjs'
import { deliverExport, exportFileOutput, exportProblem, runExport } from './slate-export.mjs'
import { ExportError, MAX_FILE_BYTES } from '../common/slate-export.mjs'
import { readerNotices } from '../common/slate-for-reader.mjs'
import { withLines } from '../common/slate-export-svg.mjs'
import { exportFileName } from '../../imports/api/common/export-layout.mjs'
import { waitingWords } from '../../imports/api/common/waiting-words.mjs'
import { recordView as recordOf } from '../../imports/api/common/infographics/model.mjs'
import { INFOGRAPHIC_PPTX_MIME } from '../../imports/api/common/infographics/pptx-native.mjs'
import { buildInfographicPptx, exportInfographicFile, InfographicExportError, pptxViewOf } from '../infographics/export.mjs'
import { infographicDrawing } from './infographics/export.mjs'

// The room left around the slate's notes on its one slide, in canvas units.
const SLIDE_MARGIN = 40

/** The box around a slate's notes (hidden ones left out), with a margin, or null when it has none. */
export function notesBox(slate, margin = SLIDE_MARGIN) {
  let box = null
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    const o = node?.options
    if (!o || o.hidden === true || o.isHidden === true) continue
    const { x, y } = notePos(o)
    const w = Number(o.width)
    const h = Number(o.height)
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue
    box = box ? { x1: Math.min(box.x1, x), y1: Math.min(box.y1, y), x2: Math.max(box.x2, x + w), y2: Math.max(box.y2, y + h) } : { x1: x, y1: y, x2: x + w, y2: y + h }
  }
  return box ? { x: box.x1 - margin, y: box.y1 - margin, width: box.x2 - box.x1 + 2 * margin, height: box.y2 - box.y1 + 2 * margin } : null
}

/**
 * The slate as one editable slide: { made, what } (what: 'infographic', its page, or 'slate', all its
 * notes). deadline: when the export's time is up (runExport); who: the person it is for. tooLarge: what to say past 12 MB
 * (each caller names its own other way out); empty: for a slate with no notes.
 */
export async function editablePptxOf(slate, deps, { deadline = Infinity, who, tooLarge = 'This slate is larger than 12 MB as a PowerPoint file. Export it as a PDF instead.', empty = 'This slate has no notes to download yet.' } = {}) {
  const drawing = { ...deps, ...infographicDrawing(deps, deadline, who) }
  if (recordOf(slate)) return { made: await exportInfographicFile(slate, { format: 'pptx' }, drawing), what: 'infographic' }
  const drawn = slateForFile(slate)
  const notes = notesBox(drawn)
  if (!notes) throw problem(422, 'empty', empty)
  // A line that goes around the notes is on the slide too.
  const view = await pptxViewOf(drawn)
  const frame = withLines(notes, view)
  const built = await buildInfographicPptx(drawn, null, null, { ...drawing, frame, view }).catch((error) => {
    // Stopped while its pictures were drawn: said as when the finished file is too large.
    throw error?.code === 'too_large' ? new ExportError(413, 'too_large', tooLarge) : error
  })
  // The same 12 MB every other file Slatebox hands out keeps to (pictures in it can add up past it).
  if (built.bytes.length > MAX_FILE_BYTES) throw new ExportError(413, 'too_large', tooLarge, { bytes: built.bytes.length, maxBytes: MAX_FILE_BYTES })
  return {
    made: { bytes: built.bytes, mimeType: INFOGRAPHIC_PPTX_MIME, fileName: exportFileName(slate.options?.name, slate.shareId, 'pptx'), pages: 1, width: Math.round(frame.width), height: Math.round(frame.height), warnings: [...built.warnings, ...waitingWords(drawn.waiting).map((words) => `${words}.`)] },
    what: 'slate',
  }
}

/** An editable file's failure in the words an export answers with. */
export const editableProblem = (error) =>
  error instanceof InfographicExportError ? problem(error.status, error.code, error.message) : exportProblem(error)

export const slatesEditablePowerPoint = defineAction({
  id: 'slates.editablePowerPoint',
  title: 'Editable PowerPoint',
  description:
    'A slate you can open as a PowerPoint file to keep editing: one slide, each note a shape with its words, the lines between them, its photos. Returns a download address good for 15 minutes, and warnings (what the file changes or leaves out).',
  toolset: 'exports',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: exportFileOutput,
  load: loadSlateForFile,
  async handler(principal, _input, { deps, resource: slate, access }) {
    try {
      const { made } = await runExport(principal, deps, (deadline) => editablePptxOf(slate, deps, { deadline, who: principal.userId }))
      return await deliverExport(principal, deps, slate, { ...made, warnings: [...made.warnings, ...readerNotices(slate)] }, 'pptx', access?.cameBy)
    } catch (error) {
      throw editableProblem(error)
    }
  },
})

export default [slatesEditablePowerPoint]
