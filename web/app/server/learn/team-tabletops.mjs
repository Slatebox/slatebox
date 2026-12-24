import { TABLETOPS, TABLETOP_BASE } from '../../imports/api/common/learn/team-tabletops.mjs'
import { LearnError } from './keys.mjs'

// Invented tabletop events. Only the facilitator releases these into a live round.
const updates = {
  identity: [
    '08:10 · An administrator denies a sign-in that overlaps a maintenance window. Who verifies the alert and opens an incident?',
    '08:18 · The session approved two permission changes. Suspending all admins would stall support. What do you restrict and what records do you preserve?',
    '08:40 · A customer asks if their workspace was opened. The activity report is delayed. Draft a reply with a next update time.',
    '09:30 · The administrator has a new login. Which sessions and grants still need review, and who signs off on restoring privileges?',
  ],
  export: [
    '09:00 · A client reports another company’s name in a weekly export. What sample and delivery records establish scope without sharing more data?',
    '09:12 · The link is disabled, but two attachments went out and the next batch is queued. What stops now and who documents receipts?',
    '09:35 · One recipient confirms deletion. Another is unreachable. Who reviews commitments, and what facts can support share today?',
    '11:00 · A corrected batch is ready. Name a recipient check, an independent reviewer and a condition for resuming delivery.',
  ],
  supplier: [
    '10:05 · A ticketing provider reports unauthorized access. Its affected dates overlap your integration. Who inventories the shared data?',
    '10:25 · Disconnecting would strand urgent tickets. Choose a containment boundary and a temporary intake route with an owner.',
    '11:20 · The vendor narrows the dates but cannot confirm your tenant. What do customers hear and what records do you request?',
    '15:00 · The vendor posts an all-clear. Decide what independent checks and backlog reconciliation must precede reconnection.',
  ],
  restore: [
    '06:30 · Several orders changed overnight without an approved job. Who declares an incident and protects the original records?',
    '06:55 · The last trusted snapshot predates the team’s recovery point target. Decide whether orders can continue and record the tradeoff.',
    '07:40 · A simulated restore is missing 46 orders. What is the impact against your recovery time target and who updates customers?',
    '08:25 · Totals match after replay, but three order IDs differ. Name the reconciliation evidence and approver needed to reopen.',
  ],
  release: [
    '13:05 · A customer sees another tenant’s project title after deployment. Which release and access records would you preserve?',
    '13:14 · A rollback also removes an urgent fix. Pick a way to limit exposure and name the person who can authorize the change.',
    '13:32 · Support has three reports in one region. What can you confirm, who assesses obligations and when is the next update?',
    '14:10 · The patch passes a single-account test. Specify the tenant boundary tests and monitoring needed before expanding traffic.',
  ],
  logging: [
    '01:20 · The monitoring dashboard is green, but no administrator events have arrived for 40 minutes. How would you verify the gap?',
    '01:40 · The team finds an unrecognized change during that window. Which privileged operations pause and how will you record exceptions?',
    '02:00 · A customer needs an incident timeline. Identify independent records and separate verified events from assumptions.',
    '03:05 · New events arrive again. How do you test alert delivery, account for missing history and assign the remaining investigation?',
  ],
  offboarding: [
    '16:15 · A contractor left on Friday. A shared workspace still shows their account as active. Which owner confirms the access cutoff?',
    '16:32 · The account also owns the nightly import. Decide what to revoke now and how to preserve the job’s history.',
    '17:10 · The account downloaded a file after the cutoff. Which records establish who was affected and who coordinates outreach?',
    '18:00 · The import has a new owner. How will you verify revocation across connected apps, test the job and close the exception?',
  ],
  billing: [
    '11:30 · A customer disputes a payout destination change. The next batch closes at noon. Which existing contact can confirm the request?',
    '11:38 · The approval log names a manager who is away. What do you freeze, what do you preserve and who has authority?',
    '11:52 · A second customer reports the same issue. Decide whether to widen the hold and draft a customer update without bank details.',
    '13:20 · Finance has reconciled all but one payout. What separate approvals and monitoring allow a partial restart?',
  ],
  device: [
    '07:15 · An employee reports a missing laptop after a client visit. What asset, sign-in and local storage records establish the risk?',
    '07:28 · The device is offline and its protection status is stale. What access can you limit now and how will you log the action?',
    '08:10 · A client asks whether offline files were present. Who checks data scope and what can be communicated before confirmation?',
    '10:30 · The laptop has been found outside the office. Set conditions for safe reissue, restoring access and checking for unusual activity.',
  ],
  agent: [
    '09:05 · An automated meeting digest quotes a restricted ticket in a shared channel. Who pauses the workflow and preserves the run record?',
    '09:16 · Two other channels received digests and another run is scheduled. Which destinations and permissions need immediate review?',
    '09:45 · A guest may have received an email copy. Draft an update that states the known reach and who will resolve uncertainty.',
    '11:15 · A narrower permission set is ready. Choose a synthetic test, a human reviewer and a stop condition for the first resumed run.',
  ],
}

export function tabletopEntry(item, id) {
  const scenario = TABLETOPS.find(s => s.id === id)
  if (item._id !== TABLETOP_BASE || item.origin !== 'builtin' || !scenario)
    throw new LearnError(400, 'invalid_request', 'Choose a listed team tabletop.')
  const { title, objective, roles } = scenario
  const prompt = 'Simulation only. Use your incident plan. '+objective+' For each update, propose a move, reveal ideas and vote. Record the decision and why.'
  return {
    slug: 'tabletop-'+id,
    course: {
      title, summary: objective+' Allow five minutes per update. Record plan version, scope, gaps, owners and due dates in the after-action report. This rehearsal can support SOC 2 CC7.4 and CC7.5 evidence. Verify technical recovery separately.',
      level: 'core', minutes: 30, completion: { passMark: 80 },
      badge: { name: title, color: '#195448', criteria: 'Personally submitted an idea or vote in a live simulation with two or more people contributing and a team vote on every update. Records participation only.' },
    },
    steps: [{ stepId: 'brief', title: 'Before the rehearsal', kind: 'read', notes: [
      objective+' Use fictional details only. Name the service in scope and the version of your incident response plan.',
      'Choose a facilitator. Share this project with your team and open the exercise together. Sign in for a named record. Everyone, including the facilitator, should select Join. For credit, submit your own idea or vote. Agent activity earns no credit.',
      'Cover these responsibilities together. '+roles.join(', ')+'. Have extra participants act as reviewers. Start a huddle if available.',
      'Choose First update. Submit ideas privately, reveal them and vote. Close the vote to show results. Allow five minutes per round.',
      'After each vote, record the decision, reason and time. Note any difference between the vote and the incident lead’s decision.',
      'Debrief before ending. Review gaps, owners, deadlines and retest dates. Ask a team admin to sign off in Team settings → Data → Compliance evidence.',
    ] }, { stepId: 'drill-'+id, title, kind: 'exercise', required: true,
      exercise: { title, teamDrill: true, template: 'incident-tabletop', mode: 'live', minPeople: 2, prompt, roles, injects: updates[id] } }],
  }
}
