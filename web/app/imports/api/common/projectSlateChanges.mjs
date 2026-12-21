// The names the live project slate list shares between server and browser
// (server/projects/slate-changes.mjs publishes, imports/api/client/projectSlateChanges.js reads).
export const SLATE_CHANGES_COLLECTION = 'projectSlateChanges'
export const SLATE_CHANGES_PUBLICATION = 'projects.slateChanges'
// The person's own role in the open project, kept live (server/projects/live-role.mjs).
export const PROJECT_ROLES_COLLECTION = 'projectLiveRoles'
export const PROJECT_ROLE_PUBLICATION = 'projects.liveRole'
