// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Use this recipe (slot library.useRecipe, on a library item): which of your projects it keeps (the
// last one you used, or a new one), then it is added there as a draft (library.fork) that waits for
// your own picks (its slots, ConfigForm) and connections (Connect, one click each). Try it previews the
// first run (nothing saved or posted), Turn on activates it; its first run only suggests. Nothing of
// its author's comes along: never their picks, permissions, webhooks or secrets. A recipe that runs
// from a webhook gets its own signed address on Turn on, shown once with copy-ready snippets.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { Link } from 'react-router-dom'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import SnapSlate from '/imports/ui/components/SnapSlate'
import { useCatalog } from './availability'
import recipesApi from './recipesApi'
import ConfigForm from './ConfigForm'
import { ConnectStep } from './AddRecipeDialog'
import { previewSummary, recipeErrorWords, validateConfig, withoutEmptyMaps } from './recipesModel.mjs'

const LAST_PROJECT = 'slatebox.recipes.lastProject'
const NEW = '__new__'

/** The copy-ready ways to post to a recipe's webhook: curl, n8n, Zapier and Make (each signs with the secret). */
export function hookSnippets(url, secret) {
  const sign = 'Slatebox-Signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>" with the secret>'
  return [
    { id: 'curl', label: 'curl', text: `BODY='{"data":{"format":"board","board":{"component":"incident-review","lanes":[{"key":"open","label":"Open"}],"cards":[{"key":"alert-1","label":"Disk full on db-1","lane":"open"}]}}}'\nT=$(date +%s)\nSIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac '${secret}' | cut -d' ' -f2)\ncurl -X POST '${url}' -H 'Content-Type: application/json' -H "Slatebox-Signature: t=$T,v1=$SIG" -d "$BODY"` },
    { id: 'n8n', label: 'n8n', text: `HTTP Request node: POST ${url}, JSON body { "data": { ... } }. Add a Crypto node before it (HMAC, SHA256, secret ${secret}) over "<timestamp>.<body>" and send the header ${sign}.` },
    { id: 'zapier', label: 'Zapier', text: `Webhooks by Zapier, Custom Request: POST ${url}, data { "data": { ... } }. Sign it in a Code by Zapier step with the secret ${secret} and send the header ${sign}.` },
    { id: 'make', label: 'Make', text: `HTTP module, Make a request: POST ${url}, body { "data": { ... } }. Sign it with the secret ${secret} (sha256 HMAC of "<timestamp>.<body>") and send the header ${sign}.` },
  ]
}

export default function InstallRecipeSheet({ item, onClose }) {
  const { recipes: catalog } = useCatalog()
  const [projects, setProjects] = useState(null)
  const [projectId, setProjectId] = useState('')
  const [newName, setNewName] = useState('')
  const [also, setAlso] = useState(false)
  const [added, setAdded] = useState(null)
  const [recipe, setRecipe] = useState(null)
  const [config, setConfig] = useState({})
  const [errors, setErrors] = useState({})
  const [preview, setPreview] = useState(null)
  const [hook, setHook] = useState(null)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    Meteor.callAsync('projects.list', {}).then((out) => {
      const mine = (out?.projects || []).filter((p) => ['editor', 'manager', 'owner'].includes(p.role))
      setProjects(mine)
      let last = null
      try { last = window.localStorage.getItem(LAST_PROJECT) } catch { last = null }
      setProjectId(mine.find((p) => p.projectId === last)?.projectId || mine[0]?.projectId || NEW)
    }, () => { setProjects([]); setProjectId(NEW) })
  }, [])

  // Back from a Connect window: check again which integrations are connected now.
  useEffect(() => {
    if (!added?.missing?.length) return undefined
    const again = () => recipesApi.catalog().then((cat) => {
      const connected = new Set((cat?.recipes || []).filter((r) => r.connected && r.integration).map((r) => r.integration))
      setAdded((had) => ({ ...had, missing: (had.missing || []).filter((m) => !connected.has(m.integration)) }))
    }).catch(() => {})
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [added?.missing?.length])

  // The settings a recipe built from words makes come with it; a built-in's are its catalog manifest's.
  const manifest = recipe && (recipe.configSchema ? { id: 'custom', configSchema: recipe.configSchema } : catalog.find((r) => r.id === recipe.recipeId))
  const schema = manifest?.configSchema || null

  async function add() {
    setBusy('add'); setError('')
    try {
      let target = projectId
      if (target === NEW) target = (await Meteor.callAsync('projects.create', { name: (newName.trim() || item.title).slice(0, 80) }))?.projectId
      if (!target) throw new Error('That project could not be made. Try again.')
      try { window.localStorage.setItem(LAST_PROJECT, target) } catch { /* private mode */ }
      const made = await Meteor.callAsync('library.fork', { itemId: item.id, projectId: target })
      if (also && item.also?.id) await Meteor.callAsync('library.fork', { itemId: `builtin-recipe-${item.also.id}`, projectId: target }).catch(() => null)
      setAdded({ ...made, projectId: target })
      const got = await recipesApi.get({ instanceId: made.instanceId })
      setRecipe(got.recipe)
      setConfig(got.recipe?.config || {})
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }
  async function saveConfig() {
    const sent = withoutEmptyMaps(config)
    const check = validateConfig(schema, sent)
    setErrors(check.errors)
    if (!check.ok) return false
    await recipesApi.update({ instanceId: added.instanceId, config: sent })
    return true
  }
  async function tryIt() {
    setBusy('try'); setError(''); setPreview(null)
    try { if (await saveConfig()) setPreview(await recipesApi.preview({ instanceId: added.instanceId })) } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }
  async function turnOn() {
    setBusy('on'); setError('')
    try {
      if (!(await saveConfig())) return
      await recipesApi.activate({ instanceId: added.instanceId })
      // A recipe that runs from a webhook gets its own signed address: shown once.
      if (item.recipeHook || recipe?.triggers?.some((t) => t.kind === 'inbound')) setHook(await recipesApi.hooks.add({ instanceId: added.instanceId, direction: 'inbound' }))
      setOn(true)
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }

  const url = hook ? `${String(Meteor.absoluteUrl()).replace(/\/$/, '')}${hook.url || hook.hook?.url || ''}` : ''
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="md" aria-labelledby="install-recipe-title">
      <DialogTitle id="install-recipe-title">Use “{item.title}”</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2 }} data-recipe-install="">
        {!added && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            {projects === null
              ? <CircularProgress size={20} aria-label="Finding your projects" />
              : (
                <TextField select label="Project it keeps up to date" value={projectId} onChange={(e) => setProjectId(e.target.value)} helperText="It runs for you there. People in the project see what it keeps.">
                  {projects.map((p) => <MenuItem key={p.projectId} value={p.projectId}>{p.name}</MenuItem>)}
                  <MenuItem value={NEW}>New project</MenuItem>
                </TextField>
              )}
            {projectId === NEW && <TextField label="Name of the new project" value={newName} placeholder={item.title} onChange={(e) => setNewName(e.target.value)} />}
            {item.also?.id && <FormControlLabel control={<Checkbox checked={also} onChange={(e) => setAlso(e.target.checked)} />} label={item.also.label} />}
            {item.pairsWith && <Typography variant="body2" color="text.secondary">{item.pairsWith}.</Typography>}
            <Typography variant="body2" color="text.secondary">You pick and connect your own. Nothing of its author’s comes along, and its first run only suggests.</Typography>
          </Box>
        )}
        {added && !on && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            {(added.missing || []).map((m) => <ConnectStep key={m.integration} manifest={{ id: `connect-${m.integration}`, integration: m.integration, connectUrl: m.connectUrl || null, label: item.title, connected: false }} projectId={added.projectId} />)}
            {schema ? <ConfigForm schema={schema} recipeId={recipe.recipeId} projectId={added.projectId} value={config} onChange={setConfig} errors={errors} /> : <CircularProgress size={20} aria-label="Finding its settings" />}
            {busy === 'try' && <Typography sx={{ display: 'flex', gap: 1, alignItems: 'center' }} color="text.secondary"><CircularProgress size={18} /> Trying it once. Nothing is saved or posted…</Typography>}
            {preview && (
              <Box sx={{ display: 'grid', gap: 1 }}>
                <Typography>{previewSummary(preview)}</Typography>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                  {(preview.slates || []).map((s) => (
                    <Box key={`${s.role}:${s.key}`} role="img" aria-label={s.name} sx={{ height: 160, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                      <Box inert="" sx={{ width: '100%', height: '100%' }}><SnapSlate slate={s.slate} allowDrag={false} allowZoom={false} /></Box>
                    </Box>
                  ))}
                </Box>
                {(preview.wouldWrite || []).map((w) => <Typography key={`${w.kind}:${w.target}`} variant="body2">Would post: “{w.text}”</Typography>)}
              </Box>
            )}
          </Box>
        )}
        {on && (
          <Box sx={{ display: 'grid', gap: 1.5 }} data-recipe-installed="">
            <Typography role="status">It is on in your project. Its first run suggests what it keeps: keep them all, then you can let it apply updates on its own.</Typography>
            {hook?.secret && (
              <Box sx={{ display: 'grid', gap: 1 }} data-recipe-hook="">
                <Typography fontWeight={650}>Its webhook (the secret is shown once)</Typography>
                <TextField label="Address" value={url} slotProps={{ htmlInput: { readOnly: true } }} />
                <TextField label="Secret" value={hook.secret} slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }} />
                {hookSnippets(url, hook.secret).map((s) => <TextField key={s.id} label={s.label} value={s.text} multiline minRows={2} slotProps={{ htmlInput: { readOnly: true, spellCheck: false, style: { fontFamily: 'monospace', fontSize: 12 } } }} />)}
              </Box>
            )}
            <Button component={Link} to={`/projects/${added.projectId}?tab=recipes`} onClick={onClose} sx={{ justifySelf: 'start' }}>Open the project</Button>
          </Box>
        )}
        {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={Boolean(busy)}>{on ? 'Done' : added ? 'Finish later' : 'Cancel'}</Button>
        {!added && <Button variant="contained" disableElevation onClick={add} disabled={Boolean(busy) || !projectId}>{busy === 'add' ? 'Adding…' : 'Add to project'}</Button>}
        {added && !on && <Button variant="outlined" onClick={tryIt} disabled={Boolean(busy) || !schema || (added.missing || []).length > 0}>Try it</Button>}
        {added && !on && <Button variant="contained" disableElevation onClick={turnOn} disabled={Boolean(busy) || !schema || (added.missing || []).length > 0}>Turn on</Button>}
      </DialogActions>
    </Dialog>
  )
}

InstallRecipeSheet.propTypes = {
  item: PropTypes.shape({ id: PropTypes.string.isRequired, title: PropTypes.string, also: PropTypes.object, pairsWith: PropTypes.string, recipeHook: PropTypes.bool, version: PropTypes.object }).isRequired,
  version: PropTypes.object,
  onClose: PropTypes.func.isRequired,
}
