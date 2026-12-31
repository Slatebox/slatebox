// Conversational parity (owner, 2026-12-04): anything a person can do on the slate UI can also be
// done by plain conversation in Ask Slatebox. This is the one table of what a message asks for, read
// before the drawing model (NativeCanvasConversation.jsx send(): after an @mention, before the library,
// recipes and previews), so "connect to PostHog" shows a Connect card instead of becoming a note.
// MIT, pure (no Meteor), unit-tested: scripts/chat-intents.test.mjs, scripts/chat-transcripts/.
//
// A row: { intent, match(text, ctx) | patterns[], actionId, card, confirm?, personOnly?,
//          personOnlyReason?, mcpTool, cue? }
//   intent     what was asked, as a stable id ('integrations.connect')
//   match      (cleaned text, ctx) → { args, actionId?, card?, confirm? } or null; or patterns[]:
//              regular expressions whose named groups are the args
//   actionId   the registry action the card runs: the SAME action MCP, exec and the API call
//   card       the chat card kind (ui/components/chat-cards/index.jsx)
//   confirm    destructive: the card asks first, and nothing runs until the person confirms
//   personOnly the action is the person's own click (OAuth consent, an outward write); an agent gets a
//              link or a card to hand the person, never the action itself (personOnlyReason says why)
//   mcpTool    the typed MCP tool an outside agent uses for the same thing
//   reply      optional (args) → the turn's words above its card (intentReply), also what a voice session hears
//   guestReason optional: a guest gets no card, only the guest refusal with these words (guestIntentRefusal)
//   cue        optional: a message that cannot match without vendors unless it starts like this
//              (needsVendors: the page reads the gallery only when a message might name one)
// ctx: { vendors: the gallery's cards (integrations.connectables: id, name, say), verbs: PLACE_VERBS,
//        shareId }. Vendors and place verbs are data; no row has per-vendor code.
//
// Each area keeps its own file, so a unit adds rows by editing only its own: connect.mjs (connect,
// disconnect, what's connected, invite), import.mjs, export.mjs, share-present.mjs, facilitation.mjs, courses.mjs, education.mjs, classes.mjs.
import { cleanRequest } from './words.mjs'
import { CONNECT_ROWS } from './connect.mjs'
import { IMPORT_ROWS } from './import.mjs'
import { EXPORT_ROWS } from './export.mjs'
import { SHARE_PRESENT_ROWS } from './share-present.mjs'
import { FACILITATION_ROWS } from './facilitation.mjs'
import { COURSE_ROWS } from './course.mjs'
import { COURSES_ROWS } from './courses.mjs'
import { EDUCATION_ROWS } from './education.mjs'
import { CLASSES_ROWS } from './classes.mjs'
import { TEAM_ROWS } from './team.mjs'
import { COPY_NOTES_ROWS } from './copy-notes.mjs'

export { cleanRequest, foldName, resolveVendor, vendorNames } from './words.mjs'
export { agentsOnSlateForReply, notOnSlateReply, resolveSlateAgent, slateAgentsForIntents, slateNoteTexts } from './connect.mjs'

// Every area's rows: the one list of what Ask Slatebox can do by words (scripts/conversational-parity.test.mjs and
// scripts/conversational-guard.test.mjs read it).
export const INTENT_ROWS = [...CONNECT_ROWS, ...IMPORT_ROWS, ...EXPORT_ROWS, ...SHARE_PRESENT_ROWS, ...FACILITATION_ROWS, ...COURSE_ROWS, ...COURSES_ROWS, ...EDUCATION_ROWS, ...CLASSES_ROWS, ...TEAM_ROWS, ...COPY_NOTES_ROWS]

// The rows this file's matcher answers (connect, export). Import, share/present and facilitation rows keep their own
// matchers, each run earlier in NativeCanvasConversation send(): import-match.mjs matchImportIntent,
// share-present.mjs matchSharePresent, facilitation-match.mjs matchFacilitationIntent. Their rows read a context
// (import sources, rooms, Live) and words cleaned their own way, so they are never matched here.
// course: "turn my post into a course: https://..." (owner 2026-12-05), the Make it a course card
// My courses (courses.mjs: "show my courses", "continue my course") is answered here too.
// education: "I'm a teacher" (owner 2026-12-05), the Free for teachers card
// classes: "show my classes" (classes.mjs), the Classes card (classes.list), which opens the Classes page
// team: "add everyone here to my team", "make a project for this" (team.mjs), the worked-together card (team.fromSlate), first:
// its words are anchored and never name a vendor
// notes: "copy these three to my Launch slate" (copy-notes.mjs), the notes selected onto another slate (slates.takeNotes)
// pictures: "find a picture of a lighthouse" (pictures.mjs), the picture card (pictures.search, slates.addPicture)
// ready: "show me your newsletters" (ready.mjs), the finished pages (designs.start)
// photos: "add my photos", "let guests add photos" (photos.mjs), the photos card (slates.addPhoto, photoLinks.*)
// design: the changes to a page of a design (design.mjs), read only where the page hands its reading in
export const ROUTED_ROWS = [...TEAM_ROWS, ...COPY_NOTES_ROWS, ...CONNECT_ROWS, ...EXPORT_ROWS, ...COURSE_ROWS, ...COURSES_ROWS, ...EDUCATION_ROWS, ...CLASSES_ROWS]

/** The studio's rows (studio-rows.mjs hands them in), or the pictures' alone (picture-rows.mjs), each once: a page's changes are read before
 *  export, pictures and photos last. */
export function joinStudioRows({ design = [], pictures = [], photos = [], ready = [] }) {
  const [first, last] = [design, [...pictures, ...photos, ...ready]].map((rows) => rows.filter((row) => !INTENT_ROWS.includes(row)))
  INTENT_ROWS.push(...first, ...last)
  ROUTED_ROWS.splice(ROUTED_ROWS.indexOf(EXPORT_ROWS[0]), 0, ...first)
  ROUTED_ROWS.push(...last)
}

/** A matched intent, or null where this person's request goes to the agent instead: a student gets no picture card. */
export const intentForPerson = (intent, { student = false } = {}) => (student && intent?.intent === 'pictures.find' ? null : intent)

function rowMatch(row, text, ctx) {
  if (typeof row.match === 'function') return row.match(text, ctx) || null
  for (const pattern of Array.isArray(row.patterns) ? row.patterns : []) {
    const found = pattern.exec(text)
    if (found) return { args: { ...(found.groups || {}) } }
  }
  return null
}

// A row's match as matchChatIntent answers it: the row's fields, any the match overrides.
function shapeOf(row, found) {
  const personOnly = Boolean(found.personOnly ?? row.personOnly)
  const reason = found.personOnlyReason || row.personOnlyReason
  return {
    intent: row.intent,
    actionId: found.actionId || row.actionId,
    card: found.card || row.card,
    args: { ...(found.args || {}) },
    confirm: Boolean(found.confirm ?? row.confirm),
    personOnly,
    ...(personOnly && reason && { personOnlyReason: reason }),
    mcpTool: found.mcpTool || row.mcpTool || null,
  }
}

/**
 * What a chat message asks for, or null (the message goes on as it does today: library, recipe,
 * board or drawing). → { intent, actionId, card, args, confirm, personOnly, mcpTool } (and
 * personOnlyReason for a personOnly row).
 */
export function matchChatIntent(text, ctx = {}, rows = ROUTED_ROWS) {
  const clean = cleanRequest(text)
  if (!clean) return null
  const context = { vendors: [], verbs: [], ...(ctx || {}) }
  for (const row of rows) {
    let found = null
    try {
      found = rowMatch(row, clean, context)
    } catch {
      // a row that throws matches nothing: the next row is tried
      found = null
    }
    if (found) return shapeOf(row, found)
  }
  return null
}

/** Whether a message might name a vendor, so the page reads the gallery (once) before matching it. */
export function needsVendors(text, rows = ROUTED_ROWS) {
  const clean = cleanRequest(text)
  return Boolean(clean) && rows.some((row) => row.cue instanceof RegExp && row.cue.test(clean))
}

/** The words Ask Slatebox says above an intent's card (its row's reply, else a plain line). */
export function intentReply(found, rows = ROUTED_ROWS) {
  const row = found && rows.find((r) => r.intent === found.intent)
  try {
    const said = typeof row?.reply === 'function' ? row.reply(found.args || {}) : ''
    if (typeof said === 'string' && said.trim()) return said.trim()
  } catch {
    // a row's words that fail fall back to the plain line
  }
  return 'Here it is.'
}

/**
 * A guest's refusal for an intent whose row is for members only (its guestReason): { error: 'guest', reason }, the
 * shape the server's guest refusal has (guest-save.mjs isGuestRefusal), so the conversation shows Save your work in
 * place of the card and runs the request again once the guest has saved. null for a member or any other row.
 */
export function guestIntentRefusal(found, guest, rows = ROUTED_ROWS) {
  if (!guest || !found) return null
  const row = rows.find((r) => r.intent === found.intent)
  return typeof row?.guestReason === 'string' && row.guestReason ? { error: 'guest', reason: row.guestReason } : null
}

/** An intent as a conversation keeps it on this device (localStorage): its fields only, checked again when read back. */
export function storedIntent(value) {
  if (!value || typeof value !== 'object' || typeof value.intent !== 'string' || typeof value.card !== 'string' || !/^[a-z][a-z-]{0,30}$/.test(value.card)) return null
  const args = {}
  for (const [key, arg] of Object.entries(value.args && typeof value.args === 'object' ? value.args : {}).slice(0, 12)) {
    if (/^[A-Za-z][A-Za-z0-9]{0,30}$/.test(key) && ['string', 'number', 'boolean'].includes(typeof arg)) args[key] = typeof arg === 'string' ? arg.slice(0, 200) : arg
  }
  return {
    intent: value.intent.slice(0, 60),
    actionId: typeof value.actionId === 'string' ? value.actionId.slice(0, 80) : '',
    card: value.card,
    args,
    confirm: value.confirm === true,
    personOnly: value.personOnly === true,
    mcpTool: typeof value.mcpTool === 'string' ? value.mcpTool.slice(0, 64) : null,
  }
}
