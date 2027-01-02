// Conversational parity: ONE table, one row per thing a person can do on the slate UI, with how Ask Slatebox does it
// by conversation and how an outside agent does it over MCP, exec and the API (owner, 2026-12-04: "all integration
// work should be conversational as well"). The source list is the conversational parity audit (slate menu, Present
// menu, toolbar and + Add, every integrations gallery card, the import.from / export.saveTo / present.menu /
// ask.suggest place entries, Linear, Miro, Zoom, compliance and Classroom). scripts/conversational-parity.test.mjs
// checks it against the gallery, the place entries, the registry, the advertised manifest and Ask Slatebox's intents.
//
// A row: { uiAction, where, actionId, askIntent, card, mcpTool, personOnlyReason?, handoff?, pending?,
//          galleryCard?, placeEntry? }
//   actionId          the registry action the UI runs (null only for a client-only step, which then needs a
//                     personOnlyReason). Every surface calls this same action.
//   askIntent         the Ask Slatebox intent: a chat-intents row (web/app/imports/api/common/chat-intents/, U1's
//                     INTENT_ROWS) or a route Ask Slatebox already has (route:*, BUILT_ROUTES below).
//   card              the chat card the intent answers with.
//   mcpTool           the typed MCP tool an outside agent calls (also an exec method and an API route).
//   personOnlyReason  why the step itself is the person's click (consent, sign-in, an outward write, their mic).
//   handoff           how the agent brings the person to that click: a link ('/integrations?connect=posthog'), an
//                     action that returns one or queues a card ('places.run'), or a chat card ('card:signoff').
//   pending           the unit that builds what is missing (a parity unit key). Missing parts of a pending row are
//                     reported, never a failure; parts that exist are checked like any row. Never mark a built row
//                     pending to make it pass: the test names pending rows that are already built.
//   galleryCard       the integrations gallery card the row covers (every card needs a row).
//   placeEntry        the place entry the row covers, '<card>.<key>' (every entry needs a row).
//   askPhrase         words a person types in Ask Slatebox for it (Library > Recipes rows: Ask Slatebox reads them as a
//                     recipe request, scripts/places-slice3.test.mjs checks each one routes there).

import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { DESIGN_ACTIONS } from '../web/app/imports/api/common/design/table.mjs'
import { DESIGN_ROWS } from '../web/app/imports/api/common/chat-intents/design.mjs'
import { VIDEO_REASON } from '../web/app/imports/api/common/chat-intents/export.mjs'
import { CUTOUT_REASON } from '../web/app/imports/api/common/chat-intents/cutout.mjs'

export const UNITS = Object.freeze({
  u1: 'u1-router-connect',
  u2: 'u2-import-pickers',
  u3: 'u3-export-save-to',
  u4: 'u4-share-present-live',
  u5: 'u5-facilitation',
})
const { u1, u2, u3, u4, u5 } = UNITS

// The routes Ask Slatebox already has, and the source that proves each (the test reads the files).
export const BUILT_ROUTES = Object.freeze({
  'route:draw': [['web/app/server/methods/ai/exec-chat.mjs', "const CHAT_METHODS = ['slates.get', 'slates.applyOperations']"], ['web/app/imports/ui/components/NativeCanvasConversation.jsx', "'canvasConversation'"]],
  'route:catalog': [['web/app/imports/ui/components/NativeCanvasConversation.jsx', "attach:{type:'catalog'"]],
  'route:recipe': [['web/app/imports/ui/components/NativeCanvasConversation.jsx', "nativeRequestKind(message)==='recipe'"]],
  'route:builder': [['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'builderDescription(board,message)']],
  'route:mention': [['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'routeMessage(message,']],
  'route:feedback': [['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'isFeedbackRequest(message)']],
})

const SLATE_MENU = [
  { uiAction: 'Rename the slate', where: 'Slate menu > Rename', actionId: 'slates.applyOperations', askIntent: 'route:draw', card: 'reply-with-undo', mcpTool: 'edit_slate' },
  { uiAction: 'Slate settings (grid, snap, mind map, auto-size)', where: 'Slate menu > Slate settings', actionId: 'slates.updateSettings', askIntent: 'settings', card: 'settings-changed', mcpTool: 'update_slate_settings' },
  { uiAction: 'Slate style (background, line color)', where: 'Slate menu > Slate style', actionId: 'slates.applyOperations', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'edit_slate' },
  { uiAction: 'Find a picture', where: 'Note bar > More > Picture', actionId: 'pictures.search', askIntent: 'pictures.find', card: 'pictures', mcpTool: null, personOnlyReason: 'Choosing a picture is by eye. An agent on the API calls pictures.search and slates.addPicture; their MCP tools wait for the next directory submission.', handoff: 'card:pictures' },
  { uiAction: 'Add a found picture', where: 'Note bar > More > Picture > a picture', actionId: 'slates.addPicture', askIntent: 'pictures.find', card: 'pictures', mcpTool: null, personOnlyReason: 'Choosing a picture is by eye. An agent on the API calls pictures.search and slates.addPicture; their MCP tools wait for the next directory submission.', handoff: 'card:pictures' },
  { uiAction: 'Look through the finished pages', where: 'New slate > Look through finished pages; Library > Designs', actionId: 'designs.start', askIntent: 'designs.look', card: 'ready', mcpTool: null, personOnlyReason: 'Choosing a page is by eye. An agent on the API lists them with designs.starters and starts one with designs.start; their MCP tools wait for the next directory submission.', handoff: 'card:ready' },
  { uiAction: 'Add your own photos (paste, drop, Photos, Replace)', where: '+ Add > Photos', actionId: 'slates.addPhoto', askIntent: 'photos.add', card: 'photos', mcpTool: null, personOnlyReason: 'The photos are on the person\'s own phone or computer. An agent that has a photo calls slates.addPhoto with it; its MCP tool waits for the next directory submission.', handoff: 'card:photos' },
  { uiAction: 'Let people add photos by link', where: 'Slate menu > Photos by link', actionId: 'photoLinks.start', askIntent: 'photos.link', card: 'photos', mcpTool: null, personOnlyReason: 'Off by default. The person sends the link and chooses the photos by eye; an agent on the API calls photoLinks.* and hands them the link. Its MCP tools wait for the next directory submission.', handoff: 'card:photos' },
  { uiAction: 'Start a vote', where: 'Slate menu > Run a session > Vote and timer', actionId: 'votes.start', askIntent: 'vote.start', card: 'vote', mcpTool: 'start_vote' },
  { uiAction: 'Reveal the votes', where: 'Slate menu > Run a session > Vote and timer', actionId: 'votes.reveal', askIntent: 'vote.reveal', card: 'vote', mcpTool: 'reveal_votes' },
  { uiAction: 'Summarize the votes', where: 'Voting bar > Summarize', actionId: 'votes.summarize', askIntent: 'vote.summarize', card: 'vote-timer', mcpTool: 'summarize_votes' },
  { uiAction: 'Set the timer', where: 'Slate menu > Run a session > Vote and timer', actionId: 'timer.set', askIntent: 'timer.set', card: 'timer', mcpTool: 'set_timer' },
  { uiAction: 'Private ideas round', where: 'Slate menu > Run a session > Private ideas', actionId: 'ideas.start', askIntent: 'ideas.start', card: 'private-round', mcpTool: 'start_private_round' },
  { uiAction: 'Reveal private ideas', where: 'Slate menu > Run a session > Private ideas', actionId: 'ideas.reveal', askIntent: 'ideas.reveal', card: 'private-round', mcpTool: 'reveal_private_round' },
  { uiAction: 'Bind a Linear card', where: 'Slate menu > Connect > Linear cards', actionId: 'cards.bind', askIntent: 'cards.bind', card: 'bind-card', mcpTool: 'bind_card' },
  { uiAction: 'Sync Linear cards', where: 'Slate menu > Connect > Linear cards', actionId: 'cards.sync', askIntent: 'cards.sync', card: 'bind-card', mcpTool: 'sync_cards' },
  { uiAction: 'Mark as reviewed (sign off)', where: 'Slate menu > Versions and sign-off > Mark as reviewed', actionId: 'slates.attest', askIntent: 'signoff', card: 'sign-off', mcpTool: 'list_signed_off_versions', personOnlyReason: 'A sign-off is the person\'s own attestation.', handoff: 'card:signoff' },
  { uiAction: 'Send to a compliance tool', where: 'Signed-off versions > Send', actionId: 'evidence.send', askIntent: 'evidence.send', card: 'evidence', mcpTool: 'evidence_destinations', personOnlyReason: 'Sending evidence is an outward write to the team\'s compliance tool.', handoff: 'card:evidence' },
  { uiAction: 'Versions', where: 'Slate menu > Versions and sign-off > Versions', actionId: 'versions.list', askIntent: 'versions.list', card: 'versions-picker', mcpTool: 'list_slate_versions' },
  { uiAction: 'Who changed what on a board', where: 'Slate menu > Versions > Changes', actionId: 'versions.list', askIntent: 'versions.list', card: 'versions-picker', mcpTool: 'list_slate_versions' },
  { uiAction: 'Restore a version', where: 'Slate menu > Versions and sign-off > Versions > Restore', actionId: 'versions.restore', askIntent: 'versions.restore', card: 'confirm', mcpTool: 'restore_slate_version' },
  // Make a course from a slate (owner 2026-12-10: team training from your own slates): the builder reads the slate
  // (modules from frames, notes with their ids, lines, linked slates) and talks the course through; publishing stays
  // the person's own separate step (courses.publish).
  { uiAction: 'Make a course from this slate', where: 'Slate menu > Make a copy or course > Make a course from this slate', actionId: 'courses.fromSlate', askIntent: 'courses.fromSlate', card: 'course', mcpTool: 'make_course_from_slate' },
  { uiAction: 'Copy link', where: 'Share; header > Copy link; slate menu > Copy link where the header has none', actionId: 'slates.issueInvite', askIntent: 'share.copyLink', card: 'share', mcpTool: 'create_slate_invite' },
  // The slate's link for anyone (Share > Link for anyone, Export > Copy link, the Shared links page): the link tools wait
  // behind one server setting while the directory listing is under review, and exec's say with them (heldTool).
  { uiAction: 'Make a link anyone can open', where: 'Share > Link for anyone, Export > Copy link', actionId: 'links.share', askIntent: 'links.share', card: 'links', mcpTool: 'share_slate_link' },
  { uiAction: 'See a slate\'s links', where: 'Share > Link for anyone', actionId: 'links.get', askIntent: 'links.get', card: 'links', mcpTool: 'get_slate_links' },
  { uiAction: 'Turn off a link', where: 'Share > Link for anyone, Shared links', actionId: 'links.turnOff', askIntent: 'links.turnOff', card: 'links', mcpTool: 'turn_off_slate_link' },
  { uiAction: 'See everything you share', where: 'Account menu > Shared links', actionId: 'links.list', askIntent: 'links.list', card: 'links', mcpTool: 'list_shared_links' },
  { uiAction: 'Export as Mermaid', where: 'Slate menu > Import and export > Mermaid', actionId: 'slates.exportMermaid', askIntent: 'export.mermaid', card: 'mermaid', mcpTool: 'export_mermaid' },
  { uiAction: 'Import Mermaid', where: 'Slate menu > Import and export > Mermaid', actionId: 'slates.importMermaid', askIntent: 'import.file', card: 'preview-keep-discard', mcpTool: 'import_mermaid' },
  { uiAction: 'Export PNG, PDF, SVG, Excalidraw, draw.io', where: 'Slate menu > Import and export > Export', actionId: 'exports.slate', askIntent: 'export.download', card: 'download', mcpTool: 'export_slate' },
  { uiAction: 'Export PowerPoint', where: 'Slate menu > Import and export > Export', actionId: 'exports.presentation', askIntent: 'export.download', card: 'download', mcpTool: 'export_presentation' },
  { uiAction: 'Export PowerPoint, editable notes', where: 'Slate menu > Import and export > Export', actionId: 'slates.editablePowerPoint', askIntent: 'export.download', card: 'download', mcpTool: 'export_infographic' },
  { uiAction: 'Export SVG for design tools, Copy for design tools', where: 'Slate menu > Import and export > Export', actionId: null, askIntent: 'export.download', card: 'download', personOnlyReason: 'Drawn in the browser from the slate open on the page; the copy is the person\'s own clipboard.', handoff: 'card:download' },
  { uiAction: 'Export PNG on a clear background or of the selected notes, PDF on a poster paper', where: 'Slate menu > Import and export > Export', actionId: null, askIntent: 'export.download', card: 'download', personOnlyReason: 'Drawn in the browser from the slate open on the page, and what is selected on it.', handoff: 'card:download' },
  { uiAction: 'Make a video of the presentation (MP4)', where: 'Present menu, presenter > More presenter options, or Slate menu > Import and export > Export: Save as video (MP4)', actionId: null, askIntent: 'export.video', card: 'video', mcpTool: null, personOnlyReason: VIDEO_REASON, handoff: 'card:video' },
  { uiAction: 'Import a diagram file (draw.io, Visio, Lucid, pptx, Excalidraw)', where: 'Slate menu > Import and export > Import a diagram; + Add > Boards', actionId: 'slates.importDiagram', askIntent: 'import.file', card: 'preview-keep-discard', mcpTool: 'import_diagram' },
  { uiAction: 'Embed', where: 'Slate menu > Import and export > Embed', actionId: 'embeds.get', askIntent: 'export.embed', card: 'embed', mcpTool: 'get_embed' },
  { uiAction: 'Copy notes to another slate', where: 'Cmd or Ctrl+C here and V there; on a phone Copy in the bar of a note, and + Add > Paste', actionId: 'slates.takeNotes', askIntent: 'notes.copyTo', card: 'copy-notes', mcpTool: null, personOnlyReason: 'The notes selected are the person\'s own screen. An agent that knows the notes calls slates.takeNotes; its MCP tool waits for the next directory submission.', handoff: 'card:copy-notes' },
  { uiAction: 'Make a copy', where: 'Slate menu > Make a copy or course > Make a copy', actionId: 'slates.copy', askIntent: 'slate.copy', card: 'reply-with-link', mcpTool: 'copy_slate' },
  { uiAction: 'Delete the slate', where: 'Slate menu > Delete', actionId: 'slates.delete', askIntent: 'slate.delete', card: 'confirm', mcpTool: 'delete_slate' },
  { uiAction: 'Restore from the trash', where: 'Dashboard > Trash', actionId: 'trash.restore', askIntent: 'trash.restore', card: 'trash', mcpTool: 'restore_slate' },
  { uiAction: 'Move to a project', where: 'Dashboard slate menu > Move', actionId: 'projects.moveSlate', askIntent: 'project.move', card: 'project-picker', mcpTool: 'move_slate_to_project' },
]

const PRESENT_MENU = [
  { uiAction: 'Make a presentation', where: 'Present', actionId: 'presentations.create', askIntent: 'present.create', card: 'present', mcpTool: 'create_presentation' },
  { uiAction: 'Present in 3D, or in 2D again', where: 'Present mode > 2D | 3D, and the mark of each step in the strip; More presenter options > Present in 3D, Calm motion', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Turn a scene, lean it, come closer', where: 'Present mode > Angle & light > Angle', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Light a scene: its look, the sun, strength, warmth', where: 'Present mode > Angle & light > Light', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Choose what is behind a scene', where: 'Present mode > Angle & light > Space', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Choose how the talk gets to a scene: glide or cut', where: 'Present mode > Angle & light > Move', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Use a scene on other steps', where: 'Present mode > Angle & light > Copy to steps', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Show a step once more, seen another way', where: 'Present mode > Angle & light > Add after', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Give a scene back to Slatebox', where: 'Present mode > Angle & light > Back to automatic', actionId: 'presentations.setLift', askIntent: 'present.lift', card: 'present', mcpTool: 'lift_presentation_steps' },
  { uiAction: 'Music & sounds', where: 'Present mode > Music & sounds; More presenter options > Music & sounds', actionId: 'presentations.setSound', askIntent: 'present.sound', card: 'present', mcpTool: 'set_presentation_sound' },
  { uiAction: 'Present on this screen', where: 'Present menu', actionId: null, askIntent: 'present.here', card: 'present', mcpTool: null, personOnlyReason: 'Presenting here is a view on the person\'s own screen; no server action.', handoff: 'card:present' },
  { uiAction: 'Present to everyone here', where: 'Present menu', actionId: 'presentations.live.start', askIntent: 'present.everyone', card: 'present', mcpTool: 'start_live_presentation' },
  { uiAction: 'Let people join by phone', where: 'Present menu > Join by phone', actionId: 'rooms.open', askIntent: 'rooms.open', card: 'room', mcpTool: 'open_room' },
  { uiAction: 'New room code', where: 'Present mode > room badge > New code', actionId: 'rooms.rotateCode', askIntent: 'rooms.rotateCode', card: 'room', mcpTool: 'rotate_room_code' },
  { uiAction: 'Ask the room', where: 'Present menu > Ask the room', actionId: 'rooms.ask', askIntent: 'rooms.ask', card: 'roomAsk', mcpTool: 'ask_the_room' },
  { uiAction: 'Record a walkthrough', where: 'Present > Walkthrough', actionId: 'walkthroughs.start', askIntent: 'walkthrough.record', card: 'walkthrough-recorder', mcpTool: 'list_walkthroughs', personOnlyReason: 'Recording uses the person\'s microphone.', handoff: 'card:walkthrough-recorder', pending: u4 },
]

const TOOLBAR = [
  { uiAction: 'Invite people', where: 'Toolbar > Invite people', actionId: 'slates.issueInvite', askIntent: 'share.invite', card: 'share', mcpTool: 'create_slate_invite' },
  { uiAction: 'Protect the invite link (password, end date)', where: 'Share > Link protection', actionId: 'invites.protect', askIntent: 'share.protect', card: 'share', mcpTool: 'protect_slate_invite' },
  { uiAction: 'Make private', where: 'Share dialog', actionId: 'slates.revokeInvite', askIntent: 'share.private', card: 'share', mcpTool: 'revoke_slate_invite' },
  { uiAction: 'Make public', where: 'Share dialog', actionId: null, askIntent: 'share.public', card: 'share', mcpTool: 'get_slate', personOnlyReason: 'A public slate is open to anyone on the web. Only its owner makes one, with a click in Share or on this card (slateAccess.configureLink); an agent gives them the slate\'s link.', handoff: 'card:share' },
  { uiAction: 'Add notes, text, lines and shapes', where: '+ Add', actionId: 'slates.applyOperations', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'edit_slate' },
  { uiAction: 'Set the words in a font', where: 'Note bar > More > Font', actionId: 'slates.applyOperations', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'edit_slate' },
  // the design studio, off by default: the shelf's search, which the chat and an agent have as fonts.list
  { uiAction: 'Find a font by feeling, use or language', where: 'Note bar > More > Font', actionId: 'fonts.list', askIntent: 'route:draw', card: 'reply', mcpTool: 'list_fonts' },
  { uiAction: 'Custom shape', where: '+ Add > Custom shape', actionId: 'shapes.generate', askIntent: 'shape.generate', card: 'preview-keep-discard', mcpTool: 'generate_shape', pending: u5 },
  { uiAction: 'Describe a drawing', where: '+ Add > Custom shape > Describe a drawing', actionId: 'drawings.create', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'draw_picture' },
  { uiAction: 'Draw art for a design (a kind of art, a picture slot, its colors and hand)', where: 'Picture slot > Draw a picture', actionId: 'drawings.create', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'draw_picture' },
  { uiAction: 'Use one of your drawings again', where: '+ Add > Custom shape > Describe a drawing > Your drawings', actionId: 'drawings.place', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'place_drawing' },
  { uiAction: 'Match a design\'s drawings to its colors', where: 'Change drawing > Match the design\'s colors', actionId: 'drawings.recolor', askIntent: 'route:draw', card: 'preview-keep-discard', mcpTool: 'recolor_drawings' },
  { uiAction: 'Rename, share or bring back one of your drawings', where: 'Your drawings > a drawing', actionId: 'drawings.update', askIntent: 'route:draw', card: 'reply', mcpTool: 'update_drawing' },
  { uiAction: 'Remove one of your drawings', where: 'Your drawings > a drawing > Remove', actionId: 'drawings.remove', askIntent: 'route:draw', card: 'reply', mcpTool: 'remove_drawing' },
  { uiAction: 'Find one of your drawings', where: 'Your drawings > Find a drawing', actionId: 'drawings.list', askIntent: 'route:draw', card: 'reply', mcpTool: 'list_drawings' },
  { uiAction: 'Comment', where: '+ Add > Comment', actionId: 'comments.add', askIntent: 'comments.add', card: 'comment', mcpTool: 'add_comment' },
  { uiAction: 'Boards and starters', where: '+ Add > Boards and starters', actionId: 'library.fork', askIntent: 'route:catalog', card: 'catalog', mcpTool: 'use_library_item' },
  { uiAction: 'Build a smart component', where: 'Builder slate', actionId: 'smartComponents.draft', askIntent: 'route:builder', card: 'preview-keep-discard', mcpTool: 'draft_smart_component' },
  { uiAction: 'Submit to the library', where: 'Library > Publish', actionId: 'library.submit', askIntent: 'library.submit', card: 'publish', mcpTool: 'submit_to_library' },
  { uiAction: 'Make an infographic', where: 'Make infographic', actionId: 'infographics.create', askIntent: 'route:draw', card: 'infographic-looks', mcpTool: 'create_infographic' },
  { uiAction: 'Undo', where: 'Corner dock', actionId: 'slates.undo', askIntent: 'undo', card: 'reply', mcpTool: 'undo_my_edit' },
  { uiAction: 'Redo', where: 'Corner dock', actionId: 'slates.redo', askIntent: 'redo', card: 'reply', mcpTool: 'redo_my_edit' },
  { uiAction: 'Invite an agent onto the slate', where: 'Presence pill > + Invite agent', actionId: 'integrations.invite', askIntent: 'integrations.invite', card: 'invite', mcpTool: 'invite_integration_to_slate' },
  { uiAction: 'Ask an invited agent', where: '@mention', actionId: 'connectors.call', askIntent: 'route:mention', card: 'agent-reply', mcpTool: 'ask_invited_agent' },
  { uiAction: 'Give an agent a task', where: 'Agent tasks panel', actionId: 'agentTasks.create', askIntent: 'route:mention', card: 'agent-reply', mcpTool: 'ask_agent' },
  { uiAction: 'Pause agents', where: 'Presence pill', actionId: 'agents.control', askIntent: 'agents.pause', card: 'agents-control', mcpTool: null, personOnlyReason: 'Pausing agents, or letting one edit directly, is the person\'s control over agents (agents.control is person-only).', handoff: 'card:agents-control', pending: u5 },
  { uiAction: 'Start a huddle', where: 'Bottom bar > Huddle', actionId: 'huddle.link', askIntent: 'huddle.start', card: 'huddle', mcpTool: null, personOnlyReason: 'Joining a call turns on the person\'s camera and microphone.', handoff: 'huddle.link' },
  { uiAction: 'Start Slatebox Live', where: 'canvas.live', actionId: 'live.open', askIntent: 'live.start', card: 'live', mcpTool: 'live_status', personOnlyReason: 'Listening to a call starts on the person\'s click.', handoff: 'card:live' },
  { placeEntry: 'zoom.zoom-meeting', uiAction: 'Turn a past Zoom meeting into a slate', where: '+ Add > Import > Zoom', actionId: 'live.zoom.import', askIntent: 'import.pick', card: 'picker', mcpTool: 'import_zoom_meeting' },
  { uiAction: 'Make a recipe', where: 'Slate menu > Make this a recipe', actionId: 'recipes.draft', askIntent: 'route:recipe', card: 'recipe', mcpTool: 'recipes_draft' },
  { uiAction: 'Pause a recipe', where: 'Project > Recipes', actionId: 'recipes.pause', askIntent: 'recipe.pause', card: 'recipe-status', mcpTool: 'recipes_pause', pending: u5 },
  { uiAction: 'Run a recipe now', where: 'Project > Recipes', actionId: 'recipes.run', askIntent: 'recipes.run', card: 'recipe-status', mcpTool: 'recipes_run' },
  { uiAction: 'My recipes', where: 'Project > Recipes', actionId: 'recipes.list', askIntent: 'recipes.list', card: 'recipe-status', mcpTool: 'recipes_list' },
  // Sync to GitHub, on every recipe (owner 2026-12-06): the wizard step and Settings turn it on through the same action
  { uiAction: 'Sync a recipe to GitHub (install wizard step)', where: 'Recipe install wizard > Sync to GitHub', actionId: 'recipes.setRepoSync', askIntent: 'recipes.repoSync', card: 'repo-sync', mcpTool: 'recipes_set_repo_sync' },
  { uiAction: 'Sync a recipe to GitHub (Settings)', where: 'Project > Recipes > Settings > Sync to GitHub', actionId: 'recipes.setRepoSync', askIntent: 'recipes.repoSync', card: 'repo-sync', mcpTool: 'recipes_set_repo_sync' },
  { uiAction: 'Check a repository for Sync to GitHub', where: 'Sync to GitHub > Repository', actionId: 'recipes.checkRepoSync', askIntent: 'recipes.repoSync', card: 'repo-sync', mcpTool: 'recipes_check_repo_sync' },
  { uiAction: 'Where a recipe syncs to', where: 'Project > Recipes > Settings > Sync to GitHub', actionId: 'recipes.repoSyncStatus', askIntent: 'recipes.repoSyncStatus', card: 'repo-sync', mcpTool: 'recipes_repo_sync_status' },
  { uiAction: 'Save to repo now', where: 'Project > Recipes card, Settings > Sync to GitHub, a synced slate', actionId: 'recipes.saveNow', askIntent: 'recipes.saveToRepo', card: 'recipe-status', mcpTool: 'recipes_save_now' },
  { uiAction: 'Turn off Sync to GitHub', where: 'Project > Recipes > Settings > Sync to GitHub > Turn off', actionId: 'recipes.setRepoSync', askIntent: 'recipes.repoSyncOff', card: 'repo-sync', mcpTool: 'recipes_set_repo_sync' },
  // "Ready to merge" (owner 2026-12-07): a sync pull request waiting for its person, the same everywhere; merging it is on GitHub
  { uiAction: 'See a pull request waiting for you (recipe card)', where: 'Project > Recipes card > Waiting for you', actionId: 'recipes.list', askIntent: 'recipes.pullRequestsWaiting', card: 'repo-sync', mcpTool: 'recipes_list' },
  { uiAction: 'See a pull request waiting for you (slate)', where: 'A synced slate > Synced chip, Kept up to date by > Waiting for you', actionId: 'recipes.list', askIntent: 'recipes.pullRequestsWaiting', card: 'repo-sync', mcpTool: 'recipes_list' },
  { uiAction: 'Open a waiting pull request from its notification', where: 'Notifications (the bell) > ready to merge', actionId: 'recipes.repoSyncStatus', askIntent: 'recipes.pullRequestsWaiting', card: 'repo-sync', mcpTool: 'recipes_repo_sync_status' },
  { uiAction: 'Apply the brand kit', where: 'Team settings > Branding', actionId: 'brand.apply', askIntent: 'brand.apply', card: 'preview-keep-discard', mcpTool: 'apply_brand_kit' },
  { uiAction: 'Create a project', where: 'Dashboard > New project', actionId: 'projects.create', askIntent: 'project.create', card: 'project', mcpTool: 'create_project', pending: u5 },
  { uiAction: 'Send feedback', where: 'Feedback button', actionId: 'feedback.send', askIntent: 'route:feedback', card: 'feedback', mcpTool: 'send_feedback' },
]

// The place entries gallery cards declare (enterprise/common/gallery.mjs card.places).
const PLACE_ENTRIES = [
  { placeEntry: 'canva.canva-design', uiAction: 'Save to Canva (design)', where: 'Export > Save to', actionId: 'slates.saveToCanva', askIntent: 'export.saveTo', card: 'save-to', mcpTool: 'run_place_action', personOnlyReason: 'An outward write to the person\'s Canva.', handoff: 'places.run' },
  { placeEntry: 'canva.canva-graphic', uiAction: 'Save to Canva (graphic)', where: 'Export > Save to', actionId: 'slates.saveToCanva', askIntent: 'export.saveTo', card: 'save-to', mcpTool: 'run_place_action', personOnlyReason: 'An outward write to the person\'s Canva.', handoff: 'places.run' },
  { placeEntry: 'canva.canva-import', uiAction: 'Import from Canva', where: 'Import a diagram > From Canva', actionId: 'canva.importDesign', askIntent: 'import.pick', card: 'picker', mcpTool: 'import_canva_design' },
  { placeEntry: 'googledrive.drive', uiAction: 'Save to Google Drive', where: 'Export > Save to', actionId: 'google.saveToDrive', askIntent: 'export.saveTo', card: 'save-to', mcpTool: 'google_save_to_drive' },
  { placeEntry: 'googledrive.gdocs', uiAction: 'Save to Google Docs', where: 'Export > Save to', actionId: 'google.exportDoc', askIntent: 'export.saveTo', card: 'save-to', mcpTool: 'google_export_doc' },
  { placeEntry: 'googledrive.gslides', uiAction: 'Save to Google Slides', where: 'Export > Save to', actionId: 'google.exportSlides', askIntent: 'export.saveTo', card: 'save-to', mcpTool: 'google_export_slides' },
  { uiAction: 'Send to Google Slides, an editable copy', where: 'Export > Send to', actionId: 'google.exportEditableSlides', askIntent: 'export.saveTo', card: 'save-to', personOnlyReason: 'An outward write to the person\'s Google Drive.', handoff: 'places.run' },
  { placeEntry: 'googledrive.gslides-p', uiAction: 'Make Google Slides', where: 'Present menu', actionId: 'google.exportSlides', askIntent: 'present.slides', card: 'place', mcpTool: 'google_export_slides' },
  { placeEntry: 'gamma.gamma-deck', uiAction: 'Make a Gamma version', where: 'Present menu', actionId: 'places.run', askIntent: 'present.gamma', card: 'place', mcpTool: 'run_place_action' },
  { placeEntry: 'gamma.gamma-doc', uiAction: 'Save to a Gamma doc', where: 'Export > Save to', actionId: 'places.run', askIntent: 'export.saveTo', card: 'place', mcpTool: 'run_place_action' },
  { placeEntry: 'gamma.gamma-web', uiAction: 'Save to a Gamma webpage', where: 'Export > Save to', actionId: 'places.run', askIntent: 'export.saveTo', card: 'place', mcpTool: 'run_place_action' },
  // Library > Recipes (library.recipe, agent places slice 3): a row opens the recipe's install wizard. Ask Slatebox drafts
  // the same recipe from words; an agent adds it with recipes_create (a draft until its person turns it on), and
  // places.run answers the install wizard's link to hand over.
  ...[
    ['github.github-architecture', 'Living architecture: code', 'Add a recipe that keeps our architecture diagram in step with the GitHub repo'],
    ['github.github-infrastructure', 'Living architecture: infrastructure', 'Add a recipe that keeps our infrastructure diagram in step with the GitHub repo'],
    ['linear.linear-roadmap', 'Live roadmap from Linear', 'Add a recipe: a live roadmap from our Linear projects'],
    ['linear.linear-cycle-board', 'Cycle board from Linear', 'Add a recipe: a cycle board from Linear'],
    ['linear.linear-release-map', 'Release map from Linear and GitHub', 'Add a recipe: a release map from Linear and GitHub'],
    ['slack.slack-decision-log', 'Decision log', 'Add a recipe: a decision log from our Slack channel'],
    ['slack.slack-timeline', 'Project timeline', 'Add a recipe: a project timeline from our Slack channel'],
    ['slack.slack-concepts', 'Concept map', 'Add a recipe: a concept map from our Slack channel'],
    ['slack.slack-digest', 'Weekly channel digest', 'Add a recipe: a weekly digest of our Slack channel'],
    ['googledrive.google-sheet-board', 'Sheet-backed live board', 'Add a recipe: a live board backed by our Google Sheet'],
    ['googledrive.google-design-doc', 'Design doc to diagram', 'Add a recipe: a diagram kept in step with our Google design doc'],
  ].map(([placeEntry, name, askPhrase]) => ({ placeEntry, uiAction: `Add the ${name} recipe`, where: 'Library > Recipes', actionId: 'recipes.create', askIntent: 'route:recipe', askPhrase, card: 'recipe', mcpTool: 'recipes_create', handoff: 'places.run' })),
  { placeEntry: 'gamma.gamma-ask', uiAction: 'Make a Gamma deck (suggested in Ask Slatebox)', where: 'Ask Slatebox (ask.suggest)', actionId: 'places.run', askIntent: 'ask.suggest', card: 'place', mcpTool: 'run_place_action', pending: u3 },
]

// Connecting a gallery card. OAuth sign-in and tool consent are the person's; the agent hands over a connect link.
const OAUTH_CARDS = ['github', 'linear', 'notion', 'atlassian', 'sentry', 'microsoft365', 'gmail', 'googlecalendar', 'googledocs', 'googlesheets', 'googlechat', 'miroboard', 'adobefirefly', 'replit', 'lovable', 'granola', 'asana', 'monday', 'clickup', 'trello', 'airtable', 'zapier', 'hubspot', 'stripe', 'posthog', 'gitlab', 'vercel', 'netlify', 'supabase', 'neon', 'cloudflare', 'digitalocean', 'ovhcloud', 'vultr', 'datadog', 'pagerduty', 'postman', 'v0', 'lucid', 'whimsical', 'webflow', 'framer', 'gamma', 'pitch', 'wix', 'dropbox', 'dropboxdash', 'box', 'zoom', 'calendly', 'todoist', 'coda', 'make', 'salesforce', 'typeform', 'attio', 'pipedrive', 'apollo', 'paypal']
const NO_SIGN_IN_CARDS = ['huggingface', 'deepwiki', 'context7', 'wolfram', 'firecrawl', 'exa', 'jina', 'parallel', 'microsoftlearn', 'cloudflaredocs']
const NATIVE = { googledrive: 'google.connect', slack: 'slack.connect', canva: 'canva.connect' }
const SIGN_IN = 'Sign-in and consent are the person\'s click in their own window.'
// /integrations?connect=<id> opens the walkthrough only for a gallery card with an MCP address (IntegrationsPage.jsx);
// a native connection (Google, Slack, Canva, Linear's synced cards) is handed over by integrations.connectLink.
const connectLink = (id) => `/integrations?connect=${id}`
const NATIVE_HANDOFF = 'integrations.connectLink'

const GALLERY_CARDS = [
  ...OAUTH_CARDS.map((id) => ({ galleryCard: id, uiAction: `Connect ${id}`, where: 'Integrations > card > Connect', actionId: 'connectors.signIn', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: connectLink(id) })),
  ...NO_SIGN_IN_CARDS.map((id) => ({ galleryCard: id, uiAction: `Add ${id}`, where: 'Integrations > card > Add', actionId: 'connectors.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'invite_agent' })),
  ...Object.entries(NATIVE).map(([id, actionId]) => ({ galleryCard: id, uiAction: `Connect ${id}`, where: 'Integrations > card > Connect', actionId, askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: NATIVE_HANDOFF })),
  { galleryCard: 'n8n', uiAction: 'Add your n8n', where: 'Integrations > n8n > Add', actionId: 'connectors.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'invite_agent' },
]

const INTEGRATIONS = [
  { uiAction: 'Connect Linear for synced cards and recipes', where: 'Integrations > Linear', actionId: 'linear.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: NATIVE_HANDOFF },
  { uiAction: 'Connect Miro to import boards', where: 'Import a diagram > Miro', actionId: 'miro.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: 'integrations.connectLink' },
  { uiAction: 'Connect a compliance tool (Drata, Sprinto and others)', where: 'Integrations > Compliance', actionId: 'evidence.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: 'A compliance tool\'s key or sign-in is the person\'s to give.', handoff: 'integrations.connectLink' },
  { uiAction: 'Connect Vanta', where: 'Integrations > Compliance > Vanta', actionId: 'vanta.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: 'integrations.connectLink' },
  { uiAction: 'Connect Google Classroom', where: 'Classes > Google Classroom', actionId: 'classroom.connect', askIntent: 'integrations.connect', card: 'connect', mcpTool: 'get_connect_link', personOnlyReason: SIGN_IN, handoff: 'integrations.connectLink' },
  { uiAction: 'Disconnect an integration', where: 'Integrations sheet > Disconnect', actionId: 'connectors.disconnect', askIntent: 'integrations.disconnect', card: 'disconnect', mcpTool: 'remove_agent' },
  { uiAction: 'Review an integration\'s tools and allow changes', where: 'Integrations sheet', actionId: 'integrations.allowChanges', askIntent: 'integrations.review', card: 'consent', mcpTool: 'integrations_review', personOnlyReason: 'Letting an integration change things is the person\'s consent.', handoff: '/integrations', pending: u1 },
  { uiAction: 'What is connected', where: 'Integrations page', actionId: 'integrations.list', askIntent: 'integrations.list', card: 'connected', mcpTool: 'list_integrations' },
  { placeEntry: 'miroboard.miro-import', uiAction: 'Import from Miro', where: 'Import a diagram > Miro', actionId: 'miro.importBoard', askIntent: 'import.pick', card: 'picker', mcpTool: 'import_miro_board' },
  // SharePoint and OneDrive (dark until settings.connectors.microsoftImport.enabled): not a gallery entry, and read only
  // by the person in their own session, so Ask Slatebox's picker card is the conversational path and no agent tool reads them.
  { uiAction: 'Import from SharePoint or OneDrive', where: 'Import a diagram > SharePoint or OneDrive', actionId: 'microsoft.importFile', askIntent: 'import.pick', card: 'picker', personOnlyReason: 'SharePoint and OneDrive files are read only by the person, in their own Slatebox session.', handoff: 'card:picker' },
  { uiAction: 'Connect Microsoft to import from SharePoint and OneDrive', where: 'Import a diagram > SharePoint or OneDrive', actionId: 'microsoft.connect', askIntent: 'import.pick', card: 'picker', personOnlyReason: SIGN_IN, handoff: 'card:picker' },
  { uiAction: 'Import a Google file (Doc, Sheet, Slides)', where: '+ Add > Import > Google', actionId: 'google.importFile', askIntent: 'import.google', card: 'google', mcpTool: 'import_google_file' },
]

// My courses (owner, 2026-12-05): the /courses/mine page's Continue and the page itself, by words and by agent.
const COURSES = [
  { uiAction: 'Open My courses (in progress, finished, made, to find)', where: 'Sidebar > My courses', actionId: 'courses.myCourses', askIntent: 'courses.mine', card: 'my-courses', mcpTool: 'get_my_courses' },
  { uiAction: 'Continue a course where I left off', where: 'My courses > Continue where you left off', actionId: 'courses.myCourses', askIntent: 'courses.continue', card: 'my-courses', mcpTool: 'get_my_courses' },
]

// Facts and sources on an infographic slate (native infographics): the panel's Edit and Re-lay out from facts, by words
// in Ask Slatebox (chat-intents/infographic-facts.mjs) and by an outside agent (MCP, exec and /api/v1: the same actions).
const INFOGRAPHIC_FACTS = [
  { uiAction: 'Change a fact or its source', where: 'Facts and sources > Edit', actionId: 'infographics.facts.update', askIntent: 'infographic.fact', card: 'fact-change', mcpTool: 'update_slate_fact' },
  { uiAction: 'Re-lay out from facts', where: 'Facts and sources > Re-lay out from facts', actionId: 'infographics.relayout', askIntent: 'infographic.relayout', card: 'infographic-relayout', mcpTool: 'relayout_infographic' },
]

// Team from a shared slate (2026-12-10): the owner's worked-together card on the canvas, when a second person is live,
// by words in Ask Slatebox (chat-intents/team.mjs: the same card) and by an outside agent (team_from_slate, exec
// team.fromSlate, POST /api/v1/slates/{shareId}/team: the same action, preview then confirm).
const TEAM_FROM_SLATE = [
  { uiAction: 'Add the people on a slate to my team', where: 'Worked-together card > Add to my team', actionId: 'team.fromSlate', askIntent: 'team.fromSlate', card: 'together-team', mcpTool: 'team_from_slate' },
  { uiAction: 'Start a project with a shared slate', where: 'Worked-together card > Start a project with this slate', actionId: 'team.fromSlate', askIntent: 'team.project', card: 'together-team', mcpTool: 'team_from_slate' },
]

// The design studio (2026-12-22): a line for each design action, read from the one table the bars, Ask Slatebox and the agent's
// list are made from (api/common/design/table.mjs), so an action added there without a sentence or a call fails here. What waits
// for files this server may not have (cut out) has its own line below: on a page of a design and off one it is the same card.
const DESIGN = DESIGN_ACTIONS.filter(({ needs }) => !needs).map(({ id, hand, says }) => {
  const { actionId, card, mcpTool, personOnlyReason } = DESIGN_ROWS.find((row) => row.intent === `design.${id}`)
  return { uiAction: `Design: ${says[0]}`, where: hand, actionId, askIntent: `design.${id}`, card, mcpTool, ...(personOnlyReason && { personOnlyReason, handoff: mcpTool ? 'places.run' : `card:${card}` }) }
})

// Cut out a photo: its bar's Cut out, by words, and for an agent with no page the link that opens the same card (pictures.cutOut,
// on exec, /api/v1, the client and the CLI, and by its name cut_out_picture).
const CUT_OUT = [
  { uiAction: 'Cut out a photo (remove its background)', where: 'Photo bar > Cut out; photo note > More > Cut out', actionId: 'pictures.cutOut', askIntent: 'picture.cutOut', card: 'cut-out', mcpTool: null, personOnlyReason: CUTOUT_REASON, handoff: 'card:cut-out' },
]

export const ROWS = Object.freeze([...SLATE_MENU, ...PRESENT_MENU, ...TOOLBAR, ...PLACE_ENTRIES, ...GALLERY_CARDS, ...INTEGRATIONS, ...COURSES, ...INFOGRAPHIC_FACTS, ...TEAM_FROM_SLATE, ...DESIGN, ...CUT_OUT].map((row) => Object.freeze(row)))
