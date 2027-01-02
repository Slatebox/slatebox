// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The settings form a recipe's configSchema makes (recipesModel.mjs configFields): text, numbers,
// yes/no, choices, and the pickers: the GitHub repos the Slatebox app is installed on, the Slack
// channels the person is in (recipes.pickerOptions), Google files (the Google Picker), schedules
// (presets, or a custom five-part schedule) and a sync map (slates of the project, each with the
// file it is kept as).
import React, { useEffect, useRef, useState } from 'react'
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
import { fileIdsOf, keptFiles } from '../../common/recipes/install-plan.mjs'
import { followSignIn, openSignInWindow } from '../signin'
import { disconnectedWords } from '../../common/recipes/infra-providers.mjs'
import { CRON_PRESETS, configFields, emptyPickerHint, selectValue, switchOn, validateCron } from './recipesModel.mjs'
import { patchRow, pickedPlaces, placeLabel, rowFor, toggleRow } from './infraPicks.mjs'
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

// A list typed by hand (links, paths, names). What stands in the field counts as it is typed, not only after Enter:
// somebody who pastes one link and presses Continue has given that link.
function ListField({ field, value, onChange, error }) {
  const [typing, setTyping] = useState('')
  const [held, setHeld] = useState(null) // what is being typed, as it stands at the end of the list already
  const all = Array.isArray(value) ? value : []
  const chips = held !== null && all[all.length - 1] === held ? all.slice(0, -1) : all
  const type = (text) => {
    const said = text.trim()
    const counts = Boolean(said) && !chips.includes(said)
    setTyping(text)
    setHeld(counts ? said : null)
    onChange(counts ? [...chips, said] : chips)
  }
  const settle = (next) => { setTyping(''); setHeld(null); onChange(next) }
  return (
    <Autocomplete multiple freeSolo options={[]} value={chips} inputValue={typing}
      // (it also asks to empty the field whenever its value is a new list, as it is on every key: only a person's own typing and Clear count)
      onInputChange={(e, text, reason) => { if (reason === 'input') type(text); else if (reason === 'clear') settle([]) }}
      onChange={(e, next) => settle([...new Set(next.map((x) => String(x).trim()).filter(Boolean))])}
      renderInput={(params) => <TextField {...params} inputProps={{ ...params.inputProps, ...plainInputAttrs(`recipe ${field.key}`) }} label={field.label} required={field.required} error={Boolean(error)}
        helperText={error || field.help || 'Press Enter to add another.'} />} />
  )
}

// The clouds Living architecture: infrastructure reads (its live setting): each one with Connect (a sign-in
// on the cloud's own page through Integrations; Google Cloud and Azure in the sign-in window, then the
// projects or subscriptions to draw; a read-only key pasted once and never shown again; AWS's one-click
// stack, then the account number; a cluster's one-line reporter install), a switch to read it,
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
    .then((a) => (Array.isArray(a?.options) ? a.options : []), () => [])
    .then((list) => { setOptions(list); return list })
  // a cloud that connects on Integrations opens beside this page, so nothing chosen here is lost: coming back asks again
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [recipeId]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = Array.isArray(value) ? value : []
  // the rows as they are now: a sign-in takes minutes, and other clouds may be changed meanwhile
  const latest = useRef(rows)
  latest.current = rows
  const rowOf = (id) => rowFor(rows, id)
  const optionOf = (id, list = options) => (list || []).find((o) => o.value === id) || { value: id }
  // the list just loaded, where there is one: what there is to pick is only known once connected
  const toggle = (id, on, list) => onChange(toggleRow(latest.current, optionOf(id, list), on))
  const setRegions = (id, regions) => onChange(patchRow(rows, id, { regions }))
  const setPlaces = (o, places) => onChange(patchRow(rows, o.value, { [o.pick.key]: places.map((p) => p.id) }))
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
  // Google Cloud and Azure: called inside the click, so the browser lets the window open. Closing it, or
  // saying no there, leaves everything as it was.
  const connectSignIn = (o) => {
    const win = openSignInWindow()
    tell(o.value, null)
    return attempt(o, async () => {
      try {
        const directory = `${typed(o.value).directory || ''}`.trim()
        const started = await Meteor.callAsync('recipes.clouds.connect', { provider: o.value, ...(directory && { directory }) })
        const outcome = await followSignIn(win, started).promise
        if (!outcome.ok) return tell(o.value, outcome.message)
      } finally {
        try { if (win && !win.closed) win.close() } catch {}
      }
      const list = await load()
      if (optionOf(o.value, list).connected) toggle(o.value, true, list)
      return undefined
    })
  }
  // AWS's page opens in the click too: a window opened after the server answers is one browsers block.
  const startAws = (o) => {
    const win = window.open('about:blank', '_blank')
    return attempt(o, async () => {
      try {
        const out = await Meteor.callAsync('recipes.clouds.connect', { provider: o.value, step: 'start' })
        if (out?.connected) {
          try { win?.close() } catch {}
          await load()
          return
        }
        setLinks({ ...links, [o.value]: out?.link || null })
        if (win && out?.link) {
          win.opener = null
          win.location.replace(out.link)
        }
        tell(o.value, 'Create the stack on the AWS page, then type the account number here.')
      } catch (e) {
        try { win?.close() } catch {}
        throw e
      }
    })
  }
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
    const out = await Meteor.callAsync('recipes.clouds.disconnect', { provider: o.value })
    toggle(o.value, false)
    tell(o.value, disconnectedWords(o.label, out))
    await load()
  })
  const keyFields = (o) => (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
      {(o.fields || []).map((f) => (
        <TextField key={f.key} size="small" type={f.secret ? 'password' : 'text'} label={f.label} value={typed(o.value)[f.key] || ''}
          onChange={(e) => setTyped(o.value, f.key, e.target.value)}
          slotProps={{ htmlInput: { spellCheck: false, maxLength: 200, ...(f.secret ? secretInputAttrs(`${o.value} ${f.key}`) : plainInputAttrs(`${o.value} ${f.key}`)) } }} />
      ))}
    </Box>
  )
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }} data-recipe-infra-providers="">
      <Typography variant="body2" fontWeight={650}>{field.label}</Typography>
      {field.help && <Typography variant="caption" color="text.secondary">{field.help}</Typography>}
      {options === null && <Typography variant="caption" color="text.secondary">Loading the clouds…</Typography>}
      {(options || []).map((o) => {
        const row = rowOf(o.value)
        const open = o.available !== false && !o.connected
        return (
          <Box key={o.value} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 0.75, p: 1.25, border: 1, borderColor: 'divider', borderRadius: 1 }} data-infra-provider={o.value}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <FormControlLabel sx={{ mr: 'auto' }} control={<Switch checked={Boolean(row)} disabled={!o.connected} onChange={(e) => toggle(o.value, e.target.checked)} />} label={o.label} />
              {/* what it is and what one can do about it stay side by side, also where the name takes the line */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                {o.connected && <Chip size="small" color="success" variant="outlined" label="Connected" />}
                {!o.connected && o.waiting && <Chip size="small" variant="outlined" label={o.via === 'role' ? 'Waiting for its stack' : 'Waiting for its first snapshot'} />}
                {open && o.via === 'mcp' && <Button size="small" variant="contained" href={o.connectUrl} target="_blank" rel="noopener" data-infra-connect={o.value}>Connect</Button>}
                {o.connected && o.via === 'oauth' && <Button size="small" disabled={busy === o.value} onClick={() => forget(o)} data-infra-disconnect={o.value}>Disconnect</Button>}
                {o.connected && ['key', 'role'].includes(o.via) && <Button size="small" disabled={busy === o.value} onClick={() => forget(o)}>{o.via === 'role' ? 'Forget the role' : 'Forget the key'}</Button>}
              </Box>
            </Box>
            {o.summary && <Typography variant="caption" color="text.secondary">{o.summary}</Typography>}
            {o.available === false && <Typography variant="caption" color="text.secondary" data-infra-setup={o.value}>{o.setupNote}</Typography>}
            {open && o.via === 'key' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) auto' }, gap: 1, alignItems: 'start', justifyItems: { xs: 'start', sm: 'stretch' }, '& > div': { width: 1 } }}>
                {keyFields(o)}
                <Button variant="contained" disabled={busy === o.value || !filled(o)} onClick={() => connectKey(o)} data-infra-connect={o.value}>Connect</Button>
              </Box>
            )}
            {open && o.via === 'key' && o.keyHint && <Typography variant="caption" color="text.secondary">{o.keyHint}</Typography>}
            {open && o.via === 'oauth' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: o.value === 'azure' ? { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) auto' } : 'auto', justifyContent: o.value === 'azure' ? 'stretch' : 'start', gap: 1, alignItems: 'start' }}>
                {o.value === 'azure' && (
                  <TextField size="small" label="Directory ID (optional)" value={typed(o.value).directory || ''} onChange={(e) => setTyped(o.value, 'directory', e.target.value)}
                    helperText="Only for a subscription in another directory." slotProps={{ htmlInput: { spellCheck: false, maxLength: 60, ...plainInputAttrs('azure directory') } }} />
                )}
                <Button variant="contained" disabled={busy === o.value} onClick={() => connectSignIn(o)} data-infra-connect={o.value}>{o.again ? 'Sign in again' : `Connect ${o.label}`}</Button>
              </Box>
            )}
            {open && o.again && <Typography variant="caption" color="text.secondary">{`Your ${o.label} sign-in ended. Sign in again to keep reading it.`}</Typography>}
            {o.connected && o.note && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="caption" color="text.secondary" sx={{ flex: '1 1 220px' }} data-infra-note={o.value}>{o.note}</Typography>
                {o.retry && <Button size="small" disabled={busy === o.value} onClick={() => attempt(o, load)} data-infra-retry={o.value}>Try again</Button>}
              </Box>
            )}
            {row && o.connected && o.pick && (o.places?.length > 0 || row[o.pick.key]?.length > 0) && (
              <Autocomplete multiple size="small" sx={{ mt: 0.75 }} options={o.places || []} value={pickedPlaces(row, o)} getOptionLabel={placeLabel} getOptionKey={(p) => p.id}
                isOptionEqualToValue={(a, b) => a.id === b.id} getOptionDisabled={() => (row[o.pick.key]?.length || 0) >= 50} onChange={(e, next) => setPlaces(o, next)} data-infra-places={o.value}
                renderInput={(params) => <TextField {...params} inputProps={{ ...params.inputProps, ...plainInputAttrs(`${o.value} ${o.pick.many}`) }} label={`${o.pick.many[0].toUpperCase()}${o.pick.many.slice(1)} to draw`}
                  helperText={row[o.pick.key]?.length ? 'Slatebox reads these and no others.' : `Pick at least one ${o.pick.one}. Slatebox reads only what you pick.`} />} />
            )}
            {o.connected && o.more && <Typography variant="caption" color="text.secondary">{`Showing the first ${o.places.length} ${o.pick.many}.`}</Typography>}
            {o.connected && o.left?.length > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }} data-infra-left={o.value}>
                <Typography variant="caption" color="text.secondary" sx={{ flex: '1 1 220px' }}>{`Not read, because their boxes were left unticked at Google: ${o.left.join(', ')}.`}</Typography>
                <Button size="small" disabled={busy === o.value} onClick={() => connectSignIn(o)}>Sign in again</Button>
              </Box>
            )}
            {open && o.via === 'role' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
                {links[o.value] || o.link
                  ? <Typography variant="caption"><a href={links[o.value] || o.link} target="_blank" rel="noopener noreferrer" data-infra-link={o.value}>Open the AWS page that creates the stack</a></Typography>
                  : <Box><Button variant="contained" disabled={busy === o.value} onClick={() => startAws(o)} data-infra-connect={o.value}>{`Connect ${o.label}`}</Button></Box>}
                {(links[o.value] || o.waiting) && (
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) auto' }, gap: 1, alignItems: 'start', justifyItems: { xs: 'start', sm: 'stretch' }, '& > div': { width: 1 } }}>
                    {keyFields(o)}
                    <Button variant="contained" disabled={busy === o.value || !filled(o)} onClick={() => finishAws(o)} data-infra-finish={o.value}>Check</Button>
                  </Box>
                )}
              </Box>
            )}
            {o.available !== false && o.via === 'agent' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
                {(o.clusters || []).map((c) => <Typography key={c.id} variant="caption">{`${c.name}: ${c.state === 'active' ? 'sending snapshots' : 'waiting for its first snapshot'}`}</Typography>)}
                <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
                  <TextField size="small" label="Cluster name" value={typed(o.value).name || ''} onChange={(e) => setTyped(o.value, 'name', e.target.value)} slotProps={{ htmlInput: { maxLength: 80, ...plainInputAttrs('cluster label') } }} />
                  <Button variant="contained" disabled={busy === o.value || !`${typed(o.value).name || ''}`.trim()} onClick={() => connectCluster(o)} data-infra-connect={o.value}>Connect a cluster</Button>
                </Box>
                {installs[o.value] && <TextField size="small" multiline value={installs[o.value]} slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }} data-infra-install={o.value} />}
              </Box>
            )}
            {open && !o.again && (o.steps || []).length > 0 && o.via !== 'mcp' && (
              <Box component="ol" sx={{ m: 0, pl: 2.5 }}>{o.steps.map((step) => <Typography key={step} component="li" variant="caption">{step}</Typography>)}</Box>
            )}
            {open && (o.keyLinks || []).map((l) => <Typography key={l.href} variant="caption"><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></Typography>)}
            {row && o.regions?.length > 0 && (
              <Autocomplete multiple size="small" sx={{ mt: 0.75 }} options={o.regions} value={row.regions || []} onChange={(e, next) => setRegions(o.value, next)}
                renderInput={(params) => <TextField {...params} inputProps={{ ...params.inputProps, ...plainInputAttrs(`${o.value} regions`) }} label="Regions" helperText={o.value === 'aws' ? 'us-east-1 when none is picked.' : 'All of them when none is picked.'} />} />
            )}
            {o.never && open && <Typography variant="caption" color="text.secondary">{o.never}</Typography>}
            {said[o.value] && <Typography variant="caption" color="text.secondary">{said[o.value]}</Typography>}
          </Box>
        )
      })}
      <Typography variant="caption" color={error ? 'error' : 'text.secondary'}>{error || 'Read-only: Slatebox lists and describes what runs there and never changes anything.'}</Typography>
    </Box>
  )
}

// Which slates of the project are kept as which files: a slate picker and a file name per row.
function SlateMapsField({ field, recipeId, projectId, value, onChange, error }) {
  const options = usePickerOptions(recipeId, 'slates', projectId)
  const rows = Array.isArray(value) ? value : []
  const byValue = new Map((options || []).map((o) => [o.value, o]))
  const taken = new Set(rows.map((r) => r.shareId))
  const setRow = (k, next) => onChange(rows.map((r, i) => (i === k ? Object.fromEntries(Object.entries({ ...r, ...next }).filter(([, v]) => v !== '' && v !== null && v !== undefined)) : r)))
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }} data-recipe-slate-maps="">
      <Typography variant="body2" fontWeight={650}>{field.label}{field.required ? ' *' : ''}</Typography>
      {rows.map((row, k) => (
        <Box key={row.shareId || k} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto', gap: 1, alignItems: 'start' }}>
          <Autocomplete options={(options || []).filter((o) => o.value === row.shareId || !taken.has(o.value))} loading={options === null}
            value={row.shareId ? byValue.get(row.shareId) || { value: row.shareId, label: row.shareId } : null}
            getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value}
            onChange={(e, next) => setRow(k, { shareId: next?.value ?? '' })}
            renderInput={(params) => <TextField {...params} inputProps={{ ...params.inputProps, ...plainInputAttrs('recipe slate') }} label="Slate" size="small" />} />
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
  // a repository the GitHub App cannot read now: listed with how to fix it, never picked (a pick made before says so)
  const unreadable = picked.find((o) => o.unreadable) || (options || []).find((o) => o.unreadable)
  const hint = picked.some((o) => o.unreadable) ? unreadable.hint : unreadable ? 'A repository marked "can\'t read it" needs the Slatebox GitHub App to have access to it on GitHub.' : ''
  return (
    <Autocomplete multiple={field.multiple} options={options || []} loading={options === null} value={field.multiple ? picked : picked[0] || null}
      getOptionLabel={(o) => o.label || o.value} isOptionEqualToValue={(a, b) => a.value === b.value} getOptionDisabled={(o) => Boolean(o.unreadable)}
      onChange={(e, next) => onChange(field.multiple ? next.map((o) => o.value) : next?.value ?? null)}
      renderInput={(params) => <TextField {...params} inputProps={{ ...params.inputProps, ...plainInputAttrs(`recipe ${field.key}`) }} label={field.label} required={field.required} error={Boolean(error) || picked.some((o) => o.unreadable)}
        helperText={error || hint || field.help || (options?.length === 0 ? emptyPickerHint(field.kind, { githubReady }) : '')} data-picker-unreadable={unreadable ? '' : undefined} />} />
  )
}

// The names of files picked since the page opened (the server names them after that: fileNames).
const pickedNames = new Map()

/** Files picked in Google's own window: the setting keeps what the recipe asks for (their ids), the page shows their names. */
function FilesField({ field, value, onChange, error, names = null }) {
  const [note, setNote] = useState('')
  useEffect(() => { preloadGoogle({ picker: true }) }, [])
  const ids = fileIdsOf(value)
  const files = [value ?? []].flat()
  const keep = (next) => onChange(keptFiles(field.schemaOf, next))
  const nameOf = (id) => pickedNames.get(id) || names?.[id] || files.find((f) => f?.id === id)?.name || 'A file in Google Drive'
  async function choose() {
    setNote('')
    try {
      const status = await googleStatus()
      if (!status?.clientId) { setNote('Google is not set up on this server yet.'); return }
      const got = await pickFiles({ clientId: status.clientId, apiKey: status.apiKey, appId: status.appId, account: status.account || null, multiple: field.multiple })
      for (const f of got) pickedNames.set(f.id, f.name)
      if (got.length) keep(field.multiple ? [...files, ...got] : got)
    } catch (e) { setNote(e?.message || 'Google did not open. Try again.') }
  }
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
      <Typography variant="body2" fontWeight={650}>{field.label}{field.required ? ' *' : ''}</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {ids.map((id) => <Chip key={id} label={nameOf(id)} onDelete={() => keep(files.filter((f) => (f?.id ?? f) !== id))} data-recipe-file={id} />)}
        <Button variant="outlined" size="small" onClick={choose}>{!ids.length ? 'Choose from Google Drive' : field.multiple ? 'Choose more' : 'Choose another'}</Button>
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
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1 }}>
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

export default function ConfigForm({ schema, recipeId, projectId = null, value, onChange, errors = {}, githubReady = true, hidden = [], fileNames = null }) {
  // hidden: settings Slatebox keeps for this recipe (a companion's repository, folder and branch); keepInRepo
  // is never shown: it became Sync to GitHub (RepoSyncSettings.jsx), migrated to instance.repoSync
  const fields = configFields(schema).filter((f) => !hidden.includes(f.key)).filter((f) => !RETIRED_SETTINGS.includes(f.key))
  const set = (key, v) => onChange({ ...value, [key]: v })
  if (!fields.length) return <Typography color="text.secondary">This recipe has no settings.</Typography>
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }} data-recipe-config="">
      {fields.map((f) => {
        const v = value?.[f.key]
        const error = errors[f.key]
        if (f.kind === 'repos' || f.kind === 'channels' || f.kind === 'linear-teams') return <PickerField key={f.key} field={f} recipeId={recipeId} value={v} onChange={(x) => set(f.key, x)} error={error} githubReady={githubReady} />
        // slates of this project a recipe built from words reads or keeps (its slatemaps slots): ids
        if (f.kind === 'slates') return <PickerField key={f.key} field={f} recipeId={recipeId} projectId={projectId} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'slatemaps') return <SlateMapsField key={f.key} field={f} recipeId={recipeId} projectId={projectId} value={v} onChange={(x) => set(f.key, x)} error={error} />
        if (f.kind === 'files') return <FilesField key={f.key} field={f} value={v} onChange={(x) => set(f.key, x)} error={error} names={fileNames} />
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
            <Box key={f.key} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }} data-recipe-switches={f.key}>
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
            <TextField key={f.key} select label={f.label} required={f.required} value={selectValue(f, v)}
              slotProps={{ select: { multiple: f.multiple } }} error={Boolean(error)} helperText={error || f.help}
              onChange={(e) => set(f.key, e.target.value)}>
              {f.options.map((o) => <MenuItem key={o} value={o}>{f.optionLabels?.[o] || o}</MenuItem>)}
            </TextField>
          )
        }
        if (f.kind === 'list' || f.kind === 'paths') {
          return <ListField key={f.key} field={f} value={v} onChange={(x) => set(f.key, x)} error={error} />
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
  )
}
