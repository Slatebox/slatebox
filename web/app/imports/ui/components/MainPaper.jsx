import React, { Suspense, lazy, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import { useTheme } from '@mui/material/styles'
import Paper from '@mui/material/Paper'
import SBRoutes from '../SBRoutes'
import Beside from '../common/Beside'
import { slicedImport } from '../../api/client/sliced-import-meteor'
import { registrationDetails, videoGuideOpen } from '../jotai/atoms'

// Save your work / create an account (the registration sheet): every one of its effects waits for the sheet to open,
// so it loads the first time something opens it (useSaveYourWork) and stays mounted after, for its closing slide.
// A visitor reading the library or a course never downloads it (scripts/client-lazy-modules.test.mjs).
// Its modules run in slices: on /signup it opens under a form the person is already typing in (server/first-load/auth-shell.mjs).
const Register = lazy(() => slicedImport(module, '../common/Register', () => import('../common/Register')))

// The video guides dialog: it loads (and asks the server for this page's guide) the first time something opens it, and
// stays mounted after, for its closing slide; never in a page's first load (perf/app-eager-headroom-1217).
const VideoHelpGuides = lazy(() => import('../common/VideoHelpGuides'))

// A slate's nudges (Save your work, a teammate, working together) and the "how did you find us" card show only to
// someone with an account or a guest session: each loads then, never for a visitor reading the library or a course.
const GuestSaveNudge = lazy(() => import('./GuestSaveNudge'))
const TeammateNudge = lazy(() => import('./TeammateNudge'))
const TogetherCardDock = lazy(() => import('./TogetherCardDock'))
const FoundUsCard = lazy(() => import('./FoundUsCard'))
// a sign-up after Make your own copy or Start on someone else's slate (viewer-copy.mjs): said once, draws nothing
const ViewerCopySignup = lazy(() => import('./ViewerCopySignup'))

function MainPaper({ isOnCanvas, embeddedSlate, loadedUser }) {
  const theme = useTheme()
  const someone = useTracker(() => Boolean(Meteor.userId()), [])
  const registering = useRef(false)
  if (useAtomValue(registrationDetails)?.registrationOpen) registering.current = true
  const guiding = useRef(false)
  if (useAtomValue(videoGuideOpen)) guiding.current = true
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
      {registering.current && (
        <Suspense fallback={null}>
          <Register user={loadedUser} />
        </Suspense>
      )}
      {guiding.current && (
        <Suspense fallback={null}>
          <VideoHelpGuides />
        </Suspense>
      )}
      {someone && (
        <Beside><Suspense fallback={null}>
          <GuestSaveNudge />
          <TeammateNudge />
          <TogetherCardDock />
          <FoundUsCard />
          <ViewerCopySignup />
        </Suspense></Beside>
      )}
    </Paper>
  )
}

export default MainPaper
