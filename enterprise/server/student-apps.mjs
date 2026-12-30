// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Student accounts reach no outside app (the rule: web/app/server/classroom/outside-apps.mjs). The app asks it before every
// action this module adds, so an action is refused to them unless it is named here: a new one is refused by itself.
// scripts/student-outside-apps.test.mjs reads these lists against every action there is.

/**
 * What a student account may still do, and why. The one place to read it: the test prints it (node --test
 * scripts/student-outside-apps.test.mjs), and an action that is on it without a reason fails there.
 */
export const STUDENTS_MAY_BECAUSE = Object.freeze({
  'It ends a connection.': [
    'connectors.disconnect', 'integrations.disconnect', 'canva.disconnect', 'linear.disconnect', 'miro.disconnect', 'microsoft.disconnect',
    'vanta.disconnect', 'evidence.disconnect', 'infra.kubernetes.disconnect', 'recipes.clouds.disconnect',
  ],
  'It stops, turns down or takes away something already there.': [
    'connectors.decline', 'recipes.pause', 'recipes.pauseMine', 'recipes.delete', 'recipes.revoke', 'recipes.hooks.remove', 'recipes.install.abandon',
    'live.zoom.stop', 'live.zoom.forget', 'live.zoom.unpair', 'live.transcript.delete',
  ],
  'It reads what Slatebox itself keeps of a connection or a recipe, so that it can be ended; no app is asked.': [
    'connectors.list', 'integrations.list', 'google.status', 'slack.status', 'canva.status', 'linear.status', 'miro.status', 'microsoft.status',
    'vanta.status', 'evidence.destinations', 'infra.kubernetes.list', 'recipes.mine', 'recipes.list', 'recipes.get', 'recipes.hooks.list',
    'recipes.runs', 'recipes.notesOn', 'recipes.syncedOn',
  ],
  'It reads whether Slatebox Live could listen here, or what it kept of a call: it starts, changes and sends nothing.': [
    'live.status', 'live.usage', 'live.me.get', 'live.team.get', 'live.admin.get', 'live.transcript.get', 'live.sessions.list', 'live.actions.list',
    'live.history', 'live.zoom.pairings',
  ],
  'It is a team\'s own report or rule: no outside app, and for the team\'s admins alone, which it checks itself.': [
    'teamAgentPolicy.get', 'teamAgentPolicy.set', 'learn.teamReport', 'learn.teamRules.get', 'learn.teamRules.set', 'learn.evidence.training',
    'learn.evidence.exercise', 'learn.evidence.list', 'learn.evidence.file', 'learn.evidence.schedules',
  ],
})
export const STUDENTS_MAY = Object.freeze(Object.values(STUDENTS_MAY_BECAUSE).flat())

/** What only brings something in: refused to a student account like the rest, but not on a class slate to a person with an account of their own. */
export const BRINGS_IN = Object.freeze([
  'canva.importDesign', 'google.importFile', 'google.attachFiles', 'microsoft.importFile', 'miro.importBoard', 'live.zoom.import',
])

// The row an id in an action's input names, and what that row says of the slate or the project it is about.
const ROWS = Object.freeze({
  connectionId: ['mcpConnections', { slateId: 1 }],
  cardId: ['mcpOutsideActions', { slateId: 1 }],
  attestationId: ['slateAttestations', { slateId: 1 }],
  instanceId: ['recipeInstances', { projectId: 1 }],
  hookId: ['recipeHooks', { projectId: 1, instanceId: 1 }],
  runId: ['recipeRuns', { projectId: 1, instanceId: 1 }],
  installId: ['recipeInstalls', { projectId: 1, instanceId: 1 }],
})
const RECIPE_CARD = ['recipeCards', { projectId: 1, instanceId: 1 }]
const LIVE_SESSION = ['liveSessions', { slateId: 1 }]
/** The names of an action's input that say where it acts. */
export const PLACES_IN_INPUT = Object.freeze(['shareId', 'slateId', 'projectId', 'sessionId', ...Object.keys(ROWS)])
/** What takes a row from one project to another, so that the two it names are not the same. */
export const APART = Object.freeze(['recipes.copyTo'])

function rowOf(actionId, name) {
  if (name === 'cardId' && actionId.startsWith('recipes.')) return RECIPE_CARD
  if (name === 'sessionId') return actionId.startsWith('live.') ? LIVE_SESSION : null
  return ROWS[name] || null
}

/**
 * Where a call acts, as far as its input says: { places: [{ shareId } | { slateId } | { projectId } | { row: true, slateId?, projectId? }], apart }.
 * Every place it names and every row's own, never the first alone. find(collection, id, fields) → the row or null.
 */
export async function placeOfCall(actionId, input, find) {
  const places = []
  for (const name of PLACES_IN_INPUT) {
    const id = input?.[name]
    if (typeof id !== 'string' || !id) continue
    if (['shareId', 'slateId', 'projectId'].includes(name)) {
      places.push({ [name]: id })
      continue
    }
    const row = rowOf(actionId, name)
    const found = row && await find(row[0], id, row[1])
    const projectId = found?.projectId || (found?.instanceId ? (await find('recipeInstances', found.instanceId, { projectId: 1 }))?.projectId : null)
    if (found?.slateId || projectId) places.push({ row: true, ...(found.slateId && { slateId: found.slateId }), ...(projectId && { projectId }) })
  }
  return { places, apart: APART.includes(actionId) }
}

/**
 * Every address (route) and socket this module adds, and what it says of student accounts. The loader registers none that is
 * not here (server/enterprise-loader.mjs), so a new one has to answer: it asks the rule, and where; or no student's account
 * comes there, because. scripts/student-outside-apps.test.mjs names the test that proves each one that asks.
 */
export const DOORS_ASK = Object.freeze({
  'POST /connectors/oauth/start': 'the sign-in, before the vendor\'s page opens (signin.mjs begin)',
  'GET /connectors/oauth/callback': 'the sign-in, before its code is used (signin.mjs finish)',
  'POST /connectors/oauth/again': 'the sign-in (signin.mjs again)',
  'POST /connectors/oauth/claim': 'the sign-in, before a held install is given to anybody (signin.mjs claimInstall)',
  'POST /connectors/connect/start': 'the broker on this server, before Slatebox Cloud is asked (connect/broker-client.mjs start)',
  'GET /connectors/connect/return': 'the broker on this server, before the handoff is fetched (connect/broker-client.mjs finish)',
  'POST /integrations/github/installed': 'the route, before its code is used (recipes/vendors/github/routes.mjs)',
  'POST /hooks/recipes/:hookId': 'the webhook\'s owner and the recipe\'s stand still (recipes/webhooks/inbound.mjs held)',
  'POST /integrations/github/events': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused)',
  'POST /integrations/google/watch': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused)',
  'POST /integrations/linear/events': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused)',
  'POST /integrations/microsoft/notify': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused)',
  'POST /integrations/microsoft/lifecycle': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused)',
  'POST /integrations/slack/events': 'the run it queues does nothing for a student account (recipes/runner.mjs ownerPaused); a pasted link is nobody\'s connection, and shows what anybody with it sees',
  'POST /integrations/slack/interactive': 'the Slack person\'s account here (slack/slack.mjs personOf)',
  'POST /integrations/slack/commands': 'the Slack person\'s account here (slack/slack.mjs personOf)',
  'POST /infra/k8s/snapshots': 'the cluster\'s owner (infra/kubernetes/intake.mjs held)',
  'POST /integrations/zoom/events': 'the starter, as the call starts and each minute (live/open.mjs vet and allowed)',
  'SOCKET /live/ws': 'the starter, at hello and each minute (live/open.mjs prepare and allowed)',
})
export const DOORS_WITHOUT_STUDENTS = Object.freeze({
  'It begins at the vendor with nobody signed in here, or only shows what was begun; claiming it asks.': [
    'GET /connectors/oauth/install/slack', 'GET /connectors/oauth/install/zoom', 'GET /connectors/oauth/claim',
  ],
  'It is an administrator\'s own set-up at the vendor, begun in Admin.': ['GET /integrations/github/manifest/callback', 'GET /integrations/microsoft/admin-consent'],
  'It is a page or a file with no account on it, that starts no connection.': [
    'GET /oauth/mcp-client.json', 'GET /integrations/github/installed', 'GET /live/optout/:id', 'POST /live/optout/:id', 'GET /live/notice', 'GET /zoom/panel',
  ],
  'It takes a code only connecting a cluster gives, which asks; what the cluster then sends is refused.': ['GET /infra/k8s/agent.yaml'],
  'Another Slatebox server signs it or began it, or it needs the token of a terminal\'s sign-in, which a student account is never given.': [
    'GET /api/v1/team-addresses/availability', 'GET /api/v1/team-addresses/self', 'POST /api/v1/team-addresses/self/connector-token',
    'POST /api/v1/team-addresses/self/rename-complete', 'DELETE /api/v1/team-addresses/self', 'GET /api/v1/team-addresses', 'POST /api/v1/team-addresses',
    'POST /api/v1/team-addresses/:id/rename', 'DELETE /api/v1/team-addresses/:id', 'POST /api/v1/team-addresses/:id/install-credential',
    'POST /connect/v1/installs', 'DELETE /connect/v1/installs/self', 'POST /connect/v1/installs/self/keys', 'GET /connect/v1/status', 'GET /connect/v1/usage',
    'POST /connect/v1/oauth/start', 'POST /connect/v1/oauth/handoff', 'POST /connect/v1/grants/:id/refresh', 'POST /connect/v1/grants/:id/revoke',
    'POST /connect/v1/grants/:id/forget', 'DELETE /connect/v1/subjects/:subject', 'POST /connect/v1/relay/chat/completions', 'GET /connect/v1/upgrade/prices',
    'POST /connect/v1/upgrade/checkout', 'POST /connect/v1/upgrade/confirm', 'GET /connect/v1/upgrade/license', 'POST /connect/v1/upgrade/seats',
    'GET /connect/consent', 'POST /connect/consent',
  ],
})
/** Every door that has answered. */
export const DOORS = Object.freeze([...Object.keys(DOORS_ASK), ...Object.values(DOORS_WITHOUT_STUDENTS).flat()])
