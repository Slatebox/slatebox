// Admin › Slatebox Cloud Connect (/admin/cloud-connect), on a self-hosted server with
// settings.public.selfhost.cloudConnect on: pair this server with a Slatebox Cloud team, switch each
// service, see what passes through Cloud, this month's use, and Disconnect. Administrators only (the
// route's AdminRoute; the methods check again). The words are connect-words.mjs; no prices here, only
// what is included and a link to slatebox.com.
import { Breakdown } from './AdminCharts'
import { groupCounts } from './admin-charts.mjs'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import { AccountSection, FinePrint, MONO } from '../../common/AccountLayout'
import { CONNECT_DATA_FLOWS, CONNECT_NEVER_SENT, CONNECT_SERVICES } from '../../../api/common/connect-protocol.mjs'
import { CONNECT_WORDS, PLANS_URL } from '../../../api/common/connect-words.mjs'

const when = (d) => (d ? new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–')

const FLOW_HEADS = ['Flow', 'What Slatebox Cloud sees', 'What it keeps']
// Three columns side by side; on a phone each flow is a block of its own, with the heads as labels. (The roles keep it
// a table for a screen reader, whatever its display.)
const flowSx = {
  width: '100%', borderCollapse: 'collapse',
  '& td, & th': { textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' },
  '@media (min-width:600px)': { '& td, & th': { py: 0.75, pr: 2, borderBottom: '1px solid', borderColor: 'divider' }, '& [data-flow-label]': { display: 'none' } },
  '@media (max-width:599.95px)': {
    '&, & tbody, & tr, & td': { display: 'block' }, '& thead': { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' },
    '& tr': { py: 1.5, borderTop: '1px solid', borderColor: 'divider' }, '& tbody tr:first-of-type': { pt: 0, borderTop: 0 },
    '& td + td': { mt: 0.75 }, '& td:first-of-type': { fontWeight: 600 },
  },
}

export function DataFlows() {
  return (
    <Box component="table" role="table" sx={flowSx} data-connect-flows="">
      <thead role="rowgroup"><tr role="row">{FLOW_HEADS.map((head) => <th key={head} role="columnheader">{head}</th>)}</tr></thead>
      <tbody role="rowgroup">
        {CONNECT_DATA_FLOWS.map((row) => (
          <tr key={row.id} role="row" data-connect-flow={row.id}>
            {[row.flow, row.sees, row.stores].map((words, i) => (
              <td key={FLOW_HEADS[i]} role="cell">{i > 0 && <Typography variant="caption" component="div" color="text.secondary" aria-hidden="true" data-flow-label="">{FLOW_HEADS[i]}</Typography>}{words}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </Box>
  )
}

export default function CloudConnect() {
  const [view, setView] = useState(null)
  const [remote, setRemote] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)

  const call = useCallback(async (name, ...args) => {
    setError(null)
    try {
      const next = await Meteor.callAsync(name, ...args)
      if (next && typeof next === 'object' && 'state' in next) setView(next)
      return next
    } catch (e) {
      setError(e.reason || e.message)
      return null
    }
  }, [])

  useEffect(() => {
    call('cloudConnect.status')
    return () => clearTimeout(timer.current)
  }, [call])

  // while signing in, follow every two seconds
  useEffect(() => {
    if (view?.state !== 'signing_in') return undefined
    timer.current = setTimeout(() => call('cloudConnect.follow'), 2000)
    return () => clearTimeout(timer.current)
  }, [view, call])

  useEffect(() => {
    if (view?.state === 'paired') Meteor.callAsync('cloudConnect.remote').then(setRemote).catch(() => setRemote(null))
  }, [view?.state])

  const act = async (name, ...args) => {
    setBusy(true)
    await call(name, ...args)
    setBusy(false)
  }
  const disconnect = async () => {
    if (!window.confirm(CONNECT_WORDS.disconnectConfirm)) return
    await act('cloudConnect.disconnect')
    await call('cloudConnect.status')
  }

  return (
    <AppPage navigation={<AdminNavigation />} title={CONNECT_WORDS.title} subtitle={CONNECT_WORDS.intro}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!error && !view && <Skeleton variant="rounded" height={200} />}
      {view && (
        <Box sx={{ display: 'grid', gap: 3 }} data-testid="admin-cloud-connect" data-connect-state={view.state}>
          {view.state === 'revoked' && <Alert severity="warning" data-connect-removed="">{CONNECT_WORDS.removedByCloud(view.removedAt ? when(view.removedAt) : null)}</Alert>}
          {view.pendingDelete && <Alert severity="info">Slatebox Cloud has not heard the disconnect yet. This server tells it again when it can; its keys are already gone here.</Alert>}
          {['unpaired', 'failed', 'revoked'].includes(view.state) && (
            <AccountSection title="What Connect adds">
              <Box component="ul" sx={{ m: 0, pl: 3 }}>{CONNECT_WORDS.adds.map((line) => <li key={line}><Typography>{line}</Typography></li>)}</Box>
              <Typography sx={{ mt: 1 }}>{CONNECT_WORDS.ownAppsStay}</Typography>
              {view.state === 'failed' && view.error && <Alert severity="warning" sx={{ mt: 2 }}>{view.error.message}</Alert>}
              <Box sx={{ mt: 2 }}>
                <Button variant="contained" disableElevation onClick={() => act('cloudConnect.start')} disabled={busy} data-connect-start="">{CONNECT_WORDS.connectButton}</Button>
              </Box>
            </AccountSection>
          )}
          {view.state === 'signing_in' && view.signIn && (
            <AccountSection title={CONNECT_WORDS.approveOnCloud}>
              <Typography>Open <Link href={view.signIn.verificationUriComplete || view.signIn.verificationUri} target="_blank" rel="noreferrer noopener">{view.signIn.verificationUri}</Link> and enter</Typography>
              <Typography sx={{ fontFamily: MONO, fontSize: 28, my: 1 }} data-connect-code="">{view.signIn.userCode}</Typography>
              <Typography color="text.secondary">{CONNECT_WORDS.fingerprint}: <Box component="span" sx={{ fontFamily: MONO }} data-connect-fingerprint="">{view.fingerprint}</Box></Typography>
              {view.origin && <Typography color="text.secondary">{CONNECT_WORDS.address}: <Box component="span" sx={{ fontFamily: MONO }} data-connect-origin="">{view.origin}</Box></Typography>}
              <Typography color="text.secondary">{CONNECT_WORDS.compareOnCloud}</Typography>
              <Typography sx={{ mt: 1 }}>{CONNECT_WORDS.waiting}</Typography>
              <Button sx={{ mt: 2 }} onClick={() => act('cloudConnect.cancel')} disabled={busy}>Cancel</Button>
            </AccountSection>
          )}
          {view.state === 'paired' && (
            <AccountSection title={CONNECT_WORDS.paired}>
              <Typography data-connect-team="">{view.team?.name || 'Your Slatebox Cloud team'}</Typography>
              <Typography color="text.secondary">{CONNECT_WORDS.pairedBy} {view.pairedBy || '–'} · {CONNECT_WORDS.lastContact} {when(view.lastContactAt)}</Typography>
              <Typography color="text.secondary">{CONNECT_WORDS.fingerprint}: <Box component="span" sx={{ fontFamily: MONO }}>{view.fingerprint}</Box></Typography>
              <Box sx={{mt:2}}><Breakdown title="Service settings"
                rows={groupCounts(CONNECT_SERVICES, id=>view.offered?.[id] === false ? 'Unavailable' : view.services?.[id] ? 'On' : 'Off')} /></Box>
              {view.suspended && <Alert severity="warning" sx={{ mt: 2 }}>{CONNECT_WORDS.suspended}</Alert>}
              <Box sx={{ display: 'grid', mt: 2 }}>
                {CONNECT_SERVICES.map((service) => (
                  <FormControlLabel key={service} label={CONNECT_WORDS.services[service]} disabled={busy || view.offered?.[service] === false}
                    control={<Switch checked={Boolean(view.services?.[service])} onChange={(e) => act('cloudConnect.setServices', { [service]: e.target.checked })} inputProps={{ 'data-connect-service': service }} />} />
                ))}
              </Box>
              {remote?.status?.included && (
                <Typography sx={{ mt: 2 }} data-connect-included="">{remote.status.included}. <Link href={PLANS_URL} target="_blank" rel="noreferrer noopener">{CONNECT_WORDS.plans}</Link></Typography>
              )}
              {remote?.usage && <Typography sx={{ mt: 1 }} data-connect-usage="">{CONNECT_WORDS.usageTitle}: {CONNECT_WORDS.usageLine(remote.usage.minutes, remote.usage.requests)}</Typography>}
              {remote?.error && <Alert severity="info" sx={{ mt: 2 }}>{remote.error.code === 'unreachable' ? CONNECT_WORDS.unreachable : remote.error.message}</Alert>}
              <Box sx={{ mt: 2 }}><Button variant="outlined" color="error" onClick={disconnect} disabled={busy} data-connect-disconnect="">{CONNECT_WORDS.disconnect}</Button></Box>
            </AccountSection>
          )}
          <AccountSection title={CONNECT_WORDS.dataTitle}>
            <DataFlows />
            <Typography sx={{ mt: 2, fontWeight: 600 }}>{CONNECT_WORDS.neverTitle}</Typography>
            <Box component="ul" sx={{ m: 0, pl: 3 }}>{CONNECT_NEVER_SENT.map((line) => <li key={line}><Typography>{line}</Typography></li>)}</Box>
            <FinePrint>Not yet available: Slatebox Cloud Connect is being tested with a few teams.</FinePrint>
          </AccountSection>
        </Box>
      )}
    </AppPage>
  )
}
