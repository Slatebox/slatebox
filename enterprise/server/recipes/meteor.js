// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of recipes: the collections (store.mjs), the workers every server runs (safe with
// any number of servers: queue.mjs), and the real dependencies:
//   slates     the app's own registry as the recipe (slates.applyOperations: suggestions or direct
//              saves, receipts, undo; comments.add), its event log (slateEvents) and the suggestion
//              store (the recipe's ghosts still waiting)
//   projects   the Projects interface the loader hands enterprise code (context.projects)
//   the agent  AI control's settings.ai.use.recipes, one metered action per run (metering.mjs)
//   webhooks   the guarded fetch outside agents use (https, public addresses only), secrets sealed
//              under the server's SLATEBOX_KEY_ENCRYPTION_KEY
// Workers: scheduler tick 30 s, queue 10 s, deliveries 15 s, sweeps hourly. None runs while
// settings.recipes.off is set, the install switch is off, or Cloud's key does not hold.
/* eslint-disable no-console */
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { singleton } from '/server/singleton'
import { takeFileApart } from '/server/apart/meteor'
import { MEMBERSHIP_FIELDS, isMemberOf, membershipsOf } from '/server/teams/memberships.mjs'
import { appsHeld, classSlates, outsideApps, savesQuietly, slatesRefused } from '/server/classroom/outside-apps-meteor'
import { addReviewSource } from '/server/account-review/meteor'
import { ensureDeclaredIndexes } from '/server/indexes/meteor'
import RECIPE_INDEXES from '../indexes/recipes.mjs'
import { Email } from 'meteor/email'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createAppRegistry } from '/server/actions/index.mjs'
import { deps, idempotency } from '/server/actions/mount'
import { sessionAuthorization } from '/server/exec/conversation.mjs'
import { suggestions as suggestionStore } from '/server/agents/suggestions-meteor.js'
import { deletedSlate } from '/server/deleted-slates/meteor'
import { presentationRights, resolvePresentationSlate } from '/server/methods/creative-slates'
import { projectAccess } from '/server/projects/access-meteor'
import { keepProjectList, keepProjectOpen, keepSlateReadable } from '/server/link-protection/live-recheck-meteor'
import req from '/server/methods/ai/req'
import { PROMPT_IDS, promptText } from '/server/ai-control/prompts/index.mjs'
import { countAgentRequest, markNothingMade, runAIAction, showsAnswer } from '/server/metering/context.mjs'
import { presence } from '/server/presence/meteor'
import { loadMasterKey, open as openSealed, seal } from '/server/metering/vault.mjs'
import { SlateEvents } from '/server/slate-save.js'
import { slateBoards } from '/imports/api/common/slate-boards.mjs'
import { samplesOn } from '/imports/api/common/component-add.mjs'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { firstNameOf } from '/imports/api/common/agent-label.mjs'
import { AgentSuggestions, Messages, Organizations, Projects, SlateAccess, Slates } from '/imports/api/common/models'
import { recipeLinkSharing } from '/server/methods/general-slate-link.mjs'
import { goesWithEndedClass } from '/server/sharing/ended-class-meteor'
import { SlateLinkSecrets } from '/server/link-protection/meteor'
import { firstNameOf as emailFirstName } from '/server/email/templates.mjs'
import { followRecipeOwners, recipeOwnerNames } from '/server/common/outside-names-meteor'
import AuthManager from '/imports/api/common/AuthManager'
import CONSTANTS from '/imports/api/common/constants'
import { createMcpFetch, checkMcpUrl } from '../mcp-fetch.mjs'
import { connectorSettings } from '../connector-settings.mjs'
import { quarantine } from '../results.mjs'
import { createRepoReader } from './reading/host.mjs'
import { boardRooms } from '../board-rooms.mjs'
import { addCredentialUser } from '../credential-users.mjs'
import { COLLECTIONS, createRecipeStore, forgetBackupsOf, forgetRunsOf } from './store.mjs'
import { createRecipeQueue, createScheduler, nextDueFor, RECIPE_LIMITS } from './queue.mjs'
import { CREDITS_REASON, createCreditsResume } from './credits-pause.mjs'
import { aiRefusal, userFields as meterUserFields } from '/server/metering/meteor.js'
import { createRunner } from './runner.mjs'
import { createSlateSaveListener } from './slate-saves.mjs'
import { createPermissions } from './permissions.mjs'
import { createPublicGate } from './public-gate.mjs'
import { createOutbound } from './webhooks/outbound.mjs'
import { createInbound } from './webhooks/inbound.mjs'
import { createPrWaiting, KEEPER as SYNC_KEEPER } from './pr-waiting.mjs'
import { createIntercepts } from './webhooks/intercept.mjs'
import { createHookAuthority } from './webhooks/authority.mjs'
import { createRecipeService } from './service.mjs'
import { followShown } from './runs-live.mjs'
import { createTeller } from './sight.mjs'
import { createRunUndo, slateForUndo } from './run-undo.mjs'
import { takenOn } from './ownership.mjs'
import { mayUndoFor, undoAgentWork } from '/server/actions/agent-suggestions.mjs'
import { commentedNotes } from '/server/actions/slate-access.mjs'
import { createInstallService } from './install.mjs'
import { setInstallReturn } from './install-return.mjs'
import { createRecipeAI, paidIn, recipeFeature, recipeRequest, runsWithoutAgent, withRecipeAI } from './metering.mjs'
import { workOn } from '/server/teams/working-on.mjs'
import { budgetLimits, createBudget } from './budgets.mjs'
import { createDrafter, DRAFT_LIMITS, DRAFT_SCHEMA } from './draft.mjs'
import { contentHash } from './reconcile.mjs'
import { BOARD_TEXT, boardText } from '../../common/recipes/board-text.mjs'
import { STATUS_ROLE } from './status-slate.mjs'
import { triggerOn } from '../../common/recipes/manifest.mjs'
import { createLiveGate, liveDriveIds } from '../../common/recipes/live-projects.mjs'
import { runFoldOnce } from './migrations/fold-github-2026-12.mjs'
import { runRepoSyncOnce } from './migrations/repo-sync-2026-12.mjs'
import { migrateSyncName } from './migrations/sync-name-2026-12.mjs'
import { createPauseMailer } from './pause-mail.mjs'
import { usableIntegrationQuery } from './connected.mjs'
import { libraryRecipeHooks } from './library.mjs'
import { setLibraryRecipes } from '/server/library/recipe-hooks.mjs'
import { setChatRecipes } from '/server/recipes-chat-hooks.mjs'
import { seedLibraryRecipes } from '/server/library/meteor.js'
import { addRemovalHooks } from '/server/removal-hooks.mjs'
import { isStudentAccount } from '/imports/api/common/classroom.mjs'
import { trash } from '/server/trash/meteor'
import { emailsOfUser } from '/imports/api/common/pasted-secret.mjs'

// A recipe reads an answer's words and links only: its pictures (base64) never reach a prompt.
const wordsOnly = (value) => {
  const { pictures, ...read } = quarantine(value)
  return read
}

const collections = Object.fromEntries(Object.values(COLLECTIONS).map((name) => [name, new Mongo.Collection(name)]))
const store = createRecipeStore((name) => collections[name].rawCollection())

// The registry the recipe writes through: the app's own, with the owner's session rights on each slate.
const registry = createAppRegistry({
  deps: { ...deps, authorizeTokenForSlate: async (token, shareId, write = false) => sessionAuthorization(await resolvePresentationSlate(shareId, token.userId, true, null, { inItsTeam: true }), token.userId, write) },
  idempotency,
  limiter: null, // a recipe's own budgets and run limits bound it (budgets.mjs, queue.mjs)
})

const appOrigin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
const slateRow = (slateId) => Slates.findOneAsync({ _id: slateId }, { fields: { nodes: 1, revision: 1, shareId: 1, creative: 1, boards: 1, options: 1, userId: 1, orgId: 1 } })

function slatesAdapter() {
  const shareOf = async (slateId) => (await Slates.findOneAsync({ _id: slateId }, { fields: { shareId: 1 } }))?.shareId
  const keyFor = (principal, slateId, plan) => `${principal.runId}:${slateId}:${contentHash(plan.operations).slice(0, 12)}`
  return {
    async read(slateId) {
      const slate = await slateRow(slateId)
      return slate ? { slate: { nodes: slate.nodes || [] }, revision: slate.revision ?? 0, shareId: slate.shareId, name: slate.options?.name || 'Untitled slate', boards: boardRooms(slate) } : null
    },
    async commented(slateId, userId) {
      const slate = await slateRow(slateId)
      return slate ? Object.fromEntries(await commentedNotes(deps, slate, { userId })) : {}
    },
    async events(slateId, since) {
      return SlateEvents.rawCollection().find({ slateId, revision: { $gt: since ?? -1 } }, { sort: { revision: 1 }, limit: 2000, projection: { slateId: 1, revision: 1, actor: 1, properties: 1, fields: 1, moves: 1 } }).toArray()
    },
    async waiting(slateId, principal) {
      const slate = await slateRow(slateId)
      if (!slate) return new Set()
      const { agentId } = await presence.identify(principal, slate)
      const ids = new Set()
      for (const action of await suggestionStore.list(slateId)) {
        if (action.agentId !== agentId) continue
        for (const item of action.items || []) {
          if (item.state !== 'pending') continue
          if (item.nodeId) ids.add(item.nodeId)
          if (item.association?.id) ids.add(item.association.id)
        }
      }
      return ids
    },
    // Where other agents' new notes wait on this slate (their ghosts): boxes a recipe places around.
    async ghosts(slateId, principal) {
      const slate = await slateRow(slateId)
      if (!slate) return []
      const { agentId } = await presence.identify(principal, slate)
      const boxes = []
      for (const action of await suggestionStore.list(slateId)) {
        if (action.agentId === agentId) continue
        for (const item of action.items || []) {
          const o = item.state === 'pending' && item.kind === 'add' ? item.node?.options : null
          if (o && [o.xPos, o.yPos, o.width, o.height].every(Number.isFinite)) boxes.push({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
        }
      }
      return boxes
    },
    async apply(principal, slateId, plan, expectedRevision) {
      const shareId = await shareOf(slateId)
      const idempotencyKey = keyFor(principal, slateId, plan)
      const { body } = await registry.run(principal, 'slates.applyOperations', { shareId, plan, expectedRevision, mode: 'save' }, { idempotencyKey })
      if (body.outcome === 'suggested') return { outcome: 'suggested', revision: expectedRevision, actionId: body.suggestion?.actionId || null }
      const receipt = await deps.operationRuns.findOneAsync({ tokenId: principal.tokenId, idempotencyKey }, { fields: { _id: 1 } })
      // The agent action this save was filed as, which Undo this run takes back (run-undo.mjs). A save that changed no
      // note (settings only, or nothing at all) files none.
      const action = await AgentSuggestions.rawCollection().findOne({ slateId, runId: principal.runId, mode: 'direct', 'items.revision': body.revision }, { projection: { _id: 1 } })
      const notesUnchanged = !action && (body.revision === expectedRevision || plan.operations.every((op) => op.kind === 'update_slate'))
      return { outcome: 'saved', revision: body.revision, operationRunId: receipt?._id || null, actionId: action?._id || null, ...(notesUnchanged && { notesUnchanged: true }) }
    },
    applyPreview: (slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: false }).slate,
    async comment(principal, slateId, noteId, text) {
      await registry.run(principal, 'comments.add', { shareId: await shareOf(slateId), noteId, text }, { idempotencyKey: `${principal.runId}:c:${noteId}` })
    },
    checking: async (slateId) => Boolean(await trash.checked(slateId)),
    paused: async (slateId) => (await suggestionStore.controlsOf(slateId)).paused,
    // The slate above this one and its level (nested-slate navigation): written only when they change.
    async setPlace(slateId, { up = null, level = null } = {}) {
      const row = await Slates.findOneAsync({ _id: slateId }, { fields: { 'options.up': 1, 'options.level': 1 } })
      if (!row) return false
      const nowUp = row.options?.up?.shareId || null
      const nowLevel = row.options?.level || null
      if (nowUp === up && nowLevel === level) return false
      const $set = {}
      const $unset = {}
      if (up) $set['options.up'] = { shareId: up }
      else $unset['options.up'] = ''
      if (level) $set['options.level'] = level
      else $unset['options.level'] = ''
      await Slates.updateAsync({ _id: slateId }, { ...(Object.keys($set).length && { $set }), ...(Object.keys($unset).length && { $unset }) })
      return true
    },
    // Living architecture's link setting on one of its slates (runner.mjs shareByLink): a person's own choice wins.
    async setLinkSharing(slateId, { open }) {
      const board = await Slates.findOneAsync({ _id: slateId }, { fields: { _id: 1, userId: 1, orgId: 1, options: 1 } })
      if (!board) return false
      const changed = await recipeLinkSharing(
        { board, boards: Slates.rawCollection(), grants: SlateAccess.rawCollection(), secrets: SlateLinkSecrets.rawCollection() },
        { open: Boolean(open), generateKey: () => Random.id(8), goesWithEndedClass },
      )
      if (changed) await Slates.rawCollection().updateOne({ _id: slateId }, { $inc: { sharingRevision: 1 } })
      return changed
    },
    async board(slateId, boardKey, instanceId) {
      const row = await store.notes.findOne({ instanceId, slateId, kind: 'board', key: boardKey })
      if (!row) return null
      const slate = await slateRow(slateId)
      const board = slate && slateBoards(slate).find((b) => b.id === row.noteId)
      if (!board) return null
      const w = board.model.workshop
      return { boardId: board.id, revision: board.revision ?? 0, slateRevision: slate.revision ?? 0, lanes: (w.lanes || []).map((l) => ({ id: l.id, label: String(l.label || '') })), cards: (w.cards || []).map((c) => ({ id: c.id, label: String(c.label || c.title || ''), laneId: c.laneId })), rules: (w.behaviour?.rules || []).map((r) => ({ id: r.id, kind: r.kind })) }
    },
    async addBoard(principal, slateId, { key, component, title, instanceId }) {
      const read = await slateRow(slateId)
      const { body } = await registry.run(principal, 'slates.applyOperations', { shareId: read.shareId, plan: { message: `Add ${title}`, operations: [{ kind: 'add_component', component, topic: boardText(title, BOARD_TEXT.title), expectedRevision: read.revision ?? 0 }] }, mode: 'save' }, { idempotencyKey: `${principal.runId}:${slateId}:board:${key}` })
      if (body?.boardId) await store.notes.updateOne({ _id: `${instanceId}:${slateId}:${body.boardId}` }, { $set: { instanceId, slateId, noteId: body.boardId, key, kind: 'board', owner: 'recipe', personProps: [], hash: component, gone: false, pending: false, updated: new Date() } }, { upsert: true })
    },
    /** What a board still has of the library's samples of this component: 'same', 'touched' or 'other' (component-add.mjs). */
    async samplesOn(slateId, boardId, component) {
      const slate = await slateRow(slateId)
      return samplesOn(slateBoards(slate).find((b) => b.id === boardId)?.model.workshop, component, catalogSamples)
    },
    // A board the recipe added and nobody changed goes the way a person's delete does: kept for Undo. expectedRevision: the slate's
    // as it was read; anything saved in between refuses it (slate_changed), so nobody's change goes with the board.
    async takeBoard(principal, slateId, boardId, expectedRevision) {
      const { shareId } = await slateRow(slateId)
      await registry.run({ ...principal, direct: true }, 'slates.applyOperations', { shareId, expectedRevision, plan: { message: 'Put a board with the recipe\'s own columns in its place', operations: [{ kind: 'delete_board', boardId }] }, mode: 'save' }, { idempotencyKey: `${principal.runId}:${slateId}:${boardId}:away:${expectedRevision}` })
    },
    // expectedRevision: the board's, as the run read it. Somebody saved in between: refused (slate_changed), as another card may
    // have a card's number by now. → the board's revision after it
    async boardEdits(principal, slateId, boardId, edits, expectedRevision) {
      const slate = await slateRow(slateId)
      try {
        const { body } = await registry.run(principal, 'slates.applyOperations', { shareId: slate.shareId, plan: { message: 'Keep the board up to date', operations: [{ kind: 'workshop_edits', boardId, edits, expectedRevision }] }, mode: 'save' }, { idempotencyKey: `${principal.runId}:${slateId}:${boardId}:${expectedRevision}:${contentHash(edits).slice(0, 12)}` })
        return body?.workshop?.revision ?? expectedRevision + 1
      } catch (error) {
        // which edit the board's rules refused, by kind (never its words)
        const at = error?.details?.editIndex
        console.warn('[recipes] board edit refused', error?.code, Number.isInteger(at) ? `edit ${at} (${edits[at]?.kind})` : '', edits.map((e) => e.kind).join(','))
        throw error
      }
    },
    async mermaidHash(slateId) {
      const slate = await slateRow(slateId)
      return slate ? contentHash((slate.nodes || []).map((n) => [n.options?.id, n.options?.text, (n.relationships?.associations || []).map((a) => a.childId)]).sort()) : null
    },
  }
}

// The agent's answer as JSON, through AI control's route for recipes (req resolves model and key);
// the system text and each instruction are the registry's (Admin › AI control › Prompts).
const RECIPE_PROMPTS = Object.freeze({ has: (id) => PROMPT_IDS.includes(id), text: (id, values) => promptText(id, values) })
function completeWith() {
  return async ({ purpose, prompt, schema, maxOut, userId, promptId, feature }) => {
    const turn = await req(recipeRequest({ purpose, prompt, schema, maxOut, userId, promptId, text: RECIPE_PROMPTS.text, feature }))
    // shape: the model answered, but not in the shape asked for (after its repair turn): that call only
    if (turn.abort) throw Object.assign(new Error(turn.abortMessage || 'The agent is not available.'), { code: turn.shape ? 'ai_unusable' : 'ai_refused', abortMessage: turn.abortMessage || null })
    return { json: turn.toolCall?.arguments || null, tokensIn: turn.usage?.prompt_tokens ?? turn.usage?.input_tokens, tokensOut: turn.usage?.completion_tokens ?? turn.usage?.output_tokens }
  }
}

// The signed-in person a page's request is from (its login token in a header, never a cookie), never a guest.
async function personFor(req) {
  const token = req.headers?.['x-slatebox-login-token']
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) }, { fields: { _id: 1, isAnonymous: 1 } })
  return user && !user.isAnonymous ? user._id : null
}

/** Starts recipes on this server. → what index.mjs hands its actions and routes. */
export function startRecipes({ via = null, isUnlocked = () => true, projects, recipeFor, catalog, vendorFactories = [], log = (entry) => console.log('[recipes]', JSON.stringify(entry)), audit = async () => {} }) {
  const settings = Meteor.settings.recipes || {}
  const connectors = connectorSettings(Meteor.settings, { development: Meteor.isDevelopment })
  const master = loadMasterKey()
  const worker = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  const clock = () => Date.now()
  const randomId = () => Random.id()

  // The switches (B.10). The install switch is read at most every few seconds.
  let installCache = { at: 0, value: null }
  const switches = {
    serverOff: async () => Boolean(settings.off) || !isUnlocked(),
    async installEnabled() {
      if (installCache.value !== null && Date.now() - installCache.at < 5000) return installCache.value
      const doc = await store.settings.findOne({ _id: 'install' })
      const value = typeof doc?.enabled === 'boolean' ? doc.enabled : via === 'cloud'
      installCache = { at: Date.now(), value }
      return value
    },
    async setInstallEnabled(enabled, userId) {
      await store.settings.updateOne({ _id: 'install' }, { $set: { enabled, enabledBy: userId, enabledAt: new Date() } }, { upsert: true })
      installCache = { at: 0, value: null }
    },
    orgRecipesOff: async (orgId) => Boolean((await Organizations.findOneAsync({ _id: orgId }, { fields: { recipesOff: 1 } }))?.recipesOff),
    // paused by the person, waiting until they have looked at what is on the account (server/account-review), or while
    // the account is turned off (a company's directory): it goes on when it is turned on again. Or a student account's; with a
    // project: or one of a class, for somebody in it (server/classroom/outside-apps.mjs)
    async ownerPaused(userId, projectId = null) {
      const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { 'profile.recipesPaused': 1, accountHold: 1, isDisabled: 1 } })
      return Boolean(user?.profile?.recipesPaused || user?.accountHold || user?.isDisabled === true || (await outsideApps.refusal({ userId, where: { projectId } })))
    },
    // the same rule, for slates of a project a recipe reads by name: the words that say why one of them is closed to them, or null
    slatesRefused,
    // in that team, whichever of their teams they have open: a recipe runs on when its owner looks at another one
    isMember: async (userId, orgId) => isMemberOf(await Meteor.users.findOneAsync({ _id: userId }, { fields: MEMBERSHIP_FIELDS }), orgId),
    isTeamAdmin: async (userId, orgId) => Boolean(await AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id], undefined, { inTeam: orgId })),
    setOwnerPaused: (userId, paused) => Meteor.users.updateAsync({ _id: userId }, { $set: { 'profile.recipesPaused': Boolean(paused) } }),
    setOrgRecipesOff: (orgId, off) => Organizations.updateAsync({ _id: orgId }, { $set: { recipesOff: Boolean(off) } }),
  }
  const firstName = async (userId) => firstNameOf(await Meteor.users.findOneAsync(userId, { fields: { profile: 1, emails: 1 } }))

  // Whom a project's recipes run for, as one reader may be told (common/outside-names-meteor.js).
  const namesFor = async (projectId, readerId) => recipeOwnerNames(await projects.get(projectId), readerId, firstName)

  // Webhook secrets, sealed per hook; null when this server has no master key (no hooks then).
  const sealer = {
    seal(hookId, plain) {
      if (!master) throw Object.assign(new Error('Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to add webhooks.'), { status: 409, code: 'no_master_key' })
      return seal({ master, owner: { ownerType: 'recipeHook', ownerId: hookId, provider: 'webhook' }, plaintext: plain })
    },
    open(hookId, sealed) {
      try {
        return openSealed({ master, owner: { ownerType: 'recipeHook', ownerId: hookId, provider: 'webhook' }, cipher: sealed })
      } catch {
        return null
      }
    },
  }
  const hookFetch = createMcpFetch({ devOrigins: connectors.devOrigins, userAgent: 'Slatebox/1.0 (recipe webhooks; +https://slatebox.com/docs/developers/recipe-webhooks)', methods: ['POST'], maxRedirects: 0, maxBytes: 256 * 1024, timeoutMs: 10000 })
  const checkHookUrl = (url) => {
    const { url: checked } = checkMcpUrl(url, { devOrigins: connectors.devOrigins })
    if (checked.protocol !== 'https:' && !connectors.devOrigins.includes(checked.origin)) throw new Error('Slatebox sends hooks only to https addresses.')
  }

  // A note for the person a recipe runs for: in its status slate's chat, where the project sees it.
  const notify = async (userId, message) => {
    log({ kind: 'notice', code: message.code, instanceId: message.instanceId || null })
    if (!message.instanceId) return
    const instance = await store.instances.findOne({ _id: message.instanceId })
    const statusId = instance?.slateMap?.[STATUS_ROLE]
    const shareId = statusId && (await Slates.findOneAsync({ _id: statusId }, { fields: { shareId: 1 } }))?.shareId
    if (shareId) await Messages.insertAsync({ author: 'Slatebox', timestamp: Date.now(), slateShareId: shareId, userId: 'slatebox', text: String(message.text || '').slice(0, 1000), type: 'chat' })
    // Out of agent credits (credits-pause.mjs): the person's own notification too (the bell), once per pause, with the
    // way to the recipe. No email: the pause mailer has no words for it.
    if (message.code === `recipe_${CREDITS_REASON}` && userId && instance?.projectId) {
      await Messages.insertAsync({
        timestamp: Date.now(), userId, text: String(message.text || '').slice(0, 1000), read: false, priority: 5,
        type: CONSTANTS.messageTypes.system, action: { type: CONSTANTS.messageActionTypes.link, url: `/projects/${encodeURIComponent(instance.projectId)}?tab=recipes` },
      })
    }
  }

  // The email to the person a recipe runs for when it pauses itself (pause-mail.mjs): only where this
  // server has a mail server; the status slate's chat line (notify) goes either way.
  const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)
  const tellOwner = createPauseMailer({
    sendEmail: (mail) => (mailAvailable() ? Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', ...mail }) : null),
    loadOwner: async (userId) => {
      const user = await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1, 'profile.firstName': 1 } })
      return user && { email: user.emails?.[0]?.address, isAnonymous: Boolean(user.isAnonymous), firstName: emailFirstName(user) }
    },
    projectName: async (projectId) => (await Projects.findOneAsync({ _id: projectId }, { fields: { name: 1 } }))?.name || '',
    appOrigin,
  })
  const queue = createRecipeQueue({ store, clock, worker, onOverLimit: (instance, { limit }) => tellOwner(instance, 'budget', { limit, integration: recipeFor(instance)?.manifest?.integration ?? null }) })
  const scheduler = createScheduler({ store, clock, queue })
  const hookAllowed = createHookAuthority({ projects })
  // whose webhooks wait: the person has yet to look at what is on the account (server/account-review), it is a student account
  // (appsHeld: both), or it is turned off (as ownerPaused above). Sign-ins and outside agents ask appsHeld alone: an account
  // that is off starts nothing
  // hook: the webhook something queued is for; it waits also while that team alone turned the person off (they are in others)
  const ownerWaits = async (userId, hook = null) => Boolean(await appsHeld(userId))
    || Boolean(typeof userId === 'string' && userId && await Meteor.users.findOneAsync({ _id: userId, isDisabled: true }, { fields: { _id: 1 } }))
    || Boolean(hook && await offInTeamOf(hook))
  const placeOf = async (hook) => {
    const instance = hook.scope?.instanceId ? await store.instances.findOne({ _id: hook.scope.instanceId }) : null
    return { instance, projectId: hook.scope?.projectId || instance?.projectId || null }
  }
  async function offInTeamOf(hook) {
    const { projectId } = await placeOf(hook)
    const orgId = projectId && (await projects.get(projectId))?.orgId
    return Boolean(orgId) && membershipsOf(await Meteor.users.findOneAsync({ _id: hook.ownerId }, { fields: MEMBERSHIP_FIELDS })).some((one) => one.orgId === orgId && one.disabled === true)
  }
  // what is queued for someone who lost the right to the webhook meanwhile is not sent (the rule it was queued by, in the
  // project's own team: having another team open loses nothing); a webhook whose recipe is gone says what it had to say
  const stillTheirs = createHookAuthority({ projects: { roleFor: projects.roleInItsTeam } })
  const hookOver = async (hook) => {
    const { instance, projectId } = await placeOf(hook)
    return Boolean(projectId) && !(hook.scope?.instanceId && !instance) && !await stillTheirs(hook, instance)
  }
  // a slate as this person opens it (canRead false: not for them; gone: it was deleted)
  const slateIdFor = async (principal, shareId) => {
    const opened = await resolvePresentationSlate(shareId, principal.userId)
    if (!opened?.slateBase) {
      const shut = { slateId: null, canRead: false, canEdit: false }
      if (await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })) return shut
      // deleted: as its place in a project would open it for them (the trash, or what is kept of it)
      const was = principal.userId ? await deletedSlate(shareId) : null
      return { ...shut, gone: true, canRead: Boolean(was && (was.userId === principal.userId || await projectAccess.slateProjectRole(was, { _id: principal.userId }, { token: true }))) }
    }
    return {
      slateId: opened.slateBase._id, canRead: Boolean(opened.accessLevel), canEdit: Boolean(principal.userId && opened.canEdit),
      // whom this person is told a recipe here runs for: a name only in the slate's team (common/outside-names-meteor.js)
      names: () => recipeOwnerNames({ orgId: opened.slateBase.orgId, ownerId: opened.slateBase.userId }, principal.userId, firstName),
    }
  }
  const outbound = createOutbound({ store, clock, fetch: hookFetch, sealer, notify, hookAllowed, mayTell: createTeller({ projects, slateIdFor }), held: ownerWaits, over: hookOver, log: (level, code, msg) => log({ kind: 'delivery', level, code, msg }) })
  const intercepts = createIntercepts({ store, clock, fetch: hookFetch, sealer, hookAllowed, held: ownerWaits, log: (level, code, msg) => log({ kind: 'intercept', level, code, msg }) })
  const vendors = new Map()
  const trigger = async (selector, event, { debounceMs = 0 } = {}) => {
    // a Sync to GitHub pull request merged or closed on GitHub: its "Waiting for you" goes (pr-waiting.mjs)
    if (event?.event === 'github.pull_request' && event.action === 'closed') {
      await prWaiting.closed({ selector, repo: event.repo, number: event.number, merged: event.merged, base: event.baseRef }).catch((error) => console.warn('[recipes] pull request closed', error?.message))
    }
    // a recipe paused for want of agent credits is matched too: queue.trigger keeps its events for when it starts again,
    // and a lost sign-in or access is its state from then on (not a credits pause the sweep would resume into a failure)
    const matched = await store.instances.find({ $and: [{ $or: [{ state: 'active' }, { state: 'paused', pausedReason: CREDITS_REASON }] }, selector] }, { limit: 200 }).toArray()
    for (const instance of matched) {
      const spec = instance.triggers?.find((t) => t.kind === 'vendor' && t.event === event.event)
      // a trigger a setting turns on (Living architecture: code's pull request comments) queues nothing while it is off
      if (spec && triggerOn(recipeFor(instance)?.manifest, instance, { kind: 'vendor', event: event.event })) await queue.trigger(instance._id, event, { debounceMs: spec.debounceMs ?? debounceMs })
    }
    return matched.length
  }
  let runner = null
  let service = null
  // the one gate before anything goes to GitHub (public-gate.mjs)
  const publicGate = createPublicGate({ store, projects, slates: slatesAdapter(), accountsOf: async (userId, providers) => (await vendors.get('clouds')?.accountsOf?.(userId, providers)) || [] })
  const permissions = createPermissions({
    publicGate,
    store, clock, audit, manifestFor: (instance) => recipeFor(instance)?.manifest || null,
    vendorOf: (kind) => vendors.get(String(kind).split('.')[0]) || null,
    emit: (event) => outbound.emit(event),
    // a Sync to GitHub keeper's grant for one recipe (grantedFor): that recipe's sync turns off, the keeper keeps the others
    onRevoked: async (instance, grant) => {
      if (grant?.grantedFor && service && (await service.onKeeperGrantRevoked(instance, grant))) return
      return runner.stopInstance(instance, 'paused', 'grant_revoked')
    },
  })
  // the install wizard (made below): where a vendor's sign-in sends its person back
  let install = null
  for (const factory of vendorFactories) {
    const vendor = factory({
      store, clock, trigger, settings: Meteor.settings, log, permissions, master, origin: appOrigin, audit, takeApart: takeFileApart,
      wizardBack: (state) => (install ? install.backFor(state) : null),
      personFor,
      signInOf: async (userId) => {
        const github = (await Meteor.users.findOneAsync(userId, { fields: { 'services.github.id': 1, 'services.github.username': 1 } }))?.services?.github
        return github?.id ? { id: String(github.id), login: github.username || null } : null
      },
      already: async (userId, repo, installationId) => Boolean(await store.instances.findOne({ ownerId: userId, state: { $ne: 'deleted' }, 'match.github.installationId': installationId, 'match.github.repos': repo }, { projection: { _id: 1 } })),
      linked: (userId, installationId) => service?.githubConnected(userId, installationId),
      refusedTo: (userId) => outsideApps.refusal({ userId }),
      collection: (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name),
    })
    vendors.set(vendor.name, vendor)
  }
  // "Ready to merge" (pr-waiting.mjs): a sync pull request waiting for its person, in the bell and on the recipe
  const prWaiting = createPrWaiting({
    instances: store.instances, runs: store.runs, clock,
    messages: {
      insert: (doc) => Messages.insertAsync({ ...doc, type: CONSTANTS.messageTypes.system }),
      update: (selector, set) => Messages.updateAsync({ ...selector, type: CONSTANTS.messageTypes.system }, { $set: set }, { multi: true }),
    },
    notice: (instanceId, userId, text) => notify(userId, { code: 'repo_sync_pr_merged', instanceId, text }),
    // read only: whether the pull request it told about merged (one call, only when it is no longer the one written to)
    pullState: async (keeper, number) => {
      const github = vendors.get('github')
      if (!github?.session || !keeper.config?.repo) return null
      const pull = await (await github.session(keeper)).pull(keeper.config.repo, number)
      if (!pull) return null
      return { state: pull.merged || pull.merged_at ? 'merged' : pull.state === 'closed' ? 'closed' : 'open', base: pull.base?.ref ?? null, mergedAt: pull.merged_at ?? null, mergeable: pull.mergeable ?? null }
    },
    // the bell only for a person who can still see the keeper's project
    canSee: async (userId, projectId) => Boolean(projectId && (await projects.roleFor(userId, projectId))),
    recipePath: (instance) => (instance.projectId ? `/projects/${encodeURIComponent(instance.projectId)}?tab=recipes&recipe=${encodeURIComponent(instance._id)}` : null),
    log,
  })
  // the recipes that read a repository's files run in a process of their own (reading/host.mjs); its program is loaded at the first
  const reader = createRepoReader({ program: async () => (await import('./reading/generated/program.mjs')).default, log: (error) => console.warn('[recipes] reading', error.code, error.cause?.message || '') })
  runner = createRunner({
    reader,
    store, queue, clock, recipeFor, projects: projects.inItsTeam, switches, vendors, slates: slatesAdapter(), presence, permissions, publicGate, outbound, intercepts,
    complete: completeWith(), prompts: RECIPE_PROMPTS, claimUse: () => countAgentRequest(), withAI: withRecipeAI(runAIAction, (instance) => recipeFor(instance)?.manifest || null, { showsAnswer }), audit, notify, onPaused: tellOwner, firstName, quarantine: wordsOnly, origin: appOrigin,
    budgetOverrides: () => Meteor.settings.selfHosted?.recipes?.budgets || null,
    onUnexpected: (error, where) => console.warn('[recipes] run failed', where.recipeId, where.runId, String(error?.stack || error).split('\n').slice(0, 6).join(' | ')),
    // Living architecture's Diagrams as code follow its slates after each of its runs (the service is made below)
    // and any recipe's Sync to GitHub keepers follow its slates (repo-sync.mjs)
    // and a keeper's pull request, waiting or merged (pr-waiting.mjs)
    onRunDone: async (instance) => {
      if (instance?.recipeId === SYNC_KEEPER) await prWaiting.afterRun(instance).catch((error) => console.warn('[recipes] pull request state', error?.message))
      return instance?.recipeId === 'github-architecture' ? service?.refreshCompanions(instance._id) : instance?.repoSync?.on ? service?.refreshKeepers(instance._id) : null
    },
  })
  // Recipes paused for want of agent credits (credits-pause.mjs): resumed once the meter's own precheck says their
  // person may start the agent again (a new month or day, a top-up, Pro, their own key), as recipes.resume would.
  const creditsResume = createCreditsResume({
    store, clock, nextDueFor, audit,
    emit: (event) => outbound.emit(event),
    canRun: async (instance) => {
      const manifest = recipeFor(instance)?.manifest || null
      if (runsWithoutAgent(instance, manifest)) return true
      const user = await Meteor.users.findOneAsync(instance.ownerId, meterUserFields)
      return Boolean(user) && !(await workOn(paidIn(instance), () => aiRefusal(user, recipeFeature(manifest))))
    },
  })
  // Slate saves, for the recipes that keep a slate in step with a file (slate_saved triggers).
  const slateSaves = createSlateSaveListener({ store, queue, clock, savesQuietly })
  // whether the person connected the integration a recipe needs (their integrations, by address)
  // GitHub: an installation of the Slatebox GitHub App the person's own GitHub sign-in sees.
  // (Linear for recipes is its own sign-in, not the Linear MCP card: its account row, active)
  const connectedFor = async (userId, integration) => {
    if (integration === 'github' && vendors.get('github')) return (await vendors.get('github').stores.installations.forUser(userId)).length > 0
    const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
    if (integration === 'linear') return Boolean(await db.collection('linearAccounts').findOne({ _id: userId, status: 'active' }, { projection: { _id: 1 } }))
    // the clouds are connected one by one in the recipe's settings (each answers for itself on a run): never a step that blocks
    if (integration === 'clouds') return true
    // (Microsoft for recipes is the sign-in Import from SharePoint or OneDrive made: its account row, active)
    if (integration === 'microsoft') return Boolean(await db.collection('microsoftAccounts').findOne({ _id: userId, status: 'active' }, { projection: { _id: 1 } }))
    // a row that needs signing in again (or paused) is not connected: Resume waits for the new sign-in
    return Boolean(await db.collection('integrations').findOne(usableIntegrationQuery(userId, integration), { projection: { _id: 1 } }))
  }
  // a picker's choices for the person: GitHub repositories the Slatebox App shows them, their Slack channels, their Linear teams
  const pickerOptionsFor = async (userId, picker) => {
    // (each checked against what the App can read now: one it cannot is marked, never ticked; vendors/github)
    if (picker === 'repos' && vendors.get('github')) return vendors.get('github').repoOptions(userId)
    if (picker === 'channels' && vendors.get('slack')?.channelsFor) return vendors.get('slack').channelsFor(userId)
    if (picker === 'linear-teams' && vendors.get('linear')?.teamsFor) return vendors.get('linear').teamsFor(userId)
    // Living architecture: infrastructure's clouds: each one and whether the person connected it
    if (picker === 'infra-providers' && vendors.get('clouds')?.connections) return vendors.get('clouds').connections(userId)
    return []
  }
  const fileNamesFor = async (userId, ids) => (vendors.get('google')?.fileNames ? vendors.get('google').fileNames(userId, ids) : {})
  const boards = slatesAdapter()
  const runUndo = createRunUndo({
    runs: store.runs, clock,
    findAction: (slateId, actionId) => AgentSuggestions.rawCollection().findOne({ _id: actionId, slateId }),
    slateOf: slateForUndo({ read: boards.read, deps, roleFor: (userId, projectId) => projects.roleFor(userId, projectId), mayUndoFor }),
    takenNotes: async (slateId) => (await store.notes.find(takenOn(slateId)).toArray()).map((row) => row.noteId),
    undoWork: (principal, choice) => undoAgentWork(principal, choice, { deps, now: () => new Date(clock()) }),
    applyPreview: boards.applyPreview,
  })
  service = createRecipeService({
    publicGate, store, queue, runner, clock, runUndo,
    ownAccount: async (userId) => {
      const user = await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1, isDisabled: 1, classroom: 1 } })
      return Boolean(user) && !user.isAnonymous && !user.isDisabled && !isStudentAccount(user)
    },
    randomId, recipeFor, catalog, projects, switches, permissions, outbound, sealer, checkHookUrl, origin: appOrigin,
    syncMapChanged: (shareIds) => slateSaves.forget(shareIds),
    slateIdFor,
    // a Diagrams as code going away takes its own "Synced with" notes off its slates (service.mjs clearSyncNotes)
    slates: boards,
    connected: (userId, integration) => connectedFor(userId, integration),
    // where Connect goes: GitHub's install screen for the Slatebox GitHub App (null until an admin makes the App)
    // (a server with no GitHub App set up says so: Sync to GitHub sends the person's admin to set it up; other callers catch it)
    connectUrl: async (userId, integration, target = null) => (integration === 'github' && vendors.get('github') ? vendors.get('github').installUrl(userId, target).catch((error) => { if (error?.code === 'github_app_missing') throw error; return null }) : null),
    firstName,
    namesFor,
    // a config picker's choices: the repositories the Slatebox GitHub App shows the person
    pickerOptions: (userId, _manifest, picker) => pickerOptionsFor(userId, picker),
    fileNames: fileNamesFor,
    // Sync to GitHub's check of one repository (the Slatebox GitHub App's installations the person sees)
    repoCheck: async (userId, repo, options) => (vendors.get('github')?.repoCheck ? vendors.get('github').repoCheck(userId, repo, options) : null),
    // Living architecture: infrastructure's clouds: a pasted read-only key (Hetzner, Linode, Scaleway) or AWS's
    // role, kept sealed, never shown again
    emailsOf: async (userId) => emailsOfUser(await Meteor.users.findOneAsync(userId, { fields: { emails: 1 } })),
    clouds: { connectKey: (userId, provider, given) => vendors.get('clouds').connectKey(userId, provider, given), disconnect: (userId, provider) => vendors.get('clouds').disconnect(userId, provider) },
    // recipes.draft: one metered call of recipes.draft for the person (their allowance or own key; an install's agent keys on self-host)
    drafter: createDrafter({
      ai: ({ userId, prompt }) => runAIAction({ feature: 'recipes', userId, detached: false, countsAsDraft: false, allOrNothing: true }, async () => {
        let refusal = null
        const ai = createRecipeAI({ instance: { ownerId: userId }, recipeId: 'custom', budget: createBudget(budgetLimits('low')), complete: async (args) => {
          try {
            return await completeWith()(args)
          } catch (error) {
            refusal = error?.abortMessage || null
            throw error
          }
        }, prompts: RECIPE_PROMPTS })
        const answer = await ai.json({ purpose: 'draft', prompt, schema: DRAFT_SCHEMA, maxIn: DRAFT_LIMITS.maxIn, maxOut: DRAFT_LIMITS.maxOut })
        // the agent's own sentence when it could not answer (no allowance left, no key on this install)
        if (!answer && refusal) throw Object.assign(new Error(String(refusal).slice(0, 300)), { status: 402, code: 'ai_refused' })
        if (!answer) markNothingMade()
        return answer
      }),
      connected: (userId, integration) => connectedFor(userId, integration),
      connectUrl: (userId, integration) => (integration === 'github' && vendors.get('github') ? vendors.get('github').installUrl(userId).catch(() => null) : null),
      options: async (userId, picker, projectId) => {
        if (picker === 'slates') return projectId ? (await projects.listSlates(projectId, { folders: true, userId })).slice(0, 500).map((row) => ({ value: row.shareId, label: row.name || 'Untitled slate' })) : []
        return pickerOptionsFor(userId, picker)
      },
      // "Make this a recipe": what the slate holds (its name, its boards and their lanes), for someone who can read it
      slateFacts: async (principal, shareId) => {
        const opened = await resolvePresentationSlate(shareId, principal.userId)
        if (!opened?.slateBase || !opened.accessLevel) return null
        const slate = opened.slateBase
        const boards = slateBoards(slate).slice(0, 8).map((b) => ({ component: b.model?.workshop?.catalogId || b.model?.workshop?.preset || null, title: String(b.model?.workshop?.title || '').slice(0, 80), lanes: (b.model?.workshop?.lanes || []).slice(0, 12).map((l) => String(l?.label || l?.title || '').slice(0, 60)) }))
        return { name: String(slate.options?.name || 'Untitled slate').slice(0, 120), boards, notes: (slate.nodes || []).length }
      },
    }),
    connectAgainBy: (instance) => (instance.match?.github ? vendors.get('github')?.connectAgainBy?.(instance) : null),
    // each vendor the recipe reads fills in its part (a release map: Linear's workspace, then GitHub's installation)
    resolveMatch: async (manifest, match, ownerId) => {
      let out = match
      for (const name of [...new Set([manifest.integration, ...Object.keys(manifest.needs || {})].filter(Boolean))]) {
        if (out?.[name] && vendors.get(name)?.resolveMatch) out = await vendors.get(name).resolveMatch(out, ownerId)
      }
      return out
    },
    isServerAdmin: async (userId) => Boolean(await deps.aiControlAdmin?.(userId)),
    audit,
    notify,
  })
  addReviewSource({
    kind: 'recipe',
    async list(userId) {
      const rows = await store.instances.find({ ownerId: userId }).toArray()
      return rows.map((row) => ({ id: row._id, title: row.name || row.recipeId || 'A recipe', detail: 'A recipe that runs for you.', waits: true }))
    },
    remove: (userId, id) => service.remove({ kind: 'person', userId }, id),
  })
  addReviewSource({
    kind: 'webhook',
    async list(userId) {
      const rows = await store.hooks.find({ ownerId: userId }).toArray()
      return rows.map((row) => {
        let host = null
        try { host = row.url && new URL(row.url).host } catch { /* shown without its host */ }
        return { id: row._id, title: host || 'A webhook', detail: row.direction === 'inbound' ? 'Lets another service start a recipe.' : 'Sends what your recipes do to this address.', waits: true }
      })
    },
    // its person may always end their own, whatever their role in the project is now
    async remove(userId, id) {
      const gone = await store.hooks.deleteOne({ _id: id, ownerId: userId })
      if (gone.deletedCount) await store.deliveries.deleteMany({ hookId: id, state: 'pending' })
    },
  })
  // The install wizard (/recipes/install/:key): one setup per person, made into a project and a draft at
  // Preview, turned on through the service as any recipe is (install.mjs).
  install = createInstallService({
    installs: store.installs, service, recipeFor, catalog, switches, clock,
    connected: (userId, vendor) => connectedFor(userId, vendor),
    connectUrl: (userId, vendor, target) => (vendor === 'github' && vendors.get('github') ? vendors.get('github').installUrl(userId, target).catch(() => null) : null),
    pickerOptions: async (userId, picker, projectId) => {
      if (picker === 'slates') return projectId ? (await projects.listSlates(projectId, { folders: true, userId })).slice(0, 500).map((row) => ({ value: row.shareId, label: row.name || 'Untitled slate' })) : []
      return pickerOptionsFor(userId, picker)
    },
    fileNames: fileNamesFor,
    roleFor: (userId, projectId) => projects.roleFor(userId, projectId),
    projectName: async (projectId) => (await Projects.findOneAsync({ _id: projectId }, { fields: { name: 1 } }))?.name || null,
    // a starter project (web/app/server/projects/core.mjs): out of the person's list until Turn on keeps it,
    // deleted when the setup is left, swept after a day untouched
    createProject: (principal, name) => projects.createStarter(principal, String(name).slice(0, 80), 'recipe install'),
    settleProject: (projectId) => projects.settleStarter(projectId),
    discardProject: (principal, projectId) => projects.discardStarter(principal, projectId),
    projectNames: (userId) => projects.driveNames(userId),
    installedFor: async (userId, recipeId) => {
      const rows = await store.instances.find({ ownerId: userId, recipeId, state: { $ne: 'draft' } }, { projection: { projectId: 1, config: 1 }, limit: 50 }).toArray()
      return Promise.all(rows.map(async (row) => ({ projectId: row.projectId, config: row.config || {}, projectName: (await Projects.findOneAsync({ _id: row.projectId }, { fields: { name: 1 } }))?.name || null })))
    },
    libraryItem: async (principal, itemId) => {
      const { body } = await registry.run(principal, 'library.get', { itemId })
      return body?.item?.kind === 'recipe' ? { itemId: body.item.id, version: body.version?.n ?? null, title: body.item.title, spec: body.version?.content?.spec || null } : null
    },
    forkLibrary: async (principal, input) => (await registry.run(principal, 'library.fork', input)).body,
    slatesOf: async (instanceId) => {
      const instance = await store.instances.findOne({ _id: instanceId })
      const ids = Object.entries(instance?.slateMap || {}).filter(([role]) => role !== STATUS_ROLE).map(([, id]) => id)
      return (await Slates.find({ _id: { $in: ids } }, { fields: { shareId: 1, 'options.name': 1 }, limit: 60 }).fetchAsync()).map((row) => ({ shareId: row.shareId, name: row.options?.name || 'Untitled slate' }))
    },
    // (a project's folders are projects under it: projects.listSlates counts the slates in them too)
    projectSlates: async (projectId) => (await projects.listSlates(projectId, { folders: true })).length,
    isGuest: async (userId) => Boolean((await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1 } }))?.isAnonymous),
  })
  // Slack's and Linear's sign-ins (enterprise/server/slack, linear) ask where a wizard's person goes back to
  setInstallReturn((principal, installId) => install.returnTo(principal, installId))
  // an account deleted: its setups in progress go with it (what it picked, where it was going)
  addRemovalHooks({ accountRemoved: (userId) => install.forgetPerson(userId) })
  addRemovalHooks({ accountRemoved: (userId) => forgetRunsOf(store, userId) })
  addRemovalHooks({ accountRemoved: (userId) => vendors.get('github')?.stores.installations.forgetPerson(userId) })
  addRemovalHooks({ accountRemoved: (userId) => forgetBackupsOf(MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('recipeMigrationBackups'), userId) })
  const inbound = createInbound({ store, clock, sealer, hookAllowed, held: ownerWaits, manifestFor: (instance) => recipeFor(instance)?.manifest || null, enqueue: (instance, t) => queue.enqueue(instance, t), isOn: async () => !(await switches.serverOff()) && (await switches.installEnabled()) })

  // A person's sign-in a recipe runs on stays while the recipe is live (the connectors' sweep).
  addCredentialUser(async (row) => (await store.instances.countDocuments({ ownerId: row.ownerId, state: { $in: ['active', 'paused', 'draft'] } })) > 0)
  projects.onDeleted?.((projectId) => service.onProjectDeleted(projectId))
  // a starter project with a recipe turned on in it is the person's: never discarded or swept
  projects.onHolds?.(async (_driveId, projectIds) => (await store.instances.countDocuments({ projectId: { $in: projectIds }, state: { $ne: 'draft' } })) > 0)
  // Someone unshared, lowered below editor or removed with their team: the recipes that run for them
  // there stop now (a run under way stops at its next step), not at their next run.
  projects.onAccessLost?.(({ projectId = null, userId = null } = {}) => service.ownerLostAccess(userId, projectId).catch((error) => console.warn('[recipes] ownerLostAccess failed', error?.message)))

  // The workers. Each pass checks the switches first; a pass that fails is logged and the next one runs.
  const on = async () => !(await switches.serverOff()) && (await switches.installEnabled())
  // per-pod: the queue drain spreads runs over servers (RECIPE_LIMITS.perProcess each); the scheduler, deliveries and reclaim take each row with a compare-and-set or a lease (queue.mjs, webhooks/outbound.mjs)
  const every = (ms, name, fn) => Meteor.setInterval(() => {
    on().then((yes) => (yes ? fn() : null)).catch((error) => console.warn(`[recipes] ${name} failed`, error?.message))
  }, ms)
  // housekeeping one server does for all of them
  const once = (ms, name, fn) => singleton(`recipes.${name}`, ms, () => on().then((yes) => (yes ? fn() : null)).catch((error) => console.warn(`[recipes] ${name} failed`, error?.message)))
  const drain = async () => {
    for (let k = 0; k < RECIPE_LIMITS.perProcess; k += 1) {
      const claimed = await queue.claim()
      if (!claimed) return
      // runs go on in the background; the next pass claims more while these work
      runner.runOne(claimed).catch((error) => console.warn('[recipes] run failed', error?.message))
    }
  }
  // Recipes banked in the library (kind recipe): the library core asks these (web/app/server/library/recipe-hooks.mjs),
  // and the recipes Slatebox puts there are seeded once recipes run here.
  const libraryHooks = libraryRecipeHooks({ service, recipeFor })
  // whether recipes are on here, read again every 30 seconds (the library asks it synchronously)
  let libraryOn = !settings.off && isUnlocked() && via === 'cloud'
  const readLibraryOn = () => on().then((yes) => { libraryOn = yes }).catch(() => {})
  // (the library and the chat reach recipes through no action of this module, so the rule for student accounts and class
  // slates is asked here)
  const mayUseApps = (fn) => async (principal, input) => {
    const words = await outsideApps.refusal({ userId: principal?.userId, where: { projectId: input?.projectId } })
    if (words) throw Object.assign(new Error(words), { status: 403, code: 'classroom_blocked' })
    return fn(principal, input)
  }
  setLibraryRecipes({ ...libraryHooks, install: mayUseApps(libraryHooks.install), on: () => libraryOn })
  // Ask Slatebox: a recipe request drafted and tried here (web/app/server/recipes-chat-hooks.mjs)
  setChatRecipes({ draft: mayUseApps((principal, input) => service.draft(principal, input)), preview: mayUseApps((principal, input) => service.preview(principal, input)), on: () => libraryOn })
  Meteor.startup(async () => {
    // the recipes' indexes (enterprise/server/indexes/recipes.mjs): one server per build, beside the start
    ensureDeclaredIndexes({ name: 'recipe-indexes', specs: RECIPE_INDEXES })
    await readLibraryOn()
    Meteor.setInterval(readLibraryOn, 30000) // per-pod: refreshes this server's own copy of the switch
    seedLibraryRecipes(libraryHooks.validate).catch((error) => console.warn('[recipes] library recipes not seeded', error?.message))
    every(30000, 'scheduler', () => scheduler.tick())
    every(10000, 'queue', drain)
    every(15000, 'deliveries', () => outbound.deliverDue())
    // recipes paused for want of agent credits start again once their person can run the agent (credits-pause.mjs)
    once(600000, 'credits', () => creditsResume.sweep())
    once(3600000, 'sweep', async () => {
      await queue.reclaim()
      const now = new Date()
      await store.grants.updateMany({ revokedAt: null, expiresAt: { $ne: null, $lt: now } }, { $set: { revokedAt: now, reason: 'expired' } })
      await store.deliveries.updateMany({ state: 'pending', created: { $lt: new Date(Date.now() - 14 * 86400000) } }, { $set: { state: 'dead' } })
      // a sync pull request with new changes that has waited a day since its last notification
      await prWaiting.sweep()
      // a keeper's pull request from before its state was kept: recorded silently (pr-waiting.mjs adopt)
      await prWaiting.adopt()
      // who somebody is on GitHub is kept while a recipe of theirs uses it (vendors/github/store.mjs)
      await vendors.get('github')?.stores.installations.forgetUnused(async (id) => (await store.instances.find({ 'match.github.installationId': id }, { projection: { ownerId: 1 } }).toArray()).map((row) => row.ownerId))
    })
    // and once soon after start, so a pull request merged before this shipped shows Merged without waiting an hour
    Meteor.setTimeout(() => on().then((yes) => (yes ? prWaiting.adopt() : null)).catch((error) => console.warn('[recipes] pull request adopt failed', error?.message)), 60000)
    every(RECIPE_LIMITS.leaseMs, 'reclaim', () => queue.reclaim())
  })

  // Live lists for the project's Recipes tab (read rights checked as recipes.list does).
  Meteor.publish('recipes.forProject', async function forProject(projectId) {
    if (typeof projectId !== 'string' || !this.userId || !isUnlocked()) return this.ready()
    if (!(await projects.roleFor(this.userId, projectId))) return this.ready()
    await keepProjectOpen(this, projectId, () => projects.roleFor(this.userId, projectId))
    // Each card says who its recipe runs for ("GitHub architect · runs for Ana"): the owner's first
    // name rides along as ownerName, read once per owner (a take-over changes ownerId and is read then).
    const cursor = collections.recipeInstances.find({ projectId }, { fields: { recipeId: 1, projectId: 1, name: 1, state: 1, pausedReason: 1, applyMode: 1, firstRunKept: 1, nextDueAt: 1, lastRun: 1, colorIndex: 1, ownerId: 1, slateMap: 1, created: 1, triggers: 1, spec: 1, specHash: 1, libraryItemId: 1, libraryVersion: 1, companionOf: 1, sourceIds: 1, lock: 1, 'repoSync.on': 1, 'repoSync.repo': 1, 'repoSync.folder': 1, 'repoSync.branch': 1, 'repoSync.mode': 1, pullRequest: 1, syncPullRequest: 1 } })
    // a class's: the card of a recipe that runs on saves says whose do not start it
    const ofClass = await classSlates.inClassProject(projectId)
    const names = new Map()
    const whose = new Map() // recipe → whom it runs for
    // As this person may be told now: out of the project's team, or in, the names on the page are told again.
    const told = await followRecipeOwners(this, { ...await projects.get(projectId), _id: projectId }, firstName, () => {
      names.clear()
      for (const [id, ownerId] of whose) tellOwner(id, ownerId)
    })
    const nameOf = (userId) => told(userId, (name) => { names.set(userId, name); return name })
    const tellOwner = (id, ownerId) => nameOf(ownerId).catch(() => null).then((name) => {
      if (whose.get(id) !== ownerId) return // gone, or taken over meanwhile
      try { this.changed('recipeInstances', id, { ownerName: name ?? null }) } catch { /* gone or stopped */ }
    })
    // by when its person must connect GitHub again, for the card
    const tellConnect = (id) => store.instances.findOne({ _id: id }, { projection: { ownerId: 1, 'match.github': 1 } })
      .then((row) => row?.match?.github && vendors.get('github')?.connectAgainBy?.(row))
      .then((by) => { if (by && whose.has(id)) this.changed('recipeInstances', id, { connectAgainBy: by }) }).catch(() => {}) // (gone or stopped)
    // What the last run ended with, in words: to someone who is told of that run (recipes.runsFor)
    const lastRuns = new Map()
    const tellNote = (id, lastRun) => {
      lastRuns.set(id, lastRun.runId)
      service.tellsRun(this.userId, id, lastRun.runId).then((told) => {
        if (told && lastRuns.get(id) === lastRun.runId) this.changed('recipeInstances', id, { lastRun })
      }).catch(() => {}) // (gone or stopped)
    }
    // and whether it left a board without the recipe's data, for the card and the recipe's page
    const tellBoard = (id, { runId }) => {
      lastRuns.set(id, runId)
      service.boardCall(this.userId, id, runId).then((call) => {
        if (call && lastRuns.get(id) === runId) this.changed('recipeInstances', id, { boardCall: { runId, call } })
      }).catch(() => {}) // (gone or stopped)
    }
    for (const { ownerId } of await collections.recipeInstances.find({ projectId }, { fields: { ownerId: 1 } }).fetchAsync()) {
      if (ownerId && !names.has(ownerId)) await nameOf(ownerId).catch(() => null)
    }
    const named = (id, given) => {
      // A run under way holds the instance's lock: the card says so (running), never the lock itself.
      const { lock, ...rest } = given
      const fields = 'lock' in given ? { ...rest, running: Boolean(lock?.runId) } : rest
      if (fields.lastRun?.runId) tellBoard(id, fields.lastRun)
      if (fields.lastRun?.note) {
        tellNote(id, fields.lastRun)
        fields.lastRun = { ...fields.lastRun, note: null }
      }
      if (!fields.ownerId) return fields
      whose.set(id, fields.ownerId)
      tellConnect(id)
      if (names.has(fields.ownerId)) return { ...fields, ownerName: names.get(fields.ownerId) }
      tellOwner(id, fields.ownerId)
      return { ...fields, ownerName: null }
    }
    const handle = await cursor.observeChangesAsync({
      added: (id, fields) => this.added('recipeInstances', id, { ...named(id, fields), ...(ofClass && { ofClass }) }),
      changed: (id, fields) => this.changed('recipeInstances', id, named(id, fields)),
      removed: (id) => { whose.delete(id); lastRuns.delete(id); this.removed('recipeInstances', id) },
    })
    this.onStop(() => handle.stop())
    this.ready()
  })
  // The live dot beside each project in the sidebar and on /projects (owner 2026-12-07): one subscription for
  // the drives a person lists, each recipe that is on in them or their folders as a small row (which drive,
  // runs by itself, last run, running now; enterprise/common/recipes/live-projects.mjs). Read rights as
  // recipes.forProject; the folders are read once, when it starts. A recipe the runner would skip
  // (runner.switchesSay: its owner paused their recipes, its team turned them off, its project is paused)
  // sends no row; those three switches are watched, so a pause or a resume shows without a reload.
  Meteor.publish('recipes.liveProjects', async function liveProjects(driveIds) {
    const asked = liveDriveIds(driveIds)
    if (!asked.length || !this.userId || !isUnlocked() || !(await on())) return this.ready()
    const driveOf = new Map()
    await Promise.all(asked.map(async (driveId) => {
      if (!(await projects.roleFor(this.userId, driveId).catch(() => null))) return
      driveOf.set(driveId, driveId)
      for (const folder of await projects.folders(driveId).catch(() => [])) driveOf.set(folder._id, driveId)
    }))
    if (!driveOf.size) return this.ready()
    // one of them is theirs to see no more: over, and the page asks again for those that still are
    const seen = [...new Set(driveOf.values())]
    await keepProjectList(this, 'live', seen, async () => (await Promise.all(seen.map((driveId) => projects.roleFor(this.userId, driveId)))).every(Boolean))
    const selector = { projectId: { $in: [...driveOf.keys()] }, state: 'active' }
    const gate = createLiveGate({
      added: (id, row) => this.added('recipeLive', id, row),
      changed: (id, row) => this.changed('recipeLive', id, row),
      removed: (id) => this.removed('recipeLive', id),
    }, driveOf)
    const handles = []
    let stopped = false
    this.onStop(() => { stopped = true; handles.forEach((h) => h.stop()) })
    const keep = (handle) => (stopped ? handle.stop() : handles.push(handle))
    const ownerIds = new Set()
    const orgIds = new Set()
    for (const { ownerId, orgId } of await collections.recipeInstances.find(selector, { fields: { ownerId: 1, orgId: 1 } }).fetchAsync()) {
      if (ownerId) ownerIds.add(ownerId)
      if (orgId) orgIds.add(orgId)
    }
    const watch = async (cursor, set) => keep(await cursor.observeChangesAsync({ added: set, changed: set }))
    await watch(Projects.find({ _id: { $in: [...new Set(driveOf.values())] } }, { fields: { recipesPaused: 1 } }), (id, f) => { if ('recipesPaused' in f) gate.drive(id, f.recipesPaused) })
    if (ownerIds.size) await watch(Meteor.users.find({ _id: { $in: [...ownerIds] } }, { fields: { 'profile.recipesPaused': 1 } }), (id, f) => { if ('profile' in f) gate.owner(id, f.profile?.recipesPaused) })
    if (orgIds.size) await watch(Organizations.find({ _id: { $in: [...orgIds] } }, { fields: { recipesOff: 1 } }), (id, f) => { if ('recipesOff' in f) gate.org(id, f.recipesOff) })
    // a person or team first seen after the start (a recipe added since) is read once
    const learn = ({ ownerId, orgId }) => {
      if (ownerId && !ownerIds.has(ownerId) && !gate.knows.owner(ownerId)) switches.ownerPaused(ownerId).then((v) => gate.owner(ownerId, v)).catch(() => {})
      if (orgId && !orgIds.has(orgId) && !gate.knows.org(orgId)) switches.orgRecipesOff(orgId).then((v) => gate.org(orgId, v)).catch(() => {})
    }
    keep(await collections.recipeInstances.find(selector, { fields: { projectId: 1, ownerId: 1, orgId: 1, triggers: 1, 'lastRun.at': 1, 'lock.runId': 1 } }).observeChangesAsync({
      added: (id, fields) => { learn(fields); gate.added(id, fields) },
      changed: (id, fields) => { learn(fields); gate.changed(id, fields) },
      removed: (id) => gate.removed(id),
    }))
    this.ready()
  })
  Meteor.publish('recipes.runsFor', async function runsFor(instanceId, limit = 20) {
    if (typeof instanceId !== 'string' || !this.userId || !isUnlocked()) return this.ready()
    const instance = await store.instances.findOne({ _id: instanceId })
    if (!instance || !(await projects.roleFor(this.userId, instance.projectId))) return this.ready()
    await keepProjectOpen(this, instance.projectId, () => projects.roleFor(this.userId, instance.projectId))
    const most = Math.min(50, Number(limit) || 20)
    const newest = () => collections.recipeRuns.find({ instanceId, mode: 'run' }, { sort: { created: -1 }, limit: most, fields: { trigger: 1, state: 1, created: 1, startedAt: 1, finishedAt: 1, durationMs: 1, stats: 1, changes: 1, writes: 1, skippedReason: 1, error: 1, note: 1, slates: 1, instanceId: 1 } })
    // (their words name slates: each time, only to someone who may open those now)
    await followShown(this, 'recipeRuns', {
      observe: (look) => newest().observeChangesAsync({ added: look, changed: look, removed: look }),
      read: () => newest().fetchAsync(),
      shown: (rows) => service.shownRuns(this.userId, instanceId, rows),
    })
    this.ready()
  })
  Meteor.publish('recipes.notesOn', async function notesOn(shareId) {
    if (typeof shareId !== 'string' || !isUnlocked()) return this.ready()
    const opened = await resolvePresentationSlate(shareId, this.userId)
    if (!opened?.slateBase || !opened.accessLevel) return this.ready()
    await keepSlateReadable(this, opened.slateBase, { name: `opens ${shareId}`, may: async (userId) => (await presentationRights(shareId, userId)).opens })
    return collections.recipeNotes.find({ slateId: opened.slateBase._id, owner: 'recipe', gone: false, pending: false }, { fields: { instanceId: 1, slateId: 1, noteId: 1, kind: 1 } })
  })

  // Living architecture in two (2026-12-03): Pull request impact folded into Living architecture: code, once
  // per database, under a lease (migrations/fold-github-2026-12.mjs); a failure is logged and tried at the next start.
  // Every row it changes or removes is copied to recipeMigrationBackups first (undoFold puts them back).
  Meteor.setTimeout(() => {
    const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
    runFoldOnce({ migrations: db.collection('recipeMigrations'), backups: db.collection('recipeMigrationBackups'), instances: store.instances, grants: store.grants, ledger: store.ledger, notes: store.notes, runs: store.runs, cards: store.cards, clock, log })
      .then((out) => out && log({ kind: 'migration', level: 'info', code: 'fold_github_done', msg: `folded ${out.folded.length}, kept ${out.kept.length}, updated ${out.updated}` }))
      .catch((error) => console.warn('[recipes] fold-github migration failed', error?.message))
  }, 20000)
  // Sync to GitHub on every recipe (2026-12-06): Living architecture's keepInRepo becomes its repoSync, its
  // companions name it as their source (their branch, cursor and pull request go on); after the fold above
  Meteor.setTimeout(() => {
    const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
    store.instances.createIndex({ sourceIds: 1 }, { sparse: true }).catch(() => {})
    runRepoSyncOnce({ migrations: db.collection('recipeMigrations'), backups: db.collection('recipeMigrationBackups'), instances: store.instances, grants: store.grants, clock, log })
      .then((out) => out && log({ kind: 'migration', level: 'info', code: 'repo_sync_done', msg: `architectures ${out.architectures}, companions ${out.companions}, grants ${out.grants}` }))
      .catch((error) => console.warn('[recipes] repo-sync migration failed', error?.message))
  }, 40000)
  // Sync to GitHub, one name (2026-12-07): keepers still named "Diagrams as code · <repo>" become "Sync to GitHub · <repo>"
  // (migrations/sync-name-2026-12.mjs). Idempotent, at every start; names a person gave are left as they are.
  Meteor.setTimeout(() => {
    const db = MongoInternals.defaultRemoteCollectionDriver().mongo.db
    migrateSyncName({ instances: store.instances, backups: db.collection('recipeMigrationBackups'), clock })
      .then((out) => log({ kind: 'migration', level: 'info', code: 'sync_name_done', msg: `sync-name: ${out.seen} old-named, ${out.renamed} renamed` }))
      .catch((error) => console.warn('[recipes] sync-name migration failed', error?.message))
  }, 45000)

  // A vendor says its instances lost their sign-in or access (an uninstalled App, a removed repository).
  const pause = async (selector, state = 'needs_sign_in') => {
    // a recipe paused for want of agent credits is matched too: queue.trigger keeps its events for when it starts again,
    // and a lost sign-in or access is its state from then on (not a credits pause the sweep would resume into a failure)
    const matched = await store.instances.find({ $and: [{ $or: [{ state: 'active' }, { state: 'paused', pausedReason: CREDITS_REASON }] }, selector] }, { limit: 200 }).toArray()
    for (const instance of matched) await runner.stopInstance(instance, state, state === 'blocked_access' ? 'access' : 'sign_in')
    return matched.length
  }
  return { service, install, inbound, outbound, vendors, store, queue, runner, trigger, pause, slateSaves: { slateSaved: async (save) => ((await on()) ? slateSaves.slateSaved(save) : 0) } }
}
