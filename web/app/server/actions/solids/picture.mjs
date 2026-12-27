// solids.picture: a slate drawn in 3D as a PNG, by the engine's own software renderer (no browser, no graphics card), so
// an agent can look at what it made before it makes the file.
import { defineAction } from '../registry.mjs'
import { loadSlateForCaller } from '../slate-access.mjs'
import { deliverExport, exportProblem, EXPORT_TOOLSET, runExport } from '../slate-export.mjs'
import { exportFileName } from '../../../imports/api/common/export-layout.mjs'
import { askedFor, draftName, includesWaitingOut, issueList, realSize, sharedInput, solidWork } from './shared.mjs'

export const PICTURE_VIEWS = ['corner', 'top', 'front', 'side']

export default defineAction({
  id: 'solids.picture',
  title: 'Picture of a slate in 3D',
  description:
    'Draw a slate in 3D as a PNG and look at it: extruded parts, holes and what stands on what. view: corner (from above, turned, much as an isometric drawing), top, front or side; width in pixels, 4 to 3. Returns an address good for 15 minutes (url: GET it, no token), the real size, and the same issues solids.check gives. Your own waiting suggestions are in the picture (includesWaiting); saved: true leaves them out. Words are not in the picture yet. Counts as an export: 60 an hour.',
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/solids/picture', operationId: 'pictureSlateSolids' } },
  input: {
    type: 'object',
    properties: {
      ...sharedInput,
      view: { type: 'string', enum: PICTURE_VIEWS, default: 'corner' },
      width: { type: 'integer', minimum: 320, maximum: 1600, default: 1200 },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      name: { type: 'string' },
      mimeType: { type: 'string' },
      fileName: { type: 'string' },
      width: { type: 'integer', minimum: 1 },
      height: { type: 'integer', minimum: 1 },
      bytes: { type: 'integer', minimum: 1, description: 'The picture\'s size in bytes.' },
      size: realSize,
      url: { type: 'string', format: 'uri', description: 'Download the PNG here (GET, no token): good for 15 minutes while you may still read the slate.' },
      expiresAt: { type: 'integer', description: 'When the address stops working, ms since the epoch.' },
      issues: issueList('What solids.check says about the slate.'),
      includesWaiting: includesWaitingOut,
    },
    required: ['shareId', 'mimeType', 'fileName', 'width', 'height', 'bytes', 'size', 'url', 'expiresAt', 'issues', 'includesWaiting'],
  },
  load: loadSlateForCaller(false),
  async handler(principal, input, ctx) {
    const { deps, resource } = ctx
    const { slate, options, includesWaiting, waiting, also } = await askedFor(principal, input, ctx)
    const view = input.view ?? 'corner'
    const width = input.width ?? 1200
    const made = await runExport(principal, deps, () => solidWork(principal, deps, 'picture', slate, { ...options, view, width, height: Math.round((width * 3) / 4) }), { drawn: false })
    try {
      const { size: bytes, pages: _pages, format: _format, warnings: issues, ...kept } = await deliverExport(principal, deps, resource, {
        bytes: made.png, mimeType: 'image/png', width: made.width, height: made.height, warnings: [...made.issues, ...also],
        fileName: draftName(exportFileName(resource.options?.name, resource.shareId, 'png', `3d_${view}`), waiting),
      }, 'png', ctx.access?.cameBy)
      return { ...kept, bytes, size: made.size, issues, includesWaiting }
    } catch (error) {
      throw exportProblem(error)
    }
  },
})
