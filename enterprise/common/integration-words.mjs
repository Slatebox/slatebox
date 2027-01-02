// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the gallery and the Integrations page say about a person's integrations, as plain functions
// (shared by enterprise/client/InviteWalkthrough.jsx and IntegrationsPage.jsx, and tested in
// scripts/integrations-polish.test.mjs): a connected card's ✓ line and next step, the one-line tool
// summary, and the offer to let an integration make changes too.

import { asksBeforeSpending } from './spending.mjs'

/** What waits for a person even where an agent acts without asking; start: at the start of a sentence. */
export const stillAsks = ({ start = false } = {}) => `${start ? 'D' : 'd'}eleting, closing${asksBeforeSpending() ? ', merging or spending money' : ' or merging'}`

// What an integration's state says, where it can't be invited now.
export const STATUS_WORDS = { paused: 'tools changed: review it on the Integrations page', needs_sign_in: 'needs sign-in' }

/**
 * The gallery card's state for this person: { here } when one of their agents on this slate came
 * from it; { linked } when it is one of their connected integrations (Google is never a gallery card).
 */
export function cardState(item, invited = [], integrations = []) {
  // A paused copy (its tools changed) is invited again to look at them, so its card stays open.
  const here = invited.find((c) => c.galleryId === item.id && c.mine && c.status !== 'removed' && c.status !== 'paused') || null
  const linked = integrations.find((i) => i.galleryId === item.id && i.kind !== 'google') || null
  return { here, linked }
}

/** What a connected card says and does next: Manage on the Integrations page, Invite on a slate. */
export function connectedAction({ here, linked }, integrationMode) {
  if (here) return { words: '✓ On this slate · Manage', act: 'manage-agent' }
  if (!linked) return null
  if (integrationMode) return { words: '✓ Connected · Manage', act: 'manage-integration' }
  if (linked.status !== 'active') return { words: `✓ Connected · ${STATUS_WORDS[linked.status] || linked.status}`, act: 'discover' }
  return { words: '✓ Connected · Invite to this slate', act: 'invite' }
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/**
 * What an integration may use, in a line: "Looks things up with 34 tools · Makes changes with 6 (you
 * approve each one) · 2 off". The full list is behind Review tools.
 */
export function toolSummary(integration) {
  const tools = integration.tools || []
  const lookups = tools.filter((tool) => tool.group === 'lookup' && tool.policy === 'allow').length
  const changes = tools.filter((tool) => tool.group === 'change' && tool.policy === 'allow').length
  const off = tools.filter((tool) => tool.policy !== 'allow').length
  const parts = []
  if (lookups) parts.push(`Looks things up with ${plural(lookups, 'tool')}`)
  if (changes) parts.push(`Makes changes with ${changes} (${integration.actWithoutAsking ? `made without asking, except ${stillAsks()}` : 'you approve each one'})`)
  if (off) parts.push(`${off} off`)
  return parts.length ? parts.join(' · ') : 'Nothing allowed yet'
}

const listed = (names) => {
  const shown = names.slice(0, 4)
  const rest = names.length - shown.length
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}

/**
 * What the Integrations page says when Slatebox turned some of an integration's tools off because they
 * can spend or move money (moneyOff: their names, until the person saves its tools again), or null.
 */
export function moneyOffLine(integration) {
  const names = Array.isArray(integration?.moneyOff) ? integration.moneyOff : []
  if (!names.length) return null
  return `Slatebox turned off ${names.length === 1 ? 'a tool' : `${names.length} tools`} that can spend or move money: ${listed(names)}. Turn on what you want in Review tools. Each use then waits for you alone.`
}

/**
 * The first line of Review tools (integrations.review's answer): what is new or changed since this person
 * allowed its tools. "Nothing changed" only when no tool is new or changed, and Slatebox turned none off
 * (review.moneyOff: the integration's list, those that can spend or move money, said first). review.changed names the tools
 * they allowed that changed (those stop it working until they look again); a tool marked added is new since,
 * and one marked changed that they had off changed too. A new tool runs only once they save.
 */
export function reviewHeadline(review) {
  const tools = review?.tools || []
  const label = (tool) => tool.title || tool.name
  const allowedChanged = review?.changed || []
  const added = tools.filter((tool) => tool.added).map(label)
  const otherChanged = tools.filter((tool) => tool.changed && !allowedChanged.includes(tool.name)).map(label)
  const moneyOff = review?.moneyOff || []
  const parts = []
  if (moneyOff.length) parts.push(`Slatebox turned off ${moneyOff.length === 1 ? 'a tool' : `${moneyOff.length} tools`} that can spend or move money: ${listed(moneyOff)}. Tick what you want back on, then save.`)
  if (allowedChanged.length) parts.push(`Changed since you allowed them: ${allowedChanged.join(', ')}. Look at them again before it works anywhere.`)
  if (added.length) parts.push(`New since you allowed these: ${added.join(', ')}. ${added.length === 1 ? 'It runs' : 'They run'} only once you save.`)
  if (otherChanged.length) parts.push(`Also changed: ${otherChanged.join(', ')}.`)
  return parts.length ? parts.join(' ') : 'Nothing changed since you allowed these.'
}

/**
 * Whether its owner can let it make changes too: { kind: 'allow', count } for changes its server
 * offers that its consent has off; { kind: 'address', address } when it is connected at its card's
 * read-only address (one more sign-in at the full one); else null. Destructive ones, and ones that can
 * spend money, are never offered: those are turned on one by one in Review tools.
 */
export function changesOffer(integration) {
  if (integration.kind !== 'mcp') return null
  if (integration.writesAt) return { kind: 'address', address: integration.writesAt }
  const count = (integration.tools || []).filter((tool) => tool.group === 'change' && !tool.destructive && !tool.money && tool.policy !== 'allow').length
  return count ? { kind: 'allow', count } : null
}

/**
 * What "Add" does for one of this person's connected integrations in the canvas's Invite agent panel
 * (owner, 2026-11-25: "it should be quicker to invite an already connected mcp to the slate - they can
 * just connect here without 'asking' first"). Connecting it already gave its sign-in and its consent,
 * so adding it is instant: one click, no dialog, no new sign-in, no consent again. The only times it
 * is not are said plainly: its tools changed since it was connected (look at them once), it needs a
 * new sign-in, or this slate's owner does not let this person bring outside agents here.
 * Adding never changes how its outside changes are approved: Ask first stays its default.
 *
 * integration: a row of integrations.list. invited: the agents on this slate (each with integrationId,
 * mine, status). setting: integrations.slateSetting's answer, or null while it is still asked (the
 * server checks it again either way). isOwner: this person owns the slate.
 * Returns { act, why }: act is 'here' (already on this slate), 'add' (instant), 'review' (its tools
 * changed), 'sign-in' or 'blocked' (the slate owner's rule); why is empty only for 'add'/'here'.
 */
export function addDecision(integration, { invited = [], setting = null, isOwner = false } = {}) {
  const name = integration?.name || 'This agent'
  const here = invited.find((c) => c.mine && c.status !== 'removed' && c.integrationId === integration?.integrationId)
  if (here) return { act: 'here', why: '' }
  const rule = setting?.outsideAgents
  if (rule === 'off') return { act: 'blocked', why: isOwner ? 'You turned outside agents off on this slate. Turn them on again under More agents.' : 'This slate\'s owner turned outside agents off here.' }
  if (rule === 'owner' && !isOwner) return { act: 'blocked', why: 'Only this slate\'s owner can bring outside agents here.' }
  if (integration?.status === 'paused') return { act: 'review', why: `${name}'s tools changed since you connected it. Look at them once on the Integrations page, then add it.` }
  if (integration?.status === 'needs_sign_in') return { act: 'sign-in', why: `${name} needs you to sign in again on the Integrations page.` }
  if (integration?.status && integration.status !== 'active') return { act: 'review', why: `${name} can't be added right now. Open the Integrations page to see why.` }
  return { act: 'add', why: '' }
}
