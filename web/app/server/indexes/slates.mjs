// How a slate is found by its link. A link names a slate by its share id or by its url name, and the lookups ask for
// both in one $or (common/slate-open-role.mjs, oembed/meteor.js, link-protection/core.mjs). MongoDB answers an $or
// from indexes only when every side has one: shareId has launch_shareId (launch.mjs), and before 2026-12-14
// options.url_name had none, so each of those lookups read every slate (mongod COLLSCAN on PROD, about 1.6 s each).
// Sparse: only slates with a url name are in it. trash/core.mjs reads by it too (a restored slate's url name).
export const SLATE_URL_NAME_INDEX = Object.freeze({ key: Object.freeze({ 'options.url_name': 1 }), name: 'slates_url_name' })

// How a slate is found by its own id (options.id: the engine's id for it, and the relay's room): a new id is checked
// against every slate before it is handed out (methods/slates.js generateSlateShareId), and a slate's cloud picture is
// saved and read back by it (methods/cloudLinks.js). With no index each read every slate: about 110 ms COLLSCANs in the
// TEST mongod log during the r10 rollout (2026-12-14). Never unique: an older copy may share an id, and the index is
// made by one server per build, never rebuilt (ensure.mjs).
export const SLATE_OPTIONS_ID_INDEX = Object.freeze({ key: Object.freeze({ 'options.id': 1 }), name: 'slates_options_id' })

export default [
  ['slates', SLATE_URL_NAME_INDEX.key, { name: SLATE_URL_NAME_INDEX.name, sparse: true }],
  ['slates', SLATE_OPTIONS_ID_INDEX.key, { name: SLATE_OPTIONS_ID_INDEX.name }],
]
