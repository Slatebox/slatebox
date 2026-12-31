// Server admin only. Search and the chart use the same day boundary and address rules.
// Keep text, names and addresses out of dashboard responses, URLs and caches.
import { isThrowaway } from './throwaway-mail.mjs'
import { accountKind } from './account-kind.mjs'
import { namePart } from '../../imports/api/common/person-name.mjs'

const PAGE_SIZE = 20
const MAX_SEARCH = 254
const DAY_MS = 86_400_000
const KINDS = ['verified', 'unverified', 'test']
const literal = text => ({ $regex: text.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'), $options: 'i' })

export function readSearch(options, visible = {}, now = Date.now()) {
  const { search, day = '', kind = 'all', page = 0 } = options
  if (typeof search !== 'string' || search.length > MAX_SEARCH || search.includes('\0')) return null
  if (typeof day !== 'string' || (kind !== 'all' && !KINDS.includes(kind))) return null
  if (!Number.isSafeInteger(page) || page < 0 || page > 1_000_000) return null

  const query = { ...visible, isAnonymous: { $ne: true } }
  if (day) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null
    const start = new Date(`${day}T00:00:00Z`)
    if (!Number.isFinite(+start) || start.toISOString().slice(0, 10) !== day) return null
    query.createdAt = { $gte: start, $lt: new Date(Math.min(+start + DAY_MS, now + 1)) }
  }
  const words = search.trim().split(/\s+/).filter(Boolean)
  if (words.length > 8) return null
  if (words.length) {
    query.$and = words.map(word => {
      const match = literal(word)
      return { $or: [
        { 'profile.firstName': match }, { 'profile.lastName': match },
        { 'emails.address': match }, { username: match }, { _id: word },
      ] }
    })
  }
  return { query, kind, page }
}

// Count over the same matches as the page of IDs. Never collect full user documents
// into a facet. Only the requested page needs names, addresses or account actions.
export async function accountPage(users, { query, kind, page }) {
  const [result] = await users.aggregate([
    { $match: query },
    { $project: { createdAt: 1, kind: accountKind } },
    { $facet: {
      counts: [{ $group: { _id: '$kind', count: { $sum: 1 } } }],
      matches: [
        ...(kind === 'all' ? [] : [{ $match: { kind } }]),
        { $sort: { createdAt: -1, _id: 1 } },
        { $skip: page * PAGE_SIZE },
        { $limit: PAGE_SIZE },
        { $project: { kind: 1 } },
      ],
    } },
  ], { maxTimeMS: 5000 }).toArray()
  const counts = { all: 0, verified: 0, unverified: 0, test: 0 }
  result.counts.forEach(({ _id: group, count }) => {
    counts[group] = count
    counts.all += count
  })
  return {
    page, pageSize: PAGE_SIZE, counts,
    kinds: new Map(result.matches.map(({ _id, kind: group }) => [_id, group])),
  }
}

// Put the address that explains the account's label first. A confirmed disposable
// address can sit alongside an unconfirmed work address. Keep both in Details.
const rank = mail => (isThrowaway(mail.address.trim()) ? 2 : 0) + (mail.verified ? 0 : 1)

export function directoryPerson(user, kind, turnedOff) {
  const { _id, emails, profile, username, createdAt } = user
  return {
    _id,
    profile: { firstName: namePart(profile?.firstName), lastName: namePart(profile?.lastName) },
    username: namePart(username),
    emails: Array.isArray(emails) ? emails.filter(mail => typeof mail?.address === 'string' && mail.address.trim())
      .map(mail => ({ address: mail.address, verified: mail.verified === true }))
      .sort((a, b) => rank(a) - rank(b)) : [],
    createdAt: createdAt instanceof Date ? createdAt : null,
    kind,
    roster: user.createdByRoster === true,
    invited: Boolean(user.neverUsed && user.teamEnrollmentSentAt),
    ...(turnedOff && { turnedOff }),
  }
}
