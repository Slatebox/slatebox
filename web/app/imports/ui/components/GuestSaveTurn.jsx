import React, { useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useSaveYourWork } from './saveYourWork'
import RefusalWords from './RefusalWords'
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
// onSave(): told of the press, before the dialog opens. asked: what they had written, whose language the reason is said in.
export default function GuestSaveTurn({ reason, agentLimit, onSave, asked = null }) {
  const saveYourWork = useSaveYourWork()
  return <Box data-guest-save="" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
    <Typography variant="body2" component="span" sx={{ display: 'block', lineHeight: 1.5 }}><RefusalWords message={reason} asked={asked} /></Typography>
    <Box><Button size="small" variant="contained" data-guest-save-action="" sx={{ textTransform: 'none' }}
      onClick={() => {
        onSave?.()
        if (agentLimit) reportPrompt('agent-limit', 'clicked', 'sign-up')
        saveYourWork({ message: SAVE_TO_ASK_MESSAGE, returnAfterSave: true })
      }}><RefusalWords message="Save your work" asked={asked} /></Button></Box>
  </Box>
}
