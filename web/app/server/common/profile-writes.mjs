// What a browser may write of its own account by itself (Meteor.users.deny in permissions.js). Meteor's accounts package
// lets every browser write its whole profile, and one allow rule cannot take back another's: only a deny can. Names and
// call settings go through users.update and users.identify, which check them.
//
// The two that are written straight from a page:
//   profile.projectsDragLearned   true, once someone has dragged a slate into a project (Project.jsx)
//   profile.aiSettings            the old layout choice; no page writes it now, a tab left open since an older version may
export const AI_SETTINGS_LETTERS = 10_000

const FIELDS = Object.freeze({
  'profile.projectsDragLearned': (value) => value === true,
  'profile.aiSettings': (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    try { return JSON.stringify(value).length <= AI_SETTINGS_LETTERS } catch { return false }
  },
})

/** Whether a browser's own write to its account ({ $set: { field: value } }) is one of those. */
export function browserMayWrite(modifier) {
  if (!modifier || typeof modifier !== 'object') return false
  const operators = Object.keys(modifier)
  if (operators.length !== 1 || operators[0] !== '$set') return false
  const set = modifier.$set
  const fields = set && typeof set === 'object' ? Object.keys(set) : []
  return fields.length > 0 && fields.every((field) => Object.hasOwn(FIELDS, field) && FIELDS[field](set[field]))
}
