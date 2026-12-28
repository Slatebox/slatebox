import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import ExpandMore from '@mui/icons-material/ExpandMore'
import CONSTANTS from '../../../api/common/constants'
import { callForTeam } from '../../common/page-team'
import { AI_SETTINGS_EVENT } from '../../../api/common/voice-client.mjs'
import { AccountActions, AccountPanel, AccountSection, FinePrint, SPACE } from '../../common/AccountLayout'
import { showChoosers } from './agent-status.mjs'
import ModelsInUse, { LIST } from './ModelsInUse'
import VendorLinks from '../VendorLinks'
import { modelKeyLinks } from '../../../api/common/vendor-links.mjs'
import { plainInputAttrs, secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

// The model each feature uses: the person's own connections (a provider with their key, or any
// OpenAI-compatible endpoint), their team's, and otherwise this server's model, which an
// administrator sets in Admin › AI control. Own connections work on Slatebox Cloud and self-hosted
// alike (own-keys.mjs): on Cloud (settings.hosted) they are an option, free to use, that spends no
// Slatebox credits, at a public https address; on a self-hosted server they, or the administrator's
// keys, turn agent features on. The server checks every address and never shows a key again. The same actions serve exec, MCP and the CLI (ai.get, ai.update, ai.check).
const TYPES = [
  { value: 'openai-compatible', label: 'Other (OpenAI-compatible): any host, or a model on your computer or network', hostedLabel: 'Other (OpenAI-compatible): any public https host' },
  { value: 'meta', label: 'Meta (Muse)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'deepinfra', label: 'DeepInfra' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'mistral', label: 'Mistral' },
  { value: 'groq', label: 'Groq' },
  { value: 'together', label: 'Together AI' },
  { value: 'fireworks', label: 'Fireworks AI' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'xai', label: 'xAI (Grok)' },
]
const BLANK = { name: '', type: 'openai-compatible', baseUrl: '', model: '', apiKey: '', clearKey: false, tools: null, vision: null, images: false }

const reason = (err, fallback) => err?.reason || err?.message || fallback

function ConnectionDialog({ open, level, initial, onClose, onSaved, hosted }) {
  const [form, setForm] = useState(BLANK)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const theme = useTheme()
  const phone = !useMediaQuery(theme.breakpoints.up('sm'))
  useEffect(() => {
    if (!open) return
    setForm(initial ? { ...BLANK, ...initial, apiKey: '', tools: initial.capabilities?.tools ?? null, vision: initial.capabilities?.vision ?? null, images: initial.capabilities?.images === true } : BLANK)
    setResult(null)
    setError('')
  }, [open])
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const connection = () => {
    const capabilities = {}
    if (form.tools !== null) capabilities.tools = form.tools
    if (form.vision !== null) capabilities.vision = form.vision
    if (form.images) capabilities.images = true
    return {
      name: form.name.trim(), type: form.type,
      ...(form.type === 'openai-compatible' && { baseUrl: form.baseUrl.trim() }),
      ...(form.model.trim() && { model: form.model.trim() }),
      // an empty key removes the saved one; leaving the field empty keeps it
      ...(form.clearKey ? { apiKey: '' } : form.apiKey ? { apiKey: form.apiKey } : {}),
      capabilities,
    }
  }
  const test = async () => {
    setBusy(true); setError(''); setResult(null)
    try {
      setResult(await callForTeam(CONSTANTS.methods.ai.check, { level, connection: connection() }))
    } catch (err) {
      setError(reason(err, 'The connection could not be tested.'))
    } finally { setBusy(false) }
  }
  const save = async () => {
    setBusy(true); setError('')
    try {
      await onSaved(connection())
    } catch (err) {
      setError(reason(err, 'The connection was not saved.'))
    } finally { setBusy(false) }
  }
  const tri = (key, label) => (
    <TextField select size="small" label={label} value={form[key] === null ? 'unknown' : String(form[key])} sx={{ minWidth: 170, mr: 1, mt: 1 }}
      onChange={(e) => setForm({ ...form, [key]: e.target.value === 'unknown' ? null : e.target.value === 'true' })}>
      <MenuItem value="unknown">Not sure (try it)</MenuItem>
      <MenuItem value="true">Yes</MenuItem>
      <MenuItem value="false">No</MenuItem>
    </TextField>
  )
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={phone}>
      <DialogTitle>{initial ? `Edit ${initial.name}` : 'Connect a model'}</DialogTitle>
      <DialogContent>
        <TextField fullWidth margin="dense" label="Name" helperText="Lowercase letters, digits and dashes, for example desk-model" value={form.name} disabled={Boolean(initial)} onChange={set('name')}
          slotProps={{ htmlInput: plainInputAttrs('model connection') }} />
        <TextField select fullWidth margin="dense" label="Type" value={form.type} onChange={set('type')}>
          {TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{(hosted && t.hostedLabel) || t.label}</MenuItem>)}
        </TextField>
        {form.type === 'openai-compatible' && (
          <TextField fullWidth margin="dense" label="Address" placeholder={hosted ? 'https://llm.example.com/v1' : 'http://host.docker.internal:11434/v1'}
            helperText={hosted ? 'A public https address.' : 'The address up to /v1. In the Slatebox container, a model on this computer is at host.docker.internal, not localhost.'}
            value={form.baseUrl} onChange={set('baseUrl')} slotProps={{ htmlInput: plainInputAttrs('model address') }} />
        )}
        <TextField fullWidth margin="dense" label="Model" helperText={form.type === 'deepinfra' ? 'Leave empty to follow each feature\'s default model.' : 'The model name the endpoint serves. Test connection lists them where it can.'}
          value={form.model} onChange={set('model')} slotProps={{ htmlInput: plainInputAttrs('model') }} />
        <TextField fullWidth margin="dense" type="password" label={initial?.hasKey ? 'Key (leave empty to keep the saved one)' : form.type === 'openai-compatible' ? 'Key (if your endpoint needs one)' : 'Key'}
          value={form.apiKey} disabled={form.clearKey} onChange={set('apiKey')} slotProps={{ htmlInput: secretInputAttrs('model key') }} />
        <VendorLinks links={modelKeyLinks(form.type)} vendor={form.type} />
        {initial?.hasKey && (
          <FormControlLabel control={<Checkbox checked={form.clearKey} onChange={set('clearKey')} />} label="Remove the saved key" />
        )}
        <Box sx={{ mt: 1 }}>
          <Typography variant="body2">What this model can do, where you know it:</Typography>
          {tri('tools', 'Calls tools')}
          {tri('vision', 'Reads images')}
          <FormControlLabel sx={{ mt: 1 }} control={<Checkbox checked={form.images} onChange={set('images')} />} label="Makes images" />
        </Box>
        {result && (
          <Alert severity={result.ok ? (result.tools === 'yes' ? 'success' : 'info') : 'warning'} sx={{ mt: 2 }}>
            {result.message}
            {result.models?.length ? (
              <Box sx={{ mt: 1 }}>
                Models: {result.models.slice(0, 30).map((m) => (
                  <Button key={m} size="small" onClick={() => setForm({ ...form, model: m })}>{m}</Button>
                ))}
              </Box>
            ) : null}
          </Alert>
        )}
        {error && <Alert severity="warning" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button disabled={busy} onClick={test}>Test connection</Button>
        <Button disabled={busy} variant="contained" onClick={save}>Save</Button>
      </DialogActions>
    </Dialog>
  )
}

function choicesFor(settings, level) {
  // '' follows the next level (your team's choice, then this server's model): "Automatic"
  const out = [{ value: '', label: 'Automatic' }, { value: 'builtin', label: settings.hosted ? 'Slatebox\'s model' : 'This server\'s model' }]
  const add = (scope, list, prefix) => (list || []).forEach((c) => out.push({ value: `${scope}:${c.name}`, label: `${prefix}${c.name}${c.model ? ` (${c.model})` : ''}` }))
  if (level === 'me') add('me', settings.mine?.connections, 'Mine: ')
  add('team', settings.team?.connections, 'Team: ')
  return out
}

// The parts of a feature that can be chosen on their own (the server's surface catalogue: the
// router, board and canvas conversations, the Slatebox agent, ...). Unset, each follows the one it
// belongs to. Parts not in this build are left out.
const partsOf = (settings) => (settings.surfaces || []).filter((s) => s.inBuild && s.follows && s.follows !== 'default')

const GRID = 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))'

// Exported for Team settings › Agents & AI, which shows the team level on its own inside a card
// that has its own heading, so there the title is left out. hideIfEmpty leaves the whole level out
// for someone who cannot change it and has nothing in it (a member of a team with no key).
export function Level({ settings, level, title = null, holder, editable, onChange, children = null, intro = null, hideIfEmpty = false }) {
  const parts = partsOf(settings)
  const use = holder?.use || {}
  const connections = holder?.connections || []
  const canEdit = Boolean(editable) || level === 'me'
  const [advanced, setAdvanced] = useState(() => [...settings.features.map((f) => f.id), ...parts.map((s) => s.id)].some((key) => use[key]))
  const [showParts, setShowParts] = useState(() => parts.some((s) => holder?.use?.[s.id]))
  const [dialog, setDialog] = useState(null) // { initial } | null
  const [error, setError] = useState('')
  const [checks, setChecks] = useState({})
  const update = async (input) => {
    setError('')
    try {
      onChange(await callForTeam(CONSTANTS.methods.ai.update, { level, ...input }))
      // an open conversation asks again whether voice is set up (useVoiceAvailable)
      window.dispatchEvent(new Event(AI_SETTINGS_EVENT))
    } catch (err) {
      setError(reason(err, 'The change was not saved.'))
      throw err
    }
  }
  const check = async (name) => {
    setChecks((now) => ({ ...now, [name]: { message: 'Testing…' } }))
    try {
      const result = await callForTeam(CONSTANTS.methods.ai.check, { level, name })
      setChecks((now) => ({ ...now, [name]: result }))
    } catch (err) {
      setChecks((now) => ({ ...now, [name]: { ok: false, message: reason(err, 'The connection could not be tested.') } }))
    }
  }
  const choices = choicesFor(settings, level)
  const anyUse = Object.values(use).some(Boolean)
  if (hideIfEmpty && !canEdit && connections.length === 0 && !anyUse) return null
  const choose = (key) => (e) => update({ use: { [key]: e.target.value || null } }).catch(() => {})
  const select = (key, label, optionLabel = (o) => o.label) => (
    // the label stays above the field and an unset choice reads "Automatic" instead of an empty box
    <TextField key={key} select size="small" fullWidth label={label} value={use[key] || ''} onChange={choose(key)}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
      {choices.map((o, i) => <MenuItem key={o.value} value={o.value}>{optionLabel(o, i)}</MenuItem>)}
    </TextField>
  )
  const connect = () => setDialog({ initial: null })
  return (
    <AccountSection title={title} data-ai-level={level}>
      {intro}
      {connections.length === 0 && (canEdit ? (
        <Box data-ai-empty="" sx={{ border: 1, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 2, py: SPACE.block, px: SPACE.group, display: 'flex', flexDirection: 'column', alignItems: { xs: 'stretch', sm: 'center' }, textAlign: { xs: 'left', sm: 'center' }, gap: SPACE.hair }}>
          <Typography sx={{ fontWeight: 600 }}>No keys connected</Typography>
          <FinePrint>
            {level === 'team' ? 'Connect one here and every member of the team can use it.' : 'Features use the models above until you connect one.'}
          </FinePrint>
          <Box sx={{ pt: SPACE.text }}>
            <Button variant={level === 'me' ? 'contained' : 'outlined'} disableElevation onClick={connect} data-ai-connect="" sx={{ width: { xs: '100%', sm: 'auto' } }}>Connect a model</Button>
          </Box>
        </Box>
      ) : (
        <FinePrint>No team key is connected. A team admin can connect one.</FinePrint>
      ))}
      {connections.length > 0 && (
        <Box sx={LIST}>
          {connections.map((c) => (
            <Box key={c.name} data-ai-connection={c.name} sx={{ py: 1.25, px: SPACE.group }}>
              <Box sx={{ display: 'flex', alignItems: 'center', columnGap: SPACE.text, rowGap: SPACE.hair, flexWrap: 'wrap' }}>
                <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{c.name}</Typography>
                  <FinePrint sx={{ overflowWrap: 'anywhere' }}>
                    {[c.model, c.host, c.hasKey && 'Key saved', c.source === 'file' && 'From settings file'].filter(Boolean).join(' · ') || 'No model named'}
                  </FinePrint>
                </Box>
                {canEdit && c.source !== 'file' && (
                  <Box sx={{ display: 'flex', gap: SPACE.hair, flexWrap: 'wrap' }}>
                    <Button size="small" aria-label={`Test ${c.name}`} onClick={() => check(c.name)}>Test</Button>
                    {!c.legacy && <Button size="small" aria-label={`Edit ${c.name}`} onClick={() => setDialog({ initial: c })}>Edit</Button>}
                    <Button size="small" aria-label={`Remove ${c.name}`} onClick={() => update({ remove: [c.name] }).catch(() => {})}>Remove</Button>
                  </Box>
                )}
              </Box>
              {c.lastError && <Typography variant="body2" color="warning.main" sx={{ mt: SPACE.hair }}>{c.lastError}</Typography>}
              {checks[c.name] && <Typography variant="body2" role="status" sx={{ mt: SPACE.hair }} color={checks[c.name].ok ? 'success.main' : 'text.secondary'}>{checks[c.name].message}</Typography>}
            </Box>
          ))}
        </Box>
      )}
      {canEdit && connections.length > 0 && (
        <AccountActions>
          <Button variant="outlined" onClick={connect} data-ai-connect="">Connect another model</Button>
        </AccountActions>
      )}
      {canEdit && showChoosers(choices.length, use) && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: SPACE.text, pt: SPACE.tight }}>
          <Box sx={{ maxWidth: { sm: 360 } }}>{select('default', 'Use for every feature')}</Box>
          <Box>
            <Button size="small" aria-expanded={advanced} data-ai-advanced="" onClick={() => setAdvanced(!advanced)}
              endIcon={<ExpandMore sx={{ transform: advanced ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />}>
              {advanced ? 'Hide per-feature choices' : 'Advanced: choose per feature'}
            </Button>
          </Box>
          {advanced && (
            <>
              <Box sx={{ display: 'grid', gridTemplateColumns: GRID, gap: SPACE.group }}>
                {settings.features.map((f) => select(f.id, f.title))}
              </Box>
              {parts.length > 0 && (
                <Box>
                  <Button size="small" aria-expanded={showParts} onClick={() => setShowParts(!showParts)}>
                    {showParts ? 'Hide parts' : 'Choose for parts of a feature'}
                  </Button>
                </Box>
              )}
              {showParts && (
                <Box sx={{ display: 'grid', gridTemplateColumns: GRID, gap: SPACE.group }}>
                  {parts.map((part) => select(part.id, part.title, (o, i) => (i === 0 ? `Follows ${part.followsTitle}` : o.label)))}
                </Box>
              )}
            </>
          )}
        </Box>
      )}
      {error && <Alert severity="warning">{error}</Alert>}
      {children}
      <ConnectionDialog open={Boolean(dialog)} level={level} initial={dialog?.initial || null} hosted={settings.hosted}
        onClose={() => setDialog(null)}
        onSaved={async (connection) => { await update({ connections: [connection] }); setDialog(null) }} />
    </AccountSection>
  )
}

export default function AISettings() {
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    Meteor.callAsync(CONSTANTS.methods.ai.get).then(setSettings).catch((err) => setError(reason(err, 'Your model settings could not be read.')))
  }, [])
  if (error) return <Alert severity="warning">{error}</Alert>
  if (!settings) return null
  const switchOwn = async (on) => {
    try {
      setSettings(await callForTeam(CONSTANTS.methods.ai.update, { level: 'server', ownProviders: on ? 'on' : 'off' }))
      window.dispatchEvent(new Event(AI_SETTINGS_EVENT))
    } catch (err) {
      setError(reason(err, 'The change was not saved.'))
    }
  }
  // no invitation where own connections cannot be added: turned off, or a guest
  const noOwn = settings.ownProviders
    ? <Alert severity="info">Sign in to use your own connections.</Alert>
    : <Alert severity="info">This server uses the models its administrator set up. Your own connections are turned off.</Alert>
  return (
    <AccountPanel>
      <AccountSection title="Models in use">
        <FinePrint sx={{ mt: -SPACE.hair }}>{settings.hosted ? 'Each agent feature and the model that answers it.' : 'Each agent feature and the model that answers it on this server.'}</FinePrint>
        <ModelsInUse settings={settings} />
      </AccountSection>
      {settings.mine ? (
        <Level settings={settings} level="me" title="Use your own key" holder={settings.mine} editable onChange={setSettings}
          intro={(
            <FinePrint>
              {settings.hosted
                ? 'Use your own key if you like: it is optional and free to use, and requests on it spend no Slatebox credits. Connect any provider, or an OpenAI-compatible endpoint at a public https address.'
                : 'Agent features run on the models this server\'s administrator set up, or on your own: connect a provider with your key, or any OpenAI-compatible endpoint (Ollama, llama.cpp, vLLM, LM Studio).'}
            </FinePrint>
          )} />
      ) : noOwn}
      {settings.team && <Level settings={settings} level="team" title="Your team's own key" holder={settings.team} editable={settings.team.editable} onChange={setSettings} hideIfEmpty />}
      {settings.server.editable && (
        <AccountSection title="Server models">
          <Typography variant="body2">
            Providers, keys and the model for each feature are set in <Link href={settings.server.adminPage || '/admin/ai'}>AI control</Link>.
          </Typography>
          <FormControlLabel
            control={<Switch checked={settings.ownProviders} disabled={settings.server.ownProvidersLocked} onChange={(e) => switchOwn(e.target.checked)} />}
            label={settings.server.ownProvidersLocked ? 'People may use their own AI and call keys (turned off in the settings file)' : 'People may use their own AI and call keys'} />
        </AccountSection>
      )}
    </AccountPanel>
  )
}
