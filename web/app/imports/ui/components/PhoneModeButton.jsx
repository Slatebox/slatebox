import React from 'react'
import Button from '@mui/material/Button'
import EditOutlined from '@mui/icons-material/EditOutlined'
import Check from '@mui/icons-material/Check'
import { PHONE_MODE_COPY } from '../common/phoneView.mjs'

// A phone's view mode and edit mode (phoneView.mjs): Edit in view mode turns on full editing, Done
// goes back to view mode. In the bar under the canvas, at the thumb's end of the screen.
export default function PhoneModeButton({ editing, onChange }) {
  return <Button data-phone-mode={editing ? 'edit' : 'view'} variant={editing ? 'outlined' : 'contained'} color="primary"
    aria-label={editing ? PHONE_MODE_COPY.doneHint : PHONE_MODE_COPY.editHint} title={editing ? PHONE_MODE_COPY.doneHint : PHONE_MODE_COPY.editHint}
    startIcon={editing ? <Check /> : <EditOutlined />} onClick={() => onChange(!editing)}
    sx={{ fontWeight: 700, textTransform: 'none', fontSize: 16, minHeight: 44, minWidth: 88, borderRadius: 22, flex: 'none', ml: 'auto' }}>
    {editing ? PHONE_MODE_COPY.done : PHONE_MODE_COPY.edit}
  </Button>
}
