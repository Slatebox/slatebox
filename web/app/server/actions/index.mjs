// Every action the app serves. A package adds its actions here, one file per action.
import { createRegistry } from './registry.mjs'
import { slateComponents, slateComponentsFor } from './slate-schemas.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { keepsVersionsHere } from '../../imports/api/common/kept-versions-flag.mjs'
import { withKeptVersions } from '../slate-versions/contract-words.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import slatesGet from './slate-get.mjs'
import infographicActions from './infographics/index.mjs'
import { INFOGRAPHICS_HIDDEN, INFOGRAPHICS_OFF, infographicsHere, infographicsHiddenHere } from '../../imports/api/common/infographics/flag.mjs'
import roomActions from './rooms.mjs'
import { ROOMS_OFF, roomsHere } from '../../imports/api/common/rooms/flag.mjs'
import { SHARED_LINKS_OFF, sharedLinksHere } from '../../imports/api/common/shared-links/flag.mjs'
import { MICROSOFT_IMPORT_OFF, microsoftImportHere } from '../../imports/api/common/microsoft-import/flag.mjs'
import embedsGet from './embeds-get.mjs'
import slatesLive from './slate-live.mjs'
import slatesView from './slate-view.mjs'
import slatesCreate from './slate-create.mjs'
import slatesApplyOperations from './slate-operations.mjs'
import slatesIssueInvite from './slate-invite-issue.mjs'
import slatesRevokeInvite from './slate-invite-revoke.mjs'
import slatesProtectInvite from './slate-protect-invite.mjs'
import emailInviteActions from './slate-invite-email.mjs'
import huddleLinkActions from './huddle-link.mjs'
import slatesUpdateSettings from './slate-update-settings.mjs'
import slatesCopy from './slate-copy.mjs'
import takeNotesActions from './slate-take-notes.mjs'
import slatesExportMermaid from './slate-mermaid-export.mjs'
import slatesExport from './slate-export.mjs'
import linkActions from './links.mjs'
import slateCanvaActions from './slate-canva.mjs'
import slateEditableActions from './slate-editable.mjs'
import slatesImportMermaid from './slate-mermaid-import.mjs'
import securityActions from './slate-security.mjs'
import slatesImportDiagram from './slate-diagram-import.mjs'
import apiTokensList from './api-tokens-list.mjs'
import apiTokensCreate from './api-tokens-create.mjs'
import apiTokensRevoke from './api-tokens-revoke.mjs'
import instanceDescribe from './instance-describe.mjs'
import accountGet from './account-get.mjs'
import educationGet from './education-status.mjs'
import educationVerify from './education-verify.mjs'
import educationRequest from './education-request.mjs'
import educationStaffMode from './education-staff-mode.mjs'
import classroomActions from './classroom.mjs'
import execRun from './exec-run.mjs'
import execGet from './exec-get.mjs'
import aiGet from './ai-get.mjs'
import aiUpdate from './ai-update.mjs'
import aiCheck from './ai-check.mjs'
import aiControlActions from './ai-control-get.mjs'
import aiAuditList from './ai-control-audit.mjs'
import aiControlReset from './ai-control-reset.mjs'
import aiProviderActions from './ai-providers.mjs'
import aiKeyActions from './ai-keys.mjs'
import oauthIntegrationActions from './oauth-integrations.mjs'
import oauthClientActions from './oauth-clients.mjs'
import turnedOffAccountActions from './turned-off-accounts.mjs'
import aiModelActions from './ai-models.mjs'
import aiBindingActions from './ai-bindings.mjs'
import aiPromptActions from './ai-prompts.mjs'
import aiControlSetGlobal from './ai-control-set-global.mjs'
import presencePlan from './presence-plan.mjs'
import presenceStep from './presence-step.mjs'
import componentsList, { componentsGet } from './components-list.mjs'
import slatesCheckMove from './slate-check-move.mjs'
import { slatesUndo, slatesRedo } from './slate-undo.mjs'
import slateVersionActions from './slate-versions.mjs'
import teamTransfer from './team-transfer.mjs'
import teamScimActions from './team-scim.mjs'
import teamInvitationActions from './team-invitations.mjs'
import rosterActions from './rosters.mjs'
import { fontsList } from './fonts.mjs'
import { designActions } from './designs.mjs'
import { studioGate } from './studio-gate.mjs'
import shapeActions from './shapes.mjs'
import presentationActions, { presentationsLift } from './presentations.mjs'
import livePresentationActions from './presentations-live.mjs'
import slatesList from './slate-list.mjs'
import slatesDelete from './slate-delete.mjs'
import trashActions from './slate-trash.mjs'
import commentActions from './comments.mjs'
import agentTaskActions from './agent-tasks.mjs'
import agentSuggestionActions from './agent-suggestions.mjs'
import mediaActions from './media.mjs'
import photoActions from './photos.mjs'
import pictureActions from './pictures.mjs'
import { picturesCutOut } from './picture-cutout.mjs'
import photoLinkActions from './photo-links.mjs'
import { PHOTO_LINKS_OFF } from '../photos/links.mjs'
import { photoLinksOn } from '../../imports/api/common/photos/flag.mjs'
import libraryRead from './library-read.mjs'
import libraryPackage from './library-package.mjs'
import libraryAuthor from './library-author.mjs'
import libraryReview from './library-review.mjs'
import smartComponentDraftActions from './smart-components-draft.mjs'
import profileActions from './profile.mjs'
import personalActions from './personal.mjs'
import startTileActions from './start-tiles.mjs'
import auditActions from './audit.mjs'
import { ACTION_AUDIT } from '../audit/action-specs.mjs'
import { solidActions } from './solids/index.mjs'
import teamSsoActions from './team-sso.mjs'
import ltiActions from './lti.mjs'
import projectsList from './projects-list.mjs'
import projectsGet from './projects-get.mjs'
import projectsCreate from './projects-create.mjs'
import projectsUpdate from './projects-update.mjs'
import projectsDelete from './projects-delete.mjs'
import projectsSlates from './projects-slates.mjs'
import projectsMoveSlate from './projects-move-slate.mjs'
import projectsMoveSlates from './projects-move-slates.mjs'
import { teamFromSlate, teamTogetherCard } from './team-from-slate.mjs'
import projectItemActions from './projects-items.mjs'
import projectsSetView from './projects-set-view.mjs'
import projectsOrganize from './projects-organize.mjs'
import projectsAccess from './projects-access.mjs'
import projectsShare from './projects-share.mjs'
import attestationActions from './attestations.mjs'
import feedbackActions from './feedback.mjs'
import growthPromptActions from './growth-prompt.mjs'
import voteActions from './votes.mjs'
import brandActions from './brand.mjs'
import pendingCardActions from './pending-cards.mjs'
import ideaActions from './ideas.mjs'
import walkthroughActions from './walkthroughs.mjs'
import soundActions from './sound.mjs'
import { soundHere } from '../../imports/api/common/talk-sound-flag.mjs'
import learnActions from './learn.mjs'
import learnCourseActions from './learn-courses.mjs'
import learnEnrollActions from './learn-enroll.mjs'
import learnCheckActions from './learn-check.mjs'
import coursesRetentionActions from './courses-retention.mjs'
import learnCredentialActions from './learn-credentials.mjs'
import learnCertificateMoveActions from './learn-certificate-move.mjs'
import learnBuildActions from './learn-build.mjs'
import learnExerciseActions from './learn-exercise.mjs'
import learnPublicCapsActions from './learn-public-caps.mjs'
import learnPublicBuildActions from './learn-public-build.mjs'
import courseViewActions from './course-view.mjs'
import coursesPublishActions from './courses-publish.mjs'
import coursesReadActions from './courses-read.mjs'
import coursesMyActions from './courses-my.mjs'
import slateTrailActions from './slate-trail.mjs'
import { SOLID_PROMPT_IDS } from '../ai-control/prompts/index.mjs'

export const actions = [
  slatesGet,
  // oEmbed: the live slate in a frame, for a public or unlisted link or a published presentation (server/oembed)
  embedsGet,
  slatesLive,
  slatesView,
  slatesCreate,
  slatesApplyOperations,
  slatesIssueInvite,
  slatesRevokeInvite,
  // a password or an end date on the invitation link (server/link-protection)
  slatesProtectInvite,
  // invite by email: a person's click sends; an agent's call waits for the owner's Send (server/sharing/email-invites.mjs)
  ...emailInviteActions,
  slatesUpdateSettings,
  slatesCopy,
  // notes copied onto another slate, asked for in Ask Slatebox (slates.notesTo, slates.takeNotes)
  ...takeNotesActions,
  slatesExportMermaid,
  slatesExport,
  // one lasting link anyone can open, with every form of the slate behind it, and turning it off (server/shared-links)
  ...linkActions,
  // Save to > Canva for any slate, the person's own click (Agent places; server/canva/send.mjs)
  ...slateCanvaActions,
  ...slateEditableActions,
  slatesImportMermaid,
  ...securityActions,
  slatesImportDiagram,
  apiTokensList,
  apiTokensCreate,
  apiTokensRevoke,
  instanceDescribe,
  accountGet,
  // free Slatebox Pro for teachers and staff (server/education): Slatebox Cloud only
  educationGet,
  educationVerify,
  educationRequest,
  // Slatebox staff's educator mode (a preview; @slatebox.com verified primary address only)
  educationStaffMode,
  // Google Classroom for teachers: classes in, slates and Learn courses out as assignments, scores back (server/classroom)
  ...classroomActions,
  execRun,
  execGet,
  aiGet,
  aiUpdate,
  aiCheck,
  ...aiControlActions,
  aiAuditList,
  aiControlReset,
  ...aiProviderActions,
  ...aiKeyActions,
  ...oauthIntegrationActions,
  ...oauthClientActions,
  // accounts.turnedOff, accounts.turnOn: a self-hosted server's administrator turns an account on again
  ...turnedOffAccountActions,
  ...aiModelActions,
  ...aiBindingActions,
  ...aiPromptActions,
  aiControlSetGlobal,
  presencePlan,
  presenceStep,
  componentsList,
  componentsGet,
  slatesCheckMove,
  slatesUndo,
  slatesRedo,
  // a slate's automatic versions: list, read, restore (server/slate-versions)
  ...slateVersionActions,
  ...teamTransfer,
  ...teamInvitationActions,
  // SCIM for a team admin: tokens, groups mapped to roles, the departing members' recipient (server/scim)
  ...teamScimActions,
  // Slatebox Classes: a teacher's classes and a district's school rosters (server/roster)
  ...rosterActions,
  ...shapeActions,
  ...presentationActions,
  // presenting a slate live to everyone on it (Present to everyone here)
  ...livePresentationActions,
  // the huddle's link: where a person joins the call on a slate, on their own click (server/huddle/link.mjs)
  ...huddleLinkActions,
  slatesList,
  slatesDelete,
  // the trash: a deleted slate kept 30 days, restored or deleted for good (server/trash)
  ...trashActions,
  ...commentActions,
  ...agentTaskActions,
  ...agentSuggestionActions,
  ...mediaActions,
  // photos from the phone app (slates.addPhoto)
  ...photoActions,
  // public domain and CC0 pictures: pictures.search, slates.addPicture (server/pictures)
  ...pictureActions,
  // cut out a photo's background: made in the person's own browser, so an agent gets the link and the reason (cutOutHere)
  picturesCutOut,
  // photos added through a link, without an account; off by default (photoLinksGate)
  ...photoLinkActions,
  // The review routes and the more specific reads first: Express matches /library/{itemId} last.
  ...libraryReview,
  ...libraryAuthor,
  // library packages: /library/catalog, /library/package/{itemId}, /library/import, /library/remote (before /library/{itemId})
  ...libraryPackage,
  ...libraryRead,
  // build a smart component from plain words, on a builder slate (server/library/component-draft.mjs)
  ...smartComponentDraftActions,
  ...profileActions,
  // For you: ideas made for the person, from About you (server/personal)
  ...personalActions,
  // infographics: plan, make, read, change, export and send to Canva (docs/infographics-contract.md)
  ...infographicActions,
  // the start page's tiles, made by its use-case interview (server/start)
  ...startTileActions,
  // the activity log: the team page, the server admin's page and a SIEM's pull (server/audit)
  ...auditActions,
  // a team's single sign-on (Team settings > Sign-in & security; server/sso)
  ...teamSsoActions,
  // LTI 1.3: the LMSs that launch Slatebox, and the classes teachers open it from (server/lti)
  ...ltiActions,
  // projects: drives of slates people make, nest folders in and share (server/projects)
  projectsList,
  projectsGet,
  projectsCreate,
  projectsUpdate,
  projectsDelete,
  projectsSlates,
  projectsMoveSlate,
  projectsMoveSlates,
  // Team from a shared slate: the owner's one-time card, and the people live on a slate to their team and a project
  teamTogetherCard,
  teamFromSlate,
  // library items in a project: add one (a copy), list what a project holds by kind (server/actions/projects-items.mjs)
  ...projectItemActions,
  projectsSetView,
  ...projectsOrganize,
  projectsAccess,
  projectsShare,
  // signed-off diagram versions and diagram imports (server/attestations), free for everyone
  ...attestationActions,
  // Send feedback: ideas, problems and questions for the Slatebox team, or a self-hosted server's admin (server/feedback)
  ...feedbackActions,
  // the paid funnel: a next-step offer shown or chosen (the chat past the free agent allowance, the Business notices;
  // server/growth), counted on Slatebox Cloud only
  ...growthPromptActions,
  // dot voting and the shared timer on a slate (server/voting), free for everyone
  ...voteActions,
  // private ideas on a slate (server/ideas): a private round, revealed together, free for everyone
  ...ideaActions,
  // the team brand kit read, and put on a slate with a preview first (brand.mjs)
  ...brandActions,
  // an agent's handoff for what only its person may do: a sign-off, a send to a compliance tool (pending-cards.mjs)
  ...pendingCardActions,
  // walkthroughs on a slate (server/walkthroughs): a voice over the presentation, played back on the canvas
  ...walkthroughActions,
  // knowledge checks (server/learn): attempts graded on the server, answers kept apart from the board, free for everyone
  ...learnActions,
  // courses (server/learn/courses.mjs): a project's path of slates, a learner's progress, publishing a version
  ...learnCourseActions,
  ...learnEnrollActions,
  ...learnCheckActions,
  ...coursesRetentionActions,
  // certificates, assignments and the learners report (server/learn/certificates.mjs, assignments.mjs, report.mjs)
  ...learnCredentialActions,
  ...learnCertificateMoveActions,
  // building a course with the agent (server/learn/builder.mjs): outlines and step drafts the author keeps or discards
  ...learnBuildActions,
  // group exercises as lessons (server/learn/sessions.mjs): the facilitator's controls and a participant's part
  ...learnExerciseActions,
  // public courses (server/learn/public-caps.mjs): what a person can build and publish today, and the admin caps
  ...learnPublicCapsActions,
  // public courses (server/learn/public-builder.mjs): build a course by talking with the agent, a guest too
  ...learnPublicBuildActions,
  // show_course: a course draft or a published course inline in the conversation (server/mcp/course-view.mjs)
  ...courseViewActions,
  // public courses (server/learn/public-publish.mjs, course-moderation.mjs): publish, visibility, report, rate, feature
  ...coursesPublishActions,
  ...coursesReadActions,
  // My courses: in progress, finished, made, to find and to create, one read (the /courses/mine page)
  ...coursesMyActions,
  // nested slates: the trail above a slate and its parent (a course's drill-ins sit under their overview)
  ...slateTrailActions,
  // Join by phone (server/rooms): the host's side of a room people answer in from their phones
  ...roomActions,
  // the fonts, by feeling and use, for an agent (the design studio)
  fontsList,
  // finished designs to start from, a page checked, and where its file is made (the design studio)
  ...designActions,
  // the music and the sounds of a slate's presentation (server/sound), where they are on (createAppRegistry: sound)
  ...soundActions,
]

export const components = { ...slateComponents }

// extraActions: the enterprise actions (server/enterprise-loader.mjs), empty where enterprise code is locked.
// infographics: whether infographics.* run here (true or false, or a function asked on every call); by default this
// server's flag (SLATEBOX_INFOGRAPHICS or settings.infographics.on, flag.mjs). Off, they refuse with INFOGRAPHICS_OFF
// and are not available; the generated contract and clients still describe them (list() is every action).
/**
 * The infographics.* actions that work on an infographic slate that already exists (it is a slate): never behind the
 * generation switch (SLATEBOX_INFOGRAPHICS gates only making new ones: plan, create, update, hero, themes, Canva).
 */
export const SLATE_INFOGRAPHIC_ACTIONS = new Set(['infographics.get', 'infographics.facts.get', 'infographics.facts.update', 'infographics.relayout', 'infographics.export', 'infographics.fonts'])
export const infographicsGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : infographicsHere
  // hidden by the one switch (flag.mjs infographicsHiddenHere): every infographics.* action refuses, in words that say
  // they are coming back. Otherwise the paid generation pipeline only (§12): an infographic slate's facts, re-layout,
  // reading and exports work everywhere.
  return (action) => {
    if (!action.id.startsWith('infographics.')) return null
    if (infographicsHiddenHere()) return { status: 501, code: 'not_available', message: INFOGRAPHICS_HIDDEN }
    return !SLATE_INFOGRAPHIC_ACTIONS.has(action.id) && !isOn() ? { status: 501, code: 'not_available', message: INFOGRAPHICS_OFF } : null
  }
}
// rooms: whether rooms.* (Join by phone) run here, the same way; by default SLATEBOX_ROOMS or settings.rooms.on
// (imports/api/common/rooms/flag.mjs). Off, they refuse with ROOMS_OFF and are left out of every tool list.
export const roomsGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : roomsHere
  return (action) => (action.id.startsWith('rooms.') && !isOn() ? { status: 501, code: 'not_available', message: ROOMS_OFF } : null)
}
// microsoftImport: whether SharePoint and OneDrive's microsoft.* (enterprise/server/microsoft) run here, the same way; by
// default settings.connectors.microsoftImport.enabled (imports/api/common/microsoft-import/flag.mjs). Off (the default),
// they refuse with MICROSOFT_IMPORT_OFF and are left out of every tool list.
export const microsoftImportGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : microsoftImportHere
  return (action) => (action.id.startsWith('microsoft.') && !isOn() ? { status: 501, code: 'not_available', message: MICROSOFT_IMPORT_OFF } : null)
}
// solids: whether the schemas describe 3D (note key solid, slate key space3d); on unless the
// operator said no (imports/api/common/solids/flag.mjs), read once, as the registry is built. Off, a plan that sets
// either is refused with solids_off (slate-operations.mjs), and solids.check, solids.picture and solids.export are not in
// the registry at all, so no contract, client or description says a word of them. Nor do the two prompts of 3D, nor the
// kind of slate a list is asked for (slates.list, slate-kinds.mjs).
// sound: whether a presentation can have music and transition sounds (SLATEBOX_PRESENTATION_SOUND or settings.presentationSound.on), the
// same way: off, presentations.getSound, setSound and soundPart are not in the registry.
const withoutSolidPrompts = (action) => {
  const names = Object.entries(action.input?.properties ?? {}).filter(([, { enum: list } = {}]) => list?.some((id) => SOLID_PROMPT_IDS.includes(id)))
  if (!names.length) return action
  const properties = { ...action.input.properties, ...Object.fromEntries(names.map(([name, schema]) => [name, { ...schema, enum: schema.enum.filter((id) => !SOLID_PROMPT_IDS.includes(id)) }])) }
  return Object.freeze({ ...action, input: { ...action.input, properties } })
}
const withoutSolidKind = (action) => {
  if (action.id !== 'slates.list') return action
  const properties = Object.fromEntries(Object.entries(action.input.properties).map(([name, schema]) => [name, schema.description ? { ...schema, description: schema.description.replace(' 3d,', '') } : schema]))
  return Object.freeze({ ...action, input: { ...action.input, properties } })
}
// photoLinks: whether photoLinks.* (photos added through a link, without an account) run here, the same way; by default
// settings.design.photoLinks.on with the studio on (imports/api/common/photos/flag.mjs). Off (the default), they refuse with
// PHOTO_LINKS_OFF and are left out of what a surface lists.
export const photoLinksGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : () => photoLinksOn(globalThis.process?.env, globalThis.Meteor?.settings)
  return (action) => (action.id.startsWith('photoLinks.') && !isOn() ? { status: 501, code: 'not_available', message: PHOTO_LINKS_OFF } : null)
}
// design: whether what is part of the design studio runs here (studio-gate.mjs), the same way; by default SLATEBOX_DESIGN or
// settings.design.on.
// sharedLinks: whether links.* run here; by default unless settings.sharedLinks.enabled is false
// (imports/api/common/shared-links/flag.mjs). Turning one off and listing them always answer: what is open can be closed.
export const sharedLinksGate = (on) => {
  const isOn = typeof on === 'function' ? on : typeof on === 'boolean' ? () => on : sharedLinksHere
  return (action) => (['links.share', 'links.copy'].includes(action.id) && !isOn() ? { status: 501, code: 'not_available', message: SHARED_LINKS_OFF } : null)
}
// keptVersions: whether this server keeps a slate's versions by itself (it does unless the settings say slateVersions: false): then versions.* say so.
export const createAppRegistry = ({ extraActions = [], infographics, rooms, microsoftImport, solids = solidsHere(), design, photoLinks, sharedLinks, sound = soundHere(), keptVersions = keepsVersionsHere(), ...options } = {}) => {
  const served = sound ? actions : actions.filter((action) => !soundActions.includes(action))
  const said = (list) => (keptVersions ? list.map(withKeptVersions) : list)
  const gates = [infographicsGate(infographics), roomsGate(rooms), microsoftImportGate(microsoftImport), studioGate(design), photoLinksGate(photoLinks), sharedLinksGate(sharedLinks)]
  return createRegistry({ actions: [...said(solids ? [...served, ...solidActions, presentationsLift] : served.map(withoutSolidPrompts).map(withoutSolidKind)), ...extraActions], components: slateComponentsFor({ solids, design: typeof design === 'function' ? design() : design ?? designHere() }), scopes: API_TOKEN_SCOPES, auditSpecs: ACTION_AUDIT, gate: (action, call) => gates.reduce((off, gate) => off || gate(action, call), null), ...options })
}
