// A set of note ids as one string that stays the same while what it holds does (order aside). An effect keyed on it
// runs when the ids change, not each time a writer stores an equal new Set: the enterprise chunk (deferred to the first
// key or press since the first-load fix, client/enterprise.js) mounts CanvasRecipes, which stores a fresh empty Set,
// and a resize begun by that very press was torn down mid-gesture (TRAIN 2 TEST, 2026-12-06).
export const noteIdsKey = (ids) => Array.from(ids ?? [], String).sort().join("\n")
