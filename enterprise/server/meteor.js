// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of outside agents: the collections, the publication every screen on a slate
// reads (its invited agents; their live suggestions are the app's own, agentSuggestions.forSlate),
// and the real dependencies of the service:
// mcpFetch, Slatebox's model (settings.ai.use.connectors, falling back to the conversation's
// choice), the metered request, the registry (as the agent, with the inviter's rights) and
// presence; and sign-in (S2b): the vault (mcpCredentials, sealed under the app's master key), the
// sign-in flows (mcpSignins, 10 minutes, used once) and automatic registrations (mcpClients).
// Loaded at server start wherever enterprise code runs (Cloud, and every self-hosted install whose
// build carries it) unless the kill switch settings.connectors.off is on (index.js).
/* eslint-disable no-console */
import { Meteor } from 'meteor/meteor'
import { singleton } from '/server/singleton'
import { appsHeld, appsRefusal, outsideApps } from '/server/classroom/outside-apps-meteor'
import { addReviewSource } from '/server/account-review/meteor'
import { pagedById } from './paged-rows.mjs'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Mongo } from 'meteor/mongo'
import { Accounts } from 'meteor/accounts-base'
import { ServiceConfiguration } from 'meteor/service-configuration'
import { createAppRegistry } from '/server/actions/index.mjs'
import { tokenLike } from '/server/actions/principal.mjs'
import { deps, idempotency, limiter, quota } from '/server/actions/mount'
import { deckGivenOut, publishedDeckOf } from '/server/methods/presentations'
import { deckSlateFields } from '/server/oembed/meteor'
import { checkCopies } from '/server/learn/check-copy-meteor'
import { sessionAuthorization } from '/server/exec/conversation.mjs'
// Imported before the registry is built: it puts the suggestion store on deps (deps.suggestions),
// so the agent's saves become live suggestions like every other agent's.
import { suggestions as suggestionStore } from '/server/agents/suggestions-meteor.js'
import { waitingActions } from '/server/agents/suggestions.mjs'
import { presentationRights, resolvePresentationSlate } from '/server/methods/creative-slates'
import { keepSlateReadable } from '/server/link-protection/live-recheck-meteor'
import req from '/server/methods/ai/req'
import { runAIAction } from '/server/metering/context.mjs'
import { workOn } from '/server/teams/working-on.mjs'
import { presence } from '/server/presence/meteor'
import { firstNameOf, sanitizeClientName } from '/imports/api/common/agent-label.mjs'
import { AIAgents, LibraryItems, Slates } from '/imports/api/common/models'
import { SHARE_IMAGE_FIELDS, slateShareText } from '/server/common/share-image.mjs'
import { pictureLook } from '/server/common/picture-look-meteor'
import { setLibraryIntegrations } from '/server/library/integration-hooks.mjs'
import { librarySync } from '/server/library/package-meteor'
import { setProfileIntegrations } from '/server/profile/integration-hooks.mjs'
import { setToolWork } from '/server/tool-boards/hooks.mjs'
import { setAccountIntegrations } from '/server/integrations/account-removal.mjs'
import { loadMasterKey } from '/server/metering/vault.mjs'
import { makeSlateFile, pagesOfFile, runExport } from '/server/actions/slate-export.mjs'
import { editablePptxOf, editableProblem } from '/server/actions/slate-editable.mjs'
import { publishShownComments } from '/server/common/outside-names.mjs'
import { firstNamesReader, followReader } from '/server/common/outside-names-meteor'
import { createMcpFetch } from './mcp-fetch.mjs'
import { callTool, discover } from './mcp-session.mjs'
import { ConnectorRefused, createConnectorService, meterRefusal, profileIntegration, profileSource } from './service.mjs'
import { createPlaceMemory } from './place-memory.mjs'
import { readToolWork } from './tool-work.mjs'
import { connectorSettings } from './connector-settings.mjs'
import { createIntegrationApps } from './integration-apps.mjs'
import { cardFor, retiredFor } from '../common/gallery.mjs'
import { PLACE_PICK_SHAPES, pickStateOf } from '../common/places.mjs'
import { communityCard, liveGallery } from './gallery-admin.mjs'
import { CLOUD_LIBRARY_LIMITS, CLOUD_ORIGIN, cloudLibraryOn, createCloudCatalog } from './cloud-library.mjs'
import { createVault, HELD, SignInNeeded } from './credentials.mjs'
import { connectGrantHooks, connectRefresher } from './connect/refresh.mjs'
import { connectHost } from '/server/cloud-connect/host.mjs'
import { asksBeforeSpending } from '../common/spending.mjs'
import { installConnectOn } from '/imports/api/common/connect-protocol.mjs'
import { vendorAccountSeen } from './vendor-accounts.mjs'
import { credentialInUse } from './credential-users.mjs'
import { createAccountRecords, credentialKind, CLASSROOM_ACCOUNT_ADDRESS, GOOGLE_CLOUD_ADDRESS } from './credential-accounts.mjs'
import { createCloudConnect } from './infra/cloud-connect.mjs'
import { createSignIn, probe } from './signin.mjs'
import { createZoomInstall } from './zoom-install.mjs'
import { migrateIntegrations, resetMoneyTools, resumeLapsedIntegrations, retireSlackMcp } from './integrations-migrate.mjs'
import { itemsFromLayout } from './translate.mjs'
import { createGoogleService, googleConfiguration, googleSettings, GOOGLE_ADDRESS } from './google/google.mjs'
import { createClassroomGrant } from './google/classroom-grant.mjs'
import { ClassroomLinks, startClassroom } from '/server/classroom/meteor.js'
import { createSlackService, slackOnlyFetch, slackSettings, SLACK_ADDRESS } from './slack/slack.mjs'
import { createPublicPreview } from './slack/preview.mjs'
import { setRecipeConnectors } from './recipes/vendors/connectors-hand-off.mjs'
import { createLinearService, linearOnlyFetch } from './linear/linear.mjs'
import { startSyncedCards } from './synced-cards/meteor.js'
import { createMiroService, miroOnlyFetch, resolveMiroLimits, MIRO_ADDRESS, MIRO_RETENTION } from './miro/miro.mjs'
import { createCanvaService, canvaOnlyFetch, withCanvaEnv, CANVA_ADDRESS } from './canva/canva.mjs'
import { createMicrosoftService, microsoftOnlyFetch, resolveMicrosoftLimits, MICROSOFT_LIMITS } from './microsoft/graph.mjs'
import { createEvidenceDestinations } from './evidence/service.mjs'
import { evidenceConnectors } from './evidence/connectors/index.mjs'
import { hostOnlyFetch } from './evidence/http.mjs'
import { fetchPublicImage } from '/server/common/safe-fetch.mjs'
import { createVantaService, vantaOnlyFetch } from './vanta/vanta.mjs'
import { audit as activityLog } from '/server/audit/recorder.mjs'
import { agentPolicyRefusal } from '/server/agent-policy/hooks.mjs'
import { cleverEnabled, setRosterVendorApps } from '/server/roster/vendor-apps.mjs'
import { INVITE_CARDS, NATIVE_CARDS } from '../common/gallery.mjs'
import { miroCallbackRefusal } from '../common/miro-words.mjs'
import { microsoftCallbackRefusal } from '../common/microsoft-words.mjs'
import { microsoftImportHere, microsoftImportOn } from '/imports/api/common/microsoft-import/flag.mjs'
import { randomBytes } from 'node:crypto'
import { drawPicture } from '/server/common/picture-worker.mjs'
import { takeFileApart } from '/server/apart/meteor'
import { deleteStoredFile, storedFileBase, storeImage, storedFileKey } from '/server/common/fileStore'
import { emailsOfUser } from '/imports/api/common/pasted-secret.mjs'
import { wordsPattern } from '/imports/api/common/search-fold.mjs'

export const McpConnections = new Mongo.Collection('mcpConnections')
// Never published: sealed tokens, sign-in flows and registrations stay on the server.
const McpCredentials = new Mongo.Collection('mcpCredentials')
const McpSignins = new Mongo.Collection('mcpSignins')
// Slatebox Cloud Connect's sign-ins under way on a self-hosted install (./connect/broker-client.mjs): 10 minutes each
const ConnectSignins = new Mongo.Collection('connectSignins')
// Its revokes Cloud did not hear (a sealed grantKey each, tried again; credentials.mjs pendingRevokes)
const ConnectPendingRevokes = new Mongo.Collection('connectPendingRevokes')
const McpClients = new Mongo.Collection('mcpClients')
// Each person's connected agent servers, apart from any slate (never published: the Integrations
// page reads them through integrations.list), and each slate owner's outsideAgents choice.
const Integrations = new Mongo.Collection('integrations')
const IntegrationSlateSettings = new Mongo.Collection('integrationSlateSettings')
// Google: each person's last Doc per slate, and the Drive files they picked for a slate (ids and names only).
const GoogleDocLinks = new Mongo.Collection('googleDocLinks')
const GoogleSlateFiles = new Mongo.Collection('googleSlateFiles')
// Action cards (an invited agent's changes outside Slatebox, waiting, done, failed or declined) and
// act-without-asking choices: read through connectors.outsideActions, never published.
const OutsideActions = new Mongo.Collection('mcpOutsideActions')
// A self-hosted install's last good copy of Slatebox Cloud's Community cards (cloud-library.mjs): one row.
const CloudCatalog = new Mongo.Collection('connectorCloudCatalog')
// Agent places, slice 2 (place-memory.mjs): the Connect rows each person hid (one row per person), and
// Connect's way back into a card (one row per token hash, gone after its quarter of an hour).
const PlaceHidden = new Mongo.Collection('placeHidden')
const PlaceResumes = new Mongo.Collection('placeResumes')
// Pending cards (place-memory.mjs handoffs): a save into a person's own Canva or Google an agent asked for,
// waiting for that person alone (a day at most). Never published: read through places.pending.
const PlaceHandoffs = new Mongo.Collection('placeHandoffs')
// The OAuth apps an administrator entered (Admin › AI control › Integration apps): one row per
// provider, the client secret sealed. Never published: read through connectors.apps.list.
const ConnectorOAuthApps = new Mongo.Collection('connectorOAuthApps')
// Slack (native, on its Web API): each workspace's bot token (sealed; link previews, the Send to
// slate shortcut, /slatebox), Slack's event ids already handled (hashed, an hour), and the read gate
// every server process shares (a channel or thread once a minute per workspace while unlisted).
// Never published.
const SlackWorkspaces = new Mongo.Collection('slackWorkspaces')
const SlackEvents = new Mongo.Collection('slackEvents')
const SlackReadGates = new Mongo.Collection('slackReadGates')
const LinearAccounts = new Mongo.Collection('linearAccounts')
// Who each person is in Miro (their team: never a token, which is in the vault).
const MiroAccounts = new Mongo.Collection('miroAccounts')
// Who each person is in Canva and whether their connection works (never a token: the vault holds it).
const CanvaAccounts = new Mongo.Collection('canvaAccounts')
// Who each person is in Microsoft 365 (their sign-in name and organization: never a token, which is
// in the vault). SharePoint and OneDrive import, and recipes that keep a slate in sync with a file.
const MicrosoftAccounts = new Mongo.Collection('microsoftAccounts')
// Google Cloud and Azure for Living architecture (infra/cloud-connect.mjs): one row per person and cloud, with the
// names of the projects or subscriptions they can see (never a token, never published).
const CloudAccounts = new Mongo.Collection('cloudAccounts')
// SharePoint and OneDrive ship dark: settings.connectors.microsoftImport.enabled turns them on (off by default),
// published for the page as Meteor.settings.public.microsoftImport.on (imports/api/common/microsoft-import/flag.mjs).
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.microsoftImport = { on: microsoftImportOn(Meteor.settings) }
// Asking before a connected tool spends money (settings.connectors.askBeforeSpending, off by default: ../common/spending.mjs).
// The page is told only when it is on; absent, not false, while it is off.
if (asksBeforeSpending()) Meteor.settings.public.askBeforeSpending = true
// Vanta (evidence): each person's region and connection (never a token: the vault holds it), and
// each file they sent into a Vanta document. Never published: read through vanta.status and vanta.sent.
const VantaAccounts = new Mongo.Collection('vantaAccounts')
const VantaDeliveries = new Mongo.Collection('vantaDeliveries')
// Compliance tools (evidence destinations): each person's connection to each tool (its non-secret
// fields and status; never a key: the vault holds it), and each signed-off version they sent. Never
// published: read through evidence.destinations and evidence.sent.
const EvidenceAccounts = new Mongo.Collection('evidenceAccounts')
const EvidenceDeliveries = new Mongo.Collection('evidenceDeliveries')
const oauthAppRows = {
  get: (provider) => ConnectorOAuthApps.findOneAsync({ _id: provider }),
  all: () => ConnectorOAuthApps.find({}).fetchAsync(),
  put: (provider, { _id, ...doc }) => ConnectorOAuthApps.upsertAsync({ _id: provider }, { $set: doc }),
  remove: (provider) => ConnectorOAuthApps.removeAsync({ _id: provider }),
}

const drawable = (slate) => !slate.creative || slate.nativeCanvasDrawing || slate.creative.model?.kind === 'workshop'

// What a person may do on a slate, by the rule the canvas uses (their session's rights).
// No userId: someone signed out, who may only read (a public slate's visitors see agents too).
async function forUser(shareId, userId) {
  if (typeof shareId !== 'string') return null
  const opened = await resolvePresentationSlate(shareId, userId)
  if (!opened?.slateBase) return null
  return { slate: opened.slateBase, canRead: Boolean(opened.accessLevel), canEdit: Boolean(userId && opened.canEdit) && drawable(opened.slateBase) }
}

// What a token may do on a slate, by the token rule (api-token-core authorizeTokenForSlate): its
// account's own rights, never an unlisted link's.
async function forToken(principal, shareId) {
  if (typeof shareId !== 'string') return null
  const [read, write] = await Promise.all([deps.authorizeTokenForSlate(tokenLike(principal), shareId, false), deps.authorizeTokenForSlate(tokenLike(principal), shareId, true)])
  if (!read?.slate) return null
  return { slate: read.slate, canRead: Boolean(read.authorized), canEdit: Boolean(write.authorized) && drawable(read.slate) }
}

// The agent's writes run through the app's own registry, with the inviter's session rights.
const registry = createAppRegistry({
  deps: { ...deps, authorizeTokenForSlate: async (token, shareId, write = false) => sessionAuthorization(await resolvePresentationSlate(shareId, token.userId), token.userId, write) },
  idempotency,
  limiter,
})

// The part's model and key come from Admin → AI control (req resolves the route by feature).
function model() {
  return async ({ feature, tool, system, user, userId, shareId }) => {
    const turn = await req({
      feature, sdkChat: true, shareId, userId,
      system, prompts: [{ role: 'user', content: user }], functions: [tool], function_call: { name: tool.name },
      maxResponseValidationRetries: 1,
      validateResponse: ({ toolCall }) => (toolCall?.name === tool.name && toolCall.arguments && typeof toolCall.arguments === 'object'
        ? null : { code: 'invalid-call', retryPrompt: `Call ${tool.name} once.` }),
    })
    if (turn.abort) throw new ConnectorRefused(422, 'ai_unavailable', turn.abortMessage || 'Slatebox AI is not available right now. Try again in a minute.')
    return turn.toolCall?.arguments || {}
  }
}

// The app's suggestion store, as the service needs it: the agent's id on a slate, and
// withdrawing everything it still has waiting there when it is removed.
const suggestionsStore = {
  agentIdOf: async (principal, slate) => (await presence.identify(principal, slate)).agentId,
  withdraw: (person, slate, agentId) => suggestionStore.discard(person, slate, { agentId }, { withdraw: true }),
  // People on the slate paused every agent there (agents.control): asking is refused up front.
  paused: async (slate) => (await suggestionStore.controlsOf(slate._id)).paused,
  // The slate's answers still waiting: the next answer lands beside their ghosts, and the same ask
  // while its answer waits is that answer.
  waiting: async (slate) => waitingActions(await suggestionStore.list(slate._id)),
  // Action cards: their notes say what became of them, are found by their answer, and are kept or
  // discarded through the app's own decide (keeping runs its checks and saves as the person).
  retext: (slate, change) => suggestionStore.retext(slate, change),
  actionOf: async (slate, actionId) => (await suggestionStore.list(slate._id)).find((action) => action._id === actionId) || null,
  keep: (person, slate, actionId, itemIds) => registry.run(person, 'suggestions.decide', { shareId: slate.shareId, decision: 'keep', actionId, itemIds }),
  discardItems: (person, slate, actionId, itemIds) => suggestionStore.discard(person, slate, { actionId, itemIds }),
}

const outsideStore = {
  ...storeOfLater(() => OutsideActions),
  // Taken once: only a card still in one of these states becomes running (two approvals make it once).
  async claim(id, from, set) {
    const changed = await OutsideActions.updateAsync({ _id: id, state: { $in: from } }, { $set: set })
    return changed > 0
  },
}
// A person's own Connect rows (hide, show again) and Connect's way back: people only, never an agent, so the
// registry's agent limits do not cover them. Each start makes a row for a quarter of an hour: at most 30 a minute.
export const PLACE_MEMORY_METHODS = Object.freeze(['places.hide', 'places.restore', 'places.resumeStart', 'places.resumeTake', 'places.pending', 'places.settlePending'])
DDPRateLimiter.addRule({ type: 'method', name: (name) => PLACE_MEMORY_METHODS.includes(name), userId: () => true }, 30, 60_000)
// A custom agent's suggested places, kept or answered Not now by its person (the confirm card): people only too.
export const CUSTOM_PLACE_METHODS = Object.freeze(['places.suggested', 'places.keepSuggested', 'places.notNowSuggested'])
DDPRateLimiter.addRule({ type: 'method', name: (name) => CUSTOM_PLACE_METHODS.includes(name), userId: () => true }, 30, 60_000)

const placeMemory = createPlaceMemory({
  hidden: {
    findOne: (query) => PlaceHidden.findOneAsync(query),
    // One atomic update (a pipeline): this entry moved to the end, at most `max`, the row made on the first hide.
    // Two first hides at once can both reach the upsert; the loser of that race is retried once as an update.
    async add(userId, entryId, { max, at }) {
      const pipeline = [{ $set: { updatedAt: at, entries: { $slice: [{ $concatArrays: [
        { $filter: { input: { $ifNull: ['$entries', []] }, cond: { $ne: ['$$this', entryId] } } }, [entryId]] }, -max] } } }]
      try {
        await PlaceHidden.rawCollection().updateOne({ _id: userId }, pipeline, { upsert: true })
      } catch (error) {
        if (error?.code !== 11000) throw error
        await PlaceHidden.rawCollection().updateOne({ _id: userId }, pipeline)
      }
    },
    // entryIds null: every hidden row comes back
    async remove(userId, entryIds, { at }) {
      const set = entryIds ? { $pull: { entries: { $in: entryIds } }, $set: { updatedAt: at } } : { $set: { entries: [], updatedAt: at } }
      await PlaceHidden.rawCollection().updateOne({ _id: userId }, set)
    },
  },
  resumes: {
    ...storeOfLater(() => PlaceResumes),
    // Taken once: only a token still open is handed back (two tabs taking it get it once).
    async claim(id, from, set) {
      const changed = await PlaceResumes.updateAsync({ _id: id, state: { $in: from } }, { $set: set })
      return changed > 0
    },
  },
  handoffs: {
    findOne: (query) => PlaceHandoffs.findOneAsync(query),
    find: (query) => PlaceHandoffs.find(query, { sort: { createdAt: 1 }, limit: 200 }).fetchAsync(),
    insert: (doc) => PlaceHandoffs.insertAsync(doc),
    // Settled once: only a card still waiting is approved or declined (two tabs answering it count once).
    async claim(id, from, set) {
      const changed = await PlaceHandoffs.updateAsync({ _id: id, state: { $in: from } }, { $set: set })
      return changed > 0
    },
  },
})
function storeOfLater(collection) {
  return {
    insert: (doc) => collection().insertAsync(doc),
    findOne: (query) => collection().findOneAsync(query),
    find: (query) => collection().find(query, { sort: { createdAt: 1 } }).fetchAsync(),
    update: (id, set) => collection().updateAsync({ _id: id }, { $set: set }),
    remove: (id) => collection().removeAsync({ _id: id }),
  }
}

const credentialsStore = {
  get: (id) => McpCredentials.findOneAsync({ _id: id }),
  put: ({ _id, ...doc }) => McpCredentials.upsertAsync({ _id }, { $set: doc }),
  // match: only where these fields stand (null: the field is missing, or null)
  update: (id, set, match = {}) => McpCredentials.updateAsync({ ...match, _id: id }, { $set: set }),
  // The refresh lease: only one process holds a row at a time; an expired lease can be taken over.
  async claim(id, leaseId, until, at) {
    const changed = await McpCredentials.updateAsync({ _id: id, $or: [{ lease: null }, { 'lease.until': { $lt: at } }] }, { $set: { lease: { id: leaseId, until } } })
    return changed > 0
  },
  release: (id, leaseId) => McpCredentials.updateAsync({ _id: id, 'lease.id': leaseId }, { $set: { lease: null } }),
  remove: (id) => McpCredentials.removeAsync({ _id: id }),
  // Slatebox Cloud Connect's sign-ins (via 'connect'): listed for Disconnect and for a removal on Cloud
  list: (match) => McpCredentials.find(match).fetchAsync(),
}

const flowsStore = {
  insert: (doc) => McpSignins.insertAsync(doc),
  get: (id) => McpSignins.findOneAsync({ _id: id }),
  async claim(id, from, set) {
    const result = await McpSignins.rawCollection().findOneAndUpdate({ _id: id, status: from, expiresAt: { $gt: new Date() } }, { $set: set }, { returnDocument: 'after' })
    return result && (result.value !== undefined ? result.value : result)
  },
  // Single use: the state is taken once ('opened' → 'used'); a second callback finds nothing.
  async takeByState(stateHash) {
    const result = await McpSignins.rawCollection().findOneAndUpdate({ stateHash, status: 'opened' }, { $set: { status: 'used', authorizeUrl: null } }, { returnDocument: 'after' })
    return result && (result.value !== undefined ? result.value : result)
  },
  update: (id, set) => McpSignins.updateAsync({ _id: id }, { $set: set }),
  // installs begun at the vendor, held for a claim that never came (signin.mjs sweepInstalls)
  heldDue: (at) => McpSignins.find({ install: true, status: 'held', claimBy: { $lte: at } }, { limit: 200 }).fetchAsync(),
}

const clientsStore = {
  get: (id) => McpClients.findOneAsync({ _id: id }),
  put: ({ _id, ...doc }) => McpClients.upsertAsync({ _id }, { $set: doc }),
}

// Changes a row only while its tools are still the ones that were read (settleTools): the whole list, in one look.
const updateTools = (collection) => async (id, was, set) => (await collection.updateAsync({ _id: id, tools: { $eq: was } }, { $set: set })) > 0
const connectionsStore = {
  insert: (doc) => McpConnections.insertAsync(doc),
  findOne: (query) => McpConnections.findOneAsync(query),
  find: (query) => McpConnections.find(query, { sort: { createdAt: 1 } }).fetchAsync(),
  update: (id, set) => McpConnections.updateAsync({ _id: id }, { $set: set }),
  updateTools: updateTools(McpConnections),
  remove: (id) => McpConnections.removeAsync({ _id: id }),
}

const workspacesStore = {
  get: (id) => SlackWorkspaces.findOneAsync({ _id: id }),
  put: ({ _id, ...doc }) => SlackWorkspaces.upsertAsync({ _id }, { $set: doc }),
  find: (query) => SlackWorkspaces.find(query).fetchAsync(),
  remove: (id) => SlackWorkspaces.removeAsync({ _id: id }),
}

// Taken once per period: the row's next time moves only when it has passed (or the row is new; two
// processes inserting at once: one wins, the other is told no).
const gatesStore = {
  async claim(id, at, until) {
    const raw = SlackReadGates.rawCollection()
    const moved = await raw.updateOne({ _id: id, nextAt: { $lte: at } }, { $set: { nextAt: until } })
    if (moved.modifiedCount > 0) return true
    try {
      await raw.insertOne({ _id: id, nextAt: until })
      return true
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
  },
  get: (id) => SlackReadGates.findOneAsync({ _id: id }),
  hold: (id, until) => SlackReadGates.rawCollection().updateOne({ _id: id }, { $max: { nextAt: until } }, { upsert: true }),
}

// Who each person is in Linear (their workspace and Linear user id: never a token, which is in the vault).
const linearAccountsStore = {
  get: (userId) => LinearAccounts.findOneAsync({ _id: userId }),
  put: ({ _id, ...doc }) => LinearAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId) => LinearAccounts.removeAsync({ _id: userId }),
  inOrganization: (organizationId) => LinearAccounts.find({ organizationId }, { limit: 5000 }).fetchAsync(),
}
const evidenceAccountsStore = {
  get: (userId, destination) => EvidenceAccounts.findOneAsync({ _id: `${userId}:${destination}` }),
  put: ({ _id, ...doc }) => EvidenceAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId, destination) => EvidenceAccounts.removeAsync({ _id: `${userId}:${destination}` }),
  forUser: (userId) => EvidenceAccounts.find({ ownerId: userId }, { limit: 100 }).fetchAsync(),
  removeFor: (userId) => EvidenceAccounts.removeAsync({ ownerId: userId }),
}
const evidenceDeliveriesStore = {
  insert: (doc) => EvidenceDeliveries.insertAsync(doc),
  forAttestation: (ownerId, attestationId) => EvidenceDeliveries.find({ ownerId, attestationId }, { sort: { sentAt: -1 }, limit: 50 }).fetchAsync(),
  removeFor: (ownerId) => EvidenceDeliveries.removeAsync({ ownerId }),
}
const miroAccountsStore = {
  get: (userId) => MiroAccounts.findOneAsync({ _id: userId }),
  put: ({ _id, ...doc }) => MiroAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId) => MiroAccounts.removeAsync({ _id: userId }),
  all: () => MiroAccounts.find({}, { limit: 20000 }).fetchAsync(),
}
const canvaAccountsStore = {
  get: (userId) => CanvaAccounts.findOneAsync({ _id: userId }),
  put: ({ _id, ...doc }) => CanvaAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId) => CanvaAccounts.removeAsync({ _id: userId }),
}
const microsoftAccountsStore = {
  get: (userId) => MicrosoftAccounts.findOneAsync({ _id: userId }),
  put: ({ _id, ...doc }) => MicrosoftAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId) => MicrosoftAccounts.removeAsync({ _id: userId }),
  all: () => MicrosoftAccounts.find({}, { limit: 20000 }).fetchAsync(),
}
const cloudAccountsStore = {
  get: (id) => CloudAccounts.findOneAsync({ _id: id }),
  put: ({ _id, ...doc }) => CloudAccounts.upsertAsync({ _id }, { $set: doc }),
  update: (id, set, match = {}) => CloudAccounts.updateAsync({ ...match, _id: id }, { $set: set }),
  remove: (id) => CloudAccounts.removeAsync({ _id: id }),
}
// Which app "Continue with Microsoft" uses (Meteor's service configuration): Azure is never asked for through it.
const microsoftSignInClientId = async () => (await ServiceConfiguration.configurations.findOneAsync({ service: 'microsoft' }))?.clientId || null
const vantaAccountsStore = {
  get: (userId) => VantaAccounts.findOneAsync({ _id: userId }),
  put: ({ _id, ...doc }) => VantaAccounts.upsertAsync({ _id }, { $set: doc }),
  remove: (userId) => VantaAccounts.removeAsync({ _id: userId }),
}
const vantaDeliveriesStore = {
  insert: (doc) => VantaDeliveries.insertAsync(doc),
  forAttestation: (ownerId, attestationId) => VantaDeliveries.find({ ownerId, attestationId }, { sort: { sentAt: -1 }, limit: 50 }).fetchAsync(),
  removeFor: (ownerId) => VantaDeliveries.removeAsync({ ownerId }),
}

const slackEventsStore = {
  async claim(id, expiresAt) {
    try {
      await SlackEvents.rawCollection().insertOne({ _id: id, expiresAt })
      return true
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
  },
}

// The slates a person may put a Slack message on (their own, newest first), by name: the Send to slate
// modal and /slatebox. The modal's answer checks the person's rights again (forUser).
async function editableSlates(userId, { query = '', limit = 100 } = {}) {
  const words = String(query || '').trim().slice(0, 80)
  const named = words ? { 'options.name': wordsPattern(words) } : {}
  const rows = await Slates.find({ userId, ...named }, { sort: { lastSaved: -1 }, limit: Math.min(100, limit), fields: { shareId: 1, 'options.name': 1, creative: 1, nativeCanvasDrawing: 1 } }).fetchAsync()
  return rows.filter(drawable).map((slate) => ({ shareId: slate.shareId, name: String(slate.options?.name || 'Untitled slate').slice(0, 80) }))
}

// A link's preview in Slack, by the slate's own visibility (the rule of its social preview, startup.js):
// a public slate's name and picture, a published presentation's as its link gives them; anything else null ("Private slate").
const publicPreview = createPublicPreview({
  openSlate: (shareId) => Slates.findOneAsync({ shareId }, deckSlateFields),
  async publicSlate(shareId) {
    return await Slates.findOneAsync({ shareId, 'options.isPublic': true, 'options.isPrivate': { $ne: true }, 'options.isUnlisted': { $ne: true } },
      { fields: { 'options.id': 1, 'options.name': 1, 'options.description': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1, 'options.staticImage': 1, ...SHARE_IMAGE_FIELDS } }) ?? null
  },
  publishedDeckOf, deckGivenOut, slateShareText, slateShareImage: async (slate) => (await pictureLook(slate, { wait: true })).url, storedFileBase,
})

const storeOf = (collection) => ({
  insert: (doc) => collection.insertAsync(doc),
  findOne: (query) => collection.findOneAsync(query),
  find: (query) => collection.find(query, { sort: { createdAt: 1 } }).fetchAsync(),
  update: (id, set) => collection.updateAsync({ _id: id }, { $set: set }),
  updateTools: updateTools(collection),
  remove: (id) => collection.removeAsync({ _id: id }),
})
const integrationsStore = storeOf(Integrations)
// Google Classroom's account record (the app's server/classroom keeps one classroomLinks row per teacher)
const classroomAccountsStore = { get: (userId) => ClassroomLinks.rawCollection().findOne({ _id: userId }, { projection: { _id: 1 } }) }
const slateSettingsStore = storeOf(IntegrationSlateSettings)

// The slates an integration is on, as its owner may still open them: name and address only.
async function slateList(slateIds, viewerId) {
  if (!slateIds.length) return []
  const slates = await Slates.find({ _id: { $in: slateIds.slice(0, 50) } }, { fields: { shareId: 1, 'options.name': 1 } }).fetchAsync()
  const out = []
  for (const slate of slates) {
    const found = await forUser(slate.shareId, viewerId).catch(() => null)
    if (found?.canRead) out.push({ slateId: slate._id, shareId: slate.shareId, name: String(slate.options?.name || 'Untitled slate').slice(0, 80) })
  }
  return out
}

// Who a request to the sign-in start route is: the Slatebox page sends its login token in a header
// (never a cookie, so no other site can make a browser send it).
async function userFor(req) {
  const token = typeof req.get === 'function' ? req.get('x-slatebox-login-token') : req.headers?.['x-slatebox-login-token']
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) }, { fields: { _id: 1 } })
  return user?._id || null
}

// The same, for a person only (an install begun at Slack is kept by a saved account, never a guest's).
async function personFor(req) {
  const userId = await userFor(req)
  if (!userId) return null
  const user = await Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } })
  return user && !user.isAnonymous ? user._id : null
}

export const appOrigin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')

// The gallery as administrators set it (aiAgents, /admin/ai › Gallery), read at most every few seconds.
const findGallery = () => AIAgents.find({ kind: 'outbound-connector' }).fetchAsync()
// The Community cards after the built-in ones: this server's approved suggestions, then Slatebox
// Cloud's on a self-hosted install (set once the connectors start).
let communitySource = async () => []
let galleryCache = { at: 0, cards: null }
async function gallery() {
  if (galleryCache.cards && Date.now() - galleryCache.at < 5000) return galleryCache.cards
  const cards = liveGallery(await findGallery().catch(() => []), INVITE_CARDS, { extra: await communitySource().catch(() => []) })
  galleryCache = { at: Date.now(), cards }
  return cards
}

// Whether a native card is on (/admin/ai › Gallery): Google Drive's, Slack's.
async function nativeEnabled(id) {
  const docs = await findGallery().catch(() => [])
  return liveGallery(docs, NATIVE_CARDS).some((card) => card.id === id)
}
const googleEnabled = () => nativeEnabled('googledrive')

export function startConnectors({ via = null, isUnlocked = () => true } = {}) {
  const settings = connectorSettings(Meteor.settings, { development: Meteor.isDevelopment })
  const google = () => googleSettings(Meteor.settings, { development: Meteor.isDevelopment })
  const slackConfig = () => slackSettings(Meteor.settings, { development: Meteor.isDevelopment })
  const fetch = createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent })
  // Sign-in's own fetch: the same checks, may GET metadata, follows no redirect, small answers.
  // DELETE: GitHub ends a sign-in with one (oauth.mjs KNOWN_PROVIDERS.github.revoke).
  const signInFetch = createMcpFetch({ devOrigins: [...settings.devOrigins, ...google().devOrigins, ...slackConfig().devOrigins], userAgent: settings.userAgent, methods: ['GET', 'POST', 'DELETE'], maxRedirects: 0, maxBytes: 256 * 1024, timeoutMs: 10000 })
  // Slack's Web API: the same address checks, Slack's own hosts only, no redirects.
  const slackFetch = slackOnlyFetch(createMcpFetch({ devOrigins: slackConfig().devOrigins, userAgent: settings.userAgent, methods: ['POST'], maxRedirects: 0, maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 }), { devOrigins: slackConfig().devOrigins })
  // Google's APIs: the same address checks; uploads are larger, downloads follow Google's own redirects.
  const googleFetch = createMcpFetch({ devOrigins: google().devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxBytes: 4 * 1024 * 1024, timeoutMs: 30000 })
  // The app's existing master key (never generated here). Without it, sign-in servers are not offered.
  const master = loadMasterKey()
  if (!master) console.warn('[connectors] SLATEBOX_KEY_ENCRYPTION_KEY is not set: agents that need sign-in are not offered')
  // The pre-registered apps: settings.connectors.oauthApps with what an administrator entered in
  // Admin › AI control › Integration apps on top, read again every few seconds (a pasted secret needs no restart).
  const integrationApps = createIntegrationApps({
    rows: oauthAppRows,
    master,
    // Canva's integration may also come from the environment (SLATEBOX_CANVA_CLIENT_ID and _SECRET): docs/canva.md.
    settingsApps: () => withCanvaEnv(settings.oauthApps, process.env),
    origin: appOrigin,
    // Clever is dormant: no row unless settings.roster.clever.enabled
    clever: cleverEnabled(Meteor.settings),
    audit: (entry) => {
      console.log('[connectors]', JSON.stringify({ kind: entry.action, provider: entry.target.id, by: entry.actor?.userId ?? null, at: new Date().toISOString() }))
      return deps.aiControlStore?.record(entry)
    },
  })
  // Slatebox Classes: the Clever and ClassLink apps (Admin › AI control › Integration apps) sign people in and read rosters
  setRosterVendorApps(async () => {
    const apps = await integrationApps.apps()
    return { clever: apps.clever || null, classlink: apps.classlink || null }
  })
  const vault = createVault({
    held: appsHeld,
    refusedTo: appsRefusal,
    store: credentialsStore,
    master,
    fetch: signInFetch,
    // Google's sign-in is Slatebox's own OAuth client (settings.googleDocs.web); MCP servers' are the
    // integration apps (Admin › AI control › Integration apps, else settings.connectors.oauthApps), asked on every refresh.
    secretFor: async (registration) => (registration.provider === 'google' ? google().clientSecret : (await integrationApps.apps())[registration.provider]?.clientSecret || null),
    // Hosts and a reason only (credentials.mjs): never a token.
    log: (entry) => console.warn('[connectors]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
    // Sign-ins made through Slatebox Cloud Connect renew and revoke through Cloud (./connect/refresh.mjs);
    // with no pairing running (Connect off: the default) there is none to renew.
    connect: connectRefresher({ pairing: connectHost.pairing }),
    pendingRevokes: {
      put: (doc) => ConnectPendingRevokes.rawCollection().replaceOne({ _id: doc._id }, doc, { upsert: true }),
      list: () => ConnectPendingRevokes.rawCollection().find({}).limit(500).toArray(),
      remove: (id) => ConnectPendingRevokes.rawCollection().deleteOne({ _id: id }),
      update: (id, set) => ConnectPendingRevokes.rawCollection().updateOne({ _id: id }, { $set: set }),
    },
  })
  const connectFlows = {
    insert: (doc) => ConnectSignins.insertAsync(doc),
    take: (id) => ConnectSignins.rawCollection().findOneAndDelete({ _id: id }, { includeResultMetadata: false }),
  }
  // Nothing of Connect's is written, not even an index, while it is off on this server.
  if (installConnectOn(Meteor.settings)) {
    ConnectSignins.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {})
    // revokes Cloud did not hear, tried again every ten minutes while a pairing runs
    singleton('cloudConnect.revokeRetry', 10 * 60_000, async () => {
      if (connectHost.pairing()) await vault.retryConnectRevokes().catch((error) => console.warn('[cloud-connect] revoke retry', error?.code || 'error'))
    })
  }
  // Disconnect and a removal on Cloud end every sign-in made through Cloud (web/app/server/cloud-connect).
  connectHost.setGrantHooks(connectGrantHooks({
    vault,
    fetch: signInFetch,
    audit: (entry) => activityLog.record({ ...entry, actor: entry.userId ? { kind: 'person', userId: entry.userId } : { kind: 'system' }, userId: undefined, via: 'app', scope: 'server', target: { type: 'server', name: 'This server' } }),
  }))
  // A native integration's sign-in callback (Slack's OAuth v2), and for an install begun at the
  // vendor its claim and its drop (revoked when nobody claimed it), set once its service exists.
  const natives = {}
  const claims = {}
  const drops = {}
  const refusals = {}
  // Try again on the callback page after a Cancel on the vendor's page: Connect once more, the same way.
  const restarts = {}
  const signIn = createSignIn({
    flows: flowsStore,
    clients: clientsStore,
    vault,
    master,
    fetch: signInFetch,
    apps: () => integrationApps.apps(),
    origin: appOrigin,
    devOrigins: settings.devOrigins,
    natives,
    claims,
    drops,
    // Zoom App Marketplace's own Add button sends a code with no state (zoom-install.mjs)
    stateless: ['zoom'],
    restarts,
    refusedTo: appsRefusal,
    refusals,
  })
  // Adding Slatebox from Zoom's side: the listing's Direct Install URL, or its Add button (no state).
  const zoomInstall = createZoomInstall({
    signIn,
    vault,
    apps: () => integrationApps.apps(),
    fetch: signInFetch,
    audit: (entry) => console.log('[zoom]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.zoom = (flow, code, extra) => zoomInstall.finishInstall(flow, code, extra)
  claims.zoom = (flow, userId, held) => zoomInstall.keepInstall(flow, userId, held)
  drops.zoom = (held) => zoomInstall.dropInstall(held)
  // Google tells the connector service when it is connected again (set once the service exists).
  let resumeGoogle = async () => {}
  const agentSave = (principal, input, mode) =>
    registry.run(principal, 'slates.applyOperations', { ...input, mode }, mode === 'save' ? { idempotencyKey: `${principal.runId}:${input.plan.operations[0]?.ids?.[0] || 'k'}` } : {})
  // Google Drive, Classroom and Google Cloud share one Google app, and Google ends the whole grant on any
  // revoke: one is revoked only when none of the others is connected.
  const GOOGLE_GRANTS = {
    [GOOGLE_ADDRESS]: (ownerId) => integrationsStore.findOne({ ownerId, address: GOOGLE_ADDRESS }),
    [CLASSROOM_ACCOUNT_ADDRESS]: (ownerId) => classroomAccountsStore.get(ownerId),
    [GOOGLE_CLOUD_ADDRESS]: (ownerId) => cloudAccountsStore.get(`${ownerId}:gcp`),
  }
  const googleSharedBeyond = async (ownerId, address) => {
    if (!Object.hasOwn(GOOGLE_GRANTS, address)) return false
    for (const [other, find] of Object.entries(GOOGLE_GRANTS)) if (other !== address && (await find(ownerId))) return true
    return false
  }
  const googleService = createGoogleService({
    vault,
    integrations: integrationsStore,
    docLinks: storeOf(GoogleDocLinks),
    slateFiles: storeOf(GoogleSlateFiles),
    fetch: googleFetch,
    config: google,
    enabled: googleEnabled,
    access: { forUser, forToken },
    applyOperations: agentSave,
    presence,
    // Docs and Slides fetch a picture from a public address once (they keep their own copy): the
    // app's image store, drawn again (only a real PNG survives, at most 2400 px a side),
    // removed as soon as Google has it.
    publishImage: async ({ buffer, slateId }) => {
      const { data: png } = await drawPicture(buffer, { maxPngInOrder: 64e6, failOn: 'warning', maxSide: 2400, as: 'png' })
      const url = await storeImage(png, `g_${slateId}_${randomBytes(6).toString('hex')}`)
      return { url, remove: () => deleteStoredFile(storedFileKey(url)) }
    },
    sharesGrant: async (userId) => Boolean(await classroomAccountsStore.get(userId)) || googleSharedBeyond(userId, GOOGLE_ADDRESS),
    onConnected: (integration) => resumeGoogle(integration),
    // The Drive agent's save (save_slate_to_drive): the slate drawn here, as Export draws it (one
    // fitted Letter page, PNG at 2x), through the export lane and the person's hourly export allowance.
    renderSlate: (slate, format, { userId }) =>
      runExport({ kind: 'person', userId }, { exportQuota: deps.exportQuota, exportLane: deps.exportLane }, (deadline) =>
        makeSlateFile(slate, {
          format,
          scale: 2,
          layout: 'fit',
          paper: 'letter',
          deadline,
          ...(deps.renderSvgToPng && { render: deps.renderSvgToPng }),
        }),
        { slate, pages: pagesOfFile(slate, { format, layout: 'fit' }) }
      ),
    // Google Slides people keep editing: the Export dialog's own editable PowerPoint, on the same allowance.
    editableSlate: (slate, { userId }) =>
      runExport({ kind: 'person', userId }, { exportQuota: deps.exportQuota, exportLane: deps.exportLane }, async (deadline) => {
        try {
          return (await editablePptxOf(slate, deps, { deadline, who: userId, empty: 'This slate has no notes to send yet.' })).made
        } catch (error) {
          throw editableProblem(error)
        }
      }),
    appOrigin,
    itemsFromLayout,
    audit: (entry) => console.log('[google]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  // Google Classroom (the MIT app's server/classroom) on the same Google app, with its own grant per
  // person (google://classroom), offered once settings.classroom.enabled is on.
  startClassroom({
    google: createClassroomGrant({ vault, integrations: integrationsStore, cloudConnected: (userId) => cloudAccountsStore.get(`${userId}:gcp`), fetch: googleFetch, config: google }),
    fetch: googleFetch,
    // a development server's one fake Google (settings.google.apiBase) answers Classroom too
    base: () => (google().devOrigins.length ? google().bases.drive : 'https://classroom.googleapis.com'),
    audit: (entry) => console.log('[classroom]', JSON.stringify(entry)),
  })
  // Slack tells the connector service when it is connected again, and moves an MCP Slack integration
  // in place (both set once the service exists).
  let resumeSlack = async () => {}
  let moveToNative = async () => null
  const slackService = createSlackService({
    refusedTo: appsRefusal,
    vault,
    integrations: integrationsStore,
    connections: connectionsStore,
    workspaces: workspacesStore,
    gates: gatesStore,
    signIn,
    fetch: slackFetch,
    config: slackConfig,
    apps: () => integrationApps.apps(),
    origin: appOrigin,
    enabled: () => nativeEnabled('slack'),
    master,
    access: { forUser },
    editableSlates,
    publicPreview,
    applyOperations: agentSave,
    presence,
    itemsFromLayout,
    onConnected: (integration) => resumeSlack(integration),
    moveNative: (old, set) => moveToNative(old, set),
    audit: (entry) => console.log('[slack]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.slack = (flow, code) => slackService.finishInstall(flow, code)
  restarts.slack = (principal) => slackService.connect(principal)
  claims.slack = (flow, userId, held) => slackService.keepInstall(flow, userId, held)
  drops.slack = (held) => slackService.dropInstall(held)
  // Linear, for recipes (its API, not its MCP server): Linear's own hosts only, no redirects.
  const linearFetch = linearOnlyFetch(createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['POST'], maxRedirects: 0, maxBytes: 4 * 1024 * 1024, timeoutMs: 20000 }), { devOrigins: settings.devOrigins })
  const linearService = createLinearService({
    vault,
    accounts: linearAccountsStore,
    signIn,
    fetch: linearFetch,
    apps: () => integrationApps.apps(),
    audit: (entry) => console.log('[linear]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.linear = (flow, code) => linearService.finishInstall(flow, code)
  restarts.linear = (principal) => linearService.connect(principal)
  // Synced work cards: a board's cards as live Linear issues, both ways (./synced-cards).
  const syncedCards = startSyncedCards({ vault, linear: { fetch: linearFetch, accounts: linearAccountsStore } })
  // Import from Miro (its REST API, not its MCP server): Miro's own hosts only, no redirects.
  const miroFetch = miroOnlyFetch(createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST'], maxRedirects: 0, maxBytes: 4 * 1024 * 1024, timeoutMs: 20000 }), { devOrigins: settings.devOrigins })
  const miroService = createMiroService({
    vault,
    accounts: miroAccountsStore,
    signIn,
    fetch: miroFetch,
    // A board's pictures, from where Miro keeps them: the app's SSRF-safe image fetch, never the token.
    fetchImage: (url, { maxBytes, timeoutMs }) => fetchPublicImage(url, { maxBytes, timeoutMs: Math.min(timeoutMs, 10000) }),
    apps: () => integrationApps.apps(),
    // One board at a time: a per-person allowance an hour and a day (settings.connectors.miroLimits).
    quota,
    limits: resolveMiroLimits(Meteor.settings.connectors?.miroLimits),
    audit: (entry) => console.log('[miro]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.miro = (flow, code) => miroService.finishInstall(flow, code)
  restarts.miro = (principal) => miroService.connect(principal)
  // Canva (its Connect API, not its hosted MCP server, which refuses Slatebox's address): Canva's own
  // hosts only, no redirects. Uploads carry a PowerPoint file or an SVG; Canva's answers are small.
  const canvaFetch = canvaOnlyFetch(createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST'], maxRedirects: 0, maxBytes: 1024 * 1024, timeoutMs: 60000 }), { devOrigins: settings.devOrigins })
  const canvaService = createCanvaService({
    vault,
    accounts: canvaAccountsStore,
    signIn,
    fetch: canvaFetch,
    apps: () => integrationApps.apps(),
    enabled: () => nativeEnabled('canva'),
    audit: (entry) => console.log('[canva]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.canva = (flow, code, extra) => canvaService.finishInstall(flow, code, extra)
  restarts.canva = (principal) => canvaService.connect(principal)
  // SharePoint and OneDrive (Microsoft Graph, read only), through the Microsoft app an admin added in
  // Integration apps: Microsoft's sign-in and Graph hosts only, one redirect (a file's download goes
  // from Graph to the tenant's SharePoint host; the token is dropped on the way, mcp-fetch.mjs).
  const microsoftFetch = microsoftOnlyFetch(createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxRedirects: 1, maxBytes: MICROSOFT_LIMITS.bytes + 64 * 1024, timeoutMs: 30000 }), { devOrigins: settings.devOrigins })
  const microsoftService = createMicrosoftService({
    vault,
    accounts: microsoftAccountsStore,
    signIn,
    fetch: microsoftFetch,
    apps: () => integrationApps.apps(),
    origin: appOrigin,
    quota,
    limits: resolveMicrosoftLimits(Meteor.settings.connectors?.microsoftLimits),
    // off unless settings.connectors.microsoftImport.enabled: status says so (the page draws no entry) and Connect refuses
    enabled: async () => microsoftImportHere(),
    audit: (entry) => console.log('[microsoft]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.microsoft = (flow, code, extra) => microsoftService.finishInstall(flow, code, extra)
  // Microsoft answered the sign-in with an error (an admin's approval needed, Cancel): plain words that
  // say who approves Slatebox; Microsoft's own error code goes to the log only.
  refusals.microsoft = (query) => {
    const refusal = microsoftCallbackRefusal(query)
    if (refusal) console.log('[microsoft]', JSON.stringify({ action: 'microsoft.connect_refused', microsoftError: refusal.microsoftError, at: new Date().toISOString() }))
    return refusal
  }
  // Living architecture: infrastructure reads the clouds a person connected (read-only; Hetzner's API: GET only).
  // 8 MB: AWS's own cap for one answer (infra/providers/aws.mjs LIMITS.maxBodyBytes).
  const cloudsFetch = createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST', 'DELETE'], maxRedirects: 0, maxBytes: 8 * 1024 * 1024, timeoutMs: 20000 })
  // Google Cloud and Azure: a sign-in on the vendor's own page, each off until its owner's step is done.
  const cloudConnect = createCloudConnect({
    vault,
    accounts: cloudAccountsStore,
    signIn,
    fetch: cloudsFetch,
    google,
    azureApp: async () => (await integrationApps.apps()).azure || null,
    signInClientId: microsoftSignInClientId,
    settings: () => Meteor.settings,
    sharesGoogle: (userId) => googleSharedBeyond(userId, GOOGLE_CLOUD_ADDRESS),
    audit: (entry) => console.log('[clouds]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
    record: (entry) => activityLog.record(entry),
  })
  Object.assign(natives, cloudConnect.natives)
  restarts.googlecloud = (principal, flow) => cloudConnect.restart(principal.userId, 'gcp', flow)
  restarts.azure = (principal, flow) => cloudConnect.restart(principal.userId, 'azure', flow)
  refusals.googlecloud = (query) => cloudConnect.refusal('gcp', query)
  refusals.azure = (query) => cloudConnect.refusal('azure', query)
  // Vanta, for evidence (its Build Integrations API): Vanta's API hosts only, no redirects; an
  // upload carries a signed-off version's PDF (at most 20 MB, server/evidence/bundles.mjs).
  const vantaFetch = vantaOnlyFetch(createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['POST'], maxRedirects: 0, maxBytes: 256 * 1024, timeoutMs: 60000 }), { devOrigins: settings.devOrigins })
  const vantaService = createVantaService({
    vault,
    accounts: vantaAccountsStore,
    deliveries: vantaDeliveriesStore,
    signIn,
    fetch: vantaFetch,
    apps: () => integrationApps.apps(),
    audit: (entry) => console.log('[vanta]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
    // The activity log (hash-chained), as the registry's actions write it.
    record: (entry) => activityLog.record(entry),
  })
  natives.vanta = (flow, code) => vantaService.finishInstall(flow, code)
  restarts.vanta = (principal) => vantaService.connect(principal)
  // Miro answered the sign-in with an error (installs turned off by a team admin, an Enterprise allowlist,
  // or Cancel): plain words naming where the admin allows the app; Miro's error code goes to the log only.
  refusals.miro = (query) => {
    const refusal = miroCallbackRefusal(query)
    if (refusal) console.log('[miro]', JSON.stringify({ action: 'miro.connect_refused', miroError: refusal.miroError, at: new Date().toISOString() }))
    return refusal
  }
  // A Miro sign-in has no integration row: the hourly sweep below keeps it while its Miro account row
  // does (credential-accounts.mjs), and the Miro sweep (daily) decides when it goes.
  // Daily, whether or not enterprise code is unlocked (a privacy promise, as an account's removal is):
  // a Miro grant that stopped working (the app removed in Miro, a revoked token) and any sign-in
  // unused for 14 days are forgotten, tokens and the Miro account row both (Miro's Developer Terms).
  const sweepMiro = () => miroService.sweep({ credentialRows: () => McpCredentials.find({ address: MIRO_ADDRESS }, { fields: { ownerId: 1, createdAt: 1 } }).fetchAsync() })
    .then((out) => out.forgotten + out.orphans > 0 && console.log('[miro]', JSON.stringify({ kind: 'sweep', ...out })))
    .catch((error) => console.warn('[miro] sweep failed', error?.message))
  singleton('miro.sweep', MIRO_RETENTION.sweepHours * 3600000, sweepMiro, { firstAfterMs: 5 * 60000 })
  // Compliance tools (Send to compliance tool on a signed-off version): each connection reaches
  // only its own tool's hosts, no redirects, a minute and a half at most for an upload (a signed-off
  // version's file is at most 20 MB, server/evidence/bundles.mjs). Vanta plugs in over its own
  // service (connectors/vanta.mjs): its history and Connect stay Vanta's.
  const evidenceFetch = createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET', 'POST'], maxRedirects: 0, maxBytes: 4 * 1024 * 1024, timeoutMs: 90000 })
  const evidenceService = createEvidenceDestinations({
    connectors: evidenceConnectors({ vanta: () => vantaService }),
    vault,
    accounts: evidenceAccountsStore,
    deliveries: evidenceDeliveriesStore,
    fetch: evidenceFetch,
    restrict: (f, hosts, name) => hostOnlyFetch(f, hosts, { devOrigins: settings.devOrigins, name }),
    settings: () => Meteor.settings.connectors?.evidence || {},
    signIn,
    apps: () => integrationApps.apps(),
    emailsOf: async (userId) => emailsOfUser(await Meteor.users.findOneAsync(userId, { fields: { emails: 1 } })),
    audit: (entry) => console.log('[evidence]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
  })
  natives.thoropass = (flow, code, extra) => evidenceService.finishInstall(flow, code, extra)
  restarts.thoropass = (principal) => evidenceService.connect(principal, { destination: 'thoropass' })
  // The Drive and Slack agents are native sessions beside the MCP one: the same service asks them all.
  const nativeSession = (address) => (address === GOOGLE_ADDRESS ? googleService.driveSession : address === SLACK_ADDRESS ? slackService.slackSession : null)
  const session = {
    discover: (address, f, options) => (nativeSession(address) ? nativeSession(address).discover(address, f, options) : discover(address, f, options)),
    // an agent with no sign-in of its own has no token to refuse: its calls wait here with the rest
    callTool: async (address, f, call, options) => {
      const why = await appsHeld(options?.ownerId)
      if (why) throw new SignInNeeded('held', why === true ? HELD : why)
      return (nativeSession(address) ? nativeSession(address).callTool(address, f, call, options) : callTool(address, f, call, options))
    },
  }
  const service = createConnectorService({
    // the person's team's agent policy (enterprise/server/agent-policy, through the app's hook)
    policy: (userId, ask) => agentPolicyRefusal(userId, ask),
    appsRefusal: outsideApps.refusal,
    oauthApps: () => integrationApps.apps(),
    connections: connectionsStore,
    suggestions: suggestionsStore,
    fetch,
    session,
    // The person's own choice for connectors (else their conversation choice), inside one metered request.
    // Integrations are free (owner, 2026-11-26), the agent work they run is not: the meter's refusal
    // (no credits left, no Pro on Cloud) reaches the person with its code, words and pay action.
    model: model(),
    metered: (fn, { userId, shareId, makes }) => workOn({ shareId }, () => runAIAction({ feature: 'connectors', userId, countsAsDraft: true, allOrNothing: true, makes }, fn)).catch(meterRefusal),
    applyOperations: agentSave,
    access: { forUser, forToken, reload: (shareId) => Slates.findOneAsync({ shareId }, { fields: { revision: 1 } }) },
    firstName: async (userId) => firstNameOf(await Meteor.users.findOneAsync(userId, { fields: { profile: 1, emails: 1 } })),
    namesFor: firstNamesReader,
    sanitizeName: sanitizeClientName,
    presence,
    vault,
    onAccount: vendorAccountSeen,
    signIn,
    probe,
    devOrigins: settings.devOrigins,
    origin: appOrigin,
    audit: (entry) => console.log('[connectors]', JSON.stringify({ ...entry, at: new Date().toISOString() })),
    gallery,
    integrations: integrationsStore,
    slateSettings: slateSettingsStore,
    slateList,
    // Google's card off in /admin/ai (or its client or key gone): Drive agents stop, and none joins.
    nativeOn: (address) => (address === GOOGLE_ADDRESS ? googleService.usable() : address === SLACK_ADDRESS ? slackService.usable() : address === CANVA_ADDRESS ? nativeEnabled('canva') : true),
    // Canva's place entries: ready, connect, or unset (not set up on this server: they say so, no Connect).
    nativeState: (address, userId) => (address === CANVA_ADDRESS ? canvaService.placeState(userId) : null),
    // Miro's and a past Zoom meeting's Import entries: their own status action (places.mjs PLACE_PICK_SHAPES),
    // run as the person, says unset, connect or ready. Anything it refuses leaves the row as it was.
    pickState: async (pick, principal) => {
      const status = PLACE_PICK_SHAPES[pick]?.status
      if (!status || !principal?.userId) return null
      const answer = await registry.run({ kind: 'person', userId: principal.userId }, status, {})
      return pickStateOf(answer?.body ?? answer)
    },
    // Async for every integration: the service awaits it (a plain null here once failed every non-Google disconnect).
    forget: async (integration) => (integration.address === GOOGLE_ADDRESS ? googleService.forget(integration.ownerId) : null),
    // Google Drive, Google Classroom and Google Cloud share one Google app: disconnecting (or sweeping) one
    // while another is connected forgets it here only.
    sharedGrant: async ({ ownerId, address }) => {
      return googleSharedBeyond(ownerId, address)
    },
    outside: outsideStore,
    placeMemory,
    // An answer's pictures: cleaned and stored as a phone's photos are, under the asker's upload names.
    photos: deps.photos,
  })
  // Community cards: this server's approved suggestions (the library's review queue), then Slatebox
  // Cloud's on a self-hosted install (cloud-library.mjs), each checked again as a card.
  const cloud = cloudLibraryOn({ via, settings: Meteor.settings }) ? startCloudCatalog(settings) : null
  const localCommunity = async () => {
    const rows = await LibraryItems.find({ kind: 'integration', status: 'published' }, { sort: { publishedAt: 1 }, limit: 200, fields: { title: 1, summary: 1, category: 1, kind: 1, status: 1, integration: 1, authorName: 1 } }).fetchAsync()
    return rows.map((row) => communityCard(row, { devOrigins: settings.devOrigins })).filter(Boolean)
  }
  communitySource = async () => [...(await localCommunity()), ...(cloud ? await cloud.catalog.cards() : [])]
  galleryCache = { at: 0, cards: null }
  // Suggesting a custom server for everyone goes through the library (library.submit kind integration):
  // the MIT core asks these, and only while enterprise code is unlocked (Cloud's key holds).
  const unlockedOr = (fn) => async (...args) => {
    if (!isUnlocked()) throw new ConnectorRefused(403, 'enterprise_locked', 'Integrations are not available on this server.')
    return fn(...args)
  }
  setLibraryIntegrations({
    forSubmit: unlockedOr((principal, input) => service.submissionOf(principal, input)),
    probe: unlockedOr((address) => service.reviewProbe(address)),
    covered: async (address) => Boolean(cardFor(address, await gallery())),
    changed: async () => { galleryCache = { at: 0, cards: null } },
  })
  // The interview (About you) plans its questions from the tools a person connected: names, cards and
  // kinds only, never an address, a token or anything a tool holds; none while the license does not hold.
  setProfileIntegrations({
    connected: async (userId) => {
      if (!isUnlocked() || !userId) return []
      if (await appsRefusal(userId)) return []
      const cards = await gallery()
      const rows = await integrationsStore.find({ ownerId: userId })
      return rows.map((doc) => profileIntegration(doc, cards))
    },
    // About you › "Use <tool> to personalize" (S3): the integrations that have a look-around, and the
    // bounded read-only look itself (service.lookAround: quarantined, capped, lookups only).
    sources: async (userId) => {
      if (!isUnlocked() || !userId) return []
      if (await appsRefusal(userId)) return []
      const cards = await gallery()
      return (await integrationsStore.find({ ownerId: userId })).map((doc) => profileSource(doc, cards)).filter(Boolean)
    },
    lookAround: async (userId, ref) => {
      if (!isUnlocked() || !userId) throw new ConnectorRefused(404, 'not_found', 'That tool is not connected.')
      return service.lookAround({ kind: 'person', userId }, { ref })
    },
  })
  // A board about a tool this person connected (tool-boards.mjs): its own items, read as they may read them (tool-work.mjs).
  setToolWork({
    read: async (principal, input) => {
      if (!isUnlocked()) throw new ConnectorRefused(404, 'not_connected', 'That tool is not connected.')
      return readToolWork({ readOwnTools: service.readOwnTools }, principal, input)
    },
  })
  // Keeping an action card's note approves its change: the app's suggestions.decide asks the service
  // first (only while enterprise code is unlocked; a locked server has no cards).
  deps.outsideAgentsRefused = (principal, slate) => service.outsideAgentsRefused(principal, slate)
  deps.suggestionGate = (principal, slate, choice) => (isUnlocked() ? service.gate(principal, slate, choice) : null)
  resumeGoogle = (integration) => service.resumeIntegration(integration)
  resumeSlack = (integration) => service.resumeIntegration(integration)
  moveToNative = (old, set) => service.moveNative(old, set)
  // A removed account (users.delete, a team deleted, a member removed): its integrations are
  // disconnected and each sign-in revoked at its vendor, whether or not enterprise code is unlocked
  // (a privacy promise); the app then removes every row the person owns (server/integrations). The
  // Slack workspaces it installed no longer name it (their bot token is the workspace's).
  addReviewSource({
    kind: 'integration',
    async list(userId) {
      const rows = await integrationsStore.find({ ownerId: userId })
      return rows.map((row) => ({ id: row._id, title: row.name || row.host || 'An integration', detail: row.host ? `Connected to ${row.host}` : null, waits: true }))
    },
    remove: (userId, id) => service.integrationDisconnect({ kind: 'person', userId }, { integrationId: id }),
  })
  setAccountIntegrations({
    forgetPerson: (userId) => service.forgetPerson(userId, {
      credentialRows: (id) => McpCredentials.find({ ownerId: id }, { fields: { ownerId: 1, address: 1 } }).fetchAsync(),
      natives: async (id) => {
        await slackService.forgetPerson(id)
        await linearService.forgetPerson(id)
        await miroService.forgetPerson(id)
        await canvaService.forgetPerson(id)
        await microsoftService.forgetPerson(id)
        await cloudConnect.forgetPerson(id)
        await vantaService.forgetPerson(id)
        await evidenceService.forgetPerson(id)
        // Slatebox Cloud Connect forgets the person's pseudonymous id and grants (tried again later when Cloud can't be reached)
        await connectHost.pairing()?.forgetPerson(id)
        // the Connect rows they hid and their ways back into a card (place-memory.mjs)
        await PlaceHidden.removeAsync({ _id: id })
        await PlaceResumes.removeAsync({ userId: id })
        await PlaceHandoffs.removeAsync({ userId: id })
      },
    }),
  })
  Meteor.startup(async () => {
    await McpConnections.rawCollection().createIndex({ slateId: 1, status: 1 })
    await PlaceResumes.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await PlaceHandoffs.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await PlaceHandoffs.rawCollection().createIndex({ userId: 1, shareId: 1, state: 1 })
    await VantaDeliveries.rawCollection().createIndex({ ownerId: 1, attestationId: 1, sentAt: -1 })
    await EvidenceAccounts.rawCollection().createIndex({ ownerId: 1 })
    await EvidenceDeliveries.rawCollection().createIndex({ ownerId: 1, attestationId: 1, sentAt: -1 })
    await McpConnections.rawCollection().createIndex({ ownerId: 1, address: 1 })
    await McpCredentials.rawCollection().createIndex({ ownerId: 1 })
    await McpSignins.rawCollection().createIndex({ stateHash: 1 })
    await McpSignins.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await McpSignins.rawCollection().createIndex({ install: 1, status: 1, claimBy: 1 }, { partialFilterExpression: { install: true } })
    await McpConnections.rawCollection().createIndex({ integrationId: 1, status: 1 })
    await Integrations.rawCollection().createIndex({ ownerId: 1, address: 1 }, { unique: true })
    await Integrations.rawCollection().createIndex({ ownerId: 1, rule: 1 })
    await OutsideActions.rawCollection().createIndex({ slateId: 1, actionId: 1 })
    await OutsideActions.rawCollection().createIndex({ connectionId: 1 })
    await OutsideActions.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await OutsideActions.rawCollection().createIndex({ ownerId: 1 })
    await Integrations.rawCollection().createIndex({ kind: 1, slackTeamId: 1, slackUserId: 1 })
    await SlackWorkspaces.rawCollection().createIndex({ teamId: 1 })
    await SlackEvents.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    // Connect once: each person's agents already on slates become their integrations (idempotent).
    const moved = await migrateIntegrations({ connections: connectionsStore, integrations: integrationsStore }).catch((error) => {
      console.warn('[connectors] integrations migration failed', error?.message)
      return null
    })
    if (moved?.created || moved?.linked) console.log('[connectors]', JSON.stringify({ kind: 'integrations_migrated', ...moved }))
    const resumed = await resumeLapsedIntegrations({ connections: connectionsStore, integrations: integrationsStore }).catch((error) => {
      console.warn('[connectors] resuming lapsed integrations failed', error?.message)
      return null
    })
    if (resumed?.resumed) console.log('[connectors]', JSON.stringify({ kind: 'integrations_resumed', ...resumed }))
    // With askBeforeSpending on, tools that can spend money start off: ones allowed before that are turned off once (their person
    // is told on Integrations). Off, this changes nothing.
    const moneyReset = await resetMoneyTools({ connections: connectionsStore, integrations: integrationsStore }).catch((error) => {
      console.warn('[connectors] turning off tools that can spend money failed', error?.message)
      return null
    })
    if (moneyReset?.integrations || moneyReset?.agents) console.log('[connectors]', JSON.stringify({ kind: 'tools_reset', ...moneyReset }))
    // Slack moved to its Web API: integrations still at its MCP address ask to connect again.
    const retired = await retireSlackMcp({ connections: connectionsStore, integrations: integrationsStore }).catch((error) => {
      console.warn('[connectors] retiring Slack MCP failed', error?.message)
      return null
    })
    if (retired?.marked) console.log('[connectors]', JSON.stringify({ kind: 'slack_mcp_retired', ...retired }))
    // Google Drive's fixed tools changed in a release (2026-12-02: save this slate to Drive): working
    // integrations and the slates they are on get the new list without connecting Google again.
    const driveRefreshed = await googleService.refreshTools().catch((error) => {
      console.warn('[connectors] refreshing Google Drive tools failed', error?.message)
      return 0
    })
    if (driveRefreshed) console.log('[connectors]', JSON.stringify({ kind: 'google_tools_refreshed', integrations: driveRefreshed }))
  })
  // Hourly: forget (and revoke) only true orphans: a sign-in never finished (no integration) or tokens
  // with no account record. Linear, Miro, Vanta and compliance-tool sign-ins have no integration row:
  // their own account rows keep them (credential-accounts.mjs) until the person disconnects or the grant fails.
  const hasAccount = createAccountRecords({ linear: linearAccountsStore, miro: miroAccountsStore, canva: canvaAccountsStore, microsoft: microsoftAccountsStore, vanta: vantaAccountsStore, evidence: evidenceAccountsStore, classroom: classroomAccountsStore, clouds: cloudAccountsStore })
  const sweep = () => {
    if (!isUnlocked()) return Promise.resolve()
    const kinds = {}
    const unknown = new Set()
    const owned = async (row) => {
      const found = await hasAccount(row)
      // A kind of sign-in credential-accounts.mjs does not know is kept: its scheme is logged.
      if (found === null) unknown.add(String(row.address).split(':')[0].slice(0, 20))
      return found
    }
    const onRemoved = (row) => {
      const kind = credentialKind(row.address)
      kinds[kind] = (kinds[kind] || 0) + 1
    }
    // a page of 500 at a time in _id order (paged-rows.mjs), never every credential in memory at once
    const page = (afterId, limit) => McpCredentials.find(afterId === null ? {} : { _id: { $gt: afterId } }, { fields: { _id: 1, ownerId: 1, address: 1, createdAt: 1 }, sort: { _id: 1 }, limit }).fetchAsync()
    return service.sweep(() => pagedById(page), { inUse: credentialInUse, hasAccount: owned, onRemoved })
      .then(({ removed }) => {
        // Kinds only (mcp, linear, …): never a person, an address or a token.
        if (removed) console.log('[connectors]', JSON.stringify({ kind: 'sweep', removed, kinds }))
        if (unknown.size) console.warn('[connectors]', JSON.stringify({ kind: 'sweep_kept_unknown', schemes: [...unknown] }))
      })
      .catch((error) => console.warn('[connectors] sweep failed', error?.message))
  }
  singleton('connectors.sweep', 3600000, sweep, { firstAfterMs: 60000 })
  // Add to Slack begun at Slack and never finished in Slatebox: Slack's grant is revoked (every 5 minutes, by one server)
  const sweepInstalls = () => signIn.sweepInstalls()
    .then(({ dropped, failed }) => {
      if (dropped) console.log('[connectors]', JSON.stringify({ kind: 'install_sweep', dropped }))
      // A grant that could not be opened, or that Slack did not confirm revoked: it may still be live there.
      if (failed) console.warn('[connectors]', JSON.stringify({ kind: 'install_sweep_failed', failed }))
    })
    .catch((error) => console.warn('[connectors] install sweep failed', error?.message))
  singleton('connectors.installSweep', 5 * 60000, sweepInstalls)

  // Everyone who can read a slate sees its invited agents, live (their ghosts come with the app's
  // agentSuggestions.forSlate, like every agent's).
  Meteor.publish('connectors.forSlate', async function forSlate(shareId) {
    // A key that ended while the server ran: the publication goes quiet like every action.
    if (typeof shareId !== 'string' || !isUnlocked()) return this.ready()
    const found = await forUser(shareId, this.userId)
    if (!found?.canRead) return this.ready()
    // nobody the actions would refuse is shown an outside agent to ask, or a change to approve
    if (await outsideApps.refusal({ userId: this.userId, where: { slateId: found.slate._id } })) return this.ready()
    const slateId = found.slate._id
    await keepSlateReadable(this, found.slate, { name: `opens ${shareId}`, may: async (userId) => (await presentationRights(shareId, userId)).opens })
    // No account ids leave the server: each screen gets `mine` (it invited this agent) and
    // `removable` (it may remove it: the inviter, or the slate's owner) instead of the inviter's id.
    const viewer = this.userId
    const ownsSlate = Boolean(viewer && found.slate.userId === viewer)
    // The address stays on the server: each screen gets the gallery card it came from (galleryId), so the
    // gallery can mark an agent "On this slate" and the chip can say what it adds.
    // The host only to the agent's own inviter (an internal server's address is theirs to share).
    // Someone outside the slate's team is told the name its inviter gave themselves, or none.
    const shown = async ({ _id, ownerId, address, galleryId, host, cardsAt, ...fields }, nameOf) => ({
      // cardsAt: when one of its owner's private cards last changed, told to them alone.
      ...fields, ...(nameOf && { inviterName: (await nameOf(ownerId)) || '' }), ...(viewer && ownerId === viewer && { host, ...(cardsAt && { cardsAt }) }), galleryId: galleryId || cardFor(address)?.id || null, retired: retiredFor(address)?.why || null, mine: Boolean(viewer && ownerId === viewer), removable: Boolean(viewer && (ownerId === viewer || ownsSlate)),
    })
    const cursor = McpConnections.find({ slateId, status: { $ne: 'removed' } }, { fields: { name: 1, inviterName: 1, host: 1, status: 1, ownerId: 1, slateId: 1, contextLevel: 1, colorIndex: 1, agentId: 1, createdAt: 1, cardsAt: 1, address: 1, galleryId: 1, joinedBy: 1, integrationId: 1 } })
    return publishShownComments(this, { name: 'mcpConnections', cursor, follow: (again) => followReader(this, found.slate, firstNamesReader, again), fieldsOf: shown })
  })

  // /admin/ai › Gallery's configuration row: yes or no only.
  const configured = async () => ({
    google: googleConfiguration(google(), { vaultKey: Boolean(master) }),
    ...(cloud && { cloudLibrary: await cloud.catalog.status() }),
  })
  // Recipes read Slack and Google as the person who set them up, through the same vault, fetches and read gate.
  setRecipeConnectors({ vault, integrations: integrationsStore, slack: { fetch: slackFetch, config: slackConfig, gates: gatesStore }, google: { fetch: googleFetch, config: google }, linear: { fetch: linearFetch, accounts: linearAccountsStore, service: linearService }, microsoft: microsoftImportHere() ? { fetch: microsoftFetch, accounts: microsoftAccountsStore } : null, clouds: { fetch: cloudsFetch, signIns: cloudConnect } })
  return { service, zoomInstall, takeFileApart, google: googleService, slack: slackService, linear: linearService, syncedCards, miro: miroService, canva: canvaService, microsoft: microsoftService, vanta: vantaService, evidence: evidenceService, slackEvents: slackEventsStore, signIn, origin: appOrigin, userFor, personFor, findGallery, configured, community: () => communitySource(), integrationApps, vault, signInFetch, connectFlows }
}

// Slatebox Cloud's Community cards on a self-hosted install: pulled at start and every few hours by one
// server at a time (a lease on the row), the last good copy served in between and while offline.
function startCloudCatalog(settings) {
  const fetch = createMcpFetch({ devOrigins: settings.devOrigins, userAgent: settings.userAgent, methods: ['GET'], maxRedirects: 0, maxBytes: CLOUD_LIBRARY_LIMITS.maxBytes, timeoutMs: CLOUD_LIBRARY_LIMITS.timeoutMs })
  // Another origin only in a development run (a fake Cloud in a test); production always asks Slatebox Cloud.
  const origin = (Meteor.isDevelopment && typeof Meteor.settings.enterprise?.cloudOrigin === 'string' && Meteor.settings.enterprise.cloudOrigin) || CLOUD_ORIGIN
  const store = {
    get: () => CloudCatalog.findOneAsync({ _id: 'cloud' }),
    put: (doc) => CloudCatalog.upsertAsync({ _id: 'cloud' }, { $set: doc }),
  }
  // Admin › Library's switch, read before every pull and read: off stops the pull and drops Cloud's cards at once
  const catalog = createCloudCatalog({ fetch, store, origin, isOn: () => librarySync.isOn(), log: (entry) => console.log('[connectors]', JSON.stringify(entry)) })
  const run = async () => {
    const until = new Date(Date.now() + 10 * 60 * 1000)
    const leased = await CloudCatalog.rawCollection().updateOne({ _id: 'lease', $or: [{ until: { $lt: new Date() } }, { until: { $exists: false } }] }, { $set: { until } }, { upsert: false })
      .then((r) => r.modifiedCount > 0)
      .catch(() => false)
    const first = !leased && !(await CloudCatalog.findOneAsync({ _id: 'lease' }).catch(() => null)) && (await CloudCatalog.insertAsync({ _id: 'lease', until }).then(() => true).catch(() => false))
    if (!leased && !first) return
    await catalog.sync()
    galleryCache = { at: 0, cards: null }
  }
  Meteor.setTimeout(() => run().catch((error) => console.warn('[connectors] cloud library failed', error?.message)), 15000)
  // turned back on: pull now rather than at the next interval; either way the gallery reads again
  librarySync.onChange((on) => {
    galleryCache = { at: 0, cards: null }
    if (on) run().catch((error) => console.warn('[connectors] cloud library failed', error?.message))
  })
  // per-pod: the timer only; run() takes the catalog lease first, so one server syncs
  Meteor.setInterval(() => run().catch((error) => console.warn('[connectors] cloud library failed', error?.message)), CLOUD_LIBRARY_LIMITS.everyMs)
  return { catalog, run }
}
