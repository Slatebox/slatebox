// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Describe it (key new): the words box and the example chips. recipes.install.describe drafts it (the
// agent allowance, once per Build it); its card (When, Reads, Keeps, Posts) then shows, and Change it in
// words sends the change. A chip naming a built-in installs that recipe instead of drafting one. Words that
// ask for a repository fill Sync to GitHub (its line, "Syncs to: …", and its switch, carried to its step).
import React, { useState } from 'react'
import { useNavigate } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { RECIPE_CHIPS } from '/imports/api/common/recipe-templates.mjs'
import recipesApi from '../../recipesApi'
import { DESCRIBE_EXAMPLE, DESCRIBE_PROMPT, REPO_SYNC_SWITCH } from '../../recipesModel.mjs'
import { repoSyncLine } from '../../../../common/recipes/repo-sync.mjs'
import { wizardPath } from '../../../../common/recipes/install-plan.mjs'
import StepActions from './StepActions'

export default function Describe({ view, busy, act, set, installId }) {
  const navigate = useNavigate()
  const [words, setWords] = useState(view.draft?.words || '')
  const drafted = Boolean(view.recipe)
  // Sync to GitHub as the draft filled it (words that asked for a repository) or as switched here
  const sync = view.repoSync || view.draft?.repoSync || null
  const describe = (text = words) => String(text || '').trim() && act('describe', () => recipesApi.install.describe({ installId, words: String(text).trim() }))
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }} data-install-describe="">
      {drafted && (
        <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.5 }} data-install-card="">
          {(view.recipe.card || []).map((l) => <React.Fragment key={l.key}><Typography component="dt" sx={{
            fontWeight: 700
          }}>{l.label}</Typography><Typography component="dd" sx={{ m: 0 }}>{l.text}</Typography></React.Fragment>)}
          {sync?.on && sync.repo && <><Typography component="dt" sx={{
            fontWeight: 700
          }}>Syncs to</Typography><Typography component="dd" sx={{ m: 0 }} data-install-syncs-to="">{repoSyncLine(sync)}</Typography></>}
        </Box>
      )}
      {drafted && set && (
        <FormControlLabel control={<Switch checked={Boolean(sync?.on)} disabled={Boolean(busy)} onChange={(e) => set({ repoSync: { ...(sync || {}), on: e.target.checked } })} slotProps={{
          input: { 'data-install-describe-sync': '' }
        }} />} label={REPO_SYNC_SWITCH} />
      )}
      <TextField autoFocus multiline minRows={3} label={drafted ? 'Change it in words' : DESCRIBE_PROMPT} placeholder={DESCRIBE_EXAMPLE} value={words} disabled={Boolean(busy)}
        onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) describe() }} slotProps={{ htmlInput: { maxLength: 2000 } }}
        helperText="Say when it runs, what it reads, what it keeps and where it posts. Its agent drafts the recipe, using your agent allowance." />
      {!drafted && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {RECIPE_CHIPS.map((c) => (
            <Chip key={c.label} label={c.label} variant="outlined" disabled={Boolean(busy)} data-recipe-chip={c.label}
              onClick={() => (c.recipeId ? navigate(wizardPath(c.recipeId, { project: view.where?.projectId })) : (setWords(c.words), describe(c.words)))} />
          ))}
        </Box>
      )}
      {(view.draft?.problems || []).map((p) => <Typography key={p} variant="body2" sx={{
        color: "warning.main"
      }}>{p}</Typography>)}
      {busy === 'describe' && <Typography
        role="status"
        sx={{
          color: "text.secondary",
          display: 'flex',
          gap: 1,
          alignItems: 'center'
        }}><CircularProgress size={18} /> Drafting the recipe…</Typography>}
      <StepActions>
        <Button variant="contained" disableElevation onClick={() => describe()} disabled={Boolean(busy) || !words.trim()} data-recipe-build="">{drafted ? 'Change it' : 'Build it'}</Button>
      </StepActions>
    </Box>
  );
}
