// solids.export: a slate as a file for CAD, a cutting service, a 3D printer, a game engine or a phone. Made in the 3D
// worker, kept and handed out as every export is (runExport, deliverExport): 60 an hour, 12 MB, 15 minutes.
import { defineAction } from '../registry.mjs'
import { loadSlateForCaller } from '../slate-access.mjs'
import { deliverExport, exportProblem, EXPORT_TOOLSET, runExport } from '../slate-export.mjs'
import { exportFileName } from '../../../imports/api/common/export-layout.mjs'
import { SOLID_FILE_FORMATS } from '../../../imports/api/common/solids/formats.mjs'
import { askedFor, draftName, includesWaitingOut, issueList, realSize, sharedInput, solidWork } from './shared.mjs'

export default defineAction({
  id: 'solids.export',
  title: 'Export a slate as a 3D file (STEP, DXF, SVG, 3MF, STL, GLB, OBJ, USDZ)',
  description:
    'Make a slate into a 3D model file for fabrication or manufacturing (a machine shop, a laser cutter, a 3D printer), for a modeler, a game or the web. step: exact solids for CAD, CNC and quotes. dxf and svg: flat outlines at true size to laser cut or route. 3mf and stl: 3D print. glb: games and the web. obj: a zip for modelers. usdz: iPhone and iPad. step, dxf, svg, 3mf and stl need the slate\'s real size (space3d.mmPerUnit, or mmPerUnit here). Filled notes are extruded, holes are cut. Flat parts, no bends or toolpaths. Words are not in files yet. Returns a download address good for 15 minutes (url: GET it, no token), the real size, how many bodies it holds and warnings. Refused with 422 solid_refused when a part would come out wrong: details.issues has the notes and fix.operations. Your own waiting suggestions count, and the file\'s name then ends in -draft; saved: true leaves them out. Ask solids.check first.',
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/solids/export', operationId: 'exportSlateSolids' } },
  input: {
    type: 'object',
    properties: {
      ...sharedInput,
      format: { type: 'string', enum: SOLID_FILE_FORMATS },
      purpose: { type: 'string', enum: ['service', 'workshop'], default: 'service', description: 'dxf: service puts the outline and the through holes on one layer, as a cutting service takes it; workshop adds a layer for each depth of pocket.' },
      inch: { type: 'boolean', description: 'dxf: inches in place of mm. Default false.' },
      lines: { type: 'boolean', description: 'glb: the lines between notes too. Default true.' },
    },
    required: ['shareId', 'format'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      name: { type: 'string' },
      format: { type: 'string', enum: SOLID_FILE_FORMATS },
      mimeType: { type: 'string' },
      fileName: { type: 'string' },
      bytes: { type: 'integer', minimum: 1, description: 'The file\'s size in bytes.' },
      size: realSize,
      bodies: { type: 'integer', minimum: 1, description: 'Separate bodies in the file.' },
      url: { type: 'string', format: 'uri', description: 'Download the file here (GET, no token): good for 15 minutes while you may still read the slate. Anyone with the address may download it until then.' },
      expiresAt: { type: 'integer', description: 'When the address stops working, ms since the epoch.' },
      warnings: issueList('What the file leaves out or only comes close to.'),
      includesWaiting: includesWaitingOut,
    },
    required: ['shareId', 'format', 'mimeType', 'fileName', 'bytes', 'size', 'bodies', 'url', 'expiresAt', 'warnings', 'includesWaiting'],
  },
  load: loadSlateForCaller(false),
  async handler(principal, input, ctx) {
    const { deps, resource } = ctx
    const { slate, options, includesWaiting, waiting, also } = await askedFor(principal, input, ctx)
    const { format, purpose, inch, lines } = input
    const made = await runExport(principal, deps, () => solidWork(principal, deps, 'write', slate, {
      ...options, format, name: `${resource.options?.name || 'Slate'}`,
      ...(purpose && { purpose }), ...(inch !== undefined && { inch }), ...(lines !== undefined && { lines }),
      ...(Number.isFinite(resource.lastSaved) && { savedAt: new Date(resource.lastSaved).toISOString() }),
    }), { drawn: false })
    try {
      const { size: bytes, pages: _pages, width: _width, height: _height, ...kept } = await deliverExport(principal, deps, resource, {
        bytes: made.bytes, mimeType: made.mimeType, warnings: [...made.warnings, ...also],
        fileName: draftName(exportFileName(resource.options?.name, resource.shareId, made.extension), waiting),
      }, format, ctx.access?.cameBy)
      return { ...kept, bytes, size: made.size, bodies: made.bodies, includesWaiting }
    } catch (error) {
      throw exportProblem(error)
    }
  },
})
