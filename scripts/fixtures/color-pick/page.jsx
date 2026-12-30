// The page color-pick.spec.mjs opens: the real engine and, over it, the app's own bar for what is selected (StyleBar) and
// the slate's background (SlateStyle), wired to the canvas as Canvas.jsx wires them. `window.page` is what the spec reads.
import './stubs.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import cloneDeep from 'lodash.clonedeep'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Slatebox } from 'slateboxjs'
import StyleBar from '@app/imports/ui/components/stylebar/StyleBar.jsx'
import SlateStyle from '@app/imports/ui/components/slate/SlateStyle.jsx'
import { saveBaseOf } from '@app/imports/api/common/slate-save-patch.mjs'
import { pageAndNotes } from './notes.mjs'

const count = { sent: 0, changed: 0, others: 0, messages: [] }
let slate, show
const phone = () => window.innerWidth < 600

function Page() {
  const [now, setNow] = React.useState({ frame: null, tick: 0, background: false })
  show = (part) => setNow((was) => ({ ...was, ...(typeof part === 'function' ? part(was) : part) }))
  React.useEffect(() => { start() }, [])
  const send = (packages) => { slate.collab.invoke(packages); slate.collab.send(packages) }
  const packageUp = (pkg, node) => { const one = cloneDeep(pkg); if (one.data.forEach) one.data.forEach((p) => { p.id = node.options.id }); else one.data.id = node.options.id; return one }
  return <ThemeProvider theme={createTheme()}>
    <div style={{ position: 'absolute', inset: 0 }}>
      <div id="slateCanvas" style={{ width: '100%', height: '100%' }} />
      {slate && <StyleBar slate={slate} frame={now.frame} editable tick={now.tick} updateLine={(pkg, line) => send([packageUp(pkg, line.node)].flat())}
        updateNode={(pkgs, nodes) => { const list = nodes.flatMap((n) => (typeof pkgs === 'function' ? pkgs(n) : pkgs).map((pkg) => packageUp(pkg, n))); if (list.length) send(list) }} onAsk={() => {}} boards={[]} />}
    </div>
    {now.background && <div style={{ position: 'absolute', right: 0, top: 0, width: 340, background: '#fff', zIndex: 5 }}><SlateStyle slate={slate} /></div>}
  </ThemeProvider>
}

const engine = () => slate.v2
const optionsOf = (id) => engine().getNode(id)?.options
window.page = {
  count,
  ready: () => Boolean(slate),
  options: (id) => cloneDeep(optionsOf(id)),
  line: () => { const { id, lineColor, lineOpacity } = engine().getNode('n1').relationships.getAssociations()[0]; return { id, lineColor, lineOpacity } },
  /** What the canvas shows, as its markup: the notes alone. */
  drawn: () => [...document.querySelectorAll('#slateCanvas [data-node-id]')].map((el) => el.outerHTML).join('\n'),
  paint: (id) => document.querySelector(`#slateCanvas [data-node-id="${id}"]`).outerHTML,
  background: () => ({ style: cloneDeep(engine().options.containerStyle ?? null), css: getComputedStyle(engine().element).backgroundImage + getComputedStyle(engine().element).backgroundColor }),
  doc: () => JSON.parse(slate.exportJSON()),
  /** What this is about is brought into view, whole and with room for the bar, and selected. */
  async select(id) {
    const v2 = engine(), about = id === 'line' ? ['n1', 'n2'] : [optionsOf(id).pageId ?? id], at = about.map(optionsOf)
    const [x, y] = [Math.min(...at.map((o) => o.x ?? o.xPos)), Math.min(...at.map((o) => o.y ?? o.yPos))]
    const [w, h] = [Math.max(...at.map((o) => (o.x ?? o.xPos) + o.width)) - x, Math.max(...at.map((o) => (o.y ?? o.yPos) + o.height)) - y]
    const { width, height } = v2.element.getBoundingClientRect(), zoom = Math.min(1, (width - 40) / w, (height - 260) / h)
    v2.canvas.viewbox(x + w / 2 - width / zoom / 2, y + h / 2 - height / zoom / 2, width / zoom, height / zoom)
    v2.frameViewChanged?.()
    if (id === 'line') v2.selectLine('n1', v2.getNode('n1').relationships.getAssociations()[0].id); else if (optionsOf(id).pageId) v2.enterGroup(optionsOf(id).groupId, v2.getNode(id)) /* as a double click on it does */; else v2.selectNode(v2.getNode(id))
  },
  showBackground: () => show({ background: true }),
  canUndo: () => slate.undoRedo.canUndo(),
  undo: () => slate.undoRedo.undo(),
  redo: () => slate.undoRedo.redo(),
  /** A teammate's change, as the room hands it over. */
  heard: (pkg) => slate.collab.exe(pkg),
  save: () => { slate.saveBase = saveBaseOf(JSON.parse(slate.exportJSON())) },
}

async function start() {
  const made = await new Slatebox.slate({ id: 's1', name: 'Colors', container: 'slateCanvas', contextToolbar: 'host', viewPort: { allowDrag: true }, showZoom: false, showUndoRedo: true, showbirdsEye: false, isSharing: true, allowCollaboration: true, enabled: true, containerStyle: { backgroundColor: '#ffffff', backgroundColorAsGradient: false } }, {
    onSlateChanged: (pkg) => { count.changed += 1; count.messages.push(pkg?.type) },
    onCollaboration: () => { count.others += 1; show((was) => ({ tick: was.tick + 1 })) },
    onSelectionFrame: (frame) => show({ frame }),
  }).init()
  const nodes = window.given ?? pageAndNotes()
  const [n1] = nodes.filter(({ options }) => options.id === 'n1')
  if (n1) n1.relationships = { associations: [{ id: 'n1->n2', childId: 'n2', parentId: 'n1', lineColor: '#333333', lineWidth: 3 }] }
  await made.loadJSON(JSON.stringify({ options: { id: 's1', name: 'Colors', containerStyle: made.options.containerStyle }, nodes }))
  const share = made.collab.send.bind(made.collab)
  made.collab.send = (packages) => { count.sent += 1; return share(packages) }
  slate = made
  show({})
}
createRoot(document.getElementById('root')).render(<Page />)
