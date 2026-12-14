// How a slate is found by its link. A link names a slate by its share id or by its url name, and the lookups ask for
// both in one $or (common/slate-open-role.mjs, oembed/meteor.js, link-protection/core.mjs). MongoDB answers an $or
// from indexes only when every side has one: shareId has launch_shareId (launch.mjs), and before 2026-12-14
// options.url_name had none, so each of those lookups read every slate (mongod COLLSCAN on PROD, about 1.6 s each).
// Sparse: only slates with a url name are in it. trash/core.mjs reads by it too (a restored slate's url name).
export const SLATE_URL_NAME_INDEX = Object.freeze({ key: Object.freeze({ 'options.url_name': 1 }), name: 'slates_url_name' })

export default [
  ['slates', SLATE_URL_NAME_INDEX.key, { name: SLATE_URL_NAME_INDEX.name, sparse: true }],
]
