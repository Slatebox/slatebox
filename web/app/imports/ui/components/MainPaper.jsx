import React, { Suspense, lazy } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useTheme } from '@mui/material/styles'
import Paper from '@mui/material/Paper'
import SBRoutes from '../SBRoutes'
import Register from '../common/Register'
import VideoHelpGuides from '../common/VideoHelpGuides'

// A slate's nudges (Save your work, a teammate, working together) and the "how did you find us" card show only to
// someone with an account or a guest session: each loads then, never for a visitor reading the library or a course.
const GuestSaveNudge = lazy(() => import('./GuestSaveNudge'))
const TeammateNudge = lazy(() => import('./TeammateNudge'))
const TogetherCardDock = lazy(() => import('./TogetherCardDock'))
const FoundUsCard = lazy(() => import('./FoundUsCard'))

function MainPaper({ isOnCanvas, embeddedSlate, loadedUser }) {
  const theme = useTheme()
  const someone = useTracker(() => Boolean(Meteor.userId()), [])
  return (
    <Paper
      component="main"
      sx={{
        flexGrow: 1,
        p: isOnCanvas || embeddedSlate ? 0 : 3,
        height: isOnCanvas || embeddedSlate ? '100vh' : 'calc(100vh - 64px)',
        marginTop: embeddedSlate ? '0px' : '64px',
        borderRadius: 0,
        overflow: isOnCanvas ? 'hidden' : 'auto',
        position: 'relative',
        background: theme.palette.shell.background,
      }}
    >
      <SBRoutes />
      <Register user={loadedUser} />
      <VideoHelpGuides />
      {someone && (
        <Suspense fallback={null}>
          <GuestSaveNudge />
          <TeammateNudge />
          <TogetherCardDock />
          <FoundUsCard />
        </Suspense>
      )}
    </Paper>
  )
}

export default MainPaper
