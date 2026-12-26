// The page learn-course-line.spec.mjs opens: the app's own course line (components/learn/LearnBar.jsx) in the app's theme,
// over the room a slate gives it (64px down, the full width), with no server and no engine: `window.world` answers.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import Box from '@mui/material/Box'
import { Meteor } from 'meteor/meteor'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import { BrowserRouter } from '@app/imports/ui/router.js'
import LearnBar from '@app/imports/ui/components/learn/LearnBar.jsx'

Meteor.callAsync = async (method) => structuredClone(window.world.answers[method] ?? {})
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <CssBaseline />
    <ThemeProvider theme={sbTheme} defaultMode="light">
      <Box sx={{ position: 'fixed', top: 64, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
        <LearnBar shareId="here" mayEdit={window.world.mayEdit === true} />
      </Box>
    </ThemeProvider>
  </BrowserRouter>,
)
