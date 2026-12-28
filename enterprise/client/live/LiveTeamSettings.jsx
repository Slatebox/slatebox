// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team settings › Listening to calls (slot team.live): the team's choices for the Slatebox agent
// (live.team.get, live.team.set: the team's owner and admins change them; every change is in the
// activity log), and its recent calls with their transcripts. On Slatebox Cloud a note says which
// plans include it, through the gate model (a free team sees the one action that works); a
// self-hosted server never names a plan.
import React, { useEffect, useState } from 'react'
import { useReleaseHold } from '/imports/api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { paymentsHere } from '/imports/ui/components/billing/pay/pay-env.js'
import { LIVE_WORDS, SETTINGS_WORDS } from '../../common/live/words.mjs'
import { liveContext } from './live-context.js'
import { liveGate } from './gate-model.mjs'
import { GateAction, useLivePromptShown } from './GateAction'
import { parseDomains, providerTicks, retentionChoices } from './controls-model.mjs'
import LiveCalls from './LiveCalls'

const W = SETTINGS_WORDS

function PlanNote() {
  const [gate, setGate] = useState(undefined)
  useEffect(() => {
    Meteor.callAsync('live.status', {}).then((status) => setGate(liveGate({ status, cloud: true, ...(status?.gate || {}), billingHere: paymentsHere() })), () => setGate(null))
  }, [])
  useLivePromptShown(gate)
  if (gate === undefined) return null
  return (
    <Box sx={{ display: 'grid', gap: 0.75, justifyItems: 'start' }} data-live-plan-note="">
      <Typography variant="body2" color="text.secondary">{gate?.code === 'needs-plan' ? gate.text : LIVE_WORDS.cloud.teamPlanNote}</Typography>
      {gate?.code === 'needs-plan' && <GateAction action={gate.action} variant="outlined" />}
      {gate?.code === 'needs-plan' && <GateAction action={gate.more} variant="outlined" />}
    </Box>
  )
}

export default function LiveTeamSettings() {
  const { cloud } = liveContext()
  const orgId = useTracker(() => Meteor.user()?.orgId || null, [])
  const [view, setView] = useState(null)
  const [draft, setDraft] = useState(null)
  const [domainsText, setDomainsText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  // choices not saved yet (a switch or a menu leaves no words behind)
  useReleaseHold(draft && (JSON.stringify(draft) !== JSON.stringify(view?.settings) || domainsText !== (view.settings.blockedDomains || []).join('\n')))

  const take = (out) => {
    setView(out)
    setDraft({ ...out.settings })
    setDomainsText((out.settings.blockedDomains || []).join('\n'))
  }
  useEffect(() => {
    if (!orgId) return
    Meteor.callAsync('live.team.get', { orgId }).then(take, () => setView(null))
  }, [orgId])
  if (!orgId || !view || !draft) return null
  const manager = view.manager
  const set = (patch) => { setNote(''); setDraft({ ...draft, ...patch }) }

  async function save() {
    const parsed = parseDomains(domainsText)
    if (parsed.error) { setNote(parsed.error); return }
    setBusy(true); setNote('')
    try {
      const change = {
        orgId, enabled: draft.enabled, whoMayStart: draft.whoMayStart, retentionDays: draft.retentionDays,
        allowedProviders: draft.allowedProviders, blockedDomains: parsed.domains,
        ...(draft.whoMayStart === 'members' && { starters: draft.starters }),
      }
      take(await Meteor.callAsync('live.team.set', change))
      setNote(W.saved)
    } catch (e) { setNote(e?.reason || e?.message || W.failed) } finally { setBusy(false) }
  }

  const ticks = providerTicks(view.offered, draft.allowedProviders)
  function tick(protocol, on) {
    const current = ticks.filter((t) => t.on).map((t) => t.protocol)
    const next = on ? [...new Set([...current, protocol])] : current.filter((p) => p !== protocol)
    set({ allowedProviders: next.length === view.offered.length ? [] : next })
  }

  return (
    <Box data-team-live="" sx={{ display: 'grid', gap: 1.25, mt: 2 }}>
      <Typography fontWeight={650}>{W.title}</Typography>
      <Typography variant="body2" color="text.secondary">{W.teamIntro}</Typography>
      {cloud && <PlanNote />}
      <FormControlLabel control={<Switch checked={draft.enabled} disabled={!manager || busy} onChange={(e) => set({ enabled: e.target.checked })} />} label={W.teamSwitch} />
      {!draft.enabled && <Typography variant="body2" color="text.secondary">{W.teamSwitchOff}</Typography>}
      {draft.enabled && (
        <>
          <TextField select size="small" label={W.whoMayStart} value={draft.whoMayStart} disabled={!manager || busy} onChange={(e) => set({ whoMayStart: e.target.value })} sx={{ maxWidth: 320 }}>
            <MenuItem value="everyone">{W.whoEveryone}</MenuItem>
            <MenuItem value="admins">{W.whoAdmins}</MenuItem>
            <MenuItem value="members">{W.whoMembers}</MenuItem>
          </TextField>
          {draft.whoMayStart === 'members' && manager && (
            <Box sx={{ display: 'grid', gap: 0.25 }}>
              <Typography variant="body2" color="text.secondary">{W.whoMembersHint}</Typography>
              {(view.members || []).map((m) => (
                <FormControlLabel key={m.userId} control={<Checkbox size="small" checked={draft.starters.includes(m.userId)} disabled={busy}
                  onChange={(e) => set({ starters: e.target.checked ? [...draft.starters, m.userId] : draft.starters.filter((id) => id !== m.userId) })} />} label={m.name} />
              ))}
            </Box>
          )}
          <TextField select size="small" label={W.retention} value={draft.retentionDays} disabled={!manager || busy} onChange={(e) => set({ retentionDays: Number(e.target.value) })} helperText={W.retentionHint} sx={{ maxWidth: 480 }}>
            {retentionChoices(view.retentionMax, draft.retentionDays).map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
          </TextField>
          {ticks.length > 1 && (
            <Box sx={{ display: 'grid', gap: 0.25 }}>
              <Typography variant="body2" fontWeight={650}>{W.providers}</Typography>
              <Typography variant="body2" color="text.secondary">{W.providersHint}</Typography>
              {ticks.map((t) => <FormControlLabel key={t.protocol} control={<Checkbox size="small" checked={t.on} disabled={!manager || busy} onChange={(e) => tick(t.protocol, e.target.checked)} />} label={t.label} />)}
            </Box>
          )}
          <TextField multiline minRows={2} size="small" label={W.blockedDomains} value={domainsText} disabled={!manager || busy} onChange={(e) => { setNote(''); setDomainsText(e.target.value) }} helperText={W.blockedDomainsHint} sx={{ maxWidth: 480 }} />
        </>
      )}
      {manager
        ? <Box><Button variant="contained" disableElevation disabled={busy} onClick={save}>{W.save}</Button></Box>
        : <Typography variant="body2" color="text.secondary">{W.onlyAdmins}</Typography>}
      {note && <Typography role="status" variant="body2" color={note === W.saved ? 'text.secondary' : 'error'}>{note}</Typography>}
      {manager && <LiveCalls orgId={orgId} />}
    </Box>
  )
}
