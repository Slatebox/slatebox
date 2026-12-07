// The round trip's per-project state, in the person's config folder (roundtrip/projects/<hash>/state.json),
// keyed by the project's real path: local only, never sent, never in the repo.
export { findRoot, projectDir, readState, statePath, updateState, writeJsonAtomic, writeState, pruneSessions, STATE_DIR, STATE_FILE } from "./hook.mjs";

export const emptyState = () => ({ version: 1, enabled: true, slates: {}, pending: {}, sessions: {} });
