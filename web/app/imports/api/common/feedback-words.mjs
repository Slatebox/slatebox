// Send feedback's words (feedback.mjs re-exports them): the header's Feedback button needs only its title, so the first
// load carries these without the feedback rules (perf/eager-headroom-1218).
// The words the dialog and the admin page use (one place, so the tests read them).
// eslint-disable-next-line import/prefer-default-export
export const FEEDBACK_WORDS = Object.freeze({
  title: 'Send feedback',
  placeholder: 'An idea, a problem, or a question. What would make Slatebox better for you?',
  toSlatebox: 'Send to Slatebox',
  toAdmin: 'Send to my admin',
  selfHostLine: 'This goes to the Slatebox team, not your admin.',
  shot: 'Attach a picture of this slate',
  contact: 'OK to contact me',
  unreachable: "Couldn't reach Slatebox. Send it to your admin instead?",
  thanks: 'Thanks. Your feedback was sent.',
  thanksSlatebox: 'Thanks. Sent to the Slatebox team.',
  thanksAdmin: 'Thanks. Sent to your admin.',
  thanksKept: 'Saved in Admin > Feedback on this server.',
  adminLine: 'Send to my admin: it stays on this server, in Admin > Feedback.',
  keepHere: 'Keep it here',
  shotGoes: 'The picture goes too.',
  installGoes: "This server's install id goes with it, because this install is registered with Slatebox.",
  notFeedback: 'No, do it on the slate',
})
