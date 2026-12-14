// Signed-in phones: who, when, and Sign out for each. Shared by Admin › Phones (everyone's) and
// Account › Devices (my own).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { phoneLine } from './phones-view.mjs'

export default function PhoneList({ devices, onSignOut, busy = false, showPerson = false }) {
  if (!devices.length) return (
    <Typography data-phones-none="" sx={{
      color: "text.secondary"
    }}>No phone is signed in.</Typography>
  );
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }} data-phones-list="">
      {devices.map((device) => (
        <Box component="li" key={device.id} sx={{ display: 'flex', gap: 2, alignItems: 'center', justifyContent: 'space-between', py: 1, borderBottom: '1px solid', borderColor: 'divider' }} data-phones-device={device.id}>
          <Box>
            <Typography sx={{ fontWeight: 600 }}>{showPerson ? phoneLine(device).who : device.name}</Typography>
            <Typography variant="body2" sx={{
              color: "text.secondary"
            }}>{phoneLine(device).when}</Typography>
          </Box>
          <Button size="small" variant="outlined" color="error" disabled={busy} onClick={() => onSignOut(device.id)}>Sign out</Button>
        </Box>
      ))}
    </Box>
  );
}
