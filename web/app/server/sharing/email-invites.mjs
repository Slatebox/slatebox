// Invite by email (invites.email): the slate's owner asks Slatebox to email someone a link to the slate with a
// role. The link is the slate's invitation link (slates.issueInvite's, through the same manageInvite operation), so
// the email gives exactly what Copy link gives; the email only carries it to the address.
//
// Who sends:
//   person  (the app: Share, or the Send button on Ask Slatebox's share card) → sent now, on that click
//   agent   (a token: MCP invite_by_email, exec, the API) → never sent: a pending invite the owner sees in Ask
//           Slatebox and sends or declines with their own click (invites.approveEmail / declineEmailInvite,
//           person only). An agent cannot approve its own invite: approve refuses every token.
//
// When no email goes (status not_sent, reason):
//   off          the server sends no mail, or turned invite emails off (settings.sharing.emailInvites false)
//   test-inbox   not production and the address is not one of the server's test inboxes
//                (settings.sharing.testInboxes, else settings.learn.testInboxes): TEST never mails a real person
//   busy-sender  the owner sent EMAIL_INVITE_LIMITS.perSenderHour in the last hour, or perSenderDay in a day
//   busy-address the address got perAddressDay invites in a day
// A pending invite lapses after pendingDays; at most pendingPerSlate wait on one slate.
// Pure: the store, the link operation, the sender and the clock are passed in (email-invites-meteor.js gives the real
// ones; scripts/email-invites.test.mjs fakes).
import { renderEmail } from '../email/templates.mjs'
import { sharingRefusal } from './sharing-refusal.mjs'
import { nameInMail } from '../email/name-in-mail.mjs'

export const EMAIL_INVITE_LIMITS = Object.freeze({ perSenderHour: 20, perSenderDay: 100, perAddressDay: 3, pendingDays: 7, pendingPerSlate: 20 })
export const INVITE_ROLES = Object.freeze(['read', 'comment', 'edit'])
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ADDRESS = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/
const ROLE_WORDS = Object.freeze({ read: 'view', comment: 'comment on', edit: 'edit' })

const problem = (status, code, message) => Object.assign(new Error(message), { status, code })
const oneLine = (value, max) => Array.from(String(value ?? '')).map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max)

/** The address as given (lowercase, trimmed), or null. Its normal form (no +tag) is what limits count by. */
export function inviteAddress(email) {
  const address = String(email ?? '').trim().toLowerCase()
  return ADDRESS.test(address) ? address : null
}
export const addressKey = (address) => address.replace(/\+[^@]*@/, '@')

/** Whether this server mails anyone, and this address: → reason | null. */
export function inviteMailBlock({ settings = {}, mailAvailable = false, email }) {
  if (settings?.sharing?.emailInvites === false || !mailAvailable) return 'off'
  const env = settings?.public?.env
  if (env === 'prod' || env === 'selfhost') return null
  const list = settings?.sharing?.testInboxes ?? settings?.learn?.testInboxes
  const inboxes = Array.isArray(list) ? list.map((entry) => String(entry).trim().toLowerCase()).filter(Boolean) : []
  const address = inviteAddress(email)
  const ours = address && inboxes.some((entry) => (entry.startsWith('@') ? address.endsWith(entry) : entry === address))
  return ours ? null : 'test-inbox'
}

export const NOT_SENT_WORDS = Object.freeze({
  off: 'This server does not send invite emails. Copy the link and send it yourself.',
  'test-inbox': 'This test server only emails its own test inboxes. Copy the link instead.',
  'busy-sender': 'You have sent a lot of invites in a short time. Try again later, or copy the link.',
  'busy-address': 'That address already got several invites today. Copy the link instead.',
})

/** The invite's words: { subject, preheader, html, text }. */
export function slateInviteMail({ inviterName, teamName, slateName, role, url, logoUrl }) {
  const name = nameInMail(inviterName, 60)
  const team = name ? '' : nameInMail(teamName, 80)
  const who = name || (team ? `Someone in ${team}` : 'Someone')
  const slate = nameInMail(slateName, 80) || 'a slate'
  const can = ROLE_WORDS[role] || 'view'
  return renderEmail({
    subject: `${who} invited you to "${slate}" on Slatebox`,
    preheader: `You can ${can} the slate "${slate}".`,
    headline: `Join "${slate}"`,
    paragraphs: [
      `${who} invited you to ${can} the slate "${slate}" on Slatebox, a canvas teams and agents work on together.`,
      'Anyone with this link can open the slate, so keep it to yourself.',
    ],
    cta: { label: 'Open the slate', shortLabel: 'Open the slate', url, textLabel: 'Open the slate' },
    reason: `You got this email because ${name || who.replace('Someone', 'someone')} typed your address to share a slate with you. It is the only email this invite sends.`,
    ...(logoUrl && { logoUrl }),
  })
}

/**
 * store: { insert(doc), get(id), claim(id, fromState, set) → doc | null, update(id, set), pendingFor(shareId, ownerId, at),
 *          countPending(shareId, at), countSent({ ownerId, since }), countToAddress({ key, since }), ownedSlate(shareId, ownerId) → { _id, name } | null }
 * manageInvite: the invitation link operation (server/slate-invite-api.mjs), as slates.issueInvite calls it
 * sendMail({ to, subject, html, text }); mailBlock(email) → reason | null; userName(userId) → the name they gave themselves, or '' (the mail then says "Someone in <team>");
 * teamName(slate) → the slate's team; appOrigin() → url
 * accountOf(userId) → the account with its classroom and emails fields, for the one sharing rule (sharing-refusal.mjs)
 * keptApart(ownerId, address) → whether the owner and whoever has that address are kept apart (server/blocks): the invite
 *   answers as sent and no mail goes, so nobody learns of a block (its link does not open for them either)
 * cloud() → whether this is Slatebox Cloud (there, an account with no confirmed address sends no invitation email)
 */
export function createEmailInvites({ store, manageInvite, sendMail, mailBlock, userName = async () => '', teamName = async () => '', accountOf = async () => null, cloud = () => false, keptApart = async () => false, appOrigin, now = Date.now, newId, limits = EMAIL_INVITE_LIMITS }) {
  const pendingUrl = (shareId) => new URL(`/canvas/${shareId}?invites=pending`, appOrigin()).href

  // a student account (Slatebox Classes) invites nobody, and on Slatebox Cloud an account with no confirmed address has
  // no invitation emailed: refused before anything is stored, linked or mailed, whatever the server's mail rules say
  // (the link operation refuses a student too, and last term's class; a link needs no confirmation)
  async function refuseSharing(userId) {
    const refusal = sharingRefusal({ user: await accountOf(userId), kind: 'outsideInvite', emailed: true, cloud: cloud() === true })
    if (refusal) throw problem(refusal.status, refusal.code, refusal.message)
  }

  async function send({ ownerId, shareId, address, role, key, slate }) {
    const at = now()
    const blocked = mailBlock(address)
    if (blocked) return { status: 'not_sent', reason: blocked, message: NOT_SENT_WORDS[blocked] }
    const [hour, day, toAddress] = await Promise.all([
      store.countSent({ ownerId, since: at - HOUR }),
      store.countSent({ ownerId, since: at - DAY }),
      store.countToAddress({ key: addressKey(address), since: at - DAY }),
    ])
    if (hour >= limits.perSenderHour || day >= limits.perSenderDay) return { status: 'not_sent', reason: 'busy-sender', message: NOT_SENT_WORDS['busy-sender'] }
    if (toAddress >= limits.perAddressDay) return { status: 'not_sent', reason: 'busy-address', message: NOT_SENT_WORDS['busy-address'] }
    // the slate's invitation link with this role: the owner's own (manageInvite refuses anyone else)
    const answer = await manageInvite({ token: { _id: 'email-invite:' + ownerId, userId: ownerId, name: 'Invite by email' }, shareId, key, body: { role }, revoke: false })
    const link = answer?.body ?? answer
    if (!link?.url) throw problem(409, 'invite_changed', 'The slate\'s link could not be made. Check its sharing settings.')
    if (await keptApart(ownerId, address)) return { status: 'sent', url: link.url, linkInviteId: link.inviteId }
    const inviterName = await userName(ownerId)
    await sendMail({ to: address, ...slateInviteMail({ inviterName, ...(!inviterName && { teamName: await teamName(slate) }), slateName: slate?.name, role, url: link.url }) })
    return { status: 'sent', url: link.url, linkInviteId: link.inviteId }
  }

  function checkInput({ shareId, email, role }) {
    const address = inviteAddress(email)
    if (!address) throw problem(400, 'invalid_request', 'Give one email address, like ana@example.com.')
    if (!INVITE_ROLES.includes(role)) throw problem(400, 'invalid_request', 'Choose a role of read, comment or edit.')
    if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    return address
  }

  return {
    /** invites.email: a person's click sends; an agent's call waits for the owner. */
    async request(principal, input, { idempotencyKey } = {}) {
      const address = checkInput(input)
      const slate = await store.ownedSlate(input.shareId, principal.userId)
      // only the slate's registered owner shares its invitation link (as slates.issueInvite)
      if (!slate) throw problem(403, 'forbidden', 'Only the slate\'s owner invites people by email.')
      await refuseSharing(principal.userId)
      const at = now()
      const id = newId()
      const doc = {
        _id: id, shareId: input.shareId, slateId: slate._id, ownerId: principal.userId, email: address, addressKey: addressKey(address), role: input.role,
        by: principal.kind === 'agent' ? { kind: 'agent', tokenId: principal.tokenId, name: oneLine(principal.tokenName, 80) || 'An agent' } : { kind: 'person' },
        createdAt: at, key: idempotencyKey || null,
      }
      if (principal.kind === 'agent') {
        if ((await store.countPending(input.shareId, at)) >= limits.pendingPerSlate) throw problem(429, 'rate_limited', 'Many invites already wait on this slate. Ask its owner to send or decline them first.')
        await store.insert({ ...doc, state: 'pending', expiresAt: at + limits.pendingDays * DAY })
        // nothing is sent: the owner sends it from Ask Slatebox (pending card) with their own click
        return { status: 'pending', inviteId: id, email: address, role: input.role, url: pendingUrl(input.shareId), message: 'Waiting for the slate\'s owner to press Send in Slatebox. Nothing is emailed before.' }
      }
      await store.insert({ ...doc, state: 'sending' })
      try {
        const sent = await send({ ownerId: principal.userId, shareId: input.shareId, address, role: input.role, key: 'email-' + id, slate })
        await store.update(id, sent.status === 'sent' ? { state: 'sent', sentAt: now(), url: sent.url } : { state: 'not_sent', reason: sent.reason })
        return { inviteId: id, email: address, role: input.role, ...sent }
      } catch (error) {
        await store.update(id, { state: 'failed' })
        throw error
      }
    },

    /** invites.approveEmail: the owner's own click on the pending card. Never a token's. */
    async approve(principal, { inviteId }) {
      if (principal.kind !== 'person') throw problem(403, 'session_required', 'Only the slate\'s owner sends an invite, from Slatebox.')
      await refuseSharing(principal.userId)
      const at = now()
      const invite = await store.claim(inviteId, 'pending', { state: 'sending', approvedAt: at }, { ownerId: principal.userId, notExpiredAt: at })
      if (!invite) throw problem(404, 'not_found', 'That invite is gone: sent, declined or expired.')
      try {
        const sent = await send({ ownerId: principal.userId, shareId: invite.shareId, address: invite.email, role: invite.role, key: 'email-' + invite._id, slate: await store.ownedSlate(invite.shareId, principal.userId) })
        await store.update(invite._id, sent.status === 'sent' ? { state: 'sent', sentAt: now(), url: sent.url } : { state: 'not_sent', reason: sent.reason })
        return { inviteId: invite._id, shareId: invite.shareId, email: invite.email, role: invite.role, ...sent }
      } catch (error) {
        await store.update(invite._id, { state: 'pending' })
        throw error
      }
    },

    /** invites.declineEmail: the owner says no; nothing is sent. */
    async decline(principal, { inviteId }) {
      if (principal.kind !== 'person') throw problem(403, 'session_required', 'Only the slate\'s owner declines an invite, from Slatebox.')
      const invite = await store.claim(inviteId, 'pending', { state: 'declined', declinedAt: now() }, { ownerId: principal.userId })
      if (!invite) throw problem(404, 'not_found', 'That invite is gone: sent, declined or expired.')
      return { inviteId: invite._id, shareId: invite.shareId, status: 'declined' }
    },

    /** invites.pendingEmail: what waits for the owner on this slate (the pending cards). */
    async pending(principal, { shareId }) {
      const rows = await store.pendingFor(shareId, principal.userId, now())
      return { invites: rows.map((row) => ({ inviteId: row._id, shareId: row.shareId, email: row.email, role: row.role, agentName: row.by?.name || 'An agent', createdAt: row.createdAt })) }
    },
  }
}
