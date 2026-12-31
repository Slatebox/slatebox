// The page note-rows.spec.mjs opens: the real engine with its own drawing of what agents suggest, and over it the rows
// (NoteRows.jsx) and the phone's bar (KeepBar.jsx) as AgentPresenceListener.jsx puts them there. `window.page` is what the spec
// does to it; Keep and Discard are done here as the server does them: the note is changed, the item is decided, the rest waits.
import React, { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import { Slate, compat } from 'slateboxjs'
import { createAgentSuggestions } from 'slateboxjs/suggestions'
import { applyPlanToJSON } from 'slateboxjs/operations'
import useConversationPreview from '@app/imports/ui/components/useConversationPreview.js'
import NoteRows from '@app/imports/ui/components/suggestions/NoteRows.jsx'
import KeepBar from '@app/imports/ui/components/suggestions/KeepBar.jsx'
import { updateOps } from '@app/imports/api/common/suggestion-keep.mjs'
import { changeView, boxAround } from '@app/imports/api/common/keep-bar.mjs'
import * as themes from '@app/imports/ui/common/muiThemes.js'

const at = new URLSearchParams(window.location.search)
const phone = window.innerWidth < 600 || window.innerHeight < 480
const engine = new Slate(document.getElementById('canvas'), { id: 's1', name: 'Rows', viewPort: {}, showZoom: false, showUndoRedo: false, showBirdsEye: false })
const did = []
let actions = [], change = () => {}
const ghosts = createAgentSuggestions(engine, { canAct: () => at.get('edit') !== '0', toNode: compat.v1NodeToV2 })
const set = (list) => { actions = list; ghosts.set(list); change(list) }
const theme = themes.lightTheme ?? themes.default ?? Object.values(themes).find((one) => one?.palette)

const add = (options) => engine.nodes.add(compat.v1NodeToV2({ width: 180, height: 90, shape: 'rectangle', backgroundColor: '#dbeafe', foregroundColor: '#1f2937', borderColor: '#b9c9e6', ...options }))
function keepNote({ nodeId, kind, changes }) {
  const note = engine.getNode(nodeId)
  if (!note) return
  const options = JSON.parse(JSON.stringify(compat.v2NodeToV1(note.options)))
  engine.nodes.remove(nodeId)
  if (kind === 'remove') return
  add(applyPlanToJSON({ options: {}, nodes: [{ options, relationships: { associations: [] } }] }, { message: 'Kept', operations: updateOps(nodeId, changes) }, { userMessage: '', requireMatches: true }).slate.nodes[0].options)
}
async function decide(decision, picks) {
  did.push([decision, picks.map(({ actionId }) => actionId).join()].join(' '))
  await new Promise((resolve) => { setTimeout(resolve, window.page.slow ?? 60) })
  if (window.page.refuse) return // (the server says no: everything still waits)
  for (const { item } of picks) if (decision === 'keep') keepNote(item)
  const ids = new Set(picks.map(({ item }) => item.id))
  set(actions.map((action) => ({ ...action, items: action.items.map((item) => (ids.has(item.id) ? { ...item, state: decision === 'keep' ? 'kept' : 'discarded' } : item)) })))
}
const boxes = () => ghosts.groups().flatMap(({ frame, tag, all }) => [frame, tag, all])
function show({ actions: waiting }, foot) {
  const box = engine.canvas.viewbox(), rect = engine.element.getBoundingClientRect(), its = ghosts.shown().filter(({ actionId }) => waiting.some((one) => one.actionId === actionId)).map((one) => one.box)
  const next = changeView(boxAround(its), { x: box.x, y: box.y, width: box.width, height: box.height, zoom: rect.width / box.width }, { foot })
  if (next) { engine.canvas.viewbox(next.x, next.y, next.width, next.height); engine.frameViewChanged?.() }
}
function Over() {
  const [list, setList] = useState([])
  change = setList
  // (what this person asked Ask Slatebox for, waiting on the canvas)
  const [asked, setAsked] = useState(null)
  window.page.ask = setAsked
  useConversationPreview(engine, asked)
  const may = at.get('edit') !== '0', look = useMemo(() => theme, [])
  if (at.get('rows') === '0') return null
  return <ThemeProvider theme={look}>
    {!(may && phone) && <NoteRows engine={engine} actions={list} canEdit={may} drawnBoxes={boxes} decide={(decision, { actionId, item }) => decide(decision, [{ actionId, item }])} />}
    <KeepBar engine={engine} element={engine.element} actions={may ? list : []} show={show}
      decide={(decision, agent) => decide(decision, agent.actions.flatMap((action) => action.items.filter(({ state }) => state === 'pending').map((item) => ({ actionId: action.actionId, item }))))} />
  </ThemeProvider>
}

window.page = {
  engine, add, set, did, now: () => actions, remove: (id) => engine.nodes.remove(id),
  look(x, y, zoom = 1) {
    const { width, height } = engine.element.getBoundingClientRect()
    engine.canvas.viewbox(x, y, width / zoom, height / zoom)
    engine.frameViewChanged?.()
  },
  note: (id) => { const o = engine.getNode(id)?.options; return o ? { x: o.x, y: o.y, text: o.text } : null },
}
createRoot(document.getElementById('root')).render(<Over />)
