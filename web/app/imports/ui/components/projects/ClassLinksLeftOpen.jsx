// On Projects: a class's project that came to this person without the class (its teacher left the team) does not open for
// them, yet anyone with its link, or with an invitation nobody has used, still gets in. They can end both here (server/projects/core.mjs openLinks).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import projectsApi from '../../../api/client/projects'
import { openLinkWords, projectErrorWords } from './projectsModel.mjs'

export function OpenLinkRow({ link, busy = false, off = false, error = '', onOff }) {
  const words = openLinkWords(link)
  return (
    <Box component="li" data-class-link={link.projectId} sx={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, p: 2, border: 1, borderColor: off ? 'divider' : 'warning.main', borderRadius: 2 }}>
      <Box role={off ? 'status' : undefined} sx={{ flex: '1 1 240px', minWidth: 0 }}>
        <Typography fontWeight={700} sx={{ overflowWrap: 'anywhere' }}>{off ? words.off : words.open}</Typography>
        {!off && <Typography variant="body2" color="text.secondary">{words.why}</Typography>}
        {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
      </Box>
      {!off && <Button variant="outlined" disabled={busy} onClick={onOff} aria-label={words.button}>{words.press}</Button>}
    </Box>
  )
}

export default function ClassLinksLeftOpen() {
  const userId = useTracker(() => (Meteor.user()?.isAnonymous ? null : Meteor.userId()), [])
  const [links, setLinks] = useState([])
  const [state, setState] = useState({})
  useEffect(() => {
    setLinks([]); setState({})
    if (!userId) return undefined
    let live = true
    projectsApi.openLinks().then((found) => { if (live) setLinks(found) }, () => {})
    return () => { live = false }
  }, [userId])
  async function turnOff({ projectId }) {
    const now = (change) => setState((had) => ({ ...had, [projectId]: change }))
    now({ busy: true })
    try {
      await projectsApi.share({ projectId, link: 'none' })
      now({ off: true })
    } catch (error) {
      now({ error: projectErrorWords(error) })
    }
  }
  if (!links.length) return null
  return (
    <Box component="ul" aria-label="Open class links" sx={{ m: 0, mb: 3, p: 0, display: 'grid', gap: 1 }}>
      {links.map((link) => <OpenLinkRow key={link.projectId} link={link} {...state[link.projectId]} onOff={() => turnOff(link)} />)}
    </Box>
  )
}
