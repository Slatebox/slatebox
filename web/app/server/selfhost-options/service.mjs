// The header's Move to Cloud on a self-hosted install, the server's side (owner, 2026-11-25; since
// 2026-11-26 integrations are free on every install, so moving to Cloud is the button's only job).
// MIT, runs without Meteor (scripts/selfhost-options.test.mjs); server/selfhost-options/meteor.js wires it.
//
// One flow, started by one click and followed by the panel (follow(id) every second or two):
//
//   move    signing_in → exporting → uploading → review → confirming → moved
//           A device sign-in for team:export team:move, then the team's export, written here and
//           streamed straight to Cloud's one-time move address (no file, no passphrase to keep: a
//           random one encrypts it on the way and is thrown away). Cloud's report is compared with
//           what was sent, section by section, and the team goes live only when the administrator
//           says so (Make it live, with or without inviting the others). This install is left as
//           it was; nothing here is deleted.
//
// Re-runnable and resumable:
//   - starting a move while one is under way answers that one (one at a time per server);
//   - every step keeps what it achieved on the flow (the Cloud move id once uploaded), so resume()
//     goes on from the step that stopped, after a new sign-in when Cloud's token ended (an hour for
//     a move) or the server restarted (tokens are kept in memory only, never in the database);
//   - Cloud's writes carry Idempotency-Keys kept on the flow, so a retried confirm is one confirm.
// Cancel stops a move at any step before it is done: a sign-in nobody wants to finish (a closed
// window, the wrong account), or its export and upload (aborted, and discarded on Cloud).
// Slates again: a team that has moved can send slates once more, those that were left out or others the administrator picks
// (startSlates; a flow of kind 'slates' with the same steps). They join the team the move made, for the account that moved it;
// nobody is added or invited there, so it is not paid for twice.
// Payment first (owner, 2026-12-16): a new move starts only once paid() says the team's seats on
// Slatebox Cloud are paid (upgrade.mjs); until then startMove refuses with payment_required.
// Refusals are MoveError with a code and words a person can act on.
import { randomBytes, randomUUID } from 'node:crypto'
import { Transform } from 'node:stream'
import { importLeftOut, toFinish, unfinished } from '../../imports/api/common/import-left-out.mjs'
import { CLI_CLIENT, CloudError, MOVE_SCOPE, SERVER_CLIENT } from './cloud-client.mjs'

export const ACTIVE = Object.freeze(['signing_in', 'exporting', 'uploading', 'review', 'confirming'])
export const RESUMABLE = Object.freeze(['failed', 'needs_sign_in'])
const KINDS = ['move', 'slates']
const AT_ONCE = 500 // slates sent again together (transfer.mjs SLATES_AGAIN)

export class MoveError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.error = code
    this.status = status
  }
}

// Cloud's refusals in words for the panel (Cloud's own message otherwise).
const CLOUD_WORDS = {
  access_denied: 'The sign-in was declined on Slatebox Cloud. Nothing was changed.',
  expired_token: 'The sign-in code expired before it was approved. Start again for a new code.',
  unreachable: null,
  move_limit: null,
  team_owner_required: 'On Slatebox Cloud, only the owner of a team can move a team into it. Sign in there as the owner, or with an account in no team yet.',
}
const cloudWords = (error) => (Object.hasOwn(CLOUD_WORDS, error.code) && CLOUD_WORDS[error.code]) || error.message
const signInEnded = (error) => error instanceof CloudError && (error.status === 401 || error.code === 'unauthorized' || error.code === 'invalid_token')
const notOffered = (error) => error instanceof CloudError && ['invalid_client', 'invalid_scope', 'not_found', 'http_404', 'unauthorized_client'].includes(error.code)

/** A step of a move under way goes on only in the move's own team: loading the page again would not help here, being in that team does. */
export const stillIn = (teamId) => (current) => {
  if (!teamId || current !== teamId) throw new MoveError('team_switched', 'You switched to another team on this server. Switch back, then try again.', 409)
  return current
}

/** An in-memory flow store (tests, and the shape server/selfhost-options/meteor.js gives over Mongo). */
export function memoryFlows() {
  const rows = new Map()
  return {
    rows,
    insert: async (doc) => {
      rows.set(doc._id, structuredClone(doc))
    },
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    set: async (id, fields) => {
      if (!rows.has(id)) return
      rows.set(id, { ...rows.get(id), ...structuredClone(fields) })
    },
    moved: async (userId) => [...rows.values()].filter((row) => row.kind === 'move' && row.state === 'moved' && row.userId === userId).sort((a, b) => b.createdAt - a.createdAt).map((row) => structuredClone(row)),
    latest: async (kind) => [...rows.values()].filter((row) => row.kind === kind).sort((a, b) => b.createdAt - a.createdAt).map((row) => structuredClone(row))[0] || null,
  }
}

/**
 * @param {object} deps
 * @param {ReturnType<import('./cloud-client.mjs').createCloudClient>} deps.cloud
 * @param {ReturnType<typeof memoryFlows>} deps.flows
 * @param {(userId: string) => Promise<boolean>} deps.isServerAdmin
 * @param {(userId: string, teamId: string) => Promise<{ teamId: string, team: { name: string }, members: number, seats?: number, turnedOff?: object[], slates: number }>} deps.preflight
 *   the caller's team, or throws (another team than teamId, not a team admin, no team): transfer.mjs startExport's checks
 * @param {(userId: string, teamId: string, passphrase: string, onEnd: (end: object) => void) => Promise<import('node:stream').Readable>} deps.exportStream
 *   (this and the next two throw when teamId is not the person's current team)
 * @param {(userId: string, teamId: string, options: { ids?: string[], search?: string }) => Promise<{ slates: { _id: string, name: string }[], more: boolean }>} [deps.listSlates]
 *   the slates of the caller's team they may open now (transfer.mjs listSlates)
 * @param {(userId: string) => Promise<string | null>} [deps.teamOf]  the person's current team
 * @param {(ids: string[]) => Promise<string[]>} [deps.teamsOfSlates]  the teams these slates are in
 * @param {(userId: string, teamId: string, ids: string[], passphrase: string, onEnd: (end: object) => void) => Promise<import('node:stream').Readable>} [deps.slatesStream]
 *   an archive of those slates alone (transfer.mjs openSlates, which asks for the same rights again)
 * @param {{ label: string }} deps.install  how this server names itself on Cloud's sign-in page
 * @param {(userId: string) => Promise<boolean>} [deps.paid]  whether the team's seats on Cloud are paid
 *   (upgrade.mjs movePaid, owner 2026-12-16: payment first, then the move). A new move is refused
 *   until it says yes, so a payment that failed or was canceled moves nothing.
 * @param {() => Promise<void>} [deps.spent]  told once a move went live: its payment is used up, so the
 *   next move (another team on this server) pays for its own people (upgrade.mjs moveSpent).
 */
export function createMoveService({
  cloud,
  flows,
  isServerAdmin,
  preflight,
  exportStream,
  listSlates = async () => ({ slates: [], more: false }),
  slatesStream = null,
  teamOf = async () => null,
  teamsOfSlates = async () => [],
  install,
  paid = async () => true,
  spent = async () => {},
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  newId = () => randomBytes(12).toString('hex'),
  log = () => {},
}) {
  // Kept in memory only: the device code while signing in, and Cloud's token after.
  const secrets = new Map()
  const running = new Set()
  // A move's export and upload under way, aborted by cancel().
  const aborts = new Map()
  const cancelled = async (flowId) => (await flows.get(flowId))?.state === 'cancelled'

  async function admin(userId) {
    if (!userId || !(await isServerAdmin(userId))) throw new MoveError('admin_required', 'Only an administrator of this server can do this. Ask your admin.', 403)
  }

  // For another administrator than the one it is of: no sign-in code, no names of slates they may not open here, and not whose
  // place in the team became the mover's or who waits for theirs.
  const view = (flow, userId = flow?.userId) => {
    if (!flow) return null
    const { userId: owner, teamId: _t, keys: _k, slateIds: _s, first: _f, sentAgain: _a, ...shown } = flow
    if (owner === userId) return shown
    const skipped = shown.verify?.skipped?.map(({ name: _n, ...row }) => row)
    return { ...shown, other: true, signIn: null, yourPlace: null, waits: null, scoresWait: null, ...(skipped && { verify: { ...shown.verify, skipped } }) }
  }

  async function own(userId, flowId) {
    const flow = typeof flowId === 'string' && /^[a-f0-9]{24}$/.test(flowId) ? await flows.get(flowId) : null
    if (!flow || !KINDS.includes(flow.kind)) throw new MoveError('not_found', 'There is no such step to follow.', 404)
    return flow
  }

  // A device sign-in on Cloud: the code and link the panel shows (and opens for the person).
  async function signIn(flow, { scope, clients }) {
    let grant = null
    let clientId = null
    let lastError = null
    for (const client of clients) {
      try {
        grant = await cloud.deviceAuthorize({ clientId: client, scope, label: install.label })
        clientId = client
        break
      } catch (error) {
        lastError = error
        if (!notOffered(error)) throw error
      }
    }
    if (!grant) throw lastError
    if (!grant.device_code || !grant.user_code) throw new MoveError('cloud_refused', 'Slatebox Cloud did not start a sign-in.', 502)
    // Only a link on Cloud's own origin is shown or opened.
    const sameOrigin = (link) => {
      try {
        return new URL(link).origin === cloud.origin
      } catch {
        return false
      }
    }
    const page = sameOrigin(grant.verification_uri) ? grant.verification_uri : `${cloud.origin}/device`
    const complete = sameOrigin(grant.verification_uri_complete) ? grant.verification_uri_complete : `${page}?code=${encodeURIComponent(grant.user_code)}`
    secrets.set(flow._id, { ...secrets.get(flow._id), deviceCode: grant.device_code, clientId, interval: Math.max(1, Number(grant.interval) || 5) })
    const signInView = { userCode: grant.user_code, verificationUri: page, verificationUriComplete: complete, expiresAt: now() + (Number(grant.expires_in) || 600) * 1000 }
    await flows.set(flow._id, { state: 'signing_in', signIn: signInView, failure: null, updatedAt: now() })
    return signInView
  }

  // Polls Cloud's token endpoint until the person approves (or declines, or the code expires).
  async function waitForToken(flow) {
    const secret = secrets.get(flow._id)
    let interval = secret.interval * 1000
    const current = await flows.get(flow._id)
    const deadline = current?.signIn?.expiresAt || now() + 600_000
    for (;;) {
      await sleep(interval)
      const live = await flows.get(flow._id)
      if (!live || live.state === 'cancelled') throw new MoveError('cancelled', 'Canceled.')
      try {
        const token = await cloud.deviceToken({ clientId: secret.clientId, deviceCode: secret.deviceCode })
        if (!token?.access_token) throw new MoveError('cloud_refused', 'Slatebox Cloud approved the sign-in but sent no token.', 502)
        secrets.set(flow._id, { ...secrets.get(flow._id), token: token.access_token, deviceCode: null, tokenEndsAt: now() + (Number(token.expires_in) || 900) * 1000 })
        await flows.set(flow._id, { signIn: null, signedInAt: now(), updatedAt: now() })
        return token.access_token
      } catch (error) {
        if (error instanceof CloudError && error.code === 'authorization_pending') {
          /* keep waiting */
        } else if (error instanceof CloudError && error.code === 'slow_down') interval += 5000
        // One poll that could not reach Cloud (a dropped connection, a connect timeout) is not the end of
        // a sign-in that can take minutes: keep asking until the code expires, as pairing does.
        else if (error instanceof CloudError && error.code === 'unreachable') interval = Math.min(interval * 2, 30_000)
        else throw error
      }
      if (now() > deadline) throw new CloudError('expired_token', CLOUD_WORDS.expired_token)
    }
  }

  async function fail(flow, error) {
    const ended = signInEnded(error)
    const code = error?.code || 'failed'
    // A refusal with its own words (this module's or Cloud's).
    const known = error instanceof MoveError || error instanceof CloudError || (typeof error?.code === 'string' && error?.status >= 400 && error?.status < 500)
    const message = error instanceof CloudError ? cloudWords(error) : known ? error.message : 'Something went wrong on this server. Try again.'
    if (!known) log('selfhost step failed', { flow: flow._id, error: error?.stack || error?.message || String(error) })
    if (error?.detail) log('selfhost step failed', { flow: flow._id, code, detail: error.detail })
    // Canceled by the administrator: the flow says so already, whatever the step threw on its way out.
    if (code === 'cancelled' || (await cancelled(flow._id))) return
    secrets.delete(flow._id)
    await flows.set(flow._id, {
      state: ended ? 'needs_sign_in' : 'failed',
      signIn: null,
      failure: { code: ended ? 'sign_in_ended' : code, message: ended ? 'The sign-in to Slatebox Cloud ended. Sign in again to go on from where it stopped.' : message, ...(error?.retryAfter && { retryAfter: error.retryAfter }) },
      updatedAt: now(),
    })
  }

  // Runs one flow's remaining steps in the background, once at a time per flow.
  function drive(flow, steps) {
    if (running.has(flow._id)) return
    running.add(flow._id)
    Promise.resolve()
      .then(() => steps(flow))
      .catch((error) => fail(flow, error))
      .finally(() => running.delete(flow._id))
  }

  // ------------------------------------------------------------------ move to Cloud

  // Counts per section: what this server wrote against what Cloud made, and what it skipped, by name and with reasons.
  // ok only when nothing was left out but what never moves (import-left-out.mjs).
  function verify(sent, report) {
    const sections = {}
    for (const [section, count] of Object.entries(sent || {})) {
      const there = report?.sections?.[section]
      if (!there) {
        sections[section] = { sent: count, arrived: null, skipped: null }
        continue
      }
      const arrived = there.created || 0
      const skipped = there.skipped || 0
      sections[section] = { sent: count, arrived, skipped }
    }
    // what this server's export left out itself was never counted as sent
    for (const [section, there] of Object.entries(report?.sections || {})) if (!sections[section] && there?.skipped) sections[section] = { sent: 0, arrived: there.created || 0, skipped: there.skipped }
    const checked = {
      sections,
      slates: { sent: sent?.slates ?? 0, arrived: report?.sections?.slates?.created ?? (report?.slates || []).length },
      people: (report?.people || []).length,
      files: report?.files?.created ?? 0,
      skipped: (report?.skipped || []).filter((row) => !['events', 'tokens'].includes(row?.section)).slice(0, 1000),
      ...(report?.ai?.skipped?.length && { ai: { skipped: report.ai.skipped } }),
      ...(report?.warnings?.length && { warnings: report.warnings }),
      ...(report?.rulesSwitchedOff && { rulesSwitchedOff: report.rulesSwitchedOff }),
      ...(report?.quizzesWithoutAnswers && { quizzesWithoutAnswers: report.quizzesWithoutAnswers }),
      ...(report?.quizAnswers && { quizAnswers: report.quizAnswers }),
      ...(report?.results && { results: report.results }),
      ...((report?.links?.withKey || report?.links?.closed) && { links: { ...(report.links.withKey && { withKey: report.links.withKey }), ...(report.links.closed && { closed: report.links.closed }) } }),
      ...(unfinished(report).length && { unfinished: unfinished(report) }),
    }
    return { ok: !importLeftOut(checked) && !toFinish(checked)?.quizzes, ...checked }
  }

  async function moveSteps(flow) {
    let live = await flows.get(flow._id)
    let token = secrets.get(flow._id)?.token || (await waitForToken(live))
    live = await flows.get(flow._id)
    const again = live.kind === 'slates'
    if (!live.importId) {
      if (again) {
        live.first = { ...live.first, teamId: await sameAccount(token, live.first) }
        await flows.set(flow._id, { first: live.first })
        await inTeam(live)
      }
      await flows.set(flow._id, { state: 'exporting', updatedAt: now(), progress: { bytes: 0 } })
      let ticket
      try {
        ticket = await cloud.startMove(token, live.keys.start)
      } catch (error) {
        if (error.code !== 'move_pending') throw error
        const moves = (await cloud.listMoves(token)).moves || []
        // one that is going live, or stopped on its way there, can't be replaced: Cloud says what can be done with it
        if (moves.some((move) => move.state === 'confirming')) throw new MoveError('move_going_live', error.message, 409)
        const waiting = moves.find((move) => ['pending', 'running'].includes(move.state))
        if (!waiting || !live.replaceWaiting) throw new MoveError('move_pending', `A move${waiting?.teamName ? ` of ${waiting.teamName}` : ''} is already waiting on Slatebox Cloud for that account. Replace it to start again, or finish it there.`, 409)
        await cloud.discardMove(token, waiting.importId)
        ticket = await cloud.startMove(token, randomUUID())
      }
      if (again && ticket.into !== 'your_team') throw new MoveError('other_team', 'On Slatebox Cloud you own no team now, so there is nowhere to send these slates.', 409)
      await flows.set(flow._id, { into: ticket.into || null, updatedAt: now() })
      // A random passphrase encrypts the archive on its way to Cloud, then is forgotten.
      const passphrase = randomBytes(24).toString('base64url')
      let end = null
      const written = (record) => { end = record }
      const archive = await (again ? slatesStream(flow.userId, live.teamId, live.slateIds, passphrase, written) : exportStream(flow.userId, live.teamId, passphrase, written))
      let bytes = 0
      let lastSaved = 0
      const counter = new Transform({
        transform(chunk, _encoding, done) {
          bytes += chunk.length
          if (bytes - lastSaved > 256 * 1024) {
            lastSaved = bytes
            flows.set(flow._id, { progress: { bytes }, updatedAt: now() }).catch(() => {})
          }
          done(null, chunk)
        },
      })
      archive.on('error', (error) => counter.destroy(error))
      archive.pipe(counter)
      if (await cancelled(flow._id)) {
        archive.destroy?.()
        return
      }
      await flows.set(flow._id, { state: 'uploading', updatedAt: now() })
      const abort = new AbortController()
      aborts.set(flow._id, abort)
      let result
      try {
        result = await cloud.upload(ticket.uploadUrl, counter, passphrase, { signal: abort.signal })
      } finally {
        aborts.delete(flow._id)
        if (abort.signal.aborted) archive.destroy?.()
      }
      if (!result?.importId) throw new MoveError('cloud_refused', 'Slatebox Cloud did not take the archive.', 502)
      // Canceled as the upload finished: nothing goes live, and Cloud's copy is discarded.
      if (await cancelled(flow._id)) {
        await cloud.discardMove(token, result.importId).catch(() => {})
        return
      }
      const record = result.report ? result : await cloud.getMove(token, result.importId)
      const intoId = record.report?.into?.id
      if (again && record.state !== 'confirmed' && (!intoId || intoId !== live.first.teamId)) {
        await cloud.discardMove(token, result.importId).catch(() => {})
        if (!intoId) throw teamUnsaid()
        throw new MoveError('other_team', `On Slatebox Cloud ${record.report.into.name || 'another team'} is your team right now, not the one this team moved to. Switch teams there, then try again.`, 409)
      }
      const checked = verify(end?.counts, record.report)
      await flows.set(flow._id, {
        importId: result.importId,
        state: record.state === 'confirmed' ? 'moved' : 'review',
        progress: { bytes },
        report: { team: record.report?.team?.name ?? live.team?.name ?? null, into: ticket.into || null, duplicate: Boolean(result.duplicate), ...(typeof record.report?.note === 'string' && { note: record.report.note }), ...(again && record.report?.into?.name && { intoName: record.report.into.name }) },
        verify: checked,
        others: Math.max(0, (record.report?.people || []).filter((person) => person.email && !person.turnedOff).length - 1),
        // whose place there becomes the mover's, in Cloud's own sentence: read before Make it live
        yourPlace: !again && typeof record.yourPlace?.says === 'string' ? { place: record.yourPlace.place, says: record.yourPlace.says } : null,
        ...(record.state === 'confirmed' && { waits: whoWaits(record.seats), scoresWait: ownScores(record.seats) }),
        // (its administrator reads what was left out here; a move from before that is told by the notice)
        ...(!again && { told: true }),
        ...(record.state === 'confirmed' && { cloudUrl: cloud.origin + '/' }),
        updatedAt: now(),
      })
      if (record.state === 'confirmed') await wentLive(flow)
      return
    }
    // Uploaded earlier (a resume after a new sign-in): Cloud says where it stands.
    const record = await cloud.getMove(token, live.importId)
    if (record.state === 'confirmed') {
      await flows.set(flow._id, { state: 'moved', cloudUrl: cloud.origin + '/', waits: whoWaits(record.seats), scoresWait: ownScores(record.seats), updatedAt: now() })
      await wentLive(flow)
      return
    }
    if (record.state === 'discarded' || record.state === 'failed') {
      await flows.set(flow._id, { importId: null, keys: { ...live.keys, start: randomUUID(), confirm: randomUUID() }, updatedAt: now() })
      return moveSteps(flow)
    }
    if (live.confirmAsked) return confirmSteps(flow, token)
    await flows.set(flow._id, { state: 'review', failure: null, updatedAt: now() })
  }

  // a move that went live used its payment up (a failure here never undoes the move)
  const spentOnce = () => Promise.resolve().then(() => spent()).catch((error) => log('move payment not cleared', { error: error?.message }))

  const teamUnsaid = () => new MoveError('team_unknown', "Slatebox Cloud didn't say which team these slates would go into, so nothing was added there. Try again later.", 502)

  // Only the account that moved the team may add to what it moved: Cloud shows a move to nobody else. Answers its team there.
  async function sameAccount(token, first) {
    try {
      const record = await cloud.getMove(token, first.importId)
      if (record?.state === 'confirmed') {
        if (!record.teamId) throw teamUnsaid()
        return record.teamId
      }
    } catch (error) {
      if (!['not_found', 'http_404'].includes(error?.code)) throw error
    }
    throw new MoveError('other_account', 'Sign in on Slatebox Cloud with the account that moved this team there. These slates go into the same team.', 409)
  }

  // It went live. A move used its payment up; slates sent again are remembered on their move, so it lists them no more.
  async function wentLive(flow) {
    const done = await flows.get(flow._id)
    if (done.kind !== 'slates') return spentOnce()
    const out = new Set((done.verify?.skipped || []).filter((row) => row.section === 'slates').map((row) => row.id))
    const move = await flows.get(done.first.flowId)
    if (move) await flows.set(move._id, { sentAgain: [...new Set([...(move.sentAgain || []), ...done.slateIds.filter((id) => !out.has(id))])] })
  }

  // who still waits for their place there, each with why, as Cloud says it (team-export/seats.mjs)
  const whoWaits = (seats) => (seats?.waiting?.length || seats?.note ? { note: String(seats.note || ''), waiting: (seats.waiting || []).filter((one) => typeof one === 'string') } : null)

  // the mover's quiz results that wait for an address of theirs, in Cloud's own sentence
  const ownScores = (seats) => (typeof seats?.scoresWait === 'string' ? seats.scoresWait : null)

  async function confirmSteps(flow, given) {
    const token = given || secrets.get(flow._id)?.token
    const live = await flows.get(flow._id)
    await flows.set(flow._id, { state: 'confirming', updatedAt: now() })
    const done = await cloud.confirmMove(token, live.importId, live.invite, live.keys.confirm)
    secrets.delete(flow._id)
    await flows.set(flow._id, { state: 'moved', cloudUrl: cloud.origin + '/', invited: done?.invited || null, waits: whoWaits(done?.seats), scoresWait: ownScores(done?.seats), merged: Boolean(done?.merged), updatedAt: now() })
    await wentLive(flow)
  }

  // teamId: the team the panel shows. The whole move is that team's, whichever is current by the time it is exported.
  async function startMove(userId, { replaceWaiting = false, teamId } = {}) {
    await admin(userId)
    const team = await preflight(userId, teamId)
    const latest = await flows.latest('move')
    if (latest && (ACTIVE.includes(latest.state) || (RESUMABLE.includes(latest.state) && (latest.teamId === undefined || latest.teamId === teamId))) && latest.userId === userId) {
      if (RESUMABLE.includes(latest.state) || (latest.state === 'signing_in' && latest.signIn?.expiresAt < now()) || (!running.has(latest._id) && latest.state !== 'review'))
        return resumeMove(userId, latest._id, { replaceWaiting, teamId })
      return view(latest)
    }
    if (latest && ACTIVE.includes(latest.state) && latest.userId !== userId)
      throw new MoveError('move_running', 'Another administrator is moving a team from this server right now.', 409)
    // payment first: nothing is exported, signed in or sent before the seats are paid
    if (!(await paid(userId))) throw new MoveError('payment_required', 'Pay for everyone moving first. Nothing has moved.', 402)
    const flow = { _id: newId(), kind: 'move', state: 'signing_in', userId, teamId: team.teamId, team: team.team, members: (team.seats ?? team.members) + (team.turnedOff?.length ?? 0), slates: team.slates, replaceWaiting, keys: { start: randomUUID(), confirm: randomUUID() }, createdAt: now(), updatedAt: now() }
    await flows.insert(flow)
    return begin(flow)
  }

  async function begin(flow) {
    try {
      await signIn(flow, { scope: MOVE_SCOPE, clients: [SERVER_CLIENT, CLI_CLIENT] })
    } catch (error) {
      await fail(flow, error)
      throw error instanceof MoveError ? error : new MoveError(error.code || 'cloud_refused', cloudWords(error), 502)
    }
    drive(flow, moveSteps)
    return view(await flows.get(flow._id))
  }

  async function resumeMove(userId, flowId, { replaceWaiting, teamId } = {}) {
    await admin(userId)
    const flow = await own(userId, flowId)
    if (flow.userId !== userId) throw new MoveError('not_found', 'There is no such step to follow.', 404)
    if (['moved', 'cancelled'].includes(flow.state) || running.has(flow._id)) return view(flow)
    if (replaceWaiting !== undefined) await flows.set(flow._id, { replaceWaiting: Boolean(replaceWaiting) })
    // one started before moves kept their team: the one the panel shows now
    if (flow.teamId === undefined && teamId) await flows.set(flow._id, { teamId })
    if (!secrets.get(flow._id)?.token) {
      await signIn(flow, { scope: MOVE_SCOPE, clients: [SERVER_CLIENT, CLI_CLIENT] })
    } else await flows.set(flow._id, { failure: null, updatedAt: now() })
    drive(flow, moveSteps)
    return view(await flows.get(flow._id))
  }

  // ------------------------------------------------------------------ slates again, after a move

  const leftIds = (move) => [...new Set((move.verify?.skipped || []).filter((row) => row?.section === 'slates' && typeof row.id === 'string').map((row) => row.id))]

  // The team here a finished move was of. One from before moves kept it: the team its left-out slates are in, all of them.
  async function teamOfMove(move) {
    if (move.teamId) return move.teamId
    const ids = leftIds(move)
    const teams = ids.length ? await teamsOfSlates(ids) : []
    if (teams.length !== 1 || !teams[0]) return null
    await flows.set(move._id, { teamId: teams[0] })
    return teams[0]
  }

  // The last move this administrator finished of the team they are in now, or null: only they read what it left out and send it
  // again. strict: a refusal that says why instead.
  async function finished(userId, { strict = false } = {}) {
    const here = await teamOf(userId)
    const moves = (await flows.moved(userId)).filter((move) => move.importId)
    let other = null
    for (const move of moves) {
      const teamId = await teamOfMove(move)
      if (teamId && teamId === here) return { ...move, teamId }
      if (teamId) other ||= move
    }
    if (!strict) return null
    if (other) throw switchTo(other)
    if (moves.length) throw new MoveError('team_unknown', "This server can't tell which team these slates belong to, so nothing was sent.", 409)
    throw new MoveError('not_moved', 'No team of yours has moved to Slatebox Cloud from this server yet.', 409)
  }
  const switchTo = (flow) => new MoveError('team_switched', `These slates belong to ${flow.team?.name || 'another team of yours'}. Switch to that team on this server, then try again.`, 409)
  // asked again when the slates leave
  async function inTeam(flow) {
    if (!flow.teamId || (await teamOf(flow.userId)) !== flow.teamId) throw switchTo(flow)
  }

  /**
   * The slates a finished move left out, or null: { total, known, slates: [{ _id, name }], more, team, notice, flow }.
   * slates: those of them the caller may open now, by name. known: the move kept every one of them; a move from before names were
   * kept has the first 20 only, and then the person picks from findSlates. notice: not told yet (closeNotice). flow: the last
   * sending, still open.
   */
  async function leftSlates(userId) {
    await admin(userId)
    const move = await finished(userId)
    if (!move) return null
    const sent = new Set(move.sentAgain || [])
    const all = leftIds(move)
    const amount = Math.max(all.length, move.verify?.sections?.slates?.skipped || 0)
    const known = all.length >= amount
    const ids = all.filter((id) => !sent.has(id))
    const total = known ? ids.length : Math.max(ids.length, amount - sent.size)
    const { slates, more } = ids.length ? await listSlates(userId, move.teamId, { ids }) : { slates: [], more: false }
    const last = await flows.latest('slates')
    const open = last && last.userId === userId && last.first?.flowId === move._id && last.state !== 'cancelled' ? last : null
    return { total, known, slates, more, team: move.report?.team || move.team?.name || null, notice: total > 0 && !move.told && !move.noticeClosedAt, flow: view(open) }
  }

  /** The slates of the caller's team by name, to pick from: { slates, more }. */
  async function findSlates(userId, search = '') {
    await admin(userId)
    const move = await finished(userId, { strict: true })
    return listSlates(userId, move.teamId, { search })
  }

  async function closeNotice(userId) {
    await admin(userId)
    const move = await finished(userId)
    if (move) await flows.set(move._id, { noticeClosedAt: now() })
  }

  /** Sends these slates to the team the move made. Nothing shows there before confirmMove, as in a move. */
  async function startSlates(userId, ids, { replaceWaiting = false } = {}) {
    await admin(userId)
    const move = await finished(userId, { strict: true })
    const wanted = [...new Set(ids)]
    if (!wanted.length) throw new MoveError('no_slates', 'Pick a slate to send.')
    if (wanted.length > AT_ONCE) throw new MoveError('too_many', `Send at most ${AT_ONCE} slates at a time.`)
    const last = await flows.latest('slates')
    if (last && ACTIVE.includes(last.state) && (last.userId !== userId || running.has(last._id) || last.state === 'review')) {
      if (last.userId === userId) return view(last)
      throw new MoveError('move_running', 'Another administrator is sending slates from this server right now.', 409)
    }
    if (!(await listSlates(userId, move.teamId, { ids: wanted })).slates.length) throw new MoveError('no_slates', 'None of these slates is one you can open now, so nothing was sent.', 409)
    const flow = { _id: newId(), kind: 'slates', state: 'signing_in', userId, teamId: move.teamId, team: move.team, slates: wanted.length, slateIds: wanted, first: { flowId: move._id, importId: move.importId }, replaceWaiting, keys: { start: randomUUID(), confirm: randomUUID() }, invite: false, createdAt: now(), updatedAt: now() }
    await flows.insert(flow)
    return begin(flow)
  }

  /** Make it live on Cloud (the administrator's yes), inviting the others or not. */
  async function confirmMove(userId, flowId, { invite = true } = {}) {
    await admin(userId)
    const flow = await own(userId, flowId)
    if (flow.userId !== userId) throw new MoveError('not_found', 'There is no such step to follow.', 404)
    if (flow.state === 'moved') return view(flow)
    if (flow.state !== 'review' && !(RESUMABLE.includes(flow.state) && flow.importId)) throw new MoveError('not_ready', 'The move is not ready to go live yet.', 409)
    await flows.set(flow._id, { invite: flow.kind === 'move' && Boolean(invite), confirmAsked: true, failure: null, updatedAt: now() })
    if (!secrets.get(flow._id)?.token) {
      // The sign-in ended (an hour) or the server restarted: sign in again, then confirm.
      await signIn(flow, { scope: MOVE_SCOPE, clients: [SERVER_CLIENT, CLI_CLIENT] })
      drive(flow, moveSteps)
    } else {
      await flows.set(flow._id, { state: 'confirming', updatedAt: now() })
      drive(flow, (f) => confirmSteps(f))
    }
    return view(await flows.get(flow._id))
  }

  /** Stops a move. One uploaded but not live is discarded on Cloud; nothing here changes. */
  async function cancel(userId, flowId) {
    await admin(userId)
    const flow = await own(userId, flowId)
    if (['moved', 'cancelled'].includes(flow.state)) return view(flow, userId)
    const token = secrets.get(flow._id)?.token
    // Said first, so a step still running sees it and stops without writing over it.
    await flows.set(flow._id, { state: 'cancelled', signIn: null, failure: null, updatedAt: now() })
    aborts.get(flow._id)?.abort()
    if (flow.importId && token) await cloud.discardMove(token, flow.importId).catch(() => {})
    secrets.delete(flow._id)
    return view(await flows.get(flow._id), userId)
  }

  async function follow(userId, flowId) {
    await admin(userId)
    const flow = typeof flowId === 'string' && /^[a-f0-9]{24}$/.test(flowId) ? await flows.get(flowId) : null
    if (!flow || !KINDS.includes(flow.kind)) throw new MoveError('not_found', 'There is no such step to follow.', 404)
    // A sign-in nobody approved in time.
    if (flow.state === 'signing_in' && flow.signIn?.expiresAt < now() - 5000 && !running.has(flow._id)) {
      await flows.set(flow._id, { state: 'failed', signIn: null, failure: { code: 'expired_token', message: CLOUD_WORDS.expired_token }, updatedAt: now() })
      return view(await flows.get(flow._id), userId)
    }
    // The server restarted mid-way: the in-memory token is gone, so it needs a new sign-in.
    if (ACTIVE.filter((state) => state !== 'review').includes(flow.state) && !running.has(flow._id) && !secrets.has(flow._id)) {
      await flows.set(flow._id, { state: 'needs_sign_in', signIn: null, failure: { code: 'sign_in_ended', message: 'This server restarted while it worked. Sign in again to go on from where it stopped.' }, updatedAt: now() })
      return view(await flows.get(flow._id), userId)
    }
    return view(flow, userId)
  }

  return {
    startMove,
    startSlates,
    leftSlates,
    findSlates,
    closeNotice,
    resumeMove,
    confirmMove,
    cancel,
    follow,
    latest: async (userId) => {
      await admin(userId)
      const flow = await flows.latest('move')
      const shown = view(flow, userId)
      // one that stopped, of another team than the one they are in now: only that team's can go on (startMove)
      const otherTeam = shown && RESUMABLE.includes(flow.state) && flow.teamId !== undefined && flow.teamId !== (await teamOf(userId))
      return otherTeam ? { ...shown, otherTeam } : shown
    },
    // for tests: wait until no flow is running
    idle: async () => {
      while (running.size) await new Promise((resolve) => setTimeout(resolve, 5))
    },
  }
}
