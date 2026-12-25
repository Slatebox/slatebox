// solids.check: what a slate is in 3D, in numbers: its real size, each part, and what stands in the way of a file. Read
// only, and cheap enough to ask after every edit; it has an hourly count of its own because agents ask in loops.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { loadSlateForCaller } from '../slate-access.mjs'
import { EXPORT_TOOLSET } from '../slate-export.mjs'
import { askedFor, includesWaitingOut, issueList, realSize, sharedInput, solidWork } from './shared.mjs'

export const CHECKS_PER_HOUR = 240
/** The most parts one answer lists; partCount says how many there are. */
export const PARTS_LISTED = 200

export default defineAction({
  id: 'solids.check',
  title: 'Check a slate in 3D',
  description: [
    'Work a slate out in 3D (three-dimensional, for fabrication or manufacturing: CAD, CNC, laser cut, 3D printer) and get its real size, each part\'s size, and what is wrong with it, before you make a file. Every filled note is a flat part, extruded to its thickness; one drawn as a cylinder or a box stands as one (thickness is its height), and solid.form cylinder, box or slab (its flat outline) says so whatever its drawing or size; a note with solid.kind cut is a hole; notes in one group that touch are one part. Flat parts, no bends or toolpaths. Words are not in files yet.',
    'for says what it is meant for: cut, cad, print, game or any. An issue of level stop refuses a file until it is put right; its fix.operations go into slates.applyOperations as they are. Your own waiting suggestions count (includesWaiting).',
    'Example, a bracket 60 x 40 x 3 mm with two 5 mm holes, on an empty slate where one unit is 0.1 mm, in one plan: operations: [{ kind: "update_slate", changes: { space3d: { mmPerUnit: 0.1, unit: "mm", thickness: 30 } } },',
    '{ kind: "add_nodes", count: 1, ids: ["foot"], shape: "rectangle", text: "Bracket", x: 0, y: 300, width: 600, height: 100, style: { solid: { kind: "add" }, groupId: "bracket" } }, { kind: "add_nodes", count: 1, ids: ["arm"], shape: "rectangle", text: "", x: 0, y: 0, width: 100, height: 400, style: { solid: { kind: "add" }, groupId: "bracket" } },',
    '{ kind: "add_nodes", count: 1, ids: ["hole1"], shape: "ellipse", text: "", x: 25, y: 50, width: 50, height: 50, style: { solid: { kind: "cut" } } }, and hole2 the same at x: 500, y: 325].',
    'Then: solids.check, solids.picture to look at it, put right what is wrong, solids.export.',
  ].join(' '),
  toolset: EXPORT_TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/solids', operationId: 'checkSlateSolids' } },
  input: {
    type: 'object',
    properties: {
      ...sharedInput,
      for: { type: 'string', enum: ['cut', 'cad', 'print', 'game', 'any'], default: 'any', description: 'What it is for: cut (laser cut, CNC: DXF, SVG), cad (STEP), print (3D print: 3MF, STL), game (GLB, OBJ, USDZ) or any.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      ok: { type: 'boolean', description: 'No issue stops a file.' },
      size: realSize,
      parts: {
        type: 'array',
        description: `Each part, first note first, at most ${PARTS_LISTED}. Lengths in the slate's unit (volume in its cube), or in slate units while it has no real size.`,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The id of the note that names it.' },
            name: { type: 'string' },
            size: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }, required: ['x', 'y', 'z'] },
            base: { type: 'number', description: 'How high its underside is.' },
            thickness: { type: 'number' },
            shape: { type: 'string', enum: ['outline', 'cylinder', 'box'], description: 'What it is on the slate and in files: its outline straight up, a cylinder or a box.' },
            stands: { type: 'object', description: 'It is drawn as a cylinder or a box and keeps its flat outline: why, and operations that stand it up, for slates.applyOperations as they are.', properties: { shape: { type: 'string', enum: ['cylinder', 'box'] }, message: { type: 'string' }, operations: { type: 'array', items: { type: 'object' } } }, required: ['shape', 'message', 'operations'] },
            volume: { type: 'number' },
            auto: { type: 'object', description: 'Which of its values nobody has set.', properties: { kind: { type: 'boolean' }, base: { type: 'boolean' }, thickness: { type: 'boolean' } } },
          },
          required: ['id', 'name', 'size', 'base', 'thickness', 'volume'],
        },
      },
      partCount: { type: 'integer', minimum: 0 },
      bodies: { type: 'integer', minimum: 0, description: 'Separate pieces, once parts that touch are taken together.' },
      issues: issueList('What is wrong or worth knowing.'),
      includesWaiting: includesWaitingOut,
      url: { type: 'string', format: 'uri', description: 'The slate, opened in 3D.' },
    },
    required: ['shareId', 'ok', 'size', 'parts', 'partCount', 'bodies', 'issues', 'includesWaiting'],
  },
  load: loadSlateForCaller(false),
  async handler(principal, input, ctx) {
    const { deps, resource } = ctx
    if (deps.exportQuota && principal.userId) {
      const taken = await deps.exportQuota.take(`solids:${principal.userId}`, [{ count: CHECKS_PER_HOUR, seconds: 3600 }])
      if (!taken.allowed) throw problem(429, 'rate_limited', `You can check slates in 3D ${CHECKS_PER_HOUR} times an hour. Try again later.`, { retryAfter: taken.retryAfter })
    }
    const { slate, options, includesWaiting, also } = await askedFor(principal, input, ctx)
    const seen = await solidWork(principal, deps, 'check', slate, { ...options, for: input.for ?? 'any' })
    return {
      shareId: resource.shareId,
      ok: seen.ok,
      size: seen.size,
      parts: seen.parts.slice(0, PARTS_LISTED),
      partCount: seen.parts.length,
      bodies: seen.bodies,
      issues: [...seen.issues, ...also],
      includesWaiting,
      ...(deps.appOrigin && { url: new URL(`/canvas/${resource.shareId}?view=3d`, deps.appOrigin()).href }),
    }
  },
})
