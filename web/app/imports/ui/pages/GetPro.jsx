import React, { useEffect, useState } from 'react'
import { Navigate, useSearchParams } from '../router'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import SlateLoading from '../components/SlateLoading'
import { proSheetPath } from '../components/billing/pay/pay-url.mjs'
import AppPage from '../common/AppPage'
import { warmPayments } from '../components/billing/pay/PaySheetHost'

// /pro?plan=monthly|yearly: the site's "Get Slatebox Pro". Anyone lands in the pay sheet at once,
// with the plan they picked: a member as they are, a new visitor as a guest made here, who sees what Pro costs and brings
// first and then signs in or makes an account, in the sheet, before paying (account-first.mjs).
// `to`: the same for a pay link into the app that a visitor opened (SBRoutes.jsx PrivateRoute, /team?pay=business):
// back to that address as a guest, where the sheet shows the price first, then asks them to sign in.
let making = null
const ensureGuest = () => { making ||= createAnonymousUser().finally(() => { making = null }); return making }

export default function GetPro({ to = null }) {
  const [params] = useSearchParams()
  const loggingIn = useTracker(() => Meteor.loggingIn(), [])
  const userId = useTracker(() => Meteor.userId(), [])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  // the pay sheet opens next: its chunk and Stripe.js load while the guest is made and signed in
  useEffect(() => { warmPayments() }, [])

  useEffect(() => {
    if (loggingIn || userId) return
    ensureGuest().catch(() => setError('Slatebox could not open just now. Try again.'))
  }, [loggingIn, userId, retry])

  if (userId && !loggingIn) return <Navigate replace to={to || proSheetPath(params)} />
  if (!error) return <AppPage><SlateLoading /></AppPage>
  return (
    <AppPage sx={{ minHeight: 'calc(100svh - 64px - 48px)', color: 'text.primary', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textAlign: 'center' }}>
      <Typography role="alert" sx={{ fontSize: 17 }}>{error}</Typography>
      <Button variant="contained" disableElevation sx={{ borderRadius: 6, px: 3 }} onClick={() => { setError(''); setRetry(n => n + 1) }}>Try again</Button>
    </AppPage>
  )
}
