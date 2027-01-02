// export_slate: any slate the caller may read, as a PDF (one fitted page, or tiled at true size, on
// Letter or A4), a PNG (1x, 2x or 4x) or an SVG, the same pages and sizes a person downloads from
// Export in the slate menu. The file is kept for 15 minutes under a download address
// (export-files.mjs); the answer holds the address, never the bytes, so a script or an MCP host
// carries no file through its context. Free on every plan, for every reader; nothing is added to
// the picture. exports.presentation (presentations.mjs) makes a presentation's PDF the same way.
// The same action writes the slate as a diagram file another tool opens (draw.io, Excalidraw,
// Mermaid: imports/api/common/diagram-export), the formats Slatebox imports, so a diagram is never
// locked in. Those are text, written with no renderer: their words also come back in the answer
// (text) when small, for an agent to commit to a repository itself.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForFile } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateForFile, slateForDiagram } from './slate-view.mjs'
import { waitingInText } from '../../imports/api/common/waiting-notes.mjs'
import { audit } from '../audit/recorder.mjs'
import { PICTURE_LIMITS, slatePicture, SVG_LIMITS } from '../common/slate-picture.mjs'
import { EXPORT_BUDGET_MS, ExportError, exportLane, exportSlateFile, exportTurns, FILE_FORMATS, FORMATS, isSmallExport, waitingWarnings } from '../common/slate-export.mjs'
import { EXPORT_FILE_TYPES, ExportRoomError, exportFileUrl } from './export-files.mjs'
import { exportFileName, LAYOUTS, PAPER_IDS, PNG_SCALES } from '../../imports/api/common/export-layout.mjs'
import { DIAGRAM_FORMATS, DiagramExportError, slateToDiagram } from '../../imports/api/common/diagram-export/index.mjs'
import { MermaidError } from '../../imports/api/common/mermaid/index.mjs'
import { guardedMermaid } from '../common/mermaid-guard.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { designSheets } from '../../imports/api/common/design/page-file.mjs'
import { noteAddress } from '../../imports/api/common/design/page-words.mjs'
import { readerNotices } from '../common/slate-for-reader.mjs'
import { unfinishedNotice } from '../common/unfinished-notice.mjs'

export const EXPORT_TOOLSET = 'exports'
// Every format export_slate writes: the pictures, then the diagram files.
export const SLATE_EXPORT_FORMATS = Object.freeze([...FORMATS, ...DIAGRAM_FORMATS])
// A diagram file's words come back in the answer too, up to this many characters (else url only).
export const INLINE_TEXT_MAX = 60000

// What every made file answers with, whatever made it: its name and size, its address and until when, and what it
// leaves out. An action that makes a file of its own takes fileAnswer({ formats, properties }) as its output and
// deliverExport to keep the file, so an agent reads one shape everywhere and never "open the slate to download".
const SIZE = { type: 'integer', minimum: 0, description: 'The file\'s size in bytes.' }
const URL_FIELD = { type: 'string', format: 'uri', description: 'Download the file here (GET, no token): good for 15 minutes while the token that asked still stands and its person may still read the slate. Anyone with the address may download the file until then.' }
const EXPIRES_AT = { type: 'integer', description: 'When the address stops working, ms since the epoch.' }
export const fileAnswer = ({ formats, properties = {}, required = [], warnings = 'What the file leaves out or changes.' }) => ({
  type: 'object',
  properties: {
    shareId: { type: 'string' }, name: { type: 'string' }, format: { type: 'string', enum: [...formats] }, mimeType: { type: 'string' }, fileName: { type: 'string' },
    size: SIZE, url: URL_FIELD, expiresAt: EXPIRES_AT, warnings: { type: 'array', items: { type: 'string' }, description: warnings }, ...properties,
  },
  required: ['shareId', 'format', 'mimeType', 'fileName', 'size', 'url', 'expiresAt', 'warnings', ...required],
})

export const exportFileOutput = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    name: { type: 'string' },
    format: { type: 'string', enum: [...FILE_FORMATS, ...DIAGRAM_FORMATS] },
    mimeType: { type: 'string' },
    fileName: { type: 'string' },
    size: SIZE,
    pages: { type: 'integer', minimum: 1 },
    width: { type: 'number', description: 'A PNG\'s or SVG\'s width in pixels; a PDF\'s first page, or a PowerPoint file\'s slide, in points.' },
    height: { type: 'number' },
    scale: { type: 'number', description: 'png: the scale drawn (a slate too large for the scale asked is drawn at the largest that fits; warnings says so).' },
    url: URL_FIELD,
    expiresAt: EXPIRES_AT,
    warnings: { type: 'array', items: { type: 'string' }, description: 'What the file leaves out or changes (a note\'s picture, notes past the first 1,500, tiles drawn smaller than true size).' },
    text: { type: 'string', description: 'drawio, excalidraw and mermaid: the file\'s text, when it is under 60,000 characters, to save into a repository as it is.' },
    notes: { type: 'integer', minimum: 0, description: 'drawio, excalidraw and mermaid: the notes written.' },
    lines: { type: 'integer', minimum: 0, description: 'drawio, excalidraw and mermaid: the lines written.' },
  },
  required: ['shareId', 'format', 'mimeType', 'fileName', 'size', 'pages', 'url', 'expiresAt', 'warnings'],
}

export const exportProblem = (error) => {
  if (error instanceof DiagramExportError || error instanceof MermaidError) return problem(error.status, error.code, error.message)
  if (error instanceof ExportError) return problem(error.status, error.code, error.message, error.details ? { details: error.details } : {})
  if (error instanceof ExportRoomError) return problem(429, error.code, error.message, { retryAfter: error.retryAfter })
  return error
}

// How many exports one person may make in an hour, counted where the app counts its other
// allowances (apiRateWindows), on every server alike.
export const EXPORTS_PER_HOUR = 60

/**
 * Makes an export for a principal: room for another file, the hour's allowance, one export at a
 * time per person, and the time budget (exportLane); make(deadline) draws the file. slate, pages: what it draws, and its
 * file's pages (a small one does not wait for somebody's long one). Without a slate it counts as long.
 */
export async function runExport(principal, deps, make, { drawn = true, slate = null, pages = 1 } = {}) {
  const userId = principal.userId
  try {
    await deps.exportFiles?.room?.(userId)
    if (deps.exportQuota && userId) {
      const taken = await deps.exportQuota.take(`export:${userId}`, [{ count: EXPORTS_PER_HOUR, seconds: 3600 }])
      if (!taken.allowed) throw problem(429, 'rate_limited', `You can make ${EXPORTS_PER_HOUR} exports an hour. Try again later.`, { retryAfter: taken.retryAfter })
    }
    // A diagram file is text, written at once: it never waits for (or holds) the renderer's lane.
    if (!drawn) return await make(Infinity)
    return await (deps.exportLane ?? exportLane).run(userId ?? principal.tokenId, make, { small: isSmallExport(slate, pages) })
  } catch (error) {
    throw exportProblem(error)
  }
}

/** What a note of the slate opens, read when a file first asks (a PDF's words: common/slate-words.mjs). */
export function addressOf(slate) {
  let notes = null
  return (id) => {
    if (!notes) {
      notes = new Map()
      // (of two notes with one id nobody can tell which one's words these are)
      for (const node of slateForFile(slate).nodes ?? []) { const own = String(node?.options?.id); notes.set(own, notes.has(own) ? undefined : node?.options) }
    }
    return noteAddress(notes.get(String(id)))
  }
}

/** A design's own pages, where its PDF has those (makeSlateFile), or null. */
const sheetsOfDesign = (slate, { format, layout, whole = false }) => (format === 'pdf' && !whole && layout !== 'tiled' && designHere() ? designSheets(slateForFile(slate).nodes) : null)

/** How many pages makeSlateFile's file will have, for runExport: in tiles nobody knows before it is drawn, so as many as there can be. */
export const pagesOfFile = (slate, how) => (how.format === 'pdf' && how.layout === 'tiled' ? Infinity : sheetsOfDesign(slate, how)?.sheets?.length ?? 1)

/**
 * A slate's picture file, for every surface that makes one (export_slate, the Drive save, a Canva graphic, an
 * infographic's preview): drawn from slatePicture, so its drawings and warnings are in all of them alike.
 * options: exportSlateFile's (format, scale, layout, paper, render). whole: somebody asked for a layout or a paper, so a design's PDF is
 * the whole slate; else it is the design's own pages (designSheets). deadline: when its time is up, the reading of the slate included.
 * wide: an SVG may hold the notes of a very large slate, up to our own files' size (never for one that goes where less is taken: Canva, 3 MB).
 */
export async function makeSlateFile(slate, { deadline = Date.now() + EXPORT_BUDGET_MS, whole = false, limits = PICTURE_LIMITS, wide = false, ...options } = {}) {
  // An SVG is written, not painted, so it holds more notes; one that is then too large or takes too long is made as the other files are.
  if (options.format === 'svg' && wide && (slate.nodes?.length ?? 0) > PICTURE_LIMITS.notes) {
    const half = Date.now() + (deadline - Date.now()) / 2
    try { return await makeSlateFile(slate, { ...options, deadline: half, whole, limits: SVG_LIMITS, wide: false }) } catch (error) { if (!['too_large', 'too_slow'].includes(error?.code)) throw error }
  }
  const picture = await slatePicture(slateForFile(slate), limits, { pause: exportTurns({ deadline }) })
  const design = sheetsOfDesign(slate, { ...options, whole })
  const made = await exportSlateFile(picture, { name: slate.options?.name, shareId: slate.shareId, date: savedDate(slate), deadline, linkOf: addressOf(slate), ...(design?.sheets && { sheets: design.sheets }), ...options })
  return design ? { ...made, warnings: [design.says, ...made.warnings] } : made
}

/** Keep a made file and answer with its address; note it in the team's activity log. cameBy: ctx.access's (loadSlateForFile). */
export async function deliverExport(principal, deps, slate, made, format, cameBy = null) {
  if (!deps.exportFiles || !deps.appOrigin) throw problem(503, 'unavailable', 'This server cannot hand out export files.')
  const mimeType = made.mimeType ?? EXPORT_FILE_TYPES[made.fileName.split('.').pop()]
  const { ticket, expiresAt } = await deps.exportFiles
    .put({ userId: principal.userId ?? null, tokenId: principal.tokenId ?? null, shareId: slate.shareId, cameBy, fileName: made.fileName, mimeType, bytes: made.bytes })
    .catch((error) => { throw exportProblem(error) })
  // The person's own download is noted the same way (audit.recordDownload), once an hour each.
  if (principal?.userId)
    audit.record({ action: 'export.download', target: { type: 'slate', id: slate.shareId, name: slate.options?.name }, slateId: slate.shareId, ...(slate.orgId && { orgId: slate.orgId }), details: { format } }, { coalesce: true })
  deps.countExport?.(principal, format)
  return {
    shareId: slate.shareId,
    name: `${slate.options?.name ?? ''}`,
    format,
    mimeType,
    fileName: made.fileName,
    size: made.bytes.length,
    pages: made.pages,
    width: made.width,
    height: made.height,
    ...(made.scale !== undefined && { scale: made.scale }),
    ...(made.text !== undefined && { text: made.text }),
    ...(made.notes !== undefined && { notes: made.notes, lines: made.lines }),
    url: exportFileUrl(deps.appOrigin(), ticket, made.fileName),
    expiresAt,
    // (a design with stand-ins or an empty photo place is exported all the same, and whoever asked is told)
    warnings: [...(made.warnings ?? []), ...unfinishedNotice(slate)],
  }
}

/** The slate's address in Slatebox, and whether it opens only for people with access. */
export const slateLink = (deps, slate) => ({
  href: deps.appOrigin ? new URL('/canvas/' + encodeURIComponent(slate.shareId), deps.appOrigin()).href : '',
  closed: !slate.options?.isPublic && !slate.options?.isUnlisted,
})

const savedDate = (slate) => (Number.isFinite(slate?.lastSaved) ? new Date(slate.lastSaved) : null)

/**
 * A slate as a diagram file (drawio, excalidraw, mermaid), in the shape deliverExport keeps. A board
 * is drawn as its lanes and cards (as the PDF draws it); Mermaid writes a board's lanes as subgraphs itself.
 */
export function diagramFile(slate, format, link = {}) {
  // (Mermaid is the slate's own source, which people keep and write back: it holds every note)
  const drawn = format === 'mermaid' ? slate : slateForDiagram(slate)
  const out = format === 'mermaid' ? guardedMermaid(slate, () => slateToDiagram(slate, format)) : slateToDiagram(drawn, format)
  const bytes = Buffer.from(out.content, 'utf8')
  return {
    bytes,
    mimeType: out.mimeType,
    fileName: exportFileName(slate.options?.name, slate.shareId, out.extension),
    pages: 1,
    // (an editor's file holds or marks the waiting notes; a reader's slate came without them)
    warnings: [...out.warnings, ...(format === 'mermaid' ? waitingInText(slate) : waitingWarnings(drawn.waiting, link)), ...readerNotices(slate)],
    notes: out.notes,
    lines: out.lines,
    ...(out.content.length <= INLINE_TEXT_MAX && { text: out.content }),
  }
}

export default defineAction({
  id: 'exports.slate',
  title: 'Export slate',
  description:
    'Export a slate you can open as a PDF, PNG, SVG, draw.io, Excalidraw or Mermaid file. pdf (layout fit: the whole slate on one page; tiled: true size over as many pages as it needs, up to 48; paper letter or a4, turned to the slate\'s shape), png (scale 1, 2 or 4; a slate too large for it is drawn at the largest that fits) or svg; or drawio, excalidraw or mermaid, a file those tools open (and Slatebox imports): notes where they are with their shapes, colors, words and links, lines with their words, arrow ends and dashes; its text also comes back (text) when under 60,000 characters, to commit to a repository. Returns a download address good for 15 minutes (url: GET it, no token) while you may still read the slate, the file\'s name, size and pages. Nothing is added to the picture. The file draws each note\'s box, shape, colors and words and each line; a note\'s picture is left out (warnings says so). A PDF, PNG or SVG is made one at a time; at most 10 files wait at once (429).',
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  // The person too, from Ask Slatebox's Download card ("download as PDF"): the same file, checks and audit as MCP and exec.
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/export', operationId: 'exportSlate' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      format: { type: 'string', enum: SLATE_EXPORT_FORMATS, default: 'pdf' },
      layout: { type: 'string', enum: LAYOUTS, default: 'fit', description: 'pdf: fit (one page) or tiled (true size, several pages).' },
      paper: { type: 'string', enum: PAPER_IDS, default: 'letter', description: 'pdf: letter or a4.' },
      scale: { type: 'integer', enum: PNG_SCALES, default: 2, description: 'png: 1, 2 or 4 pixels per canvas pixel.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: exportFileOutput,
  load: loadSlateForFile,
  tool: {
    name: 'export_slate',
    title: 'Export a slate as a file',
    description: 'Export a slate as a PDF (one page or tiled, Letter or A4), a PNG (1x, 2x or 4x) or an SVG, to send to people without Slatebox or to print; or as a draw.io, Excalidraw or Mermaid file, to open in those tools or keep in a repository. Returns a download link good for 15 minutes.',
  },
  async handler(principal, input, { deps, resource: slate, access, given = [] }) {
    const format = input.format ?? 'pdf'
    if (DIAGRAM_FORMATS.includes(format)) {
      const made = await runExport(principal, deps, () => diagramFile(slate, format, slateLink(deps, slate)), { drawn: false })
      try {
        return await deliverExport(principal, deps, slate, made, format, access?.cameBy)
      } catch (error) {
        throw exportProblem(error)
      }
    }
    const file = { format, layout: input.layout ?? 'fit', whole: given.includes('layout') || given.includes('paper') }
    const made = await runExport(principal, deps, (deadline) =>
      makeSlateFile(slate, {
        ...file,
        scale: input.scale ?? 2,
        paper: input.paper ?? 'letter',
        link: slateLink(deps, slate),
        wide: true,
        deadline,
        ...(deps.renderSvgToPng && { render: deps.renderSvgToPng }),
      }),
      { slate, pages: pagesOfFile(slate, file) }
    )
    try {
      return await deliverExport(principal, deps, slate, { ...made, warnings: [...made.warnings, ...readerNotices(slate)] }, input.format ?? 'pdf', access?.cameBy)
    } catch (error) {
      throw exportProblem(error)
    }
  },
})
