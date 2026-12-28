// The page slates-list.spec.mjs opens: the app's own My slates and Team slates in the app's theme and the room its layout
// gives them (as fixtures/project-page), with no server and no engine.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import { BrowserRouter, Route, Routes } from '@app/imports/ui/router.js'
import DisplaySlates from '@app/imports/ui/components/DisplaySlates.jsx'

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', position: 'fixed', width: '100%', top: 0, left: 0 }}>
      <CssBaseline />
      <ThemeProvider theme={sbTheme} defaultMode={window.world.mode || 'light'}>
        <Box sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 64, bgcolor: 'shell.surface', borderBottom: 1, borderColor: 'shell.border' }} />
        <Box sx={{ width: { xs: 0, md: 204 }, flex: 'none', mt: '64px', bgcolor: 'shell.surface', borderRight: { md: 1 }, borderColor: 'shell.border' }} />
        <Paper component="main" sx={{ flexGrow: 1, minWidth: 0, p: 3, height: 'calc(100vh - 64px)', mt: '64px', borderRadius: 0, overflow: 'auto', position: 'relative', background: (theme) => theme.palette.shell.background }}>
          <Routes>
            <Route path="/" element={<DisplaySlates type="mine" />} />
            <Route path="/team" element={<DisplaySlates type="team" />} />
            <Route path="*" element={<p data-elsewhere="">Elsewhere</p>} />
          </Routes>
        </Paper>
      </ThemeProvider>
    </Box>
  </BrowserRouter>,
)
