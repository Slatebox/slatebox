// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe drafted from words, as a card (slot chat.recipeCard, and Make this a recipe): its four lines
// (When, Reads, Keeps, Posts: from its spec, never the model's words) and Set it up, which hands the
// draft to the recipe install wizard (where it goes, Connect, its picks, a preview, Turn on). Without a
// draft (a slate in no project), Set it up opens the wizard with the words.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { useNavigate } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { describeSpec } from '/imports/api/common/recipe-spec.mjs'
import recipesApi from './recipesApi'
import { recipeErrorWords } from './recipesModel.mjs'
import { wizardPath } from '../../common/recipes/install-plan.mjs'

export function RecipeHandOff({ draft = null, projectId = null, words = null, onGo = () => {} }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lines = draft?.spec ? (draft.lines?.length ? draft.lines : describeSpec(draft.spec)) : []
  async function setUp() {
    onGo()
    if (!draft?.spec) { navigate(wizardPath('new', { words, project: projectId })); return }
    setBusy(true); setError('')
    try {
      // what the draft already picked (channels, teams) comes along: the wizard keeps only its picks
      const made = await recipesApi.install.start({ key: 'new', spec: draft.spec, ...(draft.config && typeof draft.config === 'object' && { config: draft.config }), ...(projectId && { projectId }), ...(words && { words }) })
      navigate(made.path)
    } catch (e) { setError(recipeErrorWords(e)); setBusy(false) }
  }
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-handoff="">
      {lines.length > 0 && (
        <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1, rowGap: 0.25 }}>
          {lines.map((l) => <React.Fragment key={l.key}><Typography component="dt" variant="body2" fontWeight={700}>{l.label}</Typography><Typography component="dd" variant="body2" sx={{ m: 0 }}>{l.text}</Typography></React.Fragment>)}
        </Box>
      )}
      {(draft?.problems || []).map((p) => <Typography key={p} variant="body2" color="warning.main">{p}</Typography>)}
      {(draft?.spec || words) && <Button variant="contained" disableElevation size="small" sx={{ justifySelf: 'start' }} onClick={setUp} disabled={busy} data-recipe-set-up-chat="">Set it up</Button>}
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
    </Box>
  )
}
RecipeHandOff.propTypes = { draft: PropTypes.object, projectId: PropTypes.string, words: PropTypes.string, onGo: PropTypes.func }

export default function ChatRecipeCard({ draft = null, projectId = null, words = null }) {
  return <RecipeHandOff draft={draft} projectId={projectId} words={words} />
}
ChatRecipeCard.propTypes = { draft: PropTypes.object, projectId: PropTypes.string, words: PropTypes.string }
