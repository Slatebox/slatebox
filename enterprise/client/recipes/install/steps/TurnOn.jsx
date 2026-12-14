// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Turn on: what the preview showed, one switch (Apply updates automatically, on: the person just saw
// what it makes, so its first run saves directly, one undo per update; off: each update waits to be
// kept), and Turn on. Then its first run live (recipes.runsFor) until "Your slates are ready", with a
// link to each slate and the project. A recipe with Sync to GitHub on (any recipe) says, above the
// button, what turning it on lets Slatebox write there, and after, "Syncing to …"; the
// recipe often added beside it (a template's also) is one click away. A recipe that runs from a webhook
// shows its address once, and Send a test.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { RecipeRuns } from '../../../collections'
import recipesApi from '../../recipesApi'
import WebhookShownOnce from '../../WebhookShownOnce'
import { recipeErrorWords, repoSyncFix } from '../../recipesModel.mjs'
import { recipeTemplate } from '/imports/api/common/recipe-templates.mjs'
import { APPLY_AUTO_HELP, APPLY_AUTO_LABEL, alsoOffer, mergeHint, runFinished, runLine, syncingLine, turnOnWrites } from '../wizardModel.mjs'
import PreviewShown from './PreviewShown'
import StepActions from './StepActions'
import RunNote from './RunNote'

function Progress({ view, refresh }) {
  const { run } = useTracker(() => {
    Meteor.subscribe('recipes.runsFor', view.instanceId, 5)
    return { run: RecipeRuns.findOne({ instanceId: view.instanceId }, { sort: { created: -1 } }) || null }
  }, [view.instanceId])
  const done = runFinished(run)
  // the slates it made are listed once its first run is done
  useEffect(() => { if (done && !(view.slates || []).length) refresh(false) }, [done]) // eslint-disable-line react-hooks/exhaustive-deps
  const syncing = syncingLine(view)
  const merge = mergeHint(view)
  const also = view.recipe?.id ? alsoOffer(recipeTemplate(view.recipe.id), view.projectId) : null
  return (
    <Box aria-live="polite" sx={{ display: 'grid', gap: 1 }} data-install-progress={run?.state || 'waiting'}>
      <Typography
        role="status"
        sx={{
          fontWeight: done ? 700 : 400,
          display: 'flex',
          gap: 1,
          alignItems: 'center'
        }}>{!done && <CircularProgress size={18} />}{runLine(run)}</Typography>
      {done && run?.note?.action && <RunNote action={run.note.action} githubUrl={(view.connect || []).find((c) => c.vendor === 'github')?.url || null} />}
      {done && (view.slates || []).length > 0 && (
        <Box component="ul" sx={{ m: 0, pl: 2.5 }} data-install-ready="">
          {view.slates.map((s) => <li key={s.shareId}><RouterLink to={`/canvas/${s.shareId}`}>{s.name}</RouterLink></li>)}
        </Box>
      )}
      {done && syncing && !view.repoSyncError && <Typography variant="body2" data-install-syncing="">{syncing}</Typography>}
      {/* said once, in plain words: who merges, and where Slatebox says a pull request waits */}
      {merge && !view.repoSyncError && <Typography variant="body2" data-install-merge-hint="" sx={{
        fontWeight: 600
      }}>{merge}</Typography>}
      {/* Sync to GitHub did not turn on at Turn on (the recipe did): what to fix, then turn it on in its Settings */}
      {view.repoSyncError && <Typography variant="body2" data-install-sync-error={view.repoSyncError.code} sx={{
        color: "warning.main"
      }}>{repoSyncFix(view.repoSyncError)?.words || view.repoSyncError.words} Turn it on again in its Settings, under Sync to GitHub.</Typography>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {done && also && <Button component={RouterLink} to={also.to} variant="outlined" data-install-also="">{also.label}</Button>}
        {view.projectId && <Button component={RouterLink} to={`/projects/${view.projectId}?tab=recipes`}>Open the project</Button>}
      </Box>
    </Box>
  );
}

export default function TurnOn({ view, busy, set, act, refresh, installId, preview, hook, onSeeAgain }) {
  const [tested, setTested] = useState('')
  async function test() {
    setTested('')
    try {
      const sent = await recipesApi.hooks.test({ hookId: hook.hook?.hookId })
      setTested(sent?.status ? `Sent. Your hook answered ${sent.status}.` : 'Sent.')
    } catch (e) { setTested(recipeErrorWords(e)) }
  }
  if (view.on) {
    return (
      <Box sx={{ display: 'grid', gap: 2 }}>
        <Progress view={view} refresh={refresh} />
        {hook && (
          <Box sx={{ display: 'grid', gap: 1 }}>
            <WebhookShownOnce hook={hook} />
            <Button variant="outlined" onClick={test} sx={{ justifySelf: 'start' }}>Send a test</Button>
            {tested && <Typography role="status" variant="body2">{tested}</Typography>}
          </Box>
        )}
      </Box>
    )
  }
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box aria-live="polite">
        {preview ? <PreviewShown preview={preview} githubUrl={(view.connect || []).find((c) => c.vendor === 'github')?.url || null} /> : <Button size="small" onClick={onSeeAgain} disabled={Boolean(busy)}>See the preview again</Button>}
      </Box>
      {turnOnWrites(view) && <Typography data-install-writes="" sx={{
        fontWeight: 600
      }}>{turnOnWrites(view)}</Typography>}
      <Box>
        <FormControlLabel control={<Switch checked={view.applyAuto !== false} onChange={(e) => set({ applyAuto: e.target.checked })} disabled={Boolean(busy)} />} label={APPLY_AUTO_LABEL} data-install-apply-auto="" />
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>{APPLY_AUTO_HELP}</Typography>
      </Box>
      <StepActions>
        <Button variant="contained" disableElevation size="large" onClick={() => act('on', () => recipesApi.install.turnOn({ installId }))} disabled={Boolean(busy) || !view.previewed} data-install-turn-on="">
          {busy === 'on' ? 'Turning on…' : 'Turn on'}
        </Button>
      </StepActions>
    </Box>
  );
}
