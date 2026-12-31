// The page board-examples.spec.mjs opens: one board on the real engine, drawn by the app's own board hook, with the card beside
// it (BoardSourceCard) wired as Canvas.jsx wires it. The server is the spec's (window.server), the same one for every page.
import { answers, set } from '../board-away/stubs.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Slatebox } from 'slateboxjs'
import CanvasCornerDock from '@app/imports/ui/components/CanvasCornerDock.jsx'
import UndoRedoControls from '@app/imports/ui/components/UndoRedoControls.jsx'
import BoardSourceCard from '@app/imports/ui/components/source/BoardSourceCard.jsx'
import useBoard from '@app/imports/ui/components/workshop/useWorkshopOnCanvas.js'

const owner = new URLSearchParams(window.location.search).get('owner') === '1'
for (const method of ['boardSource.examples', 'creativeSlates.save', 'creativeSlates.play']) answers[method] = async (...args) => {
  const { error, result } = await window.server(method, args)
  if (error) throw Object.assign(new Error(error.reason), error)
  return result
}
answers.state = () => ({ boards: [{ id: 'main' }] })

let canvas, show
function Page() {
  const [now, setNow] = React.useState({ sources: null })
  show = (part) => setNow((was) => ({ ...was, ...part }))
  React.useEffect(() => { start() }, [])
  const board = useBoard({ engine: canvas?.v2 ?? null, shareId: 's1', enabled: Boolean(canvas?.v2), embedded: false, namesSlate: false, onTitle() {}, onPlaced() {}, onSelectBoard() {}, origin: { x: 5000, y: 5000 } })
  // a further board of the slate, where it holds one (b2)
  const second = useBoard({ engine: canvas?.v2 ?? null, shareId: 's1', boardId: 'b2', enabled: Boolean(canvas?.v2 && now.two), embedded: false, namesSlate: false, frames: false, onTitle() {}, onPlaced() {}, onSelectBoard() {} })
  window.page.board = (id) => (id === 'b2' ? second : board)
  return <div style={{ position: 'absolute', inset: 0 }}>
    <div id="slateCanvas" style={{ width: '100%', height: '100%' }} />
    <CanvasCornerDock />
    {/* (where the app says what an undo could not do) */}
    {canvas && <UndoRedoControls slate={canvas} />}
    {now.sources && <BoardSourceCard shareId="s1" sources={now.sources} boards={now.two ? [board, second] : [board]} slate={() => canvas} />}
  </div>
}
window.page = {
  /** A board's live record, as the server has it now. */
  hear: (record, id = 's1') => set(id, record),
  ready: () => Boolean(canvas) && document.querySelectorAll('[data-node-id^="card-"]').length > 0,
  /** What is drawn: each card's words, and where it stands. */
  cards: (of = '') => Object.fromEntries([...document.querySelectorAll(`[data-node-id^="${of}card-"]`)].map((el) => { const box = el.getBoundingClientRect(); return [el.getAttribute('data-node-id'), [el.textContent.replace(/\s+/g, ' ').trim(), Math.round(box.left), Math.round(box.top)]] })),
  undo: () => canvas.undo(),
  redo: () => canvas.redo(),
}
async function start() {
  canvas = await new Slatebox.slate({ id: 's1', name: 'Fair', container: 'slateCanvas', contextToolbar: 'host', viewPort: { allowDrag: true }, showZoom: false, showUndoRedo: true, showbirdsEye: false }, {}).init()
  canvas.shareId = 's1'
  await canvas.loadJSON(JSON.stringify({ options: { id: 's1', name: 'Fair', containerStyle: canvas.options.containerStyle }, nodes: [] }))
  const { record, second, sources } = (await window.server('open', [])).result
  set('s1', record)
  if (second) set('s1:b2', second)
  show({ sources: owner ? sources : null, two: Boolean(second) })
}
createRoot(document.getElementById('root')).render(<ThemeProvider theme={createTheme()}><Page /></ThemeProvider>)
