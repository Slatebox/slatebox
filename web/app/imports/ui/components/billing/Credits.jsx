import { agentCountNote } from './agent-count.mjs'
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom } from 'jotai'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { isStudentAccount } from '../../../api/common/classroom.mjs'
import { allowance } from '../../jotai/atoms'
import Balance from './Balance'
import OwnKeys from './OwnKeys'
import SendConfirmation from './SendConfirmation'
import ProPanel from './ProPanel'
import { callsLeftText } from './money'
import { amountUsable } from '../../../api/billing/included.mjs'
import { AccountNote, AccountPanel, AccountSection, FinePrint, SPACE } from '../../common/AccountLayout'

// Profile → Credits: Slatebox Pro, plain sentences about what is left this month, the balance
// and own keys where they are on (summary.ownKeysAvailable, own-keys.mjs): optional, free to use,
// and a request one of them serves spends no Slatebox credits. Where Pro is never needed (settings.free.proRequiredFrom 'never': self-host), the
// month's amount is free for everyone signed in and is shown as such.
export default function Credits() {
  // a student account (Slatebox Classes) has nothing to buy here: /credits says so plainly, with no offer
  if (isStudentAccount(Meteor.user())) return <Typography data-student-credits="">Your school looks after this account. There is nothing to pay for.</Typography>
  return <CreditsPanel />
}

function CreditsPanel() {
  const [summary, setSummary] = useState(null)
  const [shared, setAllowance] = useAtom(allowance)

  const load = async () => {
    const next = await Meteor.callAsync(CONSTANTS.methods.meter.summary).catch(() => null)
    setSummary(next)
    setAllowance(next)
  }
  useEffect(() => { load() }, [])

  // The return from a payment that left the page (?topup=cs_…) opens the pay sheet's Welcome
  // (billing/pay/PaySheetHost.jsx). A payment in the sheet refreshes the shared summary, and this
  // page follows it.
  useEffect(() => { if (shared && shared !== summary && shared.metered !== undefined) setSummary(shared) }, [shared])

  if (!summary) return null
  if (!summary.metered) return <Typography>This server has no limits on the agent or calls.</Typography>

  let heading = 'Free this month'
  if (summary.pro) heading = 'Pro credits this month'
  else if (summary.needsPro) heading = 'Included agent use and calls'
  // with the free agent allowance shown above it, the rest is what comes past it
  const pastFree = summary.agentAllowance ? 'Past that, the' : 'The'
  const aiLine = summary.aiMonthUsedUp
    ? `Agent: this month's ${summary.pro ? 'Pro credits for the agent are' : 'free agent use is'} used up.`
    : `Agent: ${summary.aiLeftToday} of ${summary.aiPerDay} drafts left today.`
  return (
    <AccountPanel>
      {/* Slatebox Pro shows where it is needed (Cloud: settings 'now'), on sale, or held */}
      {(summary.needsPro || summary.proAvailable || summary.proState || summary.education) && (
        <ProPanel summary={summary} onChange={load} />
      )}
      <AccountSection title={heading}>
        {!summary.included ? (<>
          {/* the free agent allowance (server/metering/agent-allowance.mjs): what is free today and what is left */}
          {summary.agentAllowance && (
            <Typography data-agent-allowance="">
              Free every day: {summary.agentAllowance.perDay} agent requests on Slatebox’s own models. {summary.agentAllowance.words} {agentCountNote(summary.agentAllowance)}
            </Typography>
          )}
          <Typography>
            {summary.ownKeysAvailable
              ? `${pastFree} agent on Slatebox’s own models, image search and image generation, and calls you start come with Slatebox Pro, or are paid from your balance. Or use your own model and call keys: optional, free to use, and they spend no Slatebox credits. Joining someone else’s call uses nothing of yours.`
              : `${pastFree} agent, image search and image generation, and calls you start come with Slatebox Pro, or are paid from your balance. Joining someone else’s call uses nothing of yours.`}
          </Typography>
        </>) : (<>
          {!summary.emailVerified && (
            <AccountNote>
              <Typography data-credits-confirm="">
                {amountUsable(summary)
                  ? 'Your plan is on. Confirm your email address when you can, so receipts and sign-in links reach you.'
                  : 'Confirm your email address to use the free amount each month. Until then, none of it is available.'}
              </Typography>
              <Box sx={{ pt: SPACE.tight }}><SendConfirmation onConfirmed={load} /></Box>
            </AccountNote>
          )}
          <Box>
            <Typography>{aiLine}</Typography>
            <Typography>
              Calls you start: {callsLeftText({ voice: summary.voiceHoursLeft, video: summary.videoHoursLeft })}.
            </Typography>
          </Box>
          <FinePrint>{summary.partMonth ? 'This month’s amounts are for the days you have Slatebox Pro this month. ' : ''}Joining someone else’s call uses nothing of yours. {summary.pro ? 'Pro credits' : 'Free amounts'} start again on {summary.resetsOn} and don’t carry over.</FinePrint>
          {summary.stageNote && <FinePrint>{summary.stageNote}</FinePrint>}
        </>)}
      </AccountSection>
      <Balance wallet="me" summary={summary} onChange={load} />
      {summary.ownKeysAvailable && (
        <AccountSection title="Use your own key">
          <OwnKeys owner="me" onChange={load} />
        </AccountSection>
      )}
    </AccountPanel>
  )
}
