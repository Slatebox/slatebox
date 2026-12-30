// The page board-away.spec.mjs opens: two boards on the real engine, drawn by the app's own board hook, with the app's own bar
// (StyleBar), a board's menu, the question before others' work goes, the Delete key and Undo, wired as Canvas.jsx wires them.
// The server is `slate` here, changed by the rules it is changed by there (boardOffSet, boardBackSet).
import { answers, set } from './stubs.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { Slatebox } from 'slateboxjs'
import { addWorkshopCard, createLaneWorkshop } from 'slateboxjs/workshops/model'
import StyleBar from '@app/imports/ui/components/stylebar/StyleBar.jsx'
import useBoard from '@app/imports/ui/components/workshop/useWorkshopOnCanvas.js'
import useBoardAway from '@app/imports/ui/components/workshop/useBoardAway.js'
import { BOARDS_KEPT_OFF, BOARD_AWAY_WORDS } from '@app/imports/api/common/board-away.mjs'
import { boardBackSet, boardOffSet, boardRecordId, slateBoards, storedBoard } from '@app/imports/api/common/slate-boards.mjs'

const asked = new URLSearchParams(window.location.search)
const others = asked.get('others') === '1', no = asked.get('no')
// (?place=none: a slate that stored no place for its first board, so the page that opens it has none either)
const placed = asked.get('place') === 'none' ? null : { x: 5000, y: 5000 }
// (?link=1: the page was opened by the slate's link, so its address is the link's key and not the slate's own id)
const address = asked.get('link') === '1' ? 'k9' : 's1'
const retro = (title, cards) => cards.reduce((model, label, i) => addWorkshopCard(model, model.lanes[i % model.lanes.length].id, { label }), { ...createLaneWorkshop('retro'), title })
const record = (model) => ({ model: { kind: 'workshop', workshop: model }, revision: 3 })
let slate = {
  shareId: 's1', options: { workshopOrigin: placed },
  creative: record(retro('Sprint 14 retro', ['Deploys went out daily', 'Two pages paged the wrong team', 'Move the on-call handover to Mondays'])),
  boards: { b2: { ...record(retro('Launch week retro', ['Docs were ready first', 'Checkout copy came late'])), origin: { x: (placed?.x ?? 40) + 520, y: placed?.y ?? 40 }, createdAt: new Date(2) } },
}
const kept = new Map()
const put = (write) => {
  slate = structuredClone(slate)
  for (const [path, value] of Object.entries(write)) { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), slate)[last] = value }
  tell()
}
const tell = () => { for (const id of ['main', 'b2']) { const board = slateBoards(slate).find((one) => one.id === id); set(boardRecordId('s1', id), board && { model: board.model, revision: board.revision, canEdit: true, origin: board.origin }) } }
const after = () => ({ nativeConversationRevision: 1, name: 'Retros', boardIds: slateBoards(slate).map(({ id }) => id) })
Object.assign(answers, {
  state: () => ({ boards: slateBoards(slate).map(({ id }) => ({ id })) }),
  'boards.mayDelete': async () => Object.fromEntries(slateBoards(slate).map(({ id }) => [id, no])),
  'boards.delete': async (_, id, sure) => {
    const { title, cards } = slateBoards(slate).find((one) => one.id === id).model.workshop
    if (others && !sure) return { asks: { title, cards: cards.length } }
    const key = `k${kept.size + 1}`
    kept.set(key, { id, stored: storedBoard(slate, id) })
    put(boardOffSet(slate, id))
    return { id: key, boardId: id, title, ...after() }
  },
  'boards.putBack': async (_, key) => { const { id, stored } = kept.get(key); put(boardBackSet(slate, id, stored)); return after() },
})
tell()

let canvas, show
function Page() {
  const [now, setNow] = React.useState({ frame: null, tick: 0, ids: ['main', 'b2'] })
  show = (part) => setNow((was) => ({ ...was, ...part }))
  React.useEffect(() => { start() }, [])
  const engine = canvas?.v2 ?? null
  const options = (id, on) => ({ engine: on ? engine : null, shareId: 's1', ...(id !== 'main' && { boardId: id, frames: false }), enabled: Boolean(engine) && on, embedded: false, namesSlate: false, onTitle() {}, onPlaced() {}, onSelectBoard() {} })
  const first = useBoard({ ...options('main', now.ids.includes('main')), origin: placed })
  const second = useBoard(options('b2', now.ids.includes('b2')))
  const boards = [now.ids.includes('main') && first, now.ids.includes('b2') && second].filter(Boolean)
  const current = boards.find((one) => one.focus) ?? boards.find((one) => one.selection) ?? boards[0] ?? null
  const go = ({ boardIds }) => show({ ids: boardIds })
  const away = useBoardAway({ shareId: address, slate: () => canvas, enabled: !now.between, current, call: (method, ...args) => answers[method]('s1', ...args), off: go, on: go })
  window.page.boards = () => boards.map(({ boardId, ready, focus }) => ({ boardId, ready, focus: Boolean(focus) }))
  window.page.remove = (id) => { away.remove({ boardId: id }) }
  window.page.focus = (id) => boards.find((one) => (one.boardId ?? 'main') === id).focusBoard()
  return <>
    <div style={{ position: 'absolute', inset: 0, top: window.innerWidth < 600 ? 64 : 0 }}>{/* (a phone's canvas begins under the app's header) */}
      <div id="slateCanvas" style={{ width: '100%', height: '100%' }} />
      {canvas && <StyleBar slate={canvas} frame={now.frame} editable simple={window.innerWidth < 600} tick={now.tick} updateLine={() => {}} updateNode={() => {}} onAsk={() => {}}
        workshop={current} boards={boards} onChangeBoard={(id) => window.page.focus(id)} boardAway={away} />}
    </div>
    <Snackbar data-board-away="" open={Boolean(away.said)} message={away.said?.words} {...(window.innerWidth < 600 && { anchorOrigin: { vertical: 'top', horizontal: 'center' }, sx: { top: '64px !important' } })} onClose={(_, why) => { if (why !== 'clickaway') away.clear() }}
      action={away.said?.step ? <Button color="inherit" size="small" data-board-undo="" onClick={away.undo}>{BOARD_AWAY_WORDS.undo}</Button> : null} />
  </>
}

const drawn = (id) => document.querySelectorAll(id === 'main' ? '[data-node-id^="card-"], [data-node-id^="lane-"]' : '[data-node-id^="b2:card-"], [data-node-id^="b2:lane-"]').length
window.page = {
  /** Somebody else gives the first card other words: the server has it, and tells this page. told(): how often the page was told that a board was drawn anew. */
  others(label) {
    const { model, revision } = slate.creative, [card, ...rest] = model.workshop.cards
    put({ creative: { ...slate.creative, model: { ...model, workshop: { ...model.workshop, cards: [{ ...card, label }, ...rest] } }, revision: revision + 1 } })
  },
  told: () => told,
  view: () => { const { x, y, width, height } = canvas.v2.canvas.viewbox(); return [x, y, width, height].map(Math.round) },
  /**
   * Somebody presses Keep on an agent's suggestion to delete a board: the server takes it off, and the page hears who asked for it.
   * between: the answer comes while the page has no board it may change yet, as it goes from the one that went to the next.
   */
  async keepOff(boardId, between = false) {
    const { title } = slateBoards(slate).find((one) => one.id === boardId).model.workshop
    answers['suggestions.decide'] = async ({ shareId, decision, actionId }) => { window.page.decided = [decision, actionId]; window.page.decidedOn = shareId; put(boardBackSet(slate, boardId, was)); show({ ids: after().boardIds }); return { undone: ['i1'], left: [] } }
    const was = storedBoard(slate, boardId)
    put(boardOffSet(slate, boardId))
    show({ ids: after().boardIds, between })
    if (between) await new Promise((done) => setTimeout(done, 200))
    window.dispatchEvent(new CustomEvent(BOARDS_KEPT_OFF, { detail: { shareId: 's1', gone: [{ actionId: 'a1', boardId, title }] } }))
    show({ between: false })
  },
  ready: () => Boolean(canvas) && drawn('main') > 3 && drawn('b2') > 3,
  drawn: () => ({ main: drawn('main'), b2: drawn('b2') }),
  slate: () => JSON.parse(JSON.stringify(slate)),
  undo: () => canvas.undoRedo.undo(),
  redo: () => canvas.undoRedo.redo(),
  /** Where a board's lanes end on the page: { left, top, right, bottom }. */
  box(id) {
    const all = [...document.querySelectorAll(id === 'main' ? '[data-node-id^="lane-"]' : '[data-node-id^="b2:lane-"]')].map((one) => one.getBoundingClientRect())
    return { left: Math.min(...all.map((b) => b.left)), top: Math.min(...all.map((b) => b.top)), right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)) }
  },
}
async function start() {
  canvas = await new Slatebox.slate({ id: 's1', name: 'Retros', container: 'slateCanvas', contextToolbar: 'host', viewPort: { allowDrag: true }, showZoom: false, showUndoRedo: true, showbirdsEye: false }, {
    onSelectionFrame: (frame) => show({ frame }) }).init()
  canvas.shareId = 's1' // (Canvas.jsx names it so, whatever the page's address)
  await canvas.loadJSON(JSON.stringify({ options: { id: 's1', name: 'Retros', containerStyle: canvas.options.containerStyle }, nodes: [] }))
  canvas.v2.noteGone = { boards: new Map(), redraws: () => () => {}, drawn: () => { told += 1 } } // (NoteGone.jsx puts its own here)
  show({})
}
let told = 0
createRoot(document.getElementById('root')).render(<ThemeProvider theme={createTheme()}><Page /></ThemeProvider>)
