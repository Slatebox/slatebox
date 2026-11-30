// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What /integrations/slack/installed shows (enterprise/client/SlackInstalled.jsx), as data: Add to
// Slack begun at Slack lands here after Allow, with the install's flow id.
//   no-flow   no install to finish (an old or hand-typed link): connect from Integrations
//   wait      Meteor is still signing someone in
//   sign-in   signed out, or a guest: make a free account (the form opens here) or sign in
//   claiming  a saved account: the install is being finished
//   done      finished: what to do next in Slack and on a slate
//   refused   the claim was refused (too late, another browser, already finished), in plain words
export const FLOW = /^f[A-Za-z0-9_-]{20,64}$/

export const SLACK_INSTALLED_WORDS = Object.freeze({
  titleAdded: 'Slatebox is added to Slack',
  titleDone: 'Slack is connected',
  titleRefused: 'Slack isn\'t connected yet',
  titleNoFlow: 'Connect Slack from Integrations',
  signInLine: 'One more step: create your Slatebox account, or sign in, to finish connecting Slack.',
  freeLine: 'Slatebox is free and open source.',
  claimingLine: 'Finishing…',
  finishing: 'Finishing',
  doneLine: (workspace) => `Slatebox is connected to ${workspace || 'your Slack workspace'}. Here is what you can do now:`,
  nextSteps: Object.freeze([
    'In Slack, open the ⋯ menu on any message and choose Send to slate. It lands on the slate you pick as a suggestion you keep or discard.',
    'In Slack, type /slatebox and a slate\'s name to find it. Type /slatebox help to see everything.',
    'On a slate, invite the Slack agent and ask about your channels and threads. It can post to Slack only after you approve each message.',
  ]),
  noFlowLine: 'This page finishes Add to Slack. To connect Slack, open Integrations and choose Slack.',
  makeAccount: 'Create an account',
  signIn: 'Sign in',
  openSlates: 'Open my slates',
  openIntegrations: 'Open Integrations',
  accountMessage: 'Create your account to finish connecting Slack.',
  accountFailed: 'Your account could not be started. Check your connection and try again.',
  failed: 'That didn\'t finish. Add Slatebox to Slack again.',
  helpLead: 'Help and privacy:',
  helpLink: 'Slatebox for Slack',
})

const W = SLACK_INSTALLED_WORDS

/**
 * flowId: the page's ?flow=; user: Meteor.user() (null when signed out; isAnonymous for a guest);
 * loggingIn; outcome: null before the claim, { ok, workspace } or { ok: false, code, message } after.
 * → { kind, title, lines }
 */
export function slackInstalledView({ flowId, user, loggingIn = false, outcome = null }) {
  if (!FLOW.test(String(flowId || ''))) return { kind: 'no-flow', title: W.titleNoFlow, lines: [W.noFlowLine] }
  if (outcome?.ok) return { kind: 'done', title: W.titleDone, lines: [W.doneLine(outcome.workspace)] }
  if (outcome && !outcome.ok) return { kind: 'refused', title: W.titleRefused, lines: [outcome.message || W.failed] }
  if (loggingIn) return { kind: 'wait', title: W.titleAdded, lines: [] }
  if (!user || user.isAnonymous) return { kind: 'sign-in', title: W.titleAdded, lines: [W.signInLine, W.freeLine] }
  return { kind: 'claiming', title: W.titleAdded, lines: [W.claimingLine] }
}
