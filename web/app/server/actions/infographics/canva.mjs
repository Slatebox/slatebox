// infographics.sendToCanva (send_infographic_to_canva): an infographic into the person's own Canva,
// through their Canva connection (Integrations; free everywhere).
//   design (Send to Canva): the editable PPTX, imported by Canva as a design they can edit: real
//     shapes, text and pictures. The answer holds the design's link and the way back to the slate.
//   graphic (Send to Canva as a graphic): the design-tools SVG in their Canva uploads, one picture.
//     Never called editable.
// Without a Canva connection (or where integrations are off) the answer says needsConnect, with the
// file's download address, so the person can connect Canva or drop the file into Canva themselves.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { loadSlate } from '../slate-access.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { slateTarget } from '../../audit/action-specs.mjs'
import { runExport } from '../slate-export.mjs'
import { CANVA_TARGETS } from '../../../imports/api/common/infographics/contract.mjs'
import { sendToCanva } from '../../infographics/export.mjs'
import { recordView as recordOf } from '../../../imports/api/common/infographics/model.mjs'
import { INFOGRAPHIC_EXPORT_TOOLSET, infographicDrawing, infographicProblem } from './export.mjs'

export const infographicsSendToCanva = defineAction({
  id: 'infographics.sendToCanva',
  title: 'Send infographic to Canva',
  description:
    'Send an infographic to your own Canva through your Canva connection. target design (the default): Canva imports it as an editable design (real shapes, text and pictures from the editable PowerPoint file); the answer holds the design\'s link (url) and the way back to the slate (returnUrl). target graphic: the SVG goes to your Canva uploads as one picture, not editable. Without a Canva connection the answer says needsConnect and gives the file\'s download address (download.url, 15 minutes) to drop into Canva yourself.',
  toolset: INFOGRAPHIC_EXPORT_TOOLSET,
  kind: 'write',
  changesNoSlate: true,
  openWorld: true,
  idempotency: 'optional',
  scope: 'slates:read',
  // Only the person, from Slatebox: it writes into their Canva, which an agent with read access to the slate must
  // never do on its own (agents give the person the download link or ask them to press Send to Canva).
  principals: ['person'],
  // the Export card's button only: no HTTP route or agent tool (an agent hands the person the editable file instead)
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      target: { type: 'string', enum: CANVA_TARGETS, default: 'design', description: 'design: an editable Canva design. graphic: one picture in your Canva uploads.' },
      svg: { type: 'string', maxLength: 3 * 1024 * 1024, description: 'graphic only: the design-tools SVG the Export menu drew (else the server draws one).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      target: { type: 'string', enum: CANVA_TARGETS },
      label: { type: 'string' },
      url: { type: 'string', format: 'uri', description: 'The design in Canva.' },
      editUrl: { type: 'string', format: 'uri' },
      name: { type: 'string' },
      returnUrl: { type: 'string', format: 'uri', description: 'The slate in Slatebox.' },
      needsConnect: { type: 'boolean', description: 'Canva is not connected (or not set up on this server: reason not_configured): connect it on the Integrations page, or download the file.' },
      reason: { type: 'string', description: 'Why it needs connecting: not_connected, needs_sign_in, or not_configured (Canva is not set up on this server).' },
      download: { type: 'object', properties: { url: { type: 'string', format: 'uri' }, fileName: { type: 'string' }, expiresAt: { type: 'integer' } }, required: ['url', 'fileName', 'expiresAt'] },
      warnings: { type: 'array', items: { type: 'string' } },
    },
    required: ['target', 'label', 'download', 'warnings'],
  },
  audit: { action: 'export.download', target: slateTarget, details: (input) => ({ format: input?.target === 'graphic' ? 'canva graphic' : 'canva design' }) },
  load: loadSlate(false),

  async handler(principal, input, { deps, resource: slate }) {
    if (!recordOf(slate)) throw problem(422, 'not_an_infographic', 'This slate is not an infographic. Make one with create_infographic first.')
    if (input.svg && (input.target ?? 'design') !== 'graphic') throw problem(400, 'invalid_request', 'svg is for target graphic only.')
    try {
      return await runExport(principal, deps, (deadline) => sendToCanva({ principal, slate, deps: { ...deps, ...infographicDrawing(deps, deadline, principal.userId) } }, { target: input.target ?? 'design', svg: input.svg }))
    } catch (error) {
      // Canva's own refusals (it did not take the file, asked to slow down, a timeout), in its plain words.
      if (/^canva_/.test(String(error?.code || '')) && Number.isInteger(error?.status)) throw problem(error.status, error.code, error.message, error.extra)
      throw infographicProblem(error)
    }
  },
})

export default [infographicsSendToCanva]
