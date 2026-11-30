// The header's Feedback button, on every page and on the canvas toolbar: one click to Send feedback
// (FeedbackDialog.jsx, through feedbackOpenAtom). Someone not signed in (a sign-in page, a viewer of a
// shared slate) gets the contact form on slatebox.com instead, which reaches the Slatebox team.
import React from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined'
import { feedbackOpenAtom } from '../../jotai/atoms'
import { FEEDBACK_SIGNED_OUT } from '../../common/supportLinks.mjs'
import { FEEDBACK_WORDS } from '../../../api/common/feedback.mjs'

export default function FeedbackButton({ size = 'medium' }) {
  const signedIn = useTracker(() => Boolean(Meteor.userId()), [])
  const open = useSetAtom(feedbackOpenAtom)
  if (!signedIn) {
    return <Tooltip title={FEEDBACK_SIGNED_OUT.label}>
      <IconButton color="inherit" size={size} component="a" href={FEEDBACK_SIGNED_OUT.href} target="_blank" rel="noopener noreferrer"
        aria-label={FEEDBACK_SIGNED_OUT.label} data-feedback-button="contact"><RateReviewOutlinedIcon fontSize="small" /></IconButton>
    </Tooltip>
  }
  return <Tooltip title={FEEDBACK_WORDS.title}>
    <IconButton color="inherit" size={size} aria-label={FEEDBACK_WORDS.title} aria-haspopup="dialog" onClick={() => open({ via: 'app' })}
      data-feedback-button="dialog"><RateReviewOutlinedIcon fontSize="small" /></IconButton>
  </Tooltip>
}

FeedbackButton.propTypes = { size: PropTypes.oneOf(['small', 'medium']) }
