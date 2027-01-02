// The page add-dock-press.spec.mjs opens: the app's own + menu (QuickNodeActions) in its corner, on a slate with nothing on it.
import '../board-away/stubs.js'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import QuickNodeActions from '@app/imports/ui/components/node/QuickNodeActions.jsx'

const slate = { nodes: { allNodes: [], add() {} }, options: {} }
createRoot(document.getElementById('root')).render(<ThemeProvider theme={createTheme()}>
  <button type="button" id="elsewhere" style={{ position: 'absolute', left: 20, top: 20 }}>Elsewhere</button>
  <QuickNodeActions slate={slate} onNodeCreated={() => {}} onComment={() => {}} onDraw={() => {}} />
</ThemeProvider>)
