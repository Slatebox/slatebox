// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// /integrations for a student account, which connects nothing (web/app/server/classroom/outside-apps.mjs): the page says so
// once and, where something was connected before, ends it. Everyone else: IntegrationsPage.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { AppPageHeader } from '/imports/ui/common/AppPage.jsx'
import { isStudentAccount, STUDENT_LOCKS } from '/imports/api/common/classroom.mjs'
import IntegrationsPage from './IntegrationsPage'

export function StudentIntegrations() {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const read = () => Meteor.callAsync('integrations.list', {}).then((out) => setRows(out?.integrations || []))
  useEffect(() => { read().catch(() => setError('What is connected could not be read. Reload the page.')) }, [])
  const disconnect = async (row) => {
    setBusy(row.integrationId)
    setError('')
    try {
      await Meteor.callAsync('integrations.disconnect', { integrationId: row.integrationId })
      await read()
    } catch (e) {
      setError(e?.reason || 'That did not work. Try again.')
    }
    setBusy(null)
  }
  return (
    <Box data-integrations-student="">
      <AppPageHeader sx={{ mb: 1 }} title="Integrations" />
      <Typography>{STUDENT_LOCKS.mcp}</Typography>
      {rows.length > 0 && (
        <Box component="ul" aria-label="Connected before" sx={{ listStyle: 'none', m: 0, mt: 2, p: 0, display: 'grid', gap: 1, maxWidth: 480 }}>
          {rows.map((row) => (
            <Box component="li" key={row.integrationId} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2">{row.name}</Typography>
              <Button size="small" variant="outlined" disabled={busy === row.integrationId} onClick={() => disconnect(row)} aria-label={`Disconnect ${row.name}`}>Disconnect</Button>
            </Box>
          ))}
        </Box>
      )}
      {error && <Alert severity="error" role="alert" sx={{ mt: 2 }}>{error}</Alert>}
    </Box>
  )
}

export default function IntegrationsFor(props) {
  const student = useTracker(() => isStudentAccount(Meteor.user({ fields: { classroom: 1 } })), [])
  return student ? <StudentIntegrations /> : <IntegrationsPage {...props} />
}
