// The canvas's bottom-left presence pill (CornerPresence): what it shows in every state, decided by
// cornerModel. One calm pill beside Undo and Redo replaces the full-width strip, the floating
// "+ Invite agent", the dashed agent chips with their loose Pause button, and the separate Agent tasks pill.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { agentChanges, cornerModel, cornerPlace, initialsOf, namesText, pillAboveMark } from '../web/app/imports/api/common/corner-model.mjs'

const you = { key: 'you', name: 'You', you: true }
const PEOPLE = [you, ...['Ana Ruiz', 'Ben Ott', 'Chen Li', 'Dee Park', 'Eli Moss'].map((name) => ({ key: name, name }))]
const AGENTS = [
  { key: 'g', agentId: 'g', name: 'Google Drive', byline: 'added by you', live: true, waiting: 0 },
  { key: 's', agentId: 's', name: 'Slatebox agent', byline: '', live: false, waiting: 2 },
  { key: 'h', agentId: 'h', name: 'GitHub', byline: 'added by Ana Ruiz', state: 'needs sign-in', waiting: 0 },
  { key: 'u', agentId: 'u', name: 'HubSpot', byline: 'added by Ben Ott', live: true, waiting: 0 },
  { key: 'a', agentId: 'a', name: 'Asana', byline: 'added by you', live: true, waiting: 0 },
]
const editor = { canEdit: true, canTasks: true, canInvite: true }
const src = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('empty: just you and no agents; an editor gets "+ Agents" with its menu, a non-editor no agent group', () => {
  const m = cornerModel({ people: [you], ...editor })
  assert.equal(m.hidden, false)
  assert.deepEqual(m.people.shown.map((p) => p.name), ['You'])
  assert.equal(m.people.more, 0)
  assert.equal(m.people.label, '1 person here: You')
  assert.equal(m.agents.show, true)
  assert.equal(m.agents.empty, true)
  assert.equal(m.agents.label, 'Agents, none on this slate yet')
  // Pause would do nothing with no agents: never an item that does nothing.
  assert.deepEqual([m.menu.tasks, m.menu.invite, m.menu.pause], [true, true, false])
  const viewer = cornerModel({ people: [you] })
  assert.equal(viewer.agents.show, false)
  assert.deepEqual([viewer.menu.tasks, viewer.menu.invite, viewer.menu.pause], [false, false, false])
  // A build without enterprise code has no Invite; a guest who may edit has no tasks.
  const guest = cornerModel({ people: [you], canEdit: true, canTasks: false, canInvite: false })
  assert.equal(guest.agents.show, false, 'nothing in the menu and no agents: no agent group')
})

test('one agent: its hexagon and the caret; its row says who added it and what it is doing', () => {
  const m = cornerModel({ people: [you], agents: AGENTS.slice(0, 1), ...editor })
  assert.equal(m.agents.shown.length, 1)
  assert.equal(m.agents.more, 0)
  assert.equal(m.agents.empty, false)
  assert.equal(m.agents.label, 'Agents, 1 on this slate')
  assert.deepEqual(m.rows[0], { key: 'g', agentId: 'g', name: 'Google Drive', byline: 'added by you', status: 'working', waiting: '', label: 'Google Drive, added by you, working' })
  assert.equal(m.menu.pause, true)
  assert.equal(m.menu.pauseLabel, 'Pause all agents')
})

test('6 people and 5 agents: 4 avatars + 2, 3 hexagons + 2, all within the one pill', () => {
  const m = cornerModel({ people: PEOPLE, agents: AGENTS, ...editor })
  assert.deepEqual(m.people.shown.map((p) => p.name), ['You', 'Ana Ruiz', 'Ben Ott', 'Chen Li'])
  assert.equal(m.people.more, 2)
  assert.equal(m.people.label, '6 people here: You, Ana Ruiz, Ben Ott, Chen Li, Dee Park and 1 more')
  assert.equal(m.agents.shown.length, 3)
  assert.equal(m.agents.more, 2)
  assert.equal(m.rows.length, 5, 'every agent has its row in the menu')
  assert.equal(m.rows[1].waiting, '2 waiting')
  assert.equal(m.rows[2].status, 'needs sign-in')
})

test('compact (little room beside the zoom control): 2 avatars + 4, 2 hexagons + 3, the same rows and labels', () => {
  const m = cornerModel({ people: PEOPLE, agents: AGENTS, paused: true, compact: true, ...editor })
  assert.equal(m.compact, true)
  assert.deepEqual(m.people.shown.map((p) => p.name), ['You', 'Ana Ruiz'])
  assert.equal(m.people.more, 4)
  assert.equal(m.agents.shown.length, 2)
  assert.equal(m.agents.more, 3)
  assert.equal(m.rows.length, 5, 'every agent keeps its row in the menu')
  assert.equal(m.people.label, '6 people here: You, Ana Ruiz, Ben Ott, Chen Li, Dee Park and 1 more')
  assert.equal(m.agents.label, 'Agents, 5 on this slate, paused')
})

test('tasks: a count badge when tasks need you, a neutral dot when some are open, never a separate pill', () => {
  const need = cornerModel({ people: [you], agents: AGENTS.slice(0, 2), tasks: { open: 3, needYou: 2 }, ...editor })
  assert.deepEqual(need.agents.badge, { kind: 'count', count: 2 })
  assert.equal(need.agents.label, 'Agents, 2 on this slate, 2 tasks need you')
  assert.equal(need.menu.tasksSummary, '3 open · 2 need you')
  const open = cornerModel({ people: [you], agents: AGENTS.slice(0, 2), tasks: { open: 1, needYou: 0 }, ...editor })
  assert.deepEqual(open.agents.badge, { kind: 'dot' })
  assert.equal(open.menu.tasksSummary, '1 open')
  assert.equal(open.agents.label, 'Agents, 2 on this slate, 1 task open')
  assert.equal(cornerModel({ people: [you], ...editor }).agents.badge, null)
  assert.equal(cornerModel({ people: [you], ...editor }).menu.tasksSummary, 'None open')
  // Who may not see tasks never sees their badge.
  assert.equal(cornerModel({ people: [you], agents: AGENTS, tasks: { open: 3, needYou: 2 }, canEdit: true }).agents.badge, null)
})

test('paused: the tag, Resume agents in the menu, every row says paused; who may not edit sees the tag only', () => {
  const m = cornerModel({ people: [you], agents: AGENTS.slice(0, 3), paused: true, ...editor })
  assert.equal(m.agents.paused, true)
  assert.equal(m.menu.pauseLabel, 'Resume agents')
  assert.equal(m.agents.label, 'Agents, 3 on this slate, paused')
  assert.deepEqual(m.rows.map((r) => r.status), ['paused', 'paused', 'needs sign-in'])
  const viewer = cornerModel({ people: [you], agents: AGENTS.slice(0, 3), paused: true })
  assert.equal(viewer.agents.paused, true)
  assert.deepEqual([viewer.menu.tasks, viewer.menu.invite, viewer.menu.pause], [false, false, false])
  // Paused with every agent gone: Resume stays reachable for an editor.
  assert.equal(cornerModel({ people: [you], paused: true, canEdit: true }).menu.pause, true)
})

test('a phone viewing only: people and agents in one read-only list, no invite, pause or tasks; hidden when alone', () => {
  const m = cornerModel({ people: PEOPLE.slice(0, 3), agents: AGENTS.slice(0, 2), tasks: { open: 2, needYou: 2 }, presenceOnly: true, ...editor })
  assert.equal(m.hidden, false)
  assert.equal(m.agents.menu, false)
  assert.equal(m.agents.badge, null)
  assert.deepEqual([m.menu.tasks, m.menu.invite, m.menu.pause], [false, false, false])
  assert.equal(m.list, '3 people and 2 agents here')
  assert.equal(m.agents.label, '2 agents here')
  assert.equal(m.rows[0].byline, 'added by you', 'each agent and who added it')
  assert.equal(cornerModel({ people: [you], presenceOnly: true }).hidden, true)
  assert.equal(cornerModel({ people: [you], agents: AGENTS.slice(0, 1), presenceOnly: true }).list, '1 person and 1 agent here')
})

test('words: names for a screen reader, joins and leaves announced, initials', () => {
  assert.equal(namesText(['You']), 'You')
  assert.equal(namesText(['You', 'Ana Ruiz']), 'You and Ana Ruiz')
  assert.equal(agentChanges([], [{ key: 'g', name: 'Google Drive' }]), 'Google Drive joined')
  assert.equal(agentChanges([{ key: 'g', name: 'Google Drive' }], []), 'Google Drive left')
  assert.equal(agentChanges([{ key: 'g', name: 'Google Drive' }], [{ key: 'g', name: 'Google Drive' }]), '')
  assert.equal(initialsOf('You', true), 'Y')
  assert.equal(initialsOf('Ana Ruiz'), 'AR')
  assert.equal(initialsOf('ben'), 'BE')
})

test('the corner is one pill: no full-width strip, no hard border, no floating Invite or Agent tasks pill', () => {
  const corner = src('web/app/imports/ui/components/presence/CornerPresence.jsx')
  assert.match(corner, /role="group"/)
  assert.match(corner, /aria-label="On this slate"/)
  assert.match(corner, /var\(--sb-undo-redo-end/)
  // Where it sits (on the canvas's foot, --sb-canvas-bottom) is cornerPlace's, tested below.
  assert.match(corner, /\.\.\.place, display/)
  assert.match(cornerPlace(true).bottom + cornerPlace(false).bottom, /^(?:.*var\(--sb-canvas-bottom.*){2}$/)
  const menu = src('web/app/imports/ui/components/presence/AgentsMenu.jsx')
  // A real menu (MUI Menu: arrow keys, Escape, focus back to the trigger) holding every agent control.
  assert.match(menu, /<Menu id=\{id\}/)
  for (const marker of ['data-agents-pause=""', 'data-agent-tasks-open=""', 'data-invite-agent-open=""', 'data-agent-chip=""', 'data-agent-id={row.agentId}']) assert.ok(menu.includes(marker), marker)
  assert.match(src('web/app/imports/ui/components/presence/AgentStack.jsx'), /data-agents-menu-open=""/)
  const listener = src('web/app/imports/ui/components/AgentPresenceListener.jsx')
  assert.doesNotMatch(listener, /export function AgentChips/)
  assert.doesNotMatch(listener, /borderStyle: 'dashed'/)
  assert.match(listener, /export function AgentDetails/)
  // The agent's details grow after they open (its invited controls load in), so the popover is placed
  // again on every size change and scrolls inside when taller than the screen (owner, 2026-11-27: the
  // bottom, Who approves and below, ran off the screen).
  assert.match(listener, /<Popover\s+action=\{popover\}/)
  assert.match(listener, /new ResizeObserver\(\(\) => popover\.current\?\.updatePosition\(\)\)/)
  assert.match(listener, /<Box ref=\{setPanel\}[^>]*data-agent-panel=""/)
  assert.match(listener, /maxHeight: 'calc\(100% - 32px\)', overflowY: 'auto'/)
  const users = src('web/app/imports/ui/components/CollaborationUsers.jsx')
  const huddle = src('web/app/imports/ui/components/huddle/CollaborationHuddle.jsx')
  for (const file of [users, huddle]) {
    assert.doesNotMatch(file, /borderTop: '1px solid black'/)
    assert.doesNotMatch(file, /AgentChips/)
  }
  const tasks = src('web/app/imports/ui/components/AgentTasksPanel.jsx')
  assert.doesNotMatch(tasks, /position: 'fixed'/)
  assert.match(tasks, /export function useAgentTasks/)
  const invite = src('enterprise/client/AgentsOnSlate.jsx')
  assert.doesNotMatch(invite, /position: 'fixed'/)
  assert.match(invite, /inviteRequestAtom/)
  const canvas = src('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /<LaterPart load=\{loadPresence\} part="CornerPresence"/)
  assert.match(src('web/app/imports/ui/components/presence/CanvasPresence.jsx'), /export \{ default as CornerPresence \} from '\.\/CornerPresence'/)
  assert.doesNotMatch(canvas, /<AgentTasksPanel/)
})

test('on a phone the pill rises above a board\'s docked rows ("View only"), with the zoom control', () => {
  const phone = cornerPlace(true)
  const wide = cornerPlace(false)
  for (const place of [phone, wide]) {
    assert.match(place.left, /var\(--sb-undo-redo-end/)
    assert.match(place.bottom, /var\(--sb-canvas-bottom, 0px\)/)
    // The docked rows' height, kept by the canvas page: never a fixed number of pixels for them.
    assert.match(place.bottom, /var\(--sb-board-footer, 0px\)/)
  }
  assert.match(phone.bottom, /var\(--slatebox-zoom-offset, 0px\)/)
  assert.doesNotMatch(wide.bottom, /--slatebox-zoom-offset/)
  // With no docked rows and no cookie notice it sits where it always did.
  const resolve = (css, vars) => css.replace(/var\((--[a-z-]+), ([0-9]+)px\)/g, (_, name, fallback) => String(vars[name] ?? fallback) + 'px')
  const px = (css) => Function('return ' + css.replace(/^calc\(/, '(').replace(/px/g, ''))()
  assert.equal(px(resolve(phone.bottom, {})), 12)
  assert.equal(px(resolve(wide.bottom, {})), 21)
  // A 41px "View only" strip docked under a phone's canvas, and a cookie notice's room: above both.
  assert.equal(px(resolve(phone.bottom, { '--sb-board-footer': 41, '--slatebox-zoom-offset': 56 })), 41 + 56 + 12)
  const corner = src('web/app/imports/ui/components/presence/CornerPresence.jsx')
  assert.match(corner, /cornerPlace\(narrow, \{ above \}\)/)
  // The canvas page measures the docked rows (the canvas's area less its body) into --sb-board-footer.
  const canvas = src('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /setProperty\('--sb-board-footer', /)
  assert.match(canvas, /<div ref=\{canvasBody\}/)
  assert.match(canvas, /<WorkshopStatus docked/)
})

test('on a phone the pill never lies over the zoom control: where the mark leaves no room for it, it stands above the mark', () => {
  // 390 px, as walked on TEST: the mark ends at 255, the zoom column starts at 336
  const at390 = { narrow: true, markEnd: 255, zoomLeft: 336 }
  assert.equal(pillAboveMark({ ...at390, width: 68 }), false, 'two people fit beside it')
  assert.equal(pillAboveMark({ ...at390, width: 88 }), true, 'three do not')
  assert.equal(pillAboveMark({ narrow: true, markEnd: 247, zoomLeft: 266, width: 68 }), true, 'and at 320 px not even two')
  assert.equal(pillAboveMark({ ...at390, markEnd: 0, width: 200 }), false, 'no mark: Undo and Redo leave room')
  assert.equal(pillAboveMark({ ...at390, narrow: false, width: 200 }), false)
  assert.equal(pillAboveMark({ ...at390, zoomLeft: null, width: 200 }), false, 'the zoom control is not drawn yet')
  const above = cornerPlace(true, { above: true })
  assert.equal(above.left, '8px')
  // over the mark's 28 px chip, 8 px off the canvas's foot, with room between them
  assert.match(above.bottom, /\+ 44px\)$/)
  for (const kept of ['--sb-canvas-bottom', '--sb-board-footer', '--slatebox-zoom-offset']) assert.ok(above.bottom.includes(kept), kept)
  assert.deepEqual(cornerPlace(false, { above: true }), cornerPlace(false), 'a phone only')
  const corner = src('web/app/imports/ui/components/presence/CornerPresence.jsx')
  // the dock over the corner starts above the raised pill
  assert.match(corner, /root\.setProperty\(UNDO_RISE_VAR, rise\)\n\s*window\.dispatchEvent\(new Event\(DOCK_MOVE\)\)/)
})
