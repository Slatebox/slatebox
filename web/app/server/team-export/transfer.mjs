// Who may export and import, and the one-time addresses the archive travels through. The
// actions (server/actions/team-*.mjs) and the HTTP routes (routes.mjs) both call this.
//
// Export: a team admin (the person, or a token of theirs with team:export) asks for an export
// and gets a download address that works once, for 15 minutes, for that person and team only.
// The archive is written while it downloads. Import: a server administrator (or a token of theirs
// with team:import) asks for an upload address that works once, for an hour; the upload is read
// as it arrives into a new hidden team. A ticket is stored by its hash only.
//
// Move: the owner of a team (or someone in no team yet) moves a team here themselves, without an
// administrator of this server: Slatebox Cloud to their own server, or their own server to Cloud.
// They ask for a move address (one hour, single use), upload the archive (within MOVE_LIMITS), read
// the report, and confirm or discard it. Only they see or act on their move. The archive lands in
// the same hidden team an administrator's import makes; confirming makes it theirs (import-core
// confirmMove). The other people are invited only when the mover asks (then, or later with
// inviteMoved). Nobody at this server reviews a move first: the size limit and the hostile-archive
// checks hold, a person starts at most MOVES_PER_DAY moves a day, and every step is written to the
// administrators' audit (audit) and listed with the imports.
import { createHash, randomBytes } from 'node:crypto'
import { readArchive, writeArchive, checkPassphrase, MIN_PASSPHRASE } from './archive.mjs'
import { LIMITS, versionFor } from './format.mjs'
import { answersNeedPassphrase, resultsNeedPassphrase, RESULTS_OLDER_COMMAND } from '../../imports/api/common/team-move-words.mjs'
import { ImportError } from './import-core.mjs'
import { addressesOf } from './seats.mjs'
import { emailInviteRefusal } from '../sharing/sharing-refusal.mjs'
import { everyTeam } from '../teams/named-team.mjs'

// A passphrase that is not plain ASCII cannot travel in a header as text: this header carries it
// as base64url of its UTF-8 bytes (routes.mjs).
export const PASSPHRASE_HEADER_BASE64 = 'Slatebox-Export-Passphrase-Base64'
// "apart": the caller does not keep the passphrase beside the file. Without it a file holds no quiz scores (startExport).
export const PASSPHRASE_APART = 'Slatebox-Passphrase-Kept'
export const EXPORT_TICKET_MS = 15 * 60 * 1000
export const IMPORT_TICKET_MS = 60 * 60 * 1000
export const MOVE_TICKET_MS = 60 * 60 * 1000
// A move is self-serve, so it holds less than an administrator's import: 2 GiB uncompressed.
export const MOVE_LIMITS = Object.freeze({ ...LIMITS, totalBytes: 2 * 1024 ** 3 })
// Moves a person may start here in a day (each upload counts, confirmed, discarded or failed; the
// same archive sent again does not).
export const MOVES_PER_DAY = 3
// Slates sent once more after a move: how many at a time, and how many a list shows before one searches.
export const SLATES_AGAIN = 500
export const SLATES_LISTED = 200
export const SLATES_ASKED = 1000
const DAY_MS = 24 * 60 * 60 * 1000

const hashTicket = (ticket) => createHash('sha256').update(String(ticket)).digest('hex')
const refused = (status, code, message) => new ImportError(status, code, message)

export function createTicketStore({ collection, now = Date.now, random = randomBytes }) {
  return {
    async issue({ kind, userId, orgId = null, ttlMs, more = {} }) {
      const ticket = random(32).toString('base64url')
      const expiresAt = new Date(now() + ttlMs)
      await collection.insertOne({ ...more, _id: hashTicket(ticket), kind, userId, orgId, createdAt: new Date(now()), expiresAt, usedAt: null })
      return { ticket, expiresAt }
    },
    // Single use: the first request that presents the ticket takes it.
    async redeem(ticket, kind) {
      if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(ticket)) return null
      const _id = hashTicket(ticket)
      const found = await collection.findOne({ _id, kind, usedAt: null })
      if (!found || found.expiresAt.valueOf() <= now()) return null
      const taken = await collection.updateOne({ _id, usedAt: null }, { $set: { usedAt: new Date(now()) } })
      return taken.modifiedCount === 1 ? found : null
    },
  }
}

/**
 * exporter, importer: export-core and import-core. tickets: createTicketStore.
 * loadUser(id) → { _id, orgId, isAnonymous, isOrgOwner, emails } | null. isTeamAdmin(user) and isServerAdmin(userId) → boolean.
 * mayOpen(userId, slateId) → whether that person may open the slate now (listSlates, openSlates; nobody may without it).
 * mayChange(userId, slateId) → whether they may change it: only then do its quiz answers go along (openSlates).
 * signer: { privateKey, publicKey } for the archive's signature, or a function giving it. instance: { origin, name }.
 * audit(entry): one row of the administrators' audit trail ({ type, userId, ... }); movesPerDay: the daily limit.
 */
// cloud() → whether this is Slatebox Cloud: there a mover with no confirmed address has no invitations emailed
// (sharing/sharing-refusal.mjs emailInviteRefusal, as users.invite and invite by email).
export function createTeamTransfer({ exporter, importer, tickets, loadUser, isTeamAdmin, isServerAdmin, slatesShut = async () => false, mayOpen = async () => false, mayChange = async () => false, signer = null, instance, cloud = () => false, limits = LIMITS, moveLimits = MOVE_LIMITS, movesPerDay = MOVES_PER_DAY, audit = async () => {}, now = Date.now, log = () => {} }) {
  const auditRow = (entry) => Promise.resolve(audit(entry)).catch((error) => log('team move audit failed', { type: entry.type, error: error?.message }))
  // inTeam(current): throws unless the caller asked for this team (teams/named-team.mjs)
  async function teamAdmin(userId, { inTeam = everyTeam } = {}) {
    const user = userId && (await loadUser(userId))
    if (user && !user.isAnonymous) inTeam(user.orgId)
    // an export holds every slate of the team: none for an admin whose right does not reach some of them (a school
    // student's, while they are not present staff on that roster: roster/staff-reach.mjs), rather than one missing them
    if (user?.orgId && (await slatesShut(user._id, user.orgId))) throw refused(403, 'team_admin_required', 'This team holds students\' work you cannot open, so it cannot be exported by you.')
    if (!user || user.isAnonymous) throw refused(403, 'forbidden', 'Sign in to export your team.')
    if (!user.orgId) throw refused(404, 'no_team', 'You are not in a team. Export your slates from each slate instead.')
    if (!(await isTeamAdmin(user))) throw refused(403, 'team_admin_required', 'Only a team admin can export everything.')
    return user
  }
  async function serverAdmin(userId) {
    if (!userId || !(await isServerAdmin(userId))) throw refused(403, 'admin_required', 'Only an administrator of this server can import a team.')
  }

  // apart: the passphrase never lies beside the file (the app's own page, where the person types it, and this server's own
  // move). Everyone else says so with the download (PASSPHRASE_APART, which the slatebox command sends since it keeps the two
  // apart), or people's quiz scores are left out: an older command writes the passphrase next to the file.
  async function startExport(userId, { inTeam, apart = false } = {}) {
    const user = await teamAdmin(userId, { inTeam })
    const summary = await exporter.preflight(user.orgId)
    if (!summary) throw refused(404, 'no_team', 'Your team was not found.')
    const { ticket, expiresAt } = await tickets.issue({ kind: 'export', userId: user._id, orgId: user.orgId, ttlMs: EXPORT_TICKET_MS, ...(apart && { more: { apart: true } }) })
    log('team export issued', { userId: user._id, orgId: user.orgId })
    return {
      downloadUrl: new URL('/team-transfer/export/' + ticket, instance.origin).href,
      method: 'POST',
      expiresAt: expiresAt.toISOString(),
      team: summary.team,
      members: summary.members,
      slates: summary.slates,
      quizAnswers: summary.quizAnswers || 0,
      ...(summary.quizAnswers > 0 && { quizAnswersNote: answersNeedPassphrase(summary.quizAnswers) }),
      results: summary.results || 0,
      ...(summary.results > 0 && { resultsNote: resultsNeedPassphrase(summary.results) + (apart ? '' : ` ${RESULTS_OLDER_COMMAND}`) }),
      ...(summary.staysBehind && { staysBehind: summary.staysBehind }),
      passphrase: { minLength: MIN_PASSPHRASE, field: 'passphrase', header: 'Slatebox-Export-Passphrase', headerBase64: PASSPHRASE_HEADER_BASE64 },
      limits: summary.limits,
    }
  }

  // The archive for a download address, or an ImportError. The team admin is checked again: one
  // who left the team, or lost the role, since asking gets nothing.
  // onEnd(end): told the archive's end record ({ lines, bytes, counts }) once it is written (a move
  // from this server compares the counts with what the receiving server made: server/selfhost-options).
  async function openExport(ticket, passphrase, { onEnd = null, apart = false } = {}) {
    const record = await tickets.redeem(ticket, 'export')
    if (!record) throw refused(404, 'ticket_invalid', 'This download address is used or expired. Ask for a new export.')
    const user = await teamAdmin(record.userId)
    if (user.orgId !== record.orgId) throw refused(403, 'team_admin_required', 'You are no longer in the team this export was for.')
    checkPassphrase(passphrase, { writing: true })
    const team = await exporter.preflight(record.orgId)
    const skipped = []
    const stamp = new Date(now()).toISOString()
    // Quiz answers go only in an encrypted archive; the head says when they were left out for want of a passphrase.
    const quizzes = team?.quizAnswers || 0
    const answers = Boolean(passphrase) && quizzes > 0
    // People's quiz results: the same, and only for a caller that keeps the passphrase apart from the file (startExport).
    const keptApart = record.apart === true || apart === true
    const scores = Boolean(passphrase) && keptApart && team?.results > 0
    const noScores = !(team?.results > 0) ? 'none' : passphrase ? 'update_command' : 'needs_passphrase'
    const stream = writeArchive(exporter.records(record.orgId, { skipped, answers, scores }), {
      head: { version: versionFor({ quizAnswers: answers, results: scores, heldWords: team?.heldWords > 0, guardedLinks: team?.guardedLinks > 0 }), results: scores ? 'included' : noScores, quizAnswers: answers ? 'included' : quizzes ? 'needs_passphrase' : 'none', createdAt: stamp, source: { instance: instance.origin, name: instance.name, team: team?.team?.name ?? '' }, encrypted: Boolean(passphrase), turnedOff: true, ...(exporter.classMarks && { classMarks: true }) },
      passphrase: passphrase || null,
      signer: typeof signer === 'function' ? signer() : signer,
      limits,
      onEnd: (end) => {
        log('team export written', { orgId: record.orgId, lines: end.lines, bytes: end.bytes })
        onEnd?.(end)
      },
    })
    const slug = String(team?.team?.name || 'team').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'team'
    return { stream, filename: `${slug}-${stamp.slice(0, 10)}.${passphrase ? 'sbxteam' : 'sbxteam.gz'}` }
  }

  // Some slates of the caller's team, sent once more to the team they moved to (server/selfhost-options): the same checks as an
  // export, and only slates they may open, asked here and again at the moment of sending.
  async function mine(user, slates, most = Infinity) {
    const open = []
    for (const slate of slates) {
      if (open.length >= most) break
      if (await mayOpen(user._id, slate._id)) open.push(slate)
    }
    return open
  }
  /** → { slates: [{ _id, name }], more } by name. ids: only these; search: words in the name. more: search to find the rest. */
  async function listSlates(userId, { ids = null, search = '', inTeam } = {}) {
    const user = await teamAdmin(userId, { inTeam })
    // the list is cut after asking what may be opened, so slates they can't open never hide those they can
    const found = await exporter.slatesOf(user.orgId, { ids: ids && ids.slice(0, SLATES_AGAIN), search, limit: SLATES_ASKED + 1 })
    const open = await mine(user, found.slice(0, SLATES_ASKED), SLATES_LISTED + 1)
    return { slates: open.slice(0, SLATES_LISTED), more: open.length > SLATES_LISTED || found.length > SLATES_ASKED }
  }
  /** The archive of these slates alone, encrypted. */
  async function openSlates(userId, ids, passphrase, { onEnd = null, inTeam } = {}) {
    const user = await teamAdmin(userId, { inTeam })
    if (!passphrase) throw refused(400, 'passphrase_required', 'These slates only leave this server encrypted.')
    checkPassphrase(passphrase, { writing: true })
    const wanted = [...new Set(ids)].slice(0, SLATES_AGAIN)
    const open = (await mine(user, await exporter.slatesOf(user.orgId, { ids: wanted }))).map((slate) => slate._id)
    if (!open.length) throw refused(409, 'no_slates', "None of these slates is one you can open now, so nothing was sent.")
    const team = await exporter.preflight(user.orgId)
    // these slates' quiz answers come along (this file is always encrypted); people's scores don't, for nobody comes with it
    // but only of slates they may change: whoever may only look at a quiz isn't shown its answers here either
    const answersOf = []
    for (const id of open) if (await mayChange(user._id, id)) answersOf.push(id)
    const answers = await exporter.quizzesOn(user.orgId, answersOf) > 0
    const held = await exporter.heldOn(user.orgId, open) > 0
    const guarded = await exporter.guardedOn(user.orgId, open) > 0
    return writeArchive(exporter.records(user.orgId, { only: { sender: user._id, ids: open, closed: wanted.filter((id) => !open.includes(id)), answersOf }, answers }), {
      head: { version: versionFor({ quizAnswers: answers, heldWords: held, guardedLinks: guarded }), quizAnswers: answers ? 'included' : 'none', createdAt: new Date(now()).toISOString(), source: { instance: instance.origin, name: instance.name, team: team?.team?.name ?? '' }, encrypted: true, ...(exporter.classMarks && { classMarks: true }) },
      passphrase,
      signer: typeof signer === 'function' ? signer() : signer,
      limits,
      onEnd: (end) => {
        log('team slates written', { orgId: user.orgId, slates: open.length, bytes: end.bytes })
        onEnd?.(end)
      },
    })
  }

  async function startImport(userId) {
    await serverAdmin(userId)
    const { ticket, expiresAt } = await tickets.issue({ kind: 'import', userId, ttlMs: IMPORT_TICKET_MS })
    return {
      uploadUrl: new URL('/team-transfer/import/' + ticket, instance.origin).href,
      method: 'POST',
      contentType: 'application/octet-stream',
      passphraseHeader: 'Slatebox-Export-Passphrase',
      passphraseHeaderBase64: PASSPHRASE_HEADER_BASE64,
      expiresAt: expiresAt.toISOString(),
      maxBytes: limits.totalBytes,
    }
  }

  async function receiveImport(ticket, body, passphrase) {
    const record = await tickets.redeem(ticket, 'import')
    if (!record) throw refused(404, 'ticket_invalid', 'This upload address is used or expired. Ask for a new one.')
    await serverAdmin(record.userId)
    const result = await importer.importArchive(readArchive(body, { passphrase: passphrase || null, limits }), { actorUserId: record.userId })
    log('team import pending', { importId: result.importId, by: record.userId })
    return result
  }

  // Who may move a team here: a signed-in person in no team (the moved team becomes theirs) or the
  // owner of their team (it joins that team).
  async function mover(userId) {
    const user = userId && (await loadUser(userId))
    if (!user || user.isAnonymous) throw refused(403, 'forbidden', 'Sign in to move a team here.')
    if (user.orgId && !(user.isOrgOwner && (await isTeamAdmin(user)))) throw refused(403, 'team_owner_required', 'Only the owner of your team can move a team into it.')
    return user
  }
  // the moved people's invitations are emailed by this server: on Slatebox Cloud, only for a confirmed mover
  const refuseInviteMail = (user) => {
    const refusal = emailInviteRefusal({ user, cloud: cloud() === true })
    if (refusal) throw refused(refusal.status, refusal.code, refusal.message)
  }
  async function ownMove(userId, importId) {
    const found = await importer.get(importId)
    if (!found || !found.move || found.move.actorUserId !== userId) throw refused(404, 'not_found', 'There is no such move.')
    return found
  }

  // At most movesPerDay moves started in the last 24 hours, per person.
  async function underLimit(user) {
    const started = await importer.countMoves(user._id, new Date(now() - DAY_MS))
    if (started < movesPerDay) return
    await auditRow({ type: 'team-move-limit', userId: user._id, started })
    throw refused(429, 'move_limit', `You can move a team here ${movesPerDay} times a day. Try again tomorrow.`)
  }

  async function startMove(userId, { inTeam = everyTeam } = {}) {
    const user = await mover(userId)
    inTeam(user.orgId)
    // an upload whose reading stopped halfway holds nobody up
    for (const importId of await importer.clearStopped(user._id)) await auditRow({ type: 'team-move-discarded', userId: user._id, importId, why: 'upload stopped' })
    const open = (await importer.listMoves(user._id)).find((row) => ['running', 'pending', 'confirming'].includes(row.state))
    if (open) throw refused(409, 'move_pending', {
      running: `The file of a move of yours is still being read (${open._id}). Wait until that is done, or discard it first.`,
      pending: `You have a move waiting (${open._id}). Confirm or discard it first.`,
      confirming: importer.isStopped(open)
        ? `A move of yours stopped on its way live (${open._id}). Confirm it again: it goes on from where it stopped.`
        : `A move of yours is going live right now (${open._id}). Wait a few minutes, then look again.`,
    }[open.state])
    await underLimit(user)
    const { ticket, expiresAt } = await tickets.issue({ kind: 'move', userId: user._id, orgId: user.orgId || null, ttlMs: MOVE_TICKET_MS })
    log('team move issued', { userId: user._id, orgId: user.orgId || null })
    return {
      uploadUrl: new URL('/team-transfer/move/' + ticket, instance.origin).href,
      method: 'POST',
      contentType: 'application/octet-stream',
      passphraseHeader: 'Slatebox-Export-Passphrase',
      passphraseHeaderBase64: PASSPHRASE_HEADER_BASE64,
      expiresAt: expiresAt.toISOString(),
      maxBytes: moveLimits.totalBytes,
      into: user.orgId ? 'your_team' : 'new_team',
    }
  }

  async function receiveMove(ticket, body, passphrase) {
    const issued = await tickets.redeem(ticket, 'move')
    if (!issued) throw refused(404, 'ticket_invalid', 'This upload address is used or expired. Ask for a new one.')
    const user = await mover(issued.userId)
    if ((user.orgId || null) !== (issued.orgId || null)) throw refused(409, 'team_changed', 'Your team changed since you asked to move. Ask again.')
    // Counted again here: addresses asked for in a row are each still one move.
    await underLimit(user)
    const result = await importer.importArchive(readArchive(body, { passphrase: passphrase || null, limits: moveLimits }), {
      actorUserId: user._id,
      move: { intoOrgId: user.orgId || null },
      limits: moveLimits,
    })
    log('team move pending', { importId: result.importId, by: user._id, duplicate: Boolean(result.duplicate) })
    if (!result.duplicate)
      await auditRow({
        type: 'team-move-uploaded', userId: user._id, importId: result.importId, intoOrgId: user.orgId || null,
        teamName: result.report?.team?.name ?? null, source: result.report?.source?.instance ?? null, signerKnown: Boolean(result.report?.source?.signerKnown),
        slates: result.report?.sections?.slates?.created ?? 0, people: (result.report?.people || []).length,
      })
    return withPlace(result, result.importId, user)
  }

  // A move, with whose place becomes the mover's (said before they agree), and once it is live who waits for theirs now.
  async function withPlace(result, importId, user) {
    const yourPlace = await importer.moverPlace(importId, addressesOf(user))
    const waits = await importer.whoStillWaits(importId, addressesOf(user))
    return { ...result, ...(yourPlace && { yourPlace }), ...(waits && { seats: { ...result.seats, ...waits } }) }
  }

  async function confirmMove(userId, importId, { invite = false } = {}) {
    const found = await ownMove(userId, importId)
    const user = await mover(userId)
    // (a new team's owner may be in it already, when it stopped on its way live)
    const theirs = found.move.intoOrgId || (found.state === 'confirming' && user.orgId === found.orgId ? found.orgId : null)
    if ((user.orgId || null) !== theirs)
      throw refused(409, 'team_changed', await importer.mayDiscard(found)
        ? 'Your team changed since this move was uploaded. Discard it and move again.'
        : 'Your team changed since this move began to go live. Go back to the team it goes into, then confirm it again.')
    if (invite) refuseInviteMail(user)
    const result = await importer.confirmMove(importId, { actor: { userId: user._id, emails: addressesOf(user) }, invite })
    log('team move confirmed', { importId, by: user._id, merged: result.merged })
    await auditRow({ type: 'team-move-confirmed', userId: user._id, importId, teamId: result.teamId, merged: Boolean(result.merged), invited: result.invited?.sent ?? 0, library: result.library?.submitted ?? 0 })
    return result
  }

  // The mover invites the moved people later: everyone not invited yet whose address the source
  // had verified (no email: all of them), or one address they checked themselves.
  async function inviteMoved(userId, importId, { email = null } = {}) {
    const found = await ownMove(userId, importId)
    if (found.state !== 'confirmed') throw refused(409, 'not_confirmed', 'Confirm the move before inviting its people.')
    // an invitation gives a place in the team the move made or joined: from its owner, and while they are in it
    const user = await mover(userId)
    if ((user.orgId || null) !== (found.orgId || null)) throw refused(409, 'team_changed', 'You are in another team now. Switch back to the team you moved and try again.')
    refuseInviteMail(user)
    const result = email ? await importer.inviteAddress(importId, email) : await importer.inviteRest(importId)
    await auditRow({ type: 'team-move-invited', userId, importId, ...(email ? { outcome: result.outcome } : { sent: result.invited?.sent ?? 0 }) })
    return result
  }

  // Whether a move or an import stopped on its way, so that its page and its owner know to go on with it.
  const withStopped = (row) => (importer.isStopped(row) ? { ...row, stopped: true } : row)

  const asAdmin = (fn) => async (userId, ...args) => {
    await serverAdmin(userId)
    return fn(...args)
  }
  return {
    // What an export of the caller's team would hold, with the same checks as startExport and no
    // download address (a move from this server asks first: server/selfhost-options).
    async preflight(userId, { inTeam } = {}) {
      const user = await teamAdmin(userId, { inTeam })
      const summary = await exporter.preflight(user.orgId)
      if (!summary) throw refused(404, 'no_team', 'Your team was not found.')
      return { ...summary, teamId: user.orgId }
    },
    startExport,
    openExport,
    listSlates,
    openSlates,
    startImport,
    receiveImport,
    // Moves are listed with the imports, with who moved each team here.
    async listImports(userId) {
      await serverAdmin(userId)
      const rows = await importer.list()
      const names = new Map()
      for (const row of rows) {
        const by = row.move?.actorUserId
        if (!by || names.has(by)) continue
        const user = await loadUser(by)
        names.set(by, (Array.isArray(user?.emails) && user.emails[0]?.address) || by)
      }
      return rows.map((row) => withStopped(row.move ? { ...row, movedBy: names.get(row.move.actorUserId) } : row))
    },
    async getImport(userId, importId) {
      await serverAdmin(userId)
      const found = await importer.get(importId)
      if (!found) throw refused(404, 'not_found', 'There is no such import.')
      return withStopped(found)
    },
    confirmImport: asAdmin((importId, options) => importer.confirm(importId, options)),
    inviteImported: asAdmin((importId, email) => importer.inviteAddress(importId, email)),
    discardImport: asAdmin((importId) => importer.discard(importId)),
    startMove,
    receiveMove,
    confirmMove,
    inviteMoved,
    async getMove(userId, importId) {
      return withPlace(withStopped(await ownMove(userId, importId)), importId, await loadUser(userId))
    },
    async listMoves(userId) {
      if (!userId) throw refused(403, 'forbidden', 'Sign in to see your moves.')
      return (await importer.listMoves(userId)).map(withStopped)
    },
    // Someone with an account here accepts the invitation to join a moved team (import-core acceptJoin).
    async joinMoved(userId, token) {
      const user = userId && (await loadUser(userId))
      if (!user || user.isAnonymous) throw refused(403, 'forbidden', 'Sign in to accept the invitation.')
      const result = await importer.acceptJoin({ token, userId: user._id })
      await auditRow({ type: 'team-move-joined', userId: user._id, importId: result.importId, teamId: result.teamId })
      return result
    },
    async discardMove(userId, importId) {
      await ownMove(userId, importId)
      const result = await importer.discard(importId)
      await auditRow({ type: 'team-move-discarded', userId, importId })
      return result
    },
  }
}
