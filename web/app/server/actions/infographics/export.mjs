// infographics.export (export_infographic): an infographic slate as a file, kept 15 minutes under a
// download address like export_slate's (export-files.mjs). pptx is the editable PowerPoint file
// (every note a real shape and real text, artwork as SVG pictures; it opens in PowerPoint, Keynote,
// Google Slides and Canva). svg, svg-design and png are drawn by the server: words as outlines and
// flat colors (the Export menu in Slatebox draws them with the engine, with live text, embedded
// fonts and gradients). Free on every plan; nothing is added to the picture.
// infographics.fonts (the Export menu only): the subsets of the open-license theme fonts the
// portable SVG embeds (server/infographics/export.mjs subsetFonts).
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { loadSlateForFile } from '../slate-access.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { slateForFile } from '../slate-view.mjs'
import { slatePicture } from '../../common/slate-picture.mjs'
import { exportTurns, slateSvgInTime } from '../../common/slate-export.mjs'
import { renderSvgToPng } from '../../common/render-svg.mjs'
import { fetchPublicImage } from '../../common/safe-fetch.mjs'
import { runExport, deliverExport, exportProblem, slateLink } from '../slate-export.mjs'
import { EXPORT_FORMATS, PNG_SCALES, THEME_FONTS } from '../../../imports/api/common/infographics/contract.mjs'
import { exportInfographicFile, InfographicExportError, subsetFonts } from '../../infographics/export.mjs'
import { PHOTO_BYTES, PHOTO_TYPES, STORED_PHOTO_BYTES } from '../../infographics/photos.mjs'

export const INFOGRAPHIC_EXPORT_TOOLSET = 'exports'

/** What the infographic exports draw with on the server (a test passes its own), until the export's deadline, for whom. */
export const infographicDrawing = (deps = {}, deadline = Infinity, who = undefined) => ({
  slateSvg: (picture, options) => slateSvgInTime(picture, options, { deadline }),
  picture: (slate) => slatePicture(slateForFile(slate), undefined, { pause: exportTurns({ deadline }) }),
  render: (svg, options) => (deps.renderSvgToPng || renderSvgToPng)(svg, { who, ...options }),
  deadline,
  who,
  // A photo this install keeps is read from its own storage (its address may be one the public fetch rightly refuses);
  // any other goes through that fetch, as strict as ever. An SVG from there is only ever drawn (photos.mjs).
  readOwn: async (url) => (deps.fetchInfographicImage ? null : (await deps.readStoredPicture?.(url, STORED_PHOTO_BYTES)) ?? null),
  fetchImage: deps.fetchInfographicImage || (async (url) => (await fetchPublicImage(url, { maxBytes: PHOTO_BYTES, contentTypes: PHOTO_TYPES })).bytes),
})

export const infographicProblem = (error) => {
  if (error instanceof InfographicExportError) return problem(error.status, error.code, error.message, error.details ? { details: error.details } : {})
  return exportProblem(error)
}

// Any slate exports (§12: an infographic is a slate): an empty slate has nothing to draw.
const requireInfographic = (slate) => {
  if (!(slate?.nodes || []).length) throw problem(422, 'no_frame', 'This slate has nothing to export yet.')
}

const output = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    name: { type: 'string' },
    format: { type: 'string', enum: EXPORT_FORMATS },
    mimeType: { type: 'string' },
    fileName: { type: 'string' },
    size: { type: 'integer', minimum: 0 },
    pages: { type: 'integer', minimum: 1 },
    width: { type: 'number', description: 'The frame\'s width in pixels (png: as drawn).' },
    height: { type: 'number' },
    scale: { type: 'number', description: 'png: the scale drawn.' },
    url: { type: 'string', format: 'uri', description: 'Download the file here (GET, no token): good for 15 minutes while you may still read the slate.' },
    expiresAt: { type: 'integer', description: 'When the address stops working, ms since the epoch.' },
    warnings: { type: 'array', items: { type: 'string' }, description: 'What the file leaves out or changes, and any number that has no source and no OK yet.' },
  },
  required: ['shareId', 'format', 'mimeType', 'fileName', 'size', 'pages', 'url', 'expiresAt', 'warnings'],
}

export const infographicsExport = defineAction({
  id: 'infographics.export',
  title: 'Export infographic',
  description:
    'Export an infographic slate as a file: pptx (editable: every part a real PowerPoint shape and real text in the theme fonts, artwork and icons as SVG pictures with a PNG fallback, no chart objects; opens in PowerPoint, Keynote, Google Slides and Canva), svg or svg-design (drawn by the server: words as outlines, flat colors), or png (scale 1, 2 or 4). Any slate exports; the picture is cropped to its section groups (an infographic slate\'s sections and what a person added in them), else every note. Returns a download address good for 15 minutes (url: GET it, no token), the file\'s name and size, and warnings (what the file leaves out, and any number with no source and no OK yet). Nothing is added to the picture.',
  toolset: INFOGRAPHIC_EXPORT_TOOLSET,
  kind: 'write',
  changesNoSlate: true,
  idempotency: 'optional',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/infographic/export', operationId: 'exportInfographic' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      format: { type: 'string', enum: EXPORT_FORMATS, default: 'pptx', description: 'pptx (editable), svg, svg-design (for design tools) or png.' },
      scale: { type: 'integer', enum: PNG_SCALES, default: 2, description: 'png: 1, 2 or 4 pixels per canvas pixel.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output,
  audit: { inside: 'deliverExport records export.download (server/actions/slate-export.mjs)' },
  load: loadSlateForFile,
  tool: {
    name: 'export_infographic',
    title: 'Export an infographic as a file',
    description: 'Export an infographic as an editable PowerPoint file (pptx: real shapes and text, opens in PowerPoint, Keynote, Google Slides and Canva), an SVG or a PNG (1x, 2x or 4x). Returns a download link good for 15 minutes.',
  },
  async handler(principal, input, { deps, resource: slate, access }) {
    requireInfographic(slate)
    const format = input.format ?? 'pptx'
    let made
    try {
      made = await runExport(principal, deps, (deadline) => exportInfographicFile(slate, { format, scale: input.scale ?? 2 }, { ...infographicDrawing(deps, deadline, principal.userId), link: slateLink(deps, slate) }), { slate })
    } catch (error) {
      throw infographicProblem(error)
    }
    try {
      return await deliverExport(principal, deps, slate, made, format, access?.cameBy)
    } catch (error) {
      throw infographicProblem(error)
    }
  },
})

const usedFont = {
  type: 'object',
  properties: {
    family: { type: 'string', enum: Object.keys(THEME_FONTS) },
    weight: { type: 'integer', minimum: 100, maximum: 900 },
    style: { type: 'string', enum: ['normal', 'italic'] },
    characters: { type: 'string', maxLength: 4000 },
  },
  required: ['family', 'weight', 'style', 'characters'],
  additionalProperties: false,
}

/** Font subset requests one person may make in an hour (each can start up to two subset processes at a time). */
export const FONT_SUBSETS_PER_HOUR = 60

export const infographicsFonts = defineAction({
  id: 'infographics.fonts',
  title: 'Infographic font subsets',
  description: 'The woff2 subsets of the open-license theme fonts an infographic draws, for its portable SVG and PNG (the Export menu).',
  toolset: INFOGRAPHIC_EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, fonts: { type: 'array', items: usedFont, maxItems: 12 } },
    required: ['shareId', 'fonts'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      fonts: { type: 'array', items: { type: 'object', properties: { family: { type: 'string' }, weight: { type: 'integer' }, style: { type: 'string' }, woff2Base64: { type: 'string' } }, required: ['family', 'weight', 'style', 'woff2Base64'] } },
      subset: { type: 'boolean' },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['fonts', 'subset', 'warnings'],
  },
  load: loadSlateForFile,
  async handler(principal, input, { deps }) {
    // the same hourly allowance as files (font subsets start processes on this server)
    if (deps.exportQuota && principal.userId) {
      const taken = await deps.exportQuota.take(`infographic-fonts:${principal.userId}`, [{ count: FONT_SUBSETS_PER_HOUR, seconds: 3600 }])
      if (!taken.allowed) throw problem(429, 'rate_limited', `Fonts are embedded for ${FONT_SUBSETS_PER_HOUR} exports an hour. Try again later.`, { retryAfter: taken.retryAfter })
    }
    const made = await subsetFonts(input.fonts, deps.fontsDir ? { fontsDir: deps.fontsDir } : {})
    return { fonts: made.fonts, subset: made.subset, warnings: made.warnings }
  },
})

export default [infographicsExport, infographicsFonts]
