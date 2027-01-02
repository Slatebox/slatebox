// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The server half of outside agent connections. The MIT app calls register() once at start where
// enterprise code runs (web/app/server/enterprise-loader.mjs): on Slatebox Cloud, and on every
// self-hosted install whose build carries this code. Integrations are free on both.
// Everything here reaches the app only through `api`:
//   api.addActions([...])   one registry action = Meteor method + /api/v1 route + exec + MCP tool
//   api.addMethods({...})   plain Meteor methods (prefer actions)
//   api.addRoute({ method, path, handler })   e.g. GET /connectors/oauth/callback
//   api.onStartup(fn)
/* eslint-disable no-console */
// context: { edition, settings, unlocked, via: 'cloud'|'self-host', features, agentInvite, isUnlocked }
// where agentInvite is true unless the server-side kill switch settings.connectors.off is set, and
// isUnlocked() says whether enterprise code may still run (Cloud's key, checked hourly; always true
// on a self-hosted install; actions, methods and routes are already guarded by the app).
import { connectorActions, integrationActions, placeActions } from './actions.mjs'
import { BRINGS_IN, DOORS, placeOfCall, STUDENTS_MAY } from './student-apps.mjs'
import { connectLinkActions } from './connect-link.mjs'
import { galleryActions } from './gallery-admin.mjs'
import { integrationAppActions } from './integration-apps.mjs'
import { googleActions } from './google/actions.mjs'
import { slackActions } from './slack/actions.mjs'
import { linearActions } from './linear/actions.mjs'
import { syncedCardActions } from './synced-cards/actions.mjs'
import { miroActions } from './miro/actions.mjs'
import { microsoftActions } from './microsoft/actions.mjs'
import { microsoftRoutes } from './microsoft/routes.mjs'
import { darkRoute } from './microsoft/switch.mjs'
import { microsoftImportHere } from '/imports/api/common/microsoft-import/flag.mjs'
import { vantaActions } from './vanta/actions.mjs'
import { evidenceActions } from './evidence/actions.mjs'
import { slackRoutes } from './slack/routes.mjs'
import { slackRecipeIngest } from './recipes/vendors/slack/hand-off.mjs'
import { signInRoutes } from './routes.mjs'
import { registerTeamAddresses } from '../team-addresses/index.mjs'
import { registerRecipes } from './recipes/index.mjs'
import { azureOffered } from './infra/cloud-connect.mjs'
import { azureAdminConsentAnswer } from './infra/providers/azure.mjs'
import { registerInfraKubernetes } from './infra/kubernetes/index.mjs'
import { registerLive } from './live/index.mjs'
import { registerConnectHub, registerConnectInstall } from './connect-hub/index.mjs'
import { registerAgentPolicy } from './agent-policy/index.mjs'
import { registerTeamLearning } from './learn/index.mjs'
import { createCanvaHandoff } from './canva-handoff.mjs'
import { canvaImportActions, createCanvaImport } from './canva-import.mjs'
import { canvaActions } from './canva/actions.mjs'
import { setCanvaHandoff } from '/server/canva/send.mjs'
import { addForgetStep } from '/server/connections/steps.mjs'
import { forgetAppInEnterprise } from './forget-app.mjs'

// library.cloud: a self-hosted install receives Slatebox Cloud's approved Community integrations (cloud-library.mjs).
export const manifest = Object.freeze({ name: 'slatebox-enterprise', features: ['agents.invite', 'library.cloud'] })

// What a student account may do of all this, and where a call acts: the app asks before every action (enterprise-loader.mjs), and
// registers no route or socket that has not said how it treats them (DOORS).
export const studentApps = Object.freeze({ STUDENTS_MAY, BRINGS_IN, DOORS, placeOfCall })

export function register(api, context) {
  // What this code keeps because of an app a person connected goes when they disconnect it (./forget-app.mjs).
  addForgetStep(forgetAppInEnterprise)
  // Team addresses (<name>.slatebox.team) answer on Slatebox Cloud only, whatever the invited
  // agents' kill switch says; elsewhere their routes answer 404 (../team-addresses/index.mjs).
  registerTeamAddresses(api, context)
  // A team's agent policy (./agent-policy): what its admins let agents do for its members. It governs the
  // app's own agent and members' tokens too, so it does not wait on the invited agents' kill switch.
  registerAgentPolicy(api)
  // Team learning (./learn): the report across a team's courses, rules that assign courses and remind before a
  // certificate lapses, and certificates as compliance evidence. Team admins only; its own checks.
  // Its training and exercise evidence sends through the compliance tools service below (null while that is off).
  registerTeamLearning(api, { evidence: () => started?.evidence ?? null })
  // Recipes: agents that keep a project's slates up to date (./recipes). Their own switches.
  registerRecipes(api, context)
  // Kubernetes clusters for Living architecture's infrastructure view (./infra/kubernetes): a read-only
  // reporter in the cluster posts snapshots out. Off unless settings.infra.kubernetes.enabled.
  registerInfraKubernetes(api, context)
  // the connector service once it runs (null while invited agents are off: their kill switch)
  let started = null
  // Slatebox Live: the agent that builds a slate from a call (./live). Its own switch (settings.live.enabled).
  // Its Zoom pieces read the Zoom app and a person's Zoom connection from the connectors.
  registerLive(api, context, { connectors: () => started })
  // Slatebox Cloud Connect (./connect-hub, ./connect): off by default on Cloud and on installs.
  const connectHub = registerConnectHub(api, context, { connectors: () => started })
  registerConnectInstall(api, context, { connectors: () => started })
  // Nothing a person can reach is added while the kill switch is on.
  if (!context?.agentInvite) return
  const starting = () => Object.assign(new Error('Outside agents are starting. Try again in a moment.'), { status: 409, code: 'starting' })
  const running = () => {
    if (!started) throw starting()
    return started.service
  }
  // Canva, on its Connect API (./canva/): canva.status, canva.connect, canva.disconnect. Shows as "not set
  // up on this server yet" until an admin enters the Canva integration (Integration apps › Canva).
  api.addActions(canvaActions(() => {
    if (!started) throw starting()
    return started.canva
  }))
  // A save a person runs into their own account: the card their agent asked for is told what came of it (places.result).
  const saving = (principal, what, save) => (started ? started.service.placeSaving(principal, what, save) : save())
  // Send to Canva (infographics.sendToCanva) and Save to > Canva for any slate (slates.saveToCanva):
  // the person's own Canva connection imports the PowerPoint file as a design, or uploads the SVG as a
  // graphic (./canva-handoff.mjs).
  setCanvaHandoff(createCanvaHandoff(() => started?.canva ?? null, { saving, audit: (entry) => console.log('[canva]', JSON.stringify(entry)), refusal: context.appsRefusal }))
  // Import from Canva (canva.designs, canva.importDesign): the person's own Canva connection exports a
  // design as PowerPoint, read into notes, lines and frames by the app's own import (./canva-import.mjs).
  const canvaImport = createCanvaImport(() => started?.canva ?? null, { takeApart: (...file) => started.takeFileApart(...file), audit: (entry) => console.log('[canva]', JSON.stringify(entry)) })
  api.addActions(canvaImportActions(() => (started ? canvaImport : null)))
  // Outside agents: open servers (S2a) and servers that need sign-in (S2b):
  // connectors.list/discover/signIn/signInStatus/useKey/connect/disconnect/call. Keeping and
  // discarding what they suggest is the app's own suggestions.decide.
  api.addActions(connectorActions(running))
  // Integrations: connect once, invite onto any slate, standing rules (integrations.*).
  api.addActions(integrationActions(running))
  // The connect link (integrations.connectLink, get_connect_link) and the vendors Ask Slatebox can name
  // (integrations.connectables): where an integration stands and the page where the person connects it.
  api.addActions(connectLinkActions(() => {
    if (!started) throw starting()
    return started
  }))
  // Places: what connected agents offer in Slatebox's menus (places.list, places.run), the same entries
  // on every surface (enterprise/common/places.mjs).
  api.addActions(placeActions(running))
  // Google, native: connect once, save to Drive, export to Docs and Slides, bring files in (google.*).
  api.addActions(googleActions(() => {
    if (!started) throw starting()
    return started.google
  }, { saving }))
  // Slack, native on its Web API: connect in one click (slack.connect, slack.status). Its agent is asked
  // like any (connectors.call); its changes wait on cards.
  api.addActions(slackActions(() => {
    if (!started) throw starting()
    return started.slack
  }))
  // Linear, for recipes (its API with a refreshable grant): linear.connect, linear.status, linear.disconnect.
  api.addActions(linearActions(() => {
    if (!started) throw starting()
    return started.linear
  }))
  // Synced work cards: a board's cards as live Linear issues, both ways: cards.bind, cards.sync (bind_card, sync_cards).
  api.addActions(syncedCardActions(() => {
    if (!started) throw starting()
    return started.syncedCards
  }))
  // Import from Miro (its REST API, boards:read): miro.connect, status, boards, importBoard, disconnect.
  api.addActions(miroActions(() => {
    if (!started) throw starting()
    return started.miro
  }))
  // SharePoint and OneDrive (Microsoft Graph, read only): microsoft.connect, status, browse, importFile, disconnect.
  api.addActions(microsoftActions(() => {
    if (!started) throw starting()
    return started.microsoft
  }))
  // Where a Microsoft 365 admin's one-time approval for their organization lands (404 while the switch is off).
  for (const route of microsoftRoutes()) api.addRoute(darkRoute(route, microsoftImportHere))
  // Vanta, for evidence (a signed-off version into a Vanta document): vanta.status, vanta.connect,
  // vanta.disconnect, vanta.send, vanta.sent. Shows nowhere until an admin enters Vanta's app.
  api.addActions(vantaActions(() => {
    if (!started) throw starting()
    return started.vanta
  }))
  // Compliance tools: send a signed-off version to Vanta, Drata, Sprinto and the rest (evidence.*).
  api.addActions(evidenceActions(() => {
    if (!started) throw starting()
    return started.evidence
  }))
  // /admin/ai › Gallery: the invite gallery's cards, order and recipes (aiAgents, audited), the
  // Community cards (suggested integrations approved in the library's review queue) among them.
  api.addActions(galleryActions(() => {
    if (!started) throw starting()
    return started.findGallery
  }, async () => (started ? started.configured() : null), async () => (started ? started.community() : [])))
  // /admin/ai › Integration apps: the OAuth client id and secret of each vendor with no automatic
  // registration, entered by an administrator (the secret sealed, never returned; audited).
  api.addActions(integrationAppActions(() => {
    if (!started) throw starting()
    return started.integrationApps
  }))
  // Sign-in's own addresses: the client document, the popup's start and the fixed callback.
  for (const route of signInRoutes({
    signIn: () => {
      if (!started) throw starting()
      return started.signIn
    },
    origin: () => (started ? started.origin() : ''),
    userFor: async (req) => (started ? started.userFor(req) : null),
    personFor: async (req) => (started ? started.personFor(req) : null),
    // Add to Slack from Slack's side (the Marketplace's direct install link), and Slatebox to Zoom from
    // Zoom's (the listing's Direct Install URL)
    installers: {
      slack: () => {
        if (!started) throw starting()
        return started.slack.install()
      },
      zoom: () => {
        if (!started) throw starting()
        return started.zoomInstall.install()
      },
    },
    // A company's Microsoft administrator approved Slatebox for Azure (docs/infra-azure.md), where Azure is on
    ...(azureOffered(context.settings) && { adminConsent: azureAdminConsentAnswer }),
    // Zoom App Marketplace's own Add button: a code with no state (zoom-install.mjs)
    statelessInstall: (code) => {
      if (!started) throw starting()
      return started.zoomInstall.stateless(code)
    },
    // Slatebox Cloud Connect's broker (Cloud only): its states, on the same registered callback
    ...(connectHub && { connectCallback: connectHub.callback }),
    log: (entry) => console.log('[connectors]', JSON.stringify(entry)),
  })) api.addRoute(route)
  // What Slack calls (signed by its signing secret, checked first): events, the Send to slate
  // shortcut and /slatebox (slack/routes.mjs).
  for (const route of slackRoutes({
    slack: () => {
      if (!started) throw starting()
      return started.slack
    },
    events: { claim: (id, expiresAt) => (started ? started.slackEvents.claim(id, expiresAt) : Promise.resolve(false)) },
    // Recipes' message and reaction events (set by the recipe runtime once it starts; none while recipes are off).
    recipes: slackRecipeIngest,
    log: (entry) => console.log('[slack]', JSON.stringify(entry)),
  })) api.addRoute(route)
  api.onStartup(async () => {
    const { startConnectors } = await import('./meteor.js')
    started = startConnectors({ via: context.via, isUnlocked: context.isUnlocked || (() => true) })
  })
}
