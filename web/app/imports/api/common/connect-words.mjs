// Slatebox Cloud Connect's words (connect-protocol.mjs): the install's admin page, Cloud's Connected
// servers card, /device and the refusals. "Agent", not "AI"; US spelling; no prices anywhere (a
// self-hosted page links to slatebox.com for them). Checked by scripts/connect-copy.test.mjs.
import { CONNECT_NAME, CONNECT_VENDORS } from './connect-protocol.mjs'

export const PLANS_URL = 'https://slatebox.com/plans/'
export const PLANS_LABEL = 'See plans on slatebox.com'
export const DOCS_URL = 'https://slatebox.com/docs/cloud-connect'

export const CONNECT_WORDS = Object.freeze({
  title: CONNECT_NAME,
  intro: 'Pair this server with a Slatebox Cloud team. Your server stays where it is; your team on Slatebox Cloud covers what Connect adds.',
  adds: Object.freeze([
    'Connect vendor accounts through Slatebox\'s own reviewed apps, with nothing to register yourself',
    'Live listening and agent models with no keys to manage',
  ]),
  ownAppsStay: 'Your own apps stay free and keep working. An app you registered yourself always wins over Connect.',
  connectButton: 'Connect to Slatebox Cloud',
  approveOnCloud: 'Approve this server on Slatebox Cloud',
  fingerprint: 'Key fingerprint',
  waiting: 'Waiting for a team admin to approve on Slatebox Cloud…',
  paired: 'Paired with Slatebox Cloud',
  pairedBy: 'Paired by',
  lastContact: 'Last contact',
  disconnect: 'Disconnect',
  disconnectConfirm: 'Disconnect this server from Slatebox Cloud? Vendor accounts connected through Slatebox Cloud stop working here, and people connect them again with your own apps or after pairing again.',
  services: Object.freeze({
    models: 'Agent models from Slatebox Cloud',
    listen: 'Speech from Slatebox Cloud (Live listening)',
    broker: 'Vendor accounts through Slatebox\'s apps',
  }),
  throughCloud: 'through Slatebox Cloud',
  dataTitle: 'What passes through Slatebox Cloud',
  neverTitle: 'Never sent to Slatebox Cloud',
  usageTitle: 'This month',
  usageLine: (minutes, requests) => `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} of listening, ${requests} agent ${requests === 1 ? 'request' : 'requests'}`,
  errorsTitle: 'Recent relay errors',
  included: 'Live listening and agent models, paid through your Slatebox Cloud team',
  plans: PLANS_LABEL,
  renewing: 'Renewing through Slatebox Cloud…',
  unreachable: 'Slatebox Cloud can\'t be reached from this server. Check outbound https to app.slatebox.com.',
  allowanceUsedUp: 'Your Slatebox Cloud team\'s allowance is used up. A team admin can add more on slatebox.com.',
  removedByCloud: (date) => `This server was removed on Slatebox Cloud${date ? ` on ${date}` : ''}. Vendor accounts connected through Slatebox Cloud were disconnected here.`,
  suspended: 'Slatebox Cloud has paused this server. A team admin on Slatebox Cloud can say why and turn it back on.',
  noVault: 'Set SLATEBOX_KEY_ENCRYPTION_KEY on this server first: Connect keeps this server\'s keys sealed with it.',
  adminOnly: 'Only an administrator of this server can do this.',
  consent: (label, origin, vendor) => `Slatebox Cloud passes this sign-in to ${label} (${origin}). Your data goes from ${vendor} straight to that server. Slatebox Cloud keeps only a record that this connection exists.`,
  consentContinue: 'Continue',
})

// Cloud's side: the team's Connected servers card and /device.
export const HUB_WORDS = Object.freeze({
  title: 'Connected servers',
  intro: 'Self-hosted Slatebox servers paired with this team. They use Slatebox\'s apps, Live listening and agent models through your team.',
  none: 'No servers are paired with this team.',
  remove: 'Remove server',
  removeNote: 'Removing a server stops every renewal at once. Access tokens it already holds keep working until they expire: at most a few hours, never more than 12.',
  suspend: 'Pause',
  resume: 'Turn back on',
  dailyCeiling: 'Daily spending ceiling for this team',
  installShare: 'This server\'s share of the daily ceiling',
  streamCap: 'Live listening streams at once',
  deviceTitle: 'Pair a self-hosted Slatebox server with your team',
  deviceTerms: Object.freeze([
    'The server\'s operator keeps to each vendor\'s use and confidentiality terms.',
    'It connects only its own organization\'s accounts.',
    'Slatebox may remove the server, and its connections stop.',
  ]),
})

// Refusal codes (connect-protocol.mjs CONNECT_ERRORS) as words for the install's people.
export const REFUSAL_WORDS = Object.freeze({
  install_revoked: CONNECT_WORDS.removedByCloud(null),
  install_suspended: CONNECT_WORDS.suspended,
  plan_required: CONNECT_WORDS.allowanceUsedUp,
  connect_cap: CONNECT_WORDS.allowanceUsedUp,
  vendor_not_eligible: 'That vendor is not offered through Slatebox Cloud. Register your own app for it under Integration apps.',
  rate_limited: 'Too many requests to Slatebox Cloud from this server. Try again in a few minutes.',
  unreachable: CONNECT_WORDS.unreachable,
  service_off: 'Slatebox Cloud does not offer that to this server yet.',
})
export const refusalWords = (code, fallback = 'Slatebox Cloud refused the request.') => REFUSAL_WORDS[code] || fallback

export const vendorName = (id) => CONNECT_VENDORS[id]?.name || id
