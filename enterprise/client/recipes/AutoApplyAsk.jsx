// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On a slate (slot canvas.recipes, beside MaintainedNotes): right after the person a recipe runs for
// keeps its suggestions (Keep all, or one by one), it asks once "Apply future updates automatically?"
// with Yes as the default answer. Yes: each later run saves directly on the slates it keeps (one undo
// per run); Not now: it keeps suggesting. Either answer is the last time it asks (recipes.update
// applyMode); the recipe's card in the project's Recipes tab keeps the switch, and its status slate
// says which it is. The server decides who is asked (recipes.notesOn askAuto): only the person it runs
// for, signed in, once, for a recipe that keeps this slate and whose suggestions were kept (or whose
// first build was saved directly, being too large for suggestions: then it asks when the slate opens).
// Closing it (Escape, a click outside) answers nothing: it asks again next time.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { useAgentSuggestions } from '/imports/ui/components/AgentPresenceListener'
import recipesApi from './recipesApi'
import { autoAskWords, keptFromRecipes, recipeErrorWords } from './recipesModel.mjs'

export default function AutoApplyAsk({ slate, canEdit }) {
  const shareId = slate?.shareId
  const { actions } = useAgentSuggestions(canEdit ? shareId : null)
  // how many of the recipes' suggestions on this slate were kept: a new Keep asks the server once
  const kept = useMemo(() => keptFromRecipes(actions), [actions])
  const [ask, setAsk] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const asked = useRef(new Set())
  useEffect(() => {
    // on open, and after each new Keep
    if (!shareId || !canEdit) return undefined
    let live = true
    recipesApi.notesOn({ shareId }).then((a) => {
      const next = (Array.isArray(a?.askAuto) ? a.askAuto : []).find((x) => !asked.current.has(x.instanceId))
      if (live && next) setAsk(next)
    }, () => {})
    return () => { live = false }
  }, [shareId, canEdit, kept])
  if (!ask) return null
  const words = autoAskWords(ask)
  // closed without an answer: not asked again on this slate until it opens again
  const dismiss = () => {
    asked.current.add(ask.instanceId)
    setAsk(null)
  }
  async function answer(auto) {
    setBusy(true); setNote('')
    try {
      await recipesApi.update({ instanceId: ask.instanceId, applyMode: auto ? 'auto' : 'suggest' })
      asked.current.add(ask.instanceId)
      setAsk(null)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(false) }
  }
  return (
    <Dialog open onClose={busy ? undefined : dismiss} maxWidth="xs" fullWidth aria-labelledby="auto-apply-title" data-recipe-auto-ask={ask.instanceId}>
      <DialogTitle id="auto-apply-title">{words.title}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2">{words.body}</Typography>
        <Typography variant="caption" color="text.secondary">{words.after}</Typography>
        {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => answer(false)} disabled={busy} data-recipe-auto-no="">Not now</Button>
        <Button variant="contained" disableElevation autoFocus onClick={() => answer(true)} disabled={busy} data-recipe-auto-yes="">Yes</Button>
      </DialogActions>
    </Dialog>
  )
}

AutoApplyAsk.propTypes = {
  slate: PropTypes.object,
  canEdit: PropTypes.bool,
}
