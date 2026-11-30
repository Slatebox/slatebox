// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Add a recipe to a project, from words:
//  1. Describe it: one box ("Describe what it should keep up to date") and six chips; Start from a
//     recipe opens the library's recipes instead (Use this recipe there adds one).
//  2. Its card (RecipeReviewCard): the four lines its spec says, each changed by clicking it or in words,
//     Connect for what is not connected yet, Try it (nothing saved or posted), then Turn on, which
//     activates it and queues the first run, which suggests (ghost notes with Keep all).
// A recipe already in the project as a draft (from the library, a copy, or a dialog closed before Turn
// on) is finished here too: Connect its integration in one click when needed, set it up (ConfigForm),
// preview the first run (still pictures, counts, nothing saved; changes outside Slatebox are separate
// opt-in rows, off by default), and Turn on.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Stepper from '@mui/material/Stepper'
import Step from '@mui/material/Step'
import StepLabel from '@mui/material/StepLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import SnapSlate from '/imports/ui/components/SnapSlate'
import { Meteor } from 'meteor/meteor'
import { openSignInWindow } from '../signin'
import { connectLinear } from '../linear'
import { connectSlack } from '../slack'
import { connectGoogle, preloadGoogle } from '../google'
import { Link } from 'react-router-dom'
import useServerAdmin from '/imports/ui/common/useServerAdmin'
import { RECIPE_CHIPS } from '/imports/api/common/recipe-templates.mjs'
import { refreshCatalog, useCatalog } from './availability'
import recipesApi from './recipesApi'
import ConfigForm, { CronField } from './ConfigForm'
import RecipePermissions from './RecipePermissions'
import RecipeReviewCard from './RecipeReviewCard'
import {
  DESCRIBE_EXAMPLE, DESCRIBE_PROMPT, INTEGRATION_WORDS, NEW_RECIPE_STEPS, addRecipeSteps, connectKind, connectWords, customManifestOf, defaultTriggers, grantsOf, instanceName, needsConnection,
  GITHUB_APP_ADMIN_LINK, githubReady, notSetUpWords, optionalTriggers, scheduleOf, validateCron, withSchedule, previewSummary, recipeErrorWords, triggerFrom, triggerKey, validateConfig, withDefaults, withoutEmptyMaps,
} from './recipesModel.mjs'

const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

// Slatebox's own one-click sign-ins (Connect, Allow on the vendor's page, done).
const SIGN_INS = { linear: connectLinear, slack: connectSlack }

export function ConnectStep({ manifest, projectId }) {
  const admin = useServerAdmin()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [google, setGoogle] = useState(null)
  const name = INTEGRATION_WORDS[manifest.integration]
  const kind = connectKind(manifest)
  // Google's window must open inside the click: get its client and load its script ahead of it.
  useEffect(() => {
    if (kind !== 'google') return undefined
    let live = true
    Meteor.callAsync('google.status', {}).then((status) => {
      if (!live) return
      setGoogle(status || { configured: false })
      if (status?.configured) preloadGoogle().catch(() => {})
    }).catch(() => live && setGoogle({ configured: false }))
    return () => { live = false }
  }, [kind])
  const failed = (error) => setNote(error?.reason || error?.message || `${name} didn't finish connecting. Try again.`)
  async function signIn() {
    setNote('')
    setBusy(true)
    try {
      const outcome = await SIGN_INS[manifest.integration]()
      if (!outcome.ok) setNote(outcome.message || `${name} didn't finish connecting. Try again.`)
      refreshCatalog()
    } catch (error) {
      failed(error)
    } finally {
      setBusy(false)
    }
  }
  function signInGoogle() {
    setNote('')
    setBusy(true)
    connectGoogle(google.clientId).then(() => refreshCatalog()).catch(failed).finally(() => setBusy(false))
  }
  const button = (onClick, disabled = false) => (
    <Button variant="contained" disableElevation data-recipe-connect={manifest.integration} onClick={onClick} disabled={busy || disabled}>{busy ? 'Connecting…' : `Connect ${name}`}</Button>
  )
  if (kind === 'sign-in' || kind === 'google') {
    const notSetUp = kind === 'google' && google && !google.configured
    return (
      <Box sx={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
        <Typography>{connectWords(manifest)}</Typography>
        {notSetUp
          ? <Typography color="text.secondary">{name} is not set up on this server yet. An admin adds its Google client to the server settings.</Typography>
          : button(kind === 'google' ? signInGoogle : signIn, kind === 'google' && !google)}
        {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
      </Box>
    )
  }
  async function connect() {
    setNote('')
    const win = openSignInWindow()
    if (!win) { setNote('Your browser blocked the window. Allow pop-ups for Slatebox, then try again.'); return }
    let url = manifest.connectUrl
    // GitHub: the Slatebox GitHub App's install screen, which comes back to this project.
    if (manifest.integration === 'github') url = (await recipesApi.githubInstallations(projectId ? { projectId } : {}).catch(() => null))?.installUrl || url
    win.location.href = url
    // Watch for the connection while the window is open: once the catalog says connected, the
    // window has done its job (GitHub sent it back to Slatebox), so close it and move on.
    let ticks = 0
    const timer = setInterval(async () => {
      ticks += 1
      if (win.closed || ticks > 600) { clearInterval(timer); refreshCatalog(); return }
      if (ticks % 3) return
      const got = await refreshCatalog()
      // a built-in names its own catalog entry; a recipe built from words, only the integration it needs
      if (got?.answer?.recipes?.some((r) => r.connected && (r.id === manifest.id || (manifest.integration && r.integration === manifest.integration)))) { clearInterval(timer); try { win.close() } catch {} }
    }, 1000)
  }
  const label = manifest.integration === 'github' ? 'Install Slatebox on GitHub' : `Connect ${name}`
  return (
    <Box sx={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
      <Typography>{connectWords(manifest)}</Typography>
      {manifest.connectUrl
        ? <Button variant="contained" disableElevation data-recipe-connect={manifest.integration} onClick={connect}>{label}</Button>
        : (
          <Box sx={{ display: 'grid', gap: 1, justifyItems: 'start' }} data-recipe-not-set-up={manifest.integration}>
            <Typography color="text.secondary">{notSetUpWords(manifest.integration, { admin: admin === true })}</Typography>
            {/* A server admin goes straight to the card that sets it up (GitHub: one click makes the server's own App). */}
            {admin === true && manifest.integration === 'github' && (
              <Button component={Link} to={GITHUB_APP_ADMIN_LINK} variant="contained" disableElevation data-recipe-setup-github="">Set up the GitHub App</Button>
            )}
          </Box>
        )}
      {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
    </Box>
  )
}

export default function AddRecipeDialog({ open, projectId, draft = null, words: initialWords = '', autoDraft = false, onClose, onDone }) {
  const { recipes } = useCatalog()
  const [manifest, setManifest] = useState(null)
  const [step, setStep] = useState('describe')
  const [words, setWords] = useState('')
  const [made, setMade] = useState(null)
  const [config, setConfig] = useState({})
  const [name, setName] = useState('')
  const [triggers, setTriggers] = useState([])
  const [errors, setErrors] = useState({})
  const [instance, setInstance] = useState(null)
  const [grants, setGrants] = useState([])
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // a recipe built from words is on: its card stays open for Save to library, then Done
  const [turnedOn, setTurnedOn] = useState(false)

  // A draft's manifest as the catalog has it now (connected changes after Connect); a recipe built
  // from words reads its own (its spec, and the settings its slots make, from recipes.get).
  const current = manifest ? recipes.find((r) => r.id === manifest.id) || manifest : null

  useEffect(() => {
    if (!open) return
    setError(''); setBusy(false); setPreview(null); setErrors({}); setMade(null); setTurnedOn(false)
    if (draft) {
      // a draft from the library or a copy starts with nothing set: the form shows (and saves) the recipe's defaults
      const builtIn = draft.recipeId === 'custom' ? null : recipes.find((r) => r.id === draft.recipeId)
      setConfig(withDefaults(builtIn?.configSchema, draft.config || {})); setName(draft.name || ''); setTriggers(draft.triggers || []); setInstance(draft)
      if (draft.recipeId === 'custom') {
        setManifest(null)
        recipesApi.get({ instanceId: draft._id }).then((got) => {
          setManifest(customManifestOf(got.recipe))
          if (got.recipe?.config) setConfig(got.recipe.config)
        }, (e) => setError(recipeErrorWords(e)))
      } else setManifest(recipes.find((r) => r.id === draft.recipeId) || null)
      setStep('configure')
    } else {
      setManifest(null); setInstance(null); setStep('describe'); setGrants([]); setWords(initialWords || '')
      // words from a link (/recipes/new?words=…): drafted at once, so the card is the first thing shown
      if (autoDraft && String(initialWords || '').trim()) describe(initialWords)
    }
  }, [open, draft?._id, recipes.length]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (draft && step === 'configure' && current && needsConnection(current) && current.integration) setStep('connect') }, [current?.connected]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step === 'connect' && current && !needsConnection(current)) setStep('configure') }, [step, current?.connected]) // eslint-disable-line react-hooks/exhaustive-deps

  async function describe(text = words) {
    const asked = String(text || '').trim()
    if (!asked) return
    setBusy(true); setError('')
    try {
      setMade(await recipesApi.draft({ words: asked, projectId }))
      setStep('review')
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy(false) }
  }

  const optional = current ? optionalTriggers(current) : []
  const on = (key) => triggers.some((t) => triggerKey(t) === key)
  function toggleTrigger(t, checked) {
    setTriggers((had) => (checked
      ? [...had.filter((x) => triggerKey(x) !== triggerKey(t)), triggerFrom(t, tz())]
      : had.filter((x) => triggerKey(x) !== triggerKey(t))))
  }

  async function toPreview() {
    const sent = withoutEmptyMaps(config)
    const check = validateConfig(current.configSchema, sent)
    setErrors(check.errors)
    if (!check.ok) return
    const schedule = scheduleOf(triggers)
    if (schedule && !validateCron(schedule.cron).ok) { setError(validateCron(schedule.cron).error); return }
    setBusy(true); setError('')
    try {
      const custom = instance?.recipeId === 'custom'
      const withManual = custom || triggers.some((t) => t.kind === 'manual') ? triggers : [...triggers, { kind: 'manual' }]
      await recipesApi.update({ instanceId: instance._id, config: sent, ...(!custom && { triggers: withManual.length ? withManual : defaultTriggers(current, tz()) }), name: name.trim() || instanceName(current, sent) })
      const made = instance
      setStep('preview')
      setPreview(null)
      const [shown, got] = await Promise.all([recipesApi.preview({ instanceId: made._id }), recipesApi.get({ instanceId: made._id })])
      setPreview(shown)
      setGrants(grantsOf(got))
    } catch (e) {
      setError(recipeErrorWords(e))
      if (e?.details?.errors) setErrors(e.details.errors)
    } finally { setBusy(false) }
  }

  async function turnOn() {
    setBusy(true); setError('')
    try { await recipesApi.activate({ instanceId: instance._id }); onDone(instance) } catch (e) { setError(recipeErrorWords(e)); setBusy(false) }
  }

  const steps = draft ? addRecipeSteps(current) : NEW_RECIPE_STEPS
  const active = Math.max(0, steps.findIndex((s) => s.id === step))
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="md" aria-labelledby="add-recipe-title">
      <DialogTitle id="add-recipe-title">{draft ? (current?.label || draft.name) : 'New recipe'}</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
        <Stepper activeStep={active} alternativeLabel>{steps.map((s) => <Step key={s.id}><StepLabel>{s.label}</StepLabel></Step>)}</Stepper>
        {step === 'describe' && (
          <Box sx={{ display: 'grid', gap: 1.5 }} data-recipe-describe="">
            <TextField autoFocus multiline minRows={3} label={DESCRIBE_PROMPT} placeholder={DESCRIBE_EXAMPLE} value={words} onChange={(e) => setWords(e.target.value)} disabled={busy}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) describe() }} slotProps={{ htmlInput: { maxLength: 2000 } }}
              helperText="Say when it runs, what it reads, what it keeps and where it posts. Its agent drafts the recipe; you check it before anything runs." />
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {RECIPE_CHIPS.map((c) => <Chip key={c.label} label={c.label} variant="outlined" disabled={busy} onClick={() => { setWords(c.words); describe(c.words) }} data-recipe-chip={c.label} />)}
            </Box>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <Typography variant="body2" color="text.secondary">Or</Typography>
              <Button component={Link} to="/library?kind=recipe" onClick={onClose} size="small">Start from a recipe</Button>
            </Box>
            {busy && <Typography sx={{ display: 'flex', gap: 1, alignItems: 'center' }} color="text.secondary"><CircularProgress size={18} /> Drafting the recipe…</Typography>}
          </Box>
        )}
        {step === 'review' && made && (
          <RecipeReviewCard draft={made} projectId={projectId} onDraft={setMade} Connect={ConnectStep} onTurnedOn={() => setTurnedOn(true)} onDone={(recipe) => onDone({ _id: recipe.instanceId, ...recipe })} />
        )}
        {step === 'connect' && current && <ConnectStep manifest={current} projectId={projectId} />}
        {step === 'configure' && current && (
          <Box sx={{ display: 'grid', gap: 2 }}>
            <TextField label="Name" value={name} placeholder={instanceName(current, config)} onChange={(e) => setName(e.target.value)} helperText="Shown on the project page and in the run history." />
            <ConfigForm schema={current.configSchema} recipeId={current.id} projectId={projectId} value={config} onChange={setConfig} errors={errors} githubReady={githubReady(current)} />
            {optional.length > 0 && instance?.recipeId !== 'custom' && (
              <Box sx={{ display: 'grid' }}>
                <Typography fontWeight={650}>When it runs</Typography>
                {optional.map((t) => (
                  <Box key={t.key} sx={{ display: 'grid', gap: 1 }}>
                    <FormControlLabel control={<Switch checked={on(t.key)} onChange={(e) => toggleTrigger(t, e.target.checked)} />} label={t.kind === 'schedule' ? 'On a schedule' : t.label} />
                    {/* the schedule is this recipe's own: any time, in your time zone, at most every 15 minutes */}
                    {t.kind === 'schedule' && on(t.key) && (
                      <Box sx={{ pl: 6, maxWidth: 420 }} data-recipe-schedule="">
                        <CronField field={{ label: 'When', required: true, help: `In your time zone (${tz()}).` }} value={scheduleOf(triggers)?.cron || t.cron}
                          onChange={(cron) => setTriggers((had) => withSchedule(had, cron, tz()))} />
                      </Box>
                    )}
                  </Box>
                ))}
                <Typography variant="caption" color="text.secondary">Run now always works. Webhooks that run it are added after it is on.</Typography>
              </Box>
            )}
          </Box>
        )}
        {step === 'configure' && !current && <CircularProgress size={20} aria-label="Finding this recipe" />}
        {step === 'preview' && (
          <Box sx={{ display: 'grid', gap: 2 }} data-recipe-preview="">
            {!preview && busy && <Typography sx={{ display: 'flex', gap: 1, alignItems: 'center' }} color="text.secondary"><CircularProgress size={18} /> Working out the first run. Nothing is saved yet…</Typography>}
            {preview && (
              <>
                <Typography>{previewSummary(preview)}</Typography>
                {preview.partial && <Typography variant="body2" color="text.secondary">Part of it was left out to stay within its budget: {preview.partial}.</Typography>}
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                  {(preview.slates || []).map((s) => (
                    <Box key={`${s.role}:${s.name}`} sx={{ display: 'grid', gap: 0.5 }}>
                      <Box role="img" aria-label={s.name} sx={{ height: 170, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                        <Box inert="" sx={{ width: '100%', height: '100%' }}><SnapSlate slate={s.slate} allowDrag={false} allowZoom={false} /></Box>
                      </Box>
                      <Typography fontWeight={650} noWrap>{s.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[s.counts?.notes && `${s.counts.notes} notes`, s.counts?.connectors && `${s.counts.connectors} connectors`, s.counts?.cards && `${s.counts.cards} cards`].filter(Boolean).join(' · ') || 'Empty for now'}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                {(preview.wouldWrite || []).map((w) => <Typography key={`${w.kind}:${w.target}`} variant="body2">Would post: “{w.text}”</Typography>)}
                <Typography variant="body2" color="text.secondary">
                  The first run suggests its notes on each slate: keep them all or one by one. After you keep a first run you can let it apply updates by itself.
                </Typography>
                {instance && current && <RecipePermissions instanceId={instance._id} manifest={current} config={config} grants={grants} disabled={busy}
                  onChanged={async () => setGrants(grantsOf(await recipesApi.get({ instanceId: instance._id })))} />}
              </>
            )}
          </Box>
        )}
        {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      </DialogContent>
      <DialogActions>
        {step === 'review' && !turnedOn && <Button onClick={() => setStep('describe')} disabled={busy} sx={{ mr: 'auto' }}>Back</Button>}
        {step === 'preview' && <Button onClick={() => setStep('configure')} disabled={busy} sx={{ mr: 'auto' }}>Back</Button>}
        {!turnedOn && <Button onClick={onClose} disabled={busy}>{instance ? 'Finish later' : 'Cancel'}</Button>}
        {step === 'describe' && <Button variant="contained" disableElevation onClick={() => describe()} disabled={busy || !words.trim()} data-recipe-build="">Build it</Button>}
        {step === 'configure' && current && <Button variant="contained" disableElevation onClick={toPreview} disabled={busy}>Preview the first run</Button>}
        {step === 'preview' && <Button variant="contained" disableElevation onClick={turnOn} disabled={busy || !preview}>Turn on</Button>}
      </DialogActions>
    </Dialog>
  )
}

AddRecipeDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  projectId: PropTypes.string.isRequired,
  draft: PropTypes.object,
  words: PropTypes.string,
  autoDraft: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired,
}
