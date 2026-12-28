// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team settings › Agents & AI › Agent policy (slot team.agentPolicy): what agents may do for the team's
// members (teamAgentPolicy.get, teamAgentPolicy.set: the team's owner and admins change it; every change
// and every refusal is in the activity log). Members see it read-only, so they know why something was
// refused. On Slatebox Cloud it is part of Business; a self-hosted server never names a plan.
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
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { BUSINESS_WORDS } from '/imports/api/common/team-security.mjs'
import { linesOf, POLICY_PROVIDER_LABELS, POLICY_SWITCHES, POLICY_UI_WORDS as W } from '../common/agent-policy.mjs'

export default function AgentPolicy() {
  const orgId = useTracker(() => Meteor.user()?.orgId || null, [])
  const [view, setView] = useState(null)
  const [draft, setDraft] = useState(null)
  const [serversText, setServersText] = useState('')
  const [phrasesText, setPhrasesText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  // choices not saved yet (a switch or a menu leaves no words behind)
  useReleaseHold(draft && (JSON.stringify(draft) !== JSON.stringify(view?.policy) || serversText !== view.policy.servers.allowed.join('\n') || phrasesText !== view.policy.phrases.join('\n')))

  const take = (out) => {
    setView(out)
    setDraft({ ...out.policy, servers: { ...out.policy.servers } })
    setServersText(out.policy.servers.allowed.join('\n'))
    setPhrasesText(out.policy.phrases.join('\n'))
  }
  useEffect(() => {
    if (!orgId) return
    Meteor.callAsync('teamAgentPolicy.get', { orgId }).then(take, (error) => {
      enterpriseSlots.lockIfRefused(error)
      setView(null)
    })
  }, [orgId])
  if (!orgId || !view || !draft) return null
  const can = view.canChange
  const set = (patch) => { setNote(''); setDraft({ ...draft, ...patch }) }

  async function save() {
    setBusy(true); setNote('')
    try {
      const policy = { ...draft, servers: { only: draft.servers.only, allowed: linesOf(serversText) }, phrases: linesOf(phrasesText) }
      take(await Meteor.callAsync('teamAgentPolicy.set', { orgId, policy }))
      setNote(W.saved)
    } catch (e) {
      enterpriseSlots.lockIfRefused(e)
      setNote(e?.reason || e?.message || W.failed)
    } finally { setBusy(false) }
  }

  const tick = (provider, on) => set({ providers: on ? [...new Set([...draft.providers, provider])] : draft.providers.filter((p) => p !== provider) })

  return (
    <Box data-team-agent-policy="" sx={{ display: 'grid', gap: 1.25, mt: 2 }}>
      <Typography fontWeight={650}>{W.title}</Typography>
      <Typography variant="body2" color="text.secondary">{W.intro}</Typography>
      {view.cloud && !view.available && <Typography variant="body2" color="text.secondary" data-agent-policy-plan="">{BUSINESS_WORDS.agentPolicy}</Typography>}
      {POLICY_SWITCHES.map((key) => (
        <Box key={key}>
          <FormControlLabel control={<Switch checked={draft[key]} disabled={!can || busy} onChange={(e) => set({ [key]: e.target.checked })} />} label={W.switches[key][0]} />
          <Typography variant="body2" color="text.secondary" sx={{ ml: 6, mt: -0.5 }}>{W.switches[key][1]}</Typography>
        </Box>
      ))}
      {draft.outsideAgents && (
        <Box sx={{ display: 'grid', gap: 0.75, ml: 6 }}>
          <FormControlLabel control={<Checkbox size="small" checked={draft.servers.only} disabled={!can || busy} onChange={(e) => set({ servers: { ...draft.servers, only: e.target.checked } })} />} label={W.serversOnly} />
          {draft.servers.only && (
            <TextField multiline minRows={2} size="small" label={W.serversLabel} value={serversText} disabled={!can || busy}
              onChange={(e) => { setNote(''); setServersText(e.target.value) }} helperText={W.serversHint} sx={{ maxWidth: 480 }} />
          )}
        </Box>
      )}
      <TextField select size="small" label={W.clients} value={draft.outsideClients} disabled={!can || busy} onChange={(e) => set({ outsideClients: e.target.value })} sx={{ maxWidth: 420 }}>
        <MenuItem value="write">{W.clientsWrite}</MenuItem>
        <MenuItem value="read">{W.clientsRead}</MenuItem>
      </TextField>
      <Box sx={{ display: 'grid', gap: 0.25 }}>
        <Typography variant="body2" fontWeight={650}>{W.providers}</Typography>
        <Typography variant="body2" color="text.secondary">{W.providersHint}</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          {view.providers.map((p) => (
            <FormControlLabel key={p} control={<Checkbox size="small" checked={draft.providers.includes(p)} disabled={!can || busy} onChange={(e) => tick(p, e.target.checked)} />} label={POLICY_PROVIDER_LABELS[p] || p} />
          ))}
        </Box>
      </Box>
      <TextField multiline minRows={2} size="small" label={W.phrasesLabel} value={phrasesText} disabled={!can || busy}
        onChange={(e) => { setNote(''); setPhrasesText(e.target.value) }} helperText={W.phrasesHint} sx={{ maxWidth: 480 }} />
      <Typography variant="body2" color="text.secondary">{W.recipesLive}</Typography>
      {can
        ? <Box><Button variant="contained" disableElevation disabled={busy} onClick={save} data-agent-policy-save="">{W.save}</Button></Box>
        : (!view.cloud || view.available) && <Typography variant="body2" color="text.secondary">{W.onlyAdmins}</Typography>}
      {note && <Typography role="status" variant="body2" color={note === W.saved ? 'text.secondary' : 'error'}>{note}</Typography>}
    </Box>
  )
}
