// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// After people resumed agents on the slate: one action that saves what the agent heard while they
// were paused, as one update Undo last takes back (live.catchUp).
import React from 'react'
import PropTypes from 'prop-types'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import { UI_WORDS } from '../../common/live/words.mjs'

export default function CatchUpPrompt({ onCatchUp }) {
  return (
    <Alert severity="info" role="status" data-live-catchup=""
      action={<Button color="inherit" size="small" onClick={onCatchUp}>{UI_WORDS.catchUpPrompt}</Button>}>
      {UI_WORDS.catchUpHint}
    </Alert>
  )
}

CatchUpPrompt.propTypes = { onCatchUp: PropTypes.func.isRequired }
