import React, { useEffect, useState } from 'react'
import { ReleaseHold } from '../../../../api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import ListSubheader from '@mui/material/ListSubheader'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { FALLBACK_EFFORTS, changesOf, choiceGroups, choiceValue, defaultChoiceText, fallbackEffortValue, fallbackGroups, fallbackText, fallbackValue, routeText } from './bindings-view.mjs'

// Admin › AI control › Bindings: which model each part of Slatebox uses. One choice per part: a
// provider's model, "Use the default", or turned off. "Everything not set" is the default (Meta
// Muse Ember until another is chosen). A part on a model may name a fallback model, asked once when its own
// fails (req.js). Save writes only the rows that changed; each is one line in the Changes tab.
const failure = (err, fallback) => err?.reason || err?.message || fallback

export default function Bindings() {
  const [data, setData] = useState(null)
  const [draft, setDraft] = useState({})
  const [fallbacks, setFallbacks] = useState({})
  const [fallbackEfforts, setFallbackEfforts] = useState({})
  const [usePreset, setUsePreset] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const [listed, snap] = await Promise.all([Meteor.callAsync('ai.bindings.list', {}), Meteor.callAsync('ai.control.get', {})])
      setUsePreset(false)
      setData({ listed, snap })
      setDraft(Object.fromEntries(listed.surfaces.map((row) => [row.surface, choiceValue(row.binding)])))
      setFallbacks(Object.fromEntries(listed.surfaces.map((row) => [row.surface, fallbackValue(row.binding)])))
      setFallbackEfforts(Object.fromEntries(listed.surfaces.map((row) => [row.surface, fallbackEffortValue(row.binding)])))
      setError('')
    } catch (err) {
      setError(failure(err, 'The bindings could not be read.'))
    }
  }
  useEffect(() => { load() }, [])

  if (error) return <Alert severity="warning">{error}</Alert>
  if (!data) return <Typography color="text.secondary">Reading bindings…</Typography>
  const { listed, snap } = data
  const saved = Object.fromEntries(listed.surfaces.map((row) => [row.surface, choiceValue(row.binding)]))
  const savedFallback = Object.fromEntries(listed.surfaces.map((row) => [row.surface, fallbackValue(row.binding)]))
  const kept = Object.fromEntries(listed.surfaces.map((row) => [row.surface, row.binding]))
  const savedFallbackEffort = Object.fromEntries(listed.surfaces.map((row) => [row.surface, fallbackEffortValue(row.binding)]))
  const changes = changesOf(saved, draft, savedFallback, fallbacks, kept, savedFallbackEffort, fallbackEfforts)
  const preset = listed.surfaces.find((row) => row.surface === 'infographic')?.preset
  if (usePreset && preset && draft.infographic === preset.model) {
    const change = changes.find((item) => item.surface === preset.surface)
    if (change) change.reasoningEffort = preset.reasoningEffort
    else if (kept.infographic.reasoningEffort !== preset.reasoningEffort) {
      changes.push({ ...preset, ...(fallbacks.infographic && { fallback: fallbacks.infographic }),
        ...(fallbacks.infographic && fallbackEfforts.infographic && { fallbackReasoningEffort: fallbackEfforts.infographic }) })
    }
  }
  const save = async () => {
    setBusy(true)
    try {
      const out = await Meteor.callAsync('ai.bindings.set', { changes, ...(noteText.trim() && { note: noteText.trim() }) })
      setNote({ severity: 'success', text: out.changed.length ? `Saved ${out.changed.length} change${out.changed.length === 1 ? '' : 's'}.` : 'Nothing changed.' })
      setNoteText('')
      await load()
    } catch (err) {
      setNote({ severity: 'warning', text: failure(err, 'The changes were not saved.') })
    } finally {
      setBusy(false)
    }
  }

  const row = (r) => {
    const groups = choiceGroups({ providers: snap.providers, models: snap.models, keys: snap.keys || {}, needs: r.needs })
    const isDefault = r.surface === 'default'
    const sub = r.follows && r.follows !== 'default'
    // a part on a model (not a voice or listening part) may name a fallback model
    const onModel = !isDefault && !['default', 'off'].includes(draft[r.surface] ?? 'default') && !(r.needs || []).some((n) => n === 'voice' || n === 'listen')
    return (
      <Box key={r.surface} data-testid={`binding-${r.surface}`} display="flex" alignItems="center" gap={2} flexWrap="wrap" sx={{ py: 1, pl: sub ? 3 : 0 }}>
        <Box sx={{ minWidth: { xs: '100%', sm: 300 }, flex: '1 1 300px' }}>
          <Typography variant="body2" fontWeight={isDefault ? 600 : 400}>{isDefault ? 'Everything not set' : r.title}</Typography>
          <Typography variant="caption" color="text.secondary">
            {r.resolved?.enabled === false ? 'Turned off' : `Answers with ${routeText(r.resolved?.route)}`}
          </Typography>
          {r.preset && (
            <Button size="small" disabled={busy || usePreset || (saved.infographic === preset.model && kept.infographic.reasoningEffort === preset.reasoningEffort && draft.infographic === preset.model)}
              onClick={() => {
                setDraft({ ...draft, infographic: preset.model })
                if (fallbacks.infographic === preset.model) {
                  setFallbacks({ ...fallbacks, infographic: '' })
                  setFallbackEfforts({ ...fallbackEfforts, infographic: '' })
                }
                setUsePreset(true)
              }}>
              {usePreset ? 'Selected' : 'SVG preset'} · GPT-6.3 Astra · {preset.reasoningEffort} effort
            </Button>
          )}
          {fallbackText(r.binding, snap.models) && (
            <Typography variant="caption" color="text.secondary" display="block" data-testid={`binding-fallback-text-${r.surface}`}>{fallbackText(r.binding, snap.models)}</Typography>
          )}
        </Box>
        <TextField select size="small" value={draft[r.surface] ?? 'default'} onChange={(e) => {
          if (r.preset) setUsePreset(false)
          setDraft({ ...draft, [r.surface]: e.target.value })
        }} sx={{ minWidth: { xs: 0, sm: 380 }, width: { xs: '100%', sm: 'auto' }, flex: { xs: '1 1 100%', sm: '1 1 380px' } }}
          SelectProps={{ MenuProps: { PaperProps: { style: { maxHeight: 480 } } } }} inputProps={{ 'aria-label': `Model for ${r.title}` }}>
          <MenuItem value="default">{defaultChoiceText(r, listed.surfaces, snap.defaultRoute)}</MenuItem>
          {groups.flatMap((g) => [
            <ListSubheader key={`h-${g.provider}`}>{g.label}{g.hasKey ? '' : ' (no key)'}</ListSubheader>,
            ...g.items.map((item) => (
              <MenuItem key={item.value} value={item.value} disabled={item.disabled}>
                {g.label} · {item.label}{item.reason ? ` (${item.reason})` : ''}
              </MenuItem>
            )),
          ])}
          {!isDefault && <Divider />}
          {!isDefault && <MenuItem value="off">Turned off</MenuItem>}
        </TextField>
        {onModel && (
          <TextField select size="small" label="If it fails, ask" value={fallbacks[r.surface] ?? ''} onChange={(e) => setFallbacks({ ...fallbacks, [r.surface]: e.target.value })}
            data-testid={`binding-fallback-${r.surface}`} sx={{ minWidth: { xs: 0, sm: 260 }, width: { xs: '100%', sm: 'auto' }, flex: { xs: '1 1 100%', sm: '0 1 260px' } }}
            SelectProps={{ MenuProps: { PaperProps: { style: { maxHeight: 480 } } } }} inputProps={{ 'aria-label': `Fallback model for ${r.title}` }}>
            <MenuItem value="">No fallback model</MenuItem>
            {fallbackGroups(groups, draft[r.surface]).flatMap((g) => [
              <ListSubheader key={`fh-${g.provider}`}>{g.label}{g.hasKey ? '' : ' (no key)'}</ListSubheader>,
              ...g.items.map((item) => (
                <MenuItem key={item.value} value={item.value} disabled={item.disabled}>
                  {g.label} · {item.label}{item.reason ? ` (${item.reason})` : ''}
                </MenuItem>
              )),
            ])}
          </TextField>
        )}
        {onModel && fallbacks[r.surface] && (
          <TextField select size="small" label="Fallback effort" value={fallbackEfforts[r.surface] ?? ''} onChange={(e) => setFallbackEfforts({ ...fallbackEfforts, [r.surface]: e.target.value })}
            data-testid={`binding-fallback-effort-${r.surface}`} sx={{ minWidth: { xs: 0, sm: 160 }, width: { xs: '100%', sm: 'auto' }, flex: { xs: '1 1 100%', sm: '0 1 160px' } }}
            inputProps={{ 'aria-label': `Reasoning effort of the fallback model for ${r.title}` }}>
            <MenuItem value="">The model's own</MenuItem>
            {FALLBACK_EFFORTS.map((effort) => <MenuItem key={effort} value={effort}>{effort}</MenuItem>)}
          </TextField>
        )}
      </Box>
    )
  }

  return (
    <Box>
      <ReleaseHold on={changes.length} />
      {note && <Alert severity={note.severity} sx={{ mb: 2 }} onClose={() => setNote(null)}>{note.text}</Alert>}
      {(listed.skipped || []).map((h) => <Alert key={h.id} severity="warning" sx={{ mb: 2 }}>{h.id}: {h.problem}. That part uses the default until this is fixed.</Alert>)}
      <Box display="flex" alignItems="baseline" gap={2} flexWrap="wrap" mb={1}>
        <Typography variant="h6" component="h2">Which model each part of Slatebox uses</Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" mb={2}>
        A part that is not set uses the default (a sub-part follows its parent first). A model that cannot do what a part needs is listed but cannot be chosen. A part on a model can name a fallback model, asked once when its own model fails or its answer cannot be used.
      </Typography>
      {listed.surfaces.map(row)}
      <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ mt: 2 }}>
        <TextField size="small" label="Note (optional)" helperText="Kept in the change history." value={noteText} onChange={(e) => setNoteText(e.target.value)} sx={{ flex: 1 }} inputProps={{ maxLength: 500 }} />
        <Button variant="contained" disabled={busy || !changes.length} onClick={save}>Save{changes.length ? ` (${changes.length})` : ''}</Button>
      </Stack>
    </Box>
  )
}
