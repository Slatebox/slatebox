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

// An unlisted slate's links, found by the slate: every unlisted slate page the server paints
// (first-load/link-only-slate.mjs; canvas phone LCP 2026-12-14) asks slateAccess { slateId, type: 'unlisted' }, as
// canReadSlate does (common/slate-access.js). The launch indexes cover slateAccess only by userId and owningUserId,
// so each of those reads scanned every access row. The slate alone is enough: a slate has a handful of access rows.
export const SLATE_ACCESS_SLATE_INDEX = Object.freeze({ key: Object.freeze({ slateId: 1 }), name: 'slate_access_slate' })

// A shared link's address names its key (/canvas/<accessKey>): every open of one (common/slate-open-role.mjs) and every
// such page the server paints (first-load/link-only-slate.mjs) finds the access row by it. With no index each read every
// access row. Sparse: rows with no key stay out. Not unique: made once over the data as it is.
export const SLATE_ACCESS_KEY_INDEX = Object.freeze({ key: Object.freeze({ accessKey: 1 }), name: 'slate_access_key' })

// The versions a student signed off, found by the student before their account is deleted (roster/student-marks.mjs). A
// record holds up to 8 MB of frozen slate, so reading them all for one name is not an option.
export const ATTESTATION_REVIEWER_INDEX = Object.freeze({ key: Object.freeze({ 'reviewer.userId': 1 }), name: 'attestations_reviewer' })

// A person's own slates as My slates lists and filters them (server/slate-kinds): the latest saved first, with everything a
// tag is told by in the index itself, so counting the tags of 5,000 slates reads no slate. Every field a list row is asked
// for there has to stand here, or each row is read from its slate again.
export const SLATE_KINDS_INDEX = Object.freeze({
  key: Object.freeze({ userId: 1, lastSaved: -1, kindMark: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1, projectId: 1, shareId: 1, _id: 1 }),
  name: 'slates_own_kinds',
})
// Which of those slates have a presentation: the reader's own saved one, or one that is published. Read from the index too.
export const PRESENTATION_SLATE_INDEX = Object.freeze({ key: Object.freeze({ slateShareId: 1, userId: 1, isPublished: 1 }), name: 'presentations_of_slate' })

export default [
  ['slates', SLATE_KINDS_INDEX.key, { name: SLATE_KINDS_INDEX.name }],
  ['slatePresentations', PRESENTATION_SLATE_INDEX.key, { name: PRESENTATION_SLATE_INDEX.name }],
  // the chat that planned them: read by its slate and person, and goes with its slate (trash/core.mjs purgeSelectors)
  ['slatePresentationConversations', { slateShareId: 1, userId: 1 }, { name: 'presentation_chats_of_slate' }],
  ['slates', SLATE_URL_NAME_INDEX.key, { name: SLATE_URL_NAME_INDEX.name, sparse: true }],
  ['slates', SLATE_OPTIONS_ID_INDEX.key, { name: SLATE_OPTIONS_ID_INDEX.name }],
  ['slateAccess', SLATE_ACCESS_SLATE_INDEX.key, { name: SLATE_ACCESS_SLATE_INDEX.name }],
  ['slateAccess', SLATE_ACCESS_KEY_INDEX.key, { name: SLATE_ACCESS_KEY_INDEX.name, sparse: true }],
  ['slateAttestations', ATTESTATION_REVIEWER_INDEX.key, { name: ATTESTATION_REVIEWER_INDEX.name }],
]
