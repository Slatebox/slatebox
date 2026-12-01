import React, { useEffect, useRef } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Box, Button, Typography } from '@mui/material'
import { useSaveYourWork } from './AccountMenu'
import { SAVE_TO_ASK_MESSAGE, savedSince } from '../../api/common/guest-save.mjs'
import { reportPrompt } from './billing/report-prompt'

/**
 * Runs a guest's refused request again, once, when the guest becomes a member (Save your work).
 * pending: the refusal kept with its message, or null; rerun(pending) sends it again.
 */
export function useRerunWhenSaved(pending, rerun) {
  const anonymous = useTracker(() => Meteor.user()?.isAnonymous ?? null, [])
  const before = useRef(anonymous)
  const ran = useRef(null)
  useEffect(() => {
    const was = before.current
    before.current = anonymous
    if (!pending || ran.current === pending || !savedSince(was, anonymous)) return
    ran.current = pending
    rerun(pending)
  }, [anonymous, pending])
}

// The guest refusal inside a chat's own message: the reason, then Save your work (the registration dialog).
// agentLimit: today's free agent requests are used up (the refusal's details.allowance), so the paid funnel counts the click.
export default function GuestSaveTurn({ reason, agentLimit }) {
  const saveYourWork = useSaveYourWork()
  return <Box data-guest-save="" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
    <Typography variant="body2" component="span" sx={{ display: 'block', lineHeight: 1.5 }}>{reason}</Typography>
    <Box><Button size="small" variant="contained" data-guest-save-action="" sx={{ textTransform: 'none' }}
      onClick={() => {
        if (agentLimit) reportPrompt('agent-limit', 'clicked', 'sign-up')
        saveYourWork({ message: SAVE_TO_ASK_MESSAGE, returnAfterSave: true })
      }}>Save your work</Button></Box>
  </Box>
}

GuestSaveTurn.propTypes = { reason: PropTypes.string.isRequired, agentLimit: PropTypes.bool.isRequired }
