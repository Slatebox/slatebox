// The collections the hourly and daily sweeps read (trash, upload removal, team import purge, feedback keep-until),
// moved from their Meteor.startup blocks. The sweeps themselves run on one server at a time (server/singleton.js).
import { OFFER_TTL_DAYS } from '../mcp/share-offers.mjs'
import { JOIN_NOTICE_TTL_DAYS } from '../presence/join-notice.mjs'
import { AWAY_DAYS } from '../boards-away/core.mjs'
import { TOUCHES_AT } from '../common/touches-tidy.mjs'
import { KEPT_DAYS } from '../board-changes/limits.mjs'
import { DELETED_SLATE_TTL_SECONDS } from '../deleted-slates/core.mjs'
/** The collections that name stored files today (a slate, a snapshot, a deck, a library item, a suggestion, a logo, a shared link). */
export const FILE_KEY_COLLECTIONS = Object.freeze(['slates', 'slateSnapshots', 'slateTrash', 'slatePresentations', 'libraryItems', 'libraryVersions', 'learnCoursePacks', 'agentSuggestions', 'organizations', 'organizationSettings', 'users', 'linkPhotos', 'sharedLinkVersions'])

/** How long a slate's snapshots are kept: 3 rolling days. */
export const SNAPSHOT_TTL_SECONDS = 3 * 24 * 60 * 60

const PART_FIELDS = [
  ['aiContent', 'slateShareId'],
  ['googleDocLinks', 'slateId'],
  ['googleSlateFiles', 'slateId'],
  ['guestViews', 'slateId'],
  ['messages', 'slateId'],
  ['pendingChatCards', 'slateId'],
  ['slateLinkUnlocks', 'slateId'],
  ['slateOperationRuns', 'slateId'],
  ['workshopRooms', 'slateId'],
]

export default [
  // who changed what on a slate's boards (server/board-changes): a slate's newest first, and gone after KEPT_DAYS
  ['boardChanges', { slateId: 1, at: -1 }],
  ['boardChanges', { at: 1 }, { expireAfterSeconds: KEPT_DAYS * 86400 }],
  // boards deleted from a slate (server/boards-away): a slate's, and gone after AWAY_DAYS
  ['boardsAway', { slateId: 1 }],
  ['boardsAway', { at: 1 }, { expireAfterSeconds: AWAY_DAYS * 86400 }],
  // trash: a person's trash newest first, a drive's, what is due, by share id and by url name (trash.lookup)
  ['slateTrash', { userId: 1, trashedAt: -1 }],
  ['slateTrash', { projectId: 1 }],
  ['slateTrash', { purgeAt: 1 }],
  // ... and those being deleted for good, whose server may have stopped (trash/core.mjs due); only they are in it
  ['slateTrash', { purgingAt: 1 }, { sparse: true }],
  // what goes with a slate deleted for good (trash/core.mjs purgeSelectors), where no other index leads with the field: each
  // of these deletes read the whole collection (2026-12-24: 150,565 aiContent rows for one slate). Sparse: only rows that
  // name a slate that way are in it.
  ...PART_FIELDS.map(([name, field]) => [name, { [field]: 1 }, { sparse: true }]),
  ['slateTrash', { shareId: 1 }],
  // what slates remember of their last saves, looked at every hour (common/touches-tidy.mjs): only the few that hold any are in it
  ['slates', { [TOUCHES_AT]: 1 }, { sparse: true }],
  ['slateTrash', { [`slate.${TOUCHES_AT}`]: 1 }, { sparse: true }],
  ['slateTrash', { 'slate.options.url_name': 1 }, { sparse: true }],
  // slates deleted for good (server/deleted-slates): ids only, by share id (holds), gone after DELETED_SLATE_DAYS
  ['deletedSlates', { shareId: 1 }, { sparse: true }],
  ['deletedSlates', { madeBy: 1 }, { sparse: true }],
  ['deletedSlates', { deletedAt: 1 }, { expireAfterSeconds: DELETED_SLATE_TTL_SECONDS }],
  // what running free agent requests hold, by when their server last marked them (metering/hold-leases.mjs). No TTL: a
  // dead one's money must be given back before its row goes
  ['meterHolds', { at: 1 }],
  // what somebody stopped while the agent worked on it (metering/left-asks.mjs), gone after an hour
  ['leftAsks', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  // refunds that are noted and not through yet (metering/refunds.mjs), which the call tick looks for: only they are in it
  ['meterEvents', { 'backOpen.at': 1 }, { sparse: true }],
  // charges whose thing isn't there yet (metering/open-charges.mjs), and presentations by the requests that paid for them
  ['meterEvents', { 'open.at': 1 }, { sparse: true }],
  ['slatePresentations', { paidBy: 1 }, { sparse: true }],
  // uploads waiting to be removed, by when they are due
  ['uploadRemovals', { dueAt: 1 }],
  // what agents suggested, by the slate (it goes with it) and by the file
  ['uploadRemovals', { suggestedOn: 1, key: 1 }, { sparse: true }],
  ['uploadRemovals', { key: 1 }],
  // the earlier pictures of a slate (common/slate-own-picture.mjs)
  ['uploadRemovals', { ofSlate: 1 }, { sparse: true }],
  // the upload-removal check (common/file-keys.mjs): the keys each document names, multikey. These are the collections
  // that hold pictures today; any other collection the check reads gets the same index the first time it is read.
  ...FILE_KEY_COLLECTIONS.map((name) => [name, { fileKeys: 1 }]),
  // photos through a link (server/photos): a slate's and a person's links, the photos waiting, and the limits' counts
  ['photoLinks', { slateId: 1, createdAt: -1 }],
  ['photoLinks', { userId: 1 }],
  ['photoLinks', { endsAt: 1 }],
  ['photoLinks', { stoppedAt: 1 }, { sparse: true }],
  ['linkPhotos', { slateId: 1, createdAt: 1 }],
  ['linkPhotos', { linkId: 1 }],
  ['photoLinkCounts', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  // files attached to a message (server/chat-files): a person's, a slate's, and what is past its time. No TTL: the file goes first.
  ['chatFiles', { userId: 1 }],
  ['chatFiles', { slateId: 1 }],
  ['chatFiles', { expiresAt: 1 }],
  // team import and transfer (server/team-export)
  ['teamImportMap', { importId: 1, section: 1 }],
  ['teamImports', { state: 1, updatedAt: 1 }],
  ['teamTransferTickets', { expiresAt: 1 }, { expireAfterSeconds: 7 * 86400 }],
  // removals from a team (server/teams/removals.mjs): gone at expiresAt, one person's, and the ones not finished; and the few
  // people on their way out of a team (teams/finish-leaving.mjs)
  ['teamRemovals', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['teamRemovals', { orgId: 1, from: 1 }],
  ['teamRemovals', { doneAt: 1, at: 1 }],
  ['users', { 'leavingTeams.at': 1 }, { sparse: true }],
  // the teams that were deleted (teams/gone-teams.mjs)
  ['auditEvents', { action: 1, scope: 1 }, { partialFilterExpression: { action: { $eq: 'team.deleted' } } }],
  // feedback: the review queue, keep-until dates, a person's, repeats by text and by address
  ['feedback', { status: 1, createdAt: -1 }],
  ['feedback', { deleteAfter: 1 }, { expireAfterSeconds: 0 }],
  // what the picture collections answered, kept for minutes (server/pictures/meteor.js)
  ['pictureAnswers', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['feedback', { userId: 1 }],
  ['feedback', { textHash: 1, createdAt: -1 }],
  ['feedback', { addressHash: 1, createdAt: -1 }],
  ['feedbackShots', { deleteAfter: 1 }, { expireAfterSeconds: 0 }],
  // snapshots: a person's snapshots of a slate by time (slates.getSnapshots), and 3 rolling days of them for every
  // slate (created is a Date: methods/slates.js). Moved from bootstrap/all.js, which made them only while the
  // collection was empty, so a database that already held a snapshot never got the TTL and kept every one.
  ['slateSnapshots', { slateId: 1, userId: 1, created: 1 }],
  ['slateSnapshots', { created: 1 }, { expireAfterSeconds: SNAPSHOT_TTL_SECONDS }],
  // cached images by address (/sbimages/, a course poster). No TTL: on a server without a file store a video's
  // poster is kept here and a saved note names it for good (media/meteor.js), and created is a number, which a
  // TTL index never expires anyway. Moved from bootstrap/all.js (made only while the collection was empty).
  ['cachedImages', { url: 1, created: 1 }],
  // the agent's once-per-slate team offer (server/mcp/share-offers.mjs): rows go OFFER_TTL_DAYS after they were written
  ['agentShareOffers', { at: 1 }, { expireAfterSeconds: OFFER_TTL_DAYS * 86400 }],
  // "X joined your slate" (server/presence/join-notice.mjs): rows go after JOIN_NOTICE_TTL_DAYS; a slate's, by slate
  ['slateJoinNotices', { at: 1 }, { expireAfterSeconds: JOIN_NOTICE_TTL_DAYS * 86400 }],
  ['slateJoinNotices', { slateId: 1 }],
  // the addresses a new-slate page was just opened for (server/slates-opened): a person's few, read with My slates
  ['slatesOpened', { userId: 1 }],
]
