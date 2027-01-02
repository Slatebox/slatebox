// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Outside agents on a slate (Slatebox as an MCP client), without Meteor: the stores, the network,
// the models, the registry and presence are passed in (meteor.js wires the real ones; the tests
// pass fakes).
//
//   discover   reach the address (mcpFetch), list its tools, say in plain words what it can do
//   signIn     a server that needs sign-in: a popup sign-in flow (signin.mjs), or a pasted key or
//              token (useKey). What it issues goes into the person's vault (credentials.mjs).
//   connect    invite it onto one slate: the name it wears, the tools it may use (consent is to
//              each tool's hash), what it may see.
//   call       the inviter asks it something (in Ask Slatebox, "@name"). A gallery agent's known ask
//              runs its recipe (fixed steps, no planner); anything else is planned by Slatebox's
//              model (one round of two calls unless its recipe says more; read-me tools never
//              offered), the results are quarantined, a quarantined model lays them out (or a
//              recipe's output rule, or the Excalidraw recipe: only one of those per ask), trimmed
//              to what the request asked for ("a 3 node diagram" is 3 notes), and the whole answer
//              is saved ONCE as the agent through slates.applyOperations, where an agent's canvas edit
//              becomes a live suggestion (server/agents/suggestions.mjs): ghosts everyone on the
//              slate sees as they appear, the agent's named cursor moving to each.
//              Keeping, discarding and undoing are the app's own suggestions.decide (Keep all /
//              Discard all on the answer's frame and the agent's chip, Keep and Discard on a ghost
//              under the pointer, Undo per action),
//              by anyone who can edit the slate; an agent a person lets edit directly saves at once.
//              When the person's own words ask for a change elsewhere ("file the retry bug"), the
//              change planner proposes it with the agent's allowed change tools; nothing is changed
//              during the ask: each change lands in the same answer as an action card (outside.mjs)
//              that its inviter approves by keeping it (or declines by discarding it), unless they
//              let the agent act without asking (never for a destructive change).
//   approve    an action card's change is made, as its inviter, after its tool is checked again
//              against the consented hash; the card then says it was done, with its link.
//              A change that can spend or move money (money.mjs) is never on the slate: its card is its
//              inviter's alone, and only they approve it, signed in. No setting changes that.
//   disconnect the inviter (or the slate's owner) removes the agent from one slate; its waiting
//              suggestions are discarded, its waiting cards declined. The integration and its
//              sign-in stay (connect once).
//
// Integrations (owner, 2026-11-24: "connect once, invite anywhere"): a person's connected agent
// servers are kept once (the `integrations` store: one row per person and address, with the tools
// they consented to), apart from any slate. Connecting from a slate makes the integration too.
// From the Integrations page a person connects, reviews, disconnects (revoked and removed from every
// slate) and sets a standing rule: 'ask' (invite it yourself) or 'my_slates' (it joins every slate
// they own). Inviting an integration onto a slate needs no new sign-in and no new consent. A removal
// from a slate is remembered: a rule never brings it back there. A slate's owner may limit who
// brings outside agents onto it (outsideAgents: editors, owner, off). The sign-in lives as long as
// its integration, not its slates.
//
// Rules every entry point enforces (owner decisions 2026-11-23/24/26): enterprise code loaded
// (Slatebox Cloud, or any self-hosted install whose build carries it) and the kill switch off (the
// loader registers nothing otherwise). Integrations are free everywhere (owner, 2026-11-26): no plan
// is checked; the agent work they run is metered like any other (runAIAction); only the inviter can call the agent;
// everyone who can read the slate sees its cursor and ghosts; the person who keeps must be able
// to edit the slate.
import { createHash, randomBytes } from 'node:crypto'
import { parseMediaUrl } from 'slateboxjs/operations'
import { sameAgentName } from '/imports/api/common/agent-mention.mjs'
import { secretInPath, secretInPathSentence } from '/imports/api/common/library-model.mjs'
import { safeVendorLinks } from '/imports/api/common/vendor-links.mjs'
import { canonicalAddress, cardFor, DEAD_HOSTS, GALLERY, INVITE_CARDS, lookalikeHost, NATIVE_CARDS, retiredFor, writesAddress } from '../common/gallery.mjs'
import { checkMcpUrl, McpFetchRefused } from './mcp-fetch.mjs'
import { SignInNeeded } from './credentials.mjs'
import { SignInProblem } from './oauth.mjs'
import { KEY_PATTERN } from './signin.mjs'
import { asksForChange, asksToSendSlate, asksToSpend, capabilitySummary, defaultPolicy, destructiveArgs, normalizeTools, plainText, POLICIES, reconcile, sendSlatePointer, writtenText, sameWords } from './tools.mjs'
import { isDeepStrictEqual } from 'node:util'
import { judgeCall, moneyOff, moneyTool, PRIVATE_WORDS, privateDetails, storedTools } from './money.mjs'
import { settleTools } from './integrations-migrate.mjs'
import { asksBeforeSpending } from '../common/spending.mjs'
import { quarantine, safeLink } from './results.mjs'
import { anyPictures, settleAgentPictures } from './result-pictures.mjs'
import { actsWithoutAsking as actsByChoice, APPROVERS, CARD_LIMITS, cardLabel, cardText, failureOf, isApiToken, linkOf, previewOf, publicCard, openFirst } from './outside.mjs'
import { CONTEXT_LEVELS, packContext } from './context.mjs'
import { knownWriteArgs, proposalOf, proposeKnownWrite, slateContent } from './write-proposal.mjs'
import { entriesFor, entryTitle, matchSaveTo, parseEntryId, PLACE_FORMAT_SENDS, PLACE_IDS, PLACE_STATES, PLACES, recipeInstallHref } from '../common/places.mjs'
import { hrefFor, tileIdOf } from '../common/integrations-overview.mjs'
import { confirmWords, customEntryId, isCustomEntryId, isCustomServer, keepChoices, keptLabel, keptSuggestions, notNowChoices, placeSuggestions } from '../common/custom-places.mjs'
import { createPlaceMemory, hiddenMemoryStore } from './place-memory.mjs'
// The plan and layout words: the registry's (a version an administrator published, else the code's).
import { promptText } from '/server/ai-control/prompts/index.mjs'
import { delivered, giveBackRequest, markNothingMade } from '/server/metering/context.mjs'
import { refusalDetails } from '/server/metering/refusal-pay.mjs'
import {
  checkArguments, checkLayout, checkPlan, checkWrites, excalidrawElements, fitArgs, itemsFromLayout, layoutTool, linksIn, PLAN_LIMITS, planPrompt, planTool, recipeHint, translatePrompt,
  writePlanPrompt,
} from './translate.mjs'
import { excalidrawGroup } from './excalidraw.mjs'
import { ownSignInProblem } from '/server/metering/key-box.mjs'
import {
  checkAgentPlan, checkPlaces, cutWords, dedupeGroups, extract, FOLLOW_LIMITS, interleave, isReferenceTool, LOOK_LIMITS, matchIntent, matchWrite, outputNotes, pick, planLimits, rawData, rawText, AGENT_PLAN_LIMITS, requestBudget, requestValues,
  nestArgs, stepCalls, stepTool, trimToBudget,
} from './agent-plans.mjs'

export const AGENT_LIMITS = Object.freeze({ perSlate: 8, perOwnerPerSlate: 3, beatMs: 450, requestChars: 1000, nameChars: 32, orphanHours: 24, concurrentPerUser: 3, helloMs: 8000, integrationsPerOwner: 40 })

/** The standing rules an integration may have: invite it yourself, or it joins every slate you own. */
export const RULES = Object.freeze(['ask', 'my_slates'])
/** Who may bring outside agents onto a slate (its owner's choice). */
export const OUTSIDE_AGENTS = Object.freeze(['editors', 'owner', 'off'])

// A small in-memory store with the same shape as the Meteor ones (tests, and a service built without one).
export function memoryStore() {
  const rows = []
  const matches = (row, query) => Object.entries(query).every(([k, v]) => {
    if (v && typeof v === 'object' && '$ne' in v) return row[k] !== v.$ne
    if (v && typeof v === 'object' && '$in' in v) return v.$in.includes(row[k])
    return row[k] === v
  })
  return {
    rows,
    insert: async (doc) => {
      if (rows.some((row) => row._id === doc._id)) throw Object.assign(new Error('duplicate key'), { code: 11000 })
      rows.push(structuredClone(doc))
    },
    findOne: async (query) => rows.find((row) => matches(row, query)) || null,
    find: async (query) => rows.filter((row) => matches(row, query)),
    update: async (id, set) => Object.assign(rows.find((row) => row._id === id) || {}, set),
    // Changes a row only while its tools are still the ones that were read. → whether it did
    updateTools: async (id, was, set) => {
      const row = rows.find((r) => r._id === id)
      if (!row || !isDeepStrictEqual(row.tools, was)) return false
      Object.assign(row, structuredClone(set))
      return true
    },
    // Moves a row out of one of these states at once (no await between the look and the change).
    claim: async (id, from, set) => {
      const row = rows.find((r) => r._id === id)
      if (!row || !from.includes(row.state)) return false
      Object.assign(row, set)
      return true
    },
    remove: async (id) => {
      const at = rows.findIndex((row) => row._id === id)
      if (at >= 0) rows.splice(at, 1)
    },
  }
}

export class ConnectorRefused extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    if (details !== undefined) this.details = details
  }
}
// The meter's refusal (a Meteor.Error with its code and { pay }) as a refusal the registry passes on
// with its code, words and pay action (status 402), so Ask Slatebox can offer the pay sheet; past a used-up free
// allowance the next step goes with it (refusal-pay.mjs refusalDetails), for an agent to hand on.
// Anything else is thrown as it is.
export function meterRefusal(error) {
  if (typeof error?.error === 'string' && error?.details?.pay) throw new ConnectorRefused(402, error.error, error.reason || error.message, refusalDetails(error))
  throw error
}

const refuse = (status, code, message, details) => {
  throw new ConnectorRefused(status, code, message, details)
}

/** What its owner sees of an integration on the Integrations page: never a token. */
export function publicIntegration(doc, { slates = [], cards = GALLERY } = {}) {
  return {
    integrationId: doc._id,
    kind: doc.kind || 'mcp',
    name: doc.name,
    host: doc.host,
    address: doc.address,
    galleryId: doc.galleryId || cardFor(doc.address, cards)?.id || null,
    owner: 'personal',
    status: doc.status,
    // Why it needs sign-in, when its vendor ended it (Slack: the app was removed, or Slack moved off MCP).
    ...(typeof doc.statusNote === 'string' && doc.statusNote && doc.status !== 'active' && { statusNote: doc.statusNote }),
    // Slack: which workspace (its name only; one per person).
    ...(doc.kind === 'slack' && typeof doc.account?.teamName === 'string' && { workspace: doc.account.teamName }),
    rule: RULES.includes(doc.rule) ? doc.rule : 'ask',
    defaultContextLevel: doc.defaultContextLevel || 'request',
    signedIn: Boolean(doc.auth),
    ...(doc.auth && { auth: { kind: doc.auth.kind } }),
    scopes: Array.isArray(doc.scopes) ? doc.scopes.slice(0, 24) : [],
    tools: storedTools(doc).tools.map(({ name, title, group, policy, destructive, money }) => ({ name, title, group, policy, ...(destructive && { destructive: true }), ...(money && { money: true }) })),
    // The tools Slatebox turned off because they can spend money, until the person looks at them again (Review tools).
    ...(moneyOff(doc).length && { moneyOff: moneyOff(doc) }),
    // Connected at a card's read-only address (Linear's, before agents read and write): the card's
    // own address, where it can make changes (one more sign-in there: integrations.connect replaces).
    writesAt: (doc.kind || 'mcp') === 'mcp' ? writesAddress(doc.address, cards) : null,
    actWithoutAsking: doc.actWithoutAsking === true,
    ...(doc.changed?.length && { changed: doc.changed.map((c) => c.name) }),
    colorIndex: doc.colorIndex ?? 1,
    lastUsedAt: doc.lastUsedAt || null,
    createdAt: doc.createdAt || null,
    slateCount: slates.length,
    slates: slates.slice(0, 20),
  }
}

/**
 * What personalization may know of an integration (the interview plans its questions from it,
 * web/app/server/profile/integration-hooks.mjs): its name, the gallery card it came from and its kind.
 * Never its address, a token, its tools or anything it holds.
 */
export function profileIntegration(doc, cards = GALLERY) {
  return {
    name: String(doc?.name || ''),
    cardId: doc?.galleryId || cardFor(doc?.address, cards)?.id || null,
    kind: doc?.kind || 'mcp',
  }
}

/**
 * An integration About you can use to personalize (S3, 2026-11-26): one of the person's own MCP
 * integrations whose gallery card has a look-around (agent-plans.mjs checkLookAround), working now. Its
 * ref is its card's id (one per person: the switch personalSettings.sources['integration:<ref>']).
 * Names only, like profileIntegration: never an address, a token or a tool. → { ref, name, kind } | null
 */
export function profileSource(doc, cards = INVITE_CARDS) {
  // An MCP integration, or Slack (native, on its Web API): Google Drive reads only picked files.
  if (!doc || !['mcp', 'slack'].includes(doc.kind || 'mcp') || doc.status !== 'active') return null
  const card = (doc.galleryId && cards.find((c) => c.id === doc.galleryId)) || cardFor(doc.address, cards)
  if (!card || !checkAgentPlan(card.recipe)?.lookAround) return null
  return { ref: card.id, name: String(doc.name || card.name || ''), kind: doc.kind || 'mcp' }
}

/**
 * Whether an agent acts without asking here: its inviter's and the slate's choice (outside.mjs), never
 * for an integration whose card always asks (Slack: Slack's rule that a person reviews every
 * consequential action). Read from the built-in cards, which an administrator's edit cannot change.
 */
export const alwaysAsks = (doc) => Boolean(cardFor(doc?.address, INVITE_CARDS)?.alwaysAsk)
export const actsWithoutAsking = (connection, integration, slate = null) => !alwaysAsks(connection) && actsByChoice(connection, integration, slate)

/**
 * How an integration's answers are kept on a slate, from its built-in card (an administrator's edit
 * cannot change it): onlyOwnerSees, shown only to the person who asked until they keep them (Slack:
 * a private channel's or a DM's words must not reach everyone on a shared slate); pendingMs, how long
 * an answer nobody keeps, and a waiting approval card, are kept (Slack: a day, not 7 days).
 * → { onlyOwnerSees?: true, pendingMs?: number }
 */
/**
 * Who approves an agent's cards here: 'inviter' or 'editors' (its inviter's choice), except an
 * integration whose changes land in its inviter's own account (Google Drive: their own Drive), which
 * only its inviter approves, whatever the slate allows. From the built-in cards.
 */
export const ownAccountWrites = (address) => cardFor(address, NATIVE_CARDS)?.ownAccount === true || cardFor(address, INVITE_CARDS)?.ownAccount === true
export const approversOf = (doc) => (ownAccountWrites(doc?.address) ? 'inviter' : APPROVERS.includes(doc?.approvers) ? doc.approvers : 'inviter')

export const answerPolicy = (address) => {
  const card = cardFor(address, INVITE_CARDS)
  const hours = Number(card?.pendingHours)
  return {
    ...(card?.onlyAsker === true && { onlyOwnerSees: true }),
    ...(Number.isFinite(hours) && hours > 0 && { pendingMs: hours * 3600000 }),
  }
}

/** The principal an invited agent's work runs as: the inviter's account, named after the agent. */
export const connectorPrincipal = (connection, runId) => ({
  kind: 'agent',
  userId: connection.ownerId,
  tokenId: 'connector:' + connection._id,
  tokenName: connection.name,
  scopes: ['slates:read', 'slates:write'],
  runId,
  connector: { id: connection._id, name: connection.name, ...(Number.isInteger(connection.colorIndex) && { colorIndex: connection.colorIndex }) },
  ...answerPolicy(connection.address),
})

// The notes a change made from the slate sends (a recipe's write.content: Gamma's deck from this
// slate): write-proposal.mjs, shared by asking and places.run.
export { slateContent }

// readOwnTools: the calls one read may make, and the text kept of each answer (a meeting's transcript fits)
export const READ_LIMITS = Object.freeze({ calls: 6, chars: 1_500_000 })

/**
 * Who a vendor's access token is for, where it is a JWT that says so (Zoom's carry uid and aid):
 * read, never verified, and only those two claims. → { uid, aid } | null
 */
export function accountOfToken(token) {
  if (typeof token !== 'string' || token.length > 8192) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    const id = (value) => (typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null)
    const uid = id(claims?.uid)
    return uid ? { uid, aid: id(claims?.aid) } : null
  } catch {
    return null
  }
}

const newId = (prefix = '') =>prefix + randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x')

// The name on the slate: the inviter's words, cleaned by the same rule as every agent name
// (no "Slatebox", "admin", "official" ...). Never the server's own name unchecked.
export function slateName(raw, sanitize) {
  const name = sanitize(plainText(raw, AGENT_LIMITS.nameChars))
  return name || null
}

/**
 * What anyone who can read the slate sees of an agent; the inviter also sees its tools. galleryId:
 * the gallery card it was invited from (so the gallery can say "On this slate" without the address).
 */
export function publicConnection(doc, viewerId, cards = GALLERY, invitedBy = doc.inviterName) {
  const mine = doc.ownerId === viewerId
  return {
    connectionId: doc._id,
    galleryId: doc.galleryId || cardFor(doc.address, cards)?.id || null,
    // The agent's id on this slate: its suggestions and activity are filed under it (suggestions.list).
    agentId: doc.agentId || null,
    name: doc.name,
    colorIndex: doc.colorIndex ?? 1,
    invitedBy: invitedBy || '',
    // How it came here: a person invited it, or its owner's standing rule brought it.
    joinedBy: doc.joinedBy === 'rule' ? 'rule' : 'invite',
    integrationId: doc.integrationId || null,
    status: doc.status,
    signedIn: Boolean(doc.auth),
    mine,
    // The server's host is its inviter's business (an internal address says a lot): theirs alone.
    ...(mine && {
      host: doc.host,
      address: doc.address,
      contextLevel: doc.contextLevel,
      tools: storedTools(doc).tools.map(({ name, title, group, policy, destructive, money }) => ({ name, title, group, policy, ...(destructive && { destructive: true }), ...(money && { money: true }) })),
      ...(doc.changed?.length && { changed: doc.changed }),
    }),
    // Who approves its action cards, and whether it acts without asking here (on, off, or its integration's choice).
    approvers: approversOf(doc),
    acting: doc.acting === 'on' || doc.acting === 'off' ? doc.acting : 'inherit',
  }
}

// Where a setting's words name the agent's inviter (setActing).
const SETTING_WORDS = [[' sees what ', ' types'], [' sees only what ', ' types'], ['Only ', ' approves ']]

export function createConnectorService({
  connections, // { insert(doc), findOne(query), find(query) -> array, update(id, set), remove(id) }
  suggestions, // { agentIdOf(principal, slate), withdraw(person, slate, agentId), paused(slate) }: the app's suggestion store (server/agents/suggestions.mjs)
  fetch, // mcpFetch
  session, // { discover(address, fetch), callTool(address, fetch, { name, args, check }) }
  model, // async ({ feature, tool, system, user, userId, shareId }) -> the tool call's arguments (object), inside the metered request
  metered = (fn) => fn(), // (fn, { userId, shareId, makes }) runs fn inside one metered AI request (runAIAction)
  applyOperations, // async (principal, { shareId, plan, expectedRevision }, mode) -> { status, body }: an agent's save is a suggestion (202, outcome suggested)
  access, // { forUser(shareId, userId) -> { slate, canRead, canEdit } | null, forToken(principal, shareId) -> same | null, reload(shareId) -> slate }
  firstName, // async (userId) -> string
  // async (slate, readerId) -> async (userId) -> the first name an account gave itself, or null, for a reader outside the
  // slate's team (nobody: a text everyone reads); null for one in it (web/app/server/common/outside-names-meteor.js).
  namesFor = async () => null,
  sanitizeName, // agent-label.mjs sanitizeClientName
  presence, // { plan(principal, slate, steps), step(principal, slate, index, status), saved(principal, slate, { targets, message }), end(runId, outcome) }
  vault = null, // credentials.mjs: { available(), save(...), describe(userId, address), tokenFor(userId, address, { force }), remove(userId, address) }
  signIn = null, // signin.mjs: { plan({ address, challenge }), start({ userId, address, challenge, clientId }), status({ userId, flowId }) }
  probe = null, // (address, fetch) -> { open } | { challenge }: the server's sign-in challenge
  devOrigins = [],
  origin = () => null, // this Slatebox's own origin: a card a vendor approved for named origins only (card.origins) is offered there alone
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  later = (fn, ms) => setTimeout(fn, ms),
  audit = () => {},
  promptOf = promptText, // (id, values) -> the prompt's text (the registry)
  oauthApps = {}, // the pre-registered apps, or an async getter of them (integration-apps.mjs): a card with needsApp shows only once its vendor app is set up
  gallery = async () => INVITE_CARDS, // the live gallery (aiAgents, edited in /admin/ai), else the built-in cards (Slack's native card among them)
  integrations = memoryStore(), // { insert, findOne, find, update, remove }: each person's connected agent servers, apart from any slate
  slateSettings = memoryStore(), // { findOne({ _id: slateId }), insert, update }: a slate owner's outsideAgents choice
  slateList = async () => [], // async (slateIds, viewerId) -> [{ slateId, shareId, name }]: those slates the viewer can still open
  nativeOn = async () => true, // async (address) -> whether a native integration (Google) works on this server now
  // async (address, userId) -> a native integration's own state for a person's place entries ('ready',
  // 'connect', 'unset': not set up on this server), or null to read it from their integration row
  // (Canva keeps its connection in its own account row: enterprise/server/canva/canva.mjs placeState).
  nativeState = async () => null,
  // async (pick, principal) -> a pick entry's state ('ready', 'connect', 'unset') from its status action
  // (places.mjs PLACE_PICK_SHAPES: Miro's import, a past Zoom meeting), for cards that are not native; null
  // to read it as before. Never calls the vendor: the status actions read Slatebox's own rows.
  pickState = async () => null,
  forget = async () => {}, // async (integration): what a native integration kept per slate, forgotten when it is disconnected
  // async ({ ownerId, address }) -> whether another sign-in stands on the same vendor grant (Google Drive and
  // Google Classroom share one Google app, and Google ends the whole grant on any revoke): forgotten here,
  // not revoked at the vendor. A failed lookup counts as shared (never revoke on doubt).
  sharedGrant = async () => false,
  outside = memoryStore(), // { insert, findOne, find, update, claim?(id, fromStates, set) -> bool }: action cards (kind 'card') and act-without-asking changes (kind 'setting')
  onAccount = () => {}, // ({ ref, userId, address, account: { uid, aid } }): whose vendor account a sign-in is, as discovery learns it (vendor-accounts.mjs)
  // async ({ userId, where }) -> the words that say why this person may reach no outside app from here (a student account,
  // or somebody in a class on its slate), or null: web/app/server/classroom/outside-apps.mjs
  appsRefusal = async () => null,
  policy = async () => null, // async (userId, { feature, server }) -> null | { rule, reason }: the person's team's agent policy (web/app/server/agent-policy/hooks.mjs)
  placeMemory = createPlaceMemory({ hidden: hiddenMemoryStore(), resumes: memoryStore() }), // place-memory.mjs: the Connect rows each person hid, and Connect's way back into a card
  // The app's photo service (server/actions/mount.js deps.photos: cleanPicture, store, remove): an
  // answer's pictures land as photo notes (result-pictures.mjs). Without one they are left out and said.
  photos = null,
}) {
  // How many outside reaches each person has running now: a few at once, never a flood.
  const running = new Map()
  // Asked here too, not only as an action is called: a card is also approved by keeping its note (settleCards below).
  async function checkApps(principal, where = null) {
    const words = await appsRefusal({ userId: principal?.userId, where })
    if (words) refuse(403, 'classroom_blocked', words)
  }
  async function oneAtATime(principal, fn) {
    await checkApps(principal)
    const key = principal?.userId || ''
    const n = running.get(key) || 0
    if (n >= AGENT_LIMITS.concurrentPerUser) refuse(429, 'busy', 'Slatebox is still reaching outside servers for you. Wait for those to finish, then try again.')
    running.set(key, n + 1)
    try {
      return await fn()
    } finally {
      const left = (running.get(key) || 1) - 1
      if (left > 0) running.set(key, left)
      else running.delete(key)
    }
  }

  // A token (API, exec, MCP) by the token rule: its account's own rights on the slate, never an
  // unlisted link's (a bearer token carries no invitation). A signed-in page by its session's rule.
  const accessOf = (principal, shareId) =>
    (principal.kind === 'agent' && !principal.connector && access.forToken ? access.forToken(principal, shareId) : access.forUser(shareId, principal.userId))

  async function requireEditor(principal, shareId) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor')
      refuse(401, 'sign_in', 'Save your account to invite agents.')
    const found = await accessOf(principal, shareId)
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) refuse(403, 'forbidden', 'Only people who can edit this slate can do that.')
    return found.slate
  }
  // Anyone signed in may connect and invite integrations: never a guest or a visitor.
  const signedInPerson = (principal) => Boolean(principal?.userId) && principal.kind !== 'guest' && principal.kind !== 'visitor'
  // A signed-in person (never a guest), and, when a slate is named, someone who may edit it.
  async function requirePerson(principal, shareId) {
    if (shareId !== undefined && shareId !== null) return requireEditor(principal, shareId)
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor')
      refuse(401, 'sign_in', 'Save your account to connect integrations.')
    return null
  }
  // The slate owner's choice of who may bring outside agents here (editors by default).
  async function outsideAgentsOf(slate) {
    const row = await slateSettings.findOne({ _id: slate._id })
    return OUTSIDE_AGENTS.includes(row?.outsideAgents) ? row.outsideAgents : 'editors'
  }
  async function checkOutsideAgents(principal, slate) {
    const setting = await outsideAgentsOf(slate)
    if (setting === 'off') refuse(403, 'agents_off', 'This slate\'s owner turned off outside agents here.')
    if (setting === 'owner' && slate.userId !== principal.userId) refuse(403, 'owner_only', 'Only this slate\'s owner can bring outside agents here.')
  }
  /** Whether the slate's owner keeps outside agents off this slate, for this person (a recipe's run undone by their agent). */
  const outsideAgentsRefused = async (principal, slate) => {
    const setting = await outsideAgentsOf(slate)
    return setting === 'off' || (setting === 'owner' && slate.userId !== principal.userId)
  }
  async function requireReader(principal, shareId) {
    const found = principal?.userId ? await accessOf(principal, shareId) : null
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    return found
  }

  // Who invited an agent, as this person may know them: '' when that is not for them to know, and the words say it another way.
  const inviterFor = async (doc, nameOf) => (nameOf ? (await nameOf(doc.ownerId)) || '' : doc.inviterName || '')
  async function inviterSeenBy(doc, principal, slate = null) {
    const on = slate || (principal?.userId ? (await accessOf(principal, doc.shareId).catch(() => null))?.slate : null) || null
    return inviterFor(doc, await namesFor(on, principal?.userId || null))
  }
  // On a card's note, which everyone on the slate reads: names people gave themselves only.
  async function noteNames(doc, card = null) {
    const nameOf = await namesFor(null, null)
    if (!nameOf) return { inviter: doc.inviterName }
    return { inviter: await nameOf(doc.ownerId), ...(card?.decidedBy && { decidedBy: await decidedBySeen(card, nameOf) }) }
  }
  // Who decided a card: the name that account gave itself (with the token it used, as recorded), or null.
  async function decidedBySeen(card, nameOf) {
    const name = card.decidedById ? await nameOf(card.decidedById) : null
    return name && String(card.decidedBy || '').startsWith(name + "'s token ") ? card.decidedBy : name
  }

  // A server's tools as Slatebox treats them, with the gallery recipe's word for what each does (recipe.tools).
  async function toolsFrom(address, raw) {
    const recipe = checkAgentPlan(cardFor(address, await gallery())?.recipe)
    return normalizeTools(raw, recipe?.tools || null, address)
  }

  // Every call to an outside server goes through here. One that can spend or move money, or that is neither
  // plainly a lookup nor plainly an ordinary change (money.mjs says which), is sent only
  // when its connection's owner approved that very call, signed in (approver); one with a card number
  // or a postal address in it never is; one that sends a file is never sent as a lookup. Its words can end up on a card
  // everyone reads, so they hold only a name its owner gave themselves (noteNames).
  async function callServer(doc, { tool, args, check }, options, { approver = null, lookup = false } = {}) {
    const verdict = judgeCall(tool, args, doc.address)
    if (verdict.refused) refuse(403, 'private_details', verdict.refused)
    if (verdict.money && !(approver?.kind === 'person' && approver.userId === doc.ownerId))
      refuse(403, 'money_waits', `${verdict.unsure ? `Slatebox can't tell what that would do in ${doc.name}` : 'That could spend or move money'}, so only ${(await noteNames(doc)).inviter || 'the person who connected it'} can approve it.`, verdict.unsure ? { unsure: true } : undefined)
    if (verdict.file && lookup) refuse(403, 'carries_file', `${doc.name} wanted to send a file while looking something up, so Slatebox did not send it.`)
    return session.callTool(doc.address, fetch, { name: tool.name, args, check }, options)
  }

  // Tools whose own arguments show they can spend money (their names do not) are learned when their
  // server lists them: each that was allowed before is turned off once, here and on its integration.
  async function learnMoney(doc, listed) {
    const found = new Set((listed || []).filter((tool) => tool.money && !tool.startsOn).map((tool) => tool.name))
    const turned = (row) => ((row?.tools || []).some((entry) => found.has(entry.name) && !entry.money)
      ? row.tools.map((entry) => (found.has(entry.name) && !entry.money ? { ...entry, group: 'change', money: true, ...(entry.policy === 'allow' && { policy: 'off', moneyReset: true }) } : entry))
      : null)
    if (!turned(doc)) return
    // Each row as it is now, so what the person saves meanwhile stays (settleTools).
    const settled = await settleTools(connections, doc._id, turned, { now })
    if (settled) doc.tools = settled.tools
    if (doc.integrationId) await settleTools(integrations, doc.integrationId, turned, { now })
  }

  // The person's team may turn outside agents off, or allow only some servers (its agent policy).
  async function checkPolicy(principal, address) {
    const refusal = await policy(principal?.userId, { feature: 'outsideAgents', server: address })
    if (refusal) refuse(403, 'policy_blocked', refusal.reason, { rule: refusal.rule })
  }

  function checkAddress(raw) {
    const address = canonicalAddress(raw)
    if (!address) refuse(400, 'bad_address', 'That is not a web address.')
    try {
      checkMcpUrl(address, { devOrigins })
    } catch (error) {
      if (error instanceof McpFetchRefused) refuse(400, error.code, error.message)
      throw error
    }
    const host = new URL(address).host
    if (DEAD_HOSTS.some((dead) => host === dead || host.endsWith('.' + dead))) refuse(400, 'dead_listing', 'This listing points to a service that shut down.')
    return { address, host }
  }

  const fromProblem = (error) => {
    if (error instanceof ConnectorRefused) return error
    if (error?.code && typeof error.message === 'string' && error.name === 'McpProblem') {
      const refusal = new ConnectorRefused(422, error.code, error.message, error.details)
      // The server's own HTTP status, for the audit line (never sent to the page).
      if (Number.isInteger(error.status)) Object.defineProperty(refusal, 'upstreamStatus', { value: error.status })
      return refusal
    }
    return error
  }

  const fromSignIn = (error) => {
    if (error instanceof SignInNeeded) return new ConnectorRefused(error.code === 'held' ? 409 : 401, ['busy', 'held'].includes(error.code) ? error.code : 'needs_sign_in', error.message)
    if (error instanceof SignInProblem) return new ConnectorRefused(422, error.code, error.message)
    return fromProblem(error)
  }

  // The person's token for this address: null when they never signed in to it.
  async function tokenOf(userId, address, options) {
    if (!vault) return null
    return vault.tokenFor(userId, address, options)
  }

  // Whose vendor account the sign-in is (a JWT that says so, as Zoom's do): told to onAccount.
  async function accountSeen(userId, address, token) {
    const account = token ? accountOfToken(token) : null
    if (!account) return
    try {
      onAccount({ ref: cardFor(address, await gallery())?.id || null, userId, address, account })
    } catch { /* the listener's own */ }
  }

  // Discovery with the person's own sign-in when they have one. A refused token is renewed once
  // (refresh under the lease); still refused means "sign in again".
  async function discoverAs(userId, address) {
    const reached = await discoverWith(userId, address)
    if (reached.token) await accountSeen(userId, address, reached.token)
    return reached
  }
  async function discoverWith(userId, address) {
    let token = null
    try {
      token = await tokenOf(userId, address)
    } catch (error) {
      if (error instanceof SignInNeeded && error.code === 'needs_sign_in') return { needsSignIn: true, again: true }
      throw fromSignIn(error)
    }
    // A card whose server answers initialize openly and asks for a sign-in only on a tool call
    // (Google's): signed in first, so its tools are not consented to and then refused.
    if (!token && cardFor(address, await gallery())?.signInFirst) return { needsSignIn: true, again: false }
    try {
      return { found: await session.discover(address, fetch, { token }), token }
    } catch (error) {
      const problem = fromProblem(error)
      if (problem?.code !== 'needs_sign_in') throw problem
      if (!token) return { needsSignIn: true, again: false }
    }
    try {
      token = await tokenOf(userId, address, { force: true })
      return { found: await session.discover(address, fetch, { token }), token }
    } catch (error) {
      const problem = fromSignIn(error)
      if (problem?.code === 'needs_sign_in') return { needsSignIn: true, again: true }
      throw problem
    }
  }

  // What signing in to this server takes, read from its own metadata (every check in oauth.mjs).
  async function signInPlan(address) {
    if (!vault?.available?.() || !signIn || !probe) refuse(422, 'vault_off', 'Agents that need sign-in are not available on this server.')
    let challenge = null
    try {
      const answer = await probe(address, fetch)
      challenge = answer.challenge || null
    } catch (error) {
      throw fromProblem(error)
    }
    try {
      return { ...(await signIn.plan({ address, challenge })), keyAllowed: true }
    } catch (error) {
      // No sign-in details at all: a pasted key or token is the only way in.
      if (error instanceof SignInProblem && error.code === 'no_sign_in_details') return { method: 'key', keyAllowed: true, note: error.message }
      throw fromSignIn(error)
    }
  }

  async function discover(principal, input) {
    return oneAtATime(principal, () => discoverNow(principal, input))
  }

  // shareId: discovering from a slate's walkthrough. Without one: from the Integrations page.
  async function discoverNow(principal, { shareId, address: raw }) {
    const slate = await requirePerson(principal, shareId)
    const { address, host } = checkAddress(raw)
    await checkPolicy(principal, address)
    try {
      return await discoverAt(principal, slate, address, host)
    } catch (error) {
      // Why a discovery failed, for whoever reads the logs: the code and the server's status, never its words.
      audit({ kind: 'discover_failed', userId: principal.userId, host, code: typeof error?.code === 'string' ? error.code : 'unknown', status: error?.upstreamStatus ?? (Number.isInteger(error?.status) ? error.status : null) })
      throw error
    }
  }

  async function discoverAt(principal, slate, address, host) {
    const cards = await gallery()
    const card = cardFor(address, cards)
    // Already on this slate as this person's agent: the page says so and offers Manage (connect
    // refuses a second copy). Signing in again for it is still a discovery, so this is not a refusal.
    const here = slate ? (await connections.find({ slateId: slate._id, ownerId: principal.userId, status: { $ne: 'removed' } })).find((doc) => canonicalAddress(doc.address) === address) : null
    // Paused because its tools changed: inviting again is how its inviter looks at them (connect
    // updates that agent), so the walkthrough carries on instead of offering Manage.
    let alreadyHere = here ? { connectionId: here._id, agentId: here.agentId || null, name: here.name, text: `${here.name} is already on this slate.`, ...(here.status === 'paused' && { lookAgain: true, text: `${here.name}'s tools changed. Look at them and invite it again.` }) } : null
    const head = { address, host, lookalike: lookalikeHost(address), card: card ? { id: card.id, name: card.name } : null, ...(alreadyHere && { alreadyHere }) }
    const reached = await discoverAs(principal.userId, address)
    if (reached.needsSignIn) {
      const plan = await signInPlan(address)
      audit({ kind: 'discover', userId: principal.userId, host, signIn: plan.method })
      return { ...head, suggestedName: slateName(card?.name || host.split('.').slice(-2, -1)[0] || 'Agent', sanitizeName) || 'Agent', signIn: { ...plan, again: reached.again }, tools: [], summary: null }
    }
    const { found } = reached
    const tools = await toolsFrom(address, found.tools)
    if (!tools.length) refuse(422, 'no_tools', `${host} answered, but offers no tools Slatebox can use.`)
    // Nothing it was allowed is offered any more: the same, look at its tools again.
    if (alreadyHere && !alreadyHere.lookAgain && !reconcile(here.tools, tools).allowed.length)
      alreadyHere = { ...alreadyHere, lookAgain: true, text: `${here.name} has nothing left it may look up. Choose again and invite it again.` }
    if (alreadyHere) head.alreadyHere = alreadyHere
    const signedIn = reached.token ? await vault.describe(principal.userId, address) : null
    // Signed in again: this person's agents on this server that were waiting for it can be asked.
    if (reached.token) {
      for (const doc of await connections.find({ ownerId: principal.userId, address, status: 'needs_sign_in' })) await setStatus(doc, 'active')
      for (const row of await integrations.find({ ownerId: principal.userId, address, status: 'needs_sign_in' })) await integrations.update(row._id, { status: 'active', auth: { kind: signedIn.kind, issuer: signedIn.issuer }, scopes: signedIn.scopes || [], updatedAt: new Date(now()) })
    }
    audit({ kind: 'discover', userId: principal.userId, host, tools: tools.length })
    // A Community card lists the tools its reviewer checked: anything added or changed since is said
    // before the person chooses (they still consent to each tool themselves).
    // Behind a sign-in the reviewer's anonymous check lists no tools (reviewedTools is empty): nothing was
    // reviewed to compare with, so no warning (one that always fired would teach people to ignore it).
    const reviewed = Array.isArray(card?.reviewedTools) && card.reviewedTools.length ? new Map(card.reviewedTools.map((tool) => [tool.name, tool.hash])) : null
    const reviewDrift = reviewed ? tools.some((tool) => reviewed.get(tool.name) !== tool.hash) : false
    // Already one of this person's integrations: the page offers to invite it instead of connecting again.
    const integration = await integrations.findOne({ ownerId: principal.userId, address })
    return {
      ...head,
      ...(integration && { integration: { integrationId: integration._id, name: integration.name, status: integration.status } }),
      ...(signedIn && { signedIn: { kind: signedIn.kind } }),
      ...(reviewDrift && { reviewDrift: true }),
      // Self-reported: shown as the server's claim, never used as the name on the slate.
      serverName: plainText(found.serverInfo?.title || found.serverInfo?.name || '', 60),
      suggestedName: slateName(card?.name || found.serverInfo?.title || found.serverInfo?.name || host.split('.').slice(-2, -1)[0] || 'Agent', sanitizeName) || 'Agent',
      tools: tools.map((tool) => ({ ...shownTool(tool), policy: defaultPolicy(tool) })),
      summary: capabilitySummary(tools),
    }
  }

  // A tool as its person chooses it: its words, what it does, and the hash they consent to.
  const shownTool = ({ name, title, description, group, hash, annotations, destructive, money }) => ({ name, title, description, group, hash, annotations, ...(destructive && { destructive: true }), ...(money && { money: true }) })

  async function connect(principal, input) {
    return oneAtATime(principal, () => connectNow(principal, input))
  }

  // What the person consented to: each tool the server lists now, with the hash they saw, allowed
  // or off as they chose (a tool they did not send: lookups and changes allowed, destructive ones
  // and money ones off). An allowed change is only ever proposed, as an action card. At least one tool
  // is allowed. A tool that can spend money is turned on by the person, never by their token.
  function consented(principal, name, tools, chosen) {
    const seen = new Map((Array.isArray(chosen) ? chosen : []).map((entry) => [entry?.name, entry]))
    const stored = tools.map((tool) => {
      const choice = seen.get(tool.name)
      if (choice && choice.hash !== tool.hash) refuse(409, 'tools_changed', `${name}'s tools changed while you were choosing. Look at them again.`)
      const policy = choice ? (POLICIES.includes(choice.policy) ? choice.policy : 'off') : defaultPolicy(tool)
      if (choice && policy === 'allow' && tool.money && !tool.startsOn && principal?.kind !== 'person')
        refuse(403, 'person_required', `${tool.name} can spend or move money. Only you can turn it on, in Slatebox: Integrations, then Review tools.`)
      return { name: tool.name, title: tool.title, description: tool.description, group: tool.group, ...(tool.destructive && { destructive: true }), ...(tool.money && { money: true }), hash: tool.hash, policy }
    })
    if (!stored.some((tool) => tool.policy === 'allow')) refuse(400, 'no_tools', 'Allow at least one thing it may look up or do.')
    return stored
  }

  // The person's integration for this address: made (or brought up to date) whenever they consent,
  // from a slate or from the Integrations page. One per person and address.
  async function ensureIntegration(userId, { address, host, name, tools, auth, galleryId, serverName = '' }) {
    const existing = await integrations.findOne({ ownerId: userId, address })
    const at = new Date(now())
    if (existing) {
      const set = { tools, auth, status: 'active', changed: null, updatedAt: at, ...(auth && { scopes: (await vault?.describe?.(userId, address))?.scopes || existing.scopes || [] }) }
      await integrations.update(existing._id, set)
      return Object.assign(existing, set)
    }
    if ((await integrations.find({ ownerId: userId })).length >= AGENT_LIMITS.integrationsPerOwner)
      refuse(429, 'integration_limit', `You can connect ${AGENT_LIMITS.integrationsPerOwner} integrations. Disconnect one first.`)
    const doc = {
      _id: newId('i'),
      ownerType: 'user',
      ownerId: userId,
      kind: 'mcp',
      address,
      host,
      galleryId: galleryId || null,
      name,
      serverName,
      tools,
      auth,
      scopes: auth ? (await vault?.describe?.(userId, address))?.scopes || [] : [],
      defaultContextLevel: 'request',
      rule: 'ask',
      colorIndex: 1 + (randomBytes(1)[0] % 5),
      status: 'active',
      createdAt: at,
      updatedAt: at,
      lastUsedAt: null,
    }
    await integrations.insert(doc)
    audit({ kind: 'integration_connect', userId, host, integrationId: doc._id })
    return doc
  }

  async function connectNow(principal, { shareId, address: raw, name: rawName, tools: chosen = [], contextLevel = 'request', view = null }) {
    const slate = await requireEditor(principal, shareId)
    await checkOutsideAgents(principal, slate)
    const { address, host } = checkAddress(raw)
    await checkPolicy(principal, address)
    if (!CONTEXT_LEVELS.includes(contextLevel)) refuse(400, 'invalid_request', 'Choose what the agent may see.')
    const name = slateName(rawName, sanitizeName)
    if (!name) refuse(400, 'bad_name', 'Choose another name. Names can\'t say Slatebox, admin, support or a person\'s name.')
    const live = await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })
    // One copy of a server per person on a slate: theirs is already here (another person may bring their own).
    const already = live.find((doc) => doc.ownerId === principal.userId && canonicalAddress(doc.address) === address)
    // Paused (its tools changed) or with nothing left it may use: inviting again is consenting again,
    // to that same agent (its name, colour, suggestions and activity stay); anything else is refused.
    if (already && already.status !== 'paused' && !(await nothingLeft(principal, already)))
      refuse(409, 'already_here', `${already.name} is already on this slate.`, { connectionId: already._id, agentId: already.agentId || null, name: already.name })
    if (already) return consentAgain(principal, already, { address, chosen, contextLevel })
    if (live.length >= AGENT_LIMITS.perSlate) refuse(429, 'agent_limit', `A slate can have ${AGENT_LIMITS.perSlate} invited agents. Remove one first.`)
    if (live.filter((doc) => doc.ownerId === principal.userId).length >= AGENT_LIMITS.perOwnerPerSlate)
      refuse(429, 'agent_limit', `You can invite ${AGENT_LIMITS.perOwnerPerSlate} agents onto one slate. Remove one first.`)
    // One agent per name on a slate, so "@name" in Ask Slatebox always means one agent.
    if (live.some((doc) => sameAgentName(doc.name, name)))
      refuse(409, 'name_taken', `An agent on this slate is already called ${name}. Choose another name.`)
    // Consent is to what the server says now: the hashes the person saw must still be the server's.
    const reached = await discoverAs(principal.userId, address)
    if (reached.needsSignIn) refuse(401, 'needs_sign_in', `Sign in to ${host} first.`)
    const { found } = reached
    const auth = reached.token ? await vault.describe(principal.userId, address) : null
    const stored = consented(principal, name, await toolsFrom(address, found.tools), chosen)
    const galleryId = cardFor(address, await gallery())?.id || null
    // Connect once: the consent is kept as the person's integration, so any other slate can have it without asking again.
    const integration = await ensureIntegration(principal.userId, { address, host, name, tools: stored, auth: auth ? { kind: auth.kind, issuer: auth.issuer } : null, galleryId, serverName: plainText(found.serverInfo?.name || '', 60) })
    const doc = {
      _id: newId('c'),
      ownerId: principal.userId,
      inviterName: await firstName(principal.userId),
      slateId: slate._id,
      shareId: slate.shareId,
      name,
      address,
      host,
      galleryId,
      serverName: plainText(found.serverInfo?.name || '', 60),
      tools: stored,
      contextLevel,
      mode: 'suggest',
      // The inviter's own sign-in to this server (the vault holds it; the connection never does).
      auth: auth ? { kind: auth.kind, issuer: auth.issuer } : null,
      // One agent colour on its cursor, chip and ghosts (0 is the Slatebox agent's): its integration's, on every slate.
      colorIndex: integration.colorIndex ?? 1 + (randomBytes(1)[0] % 5),
      integrationId: integration._id,
      joinedBy: 'invite',
      agentId: null,
      status: 'active',
      createdAt: new Date(now()),
      updatedAt: new Date(now()),
    }
    // Its id on this slate, the one its suggestions are filed under (the same across its runs).
    const hello = connectorPrincipal(doc, 'hello:' + doc._id)
    doc.agentId = await suggestions.agentIdOf(hello, slate)
    await connections.insert(doc)
    audit({ kind: 'connect', userId: principal.userId, host, connectionId: doc._id })
    // It arrives: its cursor says hello once, to everyone on the slate, where the inviter is looking,
    // then goes after its normal time (and at once when its first run starts: one pointer per agent).
    const looking = viewOf(view)
    const point = looking ? { x: Math.round(looking.x + looking.width / 2), y: Math.round(looking.y + looking.height / 2) } : null
    await presence.saved(hello, slate, { targets: [], message: `Hi, I'm ${name}. Select notes and ask me.`, ...(point && { point }) }).catch(() => {})
    later(() => presence.end(hello.runId, 'done').catch(() => {}), AGENT_LIMITS.helloMs)
    return publicConnection(doc, principal.userId)
  }

  // Whether none of the tools an agent was allowed is offered by its server now.
  async function nothingLeft(principal, doc) {
    try {
      const reached = await discoverAs(principal.userId, doc.address)
      if (reached.needsSignIn) return false
      const now = reconcile(doc.tools, await toolsFrom(doc.address, reached.found.tools))
      return !now.allowed.length && !now.writable.length
    } catch {
      return false
    }
  }

  // Inviting a paused agent again: the person consents to what the server says now (hashes they saw).
  async function consentAgain(principal, doc, { address, chosen, contextLevel }) {
    const reached = await discoverAs(principal.userId, address)
    if (reached.needsSignIn) refuse(401, 'needs_sign_in', `Sign in to ${doc.host} first.`)
    const stored = consented(principal, doc.name, await toolsFrom(address, reached.found.tools), chosen)
    const auth = reached.token ? await vault.describe(principal.userId, address) : null
    // The consent is the integration's: every slate it is on resumes with it.
    const integration = await ensureIntegration(principal.userId, { address, host: doc.host, name: doc.name, tools: stored, auth: auth ? { kind: auth.kind, issuer: auth.issuer } : null, galleryId: doc.galleryId })
    await resumeEverywhere(integration, stored)
    const set = { tools: stored, contextLevel, status: 'active', changed: null, integrationId: integration._id, updatedAt: new Date(now()) }
    await connections.update(doc._id, set)
    Object.assign(doc, set)
    audit({ kind: 'reconsent', userId: principal.userId, host: doc.host, connectionId: doc._id })
    return publicConnection(doc, principal.userId)
  }

  // An integration's agents on every slate, live (its own, and ones made before integrations existed).
  async function agentsOf(integration) {
    const linked = await connections.find({ integrationId: integration._id, status: { $ne: 'removed' } })
    const loose = (await connections.find({ ownerId: integration.ownerId, status: { $ne: 'removed' } }))
      .filter((doc) => !doc.integrationId && canonicalAddress(doc.address) === integration.address)
    return [...linked, ...loose]
  }

  // A definition that moved since consent pauses the integration and its agents on every slate at once.
  async function pauseEverywhere(doc, changes) {
    const at = new Date(now())
    await connections.update(doc._id, { status: 'paused', changed: changes, updatedAt: at })
    const integration = doc.integrationId ? await integrations.findOne({ _id: doc.integrationId }) : await integrations.findOne({ ownerId: doc.ownerId, address: canonicalAddress(doc.address) })
    if (!integration) return
    await integrations.update(integration._id, { status: 'paused', changed: changes, updatedAt: at })
    for (const other of await agentsOf(integration)) if (other._id !== doc._id && other.status !== 'paused') await connections.update(other._id, { status: 'paused', changed: changes, updatedAt: at })
  }

  // One consent again resumes every slate the integration is on, with the tools just consented to. A
  // tool someone turned off on one slate stays off there: a new consent never switches it back on.
  // turnOn: tools the person just turned on for the integration itself ("let it make changes too"),
  // on every slate it is on, so a copy that was off only because the integration was follows them.
  // move: { address, host, auth } when the integration moved to its card's own address.
  async function resumeEverywhere(integration, tools, { turnOn = new Set(), agents = null, move = null } = {}) {
    const at = new Date(now())
    for (const other of agents || (await agentsOf(integration))) {
      // One Slatebox turned off because it can spend money was not turned off here by anyone: it follows the new consent.
      const offHere = new Set((other.tools || []).filter((tool) => tool.policy === 'off' && !tool.moneyReset && !turnOn.has(tool.name)).map((tool) => tool.name))
      const kept = tools.map((tool) => (offHere.has(tool.name) && tool.policy === 'allow' ? { ...tool, policy: 'off' } : tool))
      const set = { tools: kept, changed: null, integrationId: integration._id, updatedAt: at, ...move, ...((other.status === 'paused' || other.status === 'needs_sign_in') && { status: 'active' }) }
      await connections.update(other._id, set)
    }
  }

  async function list(principal, { shareId }) {
    const { slate } = await requireReader(principal, shareId)
    const nameOf = await namesFor(slate, principal.userId)
    const docs = await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })
    const inviters = await Promise.all(docs.map((doc) => inviterFor(doc, nameOf)))
    const cards = await gallery()
    // canInvite: this person may invite agents here: anyone signed in (never a guest or a visitor).
    return { connections: docs.map((doc, n) => publicConnection(doc, principal.userId, cards, inviters[n])), canInvite: signedInPerson(principal) }
  }

  /**
   * A connection its owner suggests for the library (library.submit kind integration): theirs, an MCP
   * server that works now, at an address the endpoint policy allows and the gallery does not list.
   * → what the library keeps of it: the address, its host and the tools they connected (names, groups
   * and hashes; never descriptions or a token).
   */
  async function submissionOf(principal, { integrationId } = {}) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(403, 'sign_in_to_publish', 'Sign up to suggest an integration.')
    const doc = typeof integrationId === 'string' ? await integrations.findOne({ _id: integrationId }) : null
    if (!doc || doc.ownerId !== principal.userId) refuse(404, 'not_found', 'That integration is not one of yours.')
    if ((doc.kind || 'mcp') !== 'mcp') refuse(400, 'invalid_request', 'Only an agent connected by its MCP address can be suggested.')
    if (doc.status !== 'active') refuse(409, 'not_working', `${doc.name} is not working right now (${doc.status.replace(/_/g, ' ')}). Fix it on the Integrations page first.`)
    const { address, host } = checkAddress(doc.address)
    if (cardFor(address, await gallery())) refuse(409, 'already_listed', 'Connect an integration already lists this address, so there is nothing to suggest.')
    if (retiredFor(address)) refuse(409, 'already_listed', 'Slatebox took this one out of the gallery on purpose.')
    // A per-account secret in the path (Zapier's /s/<secret>/, a UUID, /sse/<token>) works signed out:
    // published, everyone who connected it would act as this person. Never suggested.
    const secret = secretInPath(address)
    if (secret) refuse(400, 'secret_in_path', secretInPathSentence(secret))
    // Never how its author signs in (theirs alone, and what the library keeps may become public).
    return {
      address, host,
      tools: (doc.tools || []).map(({ name, group, destructive, hash }) => ({ name, group, ...(destructive && { destructive: true }), hash })),
    }
  }

  /**
   * A reviewer's check of a suggested address: an anonymous discovery through the guarded fetch (no
   * one's token), and when it is behind a sign-in, whom that sign-in goes to. Never throws for the
   * server's own failures: they come back as { reachable: false, problem } for the reviewer to read.
   * The endpoint policy (https, public addresses only) refuses as it does for anyone.
   */
  async function reviewProbe(raw) {
    const { address, host } = checkAddress(raw)
    // Said to the reviewer whatever the server answers: reachable signed out is exactly how a path secret looks.
    const secret = secretInPath(address)
    const out = { address, host, lookalike: lookalikeHost(address), reachable: false, signIn: null, tools: [], ...(secret && { secretInPath: secret }) }
    try {
      const found = await session.discover(address, fetch, { token: null })
      const tools = await toolsFrom(address, found.tools)
      return { ...out, reachable: true, tools: tools.map(({ name, group, destructive, hash }) => ({ name, group, ...(destructive && { destructive: true }), hash })) }
    } catch (error) {
      const problem = fromProblem(error)
      if (problem?.code !== 'needs_sign_in') return { ...out, problem: String(problem?.message || 'Slatebox could not reach it.').slice(0, 300) }
    }
    try {
      const plan = await signInPlan(address)
      return { ...out, reachable: true, signIn: { method: plan.method || 'oauth', authHost: plan.authHost || null, issuer: plan.issuer || plan.provider || null } }
    } catch (error) {
      return { ...out, reachable: true, signIn: { method: 'unknown', authHost: null, issuer: null }, problem: String(error?.message || 'Its sign-in could not be read.').slice(0, 300) }
    }
  }

  /** The gallery the invite dialog shows: the enabled cards in order, and whether this person may invite. */
  async function galleryList(principal) {
    // A vendor that needs an app registered ahead of time (no automatic registration) is not offered
    // until it is; the dialog still names it (notSetUp: no address, nothing to invite), so a search
    // for it says it is not set up on this server instead of finding nothing.
    const all = await gallery()
    const apps = typeof oauthApps === 'function' ? await oauthApps() : oauthApps
    // A vendor that approved only Slatebox Cloud's addresses for its sign-in (card.origins: Gamma lets
    // registration through only for redirect addresses it allowlisted) is offered on those alone.
    const here = typeof origin === 'function' ? origin() : null
    const ready = (card) => (!card.needsApp || Boolean(apps?.[card.needsApp]?.clientId)) && (!Array.isArray(card.origins) || card.origins.includes(here))
    const canInvite = signedInPerson(principal)
    return {
      cards: all.filter(ready).map(({ id, name, url, job, lands, try: tryThis, featured, signIn, keyHint, cost, group, origin, homepage, sharedBy, keywords, ownAddress, alwaysAsk }) => ({
        id, name, url: url || null, job, lands, try: tryThis, featured: Boolean(featured), signIn: signIn || null, keyHint: keyHint || null, cost: cost || '', group: group || null,
        ...(Array.isArray(keywords) && keywords.length && { keywords: keywords.slice(0, 12) }),
        // A card each team runs at its own address (n8n): what to paste under Custom, never a pattern.
        ...(ownAddress && { ownAddress: { label: ownAddress.label, example: ownAddress.example, help: ownAddress.help, links: safeVendorLinks(ownAddress.links) } }),
        ...(alwaysAsk && { alwaysAsk: true }),
        // A card someone suggested and an administrator approved (the library's review queue): the dialog marks it Community.
        ...(origin === 'community' && { origin, ...(homepage && { homepage }), ...(sharedBy && { sharedBy }) }),
      })),
      notSetUp: all.filter((card) => !ready(card)).map(({ id, name, job, lands, group, keywords }) => ({
        id, name, job, lands, group: group || null, ...(Array.isArray(keywords) && keywords.length && { keywords: keywords.slice(0, 12) }),
      })),
      canInvite,
    }
  }

  async function setStatus(doc, status) {
    if (doc.status === status) return
    doc.status = status
    await connections.update(doc._id, { status, updatedAt: new Date(now()) })
  }

  async function ownConnection(principal, connectionId) {
    const doc = typeof connectionId === 'string' ? await connections.findOne({ _id: connectionId }) : null
    if (!doc || doc.status === 'removed') refuse(404, 'not_found', 'That agent is not on this slate any more.')
    // DECISION 1: only the person who invited an agent can call it, change it or remove it.
    if (doc.ownerId !== principal.userId) refuse(403, 'inviter_only', `Only ${(await inviterSeenBy(doc, principal)) || 'the person who invited it'} can ask ${doc.name}.`)
    return doc
  }

  // The inviter removes their agent; so may the slate's owner (it is their slate), with its waiting suggestions.
  async function removableConnection(principal, connectionId) {
    const doc = typeof connectionId === 'string' ? await connections.findOne({ _id: connectionId }) : null
    if (!doc || doc.status === 'removed') refuse(404, 'not_found', 'That agent is not on this slate any more.')
    if (doc.ownerId === principal.userId) return doc
    const found = principal?.userId ? await accessOf(principal, doc.shareId).catch(() => null) : null
    if (found?.slate?.userId && found.slate.userId === principal.userId) return doc
    refuse(403, 'inviter_only', `Only ${(await inviterSeenBy(doc, principal, found?.slate)) || 'the person who invited it'} or the slate's owner can remove ${doc.name}.`)
  }

  async function disconnect(principal, { connectionId }) {
    const doc = await removableConnection(principal, connectionId)
    // Remembered: a standing rule never brings it back onto this slate.
    await connections.update(doc._id, { status: 'removed', removedBy: doc.ownerId === principal.userId ? 'person' : 'slate_owner', updatedAt: new Date(now()) })
    // Its suggestions still waiting go with it (discarded by the inviter; kept work stays, undoable).
    const found = await access.forUser(doc.shareId, principal.userId).catch(() => null)
    if (found?.slate) {
      const agentId = doc.agentId || (await suggestions.agentIdOf(connectorPrincipal(doc, 'remove:' + doc._id), found.slate))
      await suggestions.withdraw(principal, found.slate, agentId).catch(() => {})
    }
    const running = await declineWaiting(doc, principal)
    await presence.end('hello:' + doc._id, 'done').catch(() => {})
    // Its integration and sign-in stay: the person connected it once and may invite it anywhere.
    // Disconnecting the integration (Integrations page) is what revokes the sign-in.
    audit({ kind: 'disconnect', userId: principal.userId, host: doc.host, connectionId: doc._id, ...(doc.ownerId !== principal.userId && { byOwner: true }), ...(running && { running }) })
    return { ok: true, connectionId: doc._id, ...(running && { running, say: `${running === 1 ? 'One change was' : `${running} changes were`} already being made in ${doc.name} and could not be stopped: ${running === 1 ? 'its card says' : 'their cards say'} how it went.` }) }
  }

  // The asker's visible part of the canvas (slate units), when the page sent it: suggestions land there.
  function viewOf(view) {
    if (!view || typeof view !== 'object') return null
    const v = { x: Number(view.x), y: Number(view.y), width: Number(view.width), height: Number(view.height) }
    if (![v.x, v.y, v.width, v.height].every(Number.isFinite) || v.width < 40 || v.height < 40 || v.width > 1e6 || v.height > 1e6 || Math.abs(v.x) > 1e7 || Math.abs(v.y) > 1e7) return null
    return v
  }

  // The deterministic layout when the model gives nothing usable: the text, line by line, and the sources.
  function plainLayout(entries) {
    const lines = []
    for (const entry of entries)
      for (const line of entry.result.text.split(/\n+/)) {
        const text = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()
        if (text) lines.push(text)
      }
    const notes = lines.slice(0, 8).map((text, index) => ({ key: 't' + index, text: writtenText(text, PLAN_LIMITS.noteChars) }))
    const links = entries.flatMap((entry) => entry.result.links).slice(0, 4)
    links.forEach((link, index) => notes.push({ key: 'l' + index, text: link.title || link.host, link: link.url }))
    return notes.length ? [{ label: 'What it found', layout: 'grid', notes, lines: [] }] : []
  }

  async function call(principal, input) {
    // by the slate its agent is on (looked up only for somebody in a class)
    await checkApps(principal, async () => ({ slateId: typeof input?.connectionId === 'string' ? (await connections.findOne({ _id: input.connectionId }))?.slateId : undefined }))
    return oneAtATime(principal, () => callNow(principal, input))
  }

  // One call to the outside server, as the inviter, with the tool's arguments fitted to its schema.
  async function reach(doc, { tool, args, check, token, toolOf, principal, entries, extra = {} }) {
    let raw
    try {
      // ownerId and slateId: a native agent (Google Drive) reads only what its owner picked for this slate.
      // shareId: a native agent's change on the slate itself (Google Drive's save) opens it as its owner.
      raw = await callServer(doc, { tool: toolOf.get(tool) || { name: tool }, args, check }, { token, ownerId: doc.ownerId, slateId: doc.slateId, shareId: doc.shareId }, { lookup: true })
    } catch (error) {
      // A lookup that would spend money, or send a file, a card number or an address: not sent. One that
      // spends becomes a change its owner may approve (held); the rest is said.
      if (['money_waits', 'private_details', 'carries_file'].includes(error?.code)) {
        audit({ kind: 'call', userId: principal.userId, host: doc.host, tool, ok: false, held: error.code, chars: 0 })
        const entry = { tool, args, result: { isError: true, text: '', links: [], structured: null, left: [] }, notice: error.code !== 'money_waits' ? error.message : error.details?.unsure ? `Slatebox can't tell whether that only looks something up in ${doc.name}, so it waits for you.` : 'That could spend or move money, so it waits for you.', ...(error.code === 'money_waits' && { held: true }), ...extra }
        entries.push(entry)
        return { raw: { isError: true, content: [] }, entry }
      }
      if (error?.code === 'tools_changed') {
        await pauseEverywhere(doc, error.changes)
        throw error
      }
      const problem = fromProblem(error)
      if (problem?.code === 'needs_sign_in') {
        await setStatus(doc, 'needs_sign_in')
        refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in to ${doc.host} again.`)
      }
      // Its vendor's limit (Slack: a channel or thread once a minute while Slatebox is unlisted): this
      // call answers nothing, the others' answers still land, and its words are what the agent says.
      if (problem?.code === 'rate_limited') {
        const clean = { isError: true, text: '', links: [], structured: null, left: [] }
        audit({ kind: 'call', userId: principal.userId, host: doc.host, tool, ok: false, limited: true, chars: 0 })
        const entry = { tool, args, result: clean, notice: writtenText(problem.message, 300), ...extra }
        entries.push(entry)
        return { raw: { isError: true, content: [] }, entry }
      }
      throw problem
    }
    const clean = quarantine(raw, { outputSchema: toolOf.get(tool)?.outputSchema })
    audit({ kind: 'call', userId: principal.userId, host: doc.host, tool, ok: !clean.isError, chars: clean.text.length })
    const entry = { tool, args, result: clean, ...extra }
    entries.push(entry)
    return { raw, entry }
  }

  // The person's last few turns with this agent (inert data in the prompts): their own words, and
  // what landed said by this code from counts ("added 2 notes"). The agent's earlier replies are
  // never sent back: they were written by a model that read an outside server's answers, and the
  // planner must never see what a server said.
  const cleanHistory = (history) => (Array.isArray(history) ? history : []).slice(-3)
    .filter((turn) => turn && typeof turn.message === 'string')
    .map((turn) => ({ message: writtenText(turn.message, 300), reply: addedWords(turn.added) }))
  const addedWords = (added) => {
    const notes = Math.max(0, Math.min(99, Number(added?.notes) || 0))
    const lines = Math.max(0, Math.min(99, Number(added?.lines) || 0))
    const what = [notes && `${notes} ${notes === 1 ? 'note' : 'notes'}`, lines && `${lines} ${lines === 1 ? 'line' : 'lines'}`].filter(Boolean).join(' and ')
    return what ? `added ${what}` : ''
  }

  // The same ask while its answer still waits on the slate (two tabs, Send pressed twice, a retry
  // after the answer landed): the answer that waits is the answer, nothing new is made.
  async function waitingAnswer(doc, slate, message) {
    const waiting = (await suggestions.waiting?.(slate).catch(() => [])) || []
    return waiting.find((action) => action.agentId === doc.agentId && typeof action.message === 'string' && sameWords(action.message, message)) || null
  }

  async function callNow(principal, { connectionId, request, selection = [], view = null, history = [] }) {
    const doc = await ownConnection(principal, connectionId)
    const slate = await requireEditor(principal, doc.shareId)
    // The person's team policy holds for agents already here too.
    await checkPolicy(principal, doc.address)
    // A native integration an administrator turned off (Google's card in /admin/ai): its stored sign-in is not used.
    if (!(await nativeOn(doc.address))) refuse(403, 'disabled', `${doc.name} is turned off on this server.`)
    // The slate owner's choice holds for agents already here too, not only for new invitations.
    const setting = await outsideAgentsOf(slate)
    if (setting === 'off') refuse(403, 'agents_off', 'This slate\'s owner turned off outside agents here.')
    if (setting === 'owner' && doc.ownerId !== slate.userId) refuse(403, 'owner_only', 'This slate\'s owner now lets only their own outside agents work here.')
    // Paused: refused before anything reaches the outside server or the model. The asker can edit
    // the slate, so they may resume agents themselves.
    if (await suggestions.paused?.(slate)) refuse(423, 'agents_paused', `Agents are paused on this slate. Resume agents to ask ${doc.name}.`)
    if (doc.status === 'paused') refuse(409, 'tools_changed', `${doc.name}'s tools changed since you invited it. Invite it again from + Invite agent to look at them.`, { changed: (doc.changed || []).map((c) => c.name) })
    const text = writtenText(request, AGENT_LIMITS.requestChars)
    if (!text) refuse(400, 'invalid_request', `Ask ${doc.name} something.`)
    // what the checks and the known asks below read: the same words, folded
    const read = plainText(request, AGENT_LIMITS.requestChars)
    const ids = Array.isArray(selection) ? selection.filter((id) => typeof id === 'string').slice(0, 60) : []
    const said = cleanHistory(history)
    const message = `${plainText(doc.name, 40)}: ${writtenText(text, 120)}`
    const same = await waitingAnswer(doc, slate, message)
    if (same) {
      // Its action cards are approved or declined on their own (Keep all never approves one).
      const open = (await outside.find({ slateId: slate._id, actionId: same.actionId })).filter((c) => c.kind === 'card' && ['waiting', 'failed', 'unclear'].includes(c.state))
      const others = (same.boxes || []).length - open.length
      const what = open.length ? `approve or decline its ${open.length === 1 ? 'card' : 'cards'}${others > 0 ? ' and keep or discard its other notes' : ''}` : 'Keep all or Discard all on its frame'
      return { items: 0, actions: [same.actionId], saved: 0, repeated: true, say: `That answer is still on the slate, waiting: ${what}, then ask again for a new one.`, left: [], added: { notes: 0, lines: 0 } }
    }
    const card = cardFor(doc.address, await gallery())
    const recipe = checkAgentPlan(card?.recipe)
    const budget = requestBudget(read)
    const runId = newId('r')
    const agent = connectorPrincipal(doc, runId)
    let outcome = 'stopped'
    // Pictures this ask stored (result-pictures.mjs), removed again when their notes are not placed.
    let storedPictures = []
    const forgetPictures = async () => {
      const keys = storedPictures
      storedPictures = []
      await Promise.all(keys.map((key) => photos?.remove(key).catch(() => {})))
    }
    // Its greeting pointer goes: the run's pointer is the agent's one pointer from here on.
    await presence.end('hello:' + doc._id, 'done').catch(() => {})
    try {
      await presence.plan(agent, slate, [`Ask ${doc.name}`, 'Read what it found', 'Place suggestions']).catch(() => {})
      const packed = packContext({ slate, level: doc.contextLevel, selection: ids, request: text, viewerId: principal.userId })
      // the metered request; and what the agent itself said, which is an answer even when nothing goes on the slate
      let paidFor = null
      let agentSaid = false
      const result = await metered(async (action) => {
        paidFor = action
        // The tools it may call now; a definition that moved since consent pauses the agent.
        let listedTools = null
        const check = (listed) => {
          listedTools = normalizeTools(listed, recipe?.tools || null, doc.address)
          const { changed } = reconcile(doc.tools, listedTools)
          if (changed.length) {
            // The error names the tools only: their new descriptions are the server's words, kept for the inviter's screen.
            const error = new ConnectorRefused(409, 'tools_changed', `${doc.name}'s tools changed since you invited it. Invite it again from + Invite agent to look at them.`, { changed: changed.map((c) => c.name) })
            error.changes = changed
            throw error
          }
        }
        let found
        let token = null
        try {
          const reached = await discoverAs(principal.userId, doc.address)
          if (reached.needsSignIn) {
            await setStatus(doc, 'needs_sign_in')
            refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in to ${doc.host} again.`)
          }
          ;({ found, token } = reached)
          check(found.tools)
        } catch (error) {
          if (error?.code === 'tools_changed') {
            await pauseEverywhere(doc, error.changes)
            throw error
          }
          throw fromSignIn(error)
        }
        if (doc.status !== 'active') await setStatus(doc, 'active')
        const { allowed, writable } = reconcile(doc.tools, listedTools)
        await learnMoney(doc, listedTools)
        // The tools here that can spend money, and those of them that are off: the planner of changes sees both, so
        // "they are off" is said only when it chose one of those, never because of how a question is worded.
        const moneyTools = listedTools.filter((tool) => tool.money)
        const callable = new Set([...allowed, ...writable].map((tool) => tool.name))
        const offTools = moneyTools.filter((tool) => !callable.has(tool.name))
        const maySpend = moneyTools.length > 0 && (asksToSpend(read, moneyTools) || asksForChange(read, offTools))
        // A card number in the words themselves goes no further: not to the planner, not to the shop.
        const typed = moneyTools.length ? privateDetails({ request: read }, { money: true }) || privateDetails({ request: text }, { money: true }) : null
        if (typed === 'card') return { groups: [], say: PRIVATE_WORDS.card, entries: [], proposals: [] }
        const nothing = `${doc.name} has nothing it may look up or do now. Invite it again from + Invite agent to choose what it may use.`
        if (!allowed.length && !writable.length && !maySpend) refuse(409, 'no_tools', nothing)
        const toolOf = new Map([...allowed, ...writable].map((tool) => [tool.name, tool]))
        // Read-me tools only explain the others: never offered, never laid out.
        const offered = allowed.filter((tool) => !isReferenceTool(tool, recipe))
        // A native integration's known changes (Google Drive's save) live on its built-in card, which the
        // invite gallery does not list: its writes are read from there when the gallery has no card.
        const writeRecipe = recipe || checkAgentPlan(cardFor(doc.address, NATIVE_CARDS)?.recipe)
        const writableNames = new Set(writable.map((tool) => tool.name))
        // "Back up the board", "save it to my drive as a PNG": the slate sent out, by a known change here.
        const sendsSlate = asksToSendSlate(read)
        // A change elsewhere is planned only when the person's own words ask for one these tools make.
        // A recipe's known change asked in its own words counts too, by one rule for the slate going
        // elsewhere: its changes whose keywords name their own verbs (clauses 'any': "turn this slate
        // into a Gamma deck") on any clause, and any of its changes when the words send the slate itself
        // out ("save this slate to my drive", "export the board to Gamma as a deck").
        const slateAsk = writeRecipe ? (sendsSlate ? writeRecipe : { writes: (writeRecipe.writes || []).filter((write) => write.clauses === 'any') }) : null
        const wantsChange = writable.length > 0 && (asksForChange(read, writable) || Boolean(slateAsk?.writes?.length && matchWrite(slateAsk, read, writableNames)))
        // "Save this slate to <vendor>" with no tool here that does it: say where that is done (Export),
        // never a dead end and never a lookup nobody asked for (owner, 2026-12-02).
        // One that makes things from the slate's notes (Gamma), asked to take the slate itself ("post
        // this slate to Gamma"), hears how to ask for what it makes instead.
        const makesFromNotes = `${doc.name} makes that from this slate's notes when you say what to make${card?.try ? `, such as "${plainText(card.try, 80)}"` : ''}.`
        const toItself = new RegExp(`\\b(?:to|into|onto|in|on|with)\\s+${String(doc.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(read)
        const madeFromNotes = (writeRecipe?.writes || []).some((write) => write.content && stepTool(write, writableNames))
        if (!wantsChange && !maySpend && sendsSlate) return { groups: [], say: toItself && madeFromNotes ? makesFromNotes : sendSlatePointer(doc.name), entries: [], proposals: [] }
        const offeredNames = new Set(offered.map((tool) => tool.name))
        const entries = []
        let say = ''
        let recipeGroups = null
        let answered = false // a recipe's output rule already gave the answer (notes, or "nothing found")
        let finalStep = null // the entries of the step whose answer becomes notes
        const limits = planLimits(recipe, PLAN_LIMITS.calls)
        const hint = recipeHint({ galleryId: card?.id, serverName: doc.name, text: promptOf })
        // The planner for one turn: these tools, at most `limit` calls, each tool once per ask.
        const plan = async (tools, limit, used) => {
          const { system, user } = planPrompt({ serverName: doc.name, tools, packed, previous: entries, text: promptOf, calls: limit, history: said, hint })
          return checkPlan(await model({ feature: 'connectors', tool: planTool(promptOf), system, user, userId: principal.userId, shareId: slate.shareId }), tools, { limit, used })
        }
        // The changes asked for: proposed, never made here (each lands as an action card).
        // → { proposals, say, firm: say wins over a lookup, instead: say wins over what was said before, spoke: the agent answered in its own words }
        const proposeChanges = async () => {
          const proposals = []
          let reply = ''
          let off = false
          // A recipe's known change, by the clauses that ask for one (never by a read question's words).
          const known = writeRecipe ? matchWrite(writeRecipe, read, writableNames) : null
          const tools = known ? [toolOf.get(known.tool)] : [...writable, ...(maySpend ? offTools : [])]
          const isOff = new Set(offTools.map((tool) => tool.name))
          let firm = false
          let spoke = false
          const why = new Set()
          const contentTools = new Set((writeRecipe?.writes || []).filter((w) => w.content).flatMap((w) => [].concat(w.tool)))
          const limit = Math.min(limits.calls, PLAN_LIMITS.writes, CARD_LIMITS.perAsk)
          // A change made from the slate's notes (write.content: Gamma's deck from this slate): Slatebox
          // fills that argument with the notes this agent may see, the selected ones when there are,
          // never the planner. With none to send, nothing is planned and the person hears how to share them.
          const content = known?.write.content ? slateContent(packed, ids, doc) : null
          if (content?.missing) reply = content.missing
          else {
            const fixed = knownWriteArgs(known?.write, content)
            const { system, user } = writePlanPrompt({ serverName: doc.name, tools, packed, text: promptOf, calls: content ? 1 : limit, history: said, hint })
            const planned = checkWrites(await model({ feature: 'connectors', tool: planTool(promptOf), system, user, userId: principal.userId, shareId: slate.shareId }), tools, { limit: content ? 1 : limit, fixed })
            // A known change whose tool needs nothing it was not given ("save this slate to my drive"):
            // proposed with its defaults when the planner proposed nothing, rather than a dead end. Only
            // when the words send the slate out ("put the file's summary on the slate" starts with put too),
            // and never for a change made from the notes (Gamma's deck needs its planner's title).
            if (known && sendsSlate && !content && !planned.calls.length) {
              const schema = toolOf.get(known.tool)?.inputSchema
              const args = fitArgs(schema, nestArgs(known.write.args || {}))
              if (!checkArguments(schema, args)) planned.calls.push({ tool: known.tool, args })
            }
            for (const call of planned.calls) {
              if (isOff.has(call.tool)) {
                off = true
                continue
              }
              const tool = toolOf.get(call.tool)
              const write = known?.write || (writeRecipe?.writes || []).find((w) => [].concat(w.tool).includes(call.tool)) || null
              const filled = content && write?.content ? { key: write.content, words: content.words } : null
              // A tool Slatebox fills from the notes (Gamma's generate) goes only with that fill, never
              // with the planner's own words for the notes ("post this slate to Gamma" names nothing to
              // make): the person hears how to ask for one, and no credits wait on a guess.
              if (contentTools.has(call.tool) && !filled) {
                reply = reply || makesFromNotes
                continue
              }
              // A change that sends the slate itself out (Google Drive's save) only when the words do:
              // "send a summary to my drive" never becomes the whole slate saved.
              if (write?.sends === 'slate' && !sendsSlate) {
                reply = reply || `${doc.name} saves the whole slate, not a part or a summary of it. To save it, ask "save this slate to my drive".`
                continue
              }
              // Shown in full or not proposed: a card never sends what it does not show (the notes
              // Slatebox filled in are named by count: they are the notes the person sees here).
              // Destructive by its tool, or by its own arguments (an update that closes or cancels).
              const made = proposalOf({ tool, args: call.args, write, filled, address: doc.address })
              if (made.refused === 'private') {
                why.add(made.say)
                continue
              }
              if (made.refused) {
                reply = reply || `${doc.name}'s change was too long to show on a card in full, so it was not proposed. Ask for a shorter one.`
                continue
              }
              proposals.push(made.proposal)
            }
            // Said over the planner's own words: the person hears why it was not sent, and where to go.
            // An address typed beside a purchase: said too, since the shop never gets it from here.
            if (typed === 'address' && proposals.some((proposal) => proposal.money && !proposal.unsure)) {
              proposals.splice(0, proposals.length, ...proposals.filter((proposal) => !proposal.money))
              why.add(PRIVATE_WORDS.address)
            }
            if (why.size) reply = [...why].join(' ')
            firm = why.size > 0
            spoke = Boolean(planned.say)
            if (!proposals.length) reply = reply || planned.say || `${doc.name} needs more to make that change. Say what it should be called and where it goes.`
          }
          firm = firm || (off && !proposals.length)
          return { proposals, say: off && !proposals.length ? offWords : reply, instead: Boolean(content?.missing), firm, spoke: spoke && !firm }
        }
        const offWords = `${doc.name} has tools that can spend or move money, and they are off. Turn on the ones you want in Integrations, under Review tools. Each use still waits for you.`
        const proposals = []
        // Words that may ask to spend ("order 200 mugs", "book club list"): the planner of changes says which. When
        // it plans nothing, it was a question, and is looked up like any other.
        let decided = false
        if (maySpend && !wantsChange) {
          const planned = await proposeChanges()
          decided = planned.proposals.length > 0 || planned.firm
          if (decided) proposals.push(...planned.proposals)
          if (decided || !offered.length) {
            say = planned.say
            if (planned.spoke) agentSaid = true
          }
        }
        if (!decided && !agentSaid && !offered.length && !wantsChange) refuse(409, 'no_tools', writable.length ? `${doc.name} only makes changes. Ask it for one, such as "file an issue for this".` : nothing)
        const intent = recipe && offered.length && !decided ? matchIntent(recipe, read, requestValues(read)) : null
        // A merge step (one more source for a list) may be missing or fail without stopping the recipe.
        const runnable = intent && intent.steps.every((step) => step.merge || stepTool(step, offeredNames))
        if (runnable) {
          // A known ask: this code runs the steps; values pass from one step to the next by typed
          // extraction only (logins, owner/repo names), never the server's words.
          const values = { ...requestValues(read), request: text }
          let calls = 0
          let stopped = false
          for (const step of intent.steps) {
            const tool = stepTool(step, offeredNames)
            if (!tool) continue
            const schema = toolOf.get(tool)?.inputSchema
            let planned = []
            if (step.args === 'plan') {
              const picked = await plan([toolOf.get(tool)], 1, new Set())
              if (picked.say) agentSaid = true
              say = say || picked.say
              planned = picked.calls.map((call) => ({ tool, args: call.args, run: values }))
            } else planned = stepCalls({ ...step, tool }, values).map((call) => ({ ...call, args: fitArgs(schema, call.args) }))
            planned = planned.filter((call) => !checkArguments(schema, call.args))
            if (!planned.length) {
              if (step.merge) continue
              stopped = true
              break
            }
            const stepEntries = []
            for (const call of planned) {
              if (calls >= AGENT_PLAN_LIMITS.runCalls) break
              calls++
              const { raw, entry } = await reach(doc, { tool, args: call.args, check, token, toolOf, principal, entries, extra: { run: call.run } })
              entry.data = rawData(raw)
              stepEntries.push(entry)
              if (step.extract && !entry.result.isError) {
                for (const [name, list] of Object.entries(extract(entry.data, step.extract, rawText(raw)))) {
                  if (!list.length) continue
                  values[name] = step.each ? [...new Set([...(values[name] || []), ...list])] : step.merge ? interleave(values[name], list) : (values[name] === undefined ? list : values[name])
                }
              }
            }
            if (step.merge) continue
            finalStep = stepEntries
            if (stepEntries.every((entry) => entry.result.isError)) {
              stopped = true
              break
            }
          }
          if (!stopped && intent.output && finalStep) {
            answered = true
            const notes = outputNotes(finalStep.filter((entry) => !entry.result.isError), { ...intent.output, maxNotes: Math.min(intent.output.maxNotes || 5, budget.notes || Infinity) })
            if (notes.length) recipeGroups = [{ label: intent.output.label || intent.label || doc.name, layout: 'column', notes, lines: [] }]
            else say = `${doc.name} found nothing for that.`
          }
          if (stopped && !entries.some((entry) => !entry.result.isError)) say = say || `${doc.name} couldn't find what that needs.${intent.missing ? ' ' + intent.missing : ' Try asking in other words.'}`
        } else if (!wantsChange && !decided && offered.length) {
          // Anything else: the planner, within the limits (one round of two calls unless its recipe says more).
          // An ask for a change goes to the change planner alone (it never reads a server's answers anyway).
          const used = new Set()
          for (let round = 0; round < limits.rounds; round++) {
            const planned = await plan(offered, limits.calls, used)
            if (planned.say) agentSaid = true
            say = say || planned.say
            if (!planned.calls.length) break
            const roundEntries = []
            for (const { tool, args } of planned.calls) {
              used.add(tool)
              const { entry } = await reach(doc, { tool, args, check, token, toolOf, principal, entries })
              roundEntries.push(entry)
            }
            finalStep = roundEntries
            if (planned.done) break
          }
        }
        if (wantsChange) {
          const planned = await proposeChanges()
          proposals.push(...planned.proposals)
          say = (planned.firm || planned.instead ? planned.say : say || planned.say) || say
          if (planned.spoke) agentSaid = true
        }
        // A lookup that turned out to spend money: a change like any other, for its owner's card.
        for (const entry of entries.filter((e) => e.held)) {
          const made = proposalOf({ tool: toolOf.get(entry.tool), args: entry.args, address: doc.address })
          // Its answer, once approved, is shown on its card: it was asked for to be read.
          if (made.proposal) proposals.push({ ...made.proposal, asked: true })
          else entry.notice = `${doc.name}'s change was too long to show on a card in full, so it was not proposed. Ask for a shorter one.`
        }
        // Nothing for the slate, no change to approve and no words of the agent's: it costs the person nothing, and says so.
        const came = (groups) => { if (!groups.length && !proposals.length && !agentSaid && !anyPictures(finalStep || entries)) markNothingMade() }
        if (!entries.length || entries.every((entry) => entry.notice)) came([])
        if (!entries.length) return { groups: [], say: say || (proposals.length ? '' : `${doc.name} had nothing to look up for that.`), entries, proposals }
        if (entries.every((entry) => entry.notice)) return { groups: [], say: entries[0].notice, entries, proposals }
        await presence.step(agent, slate, 1, 'doing').catch(() => {})
        // One output per ask: the recipe's notes, else a drawing by the Excalidraw recipe, else the
        // translator over the last step's answers (never a read-me tool's text).
        let groups = recipeGroups || []
        const left = []
        if (!groups.length && !answered) {
          for (const entry of finalStep || entries) {
            const elements = excalidrawElements(entry)
            const group = elements && excalidrawGroup(elements, 'Diagram')
            if (group) {
              groups = [group]
              if (group.left) left.push(group.left)
              break
            }
          }
        }
        if (!groups.length && !answered) {
          const rest = (finalStep || entries).filter((entry) => !entry.result.isError)
          if (rest.length && (rest.some((e) => e.result.text) || rest.some((e) => e.result.links.length))) {
            const { system, user } = translatePrompt({ serverName: doc.name, packed, entries: rest, text: promptOf, history: said, budget })
            let layout = { groups: [], say: '' }
            try {
              layout = checkLayout(await model({ feature: 'connectors', tool: layoutTool(promptOf), system, user, userId: principal.userId, shareId: slate.shareId }), { aliases: packed.aliases, allowedLinks: linksIn(rest) })
            } catch (error) {
              if (error instanceof ConnectorRefused) throw error
            }
            groups = layout.groups.length ? layout.groups : plainLayout(rest)
            if (layout.say) agentSaid = true
            say = layout.say || say
          }
        }
        // Exactly what was asked: the same words once, then no more notes or lines than the request named.
        const trimmed = trimToBudget(dedupeGroups(groups), budget)
        const cut = cutWords(trimmed.cut, budget)
        if (cut) left.push(cut)
        const errors = entries.filter((entry) => entry.result.isError)
        // A limit that stopped a read is said in its own words, whatever else landed.
        const notice = entries.find((entry) => entry.notice)?.notice
        if (notice) say = notice
        else if (!trimmed.groups.length && errors.length) say = say || `${doc.name} couldn't find results for that.`
        came(trimmed.groups)
        // Pictures come from the same answers the notes do: the last step's (an earlier step's search
        // thumbnails never land beside notes made from what came after).
        return { groups: trimmed.groups, say, entries, shown: finalStep || entries, left, proposals }
      }, { userId: principal.userId, shareId: slate.shareId, makes: { kind: 'agentRun', slateId: slate._id, tokenId: agent.tokenId, runId, keys: `${runId}:` } })
      const left = [...new Set([...result.entries.flatMap((entry) => entry.result.left), ...(result.left || [])])]
      // Pictures the answer carried (image blocks, never an address fetched): cleaned and stored as
      // photos, one photo note each, in their own group before any action cards. Left out ones are said.
      let pictureGroup = null
      const shown = result.shown || result.entries
      if (anyPictures(shown)) {
        const settled = await settleAgentPictures(shown.filter((entry) => !entry.notice), { photos, userId: principal.userId })
        storedPictures = settled.stored
        for (const sentence of settled.left) if (!left.includes(sentence)) left.push(sentence)
        if (settled.notes.length) pictureGroup = { label: 'Pictures', layout: 'grid', notes: settled.notes, lines: [] }
      }
      for (const entry of result.entries) if (entry.result?.pictures) entry.result.pictures = []
      const answerGroups = pictureGroup ? [...result.groups, pictureGroup] : result.groups
      // Each proposed change: an action card, in the same answer (its own group of notes). One its
      // inviter lets act without asking (never a destructive one) is made now, and its card says so.
      const every = await cardsFor(doc, slate, result.proposals || [], principal)
      // A card that can spend or move money is its owner's alone: never a note, on this slate or in its words.
      const privately = every.filter((card) => card.money)
      const cards = every.filter((card) => !card.money)
      const groups = cards.length ? [...answerGroups, { label: cards.some((c) => c.state !== 'done') ? 'For approval' : `Done in ${plainText(doc.name, 32)}`, layout: 'column', notes: await cardNotes(doc, cards), lines: [] }] : answerGroups
      await presence.step(agent, slate, 2, 'doing').catch(() => {})
      // The whole answer is saved ONCE as the agent: the app files it as one live suggestion (one
      // frame of ghosts on every screen, the cursor moving to them, Keep all / Discard all, one
      // Undo), or saves it at once when a person lets this agent edit directly.
      // Earlier answers still waiting take their space too, so this one never lands on their ghosts.
      const busy = ((await suggestions.waiting?.(slate).catch(() => [])) || []).flatMap((action) => action.boxes || [])
      const items = itemsFromLayout({ groups, slate, aliases: packed.aliases, selection: ids, serverName: doc.name, view: viewOf(view), message: privately.length ? `${plainText(doc.name, 40)}: its answer` : message, busy })
      const actions = []
      let saved = 0
      let dropped = 0
      // Nothing of it reached the person: not on the slate, and no change made elsewhere. What it cost comes back; when something
      // did, it stays.
      const notPlaced = async () => {
        if (!actions.length && !saved && !cards.some((card) => card.state === 'done')) return giveBackRequest(paidFor)
        await delivered(paidFor)
        return ''
      }
      // A person editing meanwhile moves the revision, so a refused save is tried once more against
      // the fresh slate before it is counted as not placed.
      const place = async (item) => {
        const current = await access.reload(slate.shareId)
        return applyOperations(agent, { shareId: slate.shareId, plan: item.plan, expectedRevision: current?.revision ?? slate.revision ?? 0 }, 'save')
      }
      for (const item of items) {
        let answer = null
        // Tried again only when the slate moved on before the save (slate_changed): any other failure
        // may have saved already, and a second try would land the answer twice.
        for (let attempt = 0; attempt < 2 && !answer; attempt++) {
          try {
            answer = await place(item)
          } catch (error) {
            // People on the slate paused its agents: stop, and say so in their words.
            if (error?.code === 'agents_paused') refuse(423, 'agents_paused', [`Agents are paused on this slate. Resume agents to ask ${doc.name}.`, await notPlaced()].filter(Boolean).join(' '))
            answer = null
            if (error?.code !== 'slate_changed') break
          }
        }
        const actionId = answer?.body?.suggestion?.actionId || null
        if (actionId) actions.push(actionId)
        else if (answer?.body?.outcome === 'saved') saved++
        else dropped++
        // Each card knows its note (the last group's notes, in order) and the answer it waits in.
        const cardGroup = cards.length ? item.groups.at(-1) : null
        for (const [index, card] of cards.entries()) {
          const nodeId = cardGroup?.created?.[index] || null
          const placed = Boolean(actionId || answer?.body?.outcome === 'saved')
          const set = placed ? { nodeId, actionId, updatedAt: new Date(now()) } : { state: card.state === 'waiting' ? 'declined' : card.state, error: card.state === 'waiting' ? 'It could not be placed on the slate.' : card.error || null, updatedAt: new Date(now()) }
          await outside.update(card._id, set)
          Object.assign(card, set)
          // Its ghost is marked as this card: every screen draws Approve and Decline on it, never Keep.
          if (actionId) await retextCard(card, doc, slate)
        }
      }
      if (dropped) left.push(['The suggestion could not be placed: the slate changed while it was being made. Ask again to try it.', await notPlaced()].filter(Boolean).join(' '))
      else await delivered(paidFor) // (it is on the slate, or its answer is words)
      // Nothing points at a picture whose note was not placed.
      if (!actions.length && !saved) await forgetPictures()
      const notes = groups.reduce((sum, group) => sum + group.notes.length, 0)
      const lines = groups.reduce((sum, group) => sum + (group.lines || []).length, 0)
      outcome = 'done'
      if (doc.integrationId) await integrations.update(doc.integrationId, { lastUsedAt: new Date(now()) })
      const waiting = cards.filter((card) => card.state === 'waiting').length
      const waitingForYou = privately.filter((card) => card.state === 'waiting').length
      const unsure = privately.filter((card) => card.state === 'waiting').every((card) => card.unsure)
      const moneyWords = waitingForYou ? `${waitingForYou === 1 ? `One change ${unsure ? "Slatebox can't check" : 'that could spend money'} waits` : `${waitingForYou} changes ${unsure ? "Slatebox can't check" : 'that could spend money'} wait`} for you. Only you see ${waitingForYou === 1 ? 'it' : 'them'}, in Agents under the canvas.` : ''
      // What to press is said by the chat (agentChatReply: "Approve or decline the Linear issue card on the slate").
      const sayWords = moneyWords || writtenText(result.say, 240) || (waiting ? `${waiting === 1 ? 'One change waits' : `${waiting} changes wait`} for your approval.` : '')
      return { items: actions.length + saved, actions, saved, say: sayWords, left, added: dropped ? { notes: 0, lines: 0 } : { notes, lines }, ...(every.length && { cards: every.map((card) => shownCard(card, principal)).filter(Boolean) }) }
    } catch (error) {
      await forgetPictures()
      throw fromProblem(error)
    } finally {
      await presence.end(runId, outcome).catch(() => {})
    }
  }

  // ---------- places: connected agents in Slatebox's menus (enterprise/common/places.mjs) ----------

  // Every card that may show somewhere: the live gallery's, and the built-in native ones (Google
  // Drive is not in the invite gallery). Only those ready on this server (their vendor app set up,
  // offered at this origin), each with its entries checked again as served.
  async function placeCards() {
    const listed = await gallery()
    const all = [...listed, ...NATIVE_CARDS.filter((native) => !listed.some((card) => card.id === native.id))]
    const apps = typeof oauthApps === 'function' ? await oauthApps() : oauthApps
    const here = typeof origin === 'function' ? origin() : null
    const out = []
    for (const card of all) {
      if (!Array.isArray(card.places) || !card.places.length || !card.url) continue
      if (card.needsApp && !apps?.[card.needsApp]?.clientId && card.kind !== 'native') continue
      if (Array.isArray(card.origins) && !card.origins.includes(here)) continue
      if (!(await Promise.resolve().then(() => nativeOn(card.url)).catch(() => false))) continue
      const { places } = checkPlaces(card.places, card)
      if (places.length) out.push({ ...card, places })
    }
    return out
  }

  // What one person has of a card: its agent on this slate (theirs), and their integration for it.
  const sameCard = (doc, card) => doc.galleryId === card.id || canonicalAddress(doc.address) === canonicalAddress(card.url)
  const writeOf = (card, entry) => (entry.write ? (checkAgentPlan(card.recipe)?.writes || []).find((w) => w.key === entry.write) || null : null)

  // The plain words a place entry shows: what it sends, and what approving spends.
  function sendsWords(card, entry, doc) {
    if (entry.sends === 'slateFile') {
      // A built-in action drawn from the slate: what it takes, by what it makes (words only).
      if (entry.action && entry.verb === 'doc') return 'The text of this slate\'s notes and a picture of it'
      if (entry.action && entry.verb === 'deck' && !entry.formats) return 'A picture of each step of this slate\'s presentation, with its titles'
      // One format, named by the entry (Canva's design or graphic): what that file holds.
      if (entry.formats?.length === 1 && PLACE_FORMAT_SENDS[entry.formats[0]]) return PLACE_FORMAT_SENDS[entry.formats[0]]
      if (entry.formats) return 'This slate, as the file you pick'
      return 'This slate, as a file'
    }
    if (entry.sends === 'maySee') {
      const level = doc?.contextLevel
      if (level === 'slate') return 'The text of every note on this slate'
      if (level === 'selection') return 'The text of the notes you select'
      return `The notes ${plainText(card.name, 32)} may see`
    }
    // The note menu: the notes selected when it runs, never more (whatever its agent may see).
    if (entry.sends === 'selection') return 'The text of the notes you select'
    return 'Nothing from this slate'
  }

  /**
   * places.list: the entries one place shows for this person on this slate, in order (ready ones,
   * then ones that invite an agent they connected, then Connect rows when discover is asked for).
   * Agents see exactly what a person sees, from the same code. Nothing shows for someone who cannot
   * edit, on a slate whose owner turned outside agents off, or for an outside agent itself.
   */
  async function placesList(principal, { shareId, place, discover = false }) {
    const at = PLACES[place]
    if (!at) refuse(400, 'invalid_request', 'That is not a place in Slatebox.')
    if (!shareId && !at.slateless) refuse(400, 'invalid_request', `The ${at.where} is on a slate: give its shareId.`)
    const empty = { place, where: at.where, entries: [] }
    const rows = await placeRows(principal, { shareId, place, discover })
    if (!rows) return empty
    const offering = (row) => row.state === 'connect' || row.state === 'unset'
    const rank = (row) => (row.state === 'invite' ? 1 : offering(row) ? 2 : 0)
    const sorted = rows.map((row, index) => ({ row, index })).sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index).map(({ row }) => row)
    const shown = sorted.filter((row) => !offering(row)).slice(0, at.max)
    // Connect rows the person hid stay hidden for them (and for agents acting for them); hidden counts
    // them, so the place can offer Show hidden.
    const hiddenIds = discover ? await placeMemory.hiddenOf(principal.userId) : new Set()
    const offered = sorted.filter(offering)
    // One Connect row per agent ("Connect Canva" once, however many of its entries this place has),
    // so a second agent's row is not crowded out by the first one's other entries.
    const agents = new Set()
    // A place that keeps them behind Connect more (Send to) offers every tool not connected yet, up to its max.
    const connect = offered.filter((row) => !hiddenIds.has(row.entryId)).filter((row) => !agents.has(row.cardId) && agents.add(row.cardId)).slice(0, at.connectMore ? at.max : at.discover)
    const hidden = offered.filter((row) => hiddenIds.has(row.entryId)).length
    return { ...empty, entries: [...shown, ...connect], ...(discover && { hidden }) }
  }

  /**
   * Every entry one place has for this person on this slate, each with its state, in the cards' order
   * (null: nothing shows here for them). places.list orders and caps these; Save to by name (save_to,
   * Ask Slatebox) looks among all of them, so a vendor named in words is found past the place's caps.
   */
  async function placeRows(principal, { shareId, place, discover = false }) {
    // A place that is not on a slate (Library > Recipes) asks for none: only who is asking counts there.
    const slateless = PLACES[place]?.slateless === true && !shareId
    let live = []
    if (slateless) {
      if (!signedInPerson(principal) || principal.connector) return null
    } else {
      const found = await requireReader(principal, shareId)
      if (!signedInPerson(principal) || !found.canEdit || principal.connector) return null
      const slate = found.slate
      const setting = await outsideAgentsOf(slate)
      if (setting === 'off' || (setting === 'owner' && slate.userId !== principal.userId)) return null
      if (await suggestions.paused?.(slate)) return null
      live = (await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })).filter((doc) => doc.ownerId === principal.userId)
    }
    const mine = await integrations.find({ ownerId: principal.userId })
    const person = principal.kind === 'person'
    const rows = []
    for (const { card, entry, entryId } of entriesFor(await placeCards(), place)) {
      // The person's team policy: an entry for a server it blocks is not offered.
      if (await policy(principal.userId, { feature: 'outsideAgents', server: card.url }).catch(() => null)) continue
      const doc = live.find((d) => sameCard(d, card)) || null
      const integration = mine.find((i) => sameCard(i, card)) || null
      const write = writeOf(card, entry)
      // How a run goes: a person's own click on a built-in action into their own account (Drive)
      // runs it at once (owner, 2026-12-03); everything else waits on a card. An action with no
      // card (Docs, Slides: pictures drawn in the browser) runs from a person's click only.
      const runs = entry.action && person && (card.ownAccount || card.kind === 'native') ? 'action' : write ? 'card' : 'person'
      let state
      const own = card.kind === 'native' ? await Promise.resolve().then(() => nativeState(card.url, principal.userId)).catch(() => null)
        : entry.pick ? await Promise.resolve().then(() => pickState(entry.pick, principal)).catch(() => null) : null
      if (own && PLACE_STATES.includes(own)) state = own
      // A catalog recipe (Library > Recipes): ready once the person connected its tool, else a Connect row.
      // Its row only opens the install wizard, which connects inline too: nothing waits on an agent here.
      else if (entry.recipe) state = integration?.status === 'active' ? 'ready' : integration?.status === 'paused' ? 'paused' : 'connect'
      else if (runs === 'action' || (runs === 'person' && entry.action)) state = integration?.status === 'active' ? 'ready' : integration?.status === 'paused' ? 'paused' : 'connect'
      else if (doc) state = doc.status === 'paused' ? 'paused' : doc.status !== 'active' ? 'connect' : (entry.sends === 'maySee' || entry.sends === 'selection') && (doc.contextLevel || 'request') === 'request' ? 'needs-see' : 'ready'
      else if (integration) state = integration.status === 'active' ? 'invite' : integration.status === 'paused' ? 'paused' : 'connect'
      else state = 'connect'
      if ((state === 'connect' || state === 'unset') && !discover) continue
      rows.push({
        entryId,
        place,
        cardId: card.id,
        system: plainText(card.name, 40),
        label: entry.label,
        icon: card.id,
        ...(entry.verb && { verb: entry.verb }),
        kind: entry.kind,
        state,
        runs,
        ...((runs === 'action' || entry.verb === 'import') && entry.action && { action: entry.action }),
        ...(entry.pick && { pick: entry.pick }),
        ...(entry.recipe && { recipe: entry.recipe, href: recipeInstallHref(entry.recipe) }),
        // The one entry a person's click runs with no card at all (owner decision 1, 2026-12-03): a save
        // into their own account that an agent's run of would wait on a card (Google Drive). Other
        // actions into their own account (Docs, Slides) show the card in the app first, then run.
        ...(runs === 'action' && entry.write && card.ownAccount && { oneClick: true }),
        sends: entry.sends,
        sendsWords: sendsWords(card, entry, doc),
        costWords: plainText(write?.cost || card.cost || '', 100),
        // Not set up on this server: the row says so, and offers no Connect (no dead end).
        ...(state === 'unset' && { hint: `${plainText(card.name, 40)} isn't set up on this server yet` }),
        lands: entry.lands,
        ...(entry.then && { then: entry.then }),
        ...(entry.formats && { formats: entry.formats }),
        ...(entry.client && { client: entry.client }),
        ...(doc && { connectionId: doc._id, sees: doc.contextLevel || 'request' }),
        ...(integration && { integrationId: integration._id }),
      })
    }
    // A custom server's places its person kept (the confirm card: places.keepSuggested). Never one only suggested.
    // Its row opens Ask Slatebox replying to that agent (runs 'ask'), so it shows only where the agent is on this
    // slate and can be asked, and only to the person in the app (an agent token asks the agent itself).
    if (!slateless && person) {
      const cards = await gallery()
      for (const integration of mine) {
        if (!isCustomServer(customView(integration, cards))) continue
        const kept = keptSuggestions(customView(integration, cards)).filter((s) => s.place === place)
        if (!kept.length) continue
        if (await policy(principal.userId, { feature: 'outsideAgents', server: integration.address }).catch(() => null)) continue
        const doc = live.find((d) => d.integrationId === integration._id || canonicalAddress(d.address) === canonicalAddress(integration.address)) || null
        if (!doc || doc.status !== 'active' || !doc.agentId) continue
        // Only a tool it may still use on this slate.
        const allowedHere = new Set(storedTools(doc).tools.filter((tool) => tool.policy === 'allow' && !tool.destructive && !tool.money).map((tool) => tool.name))
        for (const s of kept) {
          if (!allowedHere.has(s.tool)) continue
          rows.push({
            entryId: customEntryId(integration._id, s.key),
            place,
            cardId: null,
            system: plainText(integration.name, 40),
            label: keptLabel(integration.name, s),
            icon: null,
            verb: s.verb,
            kind: s.kind,
            state: 'ready',
            runs: 'ask',
            agentId: doc.agentId,
            custom: true,
            tool: s.tool,
            sends: 'none',
            sendsWords: `What you ask ${plainText(integration.name, 32)}, and the notes it may see here`,
            costWords: '',
            lands: PLACES[place].lands[0],
            connectionId: doc._id,
            sees: doc.contextLevel || 'request',
            integrationId: integration._id,
          })
        }
      }
    }
    return rows
  }

  // An integration as the custom-places model reads it: its gallery card found by address too (one added by the
  // address of a gallery agent is that agent, with its card's own places).
  const customView = (doc, cards) => ({ ...doc, tools: storedTools(doc).tools, galleryId: doc.galleryId || cardFor(doc.address, cards)?.id || null })

  // ---------- custom servers: the places suggested for their tools, kept or not by their person ----------

  /**
   * places.suggested: this person's custom servers (added by address) and the places suggested for their allowed
   * tools, each pending, kept or notNow. pending: true lists only servers with something still to answer (the
   * confirm card in Ask Slatebox). Nothing here binds anything.
   */
  async function placesSuggested(principal, { integrationId = null, pending = false } = {}) {
    requireOwnPerson(principal)
    const cards = await gallery()
    const rows = integrationId ? [await ownIntegration(principal, integrationId)] : await integrations.find({ ownerId: principal.userId })
    const servers = []
    for (const doc of rows) {
      const view = customView(doc, cards)
      if (!isCustomServer(view)) continue
      const suggestions = placeSuggestions(view)
      const open = suggestions.filter((s) => s.state === 'pending')
      if (pending && !open.length) continue
      if (!suggestions.length && !integrationId) continue
      const words = confirmWords(doc.name, open)
      servers.push({ integrationId: doc._id, name: plainText(doc.name, 40), status: doc.status, suggestions: suggestions.map((s) => ({ ...s })), title: words.title, about: words.about, how: words.how })
    }
    return { servers }
  }

  /** places.keepSuggested: binds exactly the places asked for; the other pending ones on its card become Not now (rest 'leave': they wait). */
  async function placesKeepSuggested(principal, { integrationId, keys, rest = 'notNow' }) {
    requireOwnPerson(principal)
    const doc = await ownIntegration(principal, integrationId)
    const view = customView(doc, await gallery())
    if (!isCustomServer(view)) refuse(400, 'invalid_request', `${plainText(doc.name, 40)} is from the gallery: its card says where it shows.`)
    if (doc.status !== 'active') refuse(409, 'not_active', `${plainText(doc.name, 40)} needs attention first (Review tools or Sign in again).`)
    if (!['notNow', 'leave'].includes(rest)) refuse(400, 'invalid_request', 'rest is notNow or leave.')
    const made = keepChoices(view, keys, new Date(now()), { rest })
    if (made.empty) refuse(400, 'invalid_request', 'Choose at least one place to keep, or choose Not now.')
    if (made.unknown) refuse(404, 'not_found', 'That place is not suggested for this agent now. Open its card again.', { keys: made.unknown.slice(0, 12) })
    await integrations.update(doc._id, { placeChoices: made.choices, updatedAt: new Date(now()) })
    audit({ kind: 'integration_places_kept', userId: principal.userId, host: doc.host, integrationId: doc._id, kept: made.kept, notNow: made.notNow })
    return { ...(await placesSuggested(principal, { integrationId: doc._id })).servers[0], kept: made.kept, notNow: made.notNow }
  }

  /** places.notNowSuggested: these places (default: every pending one) are answered Not now; a kept one is removed. */
  async function placesNotNowSuggested(principal, { integrationId, keys = null }) {
    requireOwnPerson(principal)
    const doc = await ownIntegration(principal, integrationId)
    const view = customView(doc, await gallery())
    if (!isCustomServer(view)) refuse(400, 'invalid_request', `${plainText(doc.name, 40)} is from the gallery: its card says where it shows.`)
    const made = notNowChoices(view, keys, new Date(now()))
    if (made.unknown) refuse(404, 'not_found', 'That place is not suggested for this agent now. Open its card again.', { keys: made.unknown.slice(0, 12) })
    await integrations.update(doc._id, { placeChoices: made.choices, updatedAt: new Date(now()) })
    return { ...(await placesSuggested(principal, { integrationId: doc._id })).servers[0], notNow: made.notNow }
  }

  // The agent notes for cards an agent's run made: placed on the slate as one suggestion, so the
  // person sees each card there (Approve and Decline on its note), as an ask's cards are.
  async function landCards(doc, slate, cards, { message, view = null }) {
    const agent = connectorPrincipal(doc, newId('r'))
    const busy = ((await suggestions.waiting?.(slate).catch(() => [])) || []).flatMap((action) => action.boxes || [])
    const groups = [{ label: 'For approval', layout: 'column', notes: await cardNotes(doc, cards), lines: [] }]
    const items = itemsFromLayout({ groups, slate, aliases: {}, selection: [], serverName: doc.name, view: viewOf(view), message, busy })
    for (const item of items) {
      const current = await access.reload(slate.shareId).catch(() => null)
      const answer = await applyOperations(agent, { shareId: slate.shareId, plan: item.plan, expectedRevision: current?.revision ?? slate.revision ?? 0 }, 'save').catch(() => null)
      const actionId = answer?.body?.suggestion?.actionId || null
      const created = item.groups.at(-1)?.created || []
      for (const [index, card] of cards.entries()) {
        if (!actionId) continue
        const set = { nodeId: created[index] || null, actionId, updatedAt: new Date(now()) }
        await outside.update(card._id, set)
        Object.assign(card, set)
        await retextCard(card, doc, slate)
      }
    }
  }

  // ---------- Connect rows (slice 2): hide, show again, and the way back into a card ----------

  // A person's own menus: an agent (token or outside agent) neither hides their rows nor starts or takes their way back.
  const requireOwnPerson = (principal) => {
    if (!signedInPerson(principal) || principal.kind !== 'person' || principal.connector) refuse(403, 'not_allowed', 'Only you can change what your menus show, in the app.')
  }
  // The place and card of an entry any built-in or gallery card declares, or null.
  async function placeOfEntry(entryId) {
    if (!parseEntryId(entryId)) return null
    const cards = await placeCards()
    for (const place of PLACE_IDS) {
      const found = entriesFor(cards, place).find((e) => e.entryId === entryId)
      if (found) return { place, card: found.card }
    }
    return null
  }

  /** places.hide: hide one Connect row from this person's menus (every place it shows in). */
  async function placesHide(principal, { entryId }) {
    requireOwnPerson(principal)
    if (!(await placeOfEntry(entryId))) refuse(404, 'not_found', 'That is not an entry in Slatebox\'s menus.')
    return placeMemory.hide(principal.userId, entryId)
  }

  /** places.restore: show hidden Connect rows again: one entry, one place's, or all of them. */
  async function placesRestore(principal, { entryId = null, place = null } = {}) {
    requireOwnPerson(principal)
    if (place && !PLACES[place]) refuse(400, 'invalid_request', 'That is not a place in Slatebox.')
    const entryIds = entryId ? [entryId] : place ? entriesFor(await placeCards(), place).map((e) => e.entryId) : null
    return placeMemory.restore(principal.userId, { entryIds })
  }

  /**
   * places.resume: a Connect row's way back. start: this person, on a slate they can edit, heading for an
   * entry of a card not connected yet, gets a short-lived token (open says which page on Integrations
   * connects it). take: Integrations hands the token back once connected; the slate opens into the card.
   */
  async function placesResumeStart(principal, { shareId, entryId }) {
    requireOwnPerson(principal)
    const found = await requireReader(principal, shareId)
    if (!found.canEdit) refuse(403, 'not_allowed', 'Only people who can edit this slate use its menus.')
    const at = await placeOfEntry(entryId)
    if (!at) refuse(404, 'not_found', 'That is not an entry in Slatebox\'s menus.')
    const made = await placeMemory.start(principal.userId, { shareId, entryId, place: at.place })
    return { ...made, open: tileIdOf(at.card.id) }
  }
  async function placesResumeTake(principal, { token }) {
    requireOwnPerson(principal)
    const back = await placeMemory.take(principal.userId, token).catch((e) => refuse(e.status || 410, e.code || 'expired', e.message))
    const found = await requireReader(principal, back.shareId).catch(() => null)
    if (!found?.canEdit) refuse(403, 'not_allowed', 'You can no longer edit that slate.')
    return back
  }

  /**
   * places.run: one place entry run for this person on this slate. It never sends anything: it makes
   * the entry's action card (origin 'place') from the entry's known change, filled by Slatebox (the
   * notes its agent may see, the slate's name as its title), which waits for its approver like any
   * card (connectors.approve: the inviter, or editors when allowed; a token never for Gamma or Slack;
   * only the inviter for their own Drive). The same entry waiting already is returned, not made twice.
   *   sees      a person only: invite the agent with what it may see, or change It may see here on
   *             purpose (needs-see), never raised silently and never by an agent
   *   format    for an entry that offers formats (Drive: png, pdf or slate)
   *   selection the selected notes, when the agent may see the selection
   */
  async function placesRun(principal, { shareId, entryId, selection = [], format = null, sees = null, view = null }) {
    if (principal?.connector) refuse(403, 'not_allowed', 'An outside agent cannot run Slatebox\'s menus.')
    // A catalog recipe (Library > Recipes) is not on a slate: its answer is the install wizard's link, whatever the
    // slate named here allows (agents paused or outside agents off there say nothing about a recipe).
    const early = parseEntryId(entryId)
    if (early && (await placeCards()).find((c) => c.id === early.cardId)?.places.find((e) => e.key === early.key)?.recipe) return recipeInstall(principal, entryId)
    const slate = await requireEditor(principal, shareId)
    await checkOutsideAgents(principal, slate)
    if (await suggestions.paused?.(slate)) refuse(423, 'agents_paused', 'Agents are paused on this slate. Resume agents first.')
    const parsed = parseEntryId(entryId)
    const card = parsed ? (await placeCards()).find((c) => c.id === parsed.cardId) : null
    const entry = card?.places.find((e) => e.key === parsed.key) || null
    // A custom server's kept place runs nothing from here: it opens Ask Slatebox replying to that agent.
    if (!entry && isCustomEntryId(entryId)) refuse(409, 'runs_in_ask', 'That place opens Ask Slatebox, replying to your agent: ask it there.')
    if (!entry) refuse(404, 'not_found', 'That is not something Slatebox offers here.')
    await checkPolicy(principal, card.url)
    const person = principal.kind === 'person'
    if (sees !== null && sees !== undefined) {
      if (!person) refuse(403, 'person_required', 'Only a person chooses what an agent may see.')
      if (!['selection', 'slate'].includes(sees)) refuse(400, 'invalid_request', 'Choose selection or slate.')
    }
    // A catalog recipe (Library > Recipes) was answered above, before the slate: its install wizard's link.
    const write = writeOf(card, entry)
    // A built-in action with no card (Docs, Slides) draws the slate's pictures in the browser: it runs
    // from a person's own click in the app, never as a waiting card.
    // An import is its own action, for people and agents alike (Import from Canva: canva.importDesign).
    if (!write && entry.verb === 'import' && entry.action) refuse(409, 'runs_as_action', `${entry.label} is its own action: run ${entry.action}${entry.pick ? ` with what ${entry.pick} lists` : ''}.`)
    // A built-in action into the person's own account (Save to Canva, Google Docs or Slides) runs only from
    // that person's own click. Run here (an agent through MCP or exec, or the person's own Ask Slatebox), it
    // becomes a pending card for that person on this slate: shown in their Ask Slatebox and on the slate,
    // approved by them alone, which runs the same person-only action from their click. Nothing is sent here.
    if (!write && entry.action) return queueHandoff(principal, { slate, card, entry, entryId, format })
    if (!write) refuse(409, 'runs_in_app', `${entry.label} runs from a person's own click in the ${PLACES[entry.place].where}, in the app.`)
    if (entry.formats && format && !entry.formats.includes(format)) refuse(400, 'invalid_request', `Choose ${entry.formats.join(', ')}.`)
    if (format && !entry.formats) refuse(400, 'invalid_request', `${entry.label} takes no format.`)
    // A place that acts on the selection only (the note menu): said before anything is invited or changed.
    if (entry.sends === 'selection' && !(Array.isArray(selection) && selection.some((id) => typeof id === 'string'))) refuse(400, 'invalid_request', `Select the notes for ${entry.label} first.`)
    const live = await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })
    let doc = live.find((d) => d.ownerId === principal.userId && sameCard(d, card)) || null
    if (!doc) {
      const integration = (await integrations.find({ ownerId: principal.userId })).find((i) => sameCard(i, card))
      if (!integration) refuse(409, 'needs_connect', `Connect ${plainText(card.name, 40)} first, on the Integrations page.`, { cardId: card.id })
      // Invited here now, with what it may see chosen by the person. Never the whole slate unless a person
      // chose it here: their integration's default counts only when it is narrower.
      const fallback = ['request', 'selection'].includes(integration.defaultContextLevel) ? integration.defaultContextLevel : 'request'
      const level = sees || fallback
      // An entry made from the notes it may see, with none it may see: said first, nothing invited.
      if (write.content && level === 'request') refuse(409, 'needs_see', `${plainText(card.name, 40)} would see only what is typed to it here, so it has no notes to work from. A person chooses what it may see: run this from the ${PLACES[entry.place].where} in the app, or invite it with It may see set.`, { sees: 'request' })
      doc = await placeOnSlate(principal, slate, integration, { by: 'place', contextLevel: level, view })
    } else if (sees && sees !== doc.contextLevel) {
      // Changed on purpose, as its chip does it (audited, in its activity): the inviter's alone.
      await setActing(principal, { connectionId: doc._id, sees })
      doc = await connections.findOne({ _id: doc._id })
    }
    if (!(await nativeOn(doc.address))) refuse(403, 'disabled', `${doc.name} is turned off on this server.`)
    if (doc.status === 'paused') refuse(409, 'tools_changed', `${doc.name}'s tools changed since you invited it. Invite it again from + Invite agent to look at them.`)
    if (doc.status === 'needs_sign_in') refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in to ${doc.host} again.`)
    // Its change, by the tool its inviter allowed (the hash they consented to; approving checks it again).
    const allowed = (doc.tools || []).filter((tool) => tool.policy === 'allow' && tool.group !== 'lookup')
    const name = stepTool(write, new Set(allowed.map((tool) => tool.name)))
    const tool = name ? allowed.find((t) => t.name === name) : null
    if (!tool) refuse(403, 'not_allowed', `${doc.name} may not make that change. Allow it on its chip, then try again.`)
    if (tool.destructive) refuse(403, 'destructive', 'Slatebox never offers a change that deletes or closes something here.')
    if ((tool.money && asksBeforeSpending()) || moneyTool(tool, doc.address)) refuse(403, 'spends_money', `Slatebox never offers something that can spend money here. Ask ${doc.name} for it in Ask Slatebox.`)
    // The same entry already waiting for this person here: that card, not a second one.
    const waiting = (await outside.find({ slateId: slate._id, kind: 'card' })).find((c) => c.origin === 'place' && c.entryId === entryId && c.requestedById === principal.userId && c.state === 'waiting')
    if (waiting && principal.tokenId && ![waiting.requestedByToken, ...(waiting.alsoAsked || [])].includes(principal.tokenId))
      await outside.update(waiting._id, { alsoAsked: [...(waiting.alsoAsked || []), principal.tokenId].slice(-10) })
    if (waiting) return { cards: [shownCard(waiting, principal)], repeated: true, say: `${waiting.label} is already waiting for approval.` }
    const ids = Array.isArray(selection) ? selection.filter((id) => typeof id === 'string').slice(0, 60) : []
    // A place that acts on the selection only (the note menu) sends the selected notes, never more, whatever it may see.
    const packLevel = entry.sends === 'selection' && doc.contextLevel === 'slate' ? 'selection' : doc.contextLevel
    const packed = packContext({ slate, level: packLevel, selection: ids, request: entry.label, viewerId: principal.userId })
    const extra = {}
    const title = entryTitle(entry, slate.options?.name)
    const titleArg = write.fields?.title?.[0]
    if (title && titleArg) extra[titleArg] = title
    if (format) extra.format = format === 'slate' ? 'slatebox' : format
    const made = proposeKnownWrite({ doc, write, tool, packed, ids, extra })
    if (made.missing) refuse(409, 'needs_see', made.missing, { connectionId: doc._id, sees: doc.contextLevel || 'request' })
    if (made.refused === 'destructive') refuse(403, 'destructive', 'Slatebox never offers a change that deletes or closes something here.')
    if (made.refused === 'money') refuse(403, 'spends_money', `${made.unsure ? `Slatebox can't tell what that does in ${doc.name}, so it is not offered here.` : 'Slatebox never offers something that can spend money here.'} Ask ${doc.name} for it in Ask Slatebox.`)
    if (made.refused === 'private') refuse(403, 'private_details', made.say)
    if (made.refused) refuse(409, 'too_long', `That is too long to show on a card in full, so it was not proposed. Select fewer notes and try again.`)
    const cards = await cardsFor(doc, slate, [made.proposal], principal, { place: { entryId, place: entry.place } })
    // A person sees the card where they clicked (its popover); an agent's lands on the slate for them.
    if (!person) await landCards(doc, slate, cards, { message: `${plainText(doc.name, 40)}: ${entry.label}`, view })
    audit({ kind: 'place_run', userId: principal.userId, entryId, connectionId: doc._id, cardId: cards[0]?._id || null, ...(principal.tokenId && { tokenId: principal.tokenId }) })
    const approver = approversOf(doc) === 'editors' ? 'anyone who can edit this slate' : (await inviterSeenBy(doc, principal, slate)) || 'its inviter'
    // An agent's run of a built-in save into the person's own account (Google Drive): its card is on the
    // slate for them, said the way every pending hand-off is (pending, the card, where the person sees it).
    const handoff = !person && entry.action ? { pending: true, cardId: cards[0]._id, url: slateUrl(slate.shareId) } : {}
    return { cards: cards.map((c) => shownCard(c, principal)), ...handoff, say: `${cards[0].label} waits for approval by ${approver}.` }
  }

  // A catalog recipe's entry run (Library > Recipes, places.run): nothing is added or sent. The answer is its install
  // wizard's link, to hand to the person, who connects, picks, previews and turns it on (recipes_create adds a draft).
  async function recipeInstall(principal, entryId) {
    if (!signedInPerson(principal)) refuse(401, 'sign_in_required', 'Sign in first.')
    const parsed = parseEntryId(entryId)
    const card = parsed ? (await placeCards()).find((c) => c.id === parsed.cardId) : null
    const entry = card?.places.find((e) => e.key === parsed.key) || null
    if (!entry) refuse(404, 'not_found', 'That is not something Slatebox offers here.')
    if (!entry.recipe) refuse(400, 'invalid_request', `${entry.label} is on a slate: give its shareId.`)
    await checkPolicy(principal, card.url)
    const row = ((await placeRows(principal, { place: entry.place, discover: true })) || []).find((r) => r.entryId === entryId) || null
    audit({ kind: 'place_install', userId: principal.userId, entryId, ...(principal.tokenId && { tokenId: principal.tokenId }) })
    return {
      install: true,
      recipe: entry.recipe,
      url: `${appOrigin()}${recipeInstallHref(entry.recipe)}`,
      cards: [],
      ...(row?.state && row.state !== 'ready' && { state: row.state }),
      say: `${entry.label}: open its install wizard to connect ${plainText(card.name, 40)}, pick what it keeps, preview it and turn it on. Nothing is added until its person turns it on.`,
    }
  }

  // ---------- pending hand-offs: a built-in action an agent asked for, approved by its person ----------

  const appOrigin = () => { try { return (typeof origin === 'function' && origin()) || '' } catch { return '' } }
  const slateUrl = (shareId, cardId = null) => `${appOrigin()}/canvas/${encodeURIComponent(shareId)}${cardId ? `?place-pending=${encodeURIComponent(cardId)}` : ''}`
  const connectUrlOf = (card) => `${appOrigin()}${hrefFor({ open: tileIdOf(card.id) })}`
  // The row places.list gives this entry for this person (its state), among all of the place's rows.
  async function entryRowFor(principal, shareId, place, entryId) {
    return ((await placeRows(principal, { shareId, place, discover: true })) || []).find((row) => row.entryId === entryId) || null
  }

  async function queueHandoff(principal, { slate, card, entry, entryId, format }) {
    if (entry.formats && format && !entry.formats.includes(format)) refuse(400, 'invalid_request', `Choose ${entry.formats.join(', ')}.`)
    if (format && !entry.formats) refuse(400, 'invalid_request', `${entry.label} takes no format.`)
    const row = await entryRowFor(principal, slate.shareId, entry.place, entryId)
    const name = plainText(card.name, 40)
    if (row?.state === 'unset') refuse(409, 'not_configured', `${name} isn't set up on this server yet. An admin sets it up in Admin › AI control › Integration apps.`, { cardId: card.id })
    // Not connected: the person connects it themselves (their consent, their click); this is where.
    if (!row || row.state === 'connect' || row.state === 'paused') refuse(409, 'needs_connect', `Connect ${name} first, on the Integrations page: ${connectUrlOf(card)}`, { cardId: card.id, url: connectUrlOf(card) })
    const one = entry.formats?.length === 1 ? entry.formats[0] : null
    const by = principal.kind === 'person' ? { kind: 'person', name: 'You' } : { kind: principal.kind, tokenId: principal.tokenId || null, name: plainText(principal.tokenName || '', 60) || 'An agent' }
    const made = await placeMemory.queue(principal.userId, { shareId: slate.shareId, entryId, place: entry.place, format: format || one, by }).catch((e) => refuse(e.status || 409, e.code || 'refused', e.message))
    audit({ kind: 'place_handoff', userId: principal.userId, entryId, cardId: made.cardId, ...(principal.tokenId && { tokenId: principal.tokenId }) })
    return {
      pending: true,
      cardId: made.cardId,
      url: slateUrl(slate.shareId, made.cardId),
      expiresAt: made.expiresAt,
      ...(made.repeated && { repeated: true }),
      cards: [],
      say: `${entry.label} waits for you: approve it in Ask Slatebox or on the slate. Nothing is sent until you do.`,
    }
  }

  /**
   * places.pending: the cards waiting for this person on a slate (agents' runs of built-in actions into
   * their own account), each with its entry as places.list gives it, so the app shows the same card.
   * The person's own: an agent (any token) never lists, approves or declines them.
   */
  async function placesPending(principal, { shareId }) {
    requireOwnPerson(principal)
    const found = await requireReader(principal, shareId)
    if (!found.canEdit) return { pending: [] }
    const waiting = await placeMemory.pendingOf(principal.userId, { shareId })
    const out = []
    for (const item of waiting) {
      const entry = await entryRowFor(principal, shareId, item.place, item.entryId)
      if (entry) out.push({ ...item, entry })
    }
    return { pending: out }
  }

  /** places.settlePending: the person approves (their click then runs the entry's own action) or declines one. */
  async function placesSettlePending(principal, { cardId, outcome }) {
    requireOwnPerson(principal)
    const settled = await placeMemory.settle(principal.userId, cardId, outcome).catch((e) => refuse(e.status || 410, e.code || 'expired', e.message))
    if (outcome === 'approved') await requireEditor(principal, settled.shareId)
    audit({ kind: 'place_handoff_' + outcome, userId: principal.userId, entryId: settled.entryId, cardId })
    return { ...settled, state: outcome }
  }

  /**
   * A save into the person's own account as it runs from their click (slates.saveToCanva, google.exportDoc and
   * exportSlides): the card an agent asked for, if there is one, is told where the file is or why there is none.
   */
  async function placeSaving(principal, { shareId, action, format = null }, save) {
    const tell = async (outcome) => {
      if (principal?.kind !== 'person' || !shareId) return
      try {
        const entryIds = (await placeCards()).flatMap((card) => card.places
          .filter((entry) => entry.action === action && (!format || !entry.formats || entry.formats.includes(format)))
          .map((entry) => `${card.id}.${entry.key}`))
        await placeMemory.saved(principal.userId, { shareId, entryIds, ...outcome })
      } catch {
        // the save itself is what the person asked for: a card that could not be told never fails it
      }
    }
    let made
    try {
      made = await save()
    } catch (error) {
      await tell({ error: error?.status && error.status < 500 && error.message ? plainText(error.message, 300) : 'It could not be saved.' })
      throw error
    }
    await tell(made?.needsConnect ? { error: 'It needs to be connected again on the Integrations page.' } : { link: made?.url || made?.editUrl || null })
    return made
  }

  /**
   * places.result: what became of a card an entry made (places.run, save_to), with the file's address once there is
   * one. The person's own cards; an agent hears only of a card it asked for itself. Any other id reads as no card.
   */
  async function placesResult(principal, { cardId }) {
    const none = () => refuse(404, 'not_found', 'There is no such card: it ended, or somebody else asked for it.')
    const tokenId = principal.kind === 'person' ? null : principal.tokenId || none()
    let found
    if (cardId.startsWith('h')) found = await placeMemory.resultOf(principal.userId, cardId, { tokenId })
    else {
      const card = await cardRow(cardId)
      if (!card || card.kind !== 'card' || card.requestedById !== principal.userId || (tokenId && ![card.requestedByToken, ...(card.alsoAsked || [])].includes(tokenId))) none()
      const over = card.state === 'waiting' && card.expiresAt && new Date(card.expiresAt).getTime() <= now()
      const making = card.state === 'running' || (card.state === 'done' && card.result?.following && !card.result.link)
      const state = over ? 'ended' : making ? 'waiting' : card.state === 'unclear' ? 'failed' : card.state
      found = { cardId, shareId: card.shareId, entryId: card.entryId || null, state, ...(making && { saving: true }), ...(state === 'done' && card.result?.link && { link: card.result.link }), ...(state === 'failed' && card.error && { error: card.error }), label: card.label, ...(state === 'done' && card.result?.reason && { reason: card.result.reason }) }
    }
    if (!found) none()
    const { link, error, saving, label, reason, ...rest } = found
    const entry = label ? null : (await placeCards()).flatMap((card) => card.places.map((e) => ({ id: `${card.id}.${e.key}`, label: e.label }))).find((e) => e.id === rest.entryId)
    const name = plainText(label || entry?.label || 'The save', 80)
    const say = {
      waiting: saving ? `${name}: approved, and being made now.` : `${name} still waits for the person to approve it.`,
      done: link ? `${name} is ready: ${link}` : `${name} is saved.${reason ? ` ${reason}` : ''}`,
      declined: `${name}: the person said no.`,
      ended: `${name} was not approved in time. Ask again if they still want it.`,
      failed: `${name} was approved but could not be made.${error ? ` ${error}` : ''} Ask again if they still want it.`,
    }[rest.state]
    return { ...rest, ...(link && { url: link }), ...(error && { error }), say }
  }

  /**
   * places.saveTo (save_to): Save to by name ("Canva", "a Google Doc", "Gamma webpage"), found among this
   * slate's Save to entries by their own words. check: which entry that is, with its state (connect,
   * unset, ready...) and the others that match too; nothing runs. Else places.run on it,
   * so a built-in action becomes a pending card for the person and Gamma's change a card that waits.
   */
  async function placesSaveTo(principal, { shareId, to, format = null, check = false, selection = [] }) {
    const all = await placeRows(principal, { shareId, place: 'export.saveTo', discover: true })
    if (!all) refuse(403, 'not_allowed', 'Save to is not offered to you on this slate.')
    // A custom agent's kept place saves nothing itself (it opens Ask Slatebox replying to that agent): never a
    // Save to answer, or the chat would draw a card with nothing to click.
    const rows = all.filter((row) => row.runs !== 'ask')
    const names = [...new Set(rows.map((row) => row.label))]
    const match = matchSaveTo(rows, to)
    if (!match) refuse(404, 'not_found', names.length ? `Slatebox can save this slate to ${names.join(', ')}.` : 'Nothing is set up to save to from this slate yet.', { offered: names })
    const { entry, others } = match
    const card = (await placeCards()).find((c) => c.id === entry.cardId)
    const connectUrl = card && (entry.state === 'connect' || entry.state === 'paused') ? connectUrlOf(card) : null
    if (check) return { entry, others, ...(connectUrl && { connectUrl }) }
    return placesRun(principal, { shareId, entryId: entry.entryId, format, ...(selection?.length && { selection }) })
  }

  // ---------- action cards: changes outside Slatebox ----------

  const cardRow = (id) => (typeof id === 'string' && /^o[A-Za-z0-9_-]{6,40}$/.test(id) ? outside.findOne({ _id: id }) : null)
  // Whether a card can spend or move money: it says so, or its tool and arguments do (one made before cards said it).
  const spendsMoney = (card, doc) => Boolean(card.money) || judgeCall({ name: card.tool }, card.args, doc?.address).money
  const whyOwner = (card) => (card.unsure ? 'Slatebox can\'t tell what it does' : 'it could spend or move money')
  // A card as this asker sees it: a money card is its owner's alone, and only in the app does it say what it is for.
  const shownCard = (card, principal) => publicCard(card, principal?.userId || null, { person: principal?.kind === 'person' })
  // Which changes wait even when an agent acts without asking, as its activity says it.
  const stillWait = () => (asksBeforeSpending() ? 'destructive ones, and ones that can spend money,' : 'destructive ones')
  const integrationOf = (doc) => (doc.integrationId ? integrations.findOne({ _id: doc.integrationId }) : null)

  // Two calls that send the same thing, whatever order their arguments came in.
  const sameArgs = (a, b) => {
    const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
    return JSON.stringify(sorted(a || {})) === JSON.stringify(sorted(b || {}))
  }

  // The cards for one answer's proposed changes: kept (waiting), or made at once when the agent
  // acts without asking here (never a destructive change). place: the place entry a card was made
  // from (places.run), which always waits on its card: a click never sends anything by itself.
  async function cardsFor(doc, slate, proposals, principal, { place = null } = {}) {
    if (!proposals.length) return []
    const acting = !place && actsWithoutAsking(doc, await integrationOf(doc), slate)
    const at = new Date(now())
    const cards = []
    for (const proposal of proposals.slice(0, CARD_LIMITS.perAsk)) {
      // The same purchase asked for again while its card still waits, runs, or may have gone through: that card, never a second one.
      if (proposal.money) {
        const same = (await outside.find({ connectionId: doc._id, kind: 'card' })).find((c) => c.money && c.tool === proposal.tool && ['waiting', 'running', 'unclear'].includes(c.state) && sameArgs(c.args, proposal.args))
        if (same) {
          if (!cards.some((c) => c._id === same._id)) cards.push(await settleStale(same))
          continue
        }
      }
      const card = {
        _id: newId('o'),
        kind: 'card',
        slateId: slate._id,
        shareId: slate.shareId,
        connectionId: doc._id,
        agentId: doc.agentId || null,
        ownerId: doc.ownerId,
        integrationId: doc.integrationId || null,
        system: doc.name,
        host: doc.host,
        tool: proposal.tool,
        hash: proposal.hash,
        args: proposal.args,
        label: cardLabel({ tool: proposal.tool, title: proposal.title, system: doc.name, label: proposal.write?.label || null }),
        preview: previewOf(proposal.args, proposal.write?.fields || {}, proposal.content || null),
        ...(proposal.content && { content: proposal.content }),
        // A change the server only starts (Gamma's generate): the lookup asked until it is made.
        // Never for one that spends money: what it made is said on its private card, not on the slate.
        ...(proposal.write?.follow && !proposal.money && { follow: proposal.write.follow }),
        // Approving spends the person's credits there: the card says so before it is approved.
        ...(proposal.write?.cost && { cost: proposal.write.cost }),
        // What its fixed values do, said before it is approved (Gamma's: shared by link, so it shows here).
        ...(proposal.write?.notice && { notice: proposal.write.notice }),
        destructive: proposal.destructive,
        ...(proposal.money && { money: true }),
        // Held only because Slatebox can't tell what it does; asked: a lookup held that way, whose answer its card shows.
        ...(proposal.unsure && { unsure: true }),
        ...(proposal.asked && { asked: true }),
        ...(place && { origin: 'place', entryId: place.entryId, place: place.place }),
        state: 'waiting',
        nodeId: null,
        actionId: null,
        requestedById: principal.userId,
        // the agent that asked, so it alone among agents hears what became of it (places.result)
        ...(principal.tokenId && { requestedByToken: principal.tokenId }),
        createdAt: at,
        updatedAt: at,
        // A waiting card holds the words it would post: an integration that keeps answers shorter (Slack) keeps it as long.
        expiresAt: new Date(at.getTime() + Math.min(answerPolicy(doc.address).pendingMs || Infinity, CARD_LIMITS.keepDays * 86400000)),
      }
      await outside.insert(card)
      if (card.money) await tellOwner(card)
      audit({ kind: 'outside_proposed', userId: principal.userId, host: doc.host, connectionId: doc._id, cardId: card._id, tool: card.tool, destructive: card.destructive, ...(place && { entryId: place.entryId }) })
      if (acting && !card.destructive && !card.money) await performNow(card, doc, { acted: true, by: null, approver: principal, slate })
      cards.push(card)
    }
    return cards
  }

  async function cardNotes(doc, cards) {
    const texts = await Promise.all(cards.map(async (card) => cardText(card, { ...(await noteNames(doc, card)), approvers: approversOf(doc) })))
    return cards.map((card, index) => ({ key: 'card' + index, wide: true, text: texts[index], ...(card.result?.link && { link: card.result.link }) }))
  }

  // The card's note says what became of it (only while its note still waits as a ghost).
  async function retextCard(card, doc, slate) {
    if (!card.actionId || !card.nodeId || !suggestions.retext) return
    await suggestions.retext(slate, { actionId: card.actionId, nodeId: card.nodeId, text: cardText(card, { ...(await noteNames(doc, card)), approvers: approversOf(doc) }), link: card.result?.link || null, card: { id: card._id, state: card.state } }).catch(() => {})
  }

  // A private card changed: every screen its owner has open reads its agent's cards again (connectors.forSlate).
  const tellOwner = (card) => Promise.resolve(connections.update(card.connectionId, { cardsAt: new Date(now()) })).catch(() => {})

  // Moves a card from one of these states to another, once (two approvals make a change once).
  async function moveCard(card, from, set) {
    if (outside.claim) {
      if (!(await outside.claim(card._id, from, set))) return false
    } else {
      const fresh = await outside.findOne({ _id: card._id })
      if (!fresh || !from.includes(fresh.state)) return false
      await outside.update(card._id, set)
    }
    Object.assign(card, set)
    return true
  }

  // Taken once: a card is made by one approval at a time (two people pressing Keep make it once).
  // again: the person looked and asks to try a change whose outcome was unclear once more.
  const claimCard = (card, { again = false } = {}) =>
    moveCard(card, again ? ['waiting', 'failed', 'unclear'] : ['waiting', 'failed'], { state: 'running', runningSince: new Date(now()), updatedAt: new Date(now()) })

  // A card left running past its lease (the process stopped, or saving its outcome failed) may have
  // been made: it becomes unclear, never waiting again, so a plain Keep cannot make it twice.
  async function settleStale(card) {
    // A started change still marked as being made past the longest wait (the process restarted
    // during it, so nothing asks after it any more): it says it stopped waiting, never "Making it..."
    // forever, and neither does its note on the slate.
    if (card?.state === 'done' && card.result?.following) {
      const since = new Date(card.decidedAt || card.updatedAt || 0).getTime()
      if (now() - since < FOLLOW_LIMITS.maxMs + FOLLOW_LIMITS.firstMs + 60000) return card
      // (read again: another server may have had its answer since this card was read, and that link stands)
      const fresh = await outside.findOne({ _id: card._id }).catch(() => null)
      if (!fresh?.result?.following) return Object.assign(card, fresh)
      const system = plainText(card.system, 32) || 'the service'
      const result = { link: null, following: false, reason: writtenText(`Slatebox stopped checking on it before ${system} finished it. Look for it in ${system}.`, CARD_LIMITS.reason) }
      await outside.update(card._id, { result, updatedAt: new Date(now()) }).catch(() => {})
      card.result = result
      const doc = await connections.findOne({ _id: card.connectionId })
      if (doc) await retextCard(card, doc, { _id: card.slateId })
      return card
    }
    if (card?.state !== 'running') return card
    const since = new Date(card.runningSince || card.updatedAt || 0).getTime()
    if (now() - since < CARD_LIMITS.runningMs) return card
    await moveCard(card, ['running'], { state: 'unclear', error: `Slatebox lost track of it while it ran.`, updatedAt: new Date(now()) })
    audit({ kind: 'outside_unclear', userId: card.ownerId, cardId: card._id, connectionId: card.connectionId, tool: card.tool })
    return card
  }

  /**
   * Make one card's change, as its inviter: the tool is checked again against the hash they
   * consented to (a moved definition pauses the agent everywhere, as an ask does), then called once.
   * The card ends done (with the server's link) or failed (with plain words); it never retries itself.
   */
  async function performNow(card, doc, { acted = false, by = null, approver = null, slate = null, again = false }) {
    // Money moves only when its connection's owner pressed Approve, signed in: said before anything else, so the card still waits.
    if (spendsMoney(card, doc) && (acted || approver?.kind !== 'person' || approver.userId !== doc.ownerId)) refuse(403, 'approver_only', `Only ${(await inviterSeenBy(doc, approver, slate)) || 'the person who invited it'} can approve that: ${whyOwner(card)}.`)
    if (!(await claimCard(card, { again }))) refuse(409, 'card_busy', 'That change is already being made, or was decided.')
    let raw = null
    let problem = null
    // Whether the call itself went out: an error before it is a plain failure (try again); an error
    // after it (a timeout, a dropped connection) leaves the outcome unclear.
    let sent = false
    try {
      const reached = await discoverAs(doc.ownerId, doc.address)
      if (reached.needsSignIn) {
        await setStatus(doc, 'needs_sign_in')
        throw new ConnectorRefused(401, 'needs_sign_in', `${doc.name} needs ${(await noteNames(doc)).inviter || 'its inviter'} to sign in to ${doc.host} again.`)
      }
      const recipe = checkAgentPlan(cardFor(doc.address, await gallery())?.recipe)
      const listed = normalizeTools(reached.found.tools, recipe?.tools || null, doc.address)
      const { allowed, writable, changed } = reconcile(doc.tools, listed)
      if (changed.length) {
        await pauseEverywhere(doc, changed)
        throw new ConnectorRefused(409, 'tools_changed', `${doc.name}'s tools changed since they were allowed. Look at them again before approving.`)
      }
      // A lookup is made from a card only when the call itself spends money (a general tool sent an amount and a payment method).
      const tool = writable.find((t) => t.name === card.tool) || (card.money && allowed.find((t) => t.name === card.tool)) || null
      if (!tool || tool.hash !== card.hash) throw new ConnectorRefused(403, 'not_allowed', `${doc.name} may no longer make that change.`)
      const check = (now) => {
        if (reconcile(doc.tools, normalizeTools(now, recipe?.tools || null, doc.address)).changed.length)
          throw new ConnectorRefused(409, 'tools_changed', `${doc.name}'s tools changed since they were allowed. Look at them again before approving.`)
        sent = true
      }
      raw = await callServer(doc, { tool: { ...tool, ...(card.money && { money: true }), ...(card.unsure && { unsure: true }) }, args: card.args, check }, { token: reached.token, ownerId: doc.ownerId, slateId: doc.slateId, shareId: doc.shareId }, { approver: acted ? null : approver })
    } catch (error) {
      const known = fromSignIn(error)
      problem = known instanceof ConnectorRefused || known?.name === 'McpProblem' ? known.message : 'The server could not be reached.'
      // The server refused before doing anything (signed out, blocked, no access): a plain failure.
      if (error instanceof ConnectorRefused || ['needs_sign_in', 'needs_more_access', 'blocked', 'not_mcp', 'app_refused'].includes(error?.code)) sent = false
    }
    const at = new Date(now())
    const failed = problem || raw?.isError === true
    const unclear = Boolean(problem) && sent
    const record = new Date(at.getTime() + CARD_LIMITS.recordDays * 86400000)
    const made = failed ? null : madeOf(raw, card)
    const set = unclear
      ? { state: 'unclear', error: writtenText(`${problem} It may have been made anyway.`, CARD_LIMITS.reason), updatedAt: at }
      : failed
        ? { state: 'failed', error: writtenText(problem ? `${problem} Try again.` : failureOf(raw), CARD_LIMITS.reason), updatedAt: at }
        : { state: 'done', error: null, result: { link: made.link, ...(made.followId && { following: true }), ...(card.money && card.asked && { said: writtenText(rawText(raw), CARD_LIMITS.answer) }) }, actedWithoutAsking: acted, decidedBy: by, decidedById: approver?.userId || null, decidedAt: at, updatedAt: at, expiresAt: record }
    try {
      await outside.update(card._id, set)
    } catch {
      // Its outcome could not be saved: the lease turns it unclear later, never waiting again.
    }
    Object.assign(card, set)
    if (card.money) await tellOwner(card)
    audit({
      kind: 'outside_write', userId: doc.ownerId, host: doc.host, connectionId: doc._id, cardId: card._id, tool: card.tool, ok: !failed, unclear, acted,
      ...(by && { by }),
      // Which account approved it (or, acting without asking, whose ask made it), and which token.
      ...(approver?.userId && { approverId: approver.userId, approverKind: approver.kind }),
      ...(approver?.tokenId && { tokenId: approver.tokenId }),
      ...(card.requestedById && { requestedById: card.requestedById }),
    })
    if (slate) await retextCard(card, doc, slate)
    // Started, not yet made (Gamma's generate): asked after in the background, so the approval
    // answers now; the link lands on the slate as the agent's note when it is ready.
    if (made?.followId) later(() => followUp(card, doc, made.followId).catch(() => {}), 0)
    // A place entry's change made at once (Drive's save): its link lands beside the slate's work as
    // a note, as a started one's does when it is ready. A card in an answer already has its note.
    // (Never one only its owner sees: its card says it.)
    else if (card.origin === 'place' && set.state === 'done' && !card.nodeId && !card.money) {
      const name = plainText(doc.name, 32) || 'The agent'
      const what = card.preview?.title || card.label
      later(() => landAndKeep(card, doc, made.link ? `Ready in ${name}: ${what}` : `${what}: done in ${name}.`, made.link).catch(() => {}), 0)
    }
    return card
  }

  // What a made change's answer gives: the id of the work it only started (write.follow), followed
  // until its lookup says it is done; or, when the answer already says done (or names no id), its link
  // (a follow's link path first: what was made, not a help page the answer mentions). A started
  // change's own link is never taken while it is still being made: Gamma's generate answers its
  // generation page, which spins until the gamma exists.
  function madeOf(raw, card) {
    const follow = card.follow
    if (!follow) return { link: linkOf(raw, card.args) }
    const data = rawData(raw)
    const direct = pick(data, follow.link).map((value) => (typeof value === 'string' ? safeLink(value) : null)).find(Boolean)
    const done = follow.done.includes(String(pick(data, follow.status)[0] ?? ''))
    if (direct && done) return { link: direct.url }
    const id = pick(data, follow.id).map((value) => (typeof value === 'number' ? String(value) : value)).find((value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value))
    if (id) return { link: null, followId: id }
    return direct ? { link: direct.url } : { link: linkOf(raw, card.args) }
  }

  /**
   * A started change, asked after until it is made (FOLLOW_LIMITS): only with the lookup its inviter
   * allowed (the hash they consented to), as its inviter, never past maxMs. However the wait ends, its
   * card is retexted and the slate gets one note from the agent: the link, or in plain words why there
   * is none and where to look (the change may still be made there). A restart loses the wait: the card
   * already says where to find it.
   */
  async function followUp(card, doc, id) {
    const follow = card.follow
    const name = plainText(doc.name, 32) || 'The agent'
    let what = card.preview?.title || card.label
    const started = now()
    let link = null
    let reason = null
    try {
      const reached = await discoverAs(doc.ownerId, doc.address)
      if (reached.needsSignIn) {
        reason = `Slatebox lost its sign-in to ${name} before it was ready, so it stopped checking. Look for it in ${name}, and sign in to ${name} again on its chip.`
        return
      }
      const recipe = checkAgentPlan(cardFor(doc.address, await gallery())?.recipe)
      const allowedNow = (listed) => reconcile(doc.tools, normalizeTools(listed, recipe?.tools || null, doc.address)).allowed.some((tool) => tool.name === follow.tool)
      const changed = `${name}'s tools changed since they were allowed, so Slatebox stopped checking. Look for it in ${name}.`
      if (!allowedNow(reached.found.tools)) {
        reason = changed
        return
      }
      const check = (listed) => {
        if (!allowedNow(listed)) throw new ConnectorRefused(409, 'tools_changed', changed)
      }
      await sleep(FOLLOW_LIMITS.firstMs)
      while (now() - started < FOLLOW_LIMITS.maxMs) {
        let raw = null
        try {
          raw = await callServer(doc, { tool: { name: follow.tool }, args: { [follow.id]: id }, check }, { token: reached.token, ownerId: doc.ownerId, slateId: doc.slateId }, { lookup: true })
        } catch (error) {
          if (error?.code === 'tools_changed') {
            reason = changed
            return
          }
        }
        if (raw && raw.isError !== true) {
          const data = rawData(raw)
          const status = String(pick(data, follow.status)[0] ?? '')
          if (follow.done.includes(status)) {
            link = pick(data, follow.link).map((value) => (typeof value === 'string' ? safeLink(value) : null)).find(Boolean)?.url || null
            if (!link) reason = `${name} says it is done but sent no link. Look for it in ${name}.`
            // Its saved title, when the lookup names one (the person may have renamed it there).
            const saved = follow.title ? writtenText(pick(data, follow.title).find((value) => typeof value === 'string') || '', 200) : ''
            if (saved) what = saved
            return
          }
          if (follow.failed.includes(status)) {
            // The server's own reason when it gives one in a known place (not its whole answer).
            const said = ['error.message', 'message', 'error', 'reason'].flatMap((path) => pick(data, path)).find((value) => typeof value === 'string' && value.trim())
            reason = said ? `${name} couldn't make it. It said: ${writtenText(said, 200)}` : `${name} couldn't make it and did not say why.`
            return
          }
        }
        await sleep(FOLLOW_LIMITS.everyMs)
      }
      reason = `${name} was still making it after ${Math.round(FOLLOW_LIMITS.maxMs / 60000)} minutes. Look for it in ${name} soon.`
    } catch {
      reason = reason || `Slatebox couldn't reach ${name} to check on it. Look for it in ${name}.`
    } finally {
      const result = { link, following: false, ...(!link && { reason: writtenText(reason || `No link came back from ${name}. Look for it in ${name}.`, CARD_LIMITS.reason) }) }
      await outside.update(card._id, { result, updatedAt: new Date(now()) }).catch(() => {})
      card.result = result
      audit({ kind: 'outside_followed', userId: doc.ownerId, host: doc.host, connectionId: doc._id, cardId: card._id, tool: card.tool, made: Boolean(link) })
      // The card's own note says how it ended, and one note from the agent lands beside it: what was
      // made, shown in place when the engine can show it (a gamma: its embed, 16:9), else its link.
      const media = link ? shownInPlace(link, what) : null
      await finishFollow(card, doc, link ? `Ready in ${name}: ${what}` : `${what}: ${result.reason}`, link, media).catch(() => {})
    }
  }

  // What was made, as a media note the slate shows in place (the engine's parseMediaUrl: a gamma's
  // own address, never its generation page), or null when it is only a link.
  function shownInPlace(link, title) {
    const media = parseMediaUrl(link)
    if (!media) return null
    const words = writtenText(title || '', 300)
    return { url: media.url, ...(words && { title: words }) }
  }

  async function finishFollow(card, doc, text, link, media = null) {
    const fresh = await connections.findOne({ _id: doc._id })
    const found = fresh ? await Promise.resolve(access.forUser?.(fresh.shareId, fresh.ownerId)).catch(() => null) : null
    if (found?.slate) await retextCard(card, fresh, found.slate)
    await landAndKeep(card, doc, text, link, media)
  }

  // Where a finished change's result lands on the slate: ONE function. A made thing shown in place (media:
  // a finished gamma, feat/gamma-embed) lands as that note; otherwise one linked note from the agent near
  // its card (placeNote). A place entry's result is the same note; the app offers "Add as step".
  // -> the id of the note it landed as (or null), which the card keeps (resultNodeId).
  const landResult = (card, doc, text, link, media = null) => placeNote(card, doc, text, link, media)

  // The result landed, and the card told which note it is: a person's place card has no note of its own
  // (it was shown in their popover), so "Add as step" adds this one.
  async function landAndKeep(card, doc, text, link, media = null) {
    const resultNodeId = await landResult(card, doc, text, link, media)
    if (typeof resultNodeId !== 'string' || !resultNodeId) return
    await outside.update(card._id, { resultNodeId, updatedAt: new Date(now()) })
    card.resultNodeId = resultNodeId
  }

  // One note from the agent near its card (a suggestion like any of its answers), when it may still
  // work here: the made thing itself when it is shown in place (media), else a note with its link.
  async function placeNote(card, doc, text, link, media = null) {
    const fresh = await connections.findOne({ _id: doc._id })
    if (!fresh || fresh.status === 'removed') return
    const found = await Promise.resolve(access.forUser?.(fresh.shareId, fresh.ownerId)).catch(() => null)
    if (!found?.slate || !found.canEdit) return
    const slate = found.slate
    if (await suggestions.paused?.(slate)) return
    const agent = connectorPrincipal(fresh, newId('r'))
    const busy = ((await suggestions.waiting?.(slate).catch(() => [])) || []).flatMap((action) => action.boxes || [])
    const note = media ? { key: 'made', media, text: writtenText(text, CARD_LIMITS.body) } : { key: 'made', wide: true, text: writtenText(text, CARD_LIMITS.body), ...(link && { link }) }
    const groups = [{ label: `From ${plainText(fresh.name, 32)}`, layout: 'column', notes: [note], lines: [], ...(card.nodeId && { near: 'card' }) }]
    const items = itemsFromLayout({ groups, slate, aliases: card.nodeId ? { card: card.nodeId } : {}, selection: [], serverName: fresh.name, view: null, message: `${plainText(fresh.name, 40)}: ${writtenText(text, 120)}`, busy })
    let landed = null
    for (const item of items) {
      const current = await access.reload(slate.shareId).catch(() => null)
      const answer = await applyOperations(agent, { shareId: slate.shareId, plan: item.plan, expectedRevision: current?.revision ?? slate.revision ?? 0 }, 'save').catch(() => null)
      // A note shown in place that this slate's engine refused (one that cannot show it): its link instead.
      if (media && (!answer || answer.status >= 400)) return placeNote(card, doc, text, link, null)
      const placed = Boolean(answer?.body?.suggestion?.actionId || answer?.body?.outcome === 'saved')
      if (placed && !landed) landed = item.groups.at(-1)?.created?.[0] || null
    }
    return landed
  }

  // Who may approve a card: its inviter (the same rule as asking), or anyone who may edit the slate
  // when the inviter lets them. A token only for an agent its inviter lets act without asking.
  function mayApprove(principal, card, doc, canEdit, acting) {
    if (!principal?.userId) return false
    // Money: its connection's owner alone, signed in. Never an editor or a token, whatever is set.
    if (spendsMoney(card, doc)) return principal.kind === 'person' && principal.userId === doc.ownerId
    // An integration whose answers only the asker sees (Slack): only its inviter, whatever approvers says.
    // One whose changes land in its inviter's own account (their Google Drive): only its inviter.
    if (principal.kind === 'person') return principal.userId === doc.ownerId || (approversOf(doc) === 'editors' && canEdit && !answerPolicy(doc.address).onlyOwnerSees)
    // Only a real API token: never a conversation, a teammate or an invited agent (all model-driven).
    if (isApiToken(principal)) return principal.userId === doc.ownerId && acting && !card.destructive
    return false
  }

  // Everything an approval needs, refused in plain words: the agent still here and allowed to work.
  async function approvable(principal, card) {
    const doc = await connections.findOne({ _id: card.connectionId })
    if (!doc || doc.status === 'removed') refuse(404, 'not_found', 'That agent is not on this slate any more.')
    const found = principal?.userId ? await accessOf(principal, doc.shareId) : null
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) refuse(403, 'forbidden', 'Only people who can edit this slate approve its agents\' changes.')
    const slate = found.slate
    const acting = actsWithoutAsking(doc, await integrationOf(doc), slate)
    if (!mayApprove(principal, card, doc, found.canEdit, acting))
      refuse(403, 'approver_only', spendsMoney(card, doc) ? `Only ${(await inviterSeenBy(doc, principal, slate)) || 'the person who invited it'} can approve that, signed in to Slatebox: ${whyOwner(card)}.` : principal.kind === 'person' ? `Only ${(await inviterSeenBy(doc, principal, slate)) || 'the person who invited it'} can approve ${doc.name}'s changes.` : 'Only a person approves an agent\'s changes on the slate, unless its inviter lets it act without asking.')
    if (!(await nativeOn(doc.address))) refuse(403, 'disabled', `${doc.name} is turned off on this server.`)
    const setting = await outsideAgentsOf(slate)
    if (setting === 'off') refuse(403, 'agents_off', 'This slate\'s owner turned off outside agents here.')
    if (setting === 'owner' && doc.ownerId !== slate.userId) refuse(403, 'owner_only', 'This slate\'s owner now lets only their own outside agents work here.')
    if (await suggestions.paused?.(slate)) refuse(423, 'agents_paused', `Agents are paused on this slate. Resume agents to approve ${doc.name}'s changes.`)
    if (doc.status === 'paused') refuse(409, 'tools_changed', `${doc.name}'s tools changed since you invited it. Invite it again from + Invite agent to look at them.`)
    return { doc, slate, found }
  }

  /** Approve one card from the slate (Keep on its note) or any surface: its change is made now. */
  async function approveCard(principal, card, { fromSlate = false, again = false } = {}) {
    await checkApps(principal, { slateId: card.slateId })
    await settleStale(card)
    const { doc, slate } = await approvable(principal, card)
    if (card.state === 'done') return { card, doc, slate }
    if (card.state === 'declined') refuse(409, 'declined', 'That change was declined. Ask the agent again for a new one.')
    if (card.state === 'running') refuse(409, 'card_busy', 'That change is already being made.')
    // It may already have been made: only a person who looked, asking for it once more on purpose.
    if (card.state === 'unclear' && !(again && principal.kind === 'person'))
      refuse(409, 'unclear', `${doc.name} may already have made that change. Look in ${doc.name} first; if it is not there, try it again from the agent's changes ("Try again anyway").`)
    // Its note was discarded (or expired) meanwhile: the change is not made.
    if (!fromSlate && card.actionId && suggestions.actionOf) {
      const action = await suggestions.actionOf(slate, card.actionId).catch(() => null)
      const item = action?.items?.find((i) => i.kind === 'add' && i.nodeId === card.nodeId)
      if (!item || item.state !== 'pending') {
        await outside.update(card._id, { state: 'declined', error: 'Its card left the slate.', updatedAt: new Date(now()) })
        refuse(409, 'declined', 'That change\'s card is no longer on the slate. Ask the agent again for a new one.')
      }
    }
    const by = principal.kind === 'person' ? await firstName(principal.userId).catch(() => 'Someone') : `${doc.inviterName || 'Its inviter'}'s token ${plainText(principal.tokenName || '', 40)}`.trim()
    await oneAtATime({ userId: doc.ownerId }, () => performNow(card, doc, { acted: false, by, approver: principal, slate, again }))
    return { card, doc, slate }
  }

  /** connectors.approve: make a card's change; a person's approval also keeps its note (its record). */
  async function approve(principal, { cardId, again = false }) {
    const card = await cardRow(cardId)
    // A money card is its owner's alone: to anyone else it is not there.
    if (!card || card.kind !== 'card' || (card.money && card.ownerId !== principal?.userId)) refuse(404, 'not_found', 'There is no such change waiting.')
    const { doc, slate } = await approveCard(principal, card, { again: again === true })
    let kept = false
    if (card.state === 'done' && principal.kind === 'person' && card.actionId && suggestions.keep && suggestions.actionOf) {
      const action = await suggestions.actionOf(slate, card.actionId).catch(() => null)
      const item = action?.items?.find((i) => i.kind === 'add' && i.nodeId === card.nodeId && i.state === 'pending')
      if (item) kept = Boolean(await suggestions.keep(principal, slate, card.actionId, [item.id]).catch(() => null))
    }
    return { card: shownCard(card, principal), kept, ...(card.state === 'failed' && { say: `${doc.name} couldn't do it: ${card.error}` }), ...(card.state === 'unclear' && { say: `${doc.name} may or may not have done it: ${card.error} Look in ${doc.name} before trying again.` }) }
  }

  // A card declined: nothing is changed outside; who declined is remembered.
  // An unclear card is dropped the same way (whatever happened outside stays as it is).
  async function declineRow(card, principal) {
    await settleStale(card)
    const set = { state: 'declined', decidedBy: principal?.userId ? await firstName(principal.userId).catch(() => 'Someone') : null, decidedById: principal?.userId || null, decidedAt: new Date(now()), updatedAt: new Date(now()), expiresAt: new Date(now() + CARD_LIMITS.recordDays * 86400000) }
    if (!(await moveCard(card, ['waiting', 'failed', 'unclear'], set))) return false
    if (card.money) await tellOwner(card)
    audit({ kind: 'outside_declined', userId: principal?.userId || null, cardId: card._id, connectionId: card.connectionId, tool: card.tool, ...(principal?.tokenId && { tokenId: principal.tokenId }) })
    return true
  }

  /** connectors.decline: anyone who may edit the slate declines a waiting change (its note goes too). */
  async function decline(principal, { cardId }) {
    const card = await cardRow(cardId)
    // A money card is its owner's alone: to anyone else it is not there.
    if (!card || card.kind !== 'card' || (card.money && card.ownerId !== principal?.userId)) refuse(404, 'not_found', 'There is no such change waiting.')
    const found = principal?.userId ? await accessOf(principal, card.shareId) : null
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    // Its owner may always drop a money card, even where they may only read the slate now.
    if (!found.canEdit && !(card.money && principal.kind === 'person')) refuse(403, 'forbidden', 'Only people who can edit this slate decline its agents\' changes.')
    await settleStale(card)
    if (card.state === 'done') refuse(409, 'already_done', 'That change was already made. Change it where it was made.')
    // Being made right now: it cannot be stopped, so it is not declined (and its card stays).
    if (card.state === 'running') refuse(409, 'card_busy', `That change is being made in ${card.system} right now and cannot be stopped. Its card will say how it went.`)
    if (!(await declineRow(card, principal)) && card.state !== 'declined') refuse(409, 'card_busy', 'That change was decided meanwhile.')
    if (card.actionId && suggestions.actionOf && suggestions.discardItems) {
      const action = await suggestions.actionOf(found.slate, card.actionId).catch(() => null)
      const item = action?.items?.find((i) => i.kind === 'add' && i.nodeId === card.nodeId && i.state === 'pending')
      if (item) await suggestions.discardItems(principal, found.slate, card.actionId, [item.id]).catch(() => {})
    }
    return { card: shownCard(card, principal) }
  }

  /**
   * The app's suggestions.decide asks this first (deps.suggestionGate). Keep: a card note kept on its
   * own approves its change (made now, by whoever may approve); Keep all holds cards back; a card
   * whose change failed or was refused stays waiting with its reason. Discard declines cards. Undo
   * leaves done cards (nothing outside can be undone) and says so. → null when no card is involved.
   */
  async function gate(principal, slate, { decision, actionId, itemIds }) {
    const cards = (await outside.find({ slateId: slate._id, actionId })).filter((card) => card.kind === 'card')
    if (!cards.length || !suggestions.actionOf) return null
    const action = await suggestions.actionOf(slate, actionId).catch(() => null)
    if (!action) return null
    const byNode = new Map(cards.filter((c) => c.nodeId).map((c) => [c.nodeId, c]))
    const cardOf = new Map(action.items.filter((i) => i.kind === 'add' && byNode.has(i.nodeId)).map((i) => [i.id, byNode.get(i.nodeId)]))
    if (!cardOf.size) return null
    const pending = action.items.filter((i) => i.state === 'pending').map((i) => i.id)
    const named = Array.isArray(itemIds) && itemIds.length ? itemIds : null
    if (decision === 'discard') {
      // A card whose change is being made right now stays (it cannot be stopped); every other card is declined.
      const out = []
      const held = []
      for (const id of named || pending) {
        const card = cardOf.get(id)
        if (card) await settleStale(card)
        if (card?.state === 'running') {
          held.push({ itemId: id, cardId: card._id, reason: `${card.label} is being made in ${card.system} right now and cannot be stopped. Its card will say how it went.` })
          continue
        }
        if (card?.state === 'done') {
          held.push({ itemId: id, cardId: card._id, reason: `${card.label} was already made in ${card.system}; its card stays as the record.` })
          continue
        }
        if (card) await declineRow(card, principal)
        out.push(id)
      }
      return held.length ? { itemIds: out, held } : null
    }
    if (decision === 'undo') {
      const left = []
      for (const [itemId, card] of cardOf) {
        const item = action.items.find((i) => i.id === itemId)
        if (card.state === 'done' && (item?.state === 'kept' || item?.state === 'applied'))
          left.push({ itemId, reason: `${card.label} stays done in ${card.system}: Slatebox can't undo a change made outside it.${card.result?.link ? ' Open it there to change it.' : ''}` })
      }
      return { skip: [...cardOf.keys()], left }
    }
    const out = []
    const held = []
    for (const id of named || pending) {
      const card = cardOf.get(id)
      if (card) await settleStale(card)
      if (!card || card.state === 'done') {
        out.push(id)
        continue
      }
      if (card.state === 'unclear') {
        held.push({ itemId: id, cardId: card._id, reason: card.error ? `${card.error} Look in ${card.system} before trying again.` : `It may already be in ${card.system}.` })
        continue
      }
      if (!named) {
        held.push({ itemId: id, cardId: card._id, reason: 'Approve each change outside Slatebox on its own card.' })
        continue
      }
      if (principal.kind !== 'person') {
        held.push({ itemId: id, cardId: card._id, reason: 'Only a person approves a change outside Slatebox on the slate (connectors.approve for an agent that acts without asking).' })
        continue
      }
      try {
        await approveCard(principal, card, { fromSlate: true })
        if (card.state === 'done') out.push(id)
        else held.push({ itemId: id, cardId: card._id, reason: card.error || 'It could not be done.' })
      } catch (error) {
        if (!(error instanceof ConnectorRefused)) throw error
        held.push({ itemId: id, cardId: card._id, reason: error.message })
      }
    }
    return { itemIds: out, held }
  }

  // An act-without-asking choice, kept in the agent's activity for everyone on the slate.
  async function recordSetting(principal, doc, text) {
    await outside.insert({ _id: newId('o'), kind: 'setting', slateId: doc.slateId, shareId: doc.shareId, connectionId: doc._id, agentId: doc.agentId || null, ownerId: doc.ownerId, text: writtenText(text, 200), by: await firstName(principal.userId).catch(() => 'Someone'), createdAt: new Date(now()), expiresAt: new Date(now() + 90 * 86400000) })
  }

  /**
   * On one slate: whether this agent acts without asking (on, off, or its integration's choice) and
   * who approves its cards.
   *   - Acting without asking runs changes as its inviter's account, so only its inviter turns it on.
   *     The slate's owner may turn it off, and that holds: its inviter cannot turn it back on here
   *     until the owner sets it back to the integration's choice (on a slate its inviter does not
   *     own, the integration's choice is off: actsWithoutAsking).
   *   - Its inviter or the slate's owner may let the slate's editors approve its cards, or narrow
   *     that back to its inviter.
   * Audited, and shown in its activity.
   */
  async function setActing(principal, { connectionId, actWithoutAsking, approvers, sees }) {
    if (!principal?.userId || principal.kind !== 'person') refuse(403, 'person_required', 'Only a signed-in person changes how an agent acts.')
    const doc = typeof connectionId === 'string' ? await connections.findOne({ _id: connectionId }) : null
    if (!doc || doc.status === 'removed') refuse(404, 'not_found', 'That agent is not on this slate any more.')
    const found = await accessOf(principal, doc.shareId)
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    const inviter = doc.ownerId === principal.userId
    const owner = found.slate.userId === principal.userId
    const who = inviter ? '' : (await inviterSeenBy(doc, principal, found.slate)) || 'the person who invited it'
    if (!inviter && !owner) refuse(403, 'inviter_only', `Only ${who} or this slate's owner can change how ${doc.name} acts.`)
    const integration = await integrationOf(doc)
    const set = {}
    if (actWithoutAsking !== undefined) {
      if (!['on', 'off', 'inherit'].includes(actWithoutAsking)) refuse(400, 'invalid_request', 'Choose on, off or inherit.')
      if (actWithoutAsking === 'on' && alwaysAsks(doc)) refuse(403, 'always_asks', `${doc.name} always asks first: each change waits on a card you approve.`)
      const ownersSlate = found.slate.userId === doc.ownerId
      const wider = actWithoutAsking === 'on' || (actWithoutAsking === 'inherit' && ownersSlate && integration?.actWithoutAsking === true)
      if (actWithoutAsking === 'on' && !inviter) refuse(403, 'inviter_only', `Only ${who} can let ${doc.name} act without asking.`)
      if (wider && !inviter && !owner) refuse(403, 'inviter_only', `Only ${who} can let ${doc.name} act without asking.`)
      // The slate owner's "off" holds against its inviter until the owner lifts it.
      if (wider && doc.actingLockedBy && !owner) refuse(403, 'owner_locked', `This slate's owner turned off acting without asking for ${doc.name} here. Only they can lift that.`)
      set.acting = actWithoutAsking === 'inherit' ? null : actWithoutAsking
      if (owner && !inviter) set.actingLockedBy = actWithoutAsking === 'off' ? principal.userId : null
      else if (owner) set.actingLockedBy = null
    }
    if (approvers !== undefined) {
      if (!APPROVERS.includes(approvers)) refuse(400, 'invalid_request', 'Choose inviter or editors.')
      if (approvers === 'editors' && ownAccountWrites(doc.address))
        refuse(409, 'inviter_approves', `Only ${who || doc.inviterName || 'the person who invited it'} approves ${doc.name}'s changes: they land in their own account.`)
      set.approvers = approvers
    }
    // What it may see here (the walkthrough's choice, changed later): its inviter's alone, since what
    // leaves Slatebox goes out under their sign-in.
    if (sees !== undefined) {
      if (!CONTEXT_LEVELS.includes(sees)) refuse(400, 'invalid_request', 'Choose request, selection or slate.')
      if (!inviter) refuse(403, 'inviter_only', `Only ${who} can choose what ${doc.name} sees.`)
      set.contextLevel = sees
    }
    if (!Object.keys(set).length) refuse(400, 'invalid_request', 'Send actWithoutAsking, approvers or sees.')
    await connections.update(doc._id, { ...set, updatedAt: new Date(now()) })
    Object.assign(doc, set)
    if (set.contextLevel !== undefined) {
      audit({ kind: 'context_level', userId: principal.userId, connectionId: doc._id, contextLevel: set.contextLevel })
      await recordSetting(principal, doc, set.contextLevel === 'slate' ? `${doc.name} sees what ${doc.inviterName || 'its inviter'} types and every note on this slate.` : set.contextLevel === 'selection' ? `${doc.name} sees what ${doc.inviterName || 'its inviter'} types and the notes they select.` : `${doc.name} sees only what ${doc.inviterName || 'its inviter'} types.`)
      if (actWithoutAsking === undefined && approvers === undefined) return { connectionId: doc._id, sees: doc.contextLevel, ...actingOf(doc, integration, found.slate) }
    }
    const acting = actsWithoutAsking(doc, integration, found.slate)
    audit({ kind: 'act_without_asking', userId: principal.userId, connectionId: doc._id, acting: doc.acting ?? 'inherit', approvers: doc.approvers || 'inviter', byOwner: !inviter, ...(doc.actingLockedBy && { lockedByOwner: true }) })
    if (set.acting !== undefined) await recordSetting(principal, doc, acting ? `${doc.name} acts without asking here: its changes are made at once (${stillWait()} still wait).` : `${doc.name} asks first here: each change waits on a card.${set.actingLockedBy ? ' Set by this slate\'s owner.' : ''}`)
    if (set.approvers !== undefined) await recordSetting(principal, doc, set.approvers === 'editors' ? `Anyone who can edit may approve ${doc.name}'s changes here.` : `Only ${doc.inviterName || 'its inviter'} approves ${doc.name}'s changes here.`)
    return { connectionId: doc._id, ...(sees !== undefined && { sees: doc.contextLevel }), ...actingOf(doc, integration, found.slate) }
  }

  const actingOf = (doc, integration, slate) => ({
    actWithoutAsking: actsWithoutAsking(doc, integration, slate),
    acting: doc.acting === 'on' || doc.acting === 'off' ? doc.acting : 'inherit',
    approvers: approversOf(doc),
    lockedByOwner: Boolean(doc.actingLockedBy),
  })

  /** On the Integrations page: whether this integration acts without asking on every slate (unless a slate says otherwise). */
  async function integrationSetActing(principal, { integrationId, actWithoutAsking }) {
    if (!principal?.userId || principal.kind !== 'person') refuse(403, 'person_required', 'Only a signed-in person changes how an agent acts.')
    const doc = await ownIntegration(principal, integrationId)
    if (typeof actWithoutAsking !== 'boolean') refuse(400, 'invalid_request', 'Send actWithoutAsking true or false.')
    if (actWithoutAsking && alwaysAsks(doc)) refuse(403, 'always_asks', `${doc.name} always asks first: each change waits on a card you approve.`)
    await integrations.update(doc._id, { actWithoutAsking, updatedAt: new Date(now()) })
    doc.actWithoutAsking = actWithoutAsking
    audit({ kind: 'integration_act_without_asking', userId: principal.userId, integrationId: doc._id, actWithoutAsking })
    // It reaches only the slates its inviter owns (on anyone else's, acting without asking is set there, by name).
    for (const agent of await agentsOf(doc)) {
      if (agent.acting === 'on' || agent.acting === 'off') continue
      const found = await access.forUser(agent.shareId, principal.userId).catch(() => null)
      if (!found?.slate || found.slate.userId !== doc.ownerId) continue
      await recordSetting(principal, agent, actWithoutAsking ? `${agent.name} acts without asking (set for the integration): its changes are made at once (${stillWait()} still wait).` : `${agent.name} asks first (set for the integration): each change waits on a card.`)
    }
    return publicIntegration(doc, { cards: await gallery() })
  }

  // An agent's activity as someone outside the slate's team reads it: what changed, not who changed it (the row has only a
  // name), and its inviter by the name they gave themselves. A row whose agent is not known any more is left out.
  async function settingsSeen(rows, slate, nameOf) {
    if (!nameOf || !rows.length) return rows
    const byId = new Map((await connections.find({ slateId: slate._id })).map((doc) => [doc._id, doc]))
    return Promise.all(rows.filter((row) => byId.has(row.connectionId)).map(async (row) => {
      const doc = byId.get(row.connectionId)
      const name = await inviterFor(doc, nameOf)
      const words = doc.inviterName && doc.inviterName !== name ? SETTING_WORDS.reduce((text, [before, after]) => text.replace(before + doc.inviterName + after, before + (name || 'its inviter') + after), row.text) : row.text
      return { ...row, by: 'Someone', text: words }
    }))
  }

  /** connectors.outsideActions: a slate's action cards (newest first) and the act-without-asking changes, for anyone who can read it. */
  async function outsideList(principal, { shareId, connectionId }) {
    const { slate } = await requireReader(principal, shareId)
    const nameOf = await namesFor(slate, principal.userId)
    const rows = (await outside.find({ slateId: slate._id })).filter((row) => !connectionId || row.connectionId === connectionId)
    for (const row of rows) if (row.kind === 'card') await settleStale(row)
    rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    const docs = await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })
    const agents = []
    for (const doc of docs) agents.push({ connectionId: doc._id, agentId: doc.agentId || null, name: doc.name, actWithoutAsking: actsWithoutAsking(doc, await integrationOf(doc), slate), approvers: approversOf(doc), lockedByOwner: Boolean(doc.actingLockedBy), mine: doc.ownerId === principal.userId })
    const seen = rows.filter((row) => row.kind === 'card' && shownCard(row, principal))
    // Those still to decide first, however old: a private card is nowhere else, so none is ever cut off by newer ones that are done.
    const cards = asksBeforeSpending() ? openFirst(seen, 50) : seen.slice(0, 50)
    const settings = await settingsSeen(rows.filter((row) => row.kind === 'setting').slice(0, 50), slate, nameOf)
    return {
      cards: await Promise.all(cards.map(async (row) => shownCard(nameOf && row.decidedBy ? { ...row, decidedBy: await decidedBySeen(row, nameOf) } : row, principal))),
      activity: settings.map((row) => ({ connectionId: row.connectionId, agentId: row.agentId, text: row.text, by: row.by, at: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt })),
      agents,
    }
  }

  // Its waiting cards go with an agent that leaves a slate. → how many were being made right then
  // (those cannot be stopped: they finish, and their cards say how it went).
  async function declineWaiting(doc, principal) {
    let running = 0
    for (const card of await outside.find({ connectionId: doc._id })) {
      if (card.kind !== 'card') continue
      await declineRow(card, principal)
      if (card.state === 'running') running++
    }
    return running
  }

  // ---------- signing in ----------

  /** A popup sign-in for this person and server. → { flowId, authHost } (the signed-in page claims it at the start route) */
  async function startSignIn(principal, input) {
    return oneAtATime(principal, () => startSignInNow(principal, input))
  }

  async function startSignInNow(principal, { shareId, address: raw, clientId = null }) {
    await requirePerson(principal, shareId)
    const { address, host } = checkAddress(raw)
    await checkPolicy(principal, address)
    if (!vault?.available?.() || !signIn || !probe) refuse(422, 'vault_off', 'Agents that need sign-in are not available on this server.')
    let challenge = null
    try {
      challenge = (await probe(address, fetch)).challenge || null
    } catch (error) {
      throw fromProblem(error)
    }
    let started
    try {
      started = await signIn.start({ userId: principal.userId, address, challenge, clientId })
    } catch (error) {
      throw fromSignIn(error)
    }
    audit({ kind: 'sign_in_start', userId: principal.userId, host })
    return started
  }

  /** Whether a popup sign-in finished (only the person who started it may ask). */
  async function signInStatus(principal, { flowId }) {
    if (!principal?.userId) refuse(401, 'sign_in', 'Save your account to invite agents.')
    return signIn ? signIn.status({ userId: principal.userId, flowId }) : { status: 'unknown', message: 'Start the sign-in again.' }
  }

  /** A pasted key or token, for servers that take one: checked against the server, then sealed. */
  async function useKey(principal, input) {
    return oneAtATime(principal, () => useKeyNow(principal, input))
  }

  async function useKeyNow(principal, { shareId, address: raw, key }) {
    await requirePerson(principal, shareId)
    const { address, host } = checkAddress(raw)
    await checkPolicy(principal, address)
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Agents that need sign-in are not available on this server.')
    const value = typeof key === 'string' ? key.trim().replace(/^Bearer\s+/i, '') : ''
    if (!KEY_PATTERN.test(value)) refuse(400, 'bad_key', 'That doesn\'t look like a key or token. Paste it again.')
    // what a person's browser may have filled in is never sent to that server (an agent's call has no browser)
    const own = principal.kind === 'person' ? await ownSignInProblem(principal.userId, [{ value: key, label: 'key' }, { value, label: 'key' }]) : null
    if (own) refuse(400, 'bad_key', own)
    try {
      await session.discover(address, fetch, { token: value })
    } catch (error) {
      const problem = fromProblem(error)
      if (['needs_sign_in', 'needs_more_access'].includes(problem?.code)) refuse(422, 'key_refused', `That key didn't work for ${host}.`)
      throw problem
    }
    await vault.save({ userId: principal.userId, address, resource: address, issuer: 'key', kind: 'key', tokens: { accessToken: value } })
    audit({ kind: 'sign_in_key', userId: principal.userId, host })
    return { ok: true, host }
  }

  /**
   * Housekeeping (hourly): a connection the person made stays until they disconnect, its grant fails,
   * or a documented retention rule ends it. Forgotten (and revoked) after a day: only true orphans, a
   * sign-in begun and never finished (signed in, never connected as an integration) or tokens with no
   * account record. credentialRows() -> [{ ownerId, address, createdAt }], or an async iterable of them (a page at a
   * time: paged-rows.mjs pagedById), so the sweep never needs every credential in memory at once.
   */
  // hasAccount(row): the person's own account record for a sign-in with no integration row (Linear,
  // Miro, Vanta, a compliance tool: credential-accounts.mjs) → true (keep), false, or null (a kind it
  // does not know: keep). inUse(row): whether something else still uses the sign-in (a recipe running
  // for its owner, credential-users.mjs). A lookup that fails keeps the sign-in (never revoke on doubt).
  // onRemoved(row): told of each sign-in the sweep forgot.
  async function sweep(credentialRows, { inUse = async () => false, hasAccount = async () => false, onRemoved = () => {} } = {}) {
    let removed = 0
    for await (const row of await credentialRows()) {
      // A day to finish connecting (a missing or unreadable date counts as not yet a day).
      if (!(now() - new Date(row.createdAt).getTime() > AGENT_LIMITS.orphanHours * 3600000)) continue
      if (await integrations.findOne({ ownerId: row.ownerId, address: row.address })) continue
      const owned = await Promise.resolve().then(() => hasAccount(row)).catch(() => null)
      if (owned !== false) continue
      if (await inUse(row)) continue
      const shared = await Promise.resolve().then(() => sharedGrant(row)).catch(() => true)
      await vault.remove(row.ownerId, row.address, { revoke: !shared }).catch(() => {})
      removed++
      try {
        onRemoved(row)
      } catch {}
    }
    return { removed }
  }

  // ---------- integrations: connect once, invite anywhere ----------

  async function ownIntegration(principal, integrationId) {
    const doc = typeof integrationId === 'string' ? await integrations.findOne({ _id: integrationId }) : null
    // Someone else's integration is "not found": its existence is not theirs to learn.
    if (!doc || doc.ownerId !== principal?.userId) refuse(404, 'not_found', 'That integration is not connected any more.')
    return doc
  }

  /** The Integrations page: each of this person's integrations, the slates it is on, and whether they may connect. */
  async function integrationsList(principal) {
    await requirePerson(principal)
    const cards = await gallery()
    const rows = await integrations.find({ ownerId: principal.userId })
    const out = []
    for (const doc of rows) {
      const agents = await agentsOf(doc)
      const slates = await slateList([...new Set(agents.map((a) => a.slateId))], principal.userId).catch(() => [])
      out.push(publicIntegration(doc, { slates, cards }))
    }
    out.sort((a, b) => String(a.name).localeCompare(String(b.name)))
    return { integrations: out, rules: [...RULES] }
  }

  /**
   * Connect an MCP server once, from the Integrations page (no slate): after discovery (and its
   * sign-in), the person consents to its tools by their hashes. Connecting one already connected is
   * consenting again: every slate it is on resumes with that consent.
   */
  async function integrationConnect(principal, input) {
    return oneAtATime(principal, () => integrationConnectNow(principal, input))
  }

  async function integrationConnectNow(principal, { address: raw, name: rawName, tools: chosen = [], rule = null, replaces = null }) {
    await requirePerson(principal)
    const { address, host } = checkAddress(raw)
    await checkPolicy(principal, address)
    const name = slateName(rawName, sanitizeName)
    if (!name) refuse(400, 'bad_name', 'Choose another name. Names can\'t say Slatebox, admin, support or a person\'s name.')
    if (rule !== null && !RULES.includes(rule)) refuse(400, 'invalid_request', 'Choose when it joins: when you invite it, or on every slate you own.')
    if (replaces) return replaceAddress(principal, { replaces, address, host, name, chosen, rule })
    const reached = await discoverAs(principal.userId, address)
    if (reached.needsSignIn) refuse(401, 'needs_sign_in', `Sign in to ${host} first.`)
    const stored = consented(principal, name, await toolsFrom(address, reached.found.tools), chosen)
    const auth = reached.token ? await vault.describe(principal.userId, address) : null
    const existing = await integrations.findOne({ ownerId: principal.userId, address })
    const doc = await ensureIntegration(principal.userId, { address, host, name, tools: stored, auth: auth ? { kind: auth.kind, issuer: auth.issuer } : null, galleryId: cardFor(address, await gallery())?.id || null, serverName: plainText(reached.found.serverInfo?.name || '', 60) })
    const set = { ...(existing && { name }), ...(rule && { rule }) }
    if (Object.keys(set).length) {
      await integrations.update(doc._id, set)
      Object.assign(doc, set)
    }
    if (existing) await resumeEverywhere(doc, stored)
    audit({ kind: existing ? 'integration_reconsent' : 'integration_connected', userId: principal.userId, host, integrationId: doc._id })
    return publicIntegration(doc, { cards: await gallery() })
  }

  /**
   * "Let it make changes too" for an agent connected at its card's read-only address: the person
   * signed in at the card's own address and consented to its tools there (hashes they saw), and the
   * integration moves to it in place. Its name, color, rule and slates stay; each slate's copy moves
   * with it (a tool turned off on one slate stays off there); the read-only sign-in is removed.
   */
  async function replaceAddress(principal, { replaces, address, host, name, chosen, rule }) {
    const old = await ownIntegration(principal, replaces)
    const cards = await gallery()
    if ((old.kind || 'mcp') !== 'mcp' || canonicalAddress(writesAddress(old.address, cards)) !== address)
      refuse(400, 'invalid_request', `That is not where ${old.name} makes changes.`)
    if (await integrations.findOne({ ownerId: principal.userId, address }))
      refuse(409, 'already_connected', `You already connected ${host} as another integration. Disconnect one of them first.`)
    const reached = await discoverAs(principal.userId, address)
    if (reached.needsSignIn) refuse(401, 'needs_sign_in', `Sign in to ${host} first.`)
    const stored = consented(principal, name, await toolsFrom(address, reached.found.tools), chosen)
    const described = reached.token ? await vault.describe(principal.userId, address) : null
    const auth = described ? { kind: described.kind, issuer: described.issuer } : null
    // The slates it is on, found by its old address before it moves.
    const agents = await agentsOf(old)
    const allowedBefore = new Set((old.tools || []).filter((tool) => tool.policy === 'allow').map((tool) => tool.name))
    const set = {
      address, host, name, tools: stored, auth, scopes: described?.scopes || [], status: 'active', changed: null,
      galleryId: cardFor(address, cards)?.id || old.galleryId || null, serverName: plainText(reached.found.serverInfo?.name || '', 60),
      ...(rule && { rule }), movedFrom: old.address, updatedAt: new Date(now()),
    }
    await integrations.update(old._id, set)
    const doc = Object.assign(old, set)
    // On each slate: a tool the person turned off there (while the integration allowed it) stays off.
    const turnOn = new Set(stored.filter((tool) => !allowedBefore.has(tool.name)).map((tool) => tool.name))
    await resumeEverywhere(doc, stored, { turnOn, agents, move: { address, host, auth } })
    const signedOut = vault ? (await vault.remove(principal.userId, set.movedFrom).catch(() => ({ removed: false }))).removed : false
    audit({ kind: 'integration_moved', userId: principal.userId, host, integrationId: doc._id, from: set.movedFrom, slates: agents.length, signedOut })
    return publicIntegration(doc, { cards })
  }

  /**
   * "Let it make changes too": turns on the changes its server offers that the person's consent has
   * off (an integration connected before agents read and write kept them off). Destructive ones stay
   * off. Only what the person consented to before, at the same hashes: a tool that changed since asks
   * for Review tools first. Every slate it is on follows.
   */
  async function integrationAllowChanges(principal, { integrationId }) {
    return oneAtATime(principal, async () => {
      const doc = await ownIntegration(principal, integrationId)
      if ((doc.kind || 'mcp') !== 'mcp') refuse(400, 'invalid_request', `${doc.name} has fixed tools.`)
      const cards = await gallery()
      if (writesAddress(doc.address, cards)) refuse(409, 'sign_in_at_full_address', `${doc.name} makes changes at its full address. Sign in there once more to let it.`, { address: writesAddress(doc.address, cards) })
      const reached = await discoverAs(principal.userId, doc.address)
      if (reached.needsSignIn) refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in again first.`)
      const listed = new Map((await toolsFrom(doc.address, reached.found.tools)).map((tool) => [tool.name, tool]))
      if ((doc.tools || []).some((tool) => listed.has(tool.name) && listed.get(tool.name).hash !== tool.hash))
        refuse(409, 'tools_changed', `${doc.name}'s tools changed since you allowed them. Review its tools first.`)
      const off = (doc.tools || []).filter((tool) => tool.policy === 'off' && listed.get(tool.name)?.group === 'change' && !listed.get(tool.name)?.destructive)
      // One that can spend money is turned on by name, under Review tools, never with the rest.
      const turnOn = new Set(off.filter((tool) => !listed.get(tool.name).money).map((tool) => tool.name))
      if (!turnOn.size) refuse(400, 'nothing_to_turn_on', off.length ? `What is off for ${doc.name} can spend or move money. Turn on the ones you want under Review tools.` : `${doc.name} has no changes to turn on. Its server may offer only lookups.`)
      const tools = doc.tools.map((tool) => (turnOn.has(tool.name) ? { ...tool, policy: 'allow' } : tool))
      await integrations.update(doc._id, { tools, updatedAt: new Date(now()) })
      doc.tools = tools
      await resumeEverywhere(doc, tools, { turnOn })
      audit({ kind: 'integration_allow_changes', userId: principal.userId, host: doc.host, integrationId: doc._id, turnedOn: [...turnOn] })
      return { ...publicIntegration(doc, { cards }), turnedOn: [...turnOn] }
    })
  }

  /** Review an integration's tools as its server lists them now: what changed since consent. */
  async function integrationReview(principal, { integrationId }) {
    return oneAtATime(principal, async () => {
      const doc = await ownIntegration(principal, integrationId)
      if (doc.kind !== 'mcp') refuse(400, 'invalid_request', `${doc.name} has fixed tools: there is nothing to review.`)
      const reached = await discoverAs(principal.userId, doc.address)
      if (reached.needsSignIn) {
        if (doc.status !== 'needs_sign_in') await integrations.update(doc._id, { status: 'needs_sign_in', updatedAt: new Date(now()) })
        return { integrationId: doc._id, address: doc.address, host: doc.host, needsSignIn: true, tools: [], changed: [] }
      }
      const listed = await toolsFrom(doc.address, reached.found.tools)
      const { changed } = reconcile(doc.tools, listed)
      const policyOf = new Map((doc.tools || []).map((tool) => [tool.name, tool]))
      return {
        integrationId: doc._id,
        address: doc.address,
        host: doc.host,
        name: doc.name,
        tools: listed.map((tool) => {
          const { name, hash } = tool
          const before = policyOf.get(name)
          // One allowed before Slatebox knew it can spend money is off until the person turns it on here.
          const stale = tool.money && before && !before.money && !tool.startsOn
          return { ...shownTool(tool), policy: before && before.hash === hash && !stale ? before.policy : defaultPolicy(tool), ...(!before && { added: true }), ...(before && before.hash !== hash && { changed: true }) }
        }),
        changed: changed.map((c) => c.name),
        summary: capabilitySummary(listed),
      }
    })
  }

  /** Its standing rule: 'ask' (you invite it) or 'my_slates' (it joins every slate you own). */
  async function integrationSetRule(principal, { integrationId, rule }) {
    const doc = await ownIntegration(principal, integrationId)
    if (!RULES.includes(rule)) refuse(400, 'invalid_request', 'Choose when it joins: when you invite it, or on every slate you own.')
    await integrations.update(doc._id, { rule, updatedAt: new Date(now()) })
    doc.rule = rule
    audit({ kind: 'integration_rule', userId: principal.userId, integrationId: doc._id, rule })
    return publicIntegration(doc, { cards: await gallery() })
  }

  /**
   * Disconnect: removed from every slate (waiting suggestions discarded; kept work stays), the
   * sign-in revoked and forgotten. It always succeeds for the owner once the integration is theirs:
   * a step that only tidies up (the agent's ghosts, its presence, telling its server to end the
   * sign-in, what a native integration kept) is recorded when it fails and never keeps the
   * integration connected here. An integration no longer in the gallery disconnects the same way.
   */
  async function integrationDisconnect(principal, { integrationId }) {
    const doc = await ownIntegration(principal, integrationId)
    const failed = []
    // A tidy-up step: a throw (sync or async) or a missing promise is recorded, never raised.
    const tidy = async (step, fn) => {
      try {
        return await fn()
      } catch (error) {
        failed.push(step)
        audit({ kind: 'integration_disconnect_step_failed', userId: principal.userId, integrationId: doc._id, step, error: String(error?.message || error).slice(0, 200) })
        return undefined
      }
    }
    let removedFrom = 0
    let running = 0
    for (const agent of await agentsOf(doc)) {
      await connections.update(agent._id, { status: 'removed', removedBy: 'disconnect', updatedAt: new Date(now()) })
      removedFrom++
      const found = await tidy('slate', () => access.forUser(agent.shareId, principal.userId))
      if (found?.slate) {
        const agentId = agent.agentId || (await tidy('agent', () => suggestions.agentIdOf(connectorPrincipal(agent, 'remove:' + agent._id), found.slate)))
        if (agentId) await tidy('suggestions', () => suggestions.withdraw(principal, found.slate, agentId))
      }
      running += (await tidy('cards', () => declineWaiting(agent, principal))) || 0
      await tidy('presence', () => presence.end('hello:' + agent._id, 'done'))
    }
    let signedOut = false
    let note = null
    if (vault) {
      const shared = await Promise.resolve().then(() => sharedGrant(doc)).catch(() => true)
      const out = await tidy('sign_in', () => vault.remove(doc.ownerId, doc.address, { revoke: !shared }))
      signedOut = Boolean(out?.removed)
      // Forgotten here either way; its server may still list Slatebox as allowed until revoked there.
      if (doc.auth && (!out || out.revokeFailed))
        note = `${doc.host} did not confirm that Slatebox's access ended. Slatebox forgot ${doc.name} here; you can also remove Slatebox's access in your ${doc.host} account settings.`
    }
    await tidy('forget', () => forget(doc))
    await integrations.remove(doc._id)
    audit({ kind: 'integration_disconnect', userId: principal.userId, host: doc.host, integrationId: doc._id, removedFrom, signedOut, ...(running && { running }), ...(failed.length && { failed }) })
    const say = running
      ? `${running === 1 ? 'One change was' : `${running} changes were`} already being made in ${doc.name} and could not be stopped: ${running === 1 ? 'its card says' : 'their cards say'} how it went.`
      : null
    return { ok: true, integrationId: doc._id, name: doc.name, removedFrom, signedOut, ...(running && { running, say }), ...(note && { note }) }
  }

  /**
   * The person's account is being removed (users.delete, an admin
   * removing a member): every integration they connected is disconnected as Disconnect does (off
   * every slate, waiting suggestions withdrawn, waiting cards declined, the sign-in revoked at its
   * server and forgotten), then every other sign-in they still hold (one they never connected) is
   * revoked and forgotten, and their agents' rows and action cards on any slate are removed.
   * Only their own: a teammate's integration, sign-in or agent on the same slates stays, and so does
   * a card a teammate's agent made at this person's request (it is the teammate's).
   * Best effort per step: nothing here throws, and a step that fails is recorded (never a token);
   * the caller removes the rows that are left whatever happened (server/integrations).
   * credentialRows(userId) -> [{ ownerId, address }]; natives(userId): what a native integration
   * kept about the person beyond their own rows (Slack: the workspaces they installed stop naming them)
   */
  async function forgetPerson(userId, { credentialRows = async () => [], natives = async () => {} } = {}) {
    const out = { disconnected: 0, signIns: 0, agents: 0, cards: 0, failed: [] }
    if (typeof userId !== 'string' || !userId) return out
    const principal = { kind: 'person', userId }
    const step = async (name, fn) => {
      try {
        return await fn()
      } catch (error) {
        out.failed.push(name)
        audit({ kind: 'account_integrations_step_failed', userId, step: name, error: String(error?.message || error).slice(0, 200) })
        return undefined
      }
    }
    for (const doc of (await step('list', () => integrations.find({ ownerId: userId }))) || []) {
      if (doc.ownerId !== userId) continue
      const gone = await step('disconnect', () => integrationDisconnect(principal, { integrationId: doc._id }))
      if (gone?.ok) out.disconnected++
      else await step('integration', () => integrations.remove(doc._id))
    }
    if (vault) {
      for (const row of (await step('sign_ins', () => credentialRows(userId))) || []) {
        if (row?.ownerId !== userId || typeof row.address !== 'string') continue
        if ((await step('sign_in', () => vault.remove(userId, row.address)))?.removed) out.signIns++
      }
    }
    if (connections.remove) {
      for (const doc of (await step('agents', () => connections.find({ ownerId: userId }))) || []) {
        if (doc.ownerId !== userId) continue
        // An agent still on a slate with no integration (from before integrations): taken off as
        // Remove does, its waiting suggestions withdrawn.
        if (doc.status !== 'removed') await step('agent_off', () => disconnect(principal, { connectionId: doc._id }))
        await step('agent', () => connections.remove(doc._id))
        out.agents++
      }
    }
    if (outside.remove) {
      for (const card of (await step('cards', () => outside.find({ ownerId: userId }))) || []) {
        if (card.ownerId !== userId) continue
        await step('card', () => outside.remove(card._id))
        out.cards++
      }
    }
    await step('natives', () => natives(userId))
    audit({ kind: 'account_integrations_removed', userId, disconnected: out.disconnected, signIns: out.signIns, agents: out.agents, cards: out.cards, ...(out.failed.length && { failed: out.failed }) })
    return out
  }

  // Puts an integration on a slate as a named agent: no sign-in and no consent again (the
  // integration's carry over). The slate's limits and its owner's choice still apply.
  async function placeOnSlate(principal, slate, integration, { by, contextLevel = null, name: rawName = null, view = null }) {
    if (!(await nativeOn(integration.address))) refuse(403, 'disabled', `${integration.name} is turned off on this server.`)
    if (integration.status === 'paused') refuse(409, 'tools_changed', `${integration.name}'s tools changed. Review them on the Integrations page first.`)
    if (integration.status === 'needs_sign_in') refuse(401, 'needs_sign_in', `${integration.name} needs you to sign in again on the Integrations page.`)
    const level = contextLevel || integration.defaultContextLevel || 'request'
    if (!CONTEXT_LEVELS.includes(level)) refuse(400, 'invalid_request', 'Choose what the agent may see.')
    const name = slateName(rawName || integration.name, sanitizeName)
    if (!name) refuse(400, 'bad_name', 'Choose another name. Names can\'t say Slatebox, admin, support or a person\'s name.')
    const live = await connections.find({ slateId: slate._id, status: { $ne: 'removed' } })
    const already = live.find((doc) => doc.ownerId === principal.userId && (doc.integrationId === integration._id || canonicalAddress(doc.address) === integration.address))
    if (already) refuse(409, 'already_here', `${already.name} is already on this slate.`, { connectionId: already._id, agentId: already.agentId || null, name: already.name })
    if (live.length >= AGENT_LIMITS.perSlate) refuse(429, 'agent_limit', `A slate can have ${AGENT_LIMITS.perSlate} invited agents. Remove one first.`)
    if (live.filter((doc) => doc.ownerId === principal.userId).length >= AGENT_LIMITS.perOwnerPerSlate)
      refuse(429, 'agent_limit', `You can invite ${AGENT_LIMITS.perOwnerPerSlate} agents onto one slate. Remove one first.`)
    if (live.some((doc) => sameAgentName(doc.name, name))) refuse(409, 'name_taken', `An agent on this slate is already called ${name}. Choose another name.`)
    const doc = {
      // A rule's copy has one id per slate and integration, so two pages applying rules at once make one.
      _id: by === 'rule' ? 'c' + createHash('sha256').update(`${slate._id}\n${integration._id}\nrule`).digest('hex').slice(0, 20) : newId('c'),
      ownerId: principal.userId,
      inviterName: await firstName(principal.userId),
      slateId: slate._id,
      shareId: slate.shareId,
      name,
      address: integration.address,
      host: integration.host,
      galleryId: integration.galleryId || null,
      serverName: integration.serverName || '',
      tools: integration.tools,
      contextLevel: level,
      mode: 'suggest',
      auth: integration.auth || null,
      colorIndex: integration.colorIndex ?? 1,
      integrationId: integration._id,
      joinedBy: by,
      agentId: null,
      status: 'active',
      createdAt: new Date(now()),
      updatedAt: new Date(now()),
    }
    const hello = connectorPrincipal(doc, 'hello:' + doc._id)
    doc.agentId = await suggestions.agentIdOf(hello, slate)
    try {
      await connections.insert(doc)
    } catch (error) {
      if (error?.code === 11000) refuse(409, 'already_here', `${name} is already on this slate.`)
      throw error
    }
    audit({ kind: by === 'rule' ? 'integration_rule_join' : 'integration_invite', userId: principal.userId, host: doc.host, connectionId: doc._id, integrationId: integration._id })
    if (by !== 'rule') {
      const looking = viewOf(view)
      const point = looking ? { x: Math.round(looking.x + looking.width / 2), y: Math.round(looking.y + looking.height / 2) } : null
      await presence.saved(hello, slate, { targets: [], message: `Hi, I'm ${name}. Select notes and ask me.`, ...(point && { point }) }).catch(() => {})
      later(() => presence.end(hello.runId, 'done').catch(() => {}), AGENT_LIMITS.helloMs)
    }
    return doc
  }

  /** Invite one of your integrations onto a slate: no sign-in, no consent again. */
  async function integrationInvite(principal, { shareId, integrationId, contextLevel = null, name = null, view = null }) {
    const slate = await requireEditor(principal, shareId)
    await checkOutsideAgents(principal, slate)
    const integration = await ownIntegration(principal, integrationId)
    await checkPolicy(principal, integration.address)
    const doc = await placeOnSlate(principal, slate, integration, { by: 'invite', contextLevel, name, view })
    return publicConnection(doc, principal.userId, await gallery())
  }

  /**
   * The standing rules for this slate, applied by its owner's page when it opens (idempotent; a
   * publication never writes). Rules only ever bring your own integrations onto slates you own;
   * an integration removed from this slate before stays away; limits skip with the reason.
   */
  async function applyRules(principal, { shareId }) {
    const none = { joined: [], skipped: [] }
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') return none
    const found = await accessOf(principal, shareId)
    if (!found?.slate || !found.canRead) refuse(404, 'not_found', 'Slate not found or unavailable.')
    const slate = found.slate
    if (!found.canEdit || slate.userId !== principal.userId) return none
    const ruled = await integrations.find({ ownerId: principal.userId, rule: 'my_slates' })
    if (!ruled.length) return none
    const rules = ruled.filter((row) => row.status === 'active')
    if ((await outsideAgentsOf(slate)) === 'off') return { joined: [], skipped: rules.map((row) => ({ integrationId: row._id, name: row.name, code: 'agents_off', why: 'Outside agents are turned off on this slate.' })) }
    // A slate anyone with its link may view: the agent's chip would show there to everyone, so a rule
    // never brings it; its owner invites it there themselves.
    if (slate.options?.isPublic || slate.options?.isUnlisted) return { joined: [], skipped: rules.map((row) => ({ integrationId: row._id, name: row.name, code: 'public_slate', why: 'Anyone with the link can view this slate, so it joins only when you invite it.' })) }
    const here = await connections.find({ slateId: slate._id })
    const joined = []
    const skipped = []
    for (const integration of rules) {
      // On this slate already, or removed from it before (remembered): nothing to do. A removal is
      // remembered by its server too, so one from before integrations existed, or from before a
      // reconnect, still holds (a whole-integration Disconnect is not a removal from this slate).
      if (here.some((doc) => doc.integrationId === integration._id)) continue
      if (here.some((doc) => doc.ownerId === principal.userId && canonicalAddress(doc.address) === integration.address && (doc.status !== 'removed' || doc.removedBy !== 'disconnect'))) continue
      try {
        const doc = await placeOnSlate(principal, slate, integration, { by: 'rule' })
        here.push(doc)
        joined.push({ integrationId: integration._id, connectionId: doc._id, agentId: doc.agentId, name: doc.name })
      } catch (error) {
        if (!(error instanceof ConnectorRefused)) throw error
        if (error.code === 'already_here') continue
        skipped.push({ integrationId: integration._id, name: integration.name, code: error.code, why: error.message })
      }
    }
    return { joined, skipped }
  }

  /** Who may bring outside agents onto this slate: its owner chooses (editors, only the owner, or no one). */
  async function slateSetting(principal, { shareId, outsideAgents }) {
    const found = await requireReader(principal, shareId)
    const owner = Boolean(principal.userId) && found.slate.userId === principal.userId
    if (outsideAgents !== undefined) {
      if (!owner) refuse(403, 'owner_only', 'Only this slate\'s owner can choose who brings outside agents here.')
      if (!OUTSIDE_AGENTS.includes(outsideAgents)) refuse(400, 'invalid_request', 'Choose editors, only you, or no one.')
      const row = await slateSettings.findOne({ _id: found.slate._id })
      if (row) await slateSettings.update(found.slate._id, { outsideAgents, updatedAt: new Date(now()) })
      else await slateSettings.insert({ _id: found.slate._id, outsideAgents, updatedAt: new Date(now()) })
      audit({ kind: 'slate_outside_agents', userId: principal.userId, slateId: found.slate._id, outsideAgents })
    }
    return { outsideAgents: await outsideAgentsOf(found.slate), canChange: owner }
  }

  /** A native integration connected again (Google): its agents resume on every slate with its tools. */
  /**
   * About you › "Use <tool> to personalize" (S3, 2026-11-26): a bounded, read-only look around one of
   * the person's own integrations, started by them. Its gallery card's lookAround steps run as fixed
   * calls (no planner), at most LOOK_LIMITS.calls, each with a tool they allowed that only looks
   * things up (a tool that changes anything is never called here, whatever they allowed), each answer
   * quarantined and capped. Nothing is saved and no model reads it here: the sample is outside data
   * for the profile.sources surface, which wraps it as data. → { ref, name, sample: [{ tool, text }] }
   */
  async function lookAround(principal, { ref } = {}) {
    await requirePerson(principal)
    return oneAtATime(principal, async () => {
      const cards = await gallery()
      const rows = await integrations.find({ ownerId: principal.userId })
      const doc = rows.find((row) => profileSource(row, cards)?.ref === ref) || null
      const anyStatus = doc || rows.find((row) => (row.galleryId || cardFor(row.address, cards)?.id) === ref) || null
      if (!doc && anyStatus?.status === 'needs_sign_in') refuse(401, 'needs_sign_in', `${anyStatus.name} needs you to sign in again on the Integrations page first.`)
      if (!doc) refuse(404, 'not_found', 'That tool is not connected, or Slatebox has nothing to read from it.')
      const recipe = checkAgentPlan(cardFor(doc.address, cards)?.recipe)
      const reached = await discoverAs(principal.userId, doc.address)
      if (reached.needsSignIn) {
        await integrations.update(doc._id, { status: 'needs_sign_in', updatedAt: new Date(now()) })
        refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in again on the Integrations page first.`)
      }
      const toolsChanged = () => refuse(409, 'tools_changed', `${doc.name}'s tools changed since you connected it. Look at them on the Integrations page first.`)
      const listed = normalizeTools(reached.found.tools, recipe.tools || null, doc.address)
      const { allowed, changed } = reconcile(doc.tools, listed)
      if (changed.length) toolsChanged()
      const lookups = allowed.filter((tool) => tool.group === 'lookup' && !tool.destructive && !tool.money && !isReferenceTool(tool, recipe))
      const names = new Set(lookups.map((tool) => tool.name))
      const toolOf = new Map(lookups.map((tool) => [tool.name, tool]))
      const check = (fresh) => {
        if (reconcile(doc.tools, normalizeTools(fresh, recipe.tools || null, doc.address)).changed.length) toolsChanged()
      }
      const values = {}
      const sample = []
      let calls = 0
      let chars = 0
      for (const step of recipe.lookAround.steps) {
        if (calls >= LOOK_LIMITS.calls || chars >= LOOK_LIMITS.chars) break
        const tool = stepTool(step, names)
        if (!tool) continue
        const schema = toolOf.get(tool)?.inputSchema
        const [planned] = stepCalls({ ...step, tool }, values)
        if (!planned) continue
        const args = fitArgs(schema, planned.args)
        if (checkArguments(schema, args) || destructiveArgs(args)) continue
        calls++
        let raw
        try {
          raw = await callServer(doc, { tool: toolOf.get(tool), args, check }, { token: reached.token, ownerId: doc.ownerId }, { lookup: true })
        } catch (error) {
          if (['money_waits', 'private_details', 'carries_file'].includes(error?.code)) continue
          if (error instanceof ConnectorRefused) throw error
          if (fromProblem(error)?.code === 'needs_sign_in') refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in again on the Integrations page first.`)
          continue // one call that fails leaves the others' sample
        }
        const clean = quarantine(raw, { outputSchema: toolOf.get(tool)?.outputSchema })
        if (clean.isError) continue
        if (step.extract) for (const [name, list] of Object.entries(extract(rawData(raw), step.extract, rawText(raw)))) if (list.length && values[name] === undefined) values[name] = list
        const text = clean.text.slice(0, Math.min(LOOK_LIMITS.charsPerCall, LOOK_LIMITS.chars - chars)).trim()
        if (!text) continue
        sample.push({ tool, text })
        chars += text.length
      }
      audit({ kind: 'look_around', userId: principal.userId, host: doc.host, calls, chars })
      return { ref, name: doc.name, sample }
    })
  }

  /**
   * A feature of Slatebox's own reading one of the person's own integrations, started by them
   * (Slatebox Live's "Turn a past meeting into a slate": the Zoom card). Like lookAround: the
   * person's connected integration of the card `ref`, its tools as they allowed them, and only the
   * ones that look things up (never a tool that changes anything, whatever they allowed). run gets
   * { tools: [{ name, description, inputSchema }], call(name, args) → { isError, text, data } } and
   * does at most READ_LIMITS.calls calls; each answer's text is capped (READ_LIMITS.chars) and read by
   * the caller as outside data, never as instructions. account: who the sign-in is for, where the
   * vendor's token says so (a JWT's uid and aid claims, unverified: used only to find the person
   * again when the vendor says its app was removed). Tokens never leave here.
   * writes: names of tools that make something, which the caller (a feature the person started,
   * such as a vendor's import tool) may also call, when the person allowed them
   * and none is destructive or can spend money. People only.
   * exports: names of tools that only make a copy of the person's own content for Slatebox to read
   * (a vendor's export tool: it writes the person's design as a file; nothing in their account changes),
   * callable for the person and for their own agents, when the person allowed them and none is destructive.
   * → { ref, name, account: { uid, aid } | null, result: run's answer }
   */
  async function readOwnTools(principal, { ref, run, writes = [], exports = [] } = {}) {
    await requirePerson(principal)
    // A tool that makes something runs only for the person themselves, never for an agent acting with their token.
    if (Array.isArray(writes) && writes.length && principal?.kind !== 'person') refuse(403, 'people_only', 'Only you can send this to your own integration, from Slatebox.')
    if (typeof run !== 'function') throw new TypeError('readOwnTools needs run')
    return oneAtATime(principal, async () => {
      const cards = await gallery()
      const rows = await integrations.find({ ownerId: principal.userId })
      const ofRef = rows.filter((row) => (row.galleryId || cardFor(row.address, cards)?.id) === ref)
      const doc = ofRef.find((row) => row.status === 'active') || null
      if (!doc && ofRef.some((row) => row.status === 'needs_sign_in')) refuse(401, 'needs_sign_in', `${ofRef[0].name} needs you to sign in again on the Integrations page first.`)
      if (!doc) refuse(404, 'not_connected', 'That tool is not connected. Connect it on the Integrations page first.')
      const reached = await discoverAs(principal.userId, doc.address)
      if (reached.needsSignIn) {
        await integrations.update(doc._id, { status: 'needs_sign_in', updatedAt: new Date(now()) })
        refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in again on the Integrations page first.`)
      }
      const card = cardFor(doc.address, cards)
      const listed = normalizeTools(reached.found.tools, checkAgentPlan(card?.recipe)?.tools || null, doc.address)
      const { allowed, writable, changed } = reconcile(doc.tools, listed)
      if (changed.length) refuse(409, 'tools_changed', `${doc.name}'s tools changed since you connected it. Look at them on the Integrations page first.`)
      const named = (list) => (Array.isArray(list) ? list.filter((name) => typeof name === 'string') : [])
      const asked = new Set([...named(writes), ...named(exports)])
      // Lookups, and the changes the caller names (reconcile keeps those apart: allowed holds lookups only).
      const lookups = [...allowed, ...writable.filter((tool) => asked.has(tool.name))].filter((tool) => !tool.destructive && !tool.money)
      const names = new Set(lookups.map((tool) => tool.name))
      const check = (fresh) => {
        if (reconcile(doc.tools, normalizeTools(fresh, checkAgentPlan(card?.recipe)?.tools || null, doc.address)).changed.length) refuse(409, 'tools_changed', `${doc.name}'s tools changed since you connected it. Look at them on the Integrations page first.`)
      }
      let calls = 0
      const call = async (name, args = {}) => {
        if (!names.has(name)) refuse(403, 'not_allowed', `${doc.name} does not let Slatebox use that tool.`)
        if (destructiveArgs(args)) refuse(403, 'not_allowed', `${doc.name} does not let Slatebox use that tool.`)
        calls += 1
        if (calls > READ_LIMITS.calls) refuse(429, 'busy', `That took too many calls to ${doc.name}.`)
        let raw
        try {
          raw = await callServer(doc, { tool: lookups.find((tool) => tool.name === name), args, check }, { token: reached.token, ownerId: doc.ownerId }, { lookup: !asked.has(name) })
        } catch (error) {
          if (error instanceof ConnectorRefused) throw error
          if (fromProblem(error)?.code === 'needs_sign_in') refuse(401, 'needs_sign_in', `${doc.name} needs you to sign in again on the Integrations page first.`)
          refuse(502, 'unavailable', `${doc.name} did not answer. Try again in a moment.`)
        }
        const text = (Array.isArray(raw?.content) ? raw.content : [])
          .map((block) => (block?.type === 'text' && typeof block.text === 'string' ? block.text : block?.type === 'resource' && typeof block.resource?.text === 'string' ? block.resource.text : ''))
          .filter(Boolean).join('\n').slice(0, READ_LIMITS.chars)
        return { isError: raw?.isError === true, text, data: rawData(raw) }
      }
      const result = await run({ tools: lookups.map((tool) => ({ name: tool.name, description: tool.description || '', inputSchema: tool.inputSchema || null })), call })
      audit({ kind: 'read_own_tools', userId: principal.userId, host: doc.host, ref, calls })
      return { ref, name: doc.name, account: accountOfToken(reached.token), result }
    })
  }

  /**
   * The vendor removed Slatebox's app for these people (Zoom's app_deauthorized): each one's
   * integration of the card `ref` is disconnected as Disconnect does (its sign-in revoked and
   * forgotten). → { disconnected }
   */
  async function disconnectRef(userIds = [], ref) {
    let disconnected = 0
    const cards = await gallery()
    for (const userId of userIds) {
      if (typeof userId !== 'string' || !userId) continue
      for (const doc of (await integrations.find({ ownerId: userId })) || []) {
        if (doc.ownerId !== userId || (doc.galleryId || cardFor(doc.address, cards)?.id) !== ref) continue
        const out = await integrationDisconnect({ kind: 'person', userId }, { integrationId: doc._id }).catch(() => null)
        if (out?.ok) disconnected += 1
      }
    }
    return { disconnected }
  }

  /** Whether the person has an active integration of the card `ref` (Slatebox Live's import offers itself then). */
  async function hasRef(userId, ref) {
    if (typeof userId !== 'string' || !userId) return false
    const cards = await gallery()
    return ((await integrations.find({ ownerId: userId })) || []).some((doc) => doc.ownerId === userId && doc.status === 'active' && (doc.galleryId || cardFor(doc.address, cards)?.id) === ref)
  }

  async function resumeIntegration(integration) {
    if (!integration?._id) return
    await resumeEverywhere(integration, integration.tools || [])
  }

  /**
   * An MCP integration that became native (Slack, 2026-11-27) moves in place: set is the native
   * integration's row (its address, kind, tools, sign-in). Its name, color, rule and slates stay,
   * each slate's copy moves with it (a tool turned off on one slate stays off there), and the old
   * MCP sign-in is revoked and forgotten. → the integration as it is now
   */
  async function moveNative(old, set) {
    const agents = await agentsOf(old)
    const from = old.address
    const { name: _name, colorIndex: _color, rule: _rule, ...moved } = set
    await integrations.update(old._id, { ...moved, movedFrom: from })
    const doc = Object.assign(old, moved, { movedFrom: from })
    await resumeEverywhere(doc, doc.tools || [], { agents, move: { address: doc.address, host: doc.host, auth: doc.auth || null, galleryId: doc.galleryId || null } })
    const signedOut = vault ? (await vault.remove(doc.ownerId, doc.movedFrom).catch(() => ({ removed: false }))).removed : false
    audit({ kind: 'integration_moved', userId: doc.ownerId, host: doc.host, integrationId: doc._id, from: doc.movedFrom, slates: agents.length, signedOut })
    return doc
  }

  return {
    placesList,
    placesRun,
    placesHide,
    placesRestore,
    placesResumeStart,
    placesResumeTake,
    placesPending,
    placesSettlePending,
    placesResult,
    placeSaving,
    placesSaveTo,
    placesSuggested,
    placesKeepSuggested,
    placesNotNowSuggested,
    lookAround,
    readOwnTools,
    disconnectRef,
    hasRef,
    resumeIntegration,
    moveNative,
    startSignIn,
    signInStatus,
    useKey,
    sweep,
    discover,
    connect,
    list,
    disconnect,
    call,
    gallery: galleryList,
    submissionOf,
    reviewProbe,
    integrationsList,
    integrationConnect,
    integrationReview,
    integrationAllowChanges,
    integrationSetRule,
    integrationDisconnect,
    forgetPerson,
    integrationInvite,
    applyRules,
    slateSetting,
    approve,
    decline,
    gate,
    outsideAgentsRefused,
    setActing,
    integrationSetActing,
    outsideList,
  }
}
