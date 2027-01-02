/* global Assets */
// The Meteor side of the action registry: real stores in, the HTTP routes and the Meteor
// methods out. Everything below this file runs without Meteor and is tested that way.
import { Buffer } from 'node:buffer'
import { dirname } from 'node:path'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { staffReach } from '../roster/staff-reach-meteor'
import express from 'express'
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import {
  CachedImages,
  Comments,
  GuestViews,
  Messages,
  OrganizationSettings,
  SlateAccess,
  SlateApiTokens,
  SlateOperationRuns,
  SlatePresentations,
  Slates,
} from '../../imports/api/common/models'
import { getExternalUserName } from '../../imports/api/common/getUserName'
import { commentsReader } from '../common/outside-names-meteor'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { applyReadable } from '../common/apply-readable.mjs'
import { stickyApply } from '../../imports/api/common/sticky-plan.mjs'
import { asAuthors } from '../../imports/api/common/presentation-lift.mjs'
import { createWorkshopOperations } from '../workshop-operation-api.mjs'
import { createSlateReader } from '../slate-read.mjs'
import { oembed } from '../oembed/meteor'
import { createPrivateSlateOperation } from '../create-slate-api.mjs'
import { createSlateInviteOperation } from '../slate-invite-api.mjs'
import { PERSON_FIELDS } from '../sharing/named-access.mjs'
import { deleteOwnedSlate, embedViewerOrigin, generateSlateShareId, namedOnLinks, slateOpenStores } from '../methods/slates'
import { canCommentSlate, canReadComments, deckAuthorMayKeep } from '../common/slate-access'
import { mayRemoveOthersComments } from '../common/comment-removal'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { guestRefusal, searchPicturesFor, usePicture } from '../methods/images'
import { slateSaveCore } from '../slate-save'
import { replacedValues } from '../replaced-values-meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { everyAddress } from '../../imports/api/common/design/cutout-address.mjs'
import { teamBrand } from '../teams/team-brand'
import { DEFAULT_PRESET_QUERY, defaultPreset } from '../../imports/api/common/brandSettings.mjs'
import { createPendingCards } from '../pending-cards/core.mjs'
import { presetLook } from '../../imports/ui/common/noteStyle.mjs'
import AuthManager from '../../imports/api/common/AuthManager'
import { withoutHidden } from '../slates-opened/hidden.mjs'
import { hiddenIds } from '../slates-opened/meteor'
import { openedRows } from '../slates-opened/store'
import { slateListSelector, slateListSort } from './slate-list.mjs'
import { slateKinds } from '../slate-kinds/meteor.js'
import { problem } from './errors.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import apiTokenService from '../api-token-auth.mjs'
import { createAppRegistry } from './index.mjs'
import { enterpriseHost } from '../enterprise-loader.mjs'
import { accounts, describer } from '../instance/meteor'
import { educationService } from '../education/meteor'
import { createIdempotencyStore, ensureIdempotencyIndexes } from './idempotency.mjs'
import { createRateLimiter, createWindowQuota } from './rate-limit.mjs'
import { addressHash } from '../metering/address-store-meteor'
import { principalFromToken } from './principal.mjs'
import { apiAudiences, viewerClient } from '../oauth/viewer.mjs'
import { phonesOn } from '../mobile/phones-meteor'
import { phonesGate } from '../mobile/phones.mjs'
import { integrationClients } from '../oauth/integrations-meteor'
import { ltiService } from '../lti/meteor'
import { createRelayLive } from '../common/relay-live.mjs'
import { seatIssued } from '../common/relay-seats-meteor'
import { mountHttp } from './http.mjs'
import { createSlateViews, viewParentActive } from '../mcp/slate-view.mjs'
import { mountDdp } from './ddp.mjs'
import { boardPlayMethod, PLAY_LIMITS } from '../library/board-play-method.mjs'
import { mountMermaidFiles } from './mermaid-file.mjs'
import { createExportFiles, exportCanRead, exportParentActive, mountExportFiles } from './export-files.mjs'
import { createMeteorExec, ensureExecCollections } from '../exec/meteor'
import { gatedRegistry } from '../exec/system.mjs'
import { aiSettings } from '../methods/ai/ai-settings'
import { aiBindings, aiCatalog, aiControl, aiControlOps, aiControlStore, aiControlWriteLimit, aiKeys, aiPrompts, isAIControlAdmin } from '../ai-control/index.mjs'
import { presence } from '../presence/meteor'
import { mountTeamExport, teamTransfer } from '../team-export/meteor'
import { teamScim } from '../scim/meteor'
import { teamInvitationService } from '../methods/users'
import { rosters } from '../roster/meteor'
import { shapeService } from '../shapes/meteor'
import { iconCreditStore } from '../vendor-icon-credits'
import { asStored, createPresentationFor, deckRequestFor, deckUnansweredFor, decksAsHiddenNow, hidingSlate, hidingSlateFor, keepScenes, markedDeck, planDeckPointsFor, publishedDeckOf, saveDeck } from '../methods/presentations'
import { mediaLookup } from '../media/meteor'
import { posterAllowedFor } from '../media/media-lookup.mjs'
import { photoStore } from '../photos/store'
import { photoLinks } from '../photos/meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { fetchPublicImage } from '../common/safe-fetch.mjs'
import { pictureReader } from '../diagram-import/reader-meteor'
import { mountChatFiles } from '../chat-files/meteor'
import { readStoredObject, storedFileKey } from '../common/fileStore'
import { createPublicPictureReader, createStoredPictureReader } from '../common/stored-picture.mjs'
import { findFontsDir } from '../infographics/export.mjs'
import { vendorIconAt } from '../../imports/api/common/vendor-icons/index.mjs'
import { vendorIconBytes } from '../vendor-icons'
import { coursePoster } from '../media/poster-route'
import { uploadKeyFor } from '../common/upload-keys.mjs'
import { createAppLibrary, librarySync } from '../library/meteor'
import { countApiCall, noticingFirstAction } from '../agent-reach/usage-meteor'
import { importRoad } from '../diagram-import/road.mjs'
import { createImportPlaces } from '../diagram-import/places.mjs'
import { signedInUser } from '../sbImages'
import { profileStore } from '../profile/meteor'
import { createAppPersonal } from '../personal/meteor'
import { createAppToolBoards } from '../tool-boards/meteor'
import { createAppComponentDrafts } from '../library/component-draft-meteor'
import { createAppStartTiles } from '../start/meteor'
import { audit } from '../audit/recorder.mjs'
import { auditService, mountAuditExport } from '../audit/meteor'
import { signOutUrl as ssoSignOutUrl, startTry as startSsoTry, teamSso } from '../sso'
import { teamPerson } from '../common/team-person'
import { projectOrganizer, projectsCore } from '../projects/meteor'
import { teamFromSlate } from '../teams/from-slate-meteor'
import { turnOnAccount } from '../teams/turn-on-account-meteor'
import { projectAccess, slateInArchive } from '../projects/access-meteor'
import { opensPlace } from '../teams/opens-meteor.js'
import { ownTeam } from '../teams/own-team-meteor.js'
import { checkPlacement } from '../projects/place.mjs'
import { attestations, mountAttestationRoutes } from '../attestations/meteor'
import { feedbackService } from '../feedback/meteor'
import { slateVersions } from '../slate-versions/meteor'
import { growthPrompts } from '../growth/meteor'
import { voting } from '../voting/meteor'
import { linkProtection, SlateLinkSecrets } from '../link-protection/meteor'
import { trash } from '../trash/meteor'
import { receiptsOfEdits } from '../edit-receipts-meteor'
import { deletedSlates } from '../deleted-slates/meteor'
import { sharedLinkDeps } from '../shared-links/meteor'
import { apartFrom } from '../blocks/meteor'
import { ideas } from '../ideas/meteor'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { classCopyMark, markClassCopy } from '../classroom/outside-search-meteor.js'
import { learn } from '../learn/meteor'
import { publicCourseCaps } from '../learn/public-caps-meteor'
import { publicCourseBuilder } from '../learn/public-builder-meteor'
import { publicCourses } from '../learn/public-courses-meteor'
import { mountSlatePictures } from '../common/shared-picture-meteor.js'
import { mountPublicCourseRoutes, publicCatalog } from '../learn/public-catalog-meteor'
import { slateTrail } from '../methods/slate-trail'
import { rooms, roomFeeds, roomAsks, drawnQuestions } from '../rooms/meteor'
import '../solids/meteor'
import '../sound/flag'
import { slateSound } from '../sound/meteor'
import { designPages, teamLogo } from '../design/meteor'
import { solidRunner } from '../solids/runner'
import { walkthroughs } from '../walkthroughs/meteor'
import { createComponentReader } from '../apart/components.mjs'
import { createDiagramReader } from '../apart/diagrams.mjs'
import { takeFileApart } from '../apart/meteor'
import { createInfographicsService } from '../infographics/meteor'
import { meteorEmailInvites } from '../sharing/email-invites-meteor'
import { meteorHuddleLinks } from '../huddle/link-meteor'
import { asItPlays } from '../../imports/api/common/kept-steps.mjs'
import { HELD_WORDS, PUBLISHED_AS, REWRITTEN, SAVE_MARK, SOURCE_OWNER } from '../../imports/api/common/presentation-private.mjs'
import { withTimetable } from '../../imports/api/common/presentation-timetable.mjs'
import { decksWithoutHidden, forgetHiddenOf } from '../methods/hidden-decks.mjs'
import { withoutShownBefore } from '../methods/presentationDeck.mjs'
import { changedSincePublished, publishedNow, publishedNowhere } from '../methods/published-deck.mjs'

const IdempotencyRecords = new Mongo.Collection('apiIdempotencyRecords')
// show_slate's view tokens (server/mcp/slate-view.mjs): hashes only, gone at expiresAt.
const McpSlateViews = new Mongo.Collection('mcpSlateViews')
// An agent's export (exports.slate, exports.presentation), kept 15 minutes for its download address.
// Every download checks again that the token that asked still stands and its person may still read the slate.
const ExportFiles = new Mongo.Collection('exportFiles')
// cards an agent left for its person in Ask Slatebox (server/pending-cards): a sign-off, a send to a compliance tool
const PendingChatCards = new Mongo.Collection('pendingChatCards')
const exportFiles = createExportFiles({
  collection: ExportFiles.rawCollection(),
  parentActive: exportParentActive({ tokenActive: viewParentActive({ apiTokens: SlateApiTokens, users: Meteor.users }), users: Meteor.users }),
  // (named: asked of the token that made it, which keeps to its own team still)
  canRead: exportCanRead({
    named: async (userId, shareId, tokenId) => (await apiTokenService.authorizeTokenForSlate({ _id: tokenId ?? null, userId, name: null }, shareId, false)).authorized,
    edits: async (userId, address, shareId) => { const found = await resolvePresentationSlate(address, userId, true); return found?.canEdit && found.slateBase.shareId === shareId },
  }),
})
const RateWindows = new Mongo.Collection('apiRateWindows')

const appOrigin = () => Meteor.settings.public.baseUrl || Meteor.absoluteUrl()
const store = {
  slates: Slates.rawCollection(),
  runs: SlateOperationRuns.rawCollection(),
  saveCore: slateSaveCore,
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver()
      .mongo.client.withSession((session) => session.withTransaction(() => action(session))),
}

export const idempotency = createIdempotencyStore({ collection: IdempotencyRecords.rawCollection() })
export const deps = {
    apiTokens: apiTokenService,
    // show_slate: a read-only view token per call, good while the token that asked is not revoked
    // and its account is not turned off; the view route checks the slate read again every time.
    slateViews: createSlateViews({
      collection: McpSlateViews.rawCollection(),
      parentActive: viewParentActive({ apiTokens: SlateApiTokens, users: Meteor.users }),
    }),
    authorizeTokenForSlate: apiTokenService.authorizeTokenForSlate,
    opensPlace,
    // whose a thing is that a token's call names, and what it may do there (teams/own-team.mjs)
    ownTeam,
    exportFiles,
    readSlate: createSlateReader({
      listComments: (slateId) =>
        Comments.rawCollection().find({ slateId }, { projection: { nodeId: 1, resolved: 1 } }).toArray(),
      // canvasEmbed asks whether the slate has a published deck: the one /present plays (publishedDeckOf)
      async findPresentation({ slateShareId } = {}) {
        if (typeof slateShareId !== 'string' || !slateShareId) return null
        const slate = await Slates.findOneAsync({ shareId: slateShareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
        return slate ? publishedDeckOf(slate) : null
      },
      appOrigin,
      embedOrigin: embedViewerOrigin,
      // embedUrl and oembedUrl: when anyone with the slate's address may open it (server/oembed)
      embedOf: (slate) => oembed.forSlate(slate),
    }),
    // embeds.get: oEmbed for a pasted link (server/oembed)
    oembed,
    // (the outline of a sticky note is stored over what the applier made, its colors already readable)
    applySlateOperationPlanToJSON: stickyApply(applyReadable(applyPlanToJSON)),
    applyWorkshopOperations: createWorkshopOperations(store),
    manageInvite: createSlateInviteOperation({
      ...store,
      grants: SlateAccess.rawCollection(),
      // a withdrawn link's password hash goes with it (server/link-protection)
      secrets: SlateLinkSecrets.rawCollection(),
      users: Meteor.users.rawCollection(),
      generateKey: () => Random.id(8),
      appOrigin,
      // last term's class: no new invitation for its slates (a read-only archive)
      inArchive: slateInArchive,
      goesWithEndedClass: rosters.goesWithEndedClass,
    }),
    createPrivateSlate: createPrivateSlateOperation({
      ...store,
      users: Meteor.users.rawCollection(),
      generateShareId: generateSlateShareId,
      appOrigin,
      madeAndGone: (receiptId) => deletedSlates.madeAndGone(receiptId),
      layOutDiagram: (...job) => deps.layOutDiagram(...job),
    }),
    saveCore: slateSaveCore,
    operationRuns: receiptsOfEdits,
    // comments.start, and the bubble that goes with its last comment: slate, comment and run in one transaction
    bubbleRuns: SlateOperationRuns.rawCollection(),
    withTransaction: store.withTransaction,
    replaced: replacedValues,
    // The session rule the canvas uses: what this account may open and edit.
    // The drawer's comment rule (comments.add for a signed-in page): the sharing comment role.
    canReadComments: (slate, userId, { projectKey = null, inPage = false } = {}) => canReadComments(userId, slate, { projectKey, inPage }),
    mayRemoveOthersComments,
    canComment: (slate, userId, { projectKey = null, inPage = false } = {}) => canCommentSlate(userId, slate, { projectKey, inPage }),
    async resolveSlateForUser(shareId, userId, { projectKey = null, inPage = false } = {}) {
      const access = await resolvePresentationSlate(shareId, userId, true, projectKey, { inPage })
      return access ? { slate: access.slateBase, canRead: Boolean(access.accessLevel), canEdit: access.canEdit } : null
    },
    // what a page that takes a course's knowledge check is given of its slate (slate-access.mjs)
    checkCopies,
    // whether a copy is one of a class slate (classroom/outside-search.mjs)
    classCopyMark, markClassCopy,
    newId: () => Random.id(),
    // presentations.live.*: the live session on the slate, through the core the person's Present to
    // everyone here calls (methods/live-presentation.mjs), under the same rule (resolvePresentationSlate).
    liveSessions: { boards: Slates.rawCollection(), resolve: resolvePresentationSlate },
    // The slate's published presentation by the player's own rule (publishedDeckOf): the newest published
    // deck made by someone who may edit the slate, so the API, MCP and exec play the deck /present plays.
    // withSteps (exports.presentation): only a deck with at least one step counts.
    async publishedPresentation(shareId, { withSteps = false } = {}) {
      if (typeof shareId !== 'string' || !shareId) return null
      const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
      return slate ? publishedDeckOf(slate, { withSteps }) : null
    },
    // That deck as presentations.get and the exports hand it to whoever reads it. leftOutNotes: the notes a board hides now
    // from everyone who only reads. For reading alone: a copy of a deck is made of the row above.
    async shownToReaders(row, userId = null) {
      const slate = await hidingSlateFor(row.slateShareId, userId), forget = forgetHiddenOf(slate, row), given = await deckUnansweredFor(row, userId)
      const shown = forget ? { ...decksWithoutHidden([given], slate)[0], leftOutNotes: [...forget.hidden].map(String) } : given
      return row.userId === userId ? shown : asItPlays(withoutShownBefore(shown))
    },
    // presentations.getSound, setSound and soundPart: the address of the slate a piece of music was made for. It opens nothing: the action
    // then loads that slate by the caller's own right
    shareIdOfSlate: async (id) => (typeof id === 'string' && id ? (await Slates.findOneAsync({ _id: id }, { fields: { shareId: 1 } }))?.shareId ?? null : null),
    // presentations.getSound and soundPart: the slate whose published presentation plays, for whoever has that open
    async publishedTalkSlate(shareId) {
      if (typeof shareId !== 'string' || !shareId) return null
      const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } })
      return slate && await publishedDeckOf(slate) ? slate : null
    },
    deckAuthorMayKeep,
    // presentations.get and presentations.setStyle: the caller's latest deck of a slate.
    // (stepWords: what its steps say is what whoever opens it reads over the stage, published-deck.mjs)
    latestPresentation: async (shareId, userId, { withSteps = false } = {}) => {
      const [row] = await decksAsHiddenNow([await asStored(await SlatePresentations.findOneAsync(
        { slateShareId: shareId, userId, viewpoints: { $type: 'array' }, ...(withSteps && { 'viewpoints.0': { $exists: true } }) },
        { sort: { version: -1 } }
      ))])
      return row && { ...row, stepWords: true }
    },
    // presentations.notes.set: one of the caller's own decks of a slate, by its id.
    ownPresentation: async (id, shareId, userId) => (await decksAsHiddenNow([await asStored(await SlatePresentations.findOneAsync({ _id: id, slateShareId: shareId, userId, viewpoints: { $type: 'array' } }))]))[0],
    // What is saved is made from the deck as it is stored, never from what the two above answer (they leave out the lines a
    // board hides): storedPresentation(id) → { row, hides(line), shown(any part of it), marked: the row as shown with a mark at
    // each line left out, back(value) → { value: what was made of that, with the words again, lost: how many lines are not there
    // any more (hidden-decks.mjs) }, since: what a save made from this passes on, so nothing written meanwhile is lost }.
    async storedPresentation(id) {
      // (the server's own fields are only read by name; before the row, so a save between the two reads is noticed)
      const own = await SlatePresentations.findOneAsync({ _id: id }, { fields: { [SAVE_MARK]: 1, [REWRITTEN]: 1 } })
      const row = await asStored(await SlatePresentations.findOneAsync({ _id: id }))
      const forget = row && forgetHiddenOf(await hidingSlate(row.slateShareId), row)
      if (!row) return null
      const { shown: marked, back } = await markedDeck(row, own)
      return { row, hides: forget ? forget.told : () => false, shown: forget ? (part) => forget(part) : (part) => part, marked, back, since: own?.[SAVE_MARK] ?? null }
    },
    // → null, and nothing written, when another save came since
    savePresentation: (id, set, since) => saveDeck(id, set, since),
    // presentations.setLift: how steps are seen, field by field
    saveScenes: keepScenes,
    // presentations.create: Present's plan, on the server (methods/presentations.js).
    createPresentation: (request) => createPresentationFor(request),
    // create_presentation from a one-line topic: the agent plans its points, in one metered request with the plan
    planDeckPoints: (request) => planDeckPointsFor(request),
    deckRequest: (userId, fn) => deckRequestFor(userId, fn),
    // What slates.copy takes along for who may edit the slate: their own latest presentation of it as Present opens it, their changes
    // since the last Publish with it; null where they have none, or where it is just as published (the published one goes then). A
    // teammate's that is not published stays theirs. A workshop's is a picture of its own workshop.
    async ownPresentationToCopy(shareId, userId) {
      if (!userId) return null
      const row = await SlatePresentations.findOneAsync({ slateShareId: shareId, userId, 'viewpoints.0': { $exists: true } }, { sort: { version: -1 } })
      if (!row || row.workshop) return null
      const as = row.isPublished === true ? (await SlatePresentations.findOneAsync({ _id: row._id }, { fields: { [PUBLISHED_AS]: 1 } }))?.[PUBLISHED_AS] : null
      return row.isPublished === true && !changedSincePublished(row, as) ? null : publishedNowhere(await asStored(row))
    },
    async copyPresentation(presentation, { shareId, sourceShareId, user, now, whole = false }) {
      // (a copy is nobody's import: team-export/slateless-rows.mjs)
      const { isFeatured: _retired, speakerNotes, [SOURCE_OWNER]: _theirs, teamImportId: _import, importedVisibility: _shown, ...deck } = structuredClone(presentation.libraryCopy ? asAuthors(presentation) : presentation)
      // The author's speaker notes go with the copy only when the author copies it.
      if (presentation.userId === user._id && speakerNotes) deck.speakerNotes = speakerNotes
      // So do the words a published one keeps from its visitors while a board hides its answer (hidden-decks.mjs), with the whole slate.
      const held = whole && presentation.userId === user._id && presentation._id ? (await SlatePresentations.findOneAsync({ _id: presentation._id }, { fields: { [HELD_WORDS]: 1 } }))?.[HELD_WORDS] : null
      if (held) deck[HELD_WORDS] = held
      if (deck.stepWords && deck.isPublished) deck[PUBLISHED_AS] = publishedNow(deck.snapshotGeneration)
      delete deck.stepWords
      await SlatePresentations.insertAsync({
        ...withTimetable(presentation.userId === user._id ? deck : asItPlays(withoutShownBefore(deck))),
        _id: Random.id(),
        slateShareId: shareId,
        // a copy made from a shared link says nothing of the slate it came from (actions/links.mjs)
        ...(presentation._id && { originalPresentationId: presentation._id }),
        ...(sourceShareId && { originalSlateShareId: sourceShareId }),
        copiedOn: now,
        version: 1,
        userId: user._id,
        orgId: user.orgId,
        author: await getExternalUserName(user._id),
        isPublic: false,
      })
    },
    // (with their teams: whose brand kit goes on a slate, teams/kit-team.mjs; a token's person as the team it was made in sees them)
    loadUser: async (userId) => ownTeam.acting(await Meteor.users.findOneAsync(userId, { fields: { ...VIEWER_FIELDS, _id: 1, orgId: 1 } })),
    // A team's note look (its brand kit's default preset: colours and type), which an import's notes take on a slate
    // with no note to take after; undefined when the team chose none (the default look stands). Its font is named by
    // a typography setting, read as createSlate.js reads it.
    async teamNoteLook(orgId) {
      if (!orgId) return undefined
      const preset = defaultPreset(await OrganizationSettings.find({ orgId, ...DEFAULT_PRESET_QUERY }).fetchAsync())
      if (!preset?.value) return undefined
      const fonts = {}
      if (preset.value.categoryFont) {
        for (const setting of await OrganizationSettings.find({ orgId, type: 'typography' }).fetchAsync()) {
          if (setting?.value?.name && setting.value.value) fonts[setting.value.name] = setting.value.value
        }
      }
      return presetLook(preset.value, fonts)
    },
    generateShareId: generateSlateShareId,
    appOrigin,
    instance: describer,
    accounts,
    // ai.get, ai.update, ai.check (methods/ai/ai-settings.js)
    ai: aiSettings,
    aiControl,
    aiControlAdmin: isAIControlAdmin,
    // ai.audit.list, usage per surface and ai.control.reset (ai-control/admin.mjs)
    aiControlOps,
    aiControlStore,
    // ai.providers.*, ai.models.* (ai-control/models.mjs); AI control writes per administrator
    aiCatalog,
    // ai.keys.*: the providers' keys, kept in the backend (ai-control/keys.mjs)
    aiKeys,
    aiControlWriteLimit,
    // ai.bindings.* (ai-control/bindings.mjs)
    aiBindings,
    aiPrompts,
    // Agents on the canvas: a saved write shows its run's pointer to everyone on the slate.
    presence,
    // team.export and teamImports.* (server/team-export)
    teamTransfer,
    // teamScim.* (server/scim/admin.mjs): a team admin's SCIM tokens, group roles and departing members' recipient
    teamScim,
    // a slate that goes with a class its teacher ended is opened to nobody new (sharing/ended-class.mjs)
    goesWithEndedClass: rosters.goesWithEndedClass,
    // teamInvitations.* (methods/users.js): the team's open invitations
    teamInvitations: teamInvitationService,
    // classes.* and rosters.* (server/roster/service.mjs): a teacher's classes and a district's school rosters
    rosters,
    // shapes.generate, shapes.list, shapes.searchIcons, shapes.apply (server/shapes)
    shapes: shapeService,
    // the icon credit legend's record a slate keeps (vendor-icons/legend.mjs): shapes.apply
    iconCredits: iconCreditStore,
    // slates.list: the Slates page's lists (imports/api/common/slateFilter.js), for a token's account.
    async listSlates({ userId, orgId, scope, projectId, q, limit, sort, only = [], not = [] }) {
      let isAdmin = false
      let adminExclusion = null
      let grantedIds = []
      let linkedIds = []
      let projectIds = null
      let shut = []
      if (scope === 'project') {
        // A token's account: its own and its team's grants in the project (never a link or admin rights).
        const role = await projectAccess.roleFor({ _id: userId, orgId }, projectId, { token: true })
        projectIds = role ? await projectAccess.folderIds(projectId, { nested: true }) : []
        // (nor one of them this person may not open: project-access.mjs shutSlates)
        shut = await projectAccess.shutSlates({ _id: userId, orgId }, projectIds, { token: true })
      }
      if (scope === 'team' && orgId) {
        isAdmin = await AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id], undefined, { inTeam: orgId })
        // a school student's slates only for present staff on their roster (roster/staff-reach.mjs)
        adminExclusion = isAdmin ? await staffReach.teamListExclusion(userId, orgId) : null
        const grants = await SlateAccess.find({
          userId, type: 'private', orgId, endedAt: null,
          slateAccessPermissionId: { $ne: CONSTANTS.slateAccessPermissions.none.id },
        }, { fields: { slateId: 1 } }).fetchAsync()
        grantedIds = grants.map((grant) => grant.slateId)
        // those whose link is on too, that this person can open
        const person = grantedIds.length ? await Meteor.users.findOneAsync(userId, { fields: { ...PERSON_FIELDS, isMasterUser: 1, isAnonymous: 1 } }) : null
        linkedIds = person?.orgId === orgId ? [...(await namedOnLinks(person, grantedIds)).keys()] : []
      }
      const selector = slateListSelector({ userId, orgId, scope, isAdmin, adminExclusion, grantedIds, linkedIds, projectIds, apartFrom: scope === 'project' ? await apartFrom(userId) : null, q })
      if (!selector) return []
      // the same slates as My slates (server/slates-opened): none left out unless a new-slate page just opened it
      const own = scope === 'project' || scope === 'team' ? [] : withoutHidden(await hiddenIds(userId))
      // (a token's list: none of another team of theirs)
      const away = await ownTeam.leftOut(userId)
      const also = [...(shut.length ? [{ _id: { $nin: shut } }] : []), ...own, ...(away ? [{ orgId: { $nin: away.orgIds }, projectId: { $nin: away.projectIds } }] : [])]
      const listed = also.length ? { $and: [selector, ...also] } : selector
      // Kinds asked for: the slates that match, over the whole list (server/slate-kinds). Older slates are read for theirs
      // once, some in each round; an answer is never short of slates without saying so.
      let ids = null
      if (only.length + not.length) {
        let picked
        for (let round = 0; round < 5 && (!picked || picked.left); round += 1) picked = await slateKinds.pick({ query: listed, userId, only, not, sort: slateListSort(sort) })
        if (picked.left) throw problem(503, 'still_sorting', 'Slatebox is still sorting these slates by kind. Retry in a few seconds.')
        ids = picked.ids.slice(0, limit)
      }
      return Slates.rawCollection().find(ids ? { _id: { $in: ids } } : listed, {
        projection: { shareId: 1, userId: 1, created: 1, lastSaved: 1, projectId: 1, 'options.name': 1, 'options.description': 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1 },
        sort: slateListSort(sort),
        limit,
      }).toArray()
    },
    // slates.delete: the Slates page's Delete (methods/slates.js).
    deleteSlate: (slate) => deleteOwnedSlate(slate),
    // comments.*: the comment drawer's collection, through Meteor so open drawers update.
    userName: (userId) => getExternalUserName(userId),
    comments: {
      // as this person may read them (common/outside-names.mjs)
      // all: every one, for what must miss none (slate-access.mjs commentedNotes)
      list: async ({ slateId, slate, readerId, nodeId, unresolved, all = false }) => {
        const rows = await Comments.find(
          { slateId, ...(nodeId && { nodeId }), ...(unresolved && { resolved: { $ne: true } }) },
          { sort: { timestamp: 1 }, ...(!all && { limit: 500 }) }
        ).fetchAsync()
        const shown = await commentsReader(slate, readerId)
        return shown ? shown(rows) : rows
      },
      add: (row) => Comments.insertAsync(row),
      addWithin: (row, session) => Comments.rawCollection().insertOne(row, { session }),
      // A transaction goes past Meteor, and an open page heard of its comment only at the next look, up to ten seconds later.
      // This writes nothing new: it is a write of Meteor's own, by which the open lists look at once.
      stored: ({ slateId, commentId }) => Comments.updateAsync({ _id: commentId, slateId }, { $set: { slateId } }),
      left: ({ slateId, nodeId }) => Comments.find({ slateId, nodeId }, { limit: 1 }).countAsync(),
      resolve: ({ slateId, nodeId, resolved }) =>
        Comments.updateAsync({ slateId, nodeId }, { $set: { resolved } }, { multi: true }),
      get: ({ slateId, commentId }) => Comments.findOneAsync({ _id: commentId, slateId }),
      async remove({ slateId, commentId }) {
        const removed = await Comments.removeAsync({ _id: commentId, slateId })
        if (removed) await Messages.removeAsync({ commentId })
        return removed
      },
    },
    // media.lookup and slates.addMedia (server/media): video titles and posters
    media: mediaLookup,
    // Video posters in a plan must be ones this app stored (slate-operations.mjs).
    posterAllowed: (url) => posterAllowedFor(Meteor.settings)(url),
    // slates.addPhoto (actions/photos.mjs): cleaned (no location data), stored in the one file store
    // under the editor's upload names, removed again when its note is not saved and nothing names it.
    photos: photoStore,
    // photoLinks.* (actions/photo-links.mjs): photos people add through a link.
    photoLinks,
    // A class account never opens a way for strangers to send it files.
    photoLinkRefusal: async ({ userId }) => (isStudentAccount(await Meteor.users.findOneAsync({ _id: userId }, { fields: { 'classroom.student': 1 } })) ? 'Student accounts cannot make a photo link. Ask your teacher.' : null),
    // pictures.search and slates.addPicture (actions/pictures.mjs): the app's one picture search (methods/images.js,
    // server/pictures), counted for the account that calls, and a picture copied into the store as its upload. An agent
    // gets none unless the operator turned that on (pictures/choice.mjs `agents`), and then only pictures their
    // collection's labels vouch for: nobody has looked at them.
    pictures: {
      search: async (principal, input) => searchPicturesFor(await pictureUser(principal), input, { careful: principal.kind === 'agent' }),
      take: async (principal, input) => usePicture({ user: await pictureUser(principal), ...input, careful: principal.kind === 'agent' }),
      remove: photoStore.remove,
    },
    // A photo this install keeps, for the editable PowerPoint file (common/stored-picture.mjs): read from its own
    // storage, never fetched over the network.
    readStoredPicture: createStoredPictureReader({
      appUrl: () => Meteor.absoluteUrl(),
      keyOf: storedFileKey,
      readFile: readStoredObject,
      async cachedImage(name) {
        const image = await CachedImages.findOneAsync({ url: name }, { fields: { bytes: 1 } })
        return image?.bytes ? Buffer.from(image.bytes.buffer ?? image.bytes) : null
      },
      async vendorIcon(path) {
        const entry = vendorIconAt(path)
        return entry ? vendorIconBytes(entry) : null
      },
      poster: async (id) => (await coursePoster(id))?.bytes ?? null,
      publicPicture: createPublicPictureReader(() => { const fonts = findFontsDir(); return fonts && dirname(fonts) }),
    }),
    // A picture an imported diagram links to: https and public addresses only, every redirect checked,
    // an image type, capped in bytes and time (common/safe-fetch.mjs). Never another fetch.
    fetchPicture: (url, { maxBytes, timeoutMs }) => fetchPublicImage(url, { maxBytes, timeoutMs: Math.min(timeoutMs, 10000) }),
    // A photo note's picture must be one a person uploaded to this app's file store (slate-operations.mjs).
    photoAllowed: (address) => everyAddress(address, (url) => {
      const full = typeof url === 'string' && url.startsWith('/files/') ? Meteor.absoluteUrl(url.slice(1)) : url
      const key = storedFileKey(full)
      return Boolean(key && uploadKeyFor(key, /\/u_([A-Za-z0-9]{17})_/.exec(key)?.[1]))
    }),
    // profile.*: About you, the person's own facts and switches (server/profile)
    profile: profileStore,
    // slates.live: a read-only seat in a slate's live room, the check collaborators.init runs (server/common/relay-live.mjs)
    relayLive: createRelayLive({
      stores: { ...slateOpenStores, access: SlateAccess.rawCollection(), guestViews: GuestViews.rawCollection() },
      loadUser: async (userId) => ownTeam.acting(await Meteor.users.findOneAsync(
        { _id: userId, isDisabled: { $ne: true } },
        { fields: { _id: 1, ...PERSON_FIELDS, isMasterUser: 1, isAnonymous: 1 } }
      )),
      settings: () => Meteor.settings,
      issued: seatIssued,
    }),
}

// infographics.* (server/infographics): the agent pipeline; a hero picture is stored as a photo is.
deps.infographics = createInfographicsService({ storePicture: deps.photos.store })

// audit.* (server/audit): the activity log, and the downloads a browser makes itself.
deps.audit = auditService
deps.auditDownloads = {
  async note(principal, { shareId, format }, { inPage = false } = {}) {
    const access = await deps.resolveSlateForUser(shareId, principal.userId, { inPage })
    if (!access?.canRead) return false
    await audit.record({ action: 'export.download', target: { type: 'slate', id: shareId }, slateId: shareId, details: { format: format.toUpperCase(), reported: 'client' } }, { coalesce: true })
    deps.countExport?.(principal, format)
    return true
  },
}

// library.* (server/library): the shared library, over the same save core, slate access and decks.
deps.library = createAppLibrary(deps)
// library.setSync: Admin › Library's "Get more from the Slatebox library" (server/library/package-meteor.js)
deps.librarySync = librarySync
// the card beside a board made for a person: where its cards come from (server/tool-boards)
deps.toolBoards = createAppToolBoards(deps)
// personal.ideas.* (server/personal): For you, which saves to the library and opens slates through the same doors.
deps.personal = createAppPersonal(deps)
// smartComponents.draft (server/library/component-draft.mjs): a smart component from an agent's words, on a builder slate.
deps.componentDrafts = createAppComponentDrafts(deps)
// start.tiles.* (server/start): the start page's tiles, built through the same drafting, library and slate doors.
deps.startTiles = createAppStartTiles(deps)
// oauthIntegrations.*: the automation services that sign in to Slatebox (server/oauth/integrations.mjs)
deps.oauthIntegrations = integrationClients
// accounts.turnedOff, accounts.turnOn (server/teams/turn-on-account.mjs)
deps.turnOnAccount = turnOnAccount
// a team's single sign-on (server/sso, actions/team-sso.mjs)
Object.assign(deps, { teamSso, teamPerson, startSsoTry, ssoSignOutUrl })
// ltiPlatforms.*, ltiClasses.*, ltiPicker.* (server/lti): LMSs that launch Slatebox over LTI 1.3
deps.lti = ltiService
// projects.* (server/projects): drives of slates, their folders and sharing; and where a new slate
// may go (slates.create, slates.importMermaid, slates.copy with projectId).
deps.projects = projectsCore
// team.togetherCard, team.fromSlate: the people live on a slate to its owner's team and a project (server/teams)
deps.teamFromSlate = teamFromSlate
// projects.organize.* (server/projects/organize.mjs): Auto-organize with the agent
deps.projectOrganizer = projectOrganizer
// slates.importDiagram on a picture or document (server/diagram-import/vision.mjs): the agent reads it, metered
deps.pictureReader = pictureReader
// how many files are read at once: as many as this server has memory for (server/diagram-import/places.mjs)
deps.importPlace = createImportPlaces()
// security.draw on a repository's files (server/apart): they are read in a process of their own
deps.readComponents = createComponentReader({ program: () => Assets.getTextAsync('apart/components.cjs'), log: (error) => console.warn('[security.draw] reading', error.code, error.cause?.message || '') }) // eslint-disable-line no-console
// slates.importDiagram, microsoft.importFile: a file somebody brings is read in a process of its own
deps.takeApart = takeFileApart
// slates.importMermaid, slates.importDiagram: a large diagram is laid out in a process of its own too
deps.layOutDiagram = createDiagramReader({ program: () => Assets.getTextAsync('apart/diagrams.cjs'), log: (error) => console.warn('[diagrams] layout', error.code, error.cause?.message || '') }) // eslint-disable-line no-console
deps.forgetOpened = (slate) => openedRows.forgetSlates(slate)
// designs.start from a finished page (server/design/ready): what it was made of is kept, so talking can lay it out again
deps.designPages = designPages
// designs.start, on a slate a person has open: the logo in their team's brand kit, when their words ask for it (server/design/team-logo.mjs)
deps.teamLogo = teamLogo
deps.placeSlate = (user, projectId, options) => checkPlacement({ access: projectAccess }, user, projectId, options)
// slates.attest, slates.attestations, attestations.* (server/attestations): signed-off versions
deps.attestations = attestations
// invites.protect (server/link-protection): a password or an end date on the invitation link
deps.linkProtection = linkProtection
// trash.list, trash.restore, trash.purge (server/trash): a deleted slate kept 30 days
deps.trash = trash
// feedback.send (server/feedback): an idea, a problem or a question for the Slatebox team or this server's admin
deps.feedback = feedbackService
// slates.versions.* (server/slate-versions): a slate's automatic versions, listed, read and restored
deps.slateVersions = slateVersions
// signoffs.request, evidence.request, pendingCards.* (server/pending-cards): an agent's card for its person to act on
deps.pendingCards = createPendingCards({ collection: PendingChatCards.rawCollection(), appOrigin })
// brand.get, brand.apply: the team's brand kit as its page keeps it (the colors, the logo in use, the one default preset)
deps.teamBrand = teamBrand
// growth.prompt (server/growth): a next-step offer shown or chosen, counted in the paid funnel on Slatebox Cloud only
deps.growthPrompts = growthPrompts
// free Slatebox Pro for teachers and staff (server/education/meteor.js): Slatebox Cloud only
deps.education = educationService
// votes.* and timer.set (server/voting): dot voting and the shared timer on a slate
deps.voting = voting
// ideas.* (server/ideas): private rounds on a slate, revealed together
deps.ideas = ideas
// learn.* (server/learn): knowledge checks, their attempts and their answers kept apart from the board
deps.learn = learn
// learn.publicCourses.* (server/learn/public-caps-meteor.js): public course caps and the build ledger
deps.publicCourseCaps = publicCourseCaps
deps.publicCourseBuilder = publicCourseBuilder
// courses.* (server/learn/public-courses-meteor.js): publish, visibility, reports, ratings, an administrator's index
deps.publicCourses = publicCourses
// courses.* reads (server/learn/public-catalog-meteor.js): the public course catalog, shelves, a course's page, the site's export
deps.publicCatalog = publicCatalog
// Start course in the library: the course pack's starter, with the presentation copy the library's own forks use
learn.connectLibrary({ copyPresentation: (...args) => deps.copyPresentation(...args), loadUser: (...args) => deps.loadUser(...args) })
// trail.get and trail.setParent (server/methods/slate-trail.js): each slate as the caller may open it
deps.slateTrail = slateTrail
// rooms.* (server/rooms): Join by phone, the host's side; roomFeeds shows a host's change on this pod at once
deps.rooms = rooms
deps.roomFeeds = roomFeeds
// rooms.ask (Ask the room): questions for the room kept with a slate
deps.roomAsks = roomAsks
deps.drawnQuestions = drawnQuestions
// walkthroughs.* (server/walkthroughs): recorded walkthroughs of a slate's presentation
deps.walkthroughs = walkthroughs
// presentations.getSound, setSound, soundPart (server/sound): the music and transition sounds of a slate's presentation
deps.slateSound = slateSound

export const limiter = createRateLimiter({ collection: RateWindows.rawCollection(), placeOf: (bucket) => addressHash('reads', bucket) })
// Longer allowances per person (an hour, a day: Import from Miro), in the same collection.
export const quota = createWindowQuota({ collection: RateWindows.rawCollection() })
// exports.slate and exports.presentation: so many an hour per person, in the same windows.
deps.exportQuota = quota
// solids.*: a slate worked out in 3D, in a thread of its own (server/common/solid-worker.mjs)
deps.solids = solidRunner
// links.*: one lasting link per slate anyone can open, and turning it off (server/shared-links)
Object.assign(deps, sharedLinkDeps)
// huddle.link: the slate's call link, never a new call (server/huddle/link.mjs); asked so many times per slate an hour
deps.huddleLinks = meteorHuddleLinks({ quota, appOrigin })
// invites.email: the invitation link by email, a person's click sends, an agent's waits (server/sharing)
deps.emailInvites = meteorEmailInvites({ manageInvite: deps.manageInvite, appOrigin })
export const registry = createAppRegistry({ deps, idempotency, limiter, extraActions: enterpriseHost.actions })
// apiTokens.list and apiTokens.create: the scopes a token may hold here, the ones some action checks
// (no recipes:* or live:* on a server without the enterprise code)
deps.tokenScopes = () => registry.neededScopes()
// exec: the sealed runner and the gate. exec.run reaches it through deps; a local script's
// calls (Slatebox-Exec-* headers) reach the gate through the gated registry below.
export const exec = createMeteorExec({ registry, idempotency, presence })
deps.exec = exec.service
ensureExecCollections()

const viewer = viewerClient(Meteor.settings)

// The account a picture is found for: a registered person, or the one behind a token.
async function pictureUser({ userId }) {
  const user = userId ? ownTeam.acting(await Meteor.users.findOneAsync({ _id: userId, isDisabled: { $ne: true } }, { fields: { _id: 1, orgId: 1, isAnonymous: 1, classroom: 1, teams: 1 } })) : null
  if (!user || user.isAnonymous) throw await guestRefusal()
  return user
}

export function mountActions(app) {
  mountHttp(app, gatedRegistry(registry, exec.gate), {
    express,
    // Personal tokens; a move's device sign-in (server/oauth/device.mjs), for the move actions only;
    // the viewer app's sign-in (server/oauth/viewer.mjs), for its read actions only; and each
    // automation service that is on (server/oauth/integrations.mjs: Zapier, Make), for its actions only.
    authenticate: async (req) => {
      const integrations = await integrationClients.enabled()
      const audiences = apiAudiences({ origin: Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(), viewer, integrations })
      const principal = principalFromToken(await apiTokenService.authenticateApiRequest(req, { audience: Object.keys(audiences), waiting: true }), { audiences })
      // the phone app asks its person to sign in again, which gives it the team they have open
      if (principal?.waits && principal.firstParty) return null
      // The phone app's token works only while phones are on: turning them off ends its access at the next request.
      return phonesGate(principal, phonesOn)
    },
    // a token's calls, counted by action and User-Agent (agent-reach), for Admin › Overview
    onAgentCall: countApiCall,
    // the served OpenAPI document's servers: this server's own address (self-hosted ones too)
    origin: () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(),
    // an older diagram hook hears of its person's own slate in the trash (older-hook.mjs)
    trash,
  })
  // A public slate's Mermaid as plain text: /slates/<id>.mmd and .md.
  mountMermaidFiles(app, registry)
  // An agent's export file: /exports/<ticket>/<file name>, for 15 minutes.
  mountExportFiles(app, exportFiles)
  // The one-time addresses a team export downloads from and an import uploads to.
  mountTeamExport(app, express)
  // The one-time address an activity log export downloads from (audit.export).
  mountAuditExport(app)
  // A signed-off version's public page (/verify/<id>) and its signed downloads (/attestations/<id>/<file>).
  mountAttestationRoutes(app)
  // A public course's share picture (/library/<slug>/og.png) and its short share link (/c/<slug>, a 301 to /library/<slug>).
  mountPublicCourseRoutes(app)
  // GET /slate-picture/<id>/<state>.png: what a chat shows with a public slate's link
  mountSlatePictures(app)
  // each account's first action through the app, beside the first by an agent (agent-reach)
  const ddp = {
    defineMethods: (methods) => Meteor.methods(methods),
    makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
    loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
    scopes: API_TOKEN_SCOPES,
  }
  const inApp = noticingFirstAction(registry)
  mountDdp(inApp, { ...ddp })
  // Play on a smart component's page
  Meteor.methods({ 'library.play': boardPlayMethod({ library: deps.library, ...ddp }) })
  DDPRateLimiter.addRule({ type: 'method', name: 'library.play', connectionId: () => true }, PLAY_LIMITS.connection, 60000)
  DDPRateLimiter.addRule({ type: 'method', name: 'library.play', clientAddress: () => true }, PLAY_LIMITS.address, 60000)
  // Import a diagram's file, as itself beside the method's own input (server/diagram-import/road.mjs).
  app.post('/sbupload/import', importRoad({
    signedInUser, registry: inApp, scopes: API_TOKEN_SCOPES, place: deps.importPlace,
    loadUser: (userId) => Meteor.users.findOneAsync({ _id: userId, isDisabled: { $ne: true } }, { fields: { _id: 1, isAnonymous: 1 } }),
  }))
  // A file for the next message in Ask Slatebox (server/chat-files/road.mjs).
  mountChatFiles(app, { signedInUser, place: deps.importPlace })
}

Meteor.startup(async () => {
  await RateWindows.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await ExportFiles.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await ExportFiles.rawCollection().createIndex({ userId: 1 })
  await ensureIdempotencyIndexes(IdempotencyRecords.rawCollection())
})
