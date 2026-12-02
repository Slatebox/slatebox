// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What /integrations/zoom/installed shows (enterprise/client/ZoomInstalled.jsx), as data: Slatebox
// added from Zoom's side (the Zoom App Marketplace's Add button, or the listing's Direct Install URL)
// lands here after Allow, with the install's flow id (enterprise/server/zoom-install.mjs).
//   no-flow   no install to finish (an old or hand-typed link): connect from Integrations
//   wait      Meteor is still signing someone in
//   sign-in   signed out, or a guest: make a free account (the form opens here) or sign in
//   checking  a saved account: checking the install is this browser's (GET /connectors/oauth/claim)
//   confirm   a saved account: "Connect Zoom to your account X?" with a Connect button. Nothing is
//             connected until it is pressed, so a link someone else sent never links their Zoom to
//             this account by itself.
//   claiming  Connect was pressed: the install is being finished
//   done      finished: choose what the Zoom agent may read, and what to do next
//   refused   the claim was refused (too late, another browser, already finished), in plain words
export const FLOW = /^f[A-Za-z0-9_-]{20,64}$/

export const ZOOM_INSTALLED_WORDS = Object.freeze({
  titleAdded: 'Slatebox is added to Zoom',
  titleDone: 'Zoom is connected',
  titleRefused: 'Zoom isn\'t connected yet',
  titleNoFlow: 'Connect Zoom from Integrations',
  signInLine: 'One more step: create your Slatebox account, or sign in, to finish connecting Zoom.',
  freeLine: 'Slatebox is free and open source.',
  claimingLine: 'Finishing…',
  checkingLine: 'Checking the install…',
  titleConfirm: 'Connect Zoom to this account?',
  confirmLine: (account) => `Connect the Zoom account you just allowed to ${account ? `your Slatebox account ${account}` : 'the Slatebox account you are signed in to'}?`,
  confirmNote: 'Only connect it if you just added Slatebox in Zoom yourself.',
  connect: 'Connect',
  finishing: 'Finishing',
  doneLine: 'Slatebox is connected to your Zoom account. Here is what you can do now:',
  nextSteps: Object.freeze([
    'Choose what the Zoom agent may read: your meetings, recordings and notes. It only reads; it never changes anything in Zoom.',
    'Turn a past Zoom meeting into a slate: on a slate, choose + › Listen to a call › Zoom.',
    'Where listening inside Zoom is on for you: in a Zoom meeting, open Apps and choose Slatebox to build a slate as people talk.',
  ]),
  chooseTools: 'Choose what Zoom may read',
  noFlowLine: 'This page finishes adding Slatebox from Zoom. To connect Zoom, open Integrations and choose Zoom.',
  makeAccount: 'Create an account',
  signIn: 'Sign in',
  openSlates: 'Open my slates',
  openIntegrations: 'Open Integrations',
  accountMessage: 'Create your account to finish connecting Zoom.',
  accountFailed: 'Your account could not be started. Check your connection and try again.',
  failed: 'That didn\'t finish. Add Slatebox to Zoom again.',
  helpLead: 'Help and privacy:',
  helpLink: 'Slatebox for Zoom',
})

// Integrations, opened on the Zoom card's next step (IntegrationsPage ?connect=zoom)
export const ZOOM_CHOOSE_PATH = '/integrations?connect=zoom'
export const ZOOM_HELP_URL = 'https://docs.slatebox.com/using-slatebox/zoom/'

const W = ZOOM_INSTALLED_WORDS

const accountOf = (user) => (typeof user?.emails?.[0]?.address === 'string' ? user.emails[0].address : '')

/**
 * flowId: the page's ?flow=; user: Meteor.user() (null when signed out; isAnonymous for a guest);
 * loggingIn; preview: null while it is read, { ok: true } or { ok: false, message } (the GET);
 * confirmed: Connect was pressed; outcome: null before the claim, { ok } or { ok: false, code,
 * message } after. → { kind, title, lines }
 */
export function zoomInstalledView({ flowId, user, loggingIn = false, preview = null, confirmed = false, outcome = null }) {
  if (!FLOW.test(String(flowId || ''))) return { kind: 'no-flow', title: W.titleNoFlow, lines: [W.noFlowLine] }
  if (outcome?.ok) return { kind: 'done', title: W.titleDone, lines: [W.doneLine] }
  if (outcome && !outcome.ok) return { kind: 'refused', title: W.titleRefused, lines: [outcome.message || W.failed] }
  if (loggingIn) return { kind: 'wait', title: W.titleAdded, lines: [] }
  if (!user || user.isAnonymous) return { kind: 'sign-in', title: W.titleAdded, lines: [W.signInLine, W.freeLine] }
  if (confirmed) return { kind: 'claiming', title: W.titleAdded, lines: [W.claimingLine] }
  if (!preview) return { kind: 'checking', title: W.titleAdded, lines: [W.checkingLine] }
  if (preview.ok === false) return { kind: 'refused', title: W.titleRefused, lines: [preview.message || W.failed] }
  return { kind: 'confirm', title: W.titleConfirm, lines: [W.confirmLine(accountOf(user)), W.confirmNote] }
}
