// The page project-phone.spec.mjs opens: the app's own project page (pages/Project.jsx) in the app's theme and the room its
// layout gives it (MainPaper: 64px down, 24px in, the side menu's 204px from 900px up), with no server and no engine.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import { BrowserRouter, Route, Routes, useParams } from '@app/imports/ui/router.js'
import { enterpriseSlots } from '@app/imports/api/client/enterprise-slots.mjs'
import Project from '@app/imports/ui/pages/Project.jsx'

if (window.world.recipes) {
  enterpriseSlots.api.fill('project.recipes', () => <p>Recipes</p>)
  enterpriseSlots.api.fill('project.recipesTab', ({ Tab, selected, onSelect }) => <Tab id="recipes" selected={selected} onSelect={onSelect}>Recipes</Tab>)
}
// as SBRoutes.jsx has it: each folder's page is drawn anew
function ProjectFor() {
  const { projectId, folderId } = useParams()
  return <Project key={`${projectId}/${folderId || ''}`} />
}
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', position: 'fixed', width: '100%', top: 0, left: 0 }}>
      <CssBaseline />
      <ThemeProvider theme={sbTheme} defaultMode="light">
        <Box sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 64, bgcolor: 'shell.surface', borderBottom: 1, borderColor: 'shell.border' }} />
        <Box sx={{ width: { xs: 0, md: 204 }, flex: 'none', mt: '64px', bgcolor: 'shell.surface', borderRight: { md: 1 }, borderColor: 'shell.border' }} />
        <Paper component="main" sx={{ flexGrow: 1, p: 3, height: 'calc(100vh - 64px)', mt: '64px', borderRadius: 0, overflow: 'auto', position: 'relative', background: (theme) => theme.palette.shell.background }}>
          <Routes>
            <Route path="/projects/:projectId/:folderId?" element={<ProjectFor />} />
            <Route path="*" element={<p data-elsewhere="">Elsewhere</p>} />
          </Routes>
        </Paper>
      </ThemeProvider>
    </Box>
  </BrowserRouter>,
)
