// Account › Devices: my phones signed in with the Slatebox phone app, Sign out for each (or all), and
// the QR code that opens this server in the app while phones are on.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import { AccountPanel, AccountSection } from '../../common/AccountLayout'
import CONSTANTS from '../../../api/common/constants'
import PairCode from '../phones/PairCode'
import PhoneList from '../phones/PhoneList'

const D = CONSTANTS.methods.devices

export default function PhoneDevices() {
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => Meteor.callAsync(D.list).then(setView).catch((e) => setError(e.reason || e.message)), [])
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
    <AccountPanel>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!error && !view && <Skeleton variant="rounded" height={160} />}
      {view && (
        <Box sx={{ display: 'grid', gap: 3 }} data-testid="account-devices">
          <AccountSection title="Open on your phone">
            {view.pairUrl ? <PairCode url={view.pairUrl} /> : <Typography data-devices-off="">{view.words.text}</Typography>}
          </AccountSection>
          <AccountSection title="My phones">
            <PhoneList devices={view.devices} busy={busy} onSignOut={(id) => act(D.revoke, id)} />
            {view.devices.length > 1 && (
              <Box sx={{ mt: 2 }}>
                <Button variant="outlined" color="error" disabled={busy} onClick={() => act(D.signOutAll)}>Sign out all my phones</Button>
              </Box>
            )}
          </AccountSection>
        </Box>
      )}
    </AccountPanel>
  )
}
