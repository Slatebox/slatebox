// The bar on a Living architecture slate that anyone with its link opens (a public repository's, from
// "Open in Slatebox ›" on its GitHub page): whose architecture it is, "Make one for your repo (free)"
// (the recipe's install wizard, which signs a visitor up on its first step) and, for someone outside the team, "Request to join <team>". Small, at the
// bottom, and it closes. Nothing on any other slate (architecturePublic.view answers null).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { Link as RouterLink } from '../router'
import CONSTANTS from '../../api/common/constants'
import { viewerBarWords } from '../../api/common/architecture-public.mjs'
import { readRemembered } from '../../api/common/growth.mjs'
import { archJoinLoginPath, recipeInstallPath } from '../../api/common/login-return.mjs'

const JOIN_WORDS = {
  pending: 'Request sent. The team’s admins will answer it.',
  sso: 'This team signs in with its company single sign-on.',
  denied: 'This team said no to your request recently.',
  'other-team': 'You are in another team. Leave it first to join this one.',
}

function tell(step, shareId) {
  const kept = readRemembered()
  Meteor.callAsync(CONSTANTS.methods.architecturePublic.event, {
    step, shareId, source: kept?.s ?? null, campaign: kept?.c ?? null, probe: kept?.p === 1,
  }).catch(() => {})
}

export default function ArchitectureViewerBar({ shareId }) {
  const userId = useTracker(() => Meteor.userId())
  const [view, setView] = useState(null)
  const [closed, setClosed] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.architecturePublic.view, shareId).then((found) => {
      if (!live) return
      setView(found || null)
      if (!found) return
      const seen = `sb-arch-view:${shareId}`
      try {
        if (!sessionStorage.getItem(seen)) { sessionStorage.setItem(seen, '1'); tell('view', shareId) }
      } catch { tell('view', shareId) }
    }).catch(() => live && setView(null))
    return () => { live = false }
  }, [shareId, userId])

  async function requestJoin({ auto = false } = {}) {
    if (!view?.team || busy) return
    if (!auto) tell('join', shareId)
    setBusy(true)
    try {
      await Meteor.callAsync(CONSTANTS.methods.joinRequests.request, view.team.id, { via: view.repo })
      setView((v) => ({ ...v, join: 'pending' }))
      setNote(JOIN_WORDS.pending)
    } catch (error) {
      setNote(error?.reason || 'The request was not sent.')
    } finally {
      setBusy(false)
    }
  }

  // back from signing in to ask (/login?arch=<share id> returns to /canvas/<share id>?join=1)
  useEffect(() => {
    if (!view || view.join !== 'open') return
    if (new URLSearchParams(window.location.search).get('join') === '1') requestJoin({ auto: true })
  }, [view?.join])

  if (!view || closed || view.member) return null
  const words = viewerBarWords({ repo: view.repo, teamName: view.team?.name })
  const signedOut = !userId || view.join === 'sign-in'
  const make = recipeInstallPath('github-architecture')
  return (
    <Box role="region" aria-label="About this architecture" data-arch-viewer-bar=""
      sx={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: { xs: 72, sm: 16 }, zIndex: 5,
        maxWidth: 'calc(100vw - 24px)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1,
        px: 1.5, py: 0.75, borderRadius: 3, bgcolor: 'background.paper', boxShadow: 3, border: '1px solid', borderColor: 'divider',
      }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{words.lead}</Typography>
      <Button size="small" variant="contained" disableElevation component={RouterLink}
        to={make} onClick={() => tell('make', shareId)} data-arch-make="">
        {words.make}
      </Button>
      {words.join && view.join === 'open' && (
        <Button size="small" variant="outlined" disabled={busy} onClick={() => requestJoin()} data-arch-join="">{words.join}</Button>
      )}
      {words.join && signedOut && (
        <Button size="small" variant="outlined" component={RouterLink} to={archJoinLoginPath(shareId)}
          onClick={() => tell('join', shareId)} data-arch-join="">{words.join}</Button>
      )}
      {(note || JOIN_WORDS[view.join]) && (
        <Typography variant="body2" color="text.secondary" role="status" data-arch-join-state={view.join}>{note || JOIN_WORDS[view.join]}</Typography>
      )}
      <IconButton size="small" aria-label="Close" onClick={() => setClosed(true)}><CloseIcon fontSize="small" /></IconButton>
    </Box>
  )
}
