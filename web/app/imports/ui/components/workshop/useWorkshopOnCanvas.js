import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import { useTracker } from 'meteor/react-meteor-data'
import { attachWorkshop, revealRule, rulebookLoaded, validateWorkshop, workshopLanePlaces, workshopCandidate, workshopFreeSpot, workshopNodeIds, workshopOverrideCandidate, workshopRefusal, workshopReserve, workshopToSlate, workshopWithoutCardLines } from 'slateboxjs/workshops/model'
import { CreativeStates, NativePresentationStates } from '../../../api/client/creativeSlateStates'
import createAnonymousUser from '../../../api/client/createAnonymousUser'
import { markOwnChange } from '../../common/ownChange.mjs'
import { boardsSettled, boardStands } from '../../common/boardPlaces.mjs'
import { boardDrawn, hiddenSettled, hideInFiles, seenAgain, unseenAgain } from '../../common/hiddenNotes.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { columnLayout, drawnStyles, workshopStyle } from '../../../api/common/workshop-look.mjs'
import { canvasReserve } from '../../../api/client/canvas-reserve.mjs'
import { PHONE_VIEW, boardViewBox, isPhoneView, phoneBoardFrame } from '../../../api/common/workshop-phone-view.mjs'
import { boardNeedsRules, fitsTaller } from '../../../api/common/workshop-phone-view.mjs'
import { guestRefusal } from '../../../api/common/guest-refusal.mjs'
import { shapeNotice as shapeSentence, withShapeNotice } from '../../../api/common/shape-notice.mjs'
import { boardOff, boardsCounterRecordId, listedWithout } from '../../../api/common/slate-boards.mjs'
import { BOARD_STEP_SAID, boardStepLabel, drawingOwnsBoardChange, rebaseBoardStep, settleBoardSide, laneGone, putBackAnyway, bringsBack } from '../../../api/common/board-undo.mjs'
import { lineGone, undoAway, undoPartEarly } from '../../common/undo-away.mjs'
import { ensureBoardChromeStyles } from './boardChromeStyles'
import { addCardChange, isCardAdd, newCardId, withNewCard } from '../../../api/common/lane-add.mjs'
import { FOOT_ROW, wideBoardView } from './wideBoardView.mjs'
import { cookieNoticeBox, shownBox } from '../../../api/client/shown-box.mjs'
import { KIT_KINDS } from './boardRender'
import { moverName } from '../../../api/common/mover-name.mjs'
import { withTallyViewer } from '../../../api/common/learn/tally-viewer.mjs'
import { canvasProjectKey } from '../../common/canvasProjectKey.mjs'
import { recalledLearning } from '../../../api/client/learn'
import { isPlacement, workshopDelightKind } from '../../../api/common/delight.mjs'
import { cheer } from '../../delight/cheer'
import { holdTrade } from '../../../api/common/held-trades.mjs'
import { PREVIEW_GONE, holdView, takeRememberedView, viewHeld, viewNow } from '../../../api/client/kept-view.mjs'
import { VIEW_HELD } from '../../common/previewCamera.mjs'
import { checkQuestionId, watchCheckStrip } from '../learn/learnStripsClear.mjs'

// The boards whose cards are numbers worked out from where they are: a move made anyway works them out again.
const NUMBER_BOARDS = new Set(['pipeline', 'budget', 'launch-plan', 'hiring-plan'])

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const validOrigin = origin => Number.isFinite(origin?.x) && Number.isFinite(origin?.y) ? { x: origin.x, y: origin.y } : undefined
const lostRace = 'Someone else changed this workshop first. Your change was not saved.'
// What shows a preview that frames itself: a draft of another board, or the notes of a preview (useConversationPreview.js).
const DRAFTS = '[data-workshop-draft], [data-conversation-preview]'
// The slate's first board; every further board has an id of its own (b2, b3…) and its own live record.
const MAIN = 'main'
// When each change was made, and whether there was no connection then: one that had to wait says for how long (creativeSlates.play, .save)
const madeAt = new WeakMap()
const madeNow = () => ({ at: Date.now(), away: !Meteor.status().connected })
const connectedAgain = () => new Promise(resolve => Tracker.autorun(run => { if (Meteor.status().connected) { run.stop(); resolve() } }))
// Without a connection a change waits here, not in Meteor's queue: how long it waited is known once it can go. → { waited } or null
const onceConnected = async ({ at, away }) => {
  if (!away && Meteor.status().connected) return null
  await connectedAgain()
  return { waited: Date.now() - at }
}
// One save at a time when the page gives no queue of its own.
const alone = task => task()
// A launch plan, a hiring plan, a sales pipeline or a budget: drawn and played by its kit, which brings its rules.
const BOARD_KINDS = KIT_KINDS

// The edits a rule control makes (library spec §4.3; slateboxjs/workshops/controls RULE_CONTROL_EDITS): a change of
// these alone is a change of the rules, saved in a request of its own (the server never takes one mixed with a move).
const RULE_EDITS = ['add_rule', 'set_rule', 'remove_rule', 'set_lane_capacity', 'add_lane', 'set_appearance']
const isRuleChange = change => Array.isArray(change?.edits) && change.edits.length > 0 && change.edits.every(edit => RULE_EDITS.includes(edit?.kind))
// When a board shows its rule controls: always on a builder slate, while selected or in focus for someone who can edit it.
const CONTROL_MODES = ['off', 'selected', 'always']
// The controls' chunk (slateboxjs/workshops/controls), loaded once, the first time a board that can be edited may show them.
let controlsChunk = null
const loadControls = () => (controlsChunk ??= import('slateboxjs/workshops/controls').catch(err => { controlsChunk = null; throw err }))

// The lane a change that was turned down should show its reason on.
function changedLane(change, workshop) {
  if (change?.laneId) return change.laneId
  if (change?.rename?.laneId) return change.rename.laneId
  const cardId = change?.cardId ?? change?.rename?.cardId
  return workshop.cards.find(card => card.id === cardId)?.laneId ?? null
}

/**
 * Runs the workshop saved in a slate's creative.model on that slate's own canvas.
 *
 * `engine` is the page's live Slate. The workshop's lanes and cards become notes on it
 * (attachWorkshop), beside whatever the slate already holds. A move or a rename made on the
 * canvas is sent as that change (creativeSlates.play) and the server makes it on the workshop
 * as it stands, so two people moving different cards at once both keep their move. A change
 * the workshop's rules no longer allow is undone on the canvas and the lane says why. A
 * collaborator's save arrives through the creativeSlates.state publication and the same notes
 * move to their new places. A whole model from the page (a kept proposal, an undo) is saved on
 * the revision it was made on.
 * Every change this person saves on the board is a step of their undo history on the canvas
 * (engine.recordHostStep), between the drawing's own steps: Undo and Redo make it again on the
 * board as it stands, leaving what someone else has changed since (board-undo.mjs).
 * `origin` is where the slate has recorded the workshop to be; `onPlaced` hears where it was put.
 * A launch plan, pipeline or budget waits for its kit (slateboxjs/boards, loaded only for such a
 * slate), which plugs the board's rules into the model before the board is drawn; its changes go
 * to the server as the edits they make, and the server makes them by the same rules.
 *
 * A slate holds up to 8 boards (boards S4a). The page runs one of these per board: `boardId` is the
 * board ('main', the slate's first, or b2, b3…), drawn in its own scope (its notes are b2:lane-…) from
 * its own live record. The page keeps one save queue for all of them (`serial`, so boards never race
 * each other) and one view: only the board that `frames` the page fits the view when it is drawn and
 * when the canvas changes size; any board fits it when it is put in focus. `avoid`: the room the other
 * boards keep, which a note put "beside the board" goes past.
 * `check`: a learner taking the board's knowledge check (learn/useComponentTaking): { view, onMove, version }. The board
 * is drawn as check.view makes it (one question, the learner's own chips) and only its answer chips move, on a
 * view-only slate too (the engine's `answering`); a move goes to check.onMove (their attempt), never to the board.
 * `host`: this person hosts the slate (its owner). A poll whose shares show to the host only shows them here (tally-viewer.mjs).
 */
export default function useWorkshopOnCanvas({ engine, shareId, enabled, embedded, guestAdmitted, namesSlate, onTitle, origin, onPlaced,
  boardId = MAIN, serial = alone, avoid, frames = true, controls = 'selected', plainCards = false, host = false, check = null }) {
  const main = boardId === MAIN
  const { state, subscribed, connected } = useTracker(() => {
    if (!enabled || !shareId || !boardId) return { state: null, subscribed: false, connected: true }
    // The first board's subscription brings every board's record (one per board).
    // A slate of a project shared by its link: the link's key (?p=<key>) lets its holder read the boards.
    const projectKey = main ? canvasProjectKey(new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search), recalledLearning()) : null
    const subscription = main ? Meteor.subscribe('creativeSlates.state', shareId, ...(projectKey ? [{ projectKey }] : [])) : null
    const record = CreativeStates.findOne(main ? shareId : shareId + ':' + boardId) ?? null
    // The slate's counter for all its boards is a record of its own (one board's change resends that board
    // and the counter): the first board follows it, a further board reads it with its own record.
    const counter = () => CreativeStates.findOne(boardsCounterRecordId(shareId), { fields: { through: 1 } })?.through
    const through = main ? counter() : Tracker.nonreactive(counter)
    return { state: record && Number.isSafeInteger(through) ? { ...record, through: Math.max(through, record.through ?? 0) } : record,
      subscribed: subscription ? subscription.ready() : true, connected: Meteor.status().connected }
  }, [enabled, shareId, boardId])
  // Where this board sits: the page's record of the first board's place, a further board's own. Where the page has none (the
  // slate stored no place when it was opened, and the board comes back by an Undo), as the board's own record says it: without
  // a place the canvas would put it beside everything else on the slate.
  const placeAt = (main && origin) || state?.origin
  const workshop = enabled && state?.model?.kind === 'workshop' ? state.model.workshop : null
  const editable = Boolean(workshop && state.canEdit && !embedded)
  // what the board calls this person (the server says it with the board, mover-name.mjs)
  const nameHere = useRef(null)
  nameHere.current = state?.nameHere ?? null
  const boardKind = BOARD_KINDS.includes(workshop?.kind) ? workshop.kind : null
  // Taking a knowledge check: the board as the learner sees it, their moves theirs alone.
  const taking = Boolean(check)
  const checkRef = useRef(check)
  checkRef.current = check
  const hostRef = useRef(host)
  hostRef.current = host
  // The board as this screen draws it: the learner's own view of a check, and a host-only poll's shares for its host.
  const drawnModel = useCallback(model => withTallyViewer(checkRef.current ? checkRef.current.view(model) : model, { host: hostRef.current }), [])
  // Someone taking the check (its author too, on a course's check step) answers it: the board itself is not theirs to
  // change here, so the card bar, a card taken off and a rename are not offered (a Move to is their answer).
  const editsBoard = editable && !taking

  const [controller, setController] = useState(null)
  const [failure, setFailure] = useState('')
  // The board has said which of its notes wait (hiddenNotes.mjs boardDrawn): until then the page keeps them unseen, and a
  // presentation's link waits (Canvas.jsx drawnWhole).
  const [hidesSettled, setHidesSettled] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // A warn rule's sentence for a card that landed anyway: said under the board and in the chat.
  const [notice, setNotice] = useState(null)
  // A shaped note that became a card, or a card that is its shape again: said once, to the person
  // who moved it, in a snackbar over the canvas (never in the chat). { key, text }.
  const [shapeNotice, setShapeNotice] = useState(null)
  // A drop (or a "Move to") the rules refuse that the person may make anyway: { ask, answer } while the page asks
  // "Move anyway?" with the rule's sentence (the engine's confirmOverride). One at a time: a new ask cancels the last.
  const [moveAnyway, setMoveAnyway] = useState(null)
  // `numbers`: whether the board works out numbers from where its cards are (a plan, a pipeline, a budget), for the dialog's words.
  const askMoveAnyway = useCallback(ask => new Promise(resolve => {
    const numbers = NUMBER_BOARDS.has(known.current?.model?.workshop?.kind)
    // Agreed, the words it was asked in ("to start day 21") name its undo step too.
    const answer = yes => { if (yes === true && ask?.to && ask.cardId) overrideWords.current.set(ask.cardId, ask.to); resolve(yes) }
    setMoveAnyway(previous => { previous?.answer(false); return { ask: { ...ask, numbers }, answer } })
  }), [])
  const overrideWords = useRef(new Map())
  // Whether the board draws its cards with rounded corners (the slate's own notes do).
  const roundCards = useRef(false)
  // What a change of this person's own would say of a shape, said once the server has saved it.
  const shapeSaid = useRef(new WeakMap())
  // What a rule control said it does ("Doing holds 2"), said once its change is saved.
  const ruleSaid = useRef(new WeakMap())
  const controlsMode = CONTROL_MODES.includes(controls) ? controls : 'off'
  const controlsRef = useRef(controlsMode)
  controlsRef.current = controlsMode
  const [preview, setPreview] = useState(null)
  const [selection, setSelection] = useState(null)
  // The board in focus for the chat (the gear's "Change this board"): this board's id or null. The view
  // is fitted to it once the chat has settled.
  const [focus, setFocus] = useState(null)
  const focusRef = useRef(null)
  focusRef.current = focus
  // The focus frame's "Done" on the canvas: the same as the chat's "Stop editing this board".
  const leaveRef = useRef(null)
  const fitBoardRef = useRef(null)
  const [joining, setJoining] = useState(false)
  const [, redraw] = useState(0)

  const server = useRef(null)
  server.current = workshop ? state : null
  // The last model and revision the server is known to hold.
  const known = useRef(null)
  const inFlight = useRef(false)
  // Changes made on the canvas that the server has not been sent yet, oldest first.
  const queue = useRef([])
  // What the canvas is told about each change once the server has answered: saved or not.
  const answers = useRef(new Map())
  const turnedDown = useRef(null)
  const pressed = useRef(false)
  const staged = useRef(false)
  const shown = useRef(null)
  const live = useRef(null)
  const playRef = useRef(null)
  const placing = useRef(null)
  const refit = useRef(null)
  placing.current = { origin: placeAt, stored: main ? origin : state?.origin, onPlaced: main ? onPlaced : null }
  const serialRef = useRef(serial)
  serialRef.current = serial
  const avoidRef = useRef(avoid)
  avoidRef.current = avoid
  const framesRef = useRef(frames)
  framesRef.current = frames
  // A further board's calls name it; the first board's are as they always were.
  const onBoard = main ? [] : [boardId]
  const [candidate, setCandidate] = useState(null)
  // The kits (and with them the board's rules), fetched once a slate holds a business board. A
  // failed fetch (offline, a deploy that replaced the chunk) is tried again when the connection
  // comes back, or when the person asks (retryBoard).
  const [kits, setKits] = useState(null)
  const [boardTry, setBoardTry] = useState(0)
  const retryRef = useRef(null)
  // A nested board's kit is its own chunk (slateboxjs/boards/nest): fetched only for a slate that holds one.
  // A grid sheet's kit too (slateboxjs/boards/grid): fetched only for a slate that holds one.
  // And the axis boards' kit (slateboxjs/boards/axis: a timeline, an estimate, a spectrum), so a plain slate draws them.
  const kitsReady = Boolean(kits && (boardKind !== 'nest' || kits.nest) && (boardKind !== 'grid' || kits.grid) && (boardKind !== 'axis' || kits.axis))
  useEffect(() => {
    if (!boardKind || kitsReady) return undefined
    let gone = false
    Promise.all([import('slateboxjs/boards'), boardKind === 'nest' ? import('slateboxjs/boards/nest') : null, boardKind === 'grid' ? import('slateboxjs/boards/grid') : null, boardKind === 'axis' ? import('slateboxjs/boards/axis') : null]).then(([loaded, nest, grid, axis]) => {
      if (!gone) { setFailure(''); setKits(was => ({ kitFor: loaded.kitFor, boardLayoutFor: loaded.boardLayoutFor, nest: Boolean(nest) || Boolean(was?.nest), grid: Boolean(grid) || Boolean(was?.grid), axis: Boolean(axis) || Boolean(was?.axis) })) }
    }).catch(err => {
      console.warn('The board could not be loaded.', err)
      if (gone) return
      setFailure('This slate’s board could not be loaded.')
      const again = () => setBoardTry(n => n + 1)
      window.addEventListener('online', again, { once: true })
      retryRef.current = again
    })
    return () => { gone = true }
  }, [boardKind, kitsReady, boardTry])

  // The trades of a revision the server holds (creative.trades: the newest trade of each note),
  // for the engine to draw any it has not and tell the room of any it was not told of.
  const settleTrades = useCallback(state => {
    // A slate of many boards records its trades at its counter for all of them (`through`).
    if (state && Number.isSafeInteger(state.revision)) engineRef.current?.settleTrades?.(state.trades ?? {}, state.through ?? state.revision)
  }, [])
  const engineRef = useRef(null)
  engineRef.current = engine
  const reconcile = useCallback(() => {
    const board = live.current, latest = server.current
    if (!board || !latest || inFlight.current || pressed.current || staged.current) return
    if (queue.current.length) { playRef.current(); return }
    // The canvas shows the newest model the server is known to hold: what the publication
    // delivered, or what a save of this person's own came back with if that is newer. At the same
    // revision the server's copy wins: it stamps a rule's audit line and revision itself.
    if (latest.revision >= known.current.revision) known.current = { revision: latest.revision, model: latest.model }
    const wanted = drawnModel(known.current.model.workshop)
    if (!same(board.value, wanted)) { board.update(wanted); board.whenDrawn?.().then(() => engineRef.current?.noteGone?.drawn(), () => { /* it is gone */ }) } // (the engine of now: this was made before there was one)
    refit.current?.()
    const refusal = turnedDown.current
    if (refusal) {
      turnedDown.current = null
      if (refusal.laneId && board.value.lanes.some(lane => lane.id === refusal.laneId)) board.refuse(refusal.laneId, refusal.reason)
    }
    redraw(n => n + 1)
  }, [])

  // The changes made on the canvas go to the server as changes, in the order they were made.
  // The server makes them on the workshop as it stands and answers with the result; a change
  // its rules refuse there comes back with the reason and the workshop as it is.
  async function play() {
    const board = live.current
    if (!board || inFlight.current || !queue.current.length) return
    // A move made anyway, a card added or a change of the rules goes alone, so it is one step of the person's undo history by itself
    // (a batch is one step); the changes before it go together, and those after it follow in the next batch (reconcile
    // plays what is left).
    const alone = queue.current.findIndex(change => change.override || isRuleChange(change) || isCardAdd(change.edits))
    const changes = queue.current.splice(0, alone === 0 ? 1 : alone > 0 ? alone : queue.current.length)
    inFlight.current = true
    setSaving(true)
    setError('')
    setNotice(null)
    // A note and a card trading places has a drawing half: the canvas puts it back when the
    // server does not take the change, so neither the note nor the card is lost. A trade someone
    // else made first is 'taken': this person's copy of the note goes and nothing comes back.
    const tell = (saved, refused, why) => {
      changes.forEach((change, at) => {
        answers.current.get(change)?.(at === refused?.at && refused?.taken ? 'taken' : saved, why)
        answers.current.delete(change)
      })
    }
    try {
      const result = await serialRef.current(async () => {
        const how = await onceConnected(madeAt.get(changes.at(-1)) ?? madeNow())
        return Meteor.callAsync('creativeSlates.play', shareId, changes, ...(how ? [main ? null : boardId, how] : onBoard))
      })
      // The canvas hears the answer even when this board has been put away since: a trade
      // reaches collaborators only once it is saved, and the slate's drawing saves wait for it.
      if (live.current !== board) { settleTrades(result); tell(true); return }
      known.current = { revision: result.revision, model: result.model }
      // a change of this person's the server took: no Make your own slate on this board (own-slate-step.mjs)
      markOwnChange(shareId)
      // The server's record of the trade comes first: the canvas then tells the room of it.
      settleTrades(result)
      // The step recorded when the change was made (queueChange) is what the server did: the board before
      // and after these changes. A batch is one step, held by its last change; a note and a card trading
      // places, a card's line and a card's name are the canvas's own undo (drawingOwnsBoardChange).
      const transition = result.previous?.workshop && result.model?.workshop && !changes.some(drawingOwnsBoardChange)
        ? { before: result.previous.workshop, after: result.model.workshop } : null
      settleSteps(changes, transition)
      // A shaped note that became a card says so, and so does a card that is its shape again. An undo
      // or redo says nothing. When a rule of the board speaks for the same drop, the shape joins it.
      const shapes = changes.map(change => shapeSaid.current.get(change)).filter(Boolean)
      const ruled = changes.find(change => ruleSaid.current.has(change))
      if (ruled) setNotice({ text: ruleSaid.current.get(ruled), at: Date.now(), rule: true })
      else if (result.warnings?.length) setNotice({ text: withShapeNotice('Saved, with a warning: ' + result.warnings.join(' '), shapes), at: Date.now() })
      else if (shapes.length) setShapeNotice({ key: Date.now(), text: shapes.join(' ') })
      tell(true)
    } catch (err) {
      settleSteps(changes, null)
      if (live.current !== board) { tell(false); return }
      // Anything done since was done on a board the server did not take.
      for (const later of queue.current) { answers.current.get(later)?.(false); answers.current.delete(later) }
      settleSteps(queue.current, null)
      queue.current.length = 0
      tell(false, err.error === 'refused' ? err.details : null, err.error === 'refused' ? err.reason : 'That was not saved.')
      const current = err.details
      if (current?.model?.kind === 'workshop' && Number.isSafeInteger(current.revision) && current.revision >= known.current.revision) {
        known.current = { revision: current.revision, model: current.model }
      }
      const refused = err.error === 'refused'
      const laneId = current?.laneId ?? changedLane(changes.at(-1), known.current.model.workshop)
      // (a card added on the board opens again and says it itself)
      turnedDown.current = laneId && !changes.some(change => isCardAdd(change.edits)) ? { laneId, reason: refused ? err.reason : 'That was not saved.' } : null
      setError(refused ? err.reason + ' Your change was not saved.' : err.reason || 'Could not save this change.')
      // A move made anyway that the board, as it is now, would make past another rule (a teammate's change came
      // first): asked again with the sentence as it is now; confirmed, sent again with it.
      const again = refused && current?.overridable ? changes[Number.isSafeInteger(current.at) ? current.at : changes.length - 1] : null
      const moving = again?.override && again.cardId ? known.current.model.workshop?.cards?.find(item => item.id === again.cardId) : null
      if (moving) {
        const lane = known.current.model.workshop.lanes.find(item => item.id === again.laneId)
        askMoveAnyway({ cardId: moving.id, laneId: again.laneId ?? moving.laneId, card: moving.label, lane: lane?.label ?? '', reason: err.reason,
          ...(again.edits && { to: 'where you put it' }) }).then(yes => {
          if (!yes || live.current !== board) return
          queueChange({ ...again, reason: err.reason })
          playRef.current()
        })
      }
      // A name the workshop would not take leaves the toolbar; the saved one comes back.
      if (namedRef.current.namesSlate && changes.some(change => change.rename?.title !== undefined)) {
        namedRef.current.onTitle?.(known.current.model.workshop.title, refused ? err.reason : 'The name was not saved.')
      }
    } finally {
      inFlight.current = false
      if (live.current === board) { setSaving(false); reconcile() }
    }
  }
  playRef.current = play

  // A whole model from the page (a kept proposal, a card taken off) is saved on the revision it was made
  // on, and is a step of this person's undo history. An undo or redo of a step is saved the same way,
  // and is not a step itself (undoing).
  // `reshape` ({ spec, commands }): the board reshaped in place by its chat (board-reshape.mjs), made again by the server
  // from what was asked on the board as stored (creativeSlates.reshape); `next` is the preview, the server's board is kept.
  async function commit(next, { revision = known.current.revision, undoing = false, reshape = null } = {}) {
    const board = live.current
    if (!board) return { ok: false, gone: true }
    inFlight.current = true
    setSaving(true)
    setError('')
    const previous = known.current.model
    const model = { kind: 'workshop', version: 1, workshop: next }
    // A step of this person's history from the moment they make it: an Undo pressed while it is being
    // saved waits for the save and takes it back.
    const settle = undoing ? null : pendingStep('Board change')
    const made = madeNow()
    try {
      const reshaped = reshape ? await serialRef.current(async () => {
        const how = await onceConnected(made)
        return Meteor.callAsync('creativeSlates.reshape', shareId, revision, reshape, ...(how ? [main ? null : boardId, how] : onBoard))
      }) : null
      const committed = reshaped ? reshaped.revision : await serialRef.current(async () => {
        const how = { ...await onceConnected(made), ...(undoing && { undo: true }) }
        return Meteor.callAsync('creativeSlates.save', shareId, revision, model, ...(Object.keys(how).length ? [main ? null : boardId, how] : onBoard))
      })
      if (reshaped) { next = reshaped.model.workshop; model.workshop = next }
      // The step ends at the board as the server stored it (it stamps a move made anyway itself).
      settle?.(previous?.workshop ? storedAt(committed, next).then(after => ({ before: previous.workshop, after })) : null)
      if (live.current !== board) return { ok: true, revision: committed }
      known.current = { revision: committed, model }
      return { ok: true, revision: committed }
    } catch (err) {
      settle?.(null)
      if (live.current !== board) return { ok: false, gone: true }
      const said = err.error === 'stale' ? lostRace : err.reason || 'Could not save this change.'
      if (!undoing) setError(said)
      return { ok: false, stale: err.error === 'stale', reason: err.error === 'stale' ? null : err.reason || null }
    } finally {
      inFlight.current = false
      if (live.current === board) { setSaving(false); reconcile() }
    }
  }
  const send = async (next, options) => (await commit(next, options)).ok

  // Resolves once no change of this board waits to be saved or is on its way.
  async function idle() {
    for (let waited = 0; (inFlight.current || queue.current.length || pressed.current) && waited < 15000; waited += 50)
      await new Promise(resolve => setTimeout(resolve, 50))
  }

  // A change this person makes on the board, as a step of their undo history on the canvas, recorded as
  // they make it. What it did is known once the server has saved it (settle with { before, after }, or
  // null when it was not saved: the step then does nothing and is dropped).
  function pendingStep(label) {
    let settle
    engineRef.current?.recordHostStep?.({ label, ...stepOf(new Promise(resolve => { settle = resolve })) })
    return settle
  }
  // How a step's change (`done`: { before, after }, or null) is taken back and made again on the board. `revision`: the server
  // made it at that one (the example cards cleared, BoardSourceCard.jsx), and this page may hear of it a moment later.
  function stepOf(done) {
    const run = async (back) => {
      if (await lineGone({ connected: () => Meteor.status().connected })) return { ok: false, keep: true, message: undoAway(back, true) }
      const step = await done
      if (!step || same(step.before, step.after)) return { ok: false, message: null }
      if (step.revision > known.current?.revision) { await storedAt(step.revision, null); reconcile() }
      const result = back ? await replay(step.after, step.before) : await replay(step.before, step.after)
      // What the undo or redo saved is what the step's side is from now on, as the server stored it: the next
      // redo or undo of the step starts from there (a move made anyway made again carries the server's new mark).
      if (result.ok && result.revision) {
        const saved = await storedAt(result.revision, result.board)
        const sent = result.board
        if (back) step.before = settleBoardSide({ from: step.after, to: step.before, saved, sent })
        else step.after = settleBoardSide({ from: step.before, to: step.after, saved, sent })
      }
      // (one that something newer stands in the way of stays in the history: the next Undo takes the step before it)
      return { ok: result.ok, message: result.message, ...(result.refused && { keep: true }) }
    }
    return { undo: () => run(true), redo: () => run(false) }
  }
  // The steps waiting for changes the server has answered: the last one holds the batch.
  const steps = useRef(new Map())
  function settleSteps(changes, transition) {
    const own = changes.filter(change => steps.current.has(change))
    own.forEach((change, at) => {
      steps.current.get(change)(at === own.length - 1 ? transition : null)
      steps.current.delete(change)
    })
  }
  // What a card placed on this board plays once the board kept it (api/common/delight.mjs): a ripple on its note and a
  // pulse on its column; a quiet board (a plan, a budget, a printable page) plays nothing. The kit loads only now.
  const delightRef = useRef(null)
  delightRef.current = { engine, kind: workshopDelightKind(workshop?.kind), scope: main ? undefined : boardId }
  function celebrateCard(change) {
    const { engine: drawn, kind, scope } = delightRef.current
    if (!kind || !drawn || !change?.cardId) return
    const names = workshopNodeIds.of(scope)
    cheer(kind, 'drop', { engine: drawn, nodeId: names.card(change.cardId), laneNodeId: change.laneId ? names.column(change.laneId) : null })
  }

  // A change made on the board goes to the server in its turn, and is a step of this person's history now.
  function queueChange(change) {
    const to = change.override && change.cardId ? overrideWords.current.get(change.cardId) : undefined
    if (to) overrideWords.current.delete(change.cardId)
    if (!drawingOwnsBoardChange(change)) steps.current.set(change, pendingStep(boardStepLabel([to ? { ...change, to } : change], known.current?.model.workshop)))
    madeAt.set(change, madeNow())
    queue.current.push(change)
  }

  // The board as the server stored it at `revision`, once its publication brings it here (`fallback`, the board
  // the page sent, when it does not come, or someone saved again first).
  async function storedAt(revision, fallback) {
    for (let waited = 0; waited < 4000; waited += 50) {
      const latest = server.current
      if (latest?.revision === revision && latest.model?.workshop) return latest.model.workshop
      if (latest?.revision > revision) break
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return fallback
  }

  // Make the step from `from` to `to` again on the board as it stands now: what someone else changed
  // since stays as they left it (rebaseBoardStep). Answers what the engine tells the person.
  async function replay(from, to) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await idle()
      if (!live.current || !known.current) return { ok: false, message: BOARD_STEP_SAID.gone }
      const current = known.current.model.workshop
      const { board, changed, conflicts } = rebaseBoardStep({ from, to, current })
      if (!changed) return { ok: false, refused: conflicts > 0, message: conflicts ? BOARD_STEP_SAID.overwritten : null }
      let next
      try { next = validateWorkshop(board) } catch {
        try { next = validateWorkshop(putBackAnyway(board, current)) } catch {
          return { ok: false, refused: true, message: bringsBack(board, current) ? BOARD_STEP_SAID.back : laneGone(board) ? BOARD_STEP_SAID.lane : BOARD_STEP_SAID.overwritten }
        }
      }
      const result = await commit(next, { revision: known.current.revision, undoing: true })
      if (result.ok) return { ok: true, message: conflicts ? BOARD_STEP_SAID.partly : null, revision: result.revision, board: next }
      if (result.gone) return { ok: false, message: BOARD_STEP_SAID.gone }
      // Someone saved the board meanwhile: try once more on the board they left.
      if (result.stale && attempt === 0) { await new Promise(resolve => setTimeout(resolve, 400)); continue }
      return { ok: false, refused: true, message: result.reason ? result.reason + ' Nothing was changed.' : lostRace.replace('Your change', 'Your undo') }
    }
    return { ok: false, refused: true, message: lostRace.replace('Your change', 'Your undo') }
  }

  // Attach once per slate, as soon as the model is here. The callbacks read the latest closures.
  // A board's rulebook (how it behaves, as data), fetched only when the board has one: a board with
  // rules can't be read without it, and one in the studio look (`look`) is drawn by code that comes with it.
  // Any other board (an older one without rules) never loads it; the chat loads it when a rule is first said. A failed fetch is tried again when the
  // connection comes back, or when the person asks (retryBoard), as a kit's is.
  // A kit board's legend is its rulebook's sentences too, so the board shows them on a cold load as its preview did.
  // A ranking, a released truth or a class spread is read by the engine code that loads with the rulebook
  // (slateboxjs/workshops/learn), with or without rules.
  const hasRules = boardNeedsRules(workshop) || BOARD_KINDS.includes(workshop?.kind)
  const [rules, setRules] = useState(rulebookLoaded())
  const [rulesTry, setRulesTry] = useState(0)
  useEffect(() => {
    if (!hasRules || rules) return undefined
    let gone = false
    import('slateboxjs/workshops/behaviour').then(() => { if (!gone) { setFailure(''); setRules(true) } }).catch(err => {
      console.warn('The board\'s rules could not be loaded.', err)
      if (gone) return
      setFailure('This board’s rules could not be loaded, so it can’t be shown yet.')
      const again = () => setRulesTry(n => n + 1)
      window.addEventListener('online', again, { once: true })
      retryRef.current = again
    })
    return () => { gone = true }
  }, [hasRules, rules, rulesTry])
  // Whether the page is told that the slate goes on without this board, or without its rule (slate-boards.mjs).
  const slateState = () => NativePresentationStates.findOne(shareId, { fields: { boards: 1 } })
  const offTheSlate = () => boardOff({ state: slateState(), counter: CreativeStates.findOne(boardsCounterRecordId(shareId), { fields: { _id: 1 } }),
    hides: Boolean(revealRule(CreativeStates.findOne(main ? shareId : shareId + ':' + boardId)?.model?.workshop ?? {})) }, boardId)
  // (that list may come a moment after the board's record went)
  const taken = useTracker(() => Boolean(enabled && engine && shareId && boardId && listedWithout(slateState(), boardId)), [enabled, engine, shareId, boardId])
  // The board as it was drawn here last, and whether it then went off the slate: back again as it was (Undo), it moves nobody's view.
  const went = useRef(null)
  useEffect(() => {
    if (taken) seenAgain(boardId, engine)
    if (taken && went.current) went.current.off = true
  }, [taken, engine, boardId])
  const ready = Boolean(engine && workshop && (!boardKind || kitsReady) && (!hasRules || rules || rulebookLoaded()))
  useEffect(() => {
    if (!ready) return undefined
    const first = server.current
    const comesBack = Boolean(went.current?.off && went.current.boardId === boardId && same(went.current.workshop, first.model.workshop))
    went.current = null
    known.current = { revision: first.revision, model: first.model }
    const element = engine.element
    const measure = () => element?.clientWidth || window.innerWidth
    const kit = BOARD_KINDS.includes(first.model.workshop.kind) ? kits.kitFor(first.model.workshop.kind) : null
    const layoutFor = width => kit ? kits.boardLayoutFor(width) : columnLayout(width, first.model.workshop)
    let board
    ensureBoardChromeStyles()
    // Cards are drawn in the look the board was made in, whatever is drawn beside it since; on a slate made before the
    // card look, as they were then. (placing.stored: its place as the slate has it)
    const style = workshopStyle(engine.freeNodes?.() ?? [], { plainCards, board: { cards: first.cards, learn: first.learn, origin: placing.current.stored } })
    if (!drawnStyles.has(engine)) drawnStyles.set(engine, new Map())
    drawnStyles.get(engine).set(boardId, style)
    roundCards.current = ((style.card?.cornerRadius ?? style.cornerRadius) ?? 0) > 0
    try {
      board = attachWorkshop(engine, drawnModel(first.model.workshop), {
        readOnly: true,
        // A learner taking the check moves its answer chips only, on a view-only slate too.
        ...(checkRef.current && { answering: true }),
        // A further board names its notes in its scope (b2:card-…), so two boards made from one preset never share a name.
        ...(!main && { scope: boardId }),
        // The room the other boards keep: a note put beside this board goes past them.
        avoid: () => avoidRef.current?.() ?? [],
        origin: validOrigin(placing.current.origin),
        layout: layoutFor(measure()),
        ...(kit && { kit }),
        style,
        onFocusDone: () => leaveRef.current?.(),
        // A drop the rules refuse: "Move anyway?" with the rule's sentence; confirmed, the server marks who and when.
        confirmOverride: askMoveAnyway,
        onRefuse: ({ laneId }) => { if (laneId) laneAdd.current?.refused(laneId) },
        overrideBy: () => nameHere.current ?? moverName(Meteor.user()),
        // The rule controls (drawn once their chunk has loaded): a control's edits go through the same door a drag does,
        // as a change of the rules alone, saved at once with Undo.
        controls: checkRef.current ? 'off' : controlsRef.current,
        onRuleEdit(edits, sentence) {
          if (!edits?.length || !edits.every(edit => RULE_EDITS.includes(edit?.kind))) return false
          const change = { edits }
          // The rule as it now stands, in one sentence ("Doing holds 2"), never the control's instructions after it.
          const said = String(sentence || '').split(/\.\s/)[0].replace(/\.$/, '').trim()
          ruleSaid.current.set(change, said ? said + '.' : 'The board’s rules changed.')
          // One step of the person's undo history, as a drag is (the canvas's Undo takes the rule back).
          queueChange(change)
          const answer = new Promise(resolve => answers.current.set(change, resolve))
          playRef.current()
          return answer.then(saved => saved === true)
        },
        onChange(_next, change) {
          // Taking the check: a chip moved between columns is the learner's answer (their attempt), never the board's.
          if (checkRef.current) {
            if (!change?.cardId || !change.laneId || change.cardToNote || change.noteToCard || change.rename || change.edits) return Promise.resolve(false)
            return Promise.resolve(checkRef.current.onMove(_next, change)).then(ok => { setTimeout(reconcile, 0); return ok === true }, () => { setTimeout(reconcile, 0); return false })
          }
          // A card that became a note goes to the server with the note, so the board and the
          // drawing are saved in one write.
          const note = change.cardToNote && engine.nodes?.one?.(change.cardToNote.noteId)
          const sent = note ? { ...change, cardToNote: { ...change.cardToNote, note: JSON.parse(engine.exportJSON([note])).nodes[0] } } : change
          // A card is named as the board names it: one that left by the server's copy (it still holds it), one that
          // arrived by the board it made (its note's words carry its numbers: "Pick vendor · 2 days").
          const said = shapeSentence(sent, { kind: known.current?.model.workshop?.kind, round: roundCards.current,
            label: change.cardToNote ? known.current?.model.workshop?.cards.find(card => card.id === change.cardId)?.label
              : change.noteToCard ? _next?.cards?.find(card => card.id === change.cardId)?.label : undefined })
          if (said) shapeSaid.current.set(sent, said)
          queueChange(sent)
          const answer = new Promise(resolve => answers.current.set(sent, resolve))
          holdTrade(engine, change, answer)
          playRef.current()
          // Feedback is fun: a card the board kept ripples where it landed, and its column pulses.
          if (isPlacement(change)) answer.then(saved => { if (saved === true) celebrateCard(change) })
          return answer
        },
        onPreview(candidate) {
          staged.current = Boolean(candidate) && !pressed.current
          setCandidate(candidate)
          if (!candidate) setTimeout(reconcile, 0)
        },
        onSelect(selected) {
          // A map's path picked outside focus (where it is fixed): the board's bar offers "Change this board".
          setSelection(!selected ? null : selected.cardId ? { kind: 'card', id: selected.cardId } : selected.laneId ? { kind: 'lane', id: selected.laneId }
            : selected.path ? { kind: 'path', id: selected.path.from + '>' + selected.path.to, from: selected.path.from, to: selected.path.to } : null)
        },
      })
    } catch (err) {
      // A model this build cannot draw. The slate's own notes are shown as they are and nothing is changed.
      console.warn('The workshop could not be drawn on this slate.', err)
      setFailure('This slate’s workshop could not be drawn.')
      return undefined
    }
    live.current = board
    engine.noteGone?.boards.set(boardId, (box) => {
      const on = live.current === board ? board.frame ?? board.bounds : null, x = box.x + box.width / 2, y = box.y + box.height / 2
      if (!on || x < on.x || x > on.x + on.width || y < on.y || y > on.y + on.height) return null
      return workshopFreeSpot({ ...box, x: on.x + on.width + 32 }, avoidRef.current?.() ?? [], 1)
    })
    setHidesSettled(false)
    boardDrawn(boardId, engine, board, () => live.current === board).catch((err) => console.warn('The board was not drawn; the notes it hides stay unseen, in 3D too.', err))
      .finally(() => { if (live.current === board) setHidesSettled(true) })
    // Where the workshop sits is part of the slate, so the notes a person puts beside it stay beside it.
    placing.current.onPlaced?.(board.origin)

    // A remote model is not drawn under a card someone is holding. A wheel on the canvas, or a
    // press on anything but a note (empty canvas, the zoom slider, the minimap), means the view
    // is now the person's own.
    let viewIsTheirs = comesBack
    const down = event => { pressed.current = true; if (!event.target?.closest?.('[data-node-id]')) viewIsTheirs = true }
    const wheel = () => { viewIsTheirs = true }
    const up = () => { if (pressed.current) { pressed.current = false; setTimeout(reconcile, 0) } }
    element?.addEventListener('pointerdown', down, true)
    element?.addEventListener('wheel', wheel, { capture: true, passive: true })
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    window.addEventListener('blur', up)

    // Lanes wrap on a narrow canvas and the board is fitted to its width. On a wide canvas a
    // view the person has since panned or zoomed is left alone; a phone that turns is refitted.
    const framed = () => {
      const box = engine.canvas?.viewbox?.()
      return box ? [box.x, box.y, box.width, box.height].map(Math.round).join(',') : ''
    }
    let fitted = ''
    // The view is where a Keep left it, all of the board in it: true until the board is next fitted.
    let stays = false
    // The least room left around a fitted workshop on a wide canvas, in pixels.
    const margin = 24
    // The box of what the canvas shows: the workshop, or a proposal that may have more lanes.
    // On a phone the toolbar's own floating buttons sit over the top of the canvas; the board starts below them.
    // The board's title row and legend (and, in focus, its frame) are part of what is fitted (board.frame).
    // `zoom`: the zoom it is about to be shown at. Zoomed out the title row and legend are drawn larger and reach further
    // above the board (board.frameAt); fitted to their size at 100% a tall board's title ends up under the toolbar.
    const bounds = zoom => {
      const { width: w, height: h } = kit ? board.bounds : workshopLanePlaces(shown.current ?? board.value, { layout: board.layout })
      // Taking a check: the course bar and the check strip lie over the top of the canvas; the question (the board's
      // title row) starts below them. So does the board under the strip that says what a check asks (QuestionStrip).
      // (The server's first view of a public slate frames a phone's board with the same box: workshop-phone-view.mjs.)
      const clear = Math.max(isPhoneView(measure()) ? PHONE_VIEW.clear : 0, stripClear() / Math.max(0.05, zoom || 1))
      const chrome = (zoom && board.frameAt?.(zoom)) || board.frame || board.bounds
      return boardViewBox({ origin: board.origin, size: { width: w, height: h }, chrome, clear })
    }
    // How far down the canvas (px) the check strip reaches, while the learner takes a check, or the question's strip for
    // whoever does not take it; 0 otherwise.
    const stripClear = () => {
      if (!element) return 0
      const strip = shownBox(document.querySelector(checkRef.current ? '[data-check-bar]' : '[data-question-strip]'))
      return strip ? Math.max(0, strip.bottom - element.getBoundingClientRect().top + 8) : 0
    }
    // Whether the whole of a box is on screen now.
    const inView = box => {
      const seen = engine.canvas?.viewbox?.()
      return Boolean(seen) && box.x >= seen.x - 1 && box.y >= seen.y - 1 &&
        box.x + box.width <= seen.x + seen.width + 1 && box.y + box.height <= seen.y + seen.height + 1
    }
    // The workshop together with the notes the slate holds beside it.
    const everything = zoom => {
      const box = bounds(zoom)
      let left = box.x, top = box.y, right = box.x + box.width, bottom = box.y + box.height
      for (const { options: note } of engine.freeNodes()) {
        if (![note.x, note.y].every(Number.isFinite)) continue
        left = Math.min(left, note.x); top = Math.min(top, note.y)
        right = Math.max(right, note.x + (note.width ?? 0)); bottom = Math.max(bottom, note.y + (note.height ?? 0))
      }
      return { x: left, y: top, width: right - left, height: bottom - top }
    }
    // The minimap is for finding the way around what is off screen. While the whole of the
    // slate is on screen it has nothing to add, and it would sit over a lane.
    const markWhole = () => { if (framesRef.current) element?.toggleAttribute('data-whole-in-view', inView(everything())) }
    let last = bounds()
    // `only`: the board alone (a board in focus), not the notes beside it.
    const fit = (only = Boolean(focusRef.current)) => {
      if (live.current !== board) return
      // A phone shows the board at its full width: in focus its frame (8 outside it) takes 8 of the margin, so the board
      // is shown at the size it always was and its grips stay a finger's size.
      if (isPhoneView(measure())) {
        const pad = only && focusRef.current ? PHONE_VIEW.focusPad : PHONE_VIEW.pad
        // fitToWidth's zoom (its padding is in world units): never past 100%; the chrome at that zoom is fitted.
        engine.fitToWidth(phoneBoardFrame(bounds, element.clientWidth, pad).box, pad, 1)
      } else {
        // A wide canvas shows all of it, in the middle of what a person can see: the canvas is
        // the area beside an open conversation and below the toolbar, less the row at its foot
        // that the zoom control (and a cookie notice not yet answered) lies over. Never past 100%.
        const w = element.clientWidth, h = element.clientHeight
        // A board in focus has room round its frame: its neighbours show, dimmed, at the edges.
        const room = only ? Math.min(120, Math.max(margin, Math.floor(Math.min(w, h) / 10))) : margin
        // The box at the zoom it will be shown at: the chrome grows as the zoom falls, which lowers the zoom a little
        // more; two rounds settle it (chromeScaleAt moves in steps of 0.05).
        const boxAt = zoom => only ? bounds(zoom) : everything(zoom)
        const zoomOf = (box, foot) => Math.min(1, (w - room * 2) / box.width, (h - room * 2 - foot) / box.height)
        let box = boxAt()
        for (let i = 0; i < 2; i++) box = boxAt(zoomOf(box, FOOT_ROW))
        const view = wideBoardView({ box, width: w, height: h, room, here: element.getBoundingClientRect(), notice: cookieNoticeBox() })
        // fitToWidth shows a region across the canvas, centred.
        engine.fitToWidth(view.region, 0, 1)
      }
      viewIsTheirs = false
      stays = false
      fitted = framed()
      last = bounds()
      markWhole()
    }
    // The engine's own resize handling runs after animation-frame callbacks; fit once it has.
    // Only the board that frames the page fits the view on its own (one view for the page); any board does when put in focus.
    const fitSoon = () => framesRef.current ? board.whenDrawn().then(() => requestAnimationFrame(() => requestAnimationFrame(() => { if (!drawingHasView()) fit() }))) : Promise.resolve()
    // A drawing previewed in Ask Slatebox, or just kept, has the view (previewCamera.mjs).
    const drawingHasView = () => Boolean(element?.hasAttribute(VIEW_HELD))
    let width = measure()
    // Kept a moment ago from a preview that showed all of it (or notes kept beside it, opened again by the reload that
    // Keep needs): the view stays where the person was looking (kept-view.mjs). A board just kept on a phone takes the
    // whole screen instead, as the chat closes under it.
    const back = framesRef.current ? takeRememberedView(shareId) : null
    stays = Boolean(framesRef.current) && !comesBack && (back ? holdView(engine, back.box, back.view)
      : !isPhoneView(measure()) && viewHeld(engine) && inView(bounds(viewNow(engine)?.zoom)))
    // (Read once held: the hold may have moved it, to show all of what was kept.)
    const stayed = stays ? { box: back?.box ?? bounds(), view: viewNow(engine) } : null
    if (stays || comesBack) { fitted = framed(); markWhole() } else fitSoon()
    // Named by the question in the strip; where the strip asks none, that name is not there and the board's own holds. A
    // drawing a later one took over leaves no chrome to name: then it is named after that one.
    const nameByStrip = () => {
      const drawn = board.whenDrawn()
      drawn.then(() => {
        if (live.current !== board) return
        const chrome = element?.querySelector(`[data-board-scope="${boardId}"][role="group"]`)
        if (chrome) chrome.setAttribute('aria-labelledby', checkQuestionId(boardId))
        else if (board.whenDrawn() !== drawn) nameByStrip()
      })
    }
    if (taking) nameByStrip()
    // The check's strip asks the question and says the result over the top of the canvas: while the view is still the one
    // the board was fitted to, the board goes on starting below it as it grows. A wide canvas moves only when it has to.
    const unwatchStrip = taking ? watchCheckStrip(element, () => {
      if (live.current !== board || viewIsTheirs || !fitted || framed() !== fitted) return
      const zoom = element.clientWidth / (engine.canvas?.viewbox?.().width || element.clientWidth)
      if (isPhoneView(measure()) || !inView(bounds(zoom))) fitSoon()
    }) : null
    // Whoever edits a check has its question in a strip that comes after the board (QuestionStrip): the board goes below it
    // only where the strip would lie over it, and never a view the person took or kept.
    let cleared = 0
    const unstrip = canvasReserve.subscribe(() => {
      const clear = checkRef.current ? 0 : stripClear()
      if (clear <= cleared + 1) return
      cleared = clear
      if (live.current === board && !viewIsTheirs && !stays && !inView(bounds(viewNow(engine)?.zoom))) fitSoon()
    })
    // A slate that loads with no notes of its own keeps trying to frame its content for a few
    // seconds, and frames the workshop's notes when they appear. Until that has run its course,
    // put the view back where the board was fitted, unless the person has taken it.
    const settleUntil = Date.now() + 3600
    const settle = setInterval(() => {
      // A proposal shown meanwhile is brought into view by the conversation's preview: the view is left to it. So is a
      // draft of another board (a library add right after a Keep), which frames itself, and a preview of plain notes.
      const drafting = Boolean(element?.querySelector?.(DRAFTS)) || drawingHasView()
      if (Date.now() > settleUntil || viewIsTheirs || shown.current || drafting || !framesRef.current) { clearInterval(settle); return }
      if (!fitted || framed() === fitted) return
      if (stays) { holdView(engine, stayed.box, stayed.view); fitted = framed(); markWhole() } else fit()
    }, 120)
    // The board in focus is fitted once the canvas has stopped changing size (the chat panel opening
    // beside it, or over it on a phone), so it never ends up under the panel.
    let settling = 0
    // `unlessSeen`: only when part of it is out of view (a board just kept where its preview was).
    fitBoardRef.current = ({ unlessSeen = false } = {}) => {
      cancelAnimationFrame(settling)
      clearInterval(settle)
      let size = ''
      let steady = 0
      const started = Date.now()
      const wait = () => {
        if (live.current !== board) return
        const now = element ? element.clientWidth + 'x' + element.clientHeight : ''
        steady = now === size ? steady + 1 : 0
        size = now
        if (steady >= 8 || Date.now() - started > 1500) board.whenDrawn().then(() => (unlessSeen && inView(bounds(viewNow(engine)?.zoom)) ? markWhole() : fit(true)))
        else settling = requestAnimationFrame(wait)
      }
      settling = requestAnimationFrame(wait)
    }
    // A change of width under a preview: the board is still to be fitted to it.
    let owed = false
    let tall = element?.clientHeight || 0
    const observer = typeof ResizeObserver === 'function' && element ? new ResizeObserver(() => {
      const next = measure()
      const was = tall
      tall = element.clientHeight
      if (live.current !== board) return
      if (next === width) {
        // The same width and more height, on a phone: the conversation closed under the board (fitsTaller). A view that is
        // where a Keep left it stays there, as on a change of width.
        const held = viewIsTheirs || stays || Boolean(shown.current || element.querySelector('[data-workshop-draft]'))
        if (fitsTaller({ width: next, from: was, to: tall, kept: framed() === fitted, held })) fitSoon()
        return
      }
      const phone = next < 600 || width < 600
      width = next
      // A business board takes its phone or laptop arrangement; lanes wrap per row.
      const wanted = kit ? kits.boardLayoutFor(next) : columnLayout(next, board.value)
      const rewrap = kit ? JSON.stringify(wanted) !== JSON.stringify(board.layout) : wanted.lanesPerRow !== board.layout.lanesPerRow
      if (rewrap) board.setLayout(wanted)
      // A draft of another board, or of plain notes, on show keeps the view it framed for itself: the board is fitted
      // once that is discarded.
      if (!(rewrap || phone || !(viewIsTheirs || stays))) return
      if (element.querySelector(DRAFTS)) owed = true
      else fitSoon()
    }) : null
    observer?.observe(element)
    const previewGone = ({ detail }) => {
      if (detail?.kept) owed = false
      // Another take may be on show by the time the board is fitted: then it waits for that one. Every board on the slate
      // hears this; only the one that frames the page fits the view (as in fitSoon).
      if (owed) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!owed || element.querySelector(DRAFTS)) return
        owed = false
        if (framesRef.current) fit()
      }))
    }
    element?.addEventListener(PREVIEW_GONE, previewGone)
    // Any change of view (a pan, a zoom, a fit) changes what the canvas's viewBox says.
    let marking = 0
    const viewed = typeof MutationObserver === 'function' && engine.canvas?.node ? new MutationObserver(() => {
      cancelAnimationFrame(marking)
      marking = requestAnimationFrame(markWhole)
    }) : null
    viewed?.observe(engine.canvas.node, { attributes: true, attributeFilter: ['viewBox'] })
    // The view follows the workshop only when it has to: the board got wider or narrower (a lane
    // came or went), or it was all on screen and no longer is. A lane that grew by a card under
    // the person's eyes does not move the view, and a view the person set is theirs.
    refit.current = () => {
      const now = bounds()
      if (now.width === last.width && now.height === last.height) return
      const follow = now.width !== last.width || (inView(last) && !inView(now))
      last = now
      if (follow && !viewIsTheirs) fitSoon()
      else markWhole()
    }

    setFailure('')
    setController(board)
    return () => {
      cancelAnimationFrame(settling)
      unstrip()
      fitBoardRef.current = null
      unwatchStrip?.()
      observer?.disconnect()
      element?.removeEventListener(PREVIEW_GONE, previewGone)
      viewed?.disconnect()
      cancelAnimationFrame(marking)
      element?.removeAttribute('data-whole-in-view')
      clearInterval(settle)
      element?.removeEventListener('pointerdown', down, true)
      element?.removeEventListener('wheel', wheel, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      window.removeEventListener('blur', up)
      live.current = null
      refit.current = null
      pressed.current = false
      staged.current = false
      // Changes never sent were not saved. One on its way is answered when the server answers.
      for (const change of queue.current) { answers.current.get(change)?.(false); answers.current.delete(change) }
      settleSteps(queue.current, null)
      queue.current.length = 0
      turnedDown.current = null
      shown.current = null
      went.current = { boardId, workshop: known.current?.model?.workshop, off: offTheSlate() }
      // Its notes get their look back with it: only where the board itself is off the slate, never because the page may show it no more.
      // (a board that is only drawn again takes nobody's words: what is written in a card is no deleted note then)
      const drawnAgain = offTheSlate() ? null : engine.noteGone?.redraws()
      if (!offTheSlate()) unseenAgain(boardId, engine)
      try { board.destroy() } catch { /* The slate is already gone. */ }
      drawnAgain?.()
      engine.noteGone?.boards.delete(boardId)
      setController(null)
      setPreview(null)
      setSelection(null)
      setCandidate(null)
      setShapeNotice(null)
      setFocus(null)
    }
  }, [engine, ready, reconcile, kits, boardId, plainCards, taking])

  // The board's notes say it is in focus (the engine's mark, the hook for a kit's focused-only parts), and the
  // canvas carries `focusing` meanwhile, which brings everything that is not this board down to 32%.
  useEffect(() => { controller?.setFocused?.(Boolean(focus)) }, [controller, focus])
  useEffect(() => {
    const element = engine?.element
    if (!controller || !focus || !element) return undefined
    element.classList.add('focusing')
    return () => element.classList.remove('focusing')
  }, [controller, focus, engine])

  // The notes this board still hides, by the board as it is saved (never by this person's own answers), stay out of files.
  // When it hides some again that it had let go (its cards were put back), whoever may edit is told what still shows them (StillShownNotice).
  const hides = revealRule(workshop ?? {})?.notes, waited = useRef(null)
  useEffect(() => {
    if (!engine) return undefined
    const settled = (now) => {
      const was = waited.current?.engine === engine ? waited.current.ids : null
      waited.current = { engine, ids: now }
      if (was && editable && now.some((id) => !was.includes(id))) window.dispatchEvent(new CustomEvent('slatebox:answers-hidden', { detail: { shareId } }))
    }
    if (!hides?.length) { if (workshop) settled([]); hiddenSettled(engine); return undefined } // (the rule may just have been switched off)
    let ids = hides, art = null, gone = false
    const undo = hideInFiles(engine, boardId, () => ids, () => art)
    import('../../../api/common/waiting-notes.mjs').then(({ quotingArt, waitingOn }) => { if (!gone) { ids = waitingOn(workshop); art = quotingArt; hiddenSettled(engine); settled(ids) } }, () => { /* all of them stay out */ })
    // (the boards' counter goes with them only when nothing of the slate is published to this person any more)
    return () => { gone = true; undo({ lost: !CreativeStates.findOne(boardsCounterRecordId(shareId), { fields: { _id: 1 } }) }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, boardId, workshop])

  // The publication delivered a model: the owner's own save coming back, or someone else's.
  useEffect(() => { if (controller) reconcile() }, [controller, state?.revision, state?.model, reconcile])
  // In 3D the board stands where it is drawn here (liveSlate.mjs), and hears when that is another place or size.
  useEffect(() => (controller && engine && solidsHere() ? boardStands(engine, boardId, () => controller) : undefined), [controller, engine, boardId])
  useEffect(() => { if (controller && solidsHere()) controller.whenDrawn().then(() => boardsSettled(engine), () => { /* it is gone */ }) }, [controller, engine, state?.revision, state?.model])
  // Notes and cards that traded places are drawn as the server recorded each trade, at once, even
  // while a change of this person's own is on its way or a card is held.
  useEffect(() => { if (engine && workshop) settleTrades(state) }, [engine, workshop, state?.revision, state?.trades, state?.through, settleTrades])

  // The learner's view changed (a chip they placed, a question turned, a grade): drawn again.
  useEffect(() => { if (controller && taking) reconcile() }, [controller, taking, check?.version, reconcile])
  useEffect(() => { controller?.setReadOnly(!(editable || taking)) }, [controller, editable, taking])
  // What an undo of a board's step needs from the engine is here before anybody can need it (undo-away.mjs).
  const undoes = Boolean(controller && editable)
  useEffect(() => (undoes ? undoPartEarly(window, () => (engine.v2 ?? engine).undoRedo?.hostSteps?.()) : undefined), [undoes, engine])
  // The rule controls: their chunk loads once a board that can be edited may show them (it registers itself with every
  // board), and the board is told when they show.
  const wantsControls = Boolean(controller && editable && !taking && controlsMode !== 'off')
  useEffect(() => {
    if (!wantsControls) return undefined
    let gone = false
    loadControls().then(() => { if (!gone) controller.setControls?.(controlsMode) }).catch(err => console.warn('The board’s controls could not be loaded.', err))
    return () => { gone = true }
  }, [wantsControls, controller, controlsMode])
  useEffect(() => { if (controller && !wantsControls) controller.setControls?.('off') }, [controller, wantsControls])

  // Cards added on the board itself, and typing on a selected card (laneAdd.mjs): for whoever may change the board, never over a
  // proposal waiting for Keep or a card on its way.
  const addsHere = Boolean(controller && editsBoard), laneAdd = useRef(null), addsNow = useRef(false)
  addsNow.current = !preview && !candidate
  useEffect(() => {
    if (!addsHere) return undefined
    let gone = false
    const kit = boardKind ? kits.kitFor(boardKind) : null
    import('./laneAdd.mjs').then(({ attachLaneAdd }) => {
      if (gone) return
      // (a card added now looks as the board's others do)
      const style = drawnStyles.get(engine)?.get(boardId) ?? workshopStyle([], { plainCards })
      laneAdd.current = attachLaneAdd({
        engine, board: controller, kit, names: workshopNodeIds.of(main ? undefined : boardId),
        look: (next, name) => (kit ? kit.notes(next, controller.layout, controller.origin, style) : workshopToSlate(next, { native: true, layout: controller.layout, style }).nodes)
          .map(node => node.options).find(options => options.id === name || options.id === name.slice(name.indexOf(':') + 1)),
        refuse: (laneId, reason) => { if (live.current === controller && reason) controller.refuse(laneId, reason) },
        add: (laneId, label) => {
          const cardId = newCardId(), made = withNewCard(controller.value, laneId, label, cardId)
          if (made.reason || live.current !== controller) return made.reason ?? 'That was not saved.'
          if (!Meteor.status().connected) return 'You are offline. Your words stay here: add the card when you are back.'
          controller.update(made.workshop)
          const change = addCardChange(laneId, label, cardId)
          queueChange(change)
          // the server did not take it after all: the card opens again with its words
          answers.current.set(change, (saved, why) => { if (saved !== true && live.current === controller) laneAdd.current?.giveBack(laneId, label, why ?? 'That was not saved.') })
          playRef.current()
          return null
        },
      })
      laneAdd.current.draw(addsNow.current, Boolean(focusRef.current))
    }).catch(err => console.warn('Adding a card on the board could not be loaded.', err))
    return () => { gone = true; laneAdd.current?.destroy(); laneAdd.current = null }
  }, [addsHere, controller, engine, boardKind])
  useEffect(() => { laneAdd.current?.draw(addsNow.current, Boolean(focusRef.current)) })

  // A save that did not go through is said once; it does not stay over the canvas.
  useEffect(() => {
    if (!error) return undefined
    const timer = setTimeout(() => setError(''), 8000)
    return () => clearTimeout(timer)
  }, [error])
  // Nor does a rule just changed ("Give Pros a limit of 2."): the board shows the rule itself.
  useEffect(() => {
    if (!notice?.rule) return undefined
    const timer = setTimeout(() => setNotice(was => (was === notice ? null : was)), 8000)
    return () => clearTimeout(timer)
  }, [notice])

  // The workshop as the server is known to hold it: what the publication delivered, or what this
  // person's own save came back with when that is newer. Every slate write goes through the save
  // core, which writes past Meteor's own collection, so the publication can deliver a kept
  // proposal a moment after the save answers; the conversation's next request is read against
  // the kept workshop, not the one before it.
  const ownSave = known.current
  const newest = workshop && ownSave && ownSave.revision > state.revision && ownSave.model?.kind === 'workshop'
    ? { revision: ownSave.revision, workshop: ownSave.model.workshop }
    : { revision: state?.revision, workshop }

  // A proposal from the conversation is shown on the canvas until it is kept or discarded, or
  // until the workshop it was made on has changed.
  const previewing = Boolean(editable && preview && preview.revision === newest.revision)
  const proposal = previewing ? preview.workshop : null
  // What the proposal changes, once drawn: the box (world units) around the cards and lanes it
  // outlines as provisional, or null when it outlines none.
  const [changed, setChanged] = useState(null)
  useEffect(() => {
    if (!controller || shown.current === proposal) return
    shown.current = proposal
    controller.preview(proposal)
    refit.current?.()
    if (!proposal) return
    // Measured after the board's own refit (two frames after it is drawn), so the preview's view comes last.
    const after = then => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(then)))
    controller.whenDrawn().then(() => after(() => {
      if (shown.current !== proposal) return
      const all = engine?.nodes?.allNodes ?? []
      const outlined = all.filter(node => node.svgGroup?.node?.hasAttribute?.('data-workshop-proposed'))
      const around = nodes => {
        const boxes = nodes.map(({ options: o }) => ({ x: o.x, y: o.y, width: o.width ?? 0, height: o.height ?? 0 }))
          .filter(box => [box.x, box.y].every(Number.isFinite))
        if (!boxes.length) return null
        const left = Math.min(...boxes.map(b => b.x)), top = Math.min(...boxes.map(b => b.y))
        return { x: left, y: top, width: Math.max(...boxes.map(b => b.x + b.width)) - left, height: Math.max(...boxes.map(b => b.y + b.height)) - top }
      }
      // The change with the names of the lanes its cards are in, then the change alone.
      const names = workshopNodeIds.of(main ? undefined : boardId)
      const lanes = new Set(outlined.map(node => proposal.cards.find(card => names.card(card.id) === node.id)?.laneId).filter(Boolean))
      const named = around([...outlined, ...all.filter(node => [...lanes].some(laneId => node.id === names.lane(laneId)))])
      const alone = around(outlined)
      setChanged({ proposal, box: alone ? [named, alone] : null })
    })).catch(() => { if (shown.current === proposal) setChanged({ proposal, box: null }) })
  }, [controller, proposal])

  const title = workshop?.title
  const namedRef = useRef(null)
  namedRef.current = { onTitle, namesSlate }
  useEffect(() => { if (title && namesSlate) namedRef.current.onTitle?.(title) }, [title, namesSlate])

  // The publication has nothing for this person: the slate is still loading, or their access
  // has been taken away. The page decides which (it asks the server) and leaves if it is gone.
  // Try a board that could not be loaded again.
  const retryBoard = () => { const again = retryRef.current; retryRef.current = null; again?.() }
  if (!workshop) return { boardId, active: Boolean(enabled), ready: false, failure, unavailable: Boolean(main && enabled && subscribed && !failure) }
  // A board given its first rules while it is open here (by a teammate, or by an agent) can't be
  // read until its rulebook has loaded: until then it is a board still loading, never one read
  // without its rules. The rulebook arrives in a moment and the board is drawn again with them.
  if (hasRules && !rules && !rulebookLoaded()) return { boardId, active: true, ready: false, failure, retryBoard: failure ? retryBoard : null, unavailable: false }

  // The room this board keeps (world units): where it sits and the widest it can become, as tall as it is
  // now. The page hands it to the other boards (avoid) and places nothing over it.
  let room = null
  if (controller && live.current) {
    try {
      const reserve = workshopReserve(controller.value, {}, boardKind ? kits?.kitFor?.(boardKind) : undefined)
      const drawn = live.current.bounds
      // The room grows upward by the board's title row and legend (its chrome), so no board's legend runs into another.
      const above = Math.max(0, live.current.origin.y - (live.current.frame?.y ?? live.current.origin.y))
      room = { x: live.current.origin.x, y: live.current.origin.y - above, width: Math.max(reserve.width, drawn?.width ?? 0), height: Math.max(reserve.height, drawn?.height ?? 0) + above }
    } catch { room = live.current.bounds ? { x: live.current.origin.x, y: live.current.origin.y, width: live.current.bounds.width, height: live.current.bounds.height } : null }
  }
  return {
    boardId,
    room,
    active: true,
    ready: Boolean(controller),
    hidesSettled,
    failure,
    // Set while a board that could not be loaded can be tried again.
    retryBoard: failure && ((boardKind && !kitsReady) || (hasRules && !rules)) ? retryBoard : null,
    model: newest.workshop,
    // What the canvas shows now: a proposal, the board a held or staged card would make, or the workshop.
    visible: proposal ?? candidate ?? controller?.value ?? newest.workshop,
    revision: newest.revision,
    nameHere: nameHere.current,
    editable: editsBoard,
    // Taking the board's knowledge check: its answer chips move, and a move is the learner's answer.
    taking,
    embedded: Boolean(embedded),
    canJoin: Boolean(state.canJoin && guestAdmitted && !embedded),
    joining,
    saving,
    offline: !connected,
    error,
    notice,
    shapeNotice,
    clearShapeNotice: () => setShapeNotice(null),
    // "Move anyway?" while it is asked: { card, lane, reason }, and the answer (true: move it, false: cancel).
    moveAnyway: moveAnyway?.ask ?? null,
    answerMoveAnyway: yes => { if (!moveAnyway) return; moveAnyway.answer(Boolean(yes)); setMoveAnyway(null) },
    selection,
    // The board in focus for the chat ('main') or null; focusBoard puts it in focus and fits the view to
    // it once the chat has settled. While a proposal waits for Keep or Discard, focus stays on its
    // board: leaveFocus is refused (false) until the person decides.
    focus,
    focusLocked: Boolean(preview),
    focusBoard: () => {
      if (!controller) return false
      setFocus(boardId)
      fitBoardRef.current?.()
      return true
    },
    // Bring this board into view (a board just added beside the others: the person sees where it went),
    // without putting it in focus. All of it in view already: the view stays.
    showBoard: () => {
      if (!controller) return false
      fitBoardRef.current?.({ unlessSeen: true })
      return true
    },
    leaveFocus: leaveRef.current = () => {
      if (preview) return false
      setFocus(null)
      return true
    },
    preview,
    previewing,
    // Where the workshop is drawn (world units), for the caption that marks a proposal as a preview.
    frame: live.current?.frame ?? live.current?.bounds ?? null,
    // What the proposal shown changes (world units, with and without its lanes' names): null when it
    // outlines nothing, undefined until it is drawn.
    changed: proposal && changed?.proposal === proposal ? changed.box : undefined,
    setPreview,
    clearSelection: () => engine?.clearSelection?.(),
    // A card taken off the lanes as an ordinary note beside the board (the conversation's "make
    // this a note"). Null when done; otherwise the reason it stays a card.
    toCanvas: cardId => controller ? controller.toCanvas(cardId) : 'The workshop is still loading. Try again in a moment.',
    // A card moved from its bar (Move to): the same change a drag makes, on the same rules.
    move: (cardId, laneId) => {
      const board = live.current
      const current = board?.value
      // Taking the check: the chip goes there on the learner's own view, and the move is their answer (never the board's).
      if (taking && checkRef.current && board && current) {
        const next = workshopCandidate(current, cardId, laneId)
        if (!next) return false
        board.update(next)
        const ok = checkRef.current.onMove(next, { cardId, laneId })
        setTimeout(reconcile, 0)
        return ok === true
      }
      if (!editsBoard || !board || !current || preview) return false
      const next = workshopCandidate(current, cardId, laneId)
      if (!next) {
        const reason = workshopRefusal(current, cardId, laneId) || 'That move is not available.'
        board.refuse(laneId, reason)
        // A rule the person may break once they say so: asked, as a drop is; confirmed, played as an override.
        const card = current.cards.find(item => item.id === cardId), lane = current.lanes.find(item => item.id === laneId)
        const probe = card && lane && workshopOverrideCandidate(current, cardId, laneId, { by: 'You', at: new Date().toISOString() })
        if (probe) {
          // Asked with the sentence the mark keeps (every rule the move breaks), and sent with it: the server asks again
          // when the board it saves on would break something else.
          const agreed = probe.cards.find(item => item.id === cardId)?.override?.sentence || reason
          askMoveAnyway({ cardId, laneId, card: card.label, lane: lane.label, reason: agreed }).then(yes => {
            if (!yes || live.current !== board) return
            const forced = workshopOverrideCandidate(board.value, cardId, laneId, { by: nameHere.current ?? moverName(Meteor.user()), at: new Date().toISOString() })
            if (!forced) return
            board.update(forced)
            queueChange({ cardId, laneId, override: true, reason: agreed })
            playRef.current()
          })
          return false
        }
        setError(reason)
        return false
      }
      board.update(next)
      const change = { cardId, laneId }
      queueChange(change)
      answers.current.set(change, saved => { if (saved === true) celebrateCard(change) })
      playRef.current()
      return true
    },
    // The slate's author takes a card off the board: a new model, saved on its revision. Its lines go with it, as a note's do. On a
    // launch plan, pipeline or budget it is the board's own edit (what waited on a task stops
    // waiting), made by the server on the board as it stands, and Undo puts it back.
    removeCard: (cardId) => {
      const current = known.current?.model.workshop
      if (!editsBoard || !current || !current.cards.some(card => card.id === cardId)) return Promise.resolve(false)
      if (boardKind) {
        queueChange({ edits: [{ kind: 'remove_card', card: { id: cardId } }], cardId })
        playRef.current()
        return Promise.resolve(true)
      }
      const kept = workshopWithoutCardLines(current, cardId)
      return inFlight.current || queue.current.length ? Promise.resolve(false)
        : send({ ...kept, cards: kept.cards.filter(card => card.id !== cardId) }, { revision: known.current.revision })
    },
    // A save from the page. False when it did not go through; the reason is in `error`.
    save: (next, revision) => inFlight.current || queue.current.length ? Promise.resolve(false) : send(next, { revision }),
    // A change of this board the server made for this person beside it ({ before, after, revision }), as { undo, redo }.
    stepOf: change => stepOf(change),
    // A reshape kept from the chat's preview: one step of the person's undo history, like any Keep. → { ok, note? }
    reshape: (next, revision, reshape) => inFlight.current || queue.current.length ? Promise.resolve({ ok: false }) : commit(next, { revision, reshape }),
    // A new name for the slate is a new title for its workshop: a change like any other, so it
    // waits its turn behind a save in flight and is never dropped. A name the workshop cannot
    // take is said, and the saved one goes back in the toolbar.
    rename: name => {
      const label = String(name ?? '').replace(/\s+/g, ' ').trim()
      const current = known.current?.model.workshop
      if (!editsBoard || !current || !live.current) return
      if (label === current.title) return
      try { validateWorkshop({ ...current, title: label }) } catch {
        const problem = label ? 'A name can have up to 120 characters, without < or >. The name was not changed.' : 'A slate needs a name. The name was not changed.'
        setError(problem)
        namedRef.current.onTitle?.(current.title, problem)
        return
      }
      queueChange({ rename: { title: label } })
      playRef.current()
    },
    async join() {
      if (joining || embedded || !guestAdmitted || !state.canJoin || Meteor.userId() || Meteor.loggingIn()) return
      setJoining(true)
      setError('')
      try {
        // The subscription reruns as this guest and every write still checks the current grant.
        await createAnonymousUser({ creativeEditLink: shareId })
      } catch (failure) {
        setError(guestRefusal(failure) || 'Could not join this slate. Reopen the link to check your access.')
      } finally { setJoining(false) }
    },
  }
}
