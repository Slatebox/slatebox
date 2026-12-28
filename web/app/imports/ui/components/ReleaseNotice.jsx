// "Slatebox was updated": this page waits to load the new release until nothing would be lost by it
// (imports/api/client/release-reload.js). A small pill where the connection's own words show (ConnectionStatus.jsx), never
// at the same time. Over a presentation or a course it shows only when the page needs code it can no longer get.
import React, { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { useLocation } from '../router'
import { huddleEnabled, presentersOnScreen } from '../jotai/atoms'
import { WORDS, releaseNotice, showing } from '../../api/common/release-reload.mjs'
import { stageHeld } from '../../api/client/release-hold.mjs'
import { setReleaseOnTop } from '../../api/client/release-on-top.mjs'
import { releaseSnapshot, reloadNow, setReleaseScene, subscribeRelease } from '../../api/client/release-reload'
import { connectionSnapshot, subscribeConnection } from '../../api/client/connectionWatch'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'

const calm = {
  display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: 0.75, py: 0.5, borderRadius: 4, fontSize: 13,
  bgcolor: 'background.paper', color: 'text.secondary', border: 1, borderColor: 'divider', boxShadow: 1,
}

/** What the page says about a newer release now (release-reload.mjs releaseNotice). */
function useReleaseNotice() {
  const presenters = useAtomValue(presentersOnScreen)
  const { pathname, search } = useLocation()
  const { waiting, refused } = useSyncExternalStore(subscribeRelease, releaseSnapshot, releaseSnapshot)
  const connection = useSyncExternalStore(subscribeConnection, connectionSnapshot, connectionSnapshot)
  return releaseNotice({ waiting, refused, onStage: stageHeld() || showing({ presenters, pathname, search }), connection })
}

export default function ReleaseNotice() {
  const presenters = useAtomValue(presentersOnScreen)
  const huddle = useAtomValue(huddleEnabled)
  useEffect(() => { setReleaseScene({ presenters, huddle: Boolean(huddle) }) }, [presenters, huddle])
  const says = useReleaseNotice()
  const foot = says?.place === 'foot'
  const top = says?.place === 'top'
  useLayoutEffect(() => { setReleaseOnTop(top); return () => setReleaseOnTop(false) }, [top])
  const turn = useBottomTurn('release', foot)
  if (!says || (foot && !turn)) return null
  return (
    <Snackbar open anchorOrigin={foot ? { vertical: 'bottom', horizontal: 'left' } : { vertical: 'top', horizontal: 'center' }}
      sx={{ zIndex: 1450, ...(foot ? { bottom: { xs: 80, sm: 24 } } : { top: { xs: 68, sm: 76 } }) /* under the header, never over its buttons */ }}>
      <Box role="status" data-release-notice="" sx={calm}>
        {says.line}
        <Button size="small" onClick={reloadNow} sx={{ minWidth: 0, py: 0 }}>{WORDS.action}</Button>
      </Box>
    </Snackbar>
  )
}
