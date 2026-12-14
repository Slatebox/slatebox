// Admin › Phones (/admin/phones), on a self-hosted server: whether people may use the Slatebox phone
// app with this server, the QR code that pairs a phone, every phone signed in, and Sign out (one, or
// all). Turning phones off ends every phone's access at its next request (server/mobile/phones.mjs).
// Where Join by phone is on (SLATEBOX_ROOMS), its one setting too: whether people without an account may join rooms
// (server/rooms/meteor.js; on unless turned off here).
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import { AccountSection, FinePrint } from '../../common/AccountLayout'
import CONSTANTS from '../../../api/common/constants'
import { ADMIN_SECTIONS, SELF_HOST_SECTIONS } from '../../../api/common/server-admin.mjs'
import PairCode from '../../components/phones/PairCode'
import PhoneList from '../../components/phones/PhoneList'

const M = CONSTANTS.methods.phones

// Join by phone: "People without an account may join rooms". Shown only where Join by phone is turned on.
function JoinByPhone() {
  const [state, setState] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { Meteor.callAsync('rooms.adminSettings').then(setState).catch((e) => setError(e.reason || e.message)) }, [])
  const set = async (guests) => {
    setBusy(true)
    setError(null)
    try {
      setState(await Meteor.callAsync('rooms.setGuests', guests))
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AccountSection title="Join by phone">
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {state && (
        <FormControlLabel
          control={<Switch checked={state.guests} disabled={busy} onChange={(e) => set(e.target.checked)} slotProps={{
            input: { 'data-rooms-guests-switch': '' }
          }} />}
          label="People without an account may join rooms"
        />
      )}
      <FinePrint>A presenter shows a QR code and a short code; people answer polls and ask questions from their phones. Turned off, only people with an account here can join.</FinePrint>
    </AccountSection>
  );
}

export default function Phones() {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => Meteor.callAsync(M.status).then(setView).catch((e) => setError(e.reason || e.message)), [])
  useEffect(() => { load() }, [load])

  const act = async (name, ...args) => {
    setBusy(true)
    setError(null)
    try {
      await Meteor.callAsync(name, ...args)
      await load()
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppPage title="Phones" subtitle="The Slatebox phone app on this server: people sign in with their own account here, or your company sign-in. Slates stay on this server; the app keeps a small offline copy.">
      <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 3 }} data-admin-sections="">
        {[...ADMIN_SECTIONS, ...SELF_HOST_SECTIONS].map((section) => (
          <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
            variant={section.id === 'phones' ? 'contained' : 'outlined'} aria-current={section.id === 'phones' ? 'page' : undefined}>
            {section.id === 'overview' ? 'Overview' : section.title}
          </Button>
        ))}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!error && !view && <Skeleton variant="rounded" height={200} />}
      {view && (
        <Box sx={{ display: 'grid', gap: 3 }} data-testid="admin-phones" data-phones-on={String(view.on)}>
          <AccountSection title="Phone app">
            <FormControlLabel
              control={<Switch checked={view.on} disabled={busy || !view.words.canChange} onChange={(e) => act(M.set, e.target.checked)} slotProps={{
                input: { 'data-phones-switch': '' }
              }} />}
              label={view.on ? 'On' : 'Off'}
            />
            <Typography sx={{ mt: 1 }} data-phones-words="">{view.words.text}</Typography>
            {view.lockedBy === 'SLATEBOX_MOBILE' && <FinePrint>From a terminal on that computer: slatebox phones on</FinePrint>}
          </AccountSection>
          {view.pairUrl && (
            <AccountSection title="Pair a phone">
              <PairCode url={view.pairUrl} />
            </AccountSection>
          )}
          {Meteor.settings.public?.rooms?.on === true && <JoinByPhone />}
          <AccountSection title={`Signed-in phones (${view.devices.length})`}>
            <PhoneList devices={view.devices} busy={busy} showPerson onSignOut={(id) => act(M.revoke, id)} />
            {view.devices.length > 1 && (
              <Box sx={{ mt: 2 }}>
                <Button variant="outlined" color="error" disabled={busy} onClick={() => act(M.signOutAll)} data-phones-sign-out-all="">Sign out every phone</Button>
              </Box>
            )}
            <FinePrint>A phone that is signed out, or whose person is turned off, cannot read again until it signs in.</FinePrint>
          </AccountSection>
        </Box>
      )}
    </AppPage>
  );
}
