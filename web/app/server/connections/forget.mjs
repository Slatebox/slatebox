// What Slatebox holds only because of one connected app, removed once that connection is over. MIT, runs without Meteor
// (scripts/forget-app.test.mjs); ended.mjs says when, meteor.js is the Meteor side.
//
// A connection is one slateApiTokens row; its _id is the tokenId its records carry. What goes:
//   change receipts (slateOperationRuns), answers kept for retries (apiIdempotencyRecords), script-run records and
//   confirmations (execRuns, execConfirmations), suggestions nobody kept and the app's edit-directly switches
//   (agentSuggestions, agentSlateControls), the tasks it asked for (agentTasks) with what our own agent left waiting for
//   them, its pointer on a slate (agentPresence), cards and invitations waiting for the person (pendingChatCards,
//   slateEmailInvites), project tidy-ups nobody applied (projectReorgs), course drafts and the files read for them
//   (courseDrafts, courseResources), short-lived view and download tickets, and its sign-in leftovers.
// What stays, without the app's id or name where the record had them: suggestions somebody kept, tasks somebody else
// took part in, what the person wrote in a task themselves (the task is closed and none of the app's words are left), invitations already sent, a draft somebody else worked on, a tidy-up somebody applied, the slate's save
// log (a row per save; the slate's own history needs it). Nothing here reads or writes a slate, a note, a comment, a
// presentation, a published course or a share link. The team activity log is the team's record and is left alone.
//
// Every step may be run again: it finds what is left and does that. Work is done `batch` rows at a time with `beat`
// between, so a long one never holds the database and a server that stops leaves the rest for the next run. Every change
// names the connection (or a row read a moment before, unchanged since), so no other app's or person's record is met.
import { OPEN_STATES, SLATEBOX_AGENT, personWrote } from '../agents/agentTasks.mjs'
import { uploadKeysIn } from '../common/upload-removal.mjs'
import { DRAFT_QUIET_MS, KEEPING_MS } from './why.mjs'

export const FORGET_BATCH = 100
/** A receipt this young may still be on its way to an open canvas: the first pass only empties it. */
export const RECEIPT_REACHES_MS = 10 * 60_000
/** What an open canvas draws a receipt with (slate-operation-runs.mjs runFields), what finds the row again, and which notes a
 * restored version changed, by id: a page that has not read it yet saves by that (slate-versions/restored.mjs). */
const RECEIPT_DRAWN = ['userId', 'tokenId', 'slateId', 'slateShareId', 'plan', 'revision', 'putBack', 'restored', 'createdAt', 'expiresAt']
const AN_AGENT = 'An agent'
const TASK_ENDED = 'The app that asked for this was disconnected.'

// Rows that go whole, by the field that names the connection.
const WHOLE = [
  ['apiIdempotencyRecords', 'subject'],
  ['execRuns', 'subject'],
  ['execConfirmations', 'subject'],
  ['mcpSlateViews', 'tokenId'],
  ['exportFiles', 'tokenId'],
]
const SIGN_IN = [
  ['oauthRefreshFamily', 'tokenId'],
  ['oauthRequests', 'tokenId'],
  ['pendingChatCards', 'by.tokenId'],
]

/**
 * collection(name): a MongoDB driver collection.
 * agentIdOf(tokenId, slateId): the id a connection's agent has on a slate (presence/agentPresence.mjs agentKeyFor).
 * releaseUploads(keys): the upload-removal queue, told of files nothing names any more.
 * removePreviewSlates(ids): the private preview slates of a course draft (learn/course-publish.mjs removeSlates).
 * more(): steps other code adds, each async ({ tokenId, userId }, { collection, idsOf, inBatches }) (enterprise).
 */
export function createForgetter({
  collection, agentIdOf, releaseUploads = async () => {}, removePreviewSlates = async () => {}, more = () => [], now = Date.now, batch = FORGET_BATCH,
}) {
  const idsOf = async (name, selector) => (await collection(name).find(selector, { projection: { _id: 1 } }).toArray()).map((row) => row._id)

  async function inBatches(ids, beat, act) {
    for (let i = 0; i < ids.length; i += batch) {
      await beat()
      await act(ids.slice(i, i + batch))
    }
  }

  const removeWhole = async (list, tokenId, beat) => {
    for (const [name, field] of list) {
      const own = { [field]: tokenId }
      await inBatches(await idsOf(name, own), beat, (ids) => collection(name).deleteMany({ _id: { $in: ids }, ...own }))
    }
  }

  // The agent's switches on these slates (edits directly, and who allowed it).
  async function dropControls(tokenId, slateIds) {
    for (const slateId of new Set(slateIds)) {
      if (typeof slateId !== 'string' || !slateId) continue
      const agentId = await agentIdOf(tokenId, slateId)
      const paths = [`modes.${agentId}`, `modeBy.${agentId}`]
      await collection('agentSlateControls').updateOne({ _id: slateId, $or: paths.map((path) => ({ [path]: { $exists: true } })) }, { $unset: Object.fromEntries(paths.map((path) => [path, ''])) })
    }
  }

  // Suggestions name an agent, never a connection: the person's are read and the agent's id worked out for each slate.
  async function mineOf(name, field, tokenId, userId) {
    const rows = await collection(name).find({ ownerId: userId }, { projection: { _id: 1, slateId: 1, [field]: 1 } }).toArray()
    const known = new Map()
    const mine = []
    for (const row of rows) {
      if (!row.slateId) continue
      if (!known.has(row.slateId)) known.set(row.slateId, await agentIdOf(tokenId, row.slateId))
      if (row[field] === known.get(row.slateId)) mine.push(row)
    }
    return mine
  }

  // One suggestion: gone, or, when somebody kept some of it, down to what they kept (and may still undo). One somebody is
  // keeping right now (keepingAt: written before the slate is saved, and it moves the rev) is left for the last pass.
  async function forgetSuggestion(_id, final) {
    const actions = collection('agentSuggestions')
    for (let tries = 0; tries < 5; tries += 1) {
      const doc = await actions.findOne({ _id })
      if (!doc) return
      if (doc.keepingAt && new Date(doc.keepingAt).getTime() > now() - KEEPING_MS) {
        if (final) throw new Error('a suggestion is being kept')
        return
      }
      const items = Array.isArray(doc.items) ? doc.items : []
      const kept = items.filter((item) => item.state === 'kept')
      const settingsHeld = 'settings' in doc && !doc.settingsApplied
      if (kept.length && kept.length === items.length && doc.agentRemovedAt && !doc.folds?.length && !settingsHeld) return
      const asRead = { _id, rev: doc.rev ?? null }
      const done = kept.length
        ? (await actions.updateOne(asRead, {
          $set: { items: kept, folds: [], runId: null, agentRemovedAt: doc.agentRemovedAt || new Date(now()), updatedAt: new Date(now()) },
          $unset: { foldsLostAt: '', ...(settingsHeld && { settings: '', settingsApplied: '' }) },
          $inc: { rev: 1 },
        })).matchedCount
        : (await actions.deleteOne(asRead)).deletedCount
      if (!done) continue
      const still = uploadKeysIn(kept)
      const keys = [...uploadKeysIn([items, doc.folds || [], doc.settings || null])].filter((key) => !still.has(key))
      if (keys.length) await releaseUploads(keys)
      return
    }
    throw new Error('a suggestion kept changing')
  }

  async function forgetSuggestions(tokenId, userId, beat, final) {
    if (!userId) return
    const mine = await mineOf('agentSuggestions', 'agentId', tokenId, userId)
    await inBatches(mine, beat, async (rows) => {
      await dropControls(tokenId, rows.map((row) => row.slateId))
      for (const row of rows) await forgetSuggestion(row._id, final)
    })
    for (const row of await mineOf('agentPresence', 'agentKey', tokenId, userId)) await collection('agentPresence').deleteOne({ _id: row._id, ownerId: userId })
  }

  async function forgetReceipts(tokenId, beat, final) {
    const runs = collection('slateOperationRuns')
    let left = 0
    await inBatches(await idsOf('slateOperationRuns', { tokenId }), beat, async (ids) => {
      const rows = await runs.find({ _id: { $in: ids }, tokenId }, { projection: { _id: 1, slateId: 1, createdAt: 1 } }).toArray()
      await dropControls(tokenId, rows.map((row) => row.slateId))
      const young = final ? [] : rows.filter((row) => new Date(row.createdAt).getTime() > now() - RECEIPT_REACHES_MS)
      const kept = new Set(young.map((row) => row._id))
      left += kept.size
      await runs.deleteMany({ _id: { $in: rows.map((row) => row._id).filter((id) => !kept.has(id)) }, tokenId })
      for (const { _id } of young) {
        const doc = await runs.findOne({ _id, tokenId })
        if (doc) await runs.replaceOne({ _id, tokenId }, Object.fromEntries(RECEIPT_DRAWN.filter((key) => key in doc).map((key) => [key, doc[key]])))
      }
    })
    return left
  }

  // What one agent did under one id: the app's own, or our agent's on a task the app asked for. → the receipts it left
  // for the last pass
  async function forgetAgent(tokenId, userId, beat, final) {
    await forgetSuggestions(tokenId, userId, beat, final)
    const left = await forgetReceipts(tokenId, beat, final)
    await removeWhole(WHOLE, tokenId, beat)
    return left
  }

  // Whether anyone but this app (and our agent, working for it) had a part in a task it asked for.
  function sharedTask(task, tokenId, userId) {
    const claim = task.claim && new Date(task.claim.until).getTime() > now() ? task.claim.key : null
    return (task.assignedBy && task.assignedBy !== userId)
      || (claim && claim !== 'token:' + tokenId && claim !== SLATEBOX_AGENT.key)
      || (task.log || []).some((entry) => (entry.tokenId ? entry.tokenId !== tokenId : entry.userId && entry.userId !== userId))
  }

  // remember(taskId): kept until the last pass, which looks once more for what our own agent, already at work on the task
  // when it went, saved for it afterwards.
  async function forgetTasks(tokenId, userId, beat, final, remember) {
    const tasks = collection('agentTasks')
    const key = 'token:' + tokenId
    const touched = { $or: [{ 'askedBy.tokenId': tokenId }, { 'claim.key': key }, { 'log.tokenId': tokenId }] }
    for (const _id of await idsOf('agentTasks', touched)) {
      await beat()
      let settled = false
      for (let tries = 0; tries < 5 && !settled; tries += 1) {
        const task = await tasks.findOne({ _id })
        if (!task) break
        const asked = task.askedBy?.tokenId === tokenId
        const asRead = { _id, rev: task.rev ?? null }
        if (asked && !sharedTask(task, tokenId, userId)) {
          await remember(_id)
          // what our agent did for it goes first: the task's id is how it is found
          const left = await forgetAgent('agent:slatebox:' + _id, userId, beat, final)
          const own = (task.log || []).filter((entry) => personWrote(entry, userId))
          settled = left || own.length
            // the last pass needs the task's id for what is left, and what the person wrote is theirs: it is closed, with
            // none of the app's words (our agent stops)
            ? Boolean((await tasks.updateOne(asRead, {
              $set: { status: OPEN_STATES.includes(task.status) ? 'canceled' : task.status, claim: null, text: TASK_ENDED, log: own, askedBy: { userId, label: AN_AGENT, ...(left && { tokenId }) } },
              $unset: { waiting: '', held: '' },
              $inc: { rev: 1 },
            })).matchedCount)
            : Boolean((await tasks.deleteOne(asRead)).deletedCount)
          continue
        }
        // someone else's work too: it stays, and the app's name and id come off it, as does its hold on it
        const holds = task.claim?.key === key
        settled = Boolean((await tasks.updateOne(asRead, {
          $set: {
            ...(asked && { askedBy: { userId: task.askedBy.userId, label: AN_AGENT } }),
            log: (task.log || []).map(({ tokenId: by, ...entry }) => (by === tokenId ? { ...entry, by: AN_AGENT } : { ...entry, ...(by && { tokenId: by }) })),
            ...(holds && { claim: null, ...(task.status === 'working' && { status: 'submitted' }) }),
          },
          $inc: { rev: 1 },
        })).matchedCount)
      }
      if (!settled && await tasks.findOne({ _id })) throw new Error('a task kept changing')
    }
  }

  async function forgetInvitations(tokenId, beat) {
    const invites = collection('slateEmailInvites')
    const own = { 'by.tokenId': tokenId }
    await inBatches(await idsOf('slateEmailInvites', own), beat, async (ids) => {
      await invites.deleteMany({ _id: { $in: ids }, ...own, state: 'pending' })
      // sent, declined or on its way: the row counts against the person's daily limit and goes by its own date
      await invites.updateMany({ _id: { $in: ids }, ...own, state: { $nin: ['pending', 'sending'] } }, { $unset: { 'by.tokenId': '', 'by.name': '', key: '' } })
    })
  }

  async function forgetTidyUps(tokenId, beat) {
    const reorgs = collection('projectReorgs')
    const own = { $or: [{ tokenId }, { requestBy: tokenId }] }
    await inBatches(await idsOf('projectReorgs', own), beat, async (ids) => {
      await reorgs.deleteMany({ _id: { $in: ids }, ...own, status: { $in: ['drafting', 'proposed', 'discarded', 'failed'] } })
      // applied: how the project's people undo it, so it stays its 90 days
      await reorgs.updateMany({ _id: { $in: ids }, ...own, status: { $in: ['applied', 'undone'] } }, { $unset: { tokenId: '', requestBy: '', requestKey: '', fingerprint: '' } })
    })
  }

  // A draft that is being written (somebody's words, or our agent still building from them) is left for the last pass, with
  // the files read for it, and that one waits until it has been quiet. → whether one is
  async function forgetCourseWork(tokenId, userId, beat) {
    let writing = false
    const drafts = collection('courseDrafts')
    for (const _id of await idsOf('courseDrafts', { tokenId })) {
      await beat()
      const unpublished = { _id, tokenId, publishedAt: null, itemId: null }
      const draft = await drafts.findOne(unpublished)
      if (draft && new Date(draft.updatedAt ?? 0).getTime() > now() - DRAFT_QUIET_MS) { writing = true; continue }
      if (draft) {
        const slateIds = Array.isArray(draft.preview?.slateIds) ? draft.preview.slateIds : []
        if (slateIds.length) await removePreviewSlates(slateIds)
        await drafts.deleteOne({ ...unpublished, rev: draft.rev ?? null })
      }
      await drafts.updateOne({ _id, tokenId }, { $unset: { tokenId: '' } })
    }
    if (writing) return true
    const files = collection('courseResources')
    for (const _id of await idsOf('courseResources', { tokenId })) {
      await beat()
      const used = await drafts.findOne({ userId, 'resources.resourceId': _id }, { projection: { _id: 1 } })
      if (!used) await files.deleteOne({ _id, tokenId, cited: { $ne: true } })
      await files.updateOne({ _id, tokenId }, { $unset: { tokenId: '' } })
    }
    return false
  }

  async function forgetInSaveLog(tokenId, beat) {
    const own = { 'actor.tokenId': tokenId }
    await inBatches(await idsOf('slateEvents', own), beat, (ids) => collection('slateEvents').updateMany({ _id: { $in: ids }, ...own }, { $unset: { 'actor.tokenId': '', 'actor.tokenName': '' } }))
  }

  /**
   * Remove what is held only because of this connection. userId: whose it is. final: the last pass, when nothing the app
   * sent can still be on its way. remember(taskId): a task of the app's that goes now; tasks: the ones an earlier pass
   * told it. beat(): called between batches (renew a lease, breathe); a throw stops the work, and
   * the next run goes on from there.
   */
  return async function forget({ tokenId, userId }, { final = false, beat = async () => {}, tasks = [], remember = async () => {} } = {}) {
    if (typeof tokenId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(tokenId) || typeof userId !== 'string' || !userId) throw new Error('forget needs a connection and its person')
    await forgetTasks(tokenId, userId, beat, final, remember)
    if (final) for (const taskId of tasks) await forgetAgent('agent:slatebox:' + taskId, userId, beat, final)
    await forgetAgent(tokenId, userId, beat, final)
    await removeWhole(SIGN_IN, tokenId, beat)
    await forgetInvitations(tokenId, beat)
    await forgetTidyUps(tokenId, beat)
    const writing = await forgetCourseWork(tokenId, userId, beat)
    await forgetInSaveLog(tokenId, beat)
    for (const step of more()) await step({ tokenId, userId }, { collection, idsOf, inBatches: (ids, act) => inBatches(ids, beat, act) })
    if (writing && final) throw new Error('a course draft is being written')
  }
}
