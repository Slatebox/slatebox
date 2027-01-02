import React from 'react'
import Button from '@mui/material/Button'
import EditOutlined from '@mui/icons-material/EditOutlined'
import ChatBubbleOutline from '@mui/icons-material/ChatBubbleOutline'
import Check from '@mui/icons-material/Check'
import { PHONE_MODE_COPY } from '../common/phoneView.mjs'

// A phone's view mode and edit mode (phoneView.mjs): Edit in view mode turns on full editing, Done
// goes back to view mode. On a board shared by its edit link, for someone who has not joined it yet, the same button says
// Join to edit: one tap joins and starts editing (it was Edit, then Join to edit in a strip above). In the bar under the canvas, at the thumb's end of the screen.
// `onComment`: someone who may comment and not edit. Comment stands in Edit's place and starts one; Done as before.
export default function PhoneModeButton({ editing, onChange, onComment = null, onJoin = null, joining = false }) {
  const joins = Boolean(onJoin) && !editing
  if (joins || joining) return <Button data-phone-mode="join" variant="contained" color="primary" disabled={joining} startIcon={<EditOutlined />}
    onClick={() => { onChange(true); onJoin?.() }}
    sx={{ fontWeight: 700, textTransform: 'none', fontSize: 16, minHeight: 44, minWidth: 88, borderRadius: 22, flex: 'none', ml: 'auto' }}>
    {joining ? PHONE_MODE_COPY.joining : PHONE_MODE_COPY.join}
  </Button>
  const Icon = onComment ? ChatBubbleOutline : EditOutlined
  const words = onComment ? PHONE_MODE_COPY.comment : PHONE_MODE_COPY.edit
  const hint = editing ? (onComment ? PHONE_MODE_COPY.commentDoneHint : PHONE_MODE_COPY.doneHint)
    : (onComment ? PHONE_MODE_COPY.commentHint : PHONE_MODE_COPY.editHint)
  return <Button data-phone-mode={editing ? 'edit' : 'view'} variant={editing ? 'outlined' : 'contained'} color="primary"
    aria-label={hint} title={hint}
    startIcon={editing ? <Check /> : <Icon />} onClick={() => (!editing && onComment ? onComment() : onChange(!editing))}
    sx={{ fontWeight: 700, textTransform: 'none', fontSize: 16, minHeight: 44, minWidth: 88, borderRadius: 22, flex: 'none', ml: 'auto' }}>
    {editing ? PHONE_MODE_COPY.done : words}
  </Button>
}
