// Agents on the canvas. The server publishes a record for each agent run saving to this slate
// (agentPresence.forSlate); the engine draws each one as a named pointer with its plan
// (createAgentPresence). People's cursors come from the relay and look different: nothing a page
// sets there can draw an agent here. The corner's agents menu lists each agent; its details show the full plan.
//
// What an agent suggests is published too (agentSuggestions.forSlate) and drawn live, in place, as
// ghosts on every screen (the engine's createAgentSuggestions): each answer is one framed group with
// Keep all / Discard all on it, a ghost's own Keep and Discard show under the pointer for people who
// may edit, and Keep all, Discard all, the agent's activity with Undo, and
// Edit directly sit in its details (AgentDetails, opened from the corner's agents menu). Each choice calls suggestions.decide or agents.control, the same
// actions a token calls; the server checks the edit right again.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue, useSetAtom } from 'jotai'
import Popover from '@mui/material/Popover'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Portal from '@mui/material/Portal'
import Snackbar from '@mui/material/Snackbar'
import { visibleAgents, agentStepText, agentChecklist, agentOrigin, compat } from 'slateboxjs'
import { AgentPresence, AgentSuggestions } from '../../api/common/models'
import { clockOffset, onScreenClock } from '../../api/common/agent-clock.mjs'
import { chromeFootInset } from '../../api/common/corner-dock.mjs'
import { DOCK_RESIZED } from './CanvasCornerDock'
import { activityLine, agentsOnRoster, pendingCount, withWaiting, withoutRemoved } from '../../api/common/agent-roster.mjs'
import { alsoDone, BOARDS_KEPT_OFF, boardsKeptOff } from '../../api/common/board-away.mjs'
import { boardActivity, startOfDay } from '../../api/common/agent-board-moves.mjs'
import { undoMoves, useAgentBoardMoves } from './presence/AgentBoardMoves'
import EnterpriseSlot from '../common/EnterpriseSlot'
import Hexagon from './AgentMark'
import { canvasSeen, over } from '../../api/client/canvas-reserve.mjs'
import { canvasOpened, expectOwnRuns, openCanvas } from '../../api/client/ownRuns.mjs'
import { asSeen, decidedBefore, notKeptWords, suggestionView, useWords, wholePageCss, withoutCards, wordsLeftOut } from '../../api/common/suggestion-view.mjs'
import { nextStep, sendEdit } from '../../api/client/photoSteps.mjs'
import held from '../../api/common/design/held.mjs'
import { showingGhosts, waitingIds, withoutLanded } from '../../api/common/suggestion-ghosts.mjs'
import useOutsideApps from '../common/useOutsideApps'
import usePhoneView from '../common/usePhoneView'
import useMediaQuery from '@mui/material/useMediaQuery'
import KeepBar from './suggestions/KeepBar'
import NoteRows from './suggestions/NoteRows'
import { buttonsFor, notesGone, removeSays } from '../../api/common/note-suggestions.mjs'
import { boxAround, changeView } from '../../api/common/keep-bar.mjs'

// The roster's shared atoms and colours live in agentPresenceAtoms.mjs (no canvas code), the one copy of each.
import { agentDetailsClosed } from './presence/agentDetailsFocus.mjs'
import { agentColor, agentControlsAtom, inviteAvailableAtom, inviteRequestAtom, openAgentAtom, removedAgentsAtom, rosterExtrasAtom, rosterOnSlateAtom } from './agentPresenceAtoms.mjs'
export { agentColor, agentControlsAtom, inviteAvailableAtom, inviteRequestAtom, openAgentAtom, rosterExtrasAtom, rosterOnSlateAtom }

// The records of this slate, newest per agent, as the engine would show them now. Re-read every
// second while any is shown, so a silent or ended run leaves on time: the server's time, carried
// over to this screen's clock, so a clock that is off neither hides a live agent nor keeps a
// stale one.
export function useAgentPresence(shareId) {
  const { records, offset } = useTracker(() => {
    if (!shareId) return { records: [], offset: 0 }
    Meteor.subscribe('agentPresence.forSlate', shareId)
    const clock = AgentPresence.findOne('clock')
    return {
      records: AgentPresence.find({ agentKey: { $exists: true } }, { sort: { updatedAt: -1 } }).fetch(),
      offset: clockOffset(clock),
    }
  }, [shareId])
  // An agent removed on this page goes at once: its chip and its pointer (withoutRemoved).
  const removed = useAtomValue(removedAgentsAtom)
  const extras = useAtomValue(rosterExtrasAtom)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!records.length) return undefined
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [records.length])
  // One pointer per agent: its newest run on this slate (an agent's earlier run, such as an
  // invited agent's greeting, never draws a second pointer beside the one at work).
  const newest = new Map()
  for (const record of withoutRemoved(records, removed, extras)) {
    const who = record.agentId || record.agentKey
    if (!newest.has(who)) newest.set(who, onScreenClock(record, offset))
  }
  return { all: [...newest.values()], shown: visibleAgents([...newest.values()], Date.now()).map((item) => item.record) }
}

/** What agents suggested on this slate, oldest first, and its agent controls (paused, who edits directly). */
export function useAgentSuggestions(shareId) {
  return useTracker(() => {
    if (!shareId) return { actions: [], controls: { paused: false, modes: {}, editDirectly: false } }
    Meteor.subscribe('agentSuggestions.forSlate', shareId)
    const controls = AgentSuggestions.findOne('controls') || { paused: false, modes: {}, editDirectly: false }
    const actions = AgentSuggestions.find({ actionId: { $exists: true } }, { sort: { createdAt: 1 } }).fetch()
    return { actions, controls }
  }, [shareId])
}

// The canvas's edges a panel covers, in screen pixels (canvas-reserve.mjs canvasSeen).
// The chrome along its foot (Undo/Redo, who's here, the corner dock: data-canvas-chrome) covers it
// too, so an agent's pointer, tag and steps resting in a bottom corner sit above it, never under
// Listen to a call or the dock's cards (owner, 2026-12-02).
export const CANVAS_CHROME = over('chrome', 'undo')
export function coveredEdges(engine) {
  try {
    const svg = engine?.canvas?.node?.getBoundingClientRect?.()
    const seen = svg?.width ? canvasSeen(engine.canvas.node) : null
    if (!seen) return null
    const chrome = [...document.querySelectorAll(CANVAS_CHROME)].map((element) => element.getBoundingClientRect())
    return { right: svg.right - seen.right, bottom: Math.max(svg.bottom - seen.bottom, chromeFootInset(chrome, svg)) }
  } catch {
    return null
  }
}

// A Keep is this person's own change: the run it saves is drawn on their canvas (openCanvas, which this listener
// names for ownRuns.mjs) as one step of their undo history (ownRuns.mjs, SlateOperationListener
// draws it with ownStep), and on every other page as someone else's change. Discard saves nothing; an agent
// action's Undo is that agent's own (per action), drawn as anyone else's change.
// shown: the actions as they stood on the screen that was pressed (asSeen: a Keep saves nothing the agent has changed since).
const decide = (shareId, input, shown) => {
  const asked = Meteor.callAsync('suggestions.decide', { shareId, ...input, actionId: asSeen(shown, input) })
  // (what could not be kept is said, whichever Keep it was: a person's own newer words in the note, for one)
  asked.then((out) => { const left = notKeptWords(out) ?? decidedBefore(input, out, AgentSuggestions.findOne({ actionId: input.actionId })); if (left) window.dispatchEvent(new CustomEvent(NOT_KEPT, { detail: { shareId, left, refused: out.refused ?? [] } })) }).catch(() => {})
  // (a board they agreed to delete is no run: its page makes the step, useBoardAway.js)
  if (input.decision === 'keep') asked.then((out) => { const gone = boardsKeptOff(shown, out?.kept); if (gone.length) window.dispatchEvent(new CustomEvent(BOARDS_KEPT_OFF, { detail: { shareId, gone } })) }).catch(() => {})
  const slate = input.decision === 'keep' ? openCanvas(shareId) : null
  return slate ? expectOwnRuns(slate, asked, (out) => (out?.kept?.length ? out.revisions ?? out.revision : null)) : asked
}
/** All that waits in these answers of one agent, in the order they came. What an earlier Keep brought along (a line brings its notes) isn't asked for again. */
const decideEach = async (shareId, decision, waiting, shown) => {
  const done = new Set()
  for (const { actionId, items } of waiting) {
    if (items.every((item) => item.state !== 'pending' || done.has(item.id))) continue
    const out = await decide(shareId, { decision, actionId }, shown)
    for (const { itemId } of [...(out?.kept ?? []), ...(out?.refused ?? [])]) done.add(itemId)
  }
}
/** Keep or Discard from outside the canvas (the conversation's SuggestionChoice): the same decision as the frame's buttons. */
export const decideSuggestions = decide

export const NOTE_NOT_THERE = 'The note is locked or no longer on the slate.'
/** What a Keep left out (wordsLeftOut), used after all: this person's own change, one step of Undo for its words and one for the rest. → whether any went in */
export async function putAgentWords(shareId, left) {
  const slate = openCanvas(shareId)
  const there = left.filter(({ nodeId }) => { const options = (slate?.v2 ?? slate)?.getNode?.(nodeId)?.options; return options && !options.isLocked })
  if (!there.length) return false
  const words = there.filter(({ changes }) => !changes), others = there.filter(({ changes }) => changes)
  // (a page goes before the notes on it, which it would carry on)
  const page = ({ nodeId }) => Boolean((slate.v2 ?? slate).getNode(nodeId).options.page)
  others.sort((a, b) => page(b) - page(a))
  if (words.length) {
    nextStep(slate)
    sendEdit(slate, words.map(({ nodeId, text }) => ({ type: 'onNodeTextChanged', data: { id: nodeId, text } })))
    nextStep(slate)
  }
  if (others.length) {
    const [{ updateOps }, { default: executeSlateOperations }] = await Promise.all([import('../../api/common/suggestion-keep.mjs'), import('../../api/client/executeSlateOperations')])
    await executeSlateOperations({ slate, plan: { message: 'Used the agent’s version.', operations: others.flatMap(({ nodeId, changes }) => updateOps(nodeId, changes)) } })
  }
  return true
}

// A suggestion a person's own ask just placed (Compare looks' "Use this one") is brought into view once its group is
// drawn (suggestion-view.mjs): the conversation asks for it by action id, the listener of that slate moves the view.
const wantedInView = new Map()
const REVEAL_SUGGESTION = 'slatebox:reveal-suggestion'
/** Bring this action's group into view on the slate's canvas, now or as soon as it is drawn. */
export function revealSuggestion(shareId, actionId) {
  if (!shareId || !actionId) return
  wantedInView.set(shareId, actionId)
  window.dispatchEvent(new CustomEvent(REVEAL_SUGGESTION, { detail: { shareId } }))
}

const NOT_KEPT = 'slatebox:not-kept'
const NONE = []

// Edit directly is offered to the person who brought the agent, and to the slate's owner (the server checks again).
export const mayDirect = (controls, agentId) => Boolean(controls?.owner || (Array.isArray(controls?.mine) && controls.mine.includes(agentId)))

export default function AgentPresenceListener({ slate, canEdit = false }) {
  const { all: records } = useAgentPresence(slate.shareId)
  const { actions: suggested } = useAgentSuggestions(slate.shareId)
  // a change outside Slatebox waits for somebody who may approve it: no Approve shows to a student (server/classroom/outside-apps.mjs)
  const outsideApps = useOutsideApps()
  const actions = useMemo(() => (outsideApps ? suggested : withoutCards(suggested)), [suggested, outsideApps])
  // Each pointer knows whether its agent's suggestion still waits: its tag says "Waiting for you" then, never "Done".
  const all = useMemo(() => withWaiting(records, actions), [records, actions])
  const setControls = useSetAtom(agentControlsAtom)
  useEffect(() => { setControls(Boolean(canEdit)) }, [canEdit, setControls])
  const presence = useRef(null)
  const ghosts = useRef(null)
  // The suggestions as they were last drawn on the canvas: what its Keep is about.
  const drawn = useRef([])
  const [onCanvas, setOnCanvas] = useState([]) // the same list, for a phone's bar
  const drawGhosts = (list) => { if (!ghosts.current) return; drawn.current = list; ghosts.current.set(list); setOnCanvas(list) }
  const latest = useRef({ all, actions })
  latest.current = { all, actions }
  const canAct = useRef(canEdit)
  canAct.current = canEdit
  const [told, setTold] = useState('')
  const [leftOut, setLeftOut] = useState([])
  // Each drawing loads only when it is needed: the agents' pointers (slateboxjs/presence) when the first agent
  // arrives, the suggestions (slateboxjs/suggestions: ghosts, frames, Keep and Discard) when the first suggestion
  // waits. A slate no agent works on fetches neither.
  const wantPointers = all.length > 0
  const wantGhosts = actions.some((action) => pendingCount(action) > 0)
  useEffect(() => {
    const shareId = slate?.shareId
    if (!shareId) return undefined
    return canvasOpened(shareId, slate)
  }, [slate])
  // The page holds the v1 facade; the engine's own slate (its svg.js canvas) is slate.v2.
  const engineOf = (s) => s?.v2 ?? s
  // (on a phone a page of a design fills the canvas: no name is drawn over it)
  const pointed = (records) => held.bar?.offPages(records, engineOf(slate)) ?? records
  useEffect(() => {
    const left = ({ detail }) => {
      if (detail.shareId !== slate?.shareId) return
      setTold(detail.left)
      // (Keep all asks once for each answer: what an earlier one left out is still offered)
      const now = wordsLeftOut(latest.current.actions, detail.refused)
      setLeftOut((before) => [...before.filter((one) => !now.some(({ nodeId }) => nodeId === one.nodeId)), ...now])
    }
    window.addEventListener(NOT_KEPT, left)
    return () => window.removeEventListener(NOT_KEPT, left)
  }, [slate?.shareId])
  // What a run has just drawn has no ghost any more, though its suggestion is still said to wait for a moment.
  const landed = useRef(new Set())
  function showGhosts() {
    const waiting = waitingIds(latest.current.actions)
    for (const id of landed.current) if (!waiting.has(id)) landed.current.delete(id)
    drawGhosts(withoutLanded(latest.current.actions, landed.current))
  }
  useEffect(() => showingGhosts(engineOf(slate), (ids) => {
    for (const id of ids) landed.current.add(id)
    showGhosts()
  }), [slate])
  const said = (error) => setTold(error?.reason || error?.message || 'That did not work. Try again.')
  // The view moves only for the suggestion asked for, once its group is drawn: as a conversation preview does
  // (previewView), at once (no animation), so reduced motion is respected.
  function revealWanted() {
    const shareId = slate?.shareId
    const actionId = wantedInView.get(shareId)
    const engine = engineOf(slate)
    if (!actionId || !ghosts.current || !engine?.canvas?.viewbox) return
    const group = ghosts.current.groups().find((g) => g.actionId === actionId)
    if (!group) return
    wantedInView.delete(shareId)
    const box = engine.canvas.viewbox()
    const rect = engine.element?.getBoundingClientRect?.()
    if (!box || !rect || !(rect.width > 0) || !(box.width > 0)) return
    const next = suggestionView(group, { x: box.x, y: box.y, width: box.width, height: box.height, zoom: rect.width / box.width })
    if (!next) return
    engine.canvas.viewbox(next.x, next.y, next.width, next.height)
    engine.frameViewChanged?.()
  }
  const revealRef = useRef(revealWanted)
  revealRef.current = revealWanted
  useEffect(() => {
    const asked = (event) => { if (event.detail?.shareId === slate?.shareId) revealRef.current() }
    window.addEventListener(REVEAL_SUGGESTION, asked)
    return () => window.removeEventListener(REVEAL_SUGGESTION, asked)
  }, [slate])
  useEffect(() => {
    const engine = engineOf(slate)
    if (!wantGhosts || typeof engine?.canvas?.group !== 'function') return undefined
    let gone = false
    const shareId = slate.shareId
    import('slateboxjs/suggestions')
      .then(({ createAgentSuggestions }) => {
        if (gone) return
        ghosts.current = createAgentSuggestions(engine, {
          canAct: () => canAct.current,
          onKeep: ({ actionId, itemId }) => decide(shareId, { decision: 'keep', actionId, itemIds: [itemId] }, drawn.current).catch(said),
          onDiscard: ({ actionId, itemId }) => decide(shareId, { decision: 'discard', actionId, itemIds: [itemId] }).catch(said),
          // Keep all / Discard all on an answer's frame: its waiting items at once (one save, one Undo).
          onKeepAll: (actionId) => decide(shareId, { decision: 'keep', actionId }, drawn.current).catch(said),
          onDiscardAll: (actionId) => decide(shareId, { decision: 'discard', actionId }).catch(said),
          // An action card (a change outside Slatebox) shows Approve and Decline, which are Keep and Discard of its note
          // alone. Try again anyway, on a card whose change may have been made already, sends it once more on purpose.
          onTryAgain: ({ actionId, itemId }) => {
            const cardId = latest.current.actions.find((a) => a.actionId === actionId)?.items?.find((i) => i.id === itemId)?.card?.id
            if (cardId) Meteor.callAsync('connectors.approve', { cardId, again: true }).then((out) => { if (out?.say) setTold(out.say) }).catch(said)
          },
          toNode: compat.v1NodeToV2,
        })
        showGhosts()
        revealRef.current()
      })
      .catch((error) => console.warn('Suggestions on this slate could not be drawn.', error))
    return () => {
      gone = true
      ghosts.current?.destroy()
      ghosts.current = null
      setOnCanvas([])
    }
  }, [slate, wantGhosts])
  useEffect(() => {
    const engine = engineOf(slate)
    if (!wantPointers || typeof engine?.canvas?.group !== 'function') return undefined
    let gone = false
    import('slateboxjs/presence')
      .then(({ createAgentPresence }) => {
        if (gone) return
        // What Ask Slatebox or the settings cover of the canvas is not view: pointers, tags and the
        // edge marker of an agent working out of sight stay in what people can see. A pointer can point
        // at a ghost (ghost-<id>) as soon as it is drawn, whichever entry loaded first.
        presence.current = createAgentPresence(engine, { insets: () => coveredEdges(engine) })
        presence.current.set(pointed(latest.current.all))
      })
      .catch((error) => console.warn('Agents on this slate could not be drawn.', error))
    // The corner dock grew or shrank (a Listening bar, a card): a pointer resting above it moves too.
    const redraw = () => presence.current?.set(pointed(latest.current.all))
    window.addEventListener(DOCK_RESIZED, redraw)
    return () => {
      window.removeEventListener(DOCK_RESIZED, redraw)
      gone = true
      presence.current?.destroy()
      presence.current = null
    }
  }, [slate, wantPointers])
  useEffect(() => {
    showGhosts()
    revealRef.current()
  }, [actions, canEdit])
  useEffect(() => {
    presence.current?.set(pointed(all))
  }, [all])
  // On a phone what agents suggest is decided in the bar at its foot, elsewhere beside the notes it is about (NoteRows).
  const phone = usePhoneView(), narrow = useMediaQuery('(max-width:599.95px)', { noSsr: true }), small = phone || narrow
  // (the frames of new notes that wait, with their labels and buttons: no rows stand on them)
  const drawnBoxes = useCallback(() => (ghosts.current?.groups() ?? []).flatMap(({ frame, tag, all }) => [frame, tag, all]), [])
  // A phone's bar (KeepBar): all of one agent's waiting changes, as they are drawn, in the order they came, and the way to them.
  const decideAll = async (decision, { actions: waiting }) => {
    try {
      await decideEach(slate.shareId, decision, waiting, onCanvas)
    } catch (error) { said(error) }
  }
  const showChange = ({ actions: waiting }, foot) => {
    const engine = engineOf(slate), box = engine?.canvas?.viewbox?.(), rect = engine?.element?.getBoundingClientRect?.()
    if (!ghosts.current || !box || !rect || !(rect.width > 0) || !(box.width > 0)) return
    const its = boxAround(ghosts.current.shown().filter(({ actionId }) => waiting.some((action) => action.actionId === actionId)).map((one) => one.box))
    // (a move: where the note would go is to be seen as well)
    const goes = waiting.flatMap(({ items }) => items).filter(({ state, kind, changes }) => state === 'pending' && kind === 'update' && (changes?.x ?? changes?.y) !== undefined)
      .flatMap(({ nodeId, changes }) => { const o = engine.getNode?.(nodeId)?.options; return o ? [{ x: changes.x ?? o.x, y: changes.y ?? o.y, w: changes.width ?? o.width, h: changes.height ?? o.height }] : [] })
    const all = boxAround([...(its ? [{ x: its.x, y: its.y, w: its.width, h: its.height }] : []), ...goes])
    const next = changeView(all, { x: box.x, y: box.y, width: box.width, height: box.height, zoom: rect.width / box.width }, { foot })
    if (!next) return
    engine.canvas.viewbox(next.x, next.y, next.width, next.height)
    engine.frameViewChanged?.()
  }
  const over = () => { setTold(''); setLeftOut([]) }
  // (over the agent's panel, whose Keep all this may be about: it can be pressed there, and the press that closes the panel leaves it)
  const css = useMemo(() => wholePageCss(actions), [actions])
  return <>
    {css && <style data-whole-page-suggestions="">{css}</style>}
    {!(canEdit && small) && <NoteRows engine={engineOf(slate)} actions={onCanvas} canEdit={canEdit} drawnBoxes={drawnBoxes}
      decide={(decision, { actionId, itemId }) => decide(slate.shareId, { decision, actionId, itemIds: [itemId] }, drawn.current).catch(said)} />}
    <KeepBar engine={engineOf(slate)} element={engineOf(slate)?.element ?? null} actions={canEdit ? onCanvas : NONE} decide={decideAll} show={showChange} />
    <Portal><Snackbar open={Boolean(told)} autoHideDuration={leftOut.length ? 12000 : 5000} message={told}
      onClose={(_, reason) => { if (reason !== 'clickaway') over() }}
      action={leftOut.length ? <Button color="inherit" size="small" data-agent-words-use="" onClick={() => { const put = putAgentWords(slate?.shareId, leftOut); over(); put.then((any) => { if (!any) setTold(NOTE_NOT_THERE) }, said) }}>{useWords(leftOut)}</Button> : null} /></Portal>
  </>
}

/** The agents on this slate's roster, as the corner's pill and menu list them (agentsOnRoster). */
export function useRosterAgents(shareId) {
  const records = useAgentPresence(shareId).shown
  const { actions, controls } = useAgentSuggestions(shareId)
  const extras = useAtomValue(rosterExtrasAtom)
  const agents = useMemo(() => agentsOnRoster(records, actions, Date.now(), extras), [records, actions, extras])
  return { agents, controls }
}

/** Pause all agents on the slate, or resume them (agents.control; the server checks the edit right). */
export const togglePaused = (shareId, controls) => Meteor.callAsync('agents.control', { shareId, paused: !controls.paused })

/**
 * One agent's details, opened from its row in the corner's agents menu (or the agent trigger): the
 * plan, Keep all and Discard all, the agent's activity with Undo, Edit directly where settings allow
 * it, and an invited agent's own controls (the agents.chip slot: ask, sign in again, remove).
 */
export function AgentDetails({ agent, anchorEl = null, onClose, shareId = null }) {
  const { controls } = useAgentSuggestions(shareId)
  const canEdit = useAtomValue(agentControlsAtom)
  const [told, setTold] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (work) => {
    setBusy(true)
    try {
      await work()
    } catch (error) {
      setTold(error?.reason || error?.message || 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const decideAll = (which, decision) => run(() => decideEach(shareId, decision, which.actions.filter((a) => pendingCount(a) > 0), which.actions))
  const openAgent = agent
  // (a change outside Slatebox has its own Approve on the slate: Keep all leaves it)
  const waiting = (openAgent?.actions ?? []).flatMap(({ items }) => items ?? []).filter((item) => item.state === 'pending' && !item.card)
  // Its changes to the slate's boards today (their receipts: agent-board-moves.mjs), with Undo while nothing changed since.
  const boardMoves = boardActivity(useAgentBoardMoves(shareId, canEdit), { agentId: openAgent?.agentId ?? null, since: startOfDay() }).slice(0, 8)
  // The panel grows after it opens (the invited agent's own controls load in), so it is measured
  // again whenever its size changes; otherwise it keeps its first, shorter spot and runs off the
  // bottom of the screen. Taller than the screen, it scrolls inside.
  const popover = useRef(null)
  const [panel, setPanel] = useState(null)
  useEffect(() => {
    if (!panel || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(() => popover.current?.updatePosition())
    watch.observe(panel)
    return () => watch.disconnect()
  }, [panel])
  return (
    <>
      <Popover
        action={popover}
        open={Boolean(openAgent && anchorEl)}
        anchorEl={anchorEl}
        // Closed by "Ask in chat", focus goes straight to Ask Slatebox's box: the popover gives nothing back (its restore
        // left focus on the page body for ~350 ms, r2w2-1213). Closed with Escape or a click outside, it goes back to the
        // agent trigger it opened at, while that is still on the page, once the popover has closed (agentDetailsClosed).
        disableRestoreFocus
        onClose={(event, reason) => {
          onClose?.(event, reason)
          agentDetailsClosed(anchorEl)
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { mt: -1, borderRadius: 2.5, maxHeight: 'calc(100% - 32px)', overflowY: 'auto' } } }}
      >
        {openAgent && (
          <Box ref={setPanel} sx={{ p: 2, width: 340, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' }} aria-label={openAgent.label + ' details'} data-agent-panel="">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Hexagon color={agentColor(openAgent.colorIndex)} size={22} style={{}} />
              <Typography variant="subtitle2">{openAgent.label}</Typography>
            </Box>
            {agentOrigin(openAgent) && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{agentOrigin(openAgent)}</Typography>}
            {openAgent.record && (agentChecklist(openAgent.record).length ? (
              <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1 }}>
                {agentChecklist(openAgent.record).map((line, index) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <Typography component="li" variant="body2" key={index}>{line}</Typography>
                ))}
              </Box>
            ) : (
              <Typography variant="body2" sx={{ mt: 1 }}>{agentStepText({ ...openAgent.record, waiting: openAgent.waiting > 0 }) || 'Working on this slate'}</Typography>
            ))}
            {!canEdit && controls.paused && <Typography variant="body2" sx={{ mt: 1, color: 'text.secondary' }}>Agents are paused on this slate.</Typography>}
            {/* Enterprise: an invited agent's own controls (ask it, sign in again, remove it). Empty where enterprise code is locked. */}
            {openAgent.invited && (
              <EnterpriseSlot name="agents.chip" agentId={openAgent.agentId} shareId={shareId} canEdit={canEdit} paused={Boolean(controls.paused)} waiting={openAgent.waiting} />
            )}
            {openAgent.waiting > 0 && (
              <Box sx={{ mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <Typography variant="body2" sx={{ flex: '1 1 140px' }}>{openAgent.waiting} suggestion{openAgent.waiting === 1 ? '' : 's'} on the slate{notesGone(openAgent.actions)}</Typography>
                {/* What Keep all also does that the slate doesn't show: boards deleted, the real size it ends with. */}
                {alsoDone(openAgent.actions) && (
                  <Typography variant="body2" sx={{ width: '100%', color: 'text.secondary' }} data-agent-also-sets="">{alsoDone(openAgent.actions)}</Typography>
                )}
                {canEdit && (
                  <>
                    <Button size="small" variant="contained" disabled={busy} data-keep-all="" aria-label={removeSays(waiting, openAgent.label)} onClick={() => decideAll(openAgent, 'keep')}>{buttonsFor(waiting).yes}</Button>
                    <Button size="small" disabled={busy} data-discard-all="" onClick={() => decideAll(openAgent, 'discard')}>{buttonsFor(waiting).no}</Button>
                  </>
                )}
              </Box>
            )}
            {(openAgent.actions.length > 0 || boardMoves.length > 0) && (
              <Box sx={{ mt: 1.5 }} aria-label="Activity" data-agent-activity="">
                <Typography variant="overline" sx={{ lineHeight: 1.5 }}>Activity</Typography>
                {boardMoves.map((move) => (
                  <Box key={move.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }} data-agent-board-move={move.id}>
                    <Typography variant="body2" sx={{ flex: 1 }}>
                      {move.text}{' · '}{new Date(move.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{move.undone ? ' · undone' : ''}
                    </Typography>
                    {canEdit && !move.undone && (
                      <Button size="small" disabled={busy} data-undo-board-move="" onClick={() => run(() => undoMoves(shareId, [move.id]))}>Undo</Button>
                    )}
                  </Box>
                ))}
                {[...openAgent.actions].reverse().slice(0, 8).map((action) => (
                  <Box key={action.actionId} sx={{ display: 'flex', alignItems: 'center', gap: 1 }} data-agent-action={action.actionId}>
                    <Typography variant="body2" sx={{ flex: 1 }}>{activityLine(action)}</Typography>
                    {canEdit && action.undoable && (
                      <Button size="small" disabled={busy} data-undo-action="" onClick={() => run(() => decide(shareId, { decision: 'undo', actionId: action.actionId }))}>Undo</Button>
                    )}
                  </Box>
                ))}
              </Box>
            )}
            {controls.editDirectly && openAgent.agentId && controls.modes?.[openAgent.agentId] === 'direct' && !mayDirect(controls, openAgent.agentId) && (
              <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }} data-agent-direct-by="">
                <Typography variant="body2" sx={{ flex: 1 }}>
                  Edits directly{controls.modeBy?.[openAgent.agentId] ? ` (set by ${controls.modeBy[openAgent.agentId]})` : ''}
                </Typography>
                {canEdit && (
                  <Button size="small" disabled={busy} data-agent-back-to-suggest=""
                    onClick={() => run(() => Meteor.callAsync('agents.control', { shareId, agentId: openAgent.agentId, editing: 'suggest' }))}>Back to suggestions</Button>
                )}
              </Box>
            )}
            {canEdit && controls.editDirectly && openAgent.agentId && !Meteor.user()?.isAnonymous && mayDirect(controls, openAgent.agentId) && (
              <FormControlLabel
                sx={{ mt: 1 }}
                control={(
                  <Switch size="small" checked={controls.modes?.[openAgent.agentId] === 'direct'} disabled={busy}
                    onChange={(event) => run(() => Meteor.callAsync('agents.control', { shareId, agentId: openAgent.agentId, editing: event.target.checked ? 'direct' : 'suggest' }))} />
                )}
                label={<Typography variant="body2">Edit directly (no suggestions; each change can be undone)</Typography>}
              />
            )}
          </Box>
        )}
      </Popover>
      <Snackbar open={Boolean(told)} autoHideDuration={5000} onClose={(_, reason) => { if (reason !== 'clickaway') setTold('') }} message={told} />
    </>
  )
}
