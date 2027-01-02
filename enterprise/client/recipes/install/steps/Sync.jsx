// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub: the wizard step every recipe gets (built-in, built from words, from the library), off
// by default, so Continue with nothing changed is fine. Its fields are the Settings section's
// (RepoSyncSettings.jsx RepoSyncFields): the switch, the repository with its fix rows and Connect inline,
// the folder, how it writes (the default-branch warning), the branch, what goes there, the
// public-repository confirm and the permission sentence. Continue waits on the same rule Settings does
// (repoSyncBlocked) and saves the choice on the setup (recipes.install.set: repoSync, syncSeen, and the
// person's ticks); Turn on applies it with its permission once the recipe is on.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { defaultRepoSync } from '../../../../common/recipes/repo-sync.mjs'
import { RepoSyncFields, repoSyncInput, useRepoCheck } from '../../RepoSyncSettings'
import { repoSyncBlocked } from '../../recipesModel.mjs'
import StepActions from './StepActions'

/** The step as drawn for a value and a check (Sync holds them; tests draw it directly). */
export function SyncStep({ view, busy, value, onChange, check, confirmed, onConfirm, confirmedDefault, onConfirmDefault, onContinue, options = null }) {
  const recipe = view.recipe
  const name = view.name || recipe?.label || null
  const github = (view.connect || []).find((c) => c.vendor === 'github')
  const blocked = repoSyncBlocked({ value, manifest: recipe, name, check, confirmed, confirmedDefault })
  return (
    <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0 }} data-install-sync={value.on ? 'on' : 'off'}>
      <RepoSyncFields manifest={recipe} name={name} value={value} onChange={onChange} check={check} options={options} connectUrl={github?.url || null}
        confirmed={confirmed} onConfirm={onConfirm} confirmedDefault={confirmedDefault} onConfirmDefault={onConfirmDefault} disabled={Boolean(busy)} />
      <StepActions>
        <Button variant="contained" disableElevation onClick={() => !blocked && onContinue()} disabled={Boolean(busy) || blocked} data-install-sync-next="">Continue</Button>
      </StepActions>
    </Box>
  )
}

export default function Sync({ view, busy, set }) {
  const recipe = view.recipe
  const name = view.name || recipe?.label || null
  const [value, setValue] = useState(() => ({ ...defaultRepoSync(recipe, { name }), ...(repoSyncInput(view.repoSync) || {}) }))
  // the tick is for the clouds this step showed (view.confirmSaid): others by now take it away
  const shown = view.confirmSaid || ''
  const [agreed, setAgreed] = useState(view.confirmPublic ? shown : null)
  const confirmed = agreed === shown
  const setConfirmed = (yes) => setAgreed(yes ? shown : null)
  const [confirmedDefault, setConfirmedDefault] = useState(Boolean(view.confirmDefaultBranch))
  const check = useRepoCheck(value, { projectId: view.where?.projectId || null, instanceId: view.instanceId || null, installId: view.installId || null, reads: view.picks?.repos || null })
  // the ticks always go with the choice (unticked is false): a yes never outlives the choice it was given for
  const go = () => set({ repoSync: value, syncSeen: true, confirmPublic: Boolean(value.on && confirmed), ...(shown && { confirmSaid: shown }), confirmDefaultBranch: Boolean(value.on && value.mode === 'default_branch' && confirmedDefault) })
  return <SyncStep view={view} busy={busy} value={value} onChange={setValue} check={check} confirmed={confirmed} onConfirm={setConfirmed}
    confirmedDefault={confirmedDefault} onConfirmDefault={setConfirmedDefault} onContinue={go} />
}
