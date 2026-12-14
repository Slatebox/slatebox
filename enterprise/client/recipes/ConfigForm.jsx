// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The settings form a recipe's configSchema makes (recipesModel.mjs configFields): text, numbers,
// yes/no, choices, and the pickers: the GitHub repos the Slatebox app is installed on, the Slack
// channels the person is in (recipes.pickerOptions), Google files (the Google Picker), schedules
// (presets, or a custom five-part schedule) and a sync map (slates of the project, each with the
// file it is kept as).
import React, { useEffect, useState } from 'react'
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
import { CRON_PRESETS, configFields, emptyPickerHint, selectValue, switchOn, validateCron } from './recipesModel.mjs'
import { plainInputAttrs, secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

// Settings a recipe's schema still names that live elsewhere now (kept until the next major so old configs validate).
export const RETIRED_SETTINGS = Object.freeze(['keepInRepo'])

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

// The clouds Living architecture: infrastructure reads (its live setting): each one with Connect (a sign-in
// on the cloud's own page through Integrations; a read-only key pasted once and never shown again; AWS's
// one-click stack, then the account number; a cluster's one-line reporter install), a switch to read it,
// and the regions to read. A cloud whose setup is not finished here is listed, switched off, saying so.
// The rows' wording and steps come from the server (recipes.pickerOptions infra-providers: the provider
// registry's cards), so nothing about a cloud is written twice.
function InfraProvidersField({ field, recipeId, value, onChange, error }) {
  const [options, setOptions] = useState(null)
  const [keys, setKeys] = useState({})
  const [busy, setBusy] = useState(null)
  const [said, setSaid] = useState({})
  const [links, setLinks] = useState({})
  const [installs, setInstalls] = useState({})
  const load = () => Meteor.callAsync('recipes.pickerOptions', { recipeId, picker: 'infra-providers' })
    .then((a) => setOptions(Array.isArray(a?.options) ? a.options : []), () => setOptions([]))
  useEffect(() => { load() }, [recipeId])
  const rows = Array.isArray(value) ? value : []
  const rowOf = (id) => rows.find((r) => r.provider === id) || null
  const toggle = (id, on) => onChange(on ? [...rows.filter((r) => r.provider !== id), { provider: id }] : rows.filter((r) => r.provider !== id))
  const setRegions = (id, regions) => onChange(rows.map((r) => (r.provider === id ? (regions.length ? { ...r, regions } : { provider: id }) : r)))
  const typed = (id) => keys[id] || {}
  const setTyped = (id, key, text) => setKeys({ ...keys, [id]: { ...typed(id), [key]: text } })
  const filled = (o) => (o.fields || []).every((f) => `${typed(o.value)[f.key] || ''}`.trim())
  const tell = (id, text) => setSaid((before) => ({ ...before, [id]: text }))
  async function attempt(o, fn) {
    setBusy(o.value)
    try {
      await fn()
    } catch (e) {
      tell(o.value, e?.reason || e?.message || 'That did not work. Try again.')
    } finally {
      setBusy(null)
    }
  }
  const connectKey = (o) => attempt(o, async () => {
    await Meteor.callAsync('recipes.clouds.connect', { provider: o.value, ...typed(o.value) })
    setKeys({ ...keys, [o.value]: {} })
    tell(o.value, 'Connected. It is kept sealed and is not shown again.')
    if (!rowOf(o.value)) toggle(o.value, true)
    await load()
  })
  const startAws = (o) => attempt(o, async () => {
    const out = await Meteor.callAsync('recipes.clouds.connect', { provider: o.value, step: 'start' })
    setLinks({ ...links, [o.value]: out?.link || null })
    if (out?.link) window.open(out.link, '_blank', 'noopener,noreferrer')
    tell(o.value, 'Create the stack on the AWS page, then type the account number here.')
  })
  const finishAws = (o) => attempt(o, async () => {
    await Meteor.callAsync('recipes.clouds.connect', { provider: o.value, step: 'finish', accountId: typed(o.value).accountId || '' })
    setKeys({ ...keys, [o.value]: {} })
    tell(o.value, 'Connected. Slatebox took the read-only role once to check it.')
    if (!rowOf(o.value)) toggle(o.value, true)
    await load()
  })
  const connectCluster = (o) => attempt(o, async () => {
    const out = await Meteor.callAsync('infra.kubernetes.connect', { name: `${typed(o.value).name || ''}`.trim() })
    setInstalls({ ...installs, [o.value]: out?.install?.command || null })
    setKeys({ ...keys, [o.value]: {} })
    tell(o.value, 'Run this once in the cluster. It works for 30 minutes and is not shown again.')
    if (!rowOf(o.value)) toggle(o.value, true)
    await load()
  })
  const forget = (o) => attempt(o, async () => {
    await Meteor.callAsync('recipes.clouds.disconnect', { provider: o.value })
    toggle(o.value, false)
    await load()
  })
  const keyFields = (o) => (
    <Box sx={{ display: 'grid', gap: 1 }}>
      {(o.fields || []).map((f) => (
        <TextField key={f.key} size="small" type={f.secret ? 'password' : 'text'} label={f.label} value={typed(o.value)[f.key] || ''}
          onChange={(e) => setTyped(o.value, f.key, e.target.value)}
          slotProps={{ htmlInput: { spellCheck: false, maxLength: 200, ...(f.secret ? secretInputAttrs(`${o.value} ${f.key}`) : plainInputAttrs(`${o.value} ${f.key}`)) } }} />
      ))}
    </Box>
  )
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-infra-providers="">
      <Typography variant="body2" sx={{
        fontWeight: 650
      }}>{field.label}</Typography>
      {field.help && <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>{field.help}</Typography>}
      {options === null && <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>Loading the clouds…</Typography>}
      {(options || []).map((o) => {
        const row = rowOf(o.value)
        const open = o.available !== false && !o.connected
        return (
          <Box key={o.value} sx={{ display: 'grid', gap: 0.75, p: 1.25, border: 1, borderColor: 'divider', borderRadius: 1 }} data-infra-provider={o.value}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <FormControlLabel sx={{ mr: 'auto' }} control={<Switch checked={Boolean(row)} disabled={!o.connected} onChange={(e) => toggle(o.value, e.target.checked)} />} label={o.label} />
              {o.connected && <Chip size="small" color="success" variant="outlined" label="Connected" />}
              {!o.connected && o.waiting && <Chip size="small" variant="outlined" label="Waiting for its first snapshot" />}
              {open && o.via === 'mcp' && <Button size="small" variant="contained" href={o.connectUrl} data-infra-connect={o.value}>Connect</Button>}
              {o.connected && ['key', 'role'].includes(o.via) && <Button size="small" disabled={busy === o.value} onClick={() => forget(o)}>{o.via === 'role' ? 'Forget the role' : 'Forget the key'}</Button>}
            </Box>
            {o.summary && <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>{o.summary}</Typography>}
            {o.available === false && <Typography variant="caption" data-infra-setup={o.value} sx={{
              color: "text.secondary"
            }}>{o.setupNote}</Typography>}
            {open && o.via === 'key' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
                {keyFields(o)}
                <Button variant="contained" disabled={busy === o.value || !filled(o)} onClick={() => connectKey(o)} data-infra-connect={o.value}>Connect</Button>
              </Box>
            )}
            {open && o.via === 'key' && o.keyHint && <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>{o.keyHint}</Typography>}
            {open && o.via === 'role' && (
              <Box sx={{ display: 'grid', gap: 1 }}>
                <Box><Button size="small" variant="contained" disabled={busy === o.value} onClick={() => startAws(o)} data-infra-connect={o.value}>{`Connect ${o.label}`}</Button></Box>
                {(links[o.value] || o.waiting) && (
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
                    {keyFields(o)}
                    <Button variant="contained" disabled={busy === o.value || !filled(o)} onClick={() => finishAws(o)} data-infra-finish={o.value}>Check</Button>
                  </Box>
                )}
              </Box>
            )}
            {o.available !== false && o.via === 'agent' && (
              <Box sx={{ display: 'grid', gap: 1 }}>
                {(o.clusters || []).map((c) => <Typography key={c.id} variant="caption">{`${c.name}: ${c.state === 'active' ? 'sending snapshots' : 'waiting for its first snapshot'}`}</Typography>)}
                <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
                  <TextField size="small" label="Cluster name" value={typed(o.value).name || ''} onChange={(e) => setTyped(o.value, 'name', e.target.value)} slotProps={{ htmlInput: { maxLength: 80, ...plainInputAttrs('cluster label') } }} />
                  <Button variant="contained" disabled={busy === o.value || !`${typed(o.value).name || ''}`.trim()} onClick={() => connectCluster(o)} data-infra-connect={o.value}>Connect a cluster</Button>
                </Box>
                {installs[o.value] && <TextField size="small" multiline value={installs[o.value]} slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }} data-infra-install={o.value} />}
              </Box>
            )}
            {open && (o.steps || []).length > 0 && o.via !== 'mcp' && (
              <Box component="ol" sx={{ m: 0, pl: 2.5 }}>{o.steps.map((step) => <Typography key={step} component="li" variant="caption">{step}</Typography>)}</Box>
            )}
            {open && (o.keyLinks || []).map((l) => <Typography key={l.href} variant="caption"><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></Typography>)}
            {row && o.regions?.length > 0 && (
              <Autocomplete multiple size="small" options={o.regions} value={row.regions || []} onChange={(e, next) => setRegions(o.value, next)}
                renderInput={(params) => <TextField {...params} label="Regions" helperText={o.value === 'aws' ? 'us-east-1 when none is picked.' : 'All of them when none is picked.'} slotProps={{
                  ...params.slotProps,
                  htmlInput: { ...params.slotProps.htmlInput, ...plainInputAttrs(`${o.value} regions`) }
                }} />} />
            )}
            {o.never && open && <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>{o.never}</Typography>}
            {said[o.value] && <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>{said[o.value]}</Typography>}
          </Box>
        );
      })}
      <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>{error || 'Read-only: Slatebox lists and describes what runs there and never changes anything.'}</Typography>
    </Box>
  );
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
      <Typography variant="body2" sx={{
        fontWeight: 650
      }}>{field.label}{field.required ? ' *' : ''}</Typography>
      {rows.map((row, k) => (
        <Box key={row.shareId || k} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
          <Autocomplete options={(options || []).filter((o) => o.value === row.shareId || !taken.has(o.value))} loading={options === null}
            value={row.shareId ? byValue.get(row.shareId) || { value: row.shareId, label: row.shareId } : null}
            getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value}
            onChange={(e, next) => setRow(k, { shareId: next?.value ?? '' })}
            renderInput={(params) => <TextField {...params} label="Slate" size="small" slotProps={{
              ...params.slotProps,
              htmlInput: { ...params.slotProps.htmlInput, ...plainInputAttrs('recipe slate') }
            }} />} />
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
  );
}

function PickerField({ field, recipeId, projectId = null, value, onChange, error, githubReady = true }) {
  const options = usePickerOptions(recipeId, field.kind, projectId)
  const byValue = new Map((options || []).map((o) => [o.value, o]))
  const picked = (Array.isArray(value) ? value : value ? [value] : []).map((v) => byValue.get(v) || { value: v, label: v })
  // a repository the GitHub App cannot read now: listed with how to fix it, never picked (a pick made before says so)
  const unreadable = picked.find((o) => o.unreadable) || (options || []).find((o) => o.unreadable)
  const hint = picked.some((o) => o.unreadable) ? unreadable.hint : unreadable ? 'A repository marked "can\'t read it" needs the Slatebox GitHub App to have access to it on GitHub.' : ''
  return (
    <Autocomplete multiple={field.multiple} options={options || []} loading={options === null} value={field.multiple ? picked : picked[0] || null}
      getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value} getOptionDisabled={(o) => Boolean(o.unreadable)}
      onChange={(e, next) => onChange(field.multiple ? next.map((o) => o.value) : next?.value ?? null)}
      renderInput={(params) => <TextField {...params} label={field.label} required={field.required} error={Boolean(error) || picked.some((o) => o.unreadable)} helperText={error || hint || field.help || (options?.length === 0 ? emptyPickerHint(field.kind, { githubReady }) : '')}
        data-picker-unreadable={unreadable ? '' : undefined} slotProps={{
        ...params.slotProps,
        htmlInput: { ...params.slotProps.htmlInput, ...plainInputAttrs(`recipe ${field.key}`) }
      }} />} />
  );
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
      <Typography variant="body2" sx={{
        fontWeight: 650
      }}>{field.label}{field.required ? ' *' : ''}</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {files.map((f) => <Chip key={f.id} label={f.name || f.id} onDelete={() => onChange(files.filter((x) => x.id !== f.id))} />)}
        <Button variant="outlined" size="small" onClick={choose}>{files.length ? 'Choose more' : 'Choose from Google Drive'}</Button>
      </Box>
      {(error || note || field.help) && <Typography variant="caption" color={error || note ? 'error' : 'text.secondary'}>{error || note || field.help}</Typography>}
    </Box>
  );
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
          slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' }, ...plainInputAttrs('recipe schedule') } }} />
      )}
    </Box>
  )
}

export default function ConfigForm({ schema, recipeId, projectId = null, value, onChange, errors = {}, githubReady = true, hidden = [] }) {
  // hidden: settings Slatebox keeps for this recipe (a companion's repository, folder and branch); keepInRepo
  // is never shown: it became Sync to GitHub (RepoSyncSettings.jsx), migrated to instance.repoSync
  const fields = configFields(schema).filter((f) => !hidden.includes(f.key)).filter((f) => !RETIRED_SETTINGS.includes(f.key))
  const set = (key, v) => onChange({ ...value, [key]: v })
  if (!fields.length) return (
    <Typography sx={{
      color: "text.secondary"
    }}>This recipe has no settings.</Typography>
  );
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
        if (f.kind === 'infra-providers') return <InfraProvidersField key={f.key} field={f} recipeId={recipeId} value={v} onChange={(x) => set(f.key, x)} error={error} />
        // settings folded under one heading, shown while the switch they belong to is on
        if (f.kind === 'group') {
          const owner = f.when ? fields.find((x) => x.key === f.when) : null
          if (owner && !switchOn(value?.[f.when], owner.default)) return null
          return (
            <Box key={f.key} component="details" sx={{ '& > summary': { cursor: 'pointer', fontWeight: 650, fontSize: 14 } }} data-recipe-group={f.key}>
              <summary>{f.label}</summary>
              <Box sx={{ pt: 1.5 }}>
                <ConfigForm schema={f.schema} recipeId={recipeId} projectId={projectId} value={v && typeof v === 'object' ? v : {}} onChange={(x) => set(f.key, x)} errors={{}} githubReady={githubReady} />
              </Box>
            </Box>
          )
        }
        if (f.kind === 'switches') {
          // a group of yes/no settings, each on by its own default until set
          const group = v && typeof v === 'object' ? v : {}
          return (
            <Box key={f.key} sx={{ display: 'grid' }} data-recipe-switches={f.key}>
              <Typography variant="body2" sx={{
                fontWeight: 650
              }}>{f.label}</Typography>
              {f.switches.map((s) => (
                <FormControlLabel key={s.key} control={<Switch checked={switchOn(group[s.key], s.default)} onChange={(e) => set(f.key, { ...group, [s.key]: e.target.checked })} />} label={s.label} />
              ))}
              {f.help && <Typography variant="caption" component="div" sx={{
                color: "text.secondary"
              }}>{f.help}</Typography>}
            </Box>
          );
        }
        if (f.kind === 'boolean') {
          return (
            <Box key={f.key}>
              <FormControlLabel control={<Switch checked={switchOn(v, f.default)} onChange={(e) => set(f.key, e.target.checked)} />} label={f.label} />
              {f.help && <Typography variant="caption" component="div" sx={{
                color: "text.secondary"
              }}>{f.help}</Typography>}
            </Box>
          );
        }
        if (f.kind === 'select' || f.kind === 'multiselect') {
          return (
            <TextField key={f.key} select label={f.label} required={f.required} value={selectValue(f, v)}
              slotProps={{ select: { multiple: f.multiple } }} error={Boolean(error)} helperText={error || f.help}
              onChange={(e) => set(f.key, e.target.value)}>
              {f.options.map((o) => <MenuItem key={o} value={o}>{f.optionLabels?.[o] || o}</MenuItem>)}
            </TextField>
          )
        }
        if (f.kind === 'list' || f.kind === 'paths') {
          return (
            <Autocomplete key={f.key} multiple freeSolo options={[]} value={Array.isArray(v) ? v : []} onChange={(e, next) => set(f.key, next.map(String))}
              renderInput={(params) => <TextField {...params} label={f.label} required={f.required} error={Boolean(error)} helperText={error || f.help || 'Type one and press Enter.'}
                slotProps={{
                  ...params.slotProps,
                  htmlInput: { ...params.slotProps.htmlInput, ...plainInputAttrs(`recipe ${f.key}`) }
                }} />} />
          );
        }
        if (f.kind === 'number') {
          return (
            <TextField key={f.key} type="number" label={f.label} required={f.required} value={v ?? ''} error={Boolean(error)} helperText={error || f.help}
              slotProps={{ htmlInput: { min: f.min ?? undefined, max: f.max ?? undefined, ...plainInputAttrs(`recipe ${f.key}`) } }}
              onChange={(e) => set(f.key, e.target.value === '' ? undefined : Number(e.target.value))} />
          )
        }
        return (
          <TextField key={f.key} label={f.label} required={f.required} value={v ?? ''} error={Boolean(error)} helperText={error || f.help}
            multiline={(f.max ?? 0) > 200} slotProps={{ htmlInput: { maxLength: f.max ?? undefined, ...plainInputAttrs(`recipe ${f.key}`) } }}
            onChange={(e) => set(f.key, e.target.value)} />
        )
      })}
    </Box>
  );
}
