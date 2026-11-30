// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The settings form a recipe's configSchema makes (recipesModel.mjs configFields): text, numbers,
// yes/no, choices, and the pickers: the GitHub repos the Slatebox app is installed on, the Slack
// channels the person is in (recipes.pickerOptions), Google files (the Google Picker), schedules
// (presets, or a custom five-part schedule) and a sync map (slates of the project, each with the
// file it is kept as).
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Autocomplete from '@mui/material/Autocomplete'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { googleStatus } from '../GoogleIntegration'
import { pickFiles, preloadGoogle } from '../google'
import { CRON_PRESETS, configFields, emptyPickerHint, switchOn, validateCron } from './recipesModel.mjs'

function usePickerOptions(recipeId, picker, projectId = null) {
  const [options, setOptions] = useState(null)
  useEffect(() => {
    if (!['repos', 'channels', 'slates', 'linear-teams'].includes(picker)) return undefined
    let live = true
    Meteor.callAsync('recipes.pickerOptions', { recipeId, picker, ...(picker === 'slates' && projectId && { projectId }) })
      .then((a) => { if (live) setOptions(Array.isArray(a?.options) ? a.options : []) }, () => { if (live) setOptions([]) })
    return () => { live = false }
  }, [recipeId, picker, projectId])
  return options
}

// Which slates of the project are kept as which files: a slate picker and a file name per row.
function SlateMapsField({ field, recipeId, projectId, value, onChange, error }) {
  const options = usePickerOptions(recipeId, 'slates', projectId)
  const rows = Array.isArray(value) ? value : []
  const byValue = new Map((options || []).map((o) => [o.value, o]))
  const taken = new Set(rows.map((r) => r.shareId))
  const setRow = (k, next) => onChange(rows.map((r, i) => (i === k ? Object.fromEntries(Object.entries({ ...r, ...next }).filter(([, v]) => v !== '' && v !== null && v !== undefined)) : r)))
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-slate-maps="">
      <Typography variant="body2" fontWeight={650}>{field.label}{field.required ? ' *' : ''}</Typography>
      {rows.map((row, k) => (
        <Box key={row.shareId || k} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
          <Autocomplete options={(options || []).filter((o) => o.value === row.shareId || !taken.has(o.value))} loading={options === null}
            value={row.shareId ? byValue.get(row.shareId) || { value: row.shareId, label: row.shareId } : null}
            getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value}
            onChange={(e, next) => setRow(k, { shareId: next?.value ?? '' })}
            renderInput={(params) => <TextField {...params} label="Slate" size="small" />} />
          <TextField label="File" size="small" value={row.file || ''} placeholder="Named after the slate"
            onChange={(e) => setRow(k, { file: e.target.value.trim() })} slotProps={{ htmlInput: { spellCheck: false, maxLength: 300 } }} />
          <IconButton aria-label="Remove this slate" onClick={() => onChange(rows.filter((_, i) => i !== k))}><CloseIcon /></IconButton>
        </Box>
      ))}
      <Button size="small" variant="outlined" sx={{ justifySelf: 'start' }} disabled={rows.length >= (field.max ?? 40) || (options !== null && taken.size >= options.length)}
        onClick={() => onChange([...rows, { shareId: '' }].filter((r, i, all) => r.shareId || i === all.length - 1))}>Add a slate</Button>
      {(error || field.help || options?.length === 0) && (
        <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>
          {error || (options?.length === 0 ? 'This project has no slates yet. Add one, then pick it here.' : field.help)}
        </Typography>
      )}
    </Box>
  )
}

function PickerField({ field, recipeId, projectId = null, value, onChange, error, githubReady = true }) {
  const options = usePickerOptions(recipeId, field.kind, projectId)
  const byValue = new Map((options || []).map((o) => [o.value, o]))
  const picked = (Array.isArray(value) ? value : value ? [value] : []).map((v) => byValue.get(v) || { value: v, label: v })
  return (
    <Autocomplete multiple={field.multiple} options={options || []} loading={options === null} value={field.multiple ? picked : picked[0] || null}
      getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value}
      onChange={(e, next) => onChange(field.multiple ? next.map((o) => o.value) : next?.value ?? null)}
      renderInput={(params) => <TextField {...params} label={field.label} required={field.required} error={Boolean(error)}
        helperText={error || field.help || (options?.length === 0 ? emptyPickerHint(field.kind, { githubReady }) : '')} />} />
  )
}

function FilesField({ field, value, onChange, error }) {
  const [note, setNote] = useState('')
  useEffect(() => { preloadGoogle({ picker: true }) }, [])
  const files = Array.isArray(value) ? value : []
  async function choose() {
    setNote('')
    try {
      const status = await googleStatus()
      if (!status?.clientId) { setNote('Google is not set up on this server yet.'); return }
      const got = await pickFiles({ clientId: status.clientId, apiKey: status.apiKey, appId: status.appId, account: status.account || null, multiple: field.multiple })
      if (got.length) onChange(field.multiple ? [...files.filter((f) => !got.some((g) => g.id === f.id)), ...got] : [got[0]])
    } catch (e) { setNote(e?.message || 'Google did not open. Try again.') }
  }
  return (
    <Box sx={{ display: 'grid', gap: 1 }}>
      <Typography variant="body2" fontWeight={650}>{field.label}{field.required ? ' *' : ''}</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {files.map((f) => <Chip key={f.id} label={f.name || f.id} onDelete={() => onChange(files.filter((x) => x.id !== f.id))} />)}
        <Button variant="outlined" size="small" onClick={choose}>{files.length ? 'Choose more' : 'Choose from Google Drive'}</Button>
      </Box>
      {(error || note || field.help) && <Typography variant="caption" color={error || note ? 'error' : 'text.secondary'}>{error || note || field.help}</Typography>}
    </Box>
  )
}

export function CronField({ field, value, onChange, error }) {
  const preset = CRON_PRESETS.find((p) => p.cron === value)
  const [custom, setCustom] = useState(!preset && Boolean(value))
  const check = custom ? validateCron(value) : { ok: true }
  return (
    <Box sx={{ display: 'grid', gap: 1 }}>
      <TextField select label={field.label} value={custom ? 'custom' : preset?.id || ''} required={field.required}
        onChange={(e) => {
          if (e.target.value === 'custom') { setCustom(true); return }
          setCustom(false)
          onChange(CRON_PRESETS.find((p) => p.id === e.target.value)?.cron ?? null)
        }} error={Boolean(error)} helperText={!custom ? (error || field.help) : undefined}>
        {CRON_PRESETS.map((p) => <MenuItem key={p.id} value={p.id}>{p.label}</MenuItem>)}
        <MenuItem value="custom">Custom schedule…</MenuItem>
      </TextField>
      {custom && (
        <TextField label="Schedule (minute hour day month weekday)" value={value || ''} onChange={(e) => onChange(e.target.value)}
          error={!check.ok || Boolean(error)} helperText={check.error || error || 'For example 0 18 * * 1-5 is every weekday at 18:00, in your time zone.'}
          slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' } } }} />
      )}
    </Box>
  )
}

export default function ConfigForm({ schema, recipeId, projectId = null, value, onChange, errors = {}, githubReady = true, hidden = [] }) {
  // hidden: settings Slatebox keeps for this recipe (a companion's repository, folder and branch)
  const fields = configFields(schema).filter((f) => !hidden.includes(f.key))
  const set = (key, v) => onChange({ ...value, [key]: v })
  if (!fields.length) return <Typography color="text.secondary">This recipe has no settings.</Typography>
  return (
    <Box sx={{ display: 'grid', gap: 2 }} data-recipe-config="">
      {fields.map((f) => {
        const v = value?.[f.key]
        const error = errors[f.key]
        if (f.kind === 'repos' || f.kind === 'channels' || f.kind === 'linear-teams') return <PickerField key={f.key} field={f} recipeId={recipeId} value={v} onChange={(x) => set(f.key, x)} error={error} githubReady={githubReady} />
        // slates of this project a recipe built from words reads or keeps (its slatemaps slots): ids
        if (f.kind === 'slates') return <PickerField key={f.key} field={f} recipeId={recipeId} projectId={projectId} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'slatemaps') return <SlateMapsField key={f.key} field={f} recipeId={recipeId} projectId={projectId} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'files') return <FilesField key={f.key} field={f} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'cron') return <CronField key={f.key} field={f} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'switches') {
          // a group of yes/no settings, each on by its own default until set
          const group = v && typeof v === 'object' ? v : {}
          return (
            <Box key={f.key} sx={{ display: 'grid' }} data-recipe-switches={f.key}>
              <Typography variant="body2" fontWeight={650}>{f.label}</Typography>
              {f.switches.map((s) => (
                <FormControlLabel key={s.key} control={<Switch checked={switchOn(group[s.key], s.default)} onChange={(e) => set(f.key, { ...group, [s.key]: e.target.checked })} />} label={s.label} />
              ))}
              {f.help && <Typography variant="caption" color="text.secondary" component="div">{f.help}</Typography>}
            </Box>
          )
        }
        if (f.kind === 'boolean') {
          return (
            <Box key={f.key}>
              <FormControlLabel control={<Switch checked={switchOn(v, f.default)} onChange={(e) => set(f.key, e.target.checked)} />} label={f.label} />
              {f.help && <Typography variant="caption" color="text.secondary" component="div">{f.help}</Typography>}
            </Box>
          )
        }
        if (f.kind === 'select' || f.kind === 'multiselect') {
          return (
            <TextField key={f.key} select label={f.label} required={f.required} value={f.multiple ? (v || []) : (v ?? '')}
              slotProps={{ select: { multiple: f.multiple } }} error={Boolean(error)} helperText={error || f.help}
              onChange={(e) => set(f.key, e.target.value)}>
              {f.options.map((o) => <MenuItem key={o} value={o}>{f.optionLabels?.[o] || o}</MenuItem>)}
            </TextField>
          )
        }
        if (f.kind === 'list' || f.kind === 'paths') {
          return (
            <Autocomplete key={f.key} multiple freeSolo options={[]} value={Array.isArray(v) ? v : []} onChange={(e, next) => set(f.key, next.map(String))}
              renderInput={(params) => <TextField {...params} label={f.label} required={f.required} error={Boolean(error)}
                helperText={error || f.help || 'Type one and press Enter.'} />} />
          )
        }
        if (f.kind === 'number') {
          return (
            <TextField key={f.key} type="number" label={f.label} required={f.required} value={v ?? ''} error={Boolean(error)} helperText={error || f.help}
              slotProps={{ htmlInput: { min: f.min ?? undefined, max: f.max ?? undefined } }}
              onChange={(e) => set(f.key, e.target.value === '' ? undefined : Number(e.target.value))} />
          )
        }
        return (
          <TextField key={f.key} label={f.label} required={f.required} value={v ?? ''} error={Boolean(error)} helperText={error || f.help}
            multiline={(f.max ?? 0) > 200} slotProps={{ htmlInput: { maxLength: f.max ?? undefined } }}
            onChange={(e) => set(f.key, e.target.value)} />
        )
      })}
    </Box>
  )
}

ConfigForm.propTypes = {
  schema: PropTypes.object,
  recipeId: PropTypes.string.isRequired,
  projectId: PropTypes.string,
  value: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  errors: PropTypes.object,
  githubReady: PropTypes.bool,
  hidden: PropTypes.arrayOf(PropTypes.string),
}
