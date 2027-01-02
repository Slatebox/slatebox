// Where the server reads which team a person is in now (users.orgId). They can be in several teams and change the current
// one in another tab, so a read of it is not what they meant, and not whether they are a member: an action for a team
// names that team (web/app/server/teams/named-team.mjs), and a membership is asked with teams/memberships.mjs isMemberOf.
// Every place that reads it is here with why the current team is the right one there. This goes red when
//   1. a method, a webhook or anything else on the server starts reading it and is not listed
//   2. a place listed here no longer reads it
// Places that check the team they were given by themselves (namedTeam, requireNamedTeam, inTeam) need no line.
// scripts/named-team.table.mjs says it for every method by its name; this one follows the code, whoever calls it.
// Run: node --test scripts/current-team.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const PLACES = [
  {
    why: 'It is how the current team is kept, changed or told: the memberships themselves.',
    at: {
      'teams/memberships.mjs': 'membershipsOf joinUpdate unlistedCurrent pointerMatch nextCurrent leaveUpdate membershipDisabledUpdate',
      'teams/teams-core.mjs': 'mine switchTo accept leave',
      'migrations/team-memberships-001.mjs': 'addTeamMemberships',
      'migrations/token-teams-001.mjs': 'giveTokensTheirTeam',
      'methods/organizations.js': 'createTeamFor createOrganization',
      'common/accounts.js': 'onCreateUser',
    },
  },
  {
    why: 'It reads the account for others, and changes nothing: each place that uses the team it finds is listed by itself.',
    at: {
      'account-review/meteor.js': 'accountOf',
      'actions/mount.js': 'loadUser pictureUser',
      'actions/shapes.mjs': 'shapePrincipal',
      'common/accounts.js': 'find',
      'common/team-person.js': 'teamPerson',
      'join-requests/core.mjs': 'load',
      'join-requests/meteor.js': 'view',
      'learn/meteor.js': 'teamIdsOf',
      'library/core.mjs': 'orgOf',
      'library/meteor.js': 'loadUser',
      'link-protection/live-recheck-meteor.js': 'teamOf',
      'methods/ai/ai-settings.js': 'loadUser',
      'methods/guest-handover.js': 'findMember',
      'methods/presentations.js': 'viewer',
      'oauth/core.mjs': 'currentTeam',
      'oauth/device.mjs': 'currentTeam',
      'personal/meteor.js': 'loadUser',
      'projects/core.mjs': 'caller',
      'projects/meteor.js': 'userOf',
      'projects/project-access.mjs': 'memberOf',
      'roster/service.mjs': 'person',
      'selfhost-options/meteor.js': 'signedIn teamOf',
      'shapes/meteor.js': 'principalOf',
      'sharing/share-recipients.mjs': 'recipients',
      'slate-versions/meteor.js': 'findUser',
      'sso/index.js': 'person',
      'teams/from-slate-meteor.js': 'team',
      'team-export/meteor.js': 'loadUser',
      'trash/meteor.js': 'inTeam',
      'voice/meteor.js': 'loadUser',
      'enterprise/server/agent-policy/meteor.js': 'orgOf',
      'enterprise/server/live/meteor.js': 'user',
    },
  },
  {
    why: 'It compares it with one team it was given (the thing\'s own, or the one asked for) and says no for any other; it never picks a team from it.',
    at: {
      'web/app/imports/api/common/slate-reports/offer.mjs': 'offersReport',
      'connections/meteor.js': 'isBack',
      'slate-reports/meteor.js': 'sameTeam',
      'web/app/imports/api/common/AuthManager.js': 'userHasClaim',
      'web/app/imports/api/common/architecture-public.mjs': 'viewerBarAnswer',
      'attestations/core.mjs': 'mayHaveAllFiles attest',
      'api-token-core.mjs': 'authorizeTokenForSlate',
      'teams/invited-rows.mjs': 'isMember rows which',
      'teams/own-team.mjs': 'standing',
      'actions/mount.js': 'listSlates',
      'teams/memberships.mjs': 'tokenTeamRefusal',
      'join-requests/core.mjs': 'joinState decide',
      'join-requests/meteor.js': 'isManager admit',
      'learn/assignments.mjs': 'assign',
      'link-protection/live-recheck-meteor.js': 'ask',
      'metering/pool.mjs': 'teamPool',
      'methods/organizations.js': 'deleteOwnTeam admitSlateGuest',
      'methods/team-invitations.mjs': 'deliverTeamInvitations',
      'methods/team-member-slates.js': 'removalTeam',
      'methods/workshop-rooms.js': 'accessTo',
      'permissions.js': 'update',
      'projects/api.mjs': 'createProjectsApi roleInItsTeam listSlates',
      'projects/core.mjs': 'share accountAt accessView',
      'projects/meteor.js': 'roleOf',
      'projects/project-access.mjs': 'roleIn',
      'roster/staff-reach-meteor.js': 'slateAdminOf',
      'scim/service.mjs': 'visibleUser applyRoles',
      'scim/deprovision.mjs': 'deprovisionPlan',
      'sharing/share-recipients.mjs': 'teammates',
      'sso/admin.mjs': 'ownConnection',
      'sso/index.js': 'startTry',
      'team-export/import-core.mjs': 'acceptJoin before',
      'team-export/transfer.mjs': 'openExport receiveMove confirmMove inviteMoved',
      'team-guard.mjs': 'removalRefusal',
      'enterprise/server/agent-policy/service.mjs': 'member',
      'enterprise/server/live/entitlement.mjs': 'liveAccess',
      'enterprise/server/live/meteor.js': 'isTeamAdmin',
      'enterprise/server/live/team-settings.mjs': 'role',
      'enterprise/server/live/transcripts.mjs': 'manages',
    },
  },
  {
    why: 'The team was named and checked before it gets here (by who calls it, on the same read of the person).',
    at: {
      'methods/organizations.js': 'deleteTeamOnly',
      'methods/organization-settings-core.mjs': 'save deletePreset',
      'sso/admin.mjs': 'record mayChange gateOn createTeamSso checkDomain',
      'team-export/transfer.mjs': 'startExport mover preflight listSlates openSlates onEnd',
      'methods/business.js': 'teamMember',
    },
  },
  {
    why: 'It shows the team they are in now, or what is that team\'s, and changes nothing.',
    at: {
      'actions/registry.mjs': 'refuseWaiting runAction', // (the words a refused token is answered with)
      'agents/meteor.js': 'admit', // (the same, for a task a token gave)
      'web/app/imports/api/common/offline-slates.mjs': 'teamlessGuest',
      'web/app/imports/api/common/signin-methods.mjs': 'emptyMistakeAccount',
      'actions/brand.mjs': 'kitFor',
      'actions/growth-prompt.mjs': 'refusal',
      'actions/slate-list.mjs': 'handler',
      'actions/slate-take-notes.mjs': 'handler', // (slates.notesTo: the slates a name may mean, the team's among them)
      'audit/service.mjs': 'readerScope',
      'business-billing.mjs': 'mayManageBusiness',
      'classroom/outside-search.mjs': 'teamOff',
      'education/meteor.js': 'classroomHint',
      'email/setup.js': 'teamNameOf',
      'growth/meteor.js': 'state',
      'instance/account-summary.mjs': 'summary',
      'metering/meteor.js': 'isTeamAdmin includedThisMonth keys.list meter.summary',
      'methods/ai/ai-settings-core.mjs': 'ownerFor holders view visibleFor choiceHolders',
      'methods/ai/ai-settings.js': 'isTeamAdmin',
      'methods/canvas-conversation.js': 'ownDrawings',
      'methods/iconPacks.js': 'visiblePacks get',
      'methods/nounProject.js': 'get',
      'methods/organizationSettings.js': 'read styleOfSlate',
      'methods/organizations.js': 'cancellationImplications getCancellationImplications get',
      'methods/pro.js': 'nudge',
      'methods/slates.js': 'listQuery getEmbedCode',
      'methods/users.js': 'getUsers extractUserAndOrgNamesByResetToken list',
      'oauth/meteor.js': 'context',
      'projects/core.mjs': 'get',
      'projects/meteor.js': 'publishProjects observe',
      'projects/project-access.mjs': 'readableDriveIds',
      'publications.js': '(top)',
      'selfhost-options/meteor.js': 'isTeamAdmin status',
      'sharing/named-on-links.mjs': 'namedOnLinks',
      'sharing/share-recipients.mjs': 'calledBy',
      'shapes/meteor.js': '(top)',
      'sso/admin.mjs': 'view get',
      'team-export/meteor.js': 'isTeamAdmin',
      'tips/meteor.js': 'state',
      'enterprise/server/connect-hub/meteor.js': 'teamFor',
      'enterprise/server/live/meteor.js': 'person gateOf slates',
      'enterprise/server/live/team-settings.mjs': 'teams',
    },
  },
  {
    why: 'Something new of the person\'s own lands in the team they are in now; nothing that is there already changes.',
    at: {
      'actions/mount.js': 'copyPresentation',
      'actions/slate-copy.mjs': 'copyDocument',
      'create-slate-api.mjs': 'create',
      'learn/course-publish.mjs': 'courseSlateDoc publish',
      'methods/canvas-conversation.js': 'drawForDesign drawFor designDrawings.keep put',
      'methods/creative-slates.js': 'creativeSlates.create',
      'methods/draw-link.js': 'keep',
      'methods/native-slate-save.mjs': 'saveNativeSlate',
      'methods/workshops.js': 'workshops.saveCanvas',
      'private-slate-document.mjs': 'privateSlateDocument',
      'projects/core.mjs': 'create movedEntry',
      'projects/place.mjs': 'checkPlacement',
      'enterprise/server/live/open.mjs': 'prepare',
      'enterprise/server/live/zoom/import.mjs': 'importMeeting',
      'enterprise/server/recipes/service.mjs': 'draft',
    },
  },
  {
    why: 'The look a new drawing starts with, from the team they are in now; it is only read.',
    at: {
      'actions/presentations.mjs': 'drawDeckSource',
      'actions/slate-diagram-import.mjs': 'drawOnto',
      'actions/slate-mermaid-import.mjs': 'importNew',
      'actions/slate-security.mjs': 'handler',
      'methods/presentations.js': 'forPlayer',
    },
  },
  {
    why: 'Which team pays for a request, and whose settings hold, is worked out here: the slate\'s team where they are in it, else the one the page shows. From then on orgId is the team that pays.',
    at: {
      'metering/meteor.js': 'poolFor routeFor refusalFlags',
      'metering/paying-team-meteor.js': 'payerOf',
      'metering/paying-team.mjs': 'pageTeamOf payerTeam asPayer',
      'teams/working-on-meteor.js': 'readThing rulingTeams',
      'teams/working-on.mjs': 'aboutOf',
    },
  },
  {
    why: 'What they use at this moment is paid by, counted for and written down for the team they are in at this moment.',
    at: {
      'methods/ai/processConversation.js': 'converse',
      'methods/ai/processScratch.js': 'processScratch',
      'methods/ai/processTemplateAugment.js': 'processTemplateAugment',
      'methods/ai/req.js': 'recordProviderTelemetry',
      'methods/design-swap.js': 'designSwap.start',
      'methods/openai.js': 'initUsage invokeTool continueConversation (top)',
      'methods/presentations.js': 'planAndKeep',
    },
  },
  {
    why: 'The log, a count of seats or a mail about what has happened: it says which team they were in and gives nothing.',
    at: {
      'audit/meteor.js': '(top) forStore',
      'lti/service.mjs': 'savePlatform',
      'methods/business.js': '(top)',
      'methods/cloudLinks.js': 'getCloudLink',
      'methods/guest-admission.mjs': 'recordGuestAdmission',
      'methods/pro.js': 'writePro',
      'social-signin/connect-core.mjs': 'connect merge disconnect',
      'sso/index.js': 'accountsHooks',
      'enterprise/server/live/meteor.js': 'zoomSignedIn retentionLookup',
      'enterprise/server/live/tracked.mjs': 'teamOf',
    },
  },
  {
    why: 'Who can be named or told: the people of the author\'s team and of the slate\'s, asked again for the slate itself.',
    at: {
      'methods/messages.js': 'mentionsOf recreateMessagesForComment',
    },
  },
  {
    why: 'A slate of a team is shared by name in that team only. One in no team: with someone who is in the team its owner is in now.',
    at: {
      'methods/slateAccess.js': 'configureMember',
    },
  },
  {
    why: 'It asks every team the person and the slate\'s owner are in, the current one among them, and changes nothing.',
    at: {
      'classroom/outside-search.mjs': 'refusal',
      'sound/facts.mjs': 'teamsOf',
      'teams/opens-meteor.js': 'inProject',
    },
  },
  {
    why: 'Whose brand kit goes on a slate: the slate\'s own team decides, and the team they are in counts only for their own slate that is in no team.',
    at: { 'teams/kit-team.mjs': 'kitTeam' },
  },
  {
    why: 'Whose look a slate\'s canvas and its presentation wear: the slate\'s own team\'s, else that of the team it was made in; the team its owner is in counts last.',
    at: { 'teams/look-team.js': 'lookTeamOf' },
  },
  {
    why: 'An open invitation is looked for in the team they are in now alone: one of another team is not found, and nothing changes.',
    at: { 'methods/users.js': 'invitationActor resend takeBack' },
  },
  {
    why: 'It names a person of their team, and changes only that person\'s name or unconfirmed address, while the right holds in that same team.',
    at: {
      'methods/users.js': 'updateUser',
    },
  },
  {
    why: 'The payment names what it is for; their team only says that they may ask about it.',
    at: {
      'methods/wallet.js': 'confirmTopUp',
    },
  },
  {
    why: 'The team comes from the directory, the class list or the import that asks, never from where the person is; their place in it is what is read.',
    at: {
      'roster/service.mjs': 'ownTeam teacherTeam firstOfTheirs joinTeam teamsAreFull leaveTeam missingOwners mayHaveMore classesOfWork copyForward bringBack',
      'scim/meteor.js': 'enableMembership disableMembership recipients',
      'scim/routes.mjs': 'handle',
      'scim/service.mjs': 'userResource',
      'sso/index.js': 'teamAdminEmails waysAfterTeam teamSwitchRefusal teamAdmins teamMembers keepsOwnSignIn',
      'team-export/export-core.mjs': 'members',
      'team-export/invite.mjs': 'invite',
      'team-export/meteor.js': 'askToJoin',
      'teams/end-roles.mjs': 'endRoles',
      'teams/leave-traces.mjs': 'endPausedSignOn endPausedSignOns formerTeamOf',
      'teams/turn-on-account.mjs': 'directoryTeamOf',
      'trash/meteor.js': 'teamsOwnedBy',
      'enterprise/server/learn/meteor.js': 'members adminTeams',
      'enterprise/server/recipes/meteor.js': 'offInTeamOf',
    },
  },
  {
    why: 'Whether they are in any team at all: a guest or a new account, before they are let in, made or removed.',
    at: {
      'common/guest-start.mjs': 'made',
      'methods/users.js': 'removeOwnAccount',
      'self-host-setup/guard.mjs': 'signUpRefusal',
      'self-host-setup/meteor.js': 'completeSetupWith defaultTeamId',
      'sso/accounts.mjs': 'teamToJoin',
      'sso/policy.mjs': 'mayCreateUser',
      'team-export/import-core.mjs': 'last',
    },
  },
  {
    why: 'It is the team a certificate was given in, kept with it as it moves to another account; no account is asked for its team.',
    at: {
      'learn/certificate-move.mjs': 'copyOf',
    },
  },
  {
    why: 'A public drawing in no project has no team of its own, so who asks to join asks its owner\'s team; that team\'s own managers answer.',
    at: {
      'join-requests/meteor.js': 'publicArchitecture',
    },
  },
]

// ---- the reader ----
// What has a team of its own for good is never an account. Everything else that is asked for its orgId is taken for one, so
// a new name is asked about and not passed over.
const THINGS = new Set(('slate board drive project connection install input platform instance doc aiOpts team record placement placed prepared session ' +
  'report fields grant membership claim token link group step place arch root move org entry opts uopts required spec mark server issued source output ' +
  'item row m one s held hit g t p i k e cert made to seat open pending found draft folder usage payer identity metadata slateBase newSlate exportedSlate ' +
  'full l d r f a b x').split(' '))
const CHECKS = /^(namedTeam|namedTeamOf|requireNamedTeam|inTeam)$/
const { parse } = createRequire(new URL('../web/app/package.json', import.meta.url))('@babel/parser')
const isFunction = (node) => /Function|ObjectMethod|ClassMethod/.test(node.type)
const nameOf = (node) => node?.name ?? node?.value ?? (node?.property ? nameOf(node.property) : undefined)
const bare = (node) => (/Await|Parenthesized/.test(node.type) ? bare(node.argument ?? node.expression) : node)
/** The last name of what is read: user in (await store.user).orgId. */
const last = (node) => {
  const it = bare(node)
  if (it.type === 'Identifier') return it.name
  return /MemberExpression/.test(it.type) ? (it.computed ? last(it.object) : nameOf(it.property)) : null
}
/** The named functions in a source that read an account's current team → { function: { lines, checks } }. */
function readers(source) {
  const found = {}
  const walk = (node, up) => {
    const callee = node.type === 'CallExpression' ? node.callee : null
    let hit = false
    if (/MemberExpression/.test(node.type) && !node.computed && node.property.name === 'orgId') hit = !THINGS.has(last(node.object))
    if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && node.init && node.id.properties.some((one) => nameOf(one.key) === 'orgId')) hit = !THINGS.has(last(node.init))
    // one account's row, read with its team: whatever the row is called afterwards
    if (callee && /MemberExpression/.test(callee.type) && /^find/.test(nameOf(callee.property) || '')) {
      const given = source.slice(callee.end, node.end)
      if (/\busers\b/i.test(source.slice(callee.start, callee.end)) && /\borgId: (1|true)\b/.test(given) && /_id|userId|\(\s*\w*[iI]d\b/.test(given)) hit = true
    }
    const checks = Boolean(callee && CHECKS.test(nameOf(callee) || '') && /orgId|current/.test(source.slice(callee.end, node.end)) && callee.name !== undefined)
    if (hit || checks) {
      const inside = up.map((one, i) => {
        if (!isFunction(one)) return null
        const held = up[i - 1]
        return nameOf(one.id) ?? nameOf(one.key) ?? (/Property|VariableDeclarator|Assignment/.test(held?.type) ? nameOf(held.id ?? held.key ?? held.left) : null)
      }).filter(Boolean).at(-1) ?? '(top)'
      const at = (found[inside] ??= { lines: [], checks: false })
      if (hit) at.lines.push(node.loc.start.line)
      at.checks ||= checks
    }
    for (const value of Object.values(node)) for (const one of Array.isArray(value) ? value : [value]) if (typeof one?.type === 'string') walk(one, [...up, node])
  }
  walk(parse(source, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true }).program, [])
  return Object.fromEntries(Object.entries(found).filter(([, at]) => at.lines.length))
}

test('every place on the server that reads the team a person is in now is listed with its reason, or checks the team it was given', () => {
  const root = new URL('../', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'web/app/server', 'web/app/imports/api/common', 'enterprise/server'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((file) => /\.m?js$/.test(file) && !/\/generated\//.test(file))
  const listed = PLACES.flatMap(({ at }) => Object.entries(at).flatMap(([file, names]) => names.split(' ').map((name) => `${file} › ${name}`)))
  assert.deepEqual(listed.filter((id, i) => listed.indexOf(id) !== i), [], 'listed twice')
  const met = new Set()
  const fresh = []
  for (const file of files) {
    const source = readFileSync(new URL(file, root), 'utf8')
    if (!source.includes('orgId')) continue
    for (const [name, { lines, checks }] of Object.entries(readers(source))) {
      const id = `${file.replace('web/app/server/', '')} › ${name}`
      if (listed.includes(id)) met.add(id)
      else if (!checks) fresh.push(`${id} (line ${lines.join(', ')})`)
    }
  }
  assert.deepEqual(fresh, [], 'an action for a team names it (server/teams/named-team.mjs), a membership is asked with isMemberOf (teams/memberships.mjs); otherwise list the place in PLACES, under the reason that is true of it')
  assert.deepEqual(listed.filter((id) => !met.has(id)), [], 'listed here, and does not read it any more')
  assert.ok(met.size > 200, `only ${met.size} places read`)
})

test('the reader finds a method, a webhook or a job that reads it, whatever the account is called', () => {
  const FOUND = {
    'a method': ['const method = {}; method["pay"] = async function pay() { const user = await Meteor.userAsync(); await charge(user.orgId) }', 'pay'],
    'by an optional read': ['async function refund(id) { const buyer = await load(id); return give(buyer?.orgId) }', 'refund'],
    'taken apart': ['async function give(id) { const { orgId } = await accountOf(id); return orgId }', 'give'],
    'a webhook, the row under another name': ['async function hook(event) { const row = await users.findOne({ _id: event.userId }, { projection: { orgId: 1 } }); return credit(row) }', 'hook'],
    'in an object': ['const jobs = { nightly: async () => { for (const person of await all()) await count(person.orgId) } }', 'nightly'],
  }
  for (const [what, [source, name]] of Object.entries(FOUND)) assert.deepEqual(Object.entries(readers(source)).map(([at, { checks }]) => [at, checks]), [[name, false]], what)
  assert.deepEqual(readers('const f = (slate) => slate.orgId'), {}, 'a slate\'s own team')
  assert.equal(readers('async function save(opts) { const user = await me(); requireNamedTeam(user.orgId, opts.teamId) }').save.checks, true)
})
