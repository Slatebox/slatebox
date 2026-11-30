// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Make this a recipe" on a slate's menu (slot slate.makeRecipe): for an editor of a slate in a project
// where recipes are on. Drafts a recipe that keeps this slate up to date (its boards, lanes and what it
// came from fill in the spec: recipes.draft from { shareId }), then its card: Try it, Turn on.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import MenuItem from '@mui/material/MenuItem'
import ListItemIcon from '@mui/material/ListItemIcon'
import Typography from '@mui/material/Typography'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import { useCatalog } from './availability'
import RecipeReviewCard from './RecipeReviewCard'
import { ConnectStep } from './AddRecipeDialog'
import { recipeErrorWords } from './recipesModel.mjs'

export default function MakeRecipeMenuItem({ slate, editor = false, onPicked = () => {} }) {
  const { state } = useCatalog()
  const [open, setOpen] = useState(false)
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState('')
  if (state !== 'on' || !editor || !slate?.projectId) return null
  async function start(e) {
    e.stopPropagation()
    onPicked(e)
    setOpen(true); setAnswer(null); setError('')
    try { setAnswer(await Meteor.callAsync('nativeCanvas.recipe', slate.shareId, '', { fromSlate: true })) } catch (err) { setError(recipeErrorWords(err)) }
  }
  return (
    <>
      <MenuItem onClick={start} data-make-recipe={slate.shareId}>
        <ListItemIcon><AutorenewIcon /></ListItemIcon>
        <Typography>Make this a recipe</Typography>
      </MenuItem>
      {open && (
        <Dialog open onClose={() => setOpen(false)} fullWidth maxWidth="md" aria-labelledby="make-recipe-title" onClick={(e) => e.stopPropagation()}>
          <DialogTitle id="make-recipe-title">Keep “{slate.options?.name || 'this slate'}” up to date</DialogTitle>
          <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
            {!answer && !error && <CircularProgress size={20} aria-label="Drafting the recipe" />}
            {answer?.reply && <Typography variant="body2">{answer.reply}</Typography>}
            {answer?.recipe && <RecipeReviewCard draft={answer.recipe} projectId={answer.projectId} onDraft={(next) => setAnswer({ ...answer, recipe: next })} Connect={ConnectStep} />}
            {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
          </DialogContent>
          <DialogActions><Button onClick={() => setOpen(false)}>Done</Button></DialogActions>
        </Dialog>
      )}
    </>
  )
}

MakeRecipeMenuItem.propTypes = { slate: PropTypes.object.isRequired, editor: PropTypes.bool, onPicked: PropTypes.func }
