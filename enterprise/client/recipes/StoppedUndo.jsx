// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On a slate (slot canvas.recipes): after Stop updating in the note bar, what happened ("GitHub architect
// won't change these 3 notes again.") with Undo, which hands the notes back to their recipes
// (recipes.keepUpdating; a note someone changed since stays theirs, and it says so).
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import Button from '@mui/material/Button'
import Snackbar from '@mui/material/Snackbar'
import { resumedWords, stoppedWords } from './recipesModel.mjs'
import { maintainedStore, undoStop, useMaintained } from './useMaintained'

export default function StoppedUndo({ slate }) {
  const shareId = slate?.shareId
  const { stopped } = useMaintained(shareId)
  const [after, setAfter] = useState('')
  const [busy, setBusy] = useState(false)
  const close = (_e, reason) => {
    if (reason === 'clickaway') return
    maintainedStore.setStopped(null)
    setAfter('')
  }
  async function undo() {
    setBusy(true)
    try {
      const r = await undoStop(shareId, stopped.noteIds)
      maintainedStore.setStopped(null)
      setAfter(resumedWords({ agents: stopped.agents, done: r.done.length, kept: r.refused.length }) || 'That didn’t work. Try again.')
    } finally { setBusy(false) }
  }
  const words = stopped ? stoppedWords(stopped) : after
  return (
    <Snackbar open={Boolean(words)} onClose={close} autoHideDuration={after ? 6000 : 12000} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      message={<span data-recipe-stopped="">{words}</span>}
      action={stopped?.noteIds?.length ? <Button size="small" color="inherit" disabled={busy} onClick={undo} data-recipe-undo="">Undo</Button> : null} />
  )
}

StoppedUndo.propTypes = { slate: PropTypes.object }
