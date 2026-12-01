// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The gate notice's actions (gate-model.mjs liveGate: action, and more for a team member's own Pro),
// the same on the canvas, in Zoom's side panel and in the past-meeting import. openUrl: inside Zoom
// a link opens in the person's browser (zoomSdk.openUrl), not in the panel.
import React from 'react'
import PropTypes from 'prop-types'
import { Link } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { reportPrompt, usePromptShown } from '/imports/ui/components/billing/report-prompt.js'
import { liveOffer, livePromptShown } from './gate-model.mjs'

// The paid funnel (growth-funnel business-live): a click on Get Slatebox Business or Get Slatebox Pro.
const chose = (action) => { const offer = liveOffer(action); if (offer) reportPrompt('business-live', 'clicked', offer) }

export function GateAction({ action, openUrl = null, variant = 'contained' }) {
  if (!action) return null
  if (openUrl && (action.kind === 'link' || action.kind === 'href')) {
    const url = action.kind === 'link' ? `${window.location.origin}${action.to}` : action.href
    return <Button size="small" variant={variant} onClick={() => { chose(action); openUrl(url) }}>{action.label}</Button>
  }
  if (action.kind === 'link') return <Button component={Link} to={action.to} onClick={() => chose(action)} size="small" variant={variant}>{action.label}</Button>
  if (action.kind === 'href') return <Button component="a" href={action.href} target="_blank" rel="noopener noreferrer" onClick={() => chose(action)} size="small" variant={variant}>{action.label}</Button>
  return <Typography variant="body2">{action.label}</Typography>
}
GateAction.propTypes = { action: PropTypes.object, openUrl: PropTypes.func, variant: PropTypes.string }

/** Says the paid plan's notice (needs-plan on Cloud) was shown, once per page load (growth-funnel business-live). */
export function useLivePromptShown(gate) {
  usePromptShown('business-live', livePromptShown(gate))
}

/** Listen to a call's popup on the canvas: the notice's sentence and its actions, counted shown while it is open. */
export function GatePopupBody({ gate }) {
  useLivePromptShown(gate)
  return (
    <>
      <Typography variant="body2">{gate.text}</Typography>
      <GateAction action={gate.action} />
      <GateAction action={gate.more} variant="outlined" />
    </>
  )
}
GatePopupBody.propTypes = { gate: PropTypes.object.isRequired }

/** The notice: its sentence and its actions. */
export default function GateNotice({ gate, openUrl = null }) {
  useLivePromptShown(gate)
  if (!gate) return null
  return (
    <Box sx={{ display: 'grid', gap: 0.75, justifyItems: 'start' }} data-live-gate="">
      <Typography variant="body2" role="status">{gate.text}</Typography>
      <GateAction action={gate.action} openUrl={openUrl} />
      <GateAction action={gate.more} openUrl={openUrl} variant="outlined" />
    </Box>
  )
}
GateNotice.propTypes = { gate: PropTypes.object, openUrl: PropTypes.func }
