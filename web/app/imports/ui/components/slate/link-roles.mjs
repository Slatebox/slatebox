// What the share dialog's link permission menu says for each role. The HN walk on PROD (2026-12-06) read the row as
// "Link permission edit": the menu showed CONSTANTS.slateAccessPermissions' lowercase descriptions, which are written for
// the middle of a sentence. The menu now says what the link lets people do, capitalized (arrival-friction-2).
export const LINK_ROLE_LABELS = Object.freeze({ READ: 'Can view', COMMENT: 'Can comment', EDIT: 'Can edit' })

/** The menu's words for a role id (READ, COMMENT, EDIT); an unknown one keeps its own description, capitalized. */
export function linkRoleLabel(id, description = '') {
  if (LINK_ROLE_LABELS[id]) return LINK_ROLE_LABELS[id]
  const text = String(description || id || '')
  return text ? text[0].toUpperCase() + text.slice(1) : ''
}

const RANK = Object.freeze({ READ: 1, COMMENT: 2, EDIT: 3 })
const DOES = Object.freeze({ READ: 'view', COMMENT: 'comment', EDIT: 'edit' })

/**
 * Said beside a link that is on: whom of the people added by name it gives more than they were added with, or null. While a
 * slate has its link, everyone opens it with what the link gives (server/methods/slate-role.mjs), however they were added.
 * link: the slate's own link row; permission: what it gives; rows: the slate's access rows; people: [{ id, name }] who can be
 * added; admins: ids of the team's admins, who edit anyway.
 */
export function linkGivesMore({ link, permission, rows, people, admins = new Set(), now = Date.now() }) {
  const ends = link?.guard?.expiresAt
  if (!link || !RANK[permission] || (ends && !(new Date(ends).getTime() > now))) return null
  const apart = new Set(rows.filter((row) => row.userId && row.type === link.type).map((row) => row.userId)) // a link of their own
  const lower = new Map(rows.filter((row) => row.userId && row.type === 'private' && RANK[row.slateAccessPermissionId] < RANK[permission]).map((row) => [row.userId, row.slateAccessPermissionId]))
  const given = people.filter(({ id }) => lower.has(id) && !admins.has(id) && !apart.has(id))
  if (!given.length) return null
  const names = given.map(({ name }) => name)
  const who = names.length < 3 ? names.join(' and ') : `${names[0]} and ${names.length - 1} others`
  const levels = new Set(given.map(({ id }) => lower.get(id)))
  return `This link also lets ${who} ${DOES[permission]}. ${given.length === 1 ? 'This person was' : 'They were'} added to ${levels.size === 1 ? DOES[[...levels][0]] : 'view or comment'} only.`
}
