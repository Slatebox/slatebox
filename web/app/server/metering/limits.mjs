// Rate limits on every metered method, per signed-in person and per network address, so one
// account or one machine with many accounts cannot drain the month's shared budget or their own Pro credits in a burst.
// Counts are per minute. meteor.js installs them with DDPRateLimiter (ddpRule).
import { isProxyAddress } from './client-address.mjs'

const AI = ['openai.chat', 'openai.welcome', 'openai.routeSlateMessage', 'workshops.draft', 'workshops.laneChat', 'workshops.mapChat',
  'nativeCanvas.preview', 'canvasConversation.preview', 'canvasConversation.designMore', 'presentations.analyze', 'images.search', 'stabilityai.generate',
  // the interview in About you: each turn asks the agent
  'interview.start', 'interview.turn',
  // For you: new ideas ask the agent, and building one drafts it
  'personal.ideas.refresh', 'personal.ideas.build',
  // voice: each ticket opens a session the meter holds a minute at a time for (server/voice)
  'voice.open',
  // a look around a connected tool in About you: outside lookups and one agent call
  'profile.sources.read',
  // an uploaded data export read in About you: one agent call
  'profile.import.read',
  // the start page: its use-case interview's turns, and building a tile (first build or a fresh version)
  'start.interview.turn', 'start.tiles.build', 'start.tiles.rebuild',
  // a start conversation's plan built on its slate (its components drafted)
  'start.talk.build',
  // a found picture copied into this server's store (server/pictures)
  'images.use']
const CALLS = ['daily.join', 'daily.useVideo']
const MONEY = ['wallet.refund', 'pro.portal',
  // the pay sheet's Manage pane (server/pro-manage.mjs): changes to Pro itself
  'pro.switchInterval', 'pro.renewal']
// what Your Pro reads when it opens (the switch's preview, receipts) and the bank step's secret,
// asked again until the payment is in: reads that change nothing the webhook would not
const MANAGE_READS = ['pro.preview', 'pro.invoices', 'pro.actionSecret',
  // how many free agent requests are left today (a guest's too): a read of the person's own day
  'meter.agentAllowance']
// payment sessions: the pay sheet makes one per amount or interval chosen (idempotent per attempt;
// nothing is charged until the person pays), so a person trying the amounts is not refused
const SESSIONS = ['wallet.createTopUp', 'pro.checkout', 'pro.cardSession']
// the return checks the pay sheet polls after a payment (every 1-2 s for about 15 s): each re-reads
// Stripe on the server and grants nothing the webhook would not
const CONFIRM = ['pro.confirm', 'wallet.confirmTopUp', 'pro.cardConfirm']
// saving a key: a few tries to fix a typo; asking for the confirmation email again; a first password after paying
const KEYS = ['keys.save', 'users.sendVerification', 'pro.setPassword']
// the note after a closed Get Pro sheet (server/pro-nudge.mjs): a close, one ask per page load, Not now
const NUDGE = ['pro.sheetClosed', 'pro.nudge', 'pro.nudgeOff']

const rules = (methods, perUser, perAddress) => methods.flatMap(method => [
  { method, per: 'user', count: perUser, intervalMs: 60_000 },
  { method, per: 'address', count: perAddress, intervalMs: 60_000 },
])

// Guest accounts one network address may start per 10 minutes. 30 is the default everywhere; a shared
// staging deployment that many automated walkers use from one address raises it with
// SLATEBOX_GUEST_LIMIT_PER_ADDRESS (a whole number, 1-1000; anything else keeps 30).
export function guestLimitPerAddress(env = process.env) {
  const text = String(env?.SLATEBOX_GUEST_LIMIT_PER_ADDRESS ?? '')
  const count = /^\d{1,4}$/.test(text) ? Number(text) : 30
  return count >= 1 && count <= 1000 ? count : 30
}

export const METER_RATE_LIMITS = Object.freeze([
  // A guest account is free to make, and a guest gets a few presentation plans a day: one
  // address makes a bounded number of them (per connection is not enough: a reconnect is new).
  // The machine's own address (a developer's or a test run's) is not counted.
  { method: 'users.createAnonymous', per: 'address', count: guestLimitPerAddress(), intervalMs: 10 * 60_000, exceptLocal: true },
  ...rules(AI, 20, 60),
  // a design being made is asked after once a second, then every two (common/design/watch.mjs): a read of the person's own
  // run, which spends nothing. An address holds a class of forty all making one at once.
  ...rules(['canvasConversation.designProgress', 'canvasConversation.making'], 100, 2400),
  ...rules(['canvasConversation.designStop', 'canvasConversation.designPick'], 20, 60),
  // Stop on what was asked for: a row of an hour each (left-asks.mjs). The page says it over HTTP, which has a limit of its own.
  ...rules(['asks.leave'], 30, 1200),
  // a team's logo for a design: reads a file of up to 20 MB (server/design/team-logo.mjs)
  ...rules(['canvasConversation.teamLogo', 'canvasConversation.teamKit'], 20, 60),
  ...rules(CALLS, 10, 40),
  ...rules(MONEY, 3, 10),
  ...rules(SESSIONS, 10, 30),
  ...rules(MANAGE_READS, 20, 60),
  ...rules(CONFIRM, 20, 60),
  ...rules(KEYS, 6, 20),
  ...rules(NUDGE, 6, 30),
])

// The DDPRateLimiter matcher for one rule. The per-person rule counts signed-in people only:
// Meteor keys it on the user id, so every signed-out caller would otherwise share one bucket
// (one public call's listeners refusing each other). The per-address rule counts real
// addresses only (client-address.mjs): the cluster's own private address (the ingress, seen when no
// forwarded address is read) stands for everyone.
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
export function ddpRule(rule) {
  return rule.per === 'user'
    ? { type: 'method', name: rule.method, userId: userId => Boolean(userId) }
    : { type: 'method', name: rule.method, clientAddress: address => Boolean(address) && !isProxyAddress(address) && !(rule.exceptLocal && LOCAL.has(address)) }
}
