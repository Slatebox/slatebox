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
