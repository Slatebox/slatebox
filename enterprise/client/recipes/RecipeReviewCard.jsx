// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe built from words, on its card: the four lines its spec says (When, Reads, Keeps, Posts:
// describeSpec on the server, never the model's words), each one changed by clicking it (the picks
// behind it, ConfigForm over the spec's slots) or in words ("Change it in words": recipes.draft with the
// spec). Connect buttons for what is not connected yet, then Try it (recipes.preview with the spec:
// real reads, nothing written, saved or posted), Turn on (recipes.create, then recipes.activate: its
// first run only suggests) and Save to library (Just me, My team, Everyone reviewed). The same card
// answers in Ask Slatebox (slot chat.recipeCard) and in Add a recipe.
import React, { useEffect, useMemo, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { Link } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import SnapSlate from '/imports/ui/components/SnapSlate'
import ConfigForm from './ConfigForm'
import WebhookShownOnce from './WebhookShownOnce'
import recipesApi from './recipesApi'
import { AUDIENCE_CHOICES, INTEGRATION_WORDS, recipeErrorWords, validateConfig } from './recipesModel.mjs'

/** The part of the settings form behind one line of the card: the slots that line names. */
const schemaFor = (schema, slots) => (schema ? { ...schema, required: (schema.required || []).filter((k) => slots.includes(k)), properties: Object.fromEntries(Object.entries(schema.properties || {}).filter(([k]) => slots.includes(k))) } : null)

/** Save to library: who sees it. Saving keeps its spec only, never its picks, permissions or webhooks. */
export function SaveToLibrary({ instanceId, spec = null, onSaved = () => {} }) {
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  async function save(audience) {
    setBusy(audience); setNote('')
    try {
      // saved (always private first), then shared: who sees it is library.setAudience, which the activity log records
      const saved = await Meteor.callAsync('library.saveDraft', { kind: 'recipe', ...(instanceId ? { instanceId } : { spec }) })
      const out = audience === 'private' ? saved : { ...saved, ...(await Meteor.callAsync('library.setAudience', { itemId: saved.itemId, audience })) }
      setNote(audience === 'public' ? 'Sent for review. You will hear when it is in the library.' : audience === 'team' ? 'Shared with your team. They find it in the library under Recipes.' : 'Saved to your library.')
      onSaved(out)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(null) }
  }
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-save-library="">
      <Typography variant="body2" fontWeight={650}>Save to library</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {AUDIENCE_CHOICES.map((c) => (
          <Chip key={c.audience} label={busy === c.audience ? 'Saving…' : c.label} title={c.help} onClick={() => save(c.audience)} disabled={busy !== null} variant="outlined" data-recipe-audience={c.audience} />
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary">It keeps what the recipe does, never what you picked, what you allowed it to do, or its webhooks.</Typography>
      {note && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  )
}
SaveToLibrary.propTypes = { instanceId: PropTypes.string, spec: PropTypes.object, onSaved: PropTypes.func }

export default function RecipeReviewCard({ draft, projectId, onDraft, onTurnedOn = () => {}, onDone = null, Connect = null }) {
  const [config, setConfig] = useState(draft?.config || {})
  const [errors, setErrors] = useState({})
  const [editing, setEditing] = useState(null)
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const [missing, setMissing] = useState(draft?.missing || [])
  const [on, setOn] = useState(null)
  const [hook, setHook] = useState(null)
  useEffect(() => { setConfig((had) => ({ ...(draft?.config || {}), ...had })); setMissing(draft?.missing || []); setPreview(null) }, [draft?.spec]) // eslint-disable-line react-hooks/exhaustive-deps
  // Back from a Connect window: check again which integrations are connected now.
  useEffect(() => {
    if (!missing.length) return undefined
    const again = () => recipesApi.catalog().then((cat) => {
      const connected = new Set((cat?.recipes || []).filter((r) => r.connected && r.integration).map((r) => r.integration))
      setMissing((had) => had.filter((m) => !connected.has(m.integration)))
    }).catch(() => {})
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [missing.length])
  const spec = draft?.spec
  const lines = draft?.lines || []
  const problems = draft?.problems || []
  const ready = spec && !problems.length && !missing.length
  const check = useMemo(() => (draft?.configSchema ? validateConfig(draft.configSchema, config) : { ok: true, errors: {} }), [draft?.configSchema, config])

  async function changeInWords() {
    if (!words.trim()) return
    setBusy('words'); setError('')
    try {
      const next = await recipesApi.draft({ words: words.trim(), spec, ...(projectId && { projectId }) })
      setWords('')
      onDraft(next)
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }
  async function tryIt() {
    setErrors(check.errors)
    if (!check.ok) { setEditing(lines.find((l) => l.slots.some((s) => check.errors[s]))?.key || null); return }
    setBusy('try'); setError(''); setPreview(null)
    try { setPreview(await recipesApi.preview({ spec, config, projectId })) } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }
  async function turnOn() {
    setErrors(check.errors)
    if (!check.ok) return
    setBusy('on'); setError('')
    try {
      const made = await recipesApi.create({ projectId, recipeId: 'custom', spec, config })
      await recipesApi.activate({ instanceId: made.recipe.instanceId })
      // A recipe that runs from its webhook gets its own signed address now: shown once, below.
      if (spec.when?.kind === 'inbound') setHook(await recipesApi.hooks.add({ instanceId: made.recipe.instanceId, direction: 'inbound' }))
      setOn(made.recipe)
      onTurnedOn(made.recipe)
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy('') }
  }

  if (!spec) {
    return problems.length
      ? <Box role="alert" sx={{ display: 'grid', gap: 0.5 }} data-recipe-card="">{problems.map((p) => <Typography key={p} variant="body2">{p}</Typography>)}</Box>
      : null
  }
  return (
    <Box component="article" data-recipe-card="" aria-label={spec.name} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, display: 'grid', gap: 1.5 }}>
      <Box>
        <Typography fontWeight={700}>{spec.name}</Typography>
        <Typography variant="body2" color="text.secondary">{spec.summary}</Typography>
      </Box>
      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 1 }}>
        {lines.map((line) => (
          <React.Fragment key={line.key}>
            <Typography component="dt" variant="body2" fontWeight={700}>{line.label}</Typography>
            <Box component="dd" sx={{ m: 0, display: 'grid', gap: 1 }}>
              {line.slots.length > 0 && !on
                ? (
                  <Box component="button" type="button" data-recipe-line={line.key} aria-expanded={editing === line.key} onClick={() => setEditing(editing === line.key ? null : line.key)}
                    sx={{ font: 'inherit', textAlign: 'left', color: 'text.primary', bgcolor: 'transparent', border: 0, p: 0, cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
                    <Typography variant="body2">{line.text}</Typography>
                  </Box>
                )
                : <Typography variant="body2">{line.text}</Typography>}
              {editing === line.key && draft.configSchema && (
                <ConfigForm schema={schemaFor(draft.configSchema, line.slots)} recipeId="custom" projectId={projectId} value={config} onChange={setConfig} errors={errors} />
              )}
            </Box>
          </React.Fragment>
        ))}
      </Box>
      {draft.leftOut && !problems.length && <Typography variant="body2" color="text.secondary" data-recipe-left-out="">{draft.leftOut}</Typography>}
      {problems.length > 0 && <Box role="alert" sx={{ display: 'grid', gap: 0.5 }}>{problems.map((p) => <Typography key={p} variant="body2" color="error">{p}</Typography>)}</Box>}
      {missing.length > 0 && Connect && (
        <Box sx={{ display: 'grid', gap: 1 }} data-recipe-missing="">
          {missing.map((m) => <Connect key={m.integration} manifest={{ id: `connect-${m.integration}`, integration: m.integration, connectUrl: m.connectUrl || null, label: spec.name, connected: false }} projectId={projectId} />)}
        </Box>
      )}
      {missing.length > 0 && !Connect && <Typography variant="body2">Connect {missing.map((m) => INTEGRATION_WORDS[m.integration] || m.integration).join(' and ')} on the Integrations page first.</Typography>}
      {!on && (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
          <TextField size="small" fullWidth label="Change it in words" value={words} onChange={(e) => setWords(e.target.value)} disabled={Boolean(busy)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); changeInWords() } }} placeholder="Also include bugs labeled urgent from Mobile" />
          <Button onClick={changeInWords} disabled={!words.trim() || Boolean(busy)}>{busy === 'words' ? 'Changing…' : 'Change'}</Button>
        </Box>
      )}
      {(draft.changes || []).length > 0 && <Typography variant="caption" color="text.secondary">Changed: {draft.changes.map((c) => c.label).join(', ')}.</Typography>}
      {busy === 'try' && <Typography sx={{ display: 'flex', gap: 1, alignItems: 'center' }} color="text.secondary"><CircularProgress size={18} /> Trying it once. Nothing is saved or posted…</Typography>}
      {preview && (
        <Box sx={{ display: 'grid', gap: 1 }} data-recipe-try="">
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {(preview.slates || []).map((s) => (
              <Box key={`${s.role}:${s.key}`} sx={{ display: 'grid', gap: 0.5 }}>
                <Box role="img" aria-label={s.name} sx={{ height: 160, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box inert="" sx={{ width: '100%', height: '100%' }}><SnapSlate slate={s.slate} allowDrag={false} allowZoom={false} /></Box>
                </Box>
                <Typography variant="body2" fontWeight={650} noWrap>{s.name}</Typography>
              </Box>
            ))}
          </Box>
          {(preview.wouldWrite || []).map((w) => <Typography key={`${w.kind}:${w.target}`} variant="body2">Would post: “{w.text}”</Typography>)}
          {(preview.log || []).filter((l) => l.level === 'warn').map((l) => <Typography key={l.code + l.msg} variant="caption" color="text.secondary">{l.msg}</Typography>)}
        </Box>
      )}
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      {!on && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={tryIt} disabled={!ready || Boolean(busy)} data-recipe-try-it="">Try it</Button>
          <Button variant="contained" disableElevation onClick={turnOn} disabled={!ready || Boolean(busy)} data-recipe-turn-on="">{busy === 'on' ? 'Turning on…' : 'Turn on'}</Button>
        </Box>
      )}
      {on && (
        <>
          <Typography role="status" variant="body2">It is on. Its first run suggests what it keeps: keep them all, then you can let it apply updates on its own.</Typography>
          <WebhookShownOnce hook={hook} />
          <SaveToLibrary instanceId={on.instanceId} />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button component={Link} to={`/projects/${projectId}?tab=recipes`} data-recipe-open-project="">Open the project</Button>
            {onDone && <Button variant="contained" disableElevation onClick={() => onDone(on)} data-recipe-done="">Done</Button>}
          </Box>
        </>
      )}
    </Box>
  )
}

RecipeReviewCard.propTypes = {
  draft: PropTypes.shape({ spec: PropTypes.object, lines: PropTypes.array, slots: PropTypes.array, missing: PropTypes.array, problems: PropTypes.array, config: PropTypes.object, configSchema: PropTypes.object, changes: PropTypes.array, leftOut: PropTypes.string }),
  projectId: PropTypes.string.isRequired,
  onDraft: PropTypes.func.isRequired,
  onTurnedOn: PropTypes.func,
  onDone: PropTypes.func,
  Connect: PropTypes.elementType,
}
