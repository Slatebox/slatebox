// What slatebox.com/privacy/ says of the counts in web/app/imports/api/common/own-counts.mjs, word for word, and which words
// speak for which count. A new count needs its words here (scripts/own-counts.test.mjs goes red without them), and the site is
// not published while its page lacks a sentence that stands here on main (tests/own-counts-privacy.mjs in the site's repository).
export const PRIVACY_SENTENCES = Object.freeze([
  'We also count, as totals by day without your account: videos started, finished, stopped or failed (shape, rough length and file size, and a one-word reason), copies opened of shared presentations with the label above, changes kept or discarded in Ask Slatebox, requests it could not carry out and pages that broke, each by a one-word reason.',
  'With your account we note only whether you ever kept or discarded a change, had a request it could not carry out or met a broken page, and which kind, never when, how often or what it was about.',
  'With Do Not Track or Global Privacy Control on, none of this is counted.',
  'A self-hosted server keeps its own daily totals of these in its own database, and they never reach us.',
  'New accounts and guests are counted as totals by day, by label and device type, without an account ID.',
])

/** step → the words in the first sentence (the day's totals). */
export const SAID_BY_DAY = Object.freeze({
  'video-started': 'videos started', 'video-finished': 'finished', 'video-failed': 'stopped or failed',
  'deck-copy': 'copies opened of shared presentations', 'agent-kept': 'changes kept', 'agent-discarded': 'discarded in Ask Slatebox',
  'agent-refused': 'requests it could not carry out', 'page-broke': 'pages that broke',
})
/** step → the words in the last (new-people.mjs, Slatebox Cloud only). */
export const SAID_OF_NEW_PEOPLE = Object.freeze({ 'new-account': 'New accounts', 'new-guest': 'guests' })
/** step → the words in the second (what an account's row remembers as "ever"). */
export const SAID_OF_ACCOUNT = Object.freeze({
  'agent-kept': 'ever kept', 'agent-discarded': 'discarded a change', 'agent-refused': 'had a request it could not carry out', 'page-broke': 'met a broken page',
})
