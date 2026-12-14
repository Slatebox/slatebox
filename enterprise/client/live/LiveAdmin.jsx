// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Admin › Listening to calls (slot admin.live), for a server administrator (live.admin.get,
// live.admin.set; every change is in the server's activity log): the install switch, the hold, the
// longest call and calls at once per server, the most days a transcript is kept, the Zoom pieces with
// a status line each (a piece the settings file has off shows why, not a switch), who gets the
// in-meeting pieces first (zoom.pilot) and where Add Slatebox to Zoom goes, the
// speech-to-text binding in AI control, and today's minutes. On Slatebox Cloud also each plan's
// listening minutes, the daily budget and today's spend; a self-hosted server shows no money, and
// the guided setup of its own Zoom app (the addresses to register with Zoom).
import React, { useEffect, useState } from 'react'
import { Link } from '/imports/ui/router'
import { Meteor } from 'meteor/meteor'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import confirmService from '/imports/ui/common/confirm'
import useServerAdmin from '/imports/ui/common/useServerAdmin'
import { LIVE_WORDS, SETTINGS_WORDS, ZOOM_WORDS } from '../../common/live/words.mjs'
import { dollars, microsOf, zoomLine } from './controls-model.mjs'

const W = SETTINGS_WORDS
const C = LIVE_WORDS.cloud
const ZOOM = ['rtms', 'panel', 'import']
const whole = (text) => (/^\d+$/.test(String(text).trim()) ? Number(text) : NaN)

export default function LiveAdmin() {
  const theme = useTheme()
  const admin = useServerAdmin()
  const [view, setView] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const take = (out) => {
    setView(out)
    setForm({
      sessionMinutes: String(out.limits.sessionMinutes), perPod: String(out.limits.perPod), retentionDays: String(out.retentionDays),
      pilot: (out.zoom?.pilot || []).join('\n'), installUrl: out.zoom?.installUrl || '',
      ...(out.cloud && { pro: String(out.allowances.proMinutesPerMonth), business: String(out.allowances.businessMinutesPerSeatPerMonth), tryMinutes: String(out.allowances.tryMinutes ?? 0), budget: dollars(out.dailyBudgetMicros) }),
    })
  }
  useEffect(() => { if (admin) Meteor.callAsync('live.admin.get', {}).then(take, (e) => setNote(e?.reason || e?.message || W.failed)) }, [admin])
  if (!admin || !view || !form) return null

  async function change(patch) {
    setBusy(true); setNote('')
    try { take(await Meteor.callAsync('live.admin.set', patch)); setNote(W.saved) } catch (e) { setNote(e?.reason || e?.message || W.failed) } finally { setBusy(false) }
  }
  async function setOn(on) {
    if (!on && !(await confirmService.show({ theme, title: W.adminOffConfirmTitle, message: W.adminOffConfirmBody }))) return
    change({ on })
  }
  function saveNumbers() {
    const patch = { limits: { sessionMinutes: whole(form.sessionMinutes), perPod: whole(form.perPod) }, retentionDays: whole(form.retentionDays) }
    if (view.cloud) {
      patch.allowances = { proMinutesPerMonth: whole(form.pro), businessMinutesPerSeatPerMonth: whole(form.business), tryMinutes: whole(form.tryMinutes) }
      patch.dailyBudgetMicros = microsOf(form.budget)
    }
    const numbers = [patch.limits.sessionMinutes, patch.limits.perPod, patch.retentionDays, ...(view.cloud ? [patch.allowances.proMinutesPerMonth, patch.allowances.businessMinutesPerSeatPerMonth, patch.allowances.tryMinutes] : [])]
    if (numbers.some((n) => Number.isNaN(n))) { setNote(W.numbersBad); return }
    if (view.cloud && patch.dailyBudgetMicros === null) { setNote(C.adminBudgetBad); return }
    change(patch)
  }
  function saveZoom() {
    const pilot = form.pilot.split(/[\n,]+/).map((line) => line.trim()).filter(Boolean)
    change({ zoom: { pilot, installUrl: form.installUrl.trim() || null } })
  }
  const field = (name, label) => <TextField size="small" label={label} value={form[name]} disabled={busy} onChange={(e) => { setNote(''); setForm({ ...form, [name]: e.target.value }) }} sx={{ maxWidth: 360 }} />

  return (
    <Card variant="outlined" id="live" data-admin-live="">
      <CardContent sx={{ display: 'grid', gap: 1.5 }}>
        <Typography variant="h6" component="h2">{W.title}</Typography>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>{W.adminIntro}</Typography>
        <FormControlLabel control={<Switch checked={view.on} disabled={busy} onChange={(e) => setOn(e.target.checked)} />} label={view.on ? W.adminSwitch : W.adminSwitchOff} />
        <TextField select size="small" label={W.hold} value={view.hold} disabled={busy} onChange={(e) => change({ hold: e.target.value })} sx={{ maxWidth: 420 }}>
          <MenuItem value="none">{W.holdNone}</MenuItem>
          <MenuItem value="new-sessions">{W.holdNew}</MenuItem>
          <MenuItem value="all">{W.holdAll}</MenuItem>
        </TextField>
        <Typography variant="body2">{W.today(view.today.minutes, view.today.sessions)}</Typography>
        {view.cloud && view.spend && (
          <>
            <Typography variant="body2">{C.adminSpent(dollars(view.spend.todayMicros), dollars(view.dailyBudgetMicros))}</Typography>
            <Typography variant="body2" sx={{
              color: "text.secondary"
            }}>{C.adminPlanSpend(dollars(view.spend.planTodayMicros))}</Typography>
          </>
        )}
        <Box sx={{ display: 'grid', gap: 1 }}>
          {field('sessionMinutes', W.sessionMinutes)}
          {field('perPod', W.perPod)}
          {field('retentionDays', W.serverRetention)}
          {view.cloud && (
            <>
              <Typography variant="body2" sx={{
                fontWeight: 650
              }}>{C.adminAllowances}</Typography>
              {field('pro', C.adminPro)}
              {field('business', C.adminBusiness)}
              {field('tryMinutes', C.adminTry)}
              {field('budget', C.adminBudget)}
            </>
          )}
          <Box><Button variant="outlined" disabled={busy} onClick={saveNumbers}>{W.save}</Button></Box>
        </Box>
        <Box sx={{ display: 'grid', gap: 0.5 }}>
          <Typography variant="body2" sx={{
            fontWeight: 650
          }}>{W.zoom}</Typography>
          {ZOOM.map((name) => {
            const line = zoomLine(name, view.zoom[name], { cloud: Boolean(view.cloud) })
            return line.switchable
              ? <FormControlLabel key={name} control={<Switch checked={line.on} disabled={busy} onChange={(e) => change({ zoom: { [name]: e.target.checked } })} />} label={`${line.label}: ${line.text}`} />
              : <Typography key={name} variant="body2" sx={{
              color: "text.secondary"
            }}>{line.label}: {line.text}</Typography>;
          })}
          <TextField size="small" multiline minRows={2} label={W.zoomPilot} helperText={W.zoomPilotHint} value={form.pilot} disabled={busy}
            onChange={(e) => { setNote(''); setForm({ ...form, pilot: e.target.value }) }} sx={{ maxWidth: 480 }} data-admin-live-zoom-pilot="" />
          <TextField size="small" label={W.zoomInstallUrl} helperText={W.zoomInstallUrlHint} value={form.installUrl} disabled={busy} onChange={(e) => { setNote(''); setForm({ ...form, installUrl: e.target.value }) }}
            sx={{ maxWidth: 480 }} slotProps={{
            htmlInput: { inputMode: 'url', maxLength: 500 }
          }} />
          <Box><Button variant="outlined" disabled={busy} onClick={saveZoom}>{W.zoomSave}</Button></Box>
        </Box>
        {/* a self-hosted server registers its own Zoom app: the addresses to give Zoom (no prices) */}
        {!view.cloud && (
          <Box sx={{ display: 'grid', gap: 0.5 }} data-admin-live-zoom-setup="">
            <Typography variant="body2" sx={{
              fontWeight: 650
            }}>{ZOOM_WORDS.setupTitle}</Typography>
            <Typography variant="body2" sx={{
              color: "text.secondary"
            }}>{ZOOM_WORDS.setupIntro}</Typography>
            <Box component="ol" sx={{ m: 0, pl: 3 }}>
              {ZOOM_WORDS.setupSteps({ origin: window.location.origin }).map((step) => <Typography component="li" variant="body2" key={step}>{step}</Typography>)}
            </Box>
          </Box>
        )}
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{W.provider}{view.provider.label ? ` (${view.provider.label})` : ''}</Typography>
          <Button component={Link} to={view.provider.link} size="small">{W.providerLink}</Button>
        </Box>
        {note && <Typography role="status" variant="body2" color={note === W.saved ? 'text.secondary' : 'error'}>{note}</Typography>}
      </CardContent>
    </Card>
  );
}
