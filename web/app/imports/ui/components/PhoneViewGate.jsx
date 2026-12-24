// Building a smart component (/new#build, /new#build=<itemId>) and making a creative slate (/new/<kind>, its own
// full-screen editor) stay on larger screens: a phone gets a calm note and a way to start an ordinary slate instead.
// It sits outside GuestStartGate (or before the page that makes one): the note makes no guest.
// Every other way to make a slate works on a phone (phoneView.mjs, owner 2026-12-03).
import React from 'react'
import { Link } from '../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import BrandBar from '../common/BrandBar'
import { TileArt } from './EmptyState'
import usePhoneView from '../common/usePhoneView'
import { PHONE_GATE_COPY } from '../common/phone-view-shell.mjs'

export default function PhoneViewGate({ children, line = PHONE_GATE_COPY.line }) {
  const phoneView = usePhoneView()
  if (!phoneView) return children
  return (
    <Box sx={{ minHeight: '100svh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <BrandBar />
      <Box component="main" data-testid="phone-view-gate" aria-labelledby="phone-view-gate-line" sx={{
        flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', gap: 2, px: 3, py: 6,
      }}>
        <TileArt variant="empty" size={120} />
        <Typography id="phone-view-gate-line" component="h1" sx={{ fontSize: 19, fontWeight: 650, lineHeight: 1.4,
          color: 'text.primary', maxWidth: 360 }}>
          {line}
        </Typography>
        <Button component={Link} to={PHONE_GATE_COPY.action.to} variant="contained" color="primary" disableElevation size="large"
          sx={{ borderRadius: 6, px: 3, minHeight: 44 }}>
          {PHONE_GATE_COPY.action.label}
        </Button>
      </Box>
    </Box>
  )
}
