// The header's Feedback button, on every page and on the canvas toolbar: one click to Send feedback
// (FeedbackDialog.jsx, through feedbackOpenAtom), for everyone. Someone not signed in (a viewer of a public slate, a
// sign-in page) gets the same dialog, not a link that leaves the page: they become a guest when they press Send.
import React from 'react'
import { useSetAtom } from 'jotai'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined'
import { feedbackOpenAtom } from '../../jotai/atoms'
import { FEEDBACK_WORDS } from '../../../api/common/feedback-words.mjs'

export default function FeedbackButton({ size = 'medium' }) {
  const open = useSetAtom(feedbackOpenAtom)
  return <Tooltip title={FEEDBACK_WORDS.title}>
    <IconButton color="inherit" size={size} aria-label={FEEDBACK_WORDS.title} aria-haspopup="dialog" onClick={() => open({ via: 'app' })}
      data-feedback-button="dialog"><RateReviewOutlinedIcon fontSize="small" /></IconButton>
  </Tooltip>
}
