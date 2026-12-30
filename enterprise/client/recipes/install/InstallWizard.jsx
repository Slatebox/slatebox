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
// Nothing is made from a link alone: the preview (which makes the project and the draft) runs on its own
// only once someone clicked on this page, signed in here, or came back from a vendor this setup sent them
// to; otherwise its step waits on Show what it makes. Words from a link are filled in, not drafted.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReleaseHold } from '/imports/api/client/release-hold.mjs'
import { Link as RouterLink, useLocation, useNavigate } from '/imports/ui/router'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { CATALOG } from '../../../common/recipes/catalog.mjs'
import { isMicrosoftRecipe, microsoftImportHere } from '/imports/api/common/microsoft-import/flag.mjs'
import { installPlan, wizardPath } from '../../../common/recipes/install-plan.mjs'
import recipesApi from '../recipesApi'
import { recipeErrorWords } from '../recipesModel.mjs'
import { CANCEL_LABEL, RESTARTED, cameBackTo, cancelPath, comeBackTo, existingProject, returnNote, setupGone, stepHeading } from './wizardModel.mjs'
import PickRecipe from './steps/PickRecipe'
import Describe from './steps/Describe'
import Where from './steps/Where'
import Connect from './steps/Connect'
import Choose from './steps/Choose'
import Options from './steps/Options'
import Sync from './steps/Sync'
import Preview from './steps/Preview'
import TurnOn from './steps/TurnOn'

const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

// A step already done can be opened again (to change it) until the recipe is on. Steps that happen on
// their own (a new project named after it) are left out.
function Stepper({ plan, current, onOpen = null }) {
  return (
    <Box component="ol" aria-label="Steps" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, listStyle: 'none', p: 0, m: 0 }} data-install-steps="">
      {plan.filter((s) => !s.auto).map((s, k) => {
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

export default function InstallWizard({ recipeKey, signedIn, Account = null, armed: signedInHere = false }) {
  const location = useLocation()
  const navigate = useNavigate()
  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const [view, setView] = useState(null)
  const [asked, setAsked] = useState(null)
  const [preview, setPreview] = useState(null)
  const [hook, setHook] = useState(null)
  const [busy, setBusy] = useState('')
  useReleaseHold(preview || busy)
  const [error, setError] = useState('')
  // what helps with the error (a refusal's details.action: credits, github-access)
  const [errorAction, setErrorAction] = useState(null)
  // a setup for what an earlier one already reads: that project, to open instead
  const [existing, setExisting] = useState(null)
  const [note] = useState(() => returnNote(new URLSearchParams(location.search)))
  const [restarted, setRestarted] = useState(false)
  // a click here (or signing in here, or a vendor's return to this setup) lets the preview run on its own
  const [armed, setArmed] = useState(() => signedInHere || Boolean(note?.tone === 'info' && new URLSearchParams(location.search).get('i')))
  const heading = useRef(null)
  const started = useRef(false)
  const installId = view?.installId || params.get('i')

  // Signed out: the recipe as the catalog says it, and its plan with the Account step first.
  const offline = useMemo(() => {
    if (signedIn) return null
    const found = CATALOG.find((m) => m.id === recipeKey || `builtin-recipe-${m.id}` === recipeKey) || null
    // SharePoint and OneDrive's recipe only where the server turned them on (settings.connectors.microsoftImport.enabled)
    const manifest = found && isMicrosoftRecipe(found) && !microsoftImportHere() ? null : found
    return { recipe: manifest ? { label: manifest.label, summary: manifest.summary } : null, plan: installPlan(manifest, { key: recipeKey, signedIn: false }) }
  }, [signedIn, recipeKey])

  const take = useCallback((next) => {
    setView(next)
    if (next?.preview) setPreview(next.preview)
    if (next?.hook) setHook(next.hook)
    return next
  }, [])
  const act = useCallback(async (what, fn, { keepAsked = false, user = true } = {}) => {
    if (user) setArmed(true)
    setBusy(what); setError(''); setErrorAction(null); setExisting(null)
    try {
      const next = take(await fn())
      if (!keepAsked) setAsked(null)
      return next
    } catch (e) {
      setError(recipeErrorWords(e))
      // (over DDP the refusal's details sit under details.details: web/app/server/actions/ddp.mjs)
      const action = e?.details?.details?.action ?? e?.details?.action
      setErrorAction(typeof action === 'string' ? action : null)
      setExisting(existingProject(e))
      return null
    } finally { setBusy('') }
  }, [take])

  // Signed in: the setup in progress (?i=), or a new one; the address then names it, so a reload or a
  // vendor's return picks it up where it was. A setup that is gone (past its 7 days, someone else's, a
  // shared link) starts again from the beginning. Words from a link (Build it in Slatebox) wait, filled
  // in, for Build it.
  useEffect(() => {
    if (!signedIn || started.current) return
    started.current = true
    const i = params.get('i')
    // a step left on purpose for the vendor's page (Choose: Add repos on GitHub) is the one to come back to
    const back = cameBackTo(i)
    comeBackTo(i, null)
    const fresh = () => recipesApi.install.start({ key: recipeKey, ...(params.get('project') && { projectId: params.get('project') }), ...(params.get('words') && { words: params.get('words') }) })
      .then((made) => recipesApi.install.set({ installId: made.installId, patch: { tz: browserZone() } }))
    const begin = () => (i
      ? recipesApi.install.get({ installId: i }).catch((e) => {
        if (!setupGone(e)) throw e
        setRestarted(true)
        return fresh()
      })
      : fresh())
    act('load', begin, { user: false }).then((got) => {
      if (got && back) setAsked(back)
      if (got?.path) navigate(got.path, { replace: true })
    })
  }, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps

  const plan = view?.plan || offline?.plan || []
  const current = !signedIn ? 'account' : asked && plan.some((s) => s.id === asked) ? asked : view?.step
  // Focus follows the step: its heading, each time the step changes.
  useEffect(() => { heading.current?.focus() }, [current])

  const refresh = (user = true) => installId && act('refresh', () => recipesApi.install.get({ installId }), { keepAsked: true, user })
  const set = (patch, next = null) => act('set', () => recipesApi.install.set({ installId, patch })).then((got) => { if (got && next) setAsked(next); return got })
  const runPreview = () => act('preview', () => recipesApi.install.preview({ installId }))
  // The preview runs on its own once its step is reached by a click here (nothing is saved or posted);
  // reached from a link alone, its step waits on Show what it makes.
  useEffect(() => {
    if (armed && current === 'preview' && view && !view.previewed && !busy && !error) runPreview()
  }, [armed, current, view?.previewed]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cancel: the setup goes, and the project its preview made with it while nothing else is in it
  const cancel = () => act('cancel', async () => {
    const left = installId ? await recipesApi.install.abandon({ installId }) : null
    navigate(cancelPath(left, view), { replace: true })
    return null
  })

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
      {restarted && <Typography role="status" data-install-restarted="">{RESTARTED}</Typography>}
      <Box component="section" aria-labelledby="install-step-heading" sx={{ display: 'grid', gap: 2 }}>
        <Typography id="install-step-heading" component="h2" variant="h6" fontWeight={700} tabIndex={-1} ref={heading} sx={{ outline: 'none' }}>
          {current ? stepHeading(current, recipe) : recipe?.label || 'Set up a recipe'}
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
            {current === 'sync' && <Sync {...stepProps} />}
            {current === 'preview' && <Preview {...stepProps} preview={preview} error={error} errorAction={errorAction} onChange={() => setAsked(plan.some((s) => s.id === 'sync') ? 'sync' : plan.some((s) => s.id === 'options') ? 'options' : 'choose')} />}
            {current === 'turnOn' && <TurnOn {...stepProps} preview={preview} hook={hook} onSeeAgain={() => runPreview()} />}
          </>
        )}
        {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
        {existing && <Box><Button component={RouterLink} to={existing.path} variant="contained" disableElevation data-install-existing="">Open it</Button></Box>}
        {signedIn && view && !view.on && <Box><Button onClick={cancel} disabled={Boolean(busy)} data-install-cancel="">{CANCEL_LABEL}</Button></Box>}
      </Box>
    </Box>
  )
}
