import { ownName, ownNameQuery, resolveSlateRole, slateVisibility } from './slate-role.mjs'
import { GRANT_FIELDS } from '../sharing/named-access.mjs'
import { openGuardedRows } from '../link-protection/guard.mjs'
import { hasWorkshop, workshopNamesSlate } from '../../imports/api/common/workshop-notes.mjs'
import { countsBoards, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { applySavePatch, isPassedOn, PAGE_FIELDS, validSavePatch, restoreOf, shortOf, WAITED_MS } from '../../imports/api/common/slate-save-patch.mjs'
import { SAVE_NAMES } from '../slate-save-core.mjs'
import { uncheckedPatch, whereStands, wordsUnder } from '../replaced-values.mjs'
import { stillOther, withoutRestored } from '../../imports/api/common/restored-notes.mjs'
import { restoredBetween } from '../slate-versions/restored.mjs'
import { keepLines, linesDecided } from '../../imports/api/common/keep-lines.mjs'
import { readStored, weighWords } from '../common/late-words.mjs'
import { behindOf, isTime, keepSolids, patchOnto, roomKnown, undoMarker } from '../common/older-page-saves.mjs'
import { protectedOptions, retiredFlags } from '../../imports/api/common/protected-options.mjs'
import { isReadersAi } from '../../imports/api/common/makers-words.mjs'

export { protectedOptions }

// The ids the course publisher gives its slates (learn/course-publish.mjs courseSlateId).
const COURSE_SLATE_ID = /^crs[0-9a-f]{21}$/

export function validOptionKey(key) {
  return validKey(key)
}

function validKey(key) {
  return key && !key.includes('.') && !key.startsWith('$') &&
    !key.includes('\0') && !['__proto__', 'constructor', 'prototype'].includes(key)
}

const visibilityFields = ['isPrivate', 'isUnlisted', 'isPublic']
/** What of a slate says who may save it. */
export const projection = { nativeConversationRevision: 1, _id: 1, userId: 1, orgId: 1, shareId: 1, sharingRevision: 1, projectId: 1, 'options.url_name': 1, 'options.learn': 1,
  'creative.model': 1, 'creative.revision': 1, 'creative.trades': 1, nativeCanvasDrawing: 1, boards: 1, boardsRevision: 1 }

/**
 * The notes a canvas save stores on a slate whose notes and cards have traded places
 * (creative.trades, recorded by creativeSlates.play with the revision of each trade). `seen` is the
 * revision the screen had drawn every trade through; a page that does not say (one loaded before
 * this release) is taken to have drawn none. A note that is a card now is never stored; a note a
 * card became that the screen had not drawn yet is kept as stored. Anything else is the screen's: a
 * traded note its person moved or deleted after it was drawn stays so.
 *
 * The record is only as good as its writers: a previous release's server (a rolling deploy) trades
 * without recording it. Its trade back to a note puts the note in the stored drawing, which a trade
 * to a card this release recorded never leaves there: a "card" record whose note the stored drawing
 * holds is older than that drawing, and the note is kept.
 */
async function settleSavedTrades(nodes, trades, seen, storedNodes) {
  if (!trades || typeof trades !== 'object') return nodes
  const ids = new Set(nodes.map(node => node?.options?.id))
  // A record kept under another key names its note (an older note id; see tradeKey).
  const records = Object.entries(trades).map(([key, trade]) => [typeof trade?.id === 'string' ? trade.id : key, trade])
  const carded = records.filter(([id, trade]) => trade?.as === 'card' && ids.has(id)).map(([id]) => id)
  const drewAll = Number.isSafeInteger(seen)
  const unseen = records
    .filter(([id, trade]) => trade?.as === 'note' && (!drewAll || (Number.isSafeInteger(trade.r) && trade.r > seen)) && !ids.has(id)).map(([id]) => id)
  if (!carded.length && !unseen.length) return nodes
  const stored = await storedNodes()
  const storedIds = new Set(stored.map(node => node?.options?.id))
  const cards = new Set(carded.filter(id => !storedIds.has(id)))
  const kept = cards.size ? nodes.filter(node => !cards.has(node?.options?.id)) : nodes
  const back = unseen.map(id => stored.find(node => node?.options?.id === id)).filter(Boolean)
  return back.length ? [...kept, ...back] : kept
}
for (const key of visibilityFields) projection['options.' + key] = 1

// Content writes leave sharing alone. Only a collaborator relies on a mutable grant.
export function sharedSaveConditions(board, userId) {
  if (userId && userId === board.userId) return {}
  const conditions = { sharingRevision: board.sharingRevision ?? null }
  for (const key of visibilityFields) conditions['options.' + key] = board.options?.[key] ?? null
  return conditions
}

// projectRoleOf(board, user, { projectKey }) -> the person's role in the slate's project (drive), the
// slate rule's projectRole (server/projects/access-meteor.js); projectKey is a drive link's key the
// address carried (?p=<key>).
// isLinkUnlocked(grant, user): whether this person entered a protected link's password
// (server/link-protection); without it a password link lets nobody save through it.
//
// roleOf, grantFields: the slate rule and the row fields it reads (common/slate-access.js deckAuthorMayKeep has its own).
//
// apart(a, b) -> whether two people are kept apart (server/blocks): a block takes away every right to the other's slates.
//
// inArchive(board) -> whether the slate sits in a read-only archive (last term's class: projects/project-access.mjs
// slateInArchive): nobody edits it then, its owner included.
export async function canEditNativeSlate({ access, guestViews, slateAdmin = async () => false, projectRoleOf = null, isLinkUnlocked = null, inArchive = null, apart = null, roleOf = resolveSlateRole, grantFields = GRANT_FIELDS, now = Date.now() }, user, board, guestCollaboratorId, routeKey, { projectKey = null, inPage = false } = {}) {
  if (inArchive && board.projectId && await inArchive(board)) return false
  if (user?._id && board.userId === user._id) return true
  if (apart && user?._id && await apart(user._id, board.userId)) return false
  const visibility = slateVisibility(board)
  if (!user?._id && (visibility === 'private' || typeof guestCollaboratorId !== 'string' ||
      !await guestViews.findOne({ guestCollaboratorId, slateId: board._id,
        userId: null, actualGuest: { $ne: false }, timestamp: { $gt: now - 86400000 } }))) return false
  // a team admin's right on it, worked out the one way every door does (roster/staff-reach.mjs slateAdmin)
  const admin = user?._id ? await slateAdmin(user, board) : false
  // on a public slate, the person's own name too (methods/slate-role.mjs ownNameQuery)
  const read = (query) => access.find(query, { projection: { ...grantFields, guard: 1 } }).toArray()
  const own = ownNameQuery(board, user)
  const grants = await openGuardedRows([...await read({ slateId: board._id, type: visibility }), ...ownName(own, own ? await read(own) : [])],
    { user, now, isUnlocked: isLinkUnlocked })
  const invitation = routeKey !== board.shareId && routeKey !== board.options?.url_name ? routeKey : undefined
  // Older clients omit their URL. Existing unsigned admissions can use the
  // sole general edit grant; mixed-grant slates require a specific invitation.
  if (!user?._id && visibility === 'public' && routeKey === undefined) {
    const general = grants.filter(g => !g.userId)
    return general.length === 1 && general[0].slateAccessPermissionId === 'EDIT'
  }
  const projectRole = projectRoleOf && board.projectId ? await projectRoleOf(board, user, { projectKey, inPage }) : null
  return roleOf(board, user, admin, grants, invitation, projectRole) === 'EDIT'
}

// Who a browser save is from, for the event log.
const browserActor = (user, request) => user?._id
  ? { kind: user.isAnonymous ? 'guest' : 'person', userId: user._id }
  : { kind: 'guest', userId: null, ...(typeof request?.guestCollaboratorId === 'string' && { visitor: request.guestCollaboratorId }) }

// The name a browser gives a save that may arrive more than once, and the names of those whose changes it holds
// (slate-save-core.mjs). A page of an earlier release names none, and saves as it did.
const isSaveName = value => typeof value === 'string' && value.length > 0 && value.length <= 80
const saveNames = ({ saveId, covers, kept }) => (isSaveName(saveId)
  ? { saveId, covers: Array.isArray(covers) ? covers.slice(0, SAVE_NAMES).filter(isSaveName) : [], kept: kept === true } : {})

// placeSlate(user, projectId) -> { projectId, orgId }: where a new slate's first save may put it
// (server/projects/place.mjs checkPlacement); request.projectId names the project (/new?projectId=).
// isTrashed({ id, shareId }) -> whether a slate in the trash (server/trash) has that id or share id:
// a first save may take neither, so a deleted slate's address never becomes someone else's slate.
// wasDeleted({ id, shareId }) -> whether a slate deleted for good (server/deleted-slates) had that id
// or share id: a page still open when its slate was deleted (an autosave, an offline save arriving
// late) is refused, never makes the slate again.
const KEPT_WITHIN_MS = 1500
async function inAMoment(kept) {
  let timer
  const late = new Promise((done) => { timer = setTimeout(done, KEPT_WITHIN_MS, []) })
  try { return (await Promise.race([kept, late])) ?? [] } catch { return [] } finally { clearTimeout(timer) }
}

export async function saveNativeSlate({ slates, saveCore, replaced = null, restored = null, keepFor = null, access, guestViews, slateAdmin, projectRoleOf = null, isLinkUnlocked = null, inArchive = null, apart: keptApart = null, isTrashed = null, wasDeleted = null, placeSlate = null, rememberInvitedEdit, recordGuestEdit, denied, now = Date.now() }, user, request, attempt = 0) {
  const snapshot = request?.slate
  const id = snapshot?.options?.id
  if (typeof id !== 'string' || !id.length || !Array.isArray(snapshot.nodes)) throw denied()
  // What the page changed since it last knew what the server held (slate-save-patch.mjs). A page
  // that sends it changes only that; one that does not (a previous release) saves its whole slate.
  const patch = request.patch
  if (patch !== undefined && !validSavePatch(patch)) throw denied()
  const options = Object.fromEntries(Object.entries(snapshot.options).filter(([key]) => validKey(key) && !retiredFlags.includes(key)))
  // A drawing that can't be read is left out of the save, and the page is told in words (plain-stored.mjs drawingsLeft).
  let refused = null
  // `left`: the values it left out, older than an agent's edit (replaced-values.mjs) or than words a teammate wrote who had read them;
  // `apart`: words it replaced that its person had not read (both: common/late-words.mjs).
  let left = []
  let apart = []
  // What others changed on the page that this save did not take, with what the slate holds instead: the page is told.
  let stood = []
  // `over`: notes somebody else had just written in, whose words this save replaced or took away (replaced-values.mjs wordsUnder).
  let over = []
  // ... and those of them whose words are now kept for whoever wrote them (`overKept`: note ids); the page holds the others itself.
  let overKept = []
  // ... on the slate as it was, which is kept for whoever wrote them: a page that closes reads no answer (slate-versions/core.mjs keepFor).
  let under = null
  // Words this page only passed others over are kept now: some may be this person's own, and the page asks (slates.open wordsGone).
  let asksGone = false
  // `behind`: the version put back that this save was stored on and its page doesn't have (heard-changes.mjs).
  let behind = 0
  // `notTaken`: what that version changed, and this page had changed before it knew (restored-notes.mjs).
  let notTaken = null
  // The slate's revision as this save left it, for a page that asks.
  let revisionNow = null
  let storedAs
  const said = () => ({ ...(refused && { refused: refused.message }), ...(left.length && { left }), ...(apart.length && { apart }), ...(stood.length && { stood }), ...(over.length && { over }), ...(overKept.length && { overKept }), ...(asksGone && { asksGone }), ...(behind && { behind }), ...(notTaken && { notTaken }), ...(revisionNow !== null && { revision: revisionNow, ...(storedAs !== undefined && { own: storedAs }) }) })
  const answered = at => (refused || left.length || apart.length || stood.length || over.length || asksGone || behind || revisionNow !== null ? { savedAt: at, ...said() } : at)
  let board = await slates.findOne({ _id: id }, { projection })
  if (!board) {
    if (!user?._id || typeof snapshot.shareId !== 'string' || !snapshot.shareId) throw denied()
    // Its id and its address are its own: never a course's slate id, another slate's address or a sharing link's.
    if (COURSE_SLATE_ID.test(id)) throw denied()
    if (await slates.findOne({ shareId: snapshot.shareId, _id: { $ne: id } }, { projection: { _id: 1 } })) throw denied()
    if (await access.findOne({ accessKey: snapshot.shareId }, { projection: { _id: 1 } })) throw denied()
    if (isTrashed && await isTrashed({ id, shareId: snapshot.shareId })) throw denied()
    if (wasDeleted && await wasDeleted({ id, shareId: snapshot.shareId })) throw denied()
    // A first save into a project: the person must be an editor of it, and the slate is its team's.
    let placed = null
    if (request.projectId !== undefined && request.projectId !== null) {
      if (!placeSlate) throw denied()
      try {
        placed = await placeSlate(user, request.projectId)
      } catch {
        throw denied()
      }
    }
    // A first save makes a private slate at its own address, in no course. Sharing it and the like have actions of their own
    // (protectedOptions, sharing/sharing-refusal.mjs).
    const own = {
      ...Object.fromEntries(Object.entries(options).filter(([key]) => !protectedOptions.has(key))),
      id, ...('shareId' in options && { shareId: snapshot.shareId }), isPrivate: true, isUnlisted: false, isPublic: false,
    }
    const orgId = placed ? placed.orgId : user.orgId
    // Insert only, through the save core (revision 1, search fields, a create event). A racing
    // save must reauthorize against the winning document.
    const made = await saveCore.create({
      row: { _id: id, userId: user._id, ...(orgId && { orgId }), ...(placed?.projectId && { projectId: placed.projectId }),
        shareId: snapshot.shareId, created: now, lastSaved: now, nodes: snapshot.nodes, options: own },
      actor: browserActor(user, request),
      source: 'create',
    })
    if (made.created) {
      refused = made.refused
      // A delete for good that recorded this slate after the check above and finished before this insert
      // (deleted-slates removeForGood) would leave it made again: its record wins, and the slate goes.
      if (wasDeleted && await wasDeleted({ id, shareId: snapshot.shareId })) {
        await slates.deleteOne({ _id: id, shareId: snapshot.shareId, userId: user._id })
        throw denied()
      }
      // (the page that made the slate knows it from there on: what it adds next is its own to take back)
      if (request.asksRevision === true) revisionNow = made.revision ?? null
      return answered(now)
    }
    board = await slates.findOne({ _id: id }, { projection })
    if (!board || board.userId !== user._id || board.shareId !== snapshot.shareId) throw denied()
  }

  if (!await canEditNativeSlate({ access, guestViews, slateAdmin, projectRoleOf, isLinkUnlocked, inArchive, apart: keptApart, now }, user, board, request.guestCollaboratorId, request.routeKey,
    // a save comes from an open page, so the project link they came by counts (projects/arrivals.mjs)
    { projectKey: typeof request.projectKey === 'string' ? request.projectKey : null, inPage: true })) throw denied()

  // A workshop slate is edited by people who have joined it. A visitor who has not joined reads it,
  // the ordinary notes beside the workshop included.
  if (hasWorkshop(board) && !user?._id) throw denied()

  if ((request.nativeConversationRevision ?? 0) !== (board.nativeConversationRevision ?? 0)) throw denied()
  // Every note the canvas sends is the slate's own, whatever it is called. The workshop's lanes
  // and cards are never among them: the engine keeps them out of what it exports, and they are
  // saved as creative.model by creativeSlates.save. A note and a card that traded places are as
  // the server recorded the trade (settleSavedTrades), and a trade saved meanwhile makes this
  // save again on what it left.
  // On a slate of many boards (or one that had many: slate-boards.mjs countsBoards) every board's trades count (each note traded on one board only; the
  // trades of all of them are recorded at the slate's counter for all its boards, slate-boards.mjs).
  const many = countsBoards(board)
  const trades = many ? Object.assign({}, ...slateBoards(board).map(item => item.trades ?? {})) : board.creative?.trades
  // The notes to store are made on the slate as the core reads it, on every attempt: a page that is
  // behind changes the notes it changed and leaves everyone else's as stored.
  // A page that does not know yet which of its room's values are older than an agent's edit says so: those are left out.
  const checked = patch && request.unchecked && replaced ? await uncheckedPatch({ replaced, slate: board, patch, unchecked: request.unchecked }) : null
  const notesFor = async (current, taken = patch) => settleSavedTrades(patch ? applySavePatch(current?.nodes, taken) : snapshot.nodes, trades, request.tradesThrough,
    async () => (patch ? current?.nodes : (await slates.findOne({ _id: id }, { projection: { nodes: 1 } }))?.nodes) ?? [])
  // The undo marker (collabBaseline: the room's whole-slate replacement this drawing holds) is judged against the stored
  // one, on every attempt (older-page-saves.mjs undoMarker). A page says which one it holds with every patch, changed or
  // not; a page of an earlier release says it with the whole slate it sends beside the patch.
  const newMarker = !patch || Object.hasOwn(patch.options, 'collabBaseline')
  const ownMarker = patch ? (newMarker ? patch.options.collabBaseline : patch.marker ?? options.collabBaseline) : options.collabBaseline
  // (`taken`: what of the patch goes onto the slate)
  const isIdle = taken => Boolean(taken) && !(taken.changed.some(({ paths }) => paths.length) || taken.added.length || taken.removed.length || taken.order || taken.back?.length || Object.keys(taken.options).some(key => key !== 'collabBaseline'))
  const markerFor = (held, taken) => undoMarker(held, ownMarker, id, { now, whole: !patch, changed: newMarker, back: Boolean(patch?.back), idle: isIdle(taken) })
  const fields = {}
  // The workshop's title names its slate. A canvas save holds whatever name the page loaded with.
  const named = workshopNamesSlate(board)
  // A patch names the settings the page changed; a whole slate sends them all.
  const sentOptions = patch ? Object.fromEntries(Object.entries(patch.options).filter(([key]) => validKey(key))) : options
  for (const [key, value] of Object.entries(sentOptions)) {
    if (protectedOptions.has(key) || key === 'collabBaseline' || (named && (key === 'name' || key === 'description'))) continue
    // Where the workshop sits is two finite numbers, or it is not stored.
    if (key === 'workshopOrigin') {
      if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) fields['options.workshopOrigin'] = { x: value.x, y: value.y }
      continue
    }
    // a page opened before 3D cannot mean the slate's real size
    if (key === 'space3d' && !(request.fields >= PAGE_FIELDS)) continue
    fields['options.' + key] = value
  }
  const revision = board.creative ? board.creative.revision ?? null : undefined
  const conditions = { nativeConversationRevision: board.nativeConversationRevision ?? null, _id: id, userId: board.userId ?? null, orgId: board.orgId ?? null, shareId: board.shareId ?? null,
    ...(revision !== undefined && { 'creative.revision': revision }), ...(many && { boardsRevision: board.boardsRevision ?? null }), ...sharedSaveConditions(board, user?._id) }
  // The save core diffs what is stored against this snapshot, records the notes it touched,
  // raises the revision and builds the search fields. The browser names no revision (P05b): it sends
  // what it changed (patch), so a save never needs one to leave other people's notes alone.
  const { _id: _slateId, ...holding } = conditions
  // A page whose engine lacks the load guard may not remove every line of a slate it can't draw (keep-lines.mjs), on
  // the slate as the core reads it, on every attempt, before the core cleans anything.
  let linesKept = false
  let weighed = null
  const offers = Boolean(restored && patch && request.knowsRestores === true)
  const putBackSince = (number) => restoredBetween(restored, id, Math.max(restoreOf(ownMarker), restoreOf(patch.over)), number)
  // A leave save has no notes: it says whether its page holds one it can't draw (one from a page before that does not).
  const pageHolds = patch && !snapshot.nodes.length && request.undrawn !== false ? null : snapshot.nodes
  try {
    const saved = await saveCore.save({ slateId: id, actor: { ...browserActor(user, request), ...(patch && isPassedOn(patch) && { passesOn: true }) }, source: 'autosave', conditions: holding, ...saveNames(request),
      ...(replaced?.storedOf && isTime(request.roomTime, now) && { stored: (properties, nodes) => replaced.storedOf(id, request.roomTime, properties, nodes) }),
      build: async (current) => {
        const held = current?.options?.collabBaseline
        // (a page that does not have the version someone put back gives only what its own person changed)
        // (and what it does not know yet to be older than an agent's edit is not in it)
        // (nor what someone else changed, over something newer than what they changed it from)
        const by = saveCore.nameOwner?.(id, browserActor(user, request))
        // (a save can wait in a line that was dead: what its page last knew of the room is as old as that)
        const stands = whereStands(patch, current, by, isTime(request.roomTime, now) && now - request.roomTime > WAITED_MS, (one, path) => readStored(current, one, request.wordsAt, path))
        ;({ stood } = stands)
        const takes = undone => patchOnto(held, ownMarker, request, one => stands.without(checked ? checked.without(current?.nodes, one) : one, undone))
        let taken = patch && takes(false)
        behind = patch ? behindOf(held, ownMarker, patch) : 0
        // (and nothing of what the version changed: a page that knows of restores is told, reads the slate again and offers
        // its person what they had. One of an earlier release could not say so, and saves it as it did.)
        notTaken = null
        if (behind && offers) {
          const version = await putBackSince(behind)
          ;({ patch: taken } = withoutRestored(taken, version))
          // (what an undo of theirs took back is offered like the rest)
          ;({ notTaken } = withoutRestored(takes(true), version))
          notTaken = stillOther(notTaken, patch, current)
          // (told once: what the version replaced is offered by its own answer)
          stood = notTaken ? stood.filter(({ id, path }) => !(id === null ? notTaken.settings?.includes(path) : notTaken.notes.includes(id))) : stood
        }
        // (nor words older than those their writer had read: late-words.mjs)
        weighed = weighWords(current, taken, request.wordsAt, now)
        taken = weighed.patch
        const knew = new Map(Array.isArray(request.knew) ? request.knew.filter((one) => Array.isArray(one?.[1])).slice(0, 50) : [])
        over = taken && by && !notTaken && knew.size ? wordsUnder(taken, current, by, Number.isSafeInteger(request.knows) ? request.knows : null)
          .filter(({ options: { id, text } }) => knew.has(id) && !knew.get(id).includes(shortOf(JSON.stringify(text)))) : []
        under = current
        const drawn = await notesFor(current, taken)
        const kept = keepLines(current?.nodes, drawn, request.loadGuard, patch ? linesDecided(taken) : null, pageHolds)
        linesKept = Boolean(kept)
        const { nodes, solidGone } = keepSolids(current, kept ?? drawn, request.fields)
        const settings = !patch || taken.options === patch.options ? fields : Object.fromEntries(Object.entries(fields).filter(([key]) => Object.hasOwn(taken.options, key.slice('options.'.length))))
        const { 'options.ai': ai, ...rest } = settings
        // the state a reader's page was sent never replaces the documents and answers it was made from
        const made = ai !== undefined && !isReadersAi(ai, current?.options?.ai) && { 'options.ai': ai }
        return { set: { nodes, ...(solidGone && { solidGone }), ...roomKnown(current, request, now), ...rest, ...made, 'options.collabBaseline': markerFor(held, taken) }, words: weighed.words, ...(stood.length > 0 && isIdle(taken) && { stood: true }) }
      } })
    refused = saved?.refused
    // (the save stands already; its answer waits a moment for this, and what is not known by then is not said)
    if (over.length && saved?.saved && keepFor) overKept = await inAMoment(keepFor(under, over.map(({ options }) => options.id), user?._id ?? null))
    // (and the words that others' went over, passed on by this page: kept for their writer too, also where that is this very person, who
    // wrote them on a page whose line to the room was down. All that is said of it here: something was kept. The page asks what of it is theirs)
    const passed = saved?.repeated ? [] : (weighed?.passed ?? []).filter((one) => !over.some(({ options }) => options.id === one))
    if (passed.length && saved?.saved && keepFor) asksGone = (await inAMoment(keepFor(under, passed, null))).length > 0
    if (request.asksRevision === true && Number.isInteger(saved?.revision)) {
      revisionNow = saved.revision
      // (nothing stored now: that revision may be a teammate's. Of a save sent twice, the one it was taken as)
      if (saved.saved === false) storedAs = saved.repeated ? saved.slate?.recentTouches?.findLast((touch) => touch.saves?.includes(request.saveId))?.revision ?? null : null
    }
    // (a save sent twice is taken once, and the page that missed the first answer is told the same: nothing is written for it)
    if (saved?.repeated && offers) {
      behind = behindOf(board.options?.collabBaseline, ownMarker, patch)
      notTaken = behind ? withoutRestored(patch, await putBackSince(behind)).notTaken : null
      if (notTaken) notTaken = stillOther(notTaken, patch, await slates.findOne({ _id: id }, { projection: { nodes: 1, options: 1 } }))
    }
    left = [...checked?.left() ?? [], ...weighed?.left ?? []]
    apart = saved?.repeated ? [] : (weighed?.apart ?? []).map((one) => (over.some(({ options }) => options.id === one.id) ? { ...one, told: true } : one))
    if (linesKept && !saved?.repeated) console.warn('Saves keep a slate\'s lines:', id) // eslint-disable-line no-console
  } catch (error) {
    if (error?.code !== 'save_refused') throw error
    // A workshop change was saved between this save's read and its write: made again on it.
    const latest = revision !== undefined && await slates.findOne({ _id: id }, { projection })
    const moved = latest?.creative && ((latest.creative.revision ?? null) !== revision || (many && (latest.boardsRevision ?? null) !== (board.boardsRevision ?? null)))
    if (moved && attempt < 4) {
      return saveNativeSlate({ slates, saveCore, replaced, restored, keepFor, access, guestViews, slateAdmin, projectRoleOf, isLinkUnlocked, inArchive, apart: keptApart, isTrashed, wasDeleted, placeSlate, rememberInvitedEdit, recordGuestEdit, denied, now }, user, request, attempt + 1)
    }
    throw denied()
  }
  if (request.hasLocalEdit === true && !user?._id && request.keepProof) {
    let canKeep = false
    try { canKeep = await recordGuestEdit(board, request.guestCollaboratorId, request.routeKey, request.keepProof) }
    catch { console.warn('Could not prepare the guest’s saved slate for My Slates.') }
    return { savedAt: now, canKeep, ...said() }
  }
  if (request.hasLocalEdit === true) await rememberInvitedEdit(user?._id, board, request.routeKey)
  return answered(now)
}
