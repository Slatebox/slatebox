// slates.saveToCanva: Save to > Canva for any slate (Agent places, export.saveTo: the canva card's
// entries in enterprise/common/gallery.mjs), on the paths every slate has, whether infographics are on
// or not. Through the person's own Canva connection (Integrations; free everywhere):
//   design:  a PowerPoint file Canva imports as a design: an infographic's editable file; else the
//            slate's presentation (one slide per step) when it has one; else the slate's notes, each a
//            real shape with its words, and its lines (curved, elbow or straight, with their
//            arrowheads, labels and colors) on the paths the canvas draws them.
//   graphic: a picture of the slate (SVG) in the person's Canva uploads.
// Once Canva answers, the design's link is noted back on the slate: one linked note beside it.
// Only the person, from their own click in Slatebox, after its card showed what is sent, what it uses
// and where it lands (the place card in the app): it writes into their Canva, which an agent with
// access to the slate never does on its own (places.run answers runs_in_app for it). The Canva call is
// enterprise/server/canva-handoff.mjs, on Canva's Connect API with the person's own sign-in.
import { notePos } from 'slateboxjs/operations'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { slateForFile } from './slate-view.mjs'
import { canvasEdit } from './slate-operations.mjs'
import { exportProblem, makeSlateFile, runExport } from './slate-export.mjs'
import { makeDeckFile, playedDeckOf } from './presentations.mjs'
import { slateViewModel } from '../mcp/slate-view.mjs'
import { ExportError, MAX_FILE_BYTES } from '../common/slate-export.mjs'
import { withLines } from '../common/slate-export-svg.mjs'
import { CANVA_TARGETS } from '../../imports/api/common/infographics/contract.mjs'
import { exportFileName } from '../../imports/api/common/export-layout.mjs'
import { recordView as recordOf } from '../../imports/api/common/infographics/model.mjs'
import { buildInfographicPptx, exportInfographicFile, InfographicExportError } from '../infographics/export.mjs'
import { infographicDrawing } from './infographics/export.mjs'
import { INFOGRAPHIC_PPTX_MIME } from '../../imports/api/common/infographics/pptx-native.mjs'
import { sendFileToCanva } from '../canva/send.mjs'

// The room left around the slate's notes on its one slide, in canvas units.
const SLIDE_MARGIN = 40
const LINK_NOTE_WORDS = 120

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

/** What goes to Canva for a slate: { made, what } (what: 'infographic', 'presentation' or 'slate'). */
export async function canvaFileOf(principal, deps, slate, target, deadline) {
  const drawing = { ...deps, ...infographicDrawing(deps, deadline) }
  if (target === 'graphic') {
    const made = await makeSlateFile(slate, { format: 'svg', deadline })
    return { made, what: recordOf(slate) ? 'infographic' : 'slate' }
  }
  if (recordOf(slate)) return { made: await exportInfographicFile(slate, { format: 'pptx' }, drawing), what: 'infographic' }
  // Its presentation, when it has one with steps (the deck its Present plays); else its notes.
  const row = await playedDeckOf(deps, slate.shareId, principal, slate, { withSteps: true }).catch((error) => {
    if (error?.status === 404) return null
    throw error
  })
  if (row) return { made: await makeDeckFile(principal, deps, slate, row, 'pptx', deadline, { speakerNotes: false }), what: 'presentation' }
  const drawn = slateForFile(slate)
  const notes = notesBox(drawn)
  if (!notes) throw problem(422, 'empty', 'This slate has no notes to send yet.')
  // A line that goes around the notes is on the slide too.
  const frame = withLines(notes, slateViewModel(drawn))
  const built = await buildInfographicPptx(drawn, null, null, { ...drawing, frame })
  // The same 12 MB every other file Slatebox hands out keeps to (pictures in it can add up past it).
  if (built.bytes.length > MAX_FILE_BYTES)
    throw new ExportError(413, 'too_large', 'This slate is larger than 12 MB as a PowerPoint file. Save it to Canva as a graphic instead.', { bytes: built.bytes.length, maxBytes: MAX_FILE_BYTES })
  return {
    made: { bytes: built.bytes, mimeType: INFOGRAPHIC_PPTX_MIME, fileName: exportFileName(slate.options?.name, slate.shareId, 'pptx'), pages: 1, width: Math.round(frame.width), height: Math.round(frame.height), warnings: built.warnings },
    what: 'slate',
  }
}

export const slatesSaveToCanva = defineAction({
  id: 'slates.saveToCanva',
  title: 'Save slate to Canva',
  description:
    'Save a slate you can edit to your own Canva through your Canva connection, from Save to in Slatebox. format design (the default): Canva imports a PowerPoint file as a design you can edit: an infographic\'s editable file, else the slate\'s presentation (one slide per step) when it has one, else its notes as shapes with their words and the lines between them. format graphic: a picture of the slate (SVG) in your Canva uploads. The design\'s link is noted back on the slate as a linked note. Refused when Canva is not connected (needs_connect) or not set up on this server (not_configured), with the file\'s download address.',
  toolset: 'exports',
  kind: 'write',
  openWorld: true,
  idempotency: 'optional',
  scope: 'slates:write',
  // Only the person, from their own click after its card: it writes into their Canva.
  principals: ['person'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      format: { type: 'string', enum: CANVA_TARGETS, default: 'design', description: 'design: an editable Canva design. graphic: a picture in your Canva uploads.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      format: { type: 'string', enum: CANVA_TARGETS },
      link: { type: 'string', format: 'uri', description: 'The design (or upload) in Canva.' },
      url: { type: 'string', format: 'uri' },
      editUrl: { type: 'string', format: 'uri' },
      name: { type: 'string' },
      what: { type: 'string', enum: ['infographic', 'presentation', 'slate'], description: 'What was sent: an infographic, the slate\'s presentation, or its notes.' },
      nodeId: { type: 'string', description: 'The linked note on the slate.' },
      say: { type: 'string' },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['format', 'what', 'warnings'],
  },
  audit: { action: 'export.download', target: slateTarget, details: (input) => ({ format: input?.format === 'graphic' ? 'canva graphic' : 'canva design' }) },
  load: loadSlate(true),

  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    const format = input.format ?? 'design'
    let file
    try {
      file = await runExport(principal, deps, (deadline) => canvaFileOf(principal, deps, slate, format, deadline), {
        // (else it may be a presentation of many steps, found only on the way)
        slate: format === 'graphic' || recordOf(slate) ? slate : null,
      })
    } catch (error) {
      if (error instanceof InfographicExportError) throw problem(error.status, error.code, error.message)
      throw exportProblem(error)
    }
    const { made, what } = file
    const title = String(recordOf(slate)?.content?.title || slate.options?.name || 'Slate').slice(0, 200)
    let sent
    try {
      sent = await sendFileToCanva({ principal, slate, made, target: format, title, what, deps })
    } catch (error) {
      if (error?.status && error?.code) throw problem(error.status, error.code, error.message, error.extra)
      throw error
    }
    if (sent.needsConnect) {
      const details = { details: { download: sent.download } }
      if (sent.reason === 'not_configured') throw problem(409, 'not_configured', 'Canva isn\'t set up on this server yet. Download the file and drop it into Canva instead.', details)
      if (sent.reason === 'needs_sign_in') throw problem(409, 'needs_connect', 'Canva needs you to connect again on the Integrations page, or download the file and drop it into Canva.', details)
      throw problem(409, 'needs_connect', 'Connect Canva on the Integrations page first, or download the file and drop it into Canva.', details)
    }
    const link = sent.editUrl || sent.url || null
    // The way back from the slate: one linked note beside its notes, naming what was made.
    let nodeId = null
    if (link) {
      const words = `${format === 'graphic' ? 'Canva graphic' : 'Canva design'}: ${String(sent.name || title).slice(0, LINK_NOTE_WORDS)}`
      const noted = await canvasEdit(principal, {
        shareId: slate.shareId,
        plan: { message: 'Saved to Canva.', operations: [{ kind: 'add_nodes', count: 1, shape: 'roundedrectangle', text: words, style: { link } }] },
        userMessage: 'Save to Canva',
        // Adding a note never conflicts, so it is made on the revision as read.
        expectedRevision: slate.revision ?? 0,
      }, { ...ctx, mode: 'save' }).catch(() => null)
      nodeId = noted?.body?.report?.created?.[0] ?? null
    }
    return {
      format,
      what,
      ...(link && { link, url: sent.url || link }),
      ...(sent.editUrl && { editUrl: sent.editUrl }),
      ...(sent.name && { name: sent.name }),
      ...(nodeId && { nodeId }),
      say: format === 'graphic' ? 'Saved to your Canva uploads as a graphic.' : 'Saved to Canva as a design you can edit.',
      warnings: made.warnings || [],
    }
  },
})

export default [slatesSaveToCanva]
