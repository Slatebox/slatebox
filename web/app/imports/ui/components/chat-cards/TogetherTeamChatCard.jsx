import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Typography } from '@mui/material'
import CONSTANTS from '../../../api/common/constants'
import TogetherTeamCard from '../TogetherTeamCard'

/**
 * Ask Slatebox's "add everyone here to my team" / "make a project for this" (chat-intents/team.mjs): the same card the
 * owner gets on the canvas, read with team.fromSlate in mode "preview" (who is here now; saves nothing). Its buttons run
 * team.fromSlate, as the canvas card's do. Not the slate's owner, or no one else here: the server's words, as the reply.
 */
export default function TogetherTeamChatCard({ intent, shareId, onSettled }) {
  const focus = intent?.args?.focus === 'project' ? 'project' : 'team'
  const [data, setData] = useState(null)
  const [words, setWords] = useState('')
  useEffect(() => {
    let live = true
    if (!shareId) { setWords('Open the slate first, then ask again.'); return undefined }
    Meteor.callAsync(CONSTANTS.methods.team.fromSlate, { shareId, mode: 'preview', team: true, project: focus === 'project' })
      .then((plan) => {
        if (!live) return
        if (focus === 'team' && !plan?.people?.length) { setWords('No one else is on this slate right now. Share it, and once someone joins you can add them to your team.'); return }
        setData({ view: 'owner', count: plan.count, people: plan.people || [], addTeam: plan.team ? plan.team.canInvite !== false : true })
      })
      .catch((error) => { if (live) setWords(error?.reason || error?.message || 'That did not work. Try again.') })
    return () => { live = false }
  }, [shareId, focus])
  if (words) return (
    <Typography variant="body2" role="status" sx={{
      color: "text.secondary"
    }}>{words}</Typography>
  );
  if (!data) return (
    <Typography variant="body2" sx={{
      color: "text.secondary"
    }}>Checking who is here…</Typography>
  );
  return <TogetherTeamCard shareId={shareId} data={data} focus={focus} onSettled={onSettled} elevation={0} />
}
