// export_slate: any slate the caller may read, as a PDF (one fitted page, or tiled at true size, on
// Letter or A4), a PNG (1x, 2x or 4x) or an SVG, the same pages and sizes a person downloads from
// Export in the slate menu. The file is kept for 15 minutes under a download address
// (export-files.mjs); the answer holds the address, never the bytes, so a script or an MCP host
// carries no file through its context. Free on every plan, for every reader; nothing is added to
// the picture. exports.presentation (presentations.mjs) makes a presentation's PDF the same way.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { drawnSlate } from './slate-view.mjs'
import { audit } from '../audit/recorder.mjs'
import { slateViewModel } from '../mcp/slate-view.mjs'
import { ExportError, exportLane, exportSlateFile, FORMATS } from '../common/slate-export.mjs'
import { ExportRoomError, exportFileUrl } from './export-files.mjs'
import { LAYOUTS, PAPER_IDS, PNG_SCALES } from '../../imports/api/common/export-layout.mjs'

export const EXPORT_TOOLSET = 'exports'

export const exportFileOutput = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    name: { type: 'string' },
    format: { type: 'string', enum: FORMATS },
    mimeType: { type: 'string' },
    fileName: { type: 'string' },
    size: { type: 'integer', minimum: 0, description: 'The file\'s size in bytes.' },
    pages: { type: 'integer', minimum: 1 },
    width: { type: 'number', description: 'A PNG\'s or SVG\'s width in pixels; a PDF\'s first page in points.' },
    height: { type: 'number' },
    scale: { type: 'number', description: 'png: the scale drawn (a slate too large for the scale asked is drawn at the largest that fits; warnings says so).' },
    url: { type: 'string', format: 'uri', description: 'Download the file here (GET, no token): good for 15 minutes while the token that asked still stands and its person may still read the slate. Anyone with the address may download the file until then.' },
    expiresAt: { type: 'integer', description: 'When the address stops working, ms since the epoch.' },
    warnings: { type: 'array', items: { type: 'string' }, description: 'What the file leaves out or changes (a note\'s picture, notes past the first 1,500, tiles drawn smaller than true size).' },
  },
  required: ['shareId', 'format', 'mimeType', 'fileName', 'size', 'pages', 'url', 'expiresAt', 'warnings'],
}

export const exportProblem = (error) => {
  if (error instanceof ExportError) return problem(error.status, error.code, error.message, error.details ? { details: error.details } : {})
  if (error instanceof ExportRoomError) return problem(429, error.code, error.message, { retryAfter: error.retryAfter })
  return error
}

// How many exports one person may make in an hour, counted where the app counts its other
// allowances (apiRateWindows), on every server alike.
export const EXPORTS_PER_HOUR = 60

/**
 * Makes an export for a principal: room for another file, the hour's allowance, one export at a
 * time per person, and the time budget (exportLane); make(deadline) draws the file.
 */
export async function runExport(principal, deps, make) {
  const userId = principal.userId
  try {
    await deps.exportFiles?.room?.(userId)
    if (deps.exportQuota && userId) {
      const taken = await deps.exportQuota.take(`export:${userId}`, [{ count: EXPORTS_PER_HOUR, seconds: 3600 }])
      if (!taken.allowed) throw problem(429, 'rate_limited', `You can make ${EXPORTS_PER_HOUR} exports an hour. Try again later.`, { retryAfter: taken.retryAfter })
    }
    return await (deps.exportLane ?? exportLane).run(userId ?? principal.tokenId, make)
  } catch (error) {
    throw exportProblem(error)
  }
}

/** Keep a made file and answer with its address; note it in the team's activity log. */
export async function deliverExport(principal, deps, slate, made, format) {
  if (!deps.exportFiles || !deps.appOrigin) throw problem(503, 'unavailable', 'This server cannot hand out export files.')
  const { ticket, expiresAt } = await deps.exportFiles.put({ userId: principal.userId ?? null, tokenId: principal.tokenId ?? null, shareId: slate.shareId, fileName: made.fileName, mimeType: made.mimeType, bytes: made.bytes })
  // The person's own download is noted the same way (audit.recordDownload), once an hour each.
  if (principal?.userId)
    audit.record({ action: 'export.download', target: { type: 'slate', id: slate.shareId, name: slate.options?.name }, slateId: slate.shareId, ...(slate.orgId && { orgId: slate.orgId }), details: { format } }, { coalesce: true })
  return {
    shareId: slate.shareId,
    name: `${slate.options?.name ?? ''}`,
    format,
    mimeType: made.mimeType,
    fileName: made.fileName,
    size: made.bytes.length,
    pages: made.pages,
    width: made.width,
    height: made.height,
    ...(made.scale !== undefined && { scale: made.scale }),
    url: exportFileUrl(deps.appOrigin(), ticket, made.fileName),
    expiresAt,
    warnings: made.warnings,
  }
}

const savedDate = (slate) => (Number.isFinite(slate?.lastSaved) ? new Date(slate.lastSaved) : null)

export default defineAction({
  id: 'exports.slate',
  title: 'Export slate',
  description:
    'Export a slate you can open as a PDF, PNG or SVG file to send or print. pdf (layout fit: the whole slate on one page; tiled: true size over as many pages as it needs, up to 48; paper letter or a4, turned to the slate\'s shape), png (scale 1, 2 or 4; a slate too large for it is drawn at the largest that fits) or svg. Returns a download address good for 15 minutes (url: GET it, no token) while you may still read the slate, the file\'s name, size and pages. Nothing is added to the picture. The file draws each note\'s box, shape, colors and words and each line; a note\'s picture is left out (warnings says so). One export at a time; at most 10 files waiting at once (429).',
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/export', operationId: 'exportSlate' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      format: { type: 'string', enum: FORMATS, default: 'pdf' },
      layout: { type: 'string', enum: LAYOUTS, default: 'fit', description: 'pdf: fit (one page) or tiled (true size, several pages).' },
      paper: { type: 'string', enum: PAPER_IDS, default: 'letter', description: 'pdf: letter or a4.' },
      scale: { type: 'integer', enum: PNG_SCALES, default: 2, description: 'png: 1, 2 or 4 pixels per canvas pixel.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: exportFileOutput,
  load: loadSlate(false),
  tool: {
    name: 'export_slate',
    title: 'Export a slate as PDF, PNG or SVG',
    description: 'Export a slate as a PDF (one page or tiled, Letter or A4), a PNG (1x, 2x or 4x) or an SVG, to send to people without Slatebox or to print. Returns a download link good for 15 minutes.',
  },
  async handler(principal, input, { deps, resource: slate }) {
    const made = await runExport(principal, deps, (deadline) =>
      exportSlateFile(slateViewModel(drawnSlate(slate)), {
        format: input.format ?? 'pdf',
        scale: input.scale ?? 2,
        layout: input.layout ?? 'fit',
        paper: input.paper ?? 'letter',
        name: slate.options?.name,
        shareId: slate.shareId,
        date: savedDate(slate),
        deadline,
        ...(deps.renderSvgToPng && { render: deps.renderSvgToPng }),
      })
    )
    try {
      return await deliverExport(principal, deps, slate, made, input.format ?? 'pdf')
    } catch (error) {
      throw exportProblem(error)
    }
  },
})
