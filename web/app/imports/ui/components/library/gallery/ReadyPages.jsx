// The library's Designs: the finished pages of the design studio, by family (make/ReadyGallery.jsx). A press opens one on a new slate
// in its sample words, as the start page does: a visitor gets a guest account on the click, no agent runs and nothing is counted.
import React, { useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../../api/common/constants'
import createAnonymousUser from '../../../../api/client/createAnonymousUser'
import { LOOK_WORDS } from '../../../../api/common/make/ready-look.mjs'
import { openMadeSlateEditing } from '../../../common/phoneView.mjs'
import { useNavigate } from '../../../router'
import ReadyGallery from '../../make/ReadyGallery'

export default function ReadyPages() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  // the same page pressed again after a failure names the same request: the server makes its slate once
  const requests = useRef(new Map())
  const open = async ({ name, make }) => {
    setBusy(name)
    setError('')
    if (!requests.current.has(name)) requests.current.set(name, Random.id())
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      const shareId = await Meteor.callAsync(CONSTANTS.methods.firstSlate.create, { via: 'card', requestId: requests.current.get(name), make, starter: name })
      openMadeSlateEditing(shareId)
      navigate('/canvas/' + shareId)
    } catch (failure) { setError(failure?.reason || 'That page could not be opened. Try again.'); setBusy(null) }
  }
  return <section aria-label={LOOK_WORDS.title} data-library-ready="">
    <Typography sx={{ color: 'text.secondary', mb: 2 }}>{LOOK_WORDS.line}</Typography>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    <ReadyGallery big busy={busy} onPick={open} gap={2} cols={{ xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }} />
  </section>
}
