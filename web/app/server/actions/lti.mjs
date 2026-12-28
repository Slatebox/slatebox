// LTI 1.3 (server/lti): LMSs that launch Slatebox, and the classes teachers launch it from.
//
// Registering an LMS (Admin > Integration apps) is for a server administrator, in the app only: an
// LMS is a new way in to sign people in, so no token, agent or tool adds or changes one (the same rule
// as a team's single sign-on, actions/team-sso.mjs). Reading the list is open to an administrator's
// token too. A teacher's classes and their class lists are on every surface (app, API, MCP, CLI).
// The content picker answers the LMS from the teacher's own browser, so it is in the app only.
// deps.lti is the running service (server/lti/meteor.js); it records its own lti.* log entries.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { requireAIControlAdmin } from './ai-control-get.mjs'
import { actorOf } from '../audit/recorder.mjs'
import { namedTeamOf } from '../teams/named-team.mjs'

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,40}$' }
const classId = { type: 'string', pattern: '^[A-Za-z0-9]{1,40}$', description: 'The class, as ltiClasses.list names it.' }
const url = { type: 'string', minLength: 8, maxLength: 1000 }
const recorded = { audit: { inside: 'server/lti records the lti.* entry for this change' } }

const service = (deps) => {
  if (!deps.lti) throw problem(503, 'unavailable', 'LTI is not set up on this server.')
  return deps.lti
}

const platformOut = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    product: { type: ['string', 'null'] },
    issuer: { type: 'string' },
    clientId: { type: 'string' },
    deploymentIds: { type: 'array', items: { type: 'string' } },
    authLoginUrl: { type: 'string' },
    authTokenUrl: { type: 'string' },
    keysetUrl: { type: 'string' },
    orgId: { type: ['string', 'null'] },
    via: { type: 'string', enum: ['dynamic', 'manual'] },
    enabled: { type: 'boolean' },
    lastLaunchAt: { type: ['string', 'null'] },
  },
}
const adminView = {
  type: 'object',
  description: 'Whether LTI can run here (it needs SLATEBOX_KEY_ENCRYPTION_KEY), the addresses an LMS administrator enters for Slatebox, and the LMSs registered. Nothing here is secret.',
  properties: {
    available: { type: 'boolean' },
    unavailableReason: { type: ['string', 'null'] },
    tool: {
      type: 'object',
      properties: { loginUrl: { type: 'string' }, launchUrl: { type: 'string' }, deepLinkUrl: { type: 'string' }, jwksUrl: { type: 'string' }, domain: { type: 'string' } },
    },
    platforms: { type: 'array', items: platformOut },
  },
  required: ['available', 'tool', 'platforms'],
}
const classOut = {
  type: 'object',
  properties: {
    classId: { type: 'string' },
    title: { type: 'string' },
    lms: { type: ['string', 'null'] },
    canReadList: { type: 'boolean', description: 'Whether the LMS shares this class\'s list with Slatebox.' },
    members: { type: 'integer' },
    students: { type: 'integer' },
    syncedAt: { type: ['string', 'null'] },
  },
  required: ['classId', 'title', 'canReadList', 'members', 'students'],
}
const classDetail = {
  type: 'object',
  properties: {
    ...classOut.properties,
    list: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string', enum: ['teacher', 'student', 'admin'] } }, required: ['name', 'role'] } },
    classroomReady: { type: 'boolean', description: 'Whether classroom mode is on here, so students may open Slatebox from the LMS.' },
    added: { type: 'integer' },
    updated: { type: 'integer' },
    removed: { type: 'integer' },
    complete: { type: 'boolean', description: 'false when the LMS\'s list ran past what one sync reads: nobody was removed.' },
    provisioned: { type: 'integer' },
  },
  required: ['classId', 'title', 'list', 'classroomReady'],
}

const admin = { toolset: 'admin', principals: ['person'], mounts: { ddp: true } }

export const ltiPlatformsGet = defineAction({
  id: 'ltiPlatforms.get',
  title: 'LMSs that launch Slatebox',
  description: 'Lists the LMSs (Canvas, Moodle, Schoology, Blackboard Learn, D2L Brightspace, Sakai) registered to launch Slatebox over LTI 1.3, and the addresses an LMS administrator enters for Slatebox. Administrators only.',
  toolset: 'admin',
  kind: 'read',
  scope: 'ai:admin:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/ai/control/lti/platforms', operationId: 'getLtiPlatforms' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: adminView,
  tool: { name: 'get_lti_platforms', title: 'Read the LMSs that launch Slatebox', description: 'Read which LMSs (Canvas, Moodle, Schoology, Blackboard, Brightspace, Sakai) may launch Slatebox here, and the addresses to enter in an LMS. Administrators only.' },
  handler: async (principal, _input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'read the LMSs that launch Slatebox')
    return service(deps).adminView()
  },
})

export const ltiPlatformsSave = defineAction({
  ...admin,
  ...recorded,
  id: 'ltiPlatforms.save',
  title: 'Register an LMS',
  description: 'For a server administrator, in the app: add an LMS by hand (its issuer, client id, deployment ids, sign-in, token and key set addresses), or change or turn off one. A new LMS belongs to the administrator\'s current team.',
  kind: 'write',
  successStatus: 200,
  input: {
    type: 'object',
    properties: {
      id,
      name: { type: 'string', maxLength: 80 },
      issuer: url,
      clientId: { type: 'string', minLength: 1, maxLength: 255 },
      deploymentIds: { type: 'array', maxItems: 50, items: { type: 'string', minLength: 1, maxLength: 255 } },
      authLoginUrl: url,
      authTokenUrl: url,
      authServer: { type: 'string', maxLength: 500 },
      keysetUrl: url,
      enabled: { type: 'boolean' },
    },
    required: ['issuer', 'clientId', 'authLoginUrl', 'authTokenUrl', 'keysetUrl'],
    additionalProperties: false,
  },
  output: adminView,
  handler: async (principal, input, ctx) => {
    const { deps } = ctx
    await requireAIControlAdmin(principal, deps, 'register an LMS')
    const user = await deps.loadUser(principal.userId)
    // a new one belongs to a team: the one the page shows. A change names the LMS, which keeps its team.
    const orgId = input.id ? user?.orgId || null : namedTeamOf(principal, ctx, user?.orgId, { here: true })
    return service(deps).savePlatform({ actor: actorOf(principal), input, orgId })
  },
})

export const ltiPlatformsRemove = defineAction({
  ...admin,
  ...recorded,
  id: 'ltiPlatforms.remove',
  title: 'Remove an LMS',
  description: 'For a server administrator, in the app: remove an LMS. Its launches stop at once, and its classes, class lists and grade links here are deleted. Accounts its people signed in with stay.',
  kind: 'write',
  destructive: true,
  successStatus: 200,
  input: { type: 'object', properties: { platformId: id }, required: ['platformId'], additionalProperties: false },
  output: adminView,
  handler: async (principal, input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'remove an LMS')
    return service(deps).removePlatform({ actor: actorOf(principal), platformId: input.platformId })
  },
})

export const ltiPlatformsMakeLink = defineAction({
  ...admin,
  ...recorded,
  id: 'ltiPlatforms.makeLink',
  title: 'Make an LMS registration link',
  description: 'For a server administrator, in the app: a one-time address to paste into an LMS that supports LTI Advantage Dynamic Registration (Canvas, Moodle, D2L Brightspace, Blackboard Learn, Sakai). Good for 7 days; the LMS it registers belongs to the administrator\'s current team.',
  kind: 'write',
  successStatus: 200,
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { url: { type: 'string' }, expiresAt: { type: 'string' } }, required: ['url', 'expiresAt'] },
  handler: async (principal, _input, ctx) => {
    const { deps } = ctx
    await requireAIControlAdmin(principal, deps, 'make an LMS registration link')
    const user = await deps.loadUser(principal.userId)
    namedTeamOf(principal, ctx, user?.orgId, { here: true })
    if (!user?.orgId) throw problem(400, 'invalid_request', 'Join or make a team first: the LMS belongs to a team.')
    return service(deps).makeRegistrationLink({ actor: actorOf(principal), orgId: user.orgId })
  },
})

const nameAsks = {
  type: 'object',
  properties: {
    asks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { ask: { type: 'string' }, lms: { type: 'string' }, now: { type: 'string', description: 'The name the LMS sends now.' }, was: { type: 'string', description: 'The name of the last launch.' } },
        required: ['ask', 'lms', 'now', 'was'],
      },
    },
  },
  required: ['asks'],
}

export const ltiPlatformsNames = defineAction({
  ...admin,
  id: 'ltiPlatforms.names',
  title: 'People an LMS sends under another name',
  description: 'For a server administrator, in the app: the people whose LMS sends another name than at their last launch. Each waits until somebody says whether they are the same person.',
  kind: 'read',
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: nameAsks,
  handler: async (principal, _input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'read who an LMS sends under another name')
    return service(deps).nameAsks()
  },
})

export const ltiPlatformsSetPerson = defineAction({
  ...admin,
  ...recorded,
  id: 'ltiPlatforms.setPerson',
  title: 'Say who a renamed person of an LMS is',
  description: 'For a server administrator, in the app: the same person under a new name (the account opens again), or a new person (their next launch makes an account of their own, and the account from before no longer opens from the LMS).',
  kind: 'write',
  successStatus: 200,
  input: { type: 'object', properties: { ask: { type: 'string', pattern: '^[0-9a-f]{32}$' }, same: { type: 'boolean' } }, required: ['ask', 'same'], additionalProperties: false },
  output: nameAsks,
  handler: async (principal, input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'say who a person of an LMS is')
    return service(deps).answerName({ actor: actorOf(principal), ask: input.ask, same: input.same })
  },
})

export const ltiClassesList = defineAction({
  id: 'ltiClasses.list',
  title: 'List LMS classes',
  description: 'The LMS classes (courses) you teach and have opened Slatebox from, with how many people Slatebox holds from each class list. Empty until an LMS is registered here.',
  toolset: 'classes',
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/lti/classes', operationId: 'listLtiClasses' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { classes: { type: 'array', items: classOut } }, required: ['classes'] },
  tool: { name: 'list_lti_classes', title: 'List your LMS classes', description: 'List the LMS classes (Canvas, Moodle, Brightspace and others) the person teaches and has opened Slatebox from, with the size of each class list.' },
  handler: async (principal, _input, { deps }) => ({ classes: deps.lti ? await deps.lti.classesFor(principal.userId) : [] }),
})

export const ltiClassesGet = defineAction({
  id: 'ltiClasses.get',
  title: 'Get an LMS class',
  description: 'One LMS class you teach: its name, the people in its class list (names and roles only) and whether students may open Slatebox from it yet (classroom mode).',
  toolset: 'classes',
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/lti/classes/{classId}', operationId: 'getLtiClass' } },
  input: { type: 'object', properties: { classId }, required: ['classId'], additionalProperties: false },
  output: classDetail,
  tool: { name: 'get_lti_class', title: 'Read an LMS class', description: 'Read one LMS class the person teaches: its class list (names and roles only) and whether students may open Slatebox from it yet.' },
  handler: async (principal, input, { deps }) => service(deps).getClass(principal.userId, input.classId),
})

export const ltiClassesSync = defineAction({
  id: 'ltiClasses.sync',
  title: 'Bring in an LMS class list',
  description: 'Reads the class list of an LMS class you teach from the LMS (LTI Names and Role Provisioning) and keeps it in Slatebox: new people added, changed names updated, people who left removed. The same list twice changes nothing.',
  toolset: 'classes',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/lti/classes/{classId}/sync', operationId: 'syncLtiClass' } },
  openWorld: true,
  changesNoSlate: true,
  idempotent: true,
  // a key is welcome but a repeat reads the list again: the same list changes nothing
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  ...recorded,
  input: { type: 'object', properties: { classId }, required: ['classId'], additionalProperties: false },
  output: classDetail,
  // destructiveHint true (tool-hint audit, 2026-12-08): people who left the LMS class are removed from it here.
  tool: { name: 'sync_lti_class', title: 'Bring in an LMS class list', description: 'Read the class list of an LMS class the person teaches from the LMS and keep it in Slatebox: people added, names updated, people who left removed.', annotations: { destructiveHint: true, openWorldHint: true } },
  handler: async (principal, input, { deps }) => service(deps).syncClass({ actor: actorOf(principal), userId: principal.userId, classId: input.classId }),
})

const pickerCommon = { toolset: 'classes', principals: ['person'], mounts: { ddp: true } }
const launchId = { type: 'string', pattern: '^[A-Za-z0-9]{1,40}$' }

export const ltiPickerChoices = defineAction({
  ...pickerCommon,
  id: 'ltiPicker.choices',
  title: 'LMS content picker: what to add',
  description: 'In the content picker an LMS opened (LTI Deep Linking): the slates and presentations you may add to the course.',
  kind: 'read',
  input: { type: 'object', properties: { launchId, q: { type: 'string', maxLength: 200 } }, required: ['launchId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      lms: { type: 'string' },
      course: { type: ['string', 'null'] },
      multiple: { type: 'boolean' },
      choices: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string' }, id: { type: 'string' }, title: { type: 'string' }, gradable: { type: 'boolean' } }, required: ['kind', 'id', 'title'] } },
    },
    required: ['lms', 'multiple', 'choices'],
  },
  handler: async (principal, input, { deps }) => service(deps).pickerChoices({ user: { _id: principal.userId }, launchId: input.launchId, q: input.q }),
})

export const ltiPickerRespond = defineAction({
  ...pickerCommon,
  id: 'ltiPicker.respond',
  title: 'LMS content picker: add to the course',
  description: 'Answers the LMS with what you picked: a signed LTI Deep Linking response your browser posts back to the LMS. The picker answers once.',
  kind: 'write',
  successStatus: 200,
  audit: { off: 'signs the content picker\'s answer for the LMS; nothing in Slatebox changes' },
  input: {
    type: 'object',
    properties: {
      launchId,
      picks: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: { type: 'object', properties: { kind: { type: 'string', enum: ['slate', 'presentation', 'course'] }, id: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,80}$' } }, required: ['kind', 'id'], additionalProperties: false },
      },
    },
    required: ['launchId', 'picks'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { url: { type: 'string' }, jwt: { type: 'string' } }, required: ['url', 'jwt'] },
  handler: async (principal, input, { deps }) => service(deps).pickerRespond({ user: { _id: principal.userId }, launchId: input.launchId, picks: input.picks }),
})

export default [ltiPlatformsGet, ltiPlatformsSave, ltiPlatformsRemove, ltiPlatformsMakeLink, ltiPlatformsNames, ltiPlatformsSetPerson, ltiClassesList, ltiClassesGet, ltiClassesSync, ltiPickerChoices, ltiPickerRespond]
