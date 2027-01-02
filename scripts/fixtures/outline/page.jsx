// The page outline-panel.spec.mjs opens: the real engine and boards, and beside them the real settings panel with the slate's outline.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createStore, Provider } from 'jotai'
import { ThemeProvider } from '@mui/material/styles'
import { Slate } from 'slateboxjs'
import { attachWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { kitFor } from 'slateboxjs/boards'
import 'slateboxjs/boards/nest'
import 'slateboxjs/boards/axis'
import 'slateboxjs/boards/grid'
import SlateDrawer from '@app/imports/ui/components/SlateDrawer.jsx'
import OutlineLink from '@app/imports/ui/components/slate/OutlineLink.jsx'
import { watchCanvasKeys } from '@app/imports/api/client/canvasKeys.js'
import { hideInFiles } from '@app/imports/ui/common/hiddenNotes.mjs'
import { boardStands } from '@app/imports/ui/common/boardPlaces.mjs'
import { seenReading } from '@app/imports/ui/common/seenReading.mjs'
import * as themes from '@app/imports/ui/common/muiThemes.js'
import { isSlateDrawerOpen, whichSlatePanelIsExpanded } from '@app/imports/ui/jotai/atoms.js'

const theme = themes.lightTheme ?? themes.default ?? Object.values(themes).find((one) => one?.palette)
const store = createStore(), canvas = document.getElementById('canvas')
const engine = new Slate(canvas, { id: 's1', name: 'Our launch', showZoom: false, showUndoRedo: false, showBirdsEye: false })
watchCanvasKeys(() => canvas)
window.page = {
  engine, hideInFiles: (ids) => hideInFiles(engine, 'board', () => ids), read: () => seenReading(engine),
  load: (json) => engine.loadJSON(JSON.stringify(json)),
  async board(board, how = {}) {
    const kit = board.kind && kitFor(board.kind), live = attachWorkshop(engine, board, { origin: { x: 400, y: 0 }, ...(kit && { kit }), ...how })
    await live.whenDrawn()
    window.page.live = live
    boardStands(engine, how.scope ?? 'main', () => live)
  },
  open: (panel = 'outline') => { store.set(whichSlatePanelIsExpanded, panel); store.set(isSlateDrawerOpen, true) },
  isOpen: () => store.get(isSlateDrawerOpen),
}
createRoot(document.getElementById('link')).render(<Provider store={store}><ThemeProvider theme={theme}><OutlineLink slate={engine} /></ThemeProvider></Provider>)
createRoot(document.getElementById('side')).render(<Provider store={store}><ThemeProvider theme={theme}><SlateDrawer slate={engine} updateSlate={() => {}} /></ThemeProvider></Provider>)
