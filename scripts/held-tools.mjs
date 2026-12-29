// Typed tools that wait (2026-12-21). While the directories review the MCP server, /mcp, /mcp?tools=all and /mcp/apps
// list exactly what they listed (scripts/mcp-lists-frozen.test.mjs). A new method still reaches agents the day it ships:
// its action says `heldTool: true`, so exec, describe, REST, the typed client, the CLI and self-hosted servers have it,
// and its typed tool answers by name on /mcp, but no list shows it.
//
// Every held tool is written here by name, as its action declares it, and nowhere else: a tool that is missing from
// ?tools=all and from this list fails scripts/held-tools.test.mjs. When the review closes, the flags and these lines go
// together, and the lists are recorded again.
//
// On the action:
//   heldTool: true,
//   words: 'poster flyer Instagram post social banner',      // what people call it, for describe
//   toolset: 'exports',                                       // or another of TOOL_ONLY_TOOLSETS (client-render.mjs)
//   tool: { name: 'start_design', description: '...' },       // the words the listed tool will have
import { areaOf, NOT_YET_TYPED } from '../web/app/server/actions/client-render.mjs'

export const HELD_TOOLS = Object.freeze([
  'draw_picture', // drawings.create, since 2026-12-21
  'place_drawing', // drawings.place, since 2026-12-21
  'list_drawings', // drawings.list, since 2026-12-21
  'update_drawing', // drawings.update, since 2026-12-21
  'remove_drawing', // drawings.remove, since 2026-12-21
  'recolor_drawings', // drawings.recolor, since 2026-12-21
  'add_photo', // slates.addPhoto, since 2026-12-21
  'find_pictures', // pictures.search, since 2026-12-21
  'add_picture', // slates.addPicture, since 2026-12-21
  'cut_out_picture', // pictures.cutOut, since 2026-12-26 (only where the server has its files)
  'start_photo_link', // photoLinks.start, since 2026-12-21
  'get_photo_link', // photoLinks.get, since 2026-12-21
  'stop_photo_link', // photoLinks.stop, since 2026-12-21
  'place_link_photos', // photoLinks.place, since 2026-12-21
  'remove_link_photos', // photoLinks.remove, since 2026-12-21
  'list_fonts', // fonts.list, since 2026-12-21
  'list_design_starters', // designs.starters, since 2026-12-22
  'start_design', // designs.start, since 2026-12-22
  'resize_design', // designs.resize, since 2026-12-28
  'check_design', // designs.check, since 2026-12-22
  'export_design', // designs.export, since 2026-12-22
  'get_place_result', // places.result, since 2026-12-25 (Slatebox Cloud)
  'get_slate_links', // links.get, since 2026-12-25
  'share_slate_link', // links.share, since 2026-12-25
  'turn_off_slate_link', // links.turnOff, since 2026-12-25
  'list_shared_links', // links.list, since 2026-12-25
  'lift_presentation_steps', // presentations.setLift, since 2026-12-22 (only where 3D is on)
  'get_presentation_sound', // presentations.getSound, since 2026-12-23 (only where presentation sound is on)
  'set_presentation_sound', // presentations.setSound, the same
  'copy_notes', // slates.takeNotes, since 2026-12-28
  'get_library_sound', // presentations.library.getSound, since 2026-12-27 (the same)
  'list_team_invitations', // teamInvitations.list, since 2026-12-28
  'resend_team_invitation', // teamInvitations.resend, since 2026-12-28
  'take_back_team_invitation', // teamInvitations.takeBack, since 2026-12-28
])
// The methods whose listed tool keeps an old sentence for the same wait (HELD_WORDS, web/app/server/actions/agent-surface.mjs).
export const HELD_SENTENCES = Object.freeze([
  'slates.updateSettings', // it named security.set for who can see a slate, which is a threat model's
  'slates.list', // it has no word of kinds and notKinds, which wait
  'versions.list', // it knew no board changes nor the versions kept while people work, and said a board answers 409
  'versions.restore', // it said an open canvas shows a restore, and not what is kept before one
  'cards.bind', // it did not say whose connection a card's moves use
  'classes.removeStudent', // it did not say that a whole class is ended by its teacher alone
  'infographics.update', // which one it changes, on a slate with several (servers with infographics on)
])
export const isHeld = (name) => HELD_TOOLS.includes(name)
// Whether a client method is a typed tool at all: not the admin toolset's, nor an area's that is in no tool list yet
// (NOT_YET_TYPED, web/app/server/actions/client-render.mjs: 3D's solids.*, which exec, describe and REST have).
export const isTyped = (method) => method.toolset !== 'admin' && !NOT_YET_TYPED.includes(areaOf(method.name))
