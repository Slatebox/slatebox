// The round trip's per-project state, .slatebox/roundtrip.json: local only, never sent.
export { findRoot, readState, statePath, updateState, writeJsonAtomic, pruneSessions, STATE_DIR, STATE_FILE } from "./hook.mjs";

export const emptyState = () => ({ version: 1, enabled: true, slates: {}, pending: {}, sessions: {} });
