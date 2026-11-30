// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipe install wizard (slot recipes.install, the page /recipes/install/:key): one way to install
// every recipe, from every entry point (the site's Install this recipe, the library, a project's Recipes
// tab, a draft's Finish setting up, Ask Slatebox, Make this a recipe). Its steps are the recipe's own
// plan (enterprise/common/recipes/install-plan.mjs): a step a recipe does not need is never shown. Its
// state is the server's (recipes.install.*), so a vendor's sign-in in this same tab comes back to the
// step it left (?i=<installId>). Signed out, the Account step signs in or makes an account in place.
// Focus moves to each step's heading; the stepper is a list with aria-current; progress is announced.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { useLocation, useNavigate } from 'react-router-dom'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { CATALOG } from '../../../common/recipes/catalog.mjs'
import { STEP_LABELS, installPlan, wizardPath } from '../../../common/recipes/install-plan.mjs'
import recipesApi from '../recipesApi'
import { recipeErrorWords } from '../recipesModel.mjs'
import { returnNote, stepHeading } from './wizardModel.mjs'
import PickRecipe from './steps/PickRecipe'
import Describe from './steps/Describe'
import Where from './steps/Where'
import Connect from './steps/Connect'
import Choose from './steps/Choose'
import Options from './steps/Options'
import Preview from './steps/Preview'
import TurnOn from './steps/TurnOn'

const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

// A step already done can be opened again (to change it) until the recipe is on.
function Stepper({ plan, current, onOpen = null }) {
  return (
    <Box component="ol" aria-label="Steps" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, listStyle: 'none', p: 0, m: 0 }} data-install-steps="">
      {plan.map((s, k) => {
        const here = s.id === current
        return (
          <Box component="li" key={s.id} aria-current={here ? 'step' : undefined}
            sx={{ px: 1.25, py: 0.5, borderRadius: 4, border: 1, borderColor: here ? 'primary.main' : 'divider', fontWeight: here ? 700 : 500, typography: 'body2' }}>
            {onOpen && s.done && !here
              ? <Box component="button" type="button" onClick={() => onOpen(s.id)} sx={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline', '&:focus-visible': { outline: 2, outlineColor: 'primary.main' } }}>{k + 1}. {s.label}</Box>
              : <>{k + 1}. {s.label}</>}
            <Box component="span" sx={{ color: 'text.secondary' }}>{s.done && !here ? ' · done' : here ? ' · now' : ''}</Box>
          </Box>
        )
      })}
    </Box>
  )
}
Stepper.propTypes = { plan: PropTypes.array.isRequired, current: PropTypes.string, onOpen: PropTypes.func }

export default function InstallWizard({ recipeKey, signedIn, Account = null }) {
  const location = useLocation()
  const navigate = useNavigate()
  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const [view, setView] = useState(null)
  const [asked, setAsked] = useState(null)
  const [preview, setPreview] = useState(null)
  const [hook, setHook] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note] = useState(() => returnNote(new URLSearchParams(location.search)))
  const heading = useRef(null)
  const started = useRef(false)
  const installId = view?.installId || params.get('i')

  // Signed out: the recipe as the catalog says it, and its plan with the Account step first.
  const offline = useMemo(() => {
    if (signedIn) return null
    const manifest = CATALOG.find((m) => m.id === recipeKey || `builtin-recipe-${m.id}` === recipeKey) || null
    return { recipe: manifest ? { label: manifest.label, summary: manifest.summary } : null, plan: installPlan(manifest, { key: recipeKey, signedIn: false }) }
  }, [signedIn, recipeKey])

  const take = useCallback((next) => {
    setView(next)
    if (next?.preview) setPreview(next.preview)
    if (next?.hook) setHook(next.hook)
    return next
  }, [])
  const act = useCallback(async (what, fn, { keepAsked = false } = {}) => {
    setBusy(what); setError('')
    try {
      const next = take(await fn())
      if (!keepAsked) setAsked(null)
      return next
    } catch (e) {
      setError(recipeErrorWords(e))
      return null
    } finally { setBusy('') }
  }, [take])

  // Signed in: the setup in progress (?i=), or a new one; the address then names it, so a reload or a
  // vendor's return picks it up where it was.
  useEffect(() => {
    if (!signedIn || started.current) return
    started.current = true
    const i = params.get('i')
    const begin = i
      ? recipesApi.install.get({ installId: i })
      : recipesApi.install.start({ key: recipeKey, ...(params.get('project') && { projectId: params.get('project') }), ...(params.get('words') && { words: params.get('words') }) })
        .then((made) => recipesApi.install.set({ installId: made.installId, patch: { tz: browserZone() } }))
    act('load', () => begin).then((got) => {
      if (got?.path) navigate(got.path, { replace: true })
      // words from a link (Build it in Slatebox, a chat card): drafted at once
      if (got && !i && recipeKey === 'new' && !got.recipe && params.get('words')) act('describe', () => recipesApi.install.describe({ installId: got.installId, words: params.get('words') }))
    })
  }, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps

  const plan = view?.plan || offline?.plan || []
  const current = !signedIn ? 'account' : asked && plan.some((s) => s.id === asked) ? asked : view?.step
  // Focus follows the step: its heading, each time the step changes.
  useEffect(() => { heading.current?.focus() }, [current])

  const refresh = () => installId && act('refresh', () => recipesApi.install.get({ installId }), { keepAsked: true })
  const set = (patch, next = null) => act('set', () => recipesApi.install.set({ installId, patch })).then((got) => { if (got && next) setAsked(next); return got })
  const runPreview = () => act('preview', () => recipesApi.install.preview({ installId }))
  // The preview runs on its own once its step is reached (nothing is saved or posted).
  useEffect(() => {
    if (current === 'preview' && view && !view.previewed && !busy && !error) runPreview()
  }, [current, view?.previewed]) // eslint-disable-line react-hooks/exhaustive-deps

  const recipe = view?.recipe || offline?.recipe || null
  const stepProps = { view, busy, set, refresh, act, setAsked, installId }
  return (
    <Box sx={{ display: 'grid', gap: 2.5, maxWidth: 880, pb: { xs: 10, sm: 0 } }} data-install-wizard={recipeKey}>
      {recipe && (
        <Box>
          <Typography component="p" variant="h5" fontWeight={700}>{recipe.label}</Typography>
          {recipe.summary && <Typography color="text.secondary">{recipe.summary}</Typography>}
        </Box>
      )}
      {plan.length > 0 && <Stepper plan={plan} current={current} onOpen={view && !view.on ? (id) => setAsked(['preview', 'turnOn', 'account'].includes(id) ? null : id) : null} />}
      {note && <Typography role={note.tone === 'error' ? 'alert' : 'status'} color={note.tone === 'error' ? 'error' : 'text.primary'} data-install-return={note.tone}>{note.text}</Typography>}
      <Box component="section" aria-labelledby="install-step-heading" sx={{ display: 'grid', gap: 2 }}>
        <Typography id="install-step-heading" component="h2" variant="h6" fontWeight={700} tabIndex={-1} ref={heading} sx={{ outline: 'none' }}>
          {current ? stepHeading(current, recipe) : STEP_LABELS.where}
        </Typography>
        {!signedIn && (Account ? <Account returnTo={wizardPath(recipeKey, { project: params.get('project'), words: params.get('words') })} recipeKey={recipeKey} /> : null)}
        {signedIn && !view && busy === 'load' && <CircularProgress size={22} aria-label="Getting the setup ready" />}
        {signedIn && view && (
          <>
            {current !== 'where' && current !== 'pick' && current !== 'describe' && !view.where.locked && <Where {...stepProps} compact />}
            {current === 'pick' && <PickRecipe {...stepProps} />}
            {current === 'describe' && <Describe {...stepProps} />}
            {current === 'where' && <Where {...stepProps} />}
            {current === 'connect' && <Connect {...stepProps} note={note} />}
            {current === 'choose' && <Choose {...stepProps} />}
            {current === 'options' && <Options {...stepProps} />}
            {current === 'preview' && <Preview {...stepProps} preview={preview} onChange={() => setAsked(plan.some((s) => s.id === 'choose') ? 'choose' : 'options')} />}
            {current === 'turnOn' && <TurnOn {...stepProps} preview={preview} hook={hook} onSeeAgain={() => runPreview()} />}
          </>
        )}
        {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      </Box>
    </Box>
  )
}

InstallWizard.propTypes = {
  recipeKey: PropTypes.string.isRequired,
  signedIn: PropTypes.bool.isRequired,
  Account: PropTypes.elementType,
}
