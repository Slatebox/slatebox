// Where the phone app's tokens are good (oauth/viewer.mjs). By itself, for what must not load the sign-in.
export const VIEWER_RESOURCE_PATH = '/api/v1/viewer'
/** Whether a token's row is the phone app's: the person's own, not an agent of theirs, so it keeps to no team. */
export const ownPhone = (row) => row.kind === 'oauth' && String(row.resource ?? '').endsWith(VIEWER_RESOURCE_PATH)
