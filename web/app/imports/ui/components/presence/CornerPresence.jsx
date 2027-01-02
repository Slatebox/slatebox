// The canvas's bottom-left corner, beside Undo and Redo and on the zoom control's baseline: one calm
// pill with who's on the slate. People are round avatars (you first), agents are hexagons; the agent
// group opens the agents menu (each agent's details, Agent tasks, + Invite agent, Pause all agents)
// and carries a badge when tasks wait. It replaces the full-width strip with its dark border, the
// floating "+ Invite agent", the dashed agent chips with their loose Pause button and the separate
// Agent tasks pill. What it shows in each state is cornerModel's (corner-model.mjs).
//
// On a phone viewing the slate there are no controls: the pill is one button that lists everyone here,
// agents and who added them included, and it steps aside while Ask Slatebox's sheet is open.
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Snackbar from '@mui/material/Snackbar'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import { agentOrigin } from 'slateboxjs'
import { collaborationUsers, conversationMinimised, huddleSpeaking, openChatWithAtom } from '../../jotai/atoms'
import { AgentDetails, inviteAvailableAtom, inviteRequestAtom, openAgentAtom, rosterOnSlateAtom, togglePaused, useRosterAgents } from '../AgentPresenceListener'
import AgentTasksPanel, { agentTasksOpenAtom, useAgentTasks } from '../AgentTasksPanel'
import { agentChanges, cornerModel, cornerPlace, CORNER_MARK_VAR, PILL_ABOVE_MARK, PILL_HEIGHT, pillAboveMark } from '../../../api/common/corner-model.mjs'
import { OVER } from '../../../api/client/canvas-reserve.mjs'
import { DOCK_MOVE, UNDO_RISE_VAR } from '../../../api/common/corner-dock.mjs'
import { pillColors, triggerSx } from './marks'
import PeopleStack from './PeopleStack'
import AgentStack, { AgentMarks } from './AgentStack'
import AgentsMenu from './AgentsMenu'
import PeopleList from './PeopleList'
import Beside from '../../common/Beside'
import { Guarded } from '../../common/guarded'

// The widest the full pill gets (4 avatars + N, 3 hexagons + N, Paused, the caret and the badge), in px.
const FULL_PILL = 310

/**
 * Whether the room from the end of Undo and Redo to the zoom control is short of the full pill. It
 * follows the window, Ask Slatebox opening or closing (the canvas page writes --sb-canvas-right on the
 * root's style) and Undo and Redo moving (--sb-undo-redo-end).
 */
function useShortRoom(off) {
  const [short, setShort] = useState(false)
  useLayoutEffect(() => {
    if (off || typeof document === 'undefined') return undefined
    const root = document.documentElement
    const measure = () => {
      const css = getComputedStyle(root)
      const start = Math.max(parseFloat(css.getPropertyValue('--sb-undo-redo-end')) || 8, parseFloat(css.getPropertyValue('--sb-made-with-end')) || 0) + 8
      const zoom = document.querySelector(OVER.zoom)
      const box = zoom?.getBoundingClientRect()
      const end = box && box.width ? box.left : window.innerWidth - (parseFloat(css.getPropertyValue('--sb-canvas-right')) || 0) - 260
      setShort(end - start - 12 < FULL_PILL)
    }
    measure()
    const watch = new MutationObserver(measure)
    watch.observe(root, { attributes: true, attributeFilter: ['style'] })
    window.addEventListener('resize', measure)
    // The zoom control is drawn by the engine after the board loads.
    const later = setTimeout(measure, 1500)
    return () => { watch.disconnect(); window.removeEventListener('resize', measure); clearTimeout(later) }
  }, [off])
  return short
}

/**
 * Whether the pill may show yet. Where Undo and Redo show (`undoRedo`), the pill starts right of where they end
 * (--sb-undo-redo-end); they load on their own (a dynamic import), so a pill drawn first sat at the corner and then
 * moved right when they arrived (a layout shift, canvas lazy panels 2026-12-15). It stays hidden until they have
 * placed themselves (or 3 s, should they never come); hidden, its arrival moves nothing.
 */
function useUndoRedoPlaced(undoRedo) {
  const read = () => typeof document === 'undefined' || Boolean(document.documentElement.style.getPropertyValue('--sb-undo-redo-end'))
  // Undo and Redo may be wanted only after the pill mounts (the slate drawn, 2026-12-19): not wanted yet is not placed.
  const [placed, setPlaced] = useState(read)
  useLayoutEffect(() => {
    if (placed || !undoRedo) return undefined
    const check = () => { if (read()) setPlaced(true) }
    check()
    const watch = new MutationObserver(check)
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    const later = setTimeout(() => setPlaced(true), 3000)
    return () => { watch.disconnect(); clearTimeout(later) }
  }, [placed, undoRedo])
  return placed || !undoRedo
}

/**
 * Whether the pill stands above the "Made with Slatebox" mark: on a phone, where the two and the zoom column do not fit side
 * by side (pillAboveMark). It follows the people who come and go (the pill's own width), the mark, and the window. The
 * corner's dock is told how high the pill reaches then, as Undo and Redo tell it (they and the mark never show together).
 */
function useAboveMark(pill, narrow) {
  const [above, setAbove] = useState(false)
  useLayoutEffect(() => {
    if (!pill || !narrow || typeof document === 'undefined') { setAbove(false); return undefined }
    const root = document.documentElement
    const measure = () => {
      const zoom = document.querySelector(OVER.zoom)?.getBoundingClientRect()
      const markEnd = parseFloat(root.style.getPropertyValue(CORNER_MARK_VAR)) || 0
      setAbove(pillAboveMark({ narrow, markEnd, width: pill.scrollWidth + 2, zoomLeft: zoom?.width ? zoom.left : null }))
    }
    measure()
    const marks = new MutationObserver(measure)
    marks.observe(root, { attributes: true, attributeFilter: ['style'] })
    const people = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    people?.observe(pill)
    window.addEventListener('resize', measure)
    // the zoom control is drawn by the engine after the board loads
    const later = setTimeout(measure, 1500)
    return () => { marks.disconnect(); people?.disconnect(); window.removeEventListener('resize', measure); clearTimeout(later) }
  }, [pill, narrow])
  useLayoutEffect(() => {
    if (!above) return undefined
    const root = document.documentElement.style
    const rise = `${PILL_ABOVE_MARK + PILL_HEIGHT}px`
    root.setProperty(UNDO_RISE_VAR, rise)
    window.dispatchEvent(new Event(DOCK_MOVE))
    return () => {
      if (root.getPropertyValue(UNDO_RISE_VAR) === rise) root.removeProperty(UNDO_RISE_VAR)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
  }, [above])
  return above
}

export default function CornerPresence({ slate, localCollaborator = null, canEdit = false, phoneView = false, chatOpen = false, embed = false, undoRedo = false }) {
  const placed = useUndoRedoPlaced(undoRedo)
  const shareId = slate?.shareId
  const theme = useTheme()
  const colors = pillColors(theme)
  const narrow = useMediaQuery('(max-width:599.95px)')
  // Where Ask Slatebox is a sheet over the canvas, not a panel beside it (the canvas page's own width for it).
  const sheet = useMediaQuery('(max-width:999.95px)')
  const presenceOnly = Boolean(phoneView || embed)
  const signedIn = useTracker(() => Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), [])
  const others = useAtomValue(collaborationUsers)
  const speaking = useAtomValue(huddleSpeaking)
  const { agents: roster, controls } = useRosterAgents(shareId)
  // Ask Slatebox reads who is on the roster when a message is sent ("X isn't on this slate. Agents on it: …")
  const setRosterOnSlate = useSetAtom(rosterOnSlateAtom)
  const rosterKey = JSON.stringify(roster.map((agent) => [agent.agentId ?? agent.key, agent.label || 'Agent', Boolean(agent.invited)]))
  useEffect(() => {
    setRosterOnSlate(JSON.parse(rosterKey).map(([agentId, label, invited]) => ({ agentId, label, invited })))
    return () => setRosterOnSlate([])
  }, [rosterKey, setRosterOnSlate])
  const canTasks = Boolean(canEdit && signedIn && !presenceOnly)
  const { tasks, waiting, active } = useAgentTasks(shareId, canTasks)
  const canInvite = useAtomValue(inviteAvailableAtom)
  const setInvite = useSetAtom(inviteRequestAtom)
  const [tasksOpen, setTasksOpen] = useAtom(agentTasksOpenAtom)
  const [wantOpen, setWantOpen] = useAtom(openAgentAtom)
  const [chatMinimised, setChatMinimised] = useAtom(conversationMinimised)

  const people = useMemo(() => [
    { key: 'you', name: 'You', color: localCollaborator?.color, you: true, speaking: Boolean(speaking?.you) },
    ...others.map((person) => ({ key: person.key, name: person.userName, color: person.color, solid: Boolean(person.solid), speaking: Boolean(speaking?.name && speaking.name === person.userName) })),
  ], [others, localCollaborator?.color, speaking])
  const agents = useMemo(() => roster.map((agent) => ({ ...agent, name: agent.label || 'Agent', byline: agentOrigin(agent) })), [roster])
  const compact = useShortRoom(presenceOnly)
  const model = cornerModel({
    people, agents, tasks: { open: active, needYou: waiting }, paused: Boolean(controls.paused),
    canEdit, canTasks, canInvite, presenceOnly, compact,
  })

  const [pill, setPill] = useState(null)
  const above = useAboveMark(pill, narrow)
  const trigger = useRef(null)
  const peopleButton = useRef(null)
  const menuId = useId()
  const [menuOpen, setMenuOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [details, setDetails] = useState(null) // the agent's key
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState('')

  // Asked to open one agent's details (just invited, or from Ask Slatebox): once it is on the roster,
  // open them at the agent trigger (the menu closes first, so its row is no anchor to keep), or at the pill where
  // there is no trigger (a phone viewing the slate). Ask Slatebox's sheet covers them there: it goes down to its bar.
  useEffect(() => {
    if (!wantOpen) return
    const agent = agents.find((a) => a.agentId === wantOpen)
    if (!agent || !(trigger.current || pill)) return
    if (sheet && chatOpen) setChatMinimised(true)
    setMenuOpen(false)
    setListOpen(false)
    setDetails(agent.key)
    setWantOpen(null)
  }, [wantOpen, agents, setWantOpen, pill, sheet, chatOpen, setChatMinimised])

  // "Ask in chat" on an agent's details: they close, so Ask Slatebox (replying to that agent) is in sight.
  const chatWith = useAtomValue(openChatWithAtom)
  useEffect(() => {
    if (!chatWith?.agentId) return
    setDetails(null)
    setMenuOpen(false)
  }, [chatWith?.nonce])

  // A polite word when an agent joins or leaves (never on the first load).
  const [said, setSaid] = useState('')
  const seen = useRef(null)
  const roll = JSON.stringify(agents.map((a) => [a.key, a.name]))
  useEffect(() => {
    const now = agents.map((a) => ({ key: a.key, name: a.name }))
    if (seen.current) {
      const words = agentChanges(seen.current, now)
      if (words) setSaid(words)
    }
    seen.current = now
  }, [roll])

  const openAgent = details && agents.find((agent) => agent.key === details)
  // The corner's stack (CanvasCornerDock.jsx) stands on what lies under it, this pill too: it hears when the pill shows,
  // goes, or changes size (a visitor's line over the mark, then a second person arrives).
  useLayoutEffect(() => {
    if (!pill || typeof window === 'undefined') return undefined
    const moved = () => window.dispatchEvent(new Event(DOCK_MOVE))
    moved()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(moved) : null
    watch?.observe(pill)
    return () => { watch?.disconnect(); moved() }
  }, [pill, model.hidden, narrow && chatOpen, placed])
  if (!shareId) return null
  const hiddenNow = model.hidden || (narrow && chatOpen && !chatMinimised)
  const pause = async () => {
    setBusy(true)
    try {
      await togglePaused(shareId, controls)
    } catch (error) {
      setTold(error?.reason || error?.message || 'That did not work. Try again.')
    } finally {
      setBusy(false)
      setMenuOpen(false)
    }
  }
  // Beside Undo and Redo, on the zoom control's baseline, above a board's docked rows (cornerPlace).
  const place = cornerPlace(narrow, { above })
  const divider = <Box component="span" aria-hidden="true" sx={{ width: '1px', height: 20, bgcolor: colors.border, mx: 0.5, flex: 'none' }} />
  return (
    <>
      <Box ref={setPill} role="group" aria-label="On this slate" data-corner-presence="" data-canvas-chrome="" data-presence-only={presenceOnly ? '' : undefined}
        sx={{
          position: 'fixed', zIndex: 1200, ...place, display: hiddenNow ? 'none' : 'inline-flex', alignItems: 'center', visibility: placed ? undefined : 'hidden',
          boxSizing: 'border-box', height: PILL_HEIGHT, px: '4px', borderRadius: '19px', maxWidth: above ? 'calc(100vw - 24px)' : 'calc(100vw - max(var(--sb-undo-redo-end, 8px), var(--sb-made-with-end, 0px)) - 24px)',
          bgcolor: colors.surface, color: colors.ink, border: `1px solid ${colors.border}`, boxShadow: colors.shadow,
        }}>
        {presenceOnly ? (
          <ButtonBase aria-haspopup="dialog" aria-expanded={listOpen ? 'true' : 'false'} aria-label={model.list + '. ' + model.people.label}
            data-people-open="" ref={peopleButton} onClick={() => setListOpen(true)} sx={triggerSx(colors)}>
            <PeopleStack people={model.people} colors={colors} />
            {model.agents.count > 0 && <>{divider}<AgentMarks agents={model.agents} colors={colors} /></>}
          </ButtonBase>
        ) : (
          <>
            <ButtonBase aria-haspopup="dialog" aria-expanded={listOpen ? 'true' : 'false'} aria-label={model.people.label}
              data-people-open="" ref={peopleButton} onClick={() => setListOpen(true)} sx={triggerSx(colors)}>
              <Beside again={shareId}><PeopleStack people={model.people} colors={colors} /></Beside>
            </ButtonBase>
            {/* on its own: who's here and Pause all agents never go together */}
            {model.agents.show && (
              <Guarded what="The agents menu" again={shareId}>
                {divider}
                <AgentStack ref={trigger} agents={model.agents} canInvite={model.menu.invite} compact={model.compact} colors={colors} open={menuOpen} menuId={menuId} onOpen={() => setMenuOpen(true)} />
              </Guarded>
            )}
          </>
        )}
        <Box component="span" role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{said}</Box>
      </Box>
      <Guarded what="The list of people" again={listOpen} onClose={() => setListOpen(false)}>
      <PeopleList anchorEl={peopleButton.current} open={listOpen && !hiddenNow} onClose={() => setListOpen(false)} people={people}
        rows={presenceOnly ? model.rows : []} agents={agents} paused={model.agents.paused} colors={colors}
        onAgent={embed ? null : (key) => { setListOpen(false); setDetails(key) }} />
      </Guarded>
      <Guarded what="The agents menu" again={menuOpen} onClose={() => setMenuOpen(false)}>
      {!presenceOnly && (
        <AgentsMenu id={menuId} anchorEl={trigger.current} open={menuOpen && model.agents.show && !hiddenNow} onClose={() => setMenuOpen(false)}
          model={model} agents={agents} colors={colors} busy={busy}
          onAgent={(key) => { setMenuOpen(false); setDetails(key) }}
          onTasks={() => { setMenuOpen(false); setTasksOpen(true) }}
          onInvite={() => { setMenuOpen(false); setInvite(trigger.current) }}
          onPause={pause} />
      )}
      </Guarded>
      <Guarded what="The agent's details" again={details} onClose={() => setDetails(null)}>
      <AgentDetails agent={openAgent || null} anchorEl={openAgent && !hiddenNow ? trigger.current || pill : null} shareId={shareId} onClose={() => setDetails(null)} />
      </Guarded>
      <Guarded what="Agent tasks" again={Boolean(tasksOpen)} onClose={() => setTasksOpen(false)}>
      {canTasks && <AgentTasksPanel shareId={shareId} canEdit={canTasks} tasks={tasks} anchorEl={tasksOpen && !hiddenNow ? pill : null} />}
      </Guarded>
      <Snackbar open={Boolean(told)} autoHideDuration={5000} onClose={(_, reason) => { if (reason !== 'clickaway') setTold('') }} message={told} />
    </>
  )
}
