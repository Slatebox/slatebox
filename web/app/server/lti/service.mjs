// The LTI tool provider, without Meteor: platforms (LMSs), the tool's key, launches, Dynamic
// Registration, Deep Linking, class lists and grades. meteor.js passes in the Mongo stores, the
// account maker and the fetch; scripts/lti.test.mjs passes memory stores and a stub LMS.
//
// stores:
//   platforms  { all(), get(id), insert(doc) → id, update(id, set), remove(id) }
//   keys       { all(), insert(doc), retire(kid, at) }
//   nonces     { use(nonce, expiresAt) → false when seen }       (TTL)
//   links      { put(doc), get(hash), take(hash) → doc | null }   one-time registration links (TTL)
//   launches   { put(doc), get(id), remove(id) }                  a content-picker launch (TTL)
//   classes    { get(id), find({ teacherIds }), upsert(id, set, teacherId), setMembers(id, members, at) }
//   grades     { put(doc) (one per platform, resource link and person), find({ userId, target }) }
//   tickets    sso/tickets.mjs createTicketStore
// io:
//   fetch, master (vault key), stateKey, origin(), now(), allowHttp
//   accounts.forLaunch(launch, platform) → userId                   make or find the account, or { ended: userId }: the
//            launch opened it until it was set up again for its address (server/confirm-address), so its person signs in first
//   accounts.rejoin(launch, platform, userId) → bool                the launch opens that account again
//   accounts.startAnew(launch, platform) → userId                   a new account instead
//   accounts.forLaunch also answers { ask }: the launch's name reads as another person's, and it waits (launch-names.mjs)
//   accounts.asks(platformIds), accounts.answer(ask, same)          what waits, and who it is
//   audit(entry)                                                    activity log
//   classroom  seams.mjs createClassroomSeam
//   scores     seams.mjs createScoreSeam
//   content    seams.mjs createContentSeam
import { createHash, randomBytes } from 'node:crypto'
import { NO_KEY, liveKey, makeToolKey, openToolKey, publicKeySet } from './keys.mjs'
import { LtiError, PLATFORM_LIMIT, describePlatform, normalizePlatform, productName, refuse, toolAddresses } from './registrations.mjs'
import { beginLogin, cookieMatches, createKeysetCache, openLaunchState, retryUrl, verifyLaunch } from './launch.mjs'
import { readPlatformConfiguration, register } from './dynamic-registration.mjs'
import { contentItems, deepLinkingResponse, parseTarget, targetPath } from './deep-linking.mjs'
import { createServiceTokens, lineItemFor, postScore, readMemberships, scorePayload } from './services.mjs'
import { applyPlan, memberOf, reconcileClass, toCanonicalRoster } from './roster.mjs'
import { MESSAGE_TYPES, SCOPES, isTeacherRole } from './claims.mjs'
import { bindingFor, newVerifier } from '../sso/tickets.mjs'

export const LINK_DAYS = 7
export const LAUNCH_MS = 60 * 60_000
const hashOf = (value) => createHash('sha256').update(String(value)).digest('base64url')
const id = () => randomBytes(12).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 16) || randomBytes(8).toString('hex')


/** What a launch into a team that is gone says (owner's words, 2026-12-24). */
export const TEAM_GONE = "This class connection isn't set up in Slatebox any more. Ask your teacher."

export function createLtiService({ stores, io }) {
  const now = () => io.now?.() ?? Date.now()
  const origin = () => io.origin()
  const keysets = createKeysetCache({ fetch: io.fetch, now })
  let making = null

  // ---- the tool's key ----

  async function ensureKey() {
    if (!io.master) refuse(503, 'not_available', NO_KEY)
    const live = liveKey(await stores.keys.all())
    if (live) return live
    // one key per server, made once even when two launches race in one process
    making = making || (async () => {
      const doc = await makeToolKey({ master: io.master, now: now() })
      await stores.keys.insert(doc)
      return doc
    })().finally(() => { making = null })
    return making
  }
  const signingKey = async () => openToolKey({ master: io.master, doc: await ensureKey() })
  const tokens = createServiceTokens({ fetch: io.fetch, signingKey, now })

  async function jwks() {
    return publicKeySet(await stores.keys.all(), now())
  }

  // ---- platforms (Admin > Integration apps) ----

  const available = () => Boolean(io.master && io.stateKey)
  async function platforms() {
    return stores.platforms.all()
  }
  async function anyPlatform() {
    return (await platforms()).some((p) => p.enabled !== false)
  }

  async function adminView() {
    const list = await platforms()
    return {
      available: available(),
      unavailableReason: available() ? null : NO_KEY,
      tool: toolAddresses(origin()),
      platforms: list.map(describePlatform),
    }
  }

  // ---- launches whose name reads as another person's (launch-names.mjs) ----

  async function nameAsks() {
    const list = await platforms()
    const byId = new Map(list.map((p) => [p._id, p.name]))
    const asks = await io.accounts.asks([...byId.keys()])
    return { asks: asks.map(({ ask, platformId, now: is, was }) => ({ ask, lms: byId.get(platformId), now: is, was })) }
  }

  async function answerName({ actor, ask, same }) {
    const asked = (await nameAsks()).asks.find((one) => one.ask === ask)
    const done = asked && await io.accounts.answer(ask, same)
    if (!done) refuse(409, 'changed', 'This was answered already, or the name changed again. Load the page again.')
    const platform = await stores.platforms.get(done.platformId)
    await io.audit?.({ action: 'lti.personNamed', actor, target: { type: 'integration', id: done.platformId, name: asked.lms }, orgId: platform?.orgId })
    return nameAsks()
  }

  async function savePlatform({ actor, input, orgId }) {
    if (!available()) refuse(503, 'not_available', NO_KEY)
    const fields = normalizePlatform(input, { allowHttp: io.allowHttp })
    const list = await platforms()
    const clash = list.find((p) => p.issuer === fields.issuer && p.clientId === fields.clientId && p._id !== input.id)
    if (clash) refuse(409, 'exists', `${clash.name} is already registered with this issuer and client id.`)
    let platformId = input.id
    if (platformId) {
      const before = list.find((p) => p._id === platformId)
      if (!before) refuse(404, 'not_found', 'That LMS is not registered here.')
      await stores.platforms.update(platformId, { ...fields, ...(typeof input.enabled === 'boolean' && { enabled: input.enabled }), updatedAt: new Date(now()) })
    } else {
      if (list.length >= PLATFORM_LIMIT) refuse(409, 'limit', `At most ${PLATFORM_LIMIT} LMSs on one server.`)
      if (!orgId) refuse(400, 'invalid_request', 'Pick the Slatebox team the LMS belongs to.')
      await ensureKey()
      platformId = await stores.platforms.insert({ ...fields, orgId, via: 'manual', enabled: input.enabled !== false, createdAt: new Date(now()), updatedAt: new Date(now()), createdBy: actor?.userId || null })
    }
    await io.audit?.({ action: 'lti.platformSaved', actor, target: { type: 'integration', id: platformId, name: fields.name }, orgId: list.find((p) => p._id === platformId)?.orgId || orgId })
    return adminView()
  }

  async function removePlatform({ actor, platformId }) {
    const platform = await stores.platforms.get(platformId)
    if (!platform) refuse(404, 'not_found', 'That LMS is not registered here.')
    await stores.platforms.remove(platformId)
    await io.audit?.({ action: 'lti.platformRemoved', actor, target: { type: 'integration', id: platformId, name: platform.name }, orgId: platform.orgId })
    return adminView()
  }

  /** A one-time Dynamic Registration address for one team, good for LINK_DAYS days. */
  async function makeRegistrationLink({ actor, orgId }) {
    if (!available()) refuse(503, 'not_available', NO_KEY)
    if (!orgId) refuse(400, 'invalid_request', 'Pick the Slatebox team the LMS belongs to.')
    await ensureKey()
    const token = randomBytes(24).toString('base64url')
    const expiresAt = new Date(now() + LINK_DAYS * 86_400_000)
    await stores.links.put({ _id: hashOf(token), orgId, createdBy: actor?.userId || null, expiresAt })
    await io.audit?.({ action: 'lti.registrationLinkMade', actor, target: { type: 'team', id: orgId }, orgId })
    return { url: `${origin()}/lti/register?t=${token}`, expiresAt: expiresAt.toISOString() }
  }

  // ---- Dynamic Registration ----

  async function peekLink(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null
    const link = await stores.links.get(hashOf(token))
    return link && new Date(link.expiresAt).getTime() > now() ? link : null
  }

  /** Whether a registration link is one an administrator made, unspent and unexpired. */
  async function registrationLinkOpen(token) {
    return Boolean(await peekLink(token))
  }

  /** What the registration page shows before the LMS administrator confirms. */
  async function registrationPreview({ token, openidConfiguration, registrationToken }) {
    if (!(await peekLink(token))) refuse(403, 'link_expired', 'This registration link has expired or was used. Ask your Slatebox administrator for a new one (Admin > Integration apps).')
    const config = await readPlatformConfiguration({ url: openidConfiguration, token: registrationToken, fetch: io.fetch, allowHttp: io.allowHttp })
    const code = config['https://purl.imsglobal.org/spec/lti-platform-configuration']?.product_family_code
    return { issuer: config.issuer, product: productName(code) || code || null }
  }

  async function registrationFinish({ token, openidConfiguration, registrationToken }) {
    const link = await peekLink(token)
    if (!link) refuse(403, 'link_expired', 'This registration link has expired or was used. Ask your Slatebox administrator for a new one (Admin > Integration apps).')
    if (await teamGone(link)) refuse(410, 'team_gone', 'The Slatebox team this link was made for is gone. Ask your Slatebox administrator for a new one.')
    const config = await readPlatformConfiguration({ url: openidConfiguration, token: registrationToken, fetch: io.fetch, allowHttp: io.allowHttp })
    const list = await platforms()
    if (list.length >= PLATFORM_LIMIT) refuse(409, 'limit', `At most ${PLATFORM_LIMIT} LMSs on one server.`)
    // the link is spent only once the LMS is about to be told: a failed read can be tried again
    if (!(await stores.links.take(hashOf(token)))) refuse(403, 'link_expired', 'This registration link was used already.')
    const fields = await register({ config, token: registrationToken, origin: origin(), fetch: io.fetch, allowHttp: io.allowHttp })
    const same = list.find((p) => p.issuer === fields.issuer && p.clientId === fields.clientId)
    let platformId
    if (same) {
      platformId = same._id
      await stores.platforms.update(same._id, { ...fields, deploymentIds: [...new Set([...(same.deploymentIds || []), ...fields.deploymentIds])], updatedAt: new Date(now()) })
    } else {
      platformId = await stores.platforms.insert({ ...fields, orgId: link.orgId, enabled: true, createdAt: new Date(now()), updatedAt: new Date(now()), createdBy: link.createdBy })
    }
    await io.audit?.({ action: 'lti.platformSaved', actor: { kind: 'system', label: `${fields.name} (LTI Dynamic Registration)` }, target: { type: 'integration', id: platformId, name: fields.name }, orgId: link.orgId })
    return { platformId, name: fields.name }
  }

  // ---- launches ----

  async function login(params) {
    if (!available()) refuse(503, 'not_available', NO_KEY)
    return beginLogin({ platforms: await platforms(), params, key: io.stateKey, origin: origin(), now: now() })
  }

  /** A platform (or link) of a team that is gone: io.teamExists asked afresh; one with no team never is. */
  const teamGone = async (row) => Boolean(row?.orgId) && Boolean(io.teamExists) && !(await io.teamExists(row.orgId))

  /**
   * A launch the LMS posted. Answers one of:
   *   { kind: 'newTab', url }                     the state cookie did not come back (a blocked frame)
   *   { kind: 'signIn', userId, ticket, verifier, next }  a one-time ticket the page trades for a session of that account
   *   { kind: 'refused', message }                a person the classroom seam does not admit yet
   *   { kind: 'again', secret }                   the account was set up again for its address, or its name is another's: this browser is asked first
   */
  async function launch({ idToken, state, cookie }) {
    if (!available()) refuse(503, 'not_available', NO_KEY)
    const opened = openLaunchState(io.stateKey, state, now())
    if (!opened) refuse(400, 'state_expired', 'This launch took too long or was changed. Open it again from your LMS.')
    if (!cookieMatches(opened, cookie)) return { kind: 'newTab', url: retryUrl(origin(), opened.start) }
    const list = await platforms()
    const verified = await verifyLaunch({ idToken, opened, platforms: list, keysets, nonces: stores.nonces, now: now() })
    const platform = list.find((p) => p._id === verified.platformId)
    // an LMS of a team deleted since counts as gone (a platform with no team goes on)
    if (await teamGone(platform)) return { kind: 'refused', message: TEAM_GONE, gone: true }
    const picking = verified.messageType === MESSAGE_TYPES.deepLinking
    if (picking && !isTeacherRole(verified.role)) refuse(403, 'forbidden', 'Only a teacher can add Slatebox content to a class.')
    if (!platform.deploymentIds?.includes(verified.deploymentId)) {
      await stores.platforms.update(platform._id, { deploymentIds: [...(platform.deploymentIds || []), verified.deploymentId] })
    }
    await stores.platforms.update(platform._id, { lastLaunchAt: new Date(now()) })
    const admitted = await io.classroom.admitLaunch(verified, platform)
    if (admitted?.refused) return { kind: 'refused', message: admitted.refused }
    const account = admitted?.userId || await io.accounts.forLaunch(verified, platform)
    if (account?.ended || account?.ask) {
      // for this browser only: the secret goes in its cookie, and only its hash is kept
      const secret = newVerifier()
      await stores.launches.put({ _id: hashOf(`again:${secret}`), again: account.ask ? { ask: account.ask } : { userId: account.ended }, platformId: platform._id, launch: verified, expiresAt: new Date(now() + LAUNCH_MS) })
      return { kind: 'again', secret }
    }
    return enter(verified, platform, account)
  }

  /** The launched person goes in: their class and grade link kept, and a one-time ticket to sign in with. */
  async function enter(verified, platform, userId) {
    io.accounts.launched?.(verified, platform, userId)
    const picking = verified.messageType === MESSAGE_TYPES.deepLinking
    const classId = verified.context ? await rememberClass(verified, platform, userId) : null
    if (verified.ags && verified.resourceLink) await rememberGradeLink(verified, platform, userId, classId)
    let next = '/'
    if (picking) {
      const launchId = id()
      await stores.launches.put({ _id: launchId, userId, platformId: platform._id, launch: verified, expiresAt: new Date(now() + LAUNCH_MS) })
      next = `/lti/pick/${launchId}`
    } else {
      const target = parseTarget(verified.target)
      next = targetPath(target) || (classId && isTeacherRole(verified.role) ? `/lti/class/${classId}` : '/')
    }
    const verifier = newVerifier()
    const ticket = await stores.tickets.issue(userId, bindingFor(verifier))
    return { kind: 'signIn', userId, ticket, verifier, next }
  }

  // ---- a launch that waits: into an account that was set up again for its address, or with another person's name ----

  async function waiting(secret) {
    const doc = typeof secret === 'string' && secret.length >= 32 && secret.length <= 100 ? await stores.launches.get(hashOf(`again:${secret}`)) : null
    const platform = doc?.again && new Date(doc.expiresAt).getTime() > now() ? (await platforms()).find((p) => p._id === doc.platformId) : null
    return platform ? { doc, platform } : null
  }

  /** What the page asks: the school system by name, and whether this browser signed in to that account just now, earlier, or to another. person: { userId, recent } or null. named: the name is another's, and nothing is told about the account */
  async function againLook(secret, person) {
    const found = await waiting(secret)
    if (!found) return null
    if (found.doc.again.ask) return { school: found.platform.name, named: true }
    const same = person?.userId === found.doc.again.userId
    return { school: found.platform.name, signedIn: same && person.recent === true, earlier: same && person.recent !== true, other: Boolean(person?.userId) && !same }
  }

  /** answer 'join' (signed in to that account) or 'new' (a new account instead). → { ticket, verifier, next } or null */
  async function againAnswer(secret, person, answer) {
    const found = await waiting(secret)
    if (!found) return null
    const { doc, platform } = found
    if (await teamGone(platform)) refuse(410, 'team_gone', TEAM_GONE)
    let userId = doc.again.userId
    if (doc.again.ask) {
      if (answer !== 'new') refuse(403, 'ask_admin', 'Ask whoever set up Slatebox in your LMS.')
      // (an administrator may have answered in between: then the launch goes by that)
      const done = await io.accounts.answer(doc.again.ask, false)
      if (done) await io.audit?.({ action: 'lti.personNamed', actor: { kind: 'system', label: `A launch from ${platform.name}` }, target: { type: 'integration', id: platform._id, name: platform.name }, orgId: platform.orgId })
      userId = await io.accounts.forLaunch(doc.launch, platform)
      if (typeof userId !== 'string') refuse(409, 'changed', 'Open it again from your LMS.')
    } else if (answer === 'join') {
      if (person?.userId !== userId || person.recent !== true || !(await io.accounts.rejoin(doc.launch, platform, userId))) refuse(403, 'sign_in', 'Sign in to that account first.')
    } else userId = await io.accounts.startAnew(doc.launch, platform)
    await stores.launches.remove(doc._id)
    return enter(doc.launch, platform, userId)
  }

  // ---- classes (an LMS course, as Slatebox keeps it) ----

  const classIdOf = (platformId, contextId) => hashOf(`${platformId}|${contextId}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 24)

  async function rememberClass(launch, platform, userId) {
    const classId = classIdOf(platform._id, launch.context.id)
    const teacher = isTeacherRole(launch.role)
    await stores.classes.upsert(classId, {
      platformId: platform._id,
      orgId: platform.orgId,
      contextId: launch.context.id,
      title: launch.context.title || launch.context.label || 'Class',
      ...(launch.nrps && { nrpsUrl: launch.nrps.url }),
      updatedAt: new Date(now()),
    }, teacher ? userId : null)
    return classId
  }

  async function rememberGradeLink(launch, platform, userId, classId) {
    await stores.grades.put({
      platformId: platform._id,
      resourceLinkId: launch.resourceLink.id,
      userId,
      sub: launch.user.sub,
      classId,
      target: launch.target || null,
      ags: launch.ags,
      updatedAt: new Date(now()),
    })
  }

  const classView = (cls) => ({
    classId: cls._id,
    title: cls.title,
    lms: cls.platformName || null,
    canReadList: Boolean(cls.nrpsUrl),
    members: (cls.members || []).length,
    students: (cls.members || []).filter((m) => m.role === 'student').length,
    syncedAt: cls.syncedAt ? new Date(cls.syncedAt).toISOString() : null,
  })

  async function classesFor(userId) {
    const list = await stores.classes.find({ teacherIds: userId })
    const byId = new Map((await platforms()).map((p) => [p._id, p]))
    return list.filter((cls) => byId.get(cls.platformId)?.enabled !== false && byId.has(cls.platformId))
      .map((cls) => classView({ ...cls, platformName: byId.get(cls.platformId)?.name }))
  }

  async function teacherClass(userId, classId) {
    const cls = await stores.classes.get(classId)
    if (!cls || !(cls.teacherIds || []).includes(userId)) refuse(404, 'not_found', 'That class is not one you teach here.')
    const platform = await stores.platforms.get(cls.platformId)
    if (!platform || platform.enabled === false) refuse(404, 'not_found', 'That class\'s LMS is no longer registered here.')
    return { cls, platform }
  }

  async function getClass(userId, classId) {
    const { cls, platform } = await teacherClass(userId, classId)
    return {
      ...classView({ ...cls, platformName: platform.name }),
      list: (cls.members || []).map((m) => ({ name: m.name || [m.first, m.last].filter(Boolean).join(' ') || 'Unnamed', role: m.role })),
      classroomReady: io.classroom.ready,
    }
  }

  /** Reads the class list from the LMS and keeps it (and, with classroom mode, gives it to the roster core). */
  async function syncClass({ actor, userId, classId }) {
    const { cls, platform } = await teacherClass(userId, classId)
    if (!cls.nrpsUrl) refuse(409, 'no_roster', 'Your LMS does not share this class\'s list with Slatebox. Ask your LMS administrator to allow Names and Role Provisioning for Slatebox.')
    const token = await tokens.token(platform, [SCOPES.nrps])
    const read = await readMemberships({ url: cls.nrpsUrl, token, fetch: io.fetch })
    const members = read.members.map(memberOf).filter(Boolean)
    const before = cls.members || []
    const plan = reconcileClass({ before, members, complete: read.complete })
    const after = applyPlan(before, plan)
    await stores.classes.setMembers(classId, after, new Date(now()))
    const handed = await io.classroom.syncClass({ classId, platform, orgId: platform.orgId }, toCanonicalRoster({ context: { id: cls.contextId, title: cls.title }, members: read.members, complete: read.complete }))
    await io.audit?.({ action: 'lti.rosterSynced', actor, target: { type: 'integration', id: platform._id, name: cls.title }, orgId: platform.orgId, details: { count: after.length } })
    return {
      ...(await getClass(userId, classId)),
      added: plan.add.length,
      updated: plan.update.length,
      removed: plan.remove.length,
      complete: read.complete,
      provisioned: handed?.provisioned || 0,
    }
  }

  // ---- Deep Linking ----

  async function pendingLaunch(userId, launchId) {
    const held = typeof launchId === 'string' ? await stores.launches.get(launchId) : null
    if (!held || held.userId !== userId || new Date(held.expiresAt).getTime() < now()) refuse(404, 'not_found', 'This content picker has closed. Open it again from your LMS.')
    const platform = await stores.platforms.get(held.platformId)
    if (!platform || platform.enabled === false) refuse(404, 'not_found', 'This LMS is no longer registered here.')
    return { held, platform }
  }

  async function pickerChoices({ user, launchId, q }) {
    const { held } = await pendingLaunch(user._id, launchId)
    const choices = []
    for (const kind of io.content.kinds()) {
      const rows = await io.content.get(kind).list(user, { q })
      for (const row of rows || []) {
        const gradable = await io.scores.source.gradable({ kind, id: row.id })
        choices.push({ kind, id: row.id, title: row.title, ...(gradable && { gradable: true }) })
      }
    }
    const dl = held.launch.deepLinking
    return {
      lms: (await stores.platforms.get(held.platformId))?.name || 'your LMS',
      course: held.launch.context?.title || null,
      multiple: dl.acceptMultiple,
      choices,
    }
  }

  async function pickerRespond({ user, launchId, picks }) {
    const { held, platform } = await pendingLaunch(user._id, launchId)
    // each pick must be one the person may see in the picker, and gradable only as the score source says
    const resolved = []
    for (const pick of picks || []) {
      const source = io.content.get(pick?.kind)
      if (!source) refuse(400, 'invalid_request', 'That is not something Slatebox can add.')
      const allowed = typeof source.allows === 'function' ? await source.allows(user, pick.id) : (await source.list(user, {})).find((row) => row.id === pick.id)
      if (!allowed) refuse(404, 'not_found', 'That item is not yours to add.')
      const title = typeof allowed === 'object' && allowed.title ? allowed.title : pick.title
      const gradable = await io.scores.source.gradable({ kind: pick.kind, id: pick.id })
      resolved.push({ kind: pick.kind, id: pick.id, title, ...(gradable && { gradable }) })
    }
    const items = contentItems(resolved, { origin: origin(), settings: held.launch.deepLinking })
    const answer = await deepLinkingResponse({ launch: held.launch, platform, items, key: await signingKey(), now: now() })
    await stores.launches.remove(launchId)
    return answer
  }

  // ---- grades ----

  /**
   * A finished, scored activity (Learn's knowledge check): sends the score to each LMS link the
   * person launched it from. Answers how many LMS grade columns took it.
   */
  async function reportScore({ userId, target, scoreGiven, scoreMaximum, comment }) {
    const parsed = parseTarget(target)
    if (!parsed) refuse(400, 'invalid_request', 'Name what was scored, as kind:id.')
    const links = await stores.grades.find({ userId, target: `${parsed.kind}:${parsed.id}` })
    let sent = 0
    for (const link of links) {
      const platform = await stores.platforms.get(link.platformId)
      if (!platform || platform.enabled === false || !link.ags?.scope?.includes(SCOPES.score)) continue
      const scopes = [SCOPES.score, ...(link.ags.lineItem ? [] : [SCOPES.lineItem, SCOPES.lineItemRead].filter((s) => link.ags.scope.includes(s)))]
      const token = await tokens.token(platform, scopes)
      const lineItem = await lineItemFor({ ags: link.ags, resourceLinkId: link.resourceLinkId, label: target, scoreMaximum, token, fetch: io.fetch })
      await postScore({ lineItem, token, fetch: io.fetch, score: scorePayload({ userId: link.sub, scoreGiven, scoreMaximum, comment, now: now() }) })
      sent += 1
    }
    return { sent }
  }

  return {
    available,
    anyPlatform,
    ensureKey,
    jwks,
    adminView,
    nameAsks,
    answerName,
    savePlatform,
    removePlatform,
    makeRegistrationLink,
    registrationLinkOpen,
    registrationPreview,
    registrationFinish,
    login,
    launch, againLook, againAnswer,
    classesFor,
    getClass,
    syncClass,
    pickerChoices,
    pickerRespond,
    reportScore,
  }
}

export { LtiError }
