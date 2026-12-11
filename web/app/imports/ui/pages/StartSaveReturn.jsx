import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import { useNavigate } from '../router'
import CONSTANTS from '../../api/common/constants'
import SlateLoading from '../components/SlateLoading'
import { forgetStartSave, startSaveReturn } from '../../api/common/first-slate-route.mjs'

// Back from Save your work on the start page (/signup?to=start, then /new: creationRoute 'saved'), for someone who keeps
// no tile: their last slate (the one they made as the guest, kept with the account), or the start page when they have
// none. Never a new blank slate: before 2026-12-05 the account's first /new as a member opened one.
export default function StartSaveReturn() {
  const navigate = useNavigate()
  useEffect(() => {
    let active = true
    try { forgetStartSave(window.sessionStorage) } catch { /* storage blocked */ }
    Meteor.callAsync(CONSTANTS.methods.slates.open, { skip: 0, limit: 1, type: 'mine' })
      .then((out) => out?.slates?.[0]?.shareId ?? null, () => null)
      .then((lastShareId) => { if (active) navigate(startSaveReturn({ lastShareId }), { replace: true }) })
    return () => { active = false }
  }, [navigate])
  return <Box component="main"><SlateLoading /></Box>
}
