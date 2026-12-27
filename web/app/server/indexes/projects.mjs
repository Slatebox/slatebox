// Projects (server/projects): a drive's slates newest first, a drive's folders, who owns which, a team's drives, a
// drive's grants and a person's or team's, and one drive per link key. Moved from server/startup.js.
export default [
  ['slates', { projectId: 1, lastSaved: -1 }],
  // slates.list with sort "created": a person's, and a drive's, newest slates first
  ['slates', { userId: 1, created: -1 }],
  ['slates', { projectId: 1, created: -1 }],
  // a team's slates: asked again when someone is no longer its admin (projects/core.mjs adminAskedAgain), and its counts
  ['slates', { orgId: 1 }],
  ['projects', { rootId: 1 }],
  // a folder by its place and name (projects.ensureManagedFolder)
  ['projects', { rootId: 1, parentId: 1, name: 1 }],
  // a recipe's folder by its key: unique, so two recipe runs at once make one folder (ensureManagedFolder). Its first
  // build was not unique and had the default name: that one goes first (once; later runs find none).
  ['projects', { rootId: 1, 'managedBy.key': 1 }, { unique: true, name: 'one_managed_folder_per_key', partialFilterExpression: { 'managedBy.key': { $type: 'string' } }, replaces: ['rootId_1_managedBy.key_1'] }],
  // Auto-organize: a project's proposals newest first; one drafted at a time per project; gone after purgeAt (7 days
  // discarded or expired, 90 days applied or undone)
  ['projectReorgs', { driveId: 1, created: -1 }],
  ['projectReorgs', { purgeAt: 1 }, { expireAfterSeconds: 0 }],
  ['projectReorgs', { driveId: 1 }, { unique: true, name: 'one_drafting_per_project', partialFilterExpression: { status: 'drafting' } }],
  ['projects', { ownerId: 1 }],
  ['projects', { orgId: 1 }],
  ['projectAccess', { projectId: 1 }],
  ['projectAccess', { userId: 1 }],
  ['projectAccess', { orgId: 1, kind: 1 }],
  // only link rows carry a key (others hold null), so the unique index covers strings only
  ['projectAccess', { accessKey: 1 }, { unique: true, partialFilterExpression: { accessKey: { $type: 'string' } } }],
  ['projectAccess', { email: 1 }, { partialFilterExpression: { email: { $type: 'string' } } }],
  // who came by a project's link (projects/arrivals.mjs): a person's newest first, a project's, and gone after 30 days
  // without a visit (one row per person and project by its _id)
  ['projectArrivals', { userId: 1, at: -1 }],
  ['projectArrivals', { projectId: 1 }],
  ['projectArrivals', { at: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 }],
]
