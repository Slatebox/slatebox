// Cut out a photo for an agent. The cut-out is made by the person's own browser (design/cutout.mjs), so the photo is
// sent nowhere to be cut out, and this server has nothing that could make one. An agent has no page to make it in: it is
// told so, and gets the link that opens the slate with the photo's Cut out card, for its person. Changes nothing.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { canCutOut, cutOutPath, originalOf } from '../../imports/api/common/design/cutout.mjs'

const MOST = 20
export const CUTOUT_ANSWER = 'Nothing was cut out yet. The cut-out is made in a person\'s own browser, so their photo is not sent anywhere for it, and there is no page here to make it in. Show your person the link: it opens the slate on this photo, where they press Cut out and check the edge.'

export const picturesCutOut = defineAction({
  id: 'pictures.cutOut',
  title: 'Cut out a photo (remove its background)',
  description:
    'Remove the background from a photo on a slate, leaving the subject on a transparent picture. It is made in a person\'s own browser, never on this server, so this cuts nothing itself: it answers done: false, the reason, and a link for each photo (or for the one nodeId names) that opens the slate with that photo\'s Cut out card. Show your person the link; they press Cut out, tidy the edge and use it, and can always go back to the original. If you can make a transparent PNG yourself, slates.addPhoto puts it on the slate.',
  // Its own typed tool waits while the directories review the tool lists; exec, describe, REST and the clients have it.
  heldTool: true,
  words: 'remove background removal transparent cutout subject erase backdrop photo',
  tool: {
    name: 'cut_out_picture',
    title: 'Cut out a photo (remove its background)',
    description: 'Get the link where a person removes the background from a photo on a slate, in their own browser. Cuts nothing itself: it answers why, and a link for each photo to show them.',
  },
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/cut-out', operationId: 'cutOutPhoto' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, nodeId: { type: 'string', minLength: 1, maxLength: 64, description: 'The photo note. Leave it out to get every photo on the slate that can be cut out.' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      done: { type: 'boolean', description: 'Always false: a person makes the cut-out in their browser.' },
      reason: { type: 'string' },
      photos: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            nodeId: { type: 'string' },
            shows: { type: 'string', description: 'What the photo shows, where someone said.' },
            cutOut: { type: 'boolean', description: 'Whether this photo is already a cut-out.' },
            url: { type: 'string', description: 'Opens the slate with this photo\'s Cut out card. Show it to the person.' },
          },
          required: ['nodeId', 'cutOut', 'url'],
        },
      },
      canEdit: { type: 'boolean', description: 'Whether your person may change this slate. If not, someone who can edit it opens the link.' },
    },
    required: ['done', 'reason', 'photos', 'canEdit'],
  },
  load: loadSlate(false),
  async handler(_principal, input, { deps, resource: slate, access }) {
    const origin = typeof deps.appOrigin === 'function' ? String(deps.appOrigin()).replace(/\/+$/, '') : ''
    const all = (slate.nodes || []).map((node) => node?.options).filter(Boolean)
    if (input.nodeId && !all.some((o) => o.id === input.nodeId)) throw problem(404, 'not_found', 'That note is not on this slate.')
    const photos = all.filter((o) => canCutOut(o) && (!input.nodeId || o.id === input.nodeId))
    if (!photos.length) {
      throw problem(422, 'no_photo', input.nodeId
        ? 'That note has no photo that can be cut out: a drawing, a video, an animated picture and a locked note cannot be.'
        : 'This slate has no photo that can be cut out. Add one with slates.addPhoto first.')
    }
    return {
      done: false,
      reason: photos.length > MOST ? `${CUTOUT_ANSWER} These are the first ${MOST} of ${photos.length} photos; name another with nodeId.` : CUTOUT_ANSWER,
      photos: photos.slice(0, MOST).map((o) => {
        const shows = String(o.photo?.alt || o.text || '').trim().slice(0, 200)
        return { nodeId: o.id, ...(shows && { shows }), cutOut: Boolean(originalOf(o.image)), url: `${origin}${cutOutPath(slate.shareId, o.id)}` }
      }),
      canEdit: Boolean(access?.canEdit),
    }
  },
})
