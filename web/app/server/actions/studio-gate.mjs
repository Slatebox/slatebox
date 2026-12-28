// The design studio's switch (settings.design.on, imports/api/common/design/flag.mjs), for every action that is part of it:
// while it is off nothing of the studio works for anyone, by whatever door it is called (the app, exec, MCP, REST, the CLI,
// Ask Slatebox), and it is in no list a surface shows. Agents get it the same moment people do.
//   designs.starters, start, resize, check, export, fonts.list, drawings.list, update, remove, recolor     wholly the studio's
//   drawings.create, drawings.place, pictures.cutOut    the studio's, each with a switch of its part below it (design/parts.mjs)
//   pictures.search, slates.addPicture    not the studio's: the museums' pictures have their own switch (design/parts.mjs), and
//                          are gated here the same way. A part that is off is off for everyone, a person in the app too, and
//                          nothing is read, asked or counted. Agents have these two only where the operator lets them
//                          (settings.pictureSearch.studentsAndAgents); what a surface lists is for agents, so it goes by that
//   slates.addPhoto        a photo by its address, a photo into a note that is there, and the method in exec and MCP are the
//                          studio's. A photo sent as base64 to POST /slates/{shareId}/photos, the phone app's Add photo,
//                          was there before it and stays as it was.
// photoLinks.* have a second switch of their own on top (photoLinksGate, index.mjs). Another picture on a note by a plan is
// checked in slate-operations.mjs.
import { DESIGN_ART_OFF } from '../../imports/api/common/design-art/flag.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { CUT_OUT_OFF, DRAWINGS_OFF, cutOutHere, drawingsHere, museumPicturesHere } from '../../imports/api/common/design/parts.mjs'
import { pictureSwitches } from '../pictures/choice.mjs'
import { DESIGNS_OFF } from './designs.mjs'
import { FONTS_OFF } from './fonts.mjs'

const PART_OF = 'part of the design studio, which is not turned on on this server.'
export const PHOTOS_OFF = `Adding a photo by its address, or to a note that is there, is ${PART_OF} A photo sent as base64 to POST /slates/{shareId}/photos is added as a new note.`
export const PICTURES_OFF = 'Finding free pictures and adding them is not turned on on this server.'
export const AGENT_PICTURES_OFF = 'Finding free pictures and adding them is not turned on for agents on this server.'

const agentPicturesHere = () => pictureSwitches({ settings: globalThis.Meteor?.settings, env: globalThis.process?.env }).agents
// call: as in PARTLY below; without one a surface asks what to list
const PICTURES = {
  here: (call) => museumPicturesHere() && Boolean((call && call.principal?.kind !== 'agent') || agentPicturesHere()),
  message: () => (museumPicturesHere() ? AGENT_PICTURES_OFF : PICTURES_OFF),
}

const WHOLE = { 'designs.starters': DESIGNS_OFF, 'designs.start': DESIGNS_OFF, 'designs.resize': DESIGNS_OFF, 'designs.check': DESIGNS_OFF, 'designs.export': DESIGNS_OFF, 'fonts.list': FONTS_OFF, 'drawings.list': DESIGN_ART_OFF, 'drawings.update': DESIGN_ART_OFF, 'drawings.remove': DESIGN_ART_OFF, 'drawings.recolor': DESIGN_ART_OFF }
// The parts with a switch of their own (design/parts.mjs).
const PARTS = {
  'drawings.create': { here: drawingsHere, message: DRAWINGS_OFF }, 'drawings.place': { here: drawingsHere, message: DRAWINGS_OFF },
  'pictures.search': PICTURES, 'slates.addPicture': PICTURES,
  'pictures.cutOut': { here: cutOutHere, message: CUT_OUT_OFF },
}
// A call a script or an MCP client makes, whoever it runs for (exec/gate.mjs, mcp/endpoint.mjs).
const scripted = (who) => Boolean(who.execSurface || who.via)
// call: { principal, input } for one call; left out when a surface asks what to list.
const PARTLY = {
  'slates.addPhoto': (call) => (call && !scripted(call.principal) && call.input?.url === undefined && call.input?.noteId === undefined ? null : PHOTOS_OFF),
}

/**
 * What the API's own reference (GET /api/v1/openapi.json and client.json, public) leaves out while it is off here: turnedOn is the
 * registry's. The document's paths are whole routes, so POST /slates/{shareId}/photos, there before the studio, stays in it.
 */
const ours = (id) => Object.hasOwn(WHOLE, id) || Object.hasOwn(PARTS, id) || id.startsWith('photoLinks.')
export const inReference = (id, turnedOn) => !ours(id) || turnedOn(id)
export const inClient = (id, turnedOn) => !(ours(id) || Object.hasOwn(PARTLY, id)) || turnedOn(id)

/** on: true, false, a function, or nothing for the server's own settings, a part's own switch included. */
export const studioGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : designHere
  return (action, call) => {
    if (Object.hasOwn(PARTS, action.id)) {
      const { here, message } = PARTS[action.id]
      return (on === undefined || on === null ? here(call) : isOn()) ? null : { status: 501, code: 'not_available', message: typeof message === 'function' ? message() : message }
    }
    if (!Object.hasOwn(WHOLE, action.id) && !Object.hasOwn(PARTLY, action.id)) return null
    if (isOn()) return null
    const message = WHOLE[action.id] ?? PARTLY[action.id](call)
    return message ? { status: 501, code: 'not_available', message } : null
  }
}
