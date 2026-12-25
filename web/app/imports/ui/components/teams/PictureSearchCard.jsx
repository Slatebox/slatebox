// Manage team: "Picture and icon search", on unless the team's owner or an admin turns it off (server/teams/picture-search.mjs).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'

const { get, set } = CONSTANTS.methods.pictureSearch

export default function PictureSearchCard({ orgId, cardSx, say }) {
  const [on, setOn] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setOn(null)
    Meteor.callAsync(get, orgId).then((answer) => { if (live && answer.shown) setOn(answer.on) }, () => {})
    return () => { live = false }
  }, [orgId])

  async function change(next) {
    setBusy(true)
    try {
      setOn((await Meteor.callAsync(set, orgId, next)).on)
    } catch (error) {
      say?.(error?.reason || 'That did not change.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (on === null) return null
  return (
    <Box component="section" aria-labelledby="team-pictures-title" data-team-picture-search="" sx={cardSx}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, px: { xs: 1.75, sm: 2 }, pt: 1.75, pb: 1.25 }}>
        <Typography id="team-pictures-title" variant="h6" component="h2" sx={{ fontWeight: 700, flex: '1 1 auto', fontSize: 18 }}>Picture and icon search</Typography>
        <FormControlLabel control={<Switch checked={on} disabled={busy} onChange={(e) => change(e.target.checked)} />} label="People can search" />
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ px: { xs: 1.75, sm: 2 }, pb: 2 }}>
        {on
          ? 'The words people search with go to the companies that answer. Turn this off to stop that for everyone in this team, and for anyone who searches while on one of its slates.'
          : 'Off for everyone in this team, and for anyone who searches while on one of its slates. The built-in shapes and icons, and uploads, still work.'}
        {' Someone outside the team can still have their own agent search for icons. Making pictures and drawings follows your agent settings.'}
      </Typography>
    </Box>
  )
}
