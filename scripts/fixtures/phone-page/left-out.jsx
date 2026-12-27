// What a person reads when an import, or a move to Slatebox Cloud, left something out: the app's own import page (opened on a
// report, window.world.report) or its move panel (window.world.move, a flow as the server answers it).
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Meteor } from 'meteor/meteor'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import sbTheme from '@app/imports/ui/common/muiThemes.js'
import TeamImports from '@app/imports/ui/pages/admin/TeamImports.jsx'
import MoveToCloudPanel from '@app/imports/ui/components/selfhost/MoveToCloudPanel.jsx'

const { report, state = 'pending', move } = window.world
const row = { importId: 'one', teamName: 'Acme', state }
Meteor.callAsync = async (method) => (method === 'teamImports.list' ? { imports: [row] } : method === 'teamImports.get' ? { ...row, report } : {})
createRoot(document.getElementById('root')).render(<ThemeProvider theme={sbTheme} defaultMode="light"><CssBaseline />
  {move ? <MoveToCloudPanel open onClose={() => {}} status={{ serverAdmin: true, teamAdmin: true, team: { name: 'Acme', members: 2, slates: 4 }, move }} /> : <TeamImports />}
</ThemeProvider>)
