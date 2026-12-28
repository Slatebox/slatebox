// What the "Disconnect this app?" dialog says goes and stays (ui/components/profile/DisconnectAppDialog.jsx). It is what
// server/connections/forget.mjs does: change them together (scripts/disconnect-app-dialog.test.mjs).

/**
 * Whether a disconnect removes what the app left (settings.connections.forgetOnEnd, told to the page by
 * server/connections/meteor.js). Off: nothing is removed, so Disconnect asks nothing and promises nothing.
 */
export const disconnectForgets = () => globalThis.Meteor?.settings?.public?.connections?.forgetOnEnd === true

export const DISCONNECT_APP = Object.freeze({
  title: (name) => `Disconnect ${name || 'this app'}?`,
  lede: 'Its access ends at once. This is what happens to what it left in Slatebox:',
  goesTitle: 'Removed',
  goes: Object.freeze([
    'The receipts of the changes it made. The changes stay, but they can no longer be undone from those receipts.',
    'Its suggestions that nobody kept.',
    'The tasks it asked for, the records of its runs, and the answers kept for its retries.',
    'Course drafts it started and nobody else worked on, unless they were published, with the pages and files read for them.',
    'Invitations and approvals it left waiting for you.',
  ]),
  staysTitle: 'Stays',
  stays: Object.freeze([
    'Your slates and notes, comments, presentations, published courses, and suggestions somebody kept.',
    'What you wrote yourself in a task it asked for. The task is closed.',
    'Share links it opened. They stay open until you close them in each slate\'s Share.',
    'Entries in a team\'s activity log. That is the team\'s record, and each one stays for 365 days.',
  ]),
  after: 'What is removed can\'t be brought back. You can connect the app again at any time.',
  confirm: 'Disconnect',
  cancel: 'Cancel',
})
