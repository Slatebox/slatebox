// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Tell the room: copies the notice for the call's chat (who started the agent, the notice page,
// the slate, how to keep out) and says when it was told. Start stays off until it is clicked
// (live-ui-model.mjs dialogState); the time goes to live.open as toldAt. Where the clipboard is not
// allowed, the notice shows selected for the person to copy themselves.
import React, { useRef, useState } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { UI_WORDS, liveWords } from '../../common/live/words.mjs'

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export default function TellTheRoom({ text, told, onTold, label = liveWords().tellTheRoom, hint = liveWords().tellTheRoomHint }) {
  const [copied, setCopied] = useState(null)
  const field = useRef(null)
  async function tell() {
    // clicking is telling: the notice is copied, or shown to copy by hand
    onTold(Date.now())
    const ok = await copyText(text)
    setCopied(ok)
    if (!ok) setTimeout(() => field.current?.select?.(), 0)
  }
  return (
    <Box sx={{ display: 'grid', gap: 1 }}>
      {hint && <Typography variant="body2" color="text.secondary">{hint}</Typography>}
      <Button variant={told ? 'outlined' : 'contained'} onClick={tell} sx={{ justifySelf: 'start' }} data-live-tell="">
        {told ? UI_WORDS.tellAgain : label}
      </Button>
      {copied !== null && (
        <Typography role="status" variant="body2">{copied ? UI_WORDS.told : UI_WORDS.copyFailed}</Typography>
      )}
      {copied !== null && (
        <TextField inputRef={field} label={UI_WORDS.noticeLabel} value={text} multiline minRows={2} size="small"
          slotProps={{ input: { readOnly: true } }} onFocus={(e) => e.target.select()} />
      )}
    </Box>
  )
}

TellTheRoom.propTypes = {
  text: PropTypes.string.isRequired,
  told: PropTypes.bool,
  onTold: PropTypes.func.isRequired,
  label: PropTypes.string,
  hint: PropTypes.string,
}
