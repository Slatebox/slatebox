// Proves the meteor-*.test.mjs behaviour tests guard what they say (2026-12-11 audit C4/T3: "each new test
// fails if the permission check is removed from the method body"). For each guard: the server file loads with
// that guard taken out (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file
// must fail. A guard reworded in the source fails here with "occurs 0 times": move the mutation with it.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { suite } from 'node:test'
import { replicaSetUnavailable } from './mongo-replset.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')

// [test file, server file under web/app, the guard, what it becomes]
const MUTATIONS = [
  // imports/api/common/AuthManager.js userHasClaim: a right counts in the team it is asked for
  ['claim-in-its-team', 'imports/api/common/AuthManager.js', ' || (inTeam !== undefined && user.orgId !== inTeam)', ''],
  ['claim-in-its-team', 'server/methods/users.js', '[CONSTANTS.claims.canEditUsers._id], undefined, { inTeam: actor.orgId }', '[CONSTANTS.claims.canEditUsers._id]'],
  ['claim-in-its-team', 'server/methods/team-member-slates.js', ', undefined, { inTeam: self.orgId ?? null }', ''],
  ['claim-in-its-team', 'server/join-requests/meteor.js', ', undefined, { inTeam: orgId }', ''],
  ['claim-in-its-team', 'server/common/slate-access.js', ', undefined, { inTeam: orgId }', ''],
  ['claim-in-its-team', 'server/projects/access-meteor.js', ', undefined, { inTeam: orgId }', ''],
  ['claim-in-its-team', 'server/actions/mount.js', ', undefined, { inTeam: orgId }', ''],
  // slateAccess.js
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'if (user && await linkOwnerFor(opts.id, user._id)) {', 'if (user) {'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (typeof opts?.id !== 'string')", 'if (false)'],
  ['meteor-slate-access', 'server/sharing/link-owner.js', "return projectCan(await slateProjectRoleOf(board, user), 'share') ? board.userId : null", 'return board.userId'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (!initialize && type !== 'private') await refuseSharing(", 'if (false) await refuseSharing('],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (initialize && type !== 'private' && await sharingRefusalFor(", 'if (false && await sharingRefusalFor('],
  ['meteor-slate-access', 'server/methods/slateAccess.js', '!await users.findOne(withMembers(orgId, { _id: memberId }), { projection: { _id: 1 }, session })', 'false'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'const owner = { _id: slateId, userId }', 'const owner = { _id: slateId }'],
  // collaborators.js
  ['meteor-collaborators', 'server/methods/collaborators.js', '    access,\n    short: shortFor(ask),\n  })', "    access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-private' },\n    short: shortFor(ask),\n  })"],
  ['meteor-collaborators', 'server/methods/collaborators.js', 'readOnly: readOnly === true,', 'readOnly: false,'],
  ['meteor-collaborators', 'server/methods/collaborators.js', 'const wsParams = relayParams({ settings: Meteor.settings, access, legacy: false, short: shortFor(ask) })', "const wsParams = relayParams({ settings: Meteor.settings, access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-edit' }, legacy: false, short: shortFor(ask) })"],
  // account removal: never in a team, nothing before the refund, and the person's own API credentials go
  ['meteor-account-removal', 'server/methods/users.js', 'if (!user || user.orgId || activeMemberships(user).length) return false', 'if (!user) return false'],
  ['meteor-account-removal', 'server/methods/users.js', "refund: () => refundBalance('user:' + user._id),", 'refund: async () => {},'],
  ['meteor-account-removal', 'server/methods/users.js', 'await SlateApiTokens.removeAsync(owner)', ''],
  // guest-id: a guest's id counts only with its secret, at every door, and the secret goes no further
  ['guest-id', 'server/methods/organizations.js', 'guestIdOf(asked?.guestCollaboratorId, asked?.guestSecret)', 'asked?.guestCollaboratorId'],
  ['guest-id', 'server/methods/slates.js', 'guestIdOf(rest.guestCollaboratorId, guestSecret) ?? undefined', 'rest.guestCollaboratorId'],
  ['guest-id', 'server/methods/collaborators.js', 'visitor: guestIdOf(id, guestSecret) ?? undefined,', 'visitor: text(id),'],
  ['guest-id', 'server/methods/collaborators.js', 'id: ask.visitor,', 'id,'],
  ['guest-id', 'imports/api/client/letInAgain.js', "could && fresh?.relayRole !== 'write' && await again()", 'false'],
  ['guest-id', 'imports/api/client/saveSlateLite.js', "|| !await letInAgain({ slateId: slate.options.id, guestCollaboratorId, guestSecret })) throw error", ') throw error'],
  // a sign-off: what its answer names, and a record from before a slate's place stood beside its content
  ['attestations', 'server/attestations/core.mjs', 'const [shown] = await shownRows([row], principal.userId, slate)', 'const shown = row'],
  ['attestations-mongo', 'server/attestations/store.mjs', 'sealedWithPlace: async (id) => Boolean(', 'sealedWithPlace: async (id) => false && Boolean('],
  ['attestations-mongo', 'server/attestations/core.mjs', 'previous.contentHash === canonicalSlate(slate, { makersWords: true }).hash', 'previous.contentHash === canonicalSlate(slate).hash'],
  ['role-change', 'imports/api/client/offlineCanvas.js', '!mine.length && cards.length ? [cardsAlone(cards)] : withCards(mine[0], mine)', 'mine'],
  ['panel-restore', 'imports/api/client/slate-load-slices.mjs', '!MAKERS_WORDS.includes(key) && ', ''],
  ['relay-seats', 'server/common/relay-seat-prints.mjs', '...COURSE_MARK_FIELDS,', "'options.learn.compiled': 1,"],
  // relay-seats: each field a way of losing access shows in, and what is told when it does
  ['relay-seats', 'server/common/relay-seat-prints.mjs', "find('projectAccess', 'projectId', roots, PROJECT_GRANT)", '[]'],
  ['relay-seats', 'server/common/relay-seat-prints.mjs', "find('slateAccess', 'slateId', slateIds, GRANT)", '[]'],
  ['relay-seats', 'server/common/relay-seat-prints.mjs', 'const signedIn = !login ||', 'const signedIn = true ||'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', "...(login && { 'services.resume.loginTokens.hashedToken': login })", ''],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'isDisabled: { $ne: true }, ', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', "if (answer !== 'failed') part", 'part'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'if (!read) return', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', ' || parts.at(-1).length >= PART_ENTRIES', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', 'if (seat.asked !== asked) return', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', '(!seat.ask.readOnly || seat.recheck) && at -', 'at -'],
  ['relay-seats', 'server/common/relay-seats.mjs', '(!seat.ask.readOnly || seat.recheck) && at -', '!seat.ask.readOnly && at -'],
  ['relay-seats', 'server/common/relay-seats.mjs', '(seat.until !== null && seat.until <= at)', 'false'],
  ['relay-seats', 'server/common/relay-seats.mjs', "over.set(first, { room: token.room, role: 'none', until: token.exp, sentAt: 0 })", 'token.gone = true'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'if (open) recheck = true', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', 'heldBy(asked.login ?? caller, access.room)', 'heldBy(caller, access.room)'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'heldBy(asked.login ?? caller, access.room)', 'heldBy(asked.login, access.room)'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'JSON.stringify([who, room])', 'JSON.stringify([who])'],
  ['relay-seats', 'server/methods/collaborators.js', 'details.wsParams.token, this?.connection?.id)', 'details.wsParams.token)'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'seat.print = null\n    },', '},'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'for (const page of seat.pages) page(role)', ''],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'if (!held?.n || held.role !== next.role) return', ''],
  // publications.js
  ['meteor-publications', 'server/publications.js', 'if (!await canReadComments(this.userId, slate, byLink)) return this.ready()', 'if (!slate) return this.ready()'],
  // comments through a project's link: the key's role, that project only, asked again while a drawer is open
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'may(userId, record, how)', 'may(userId, record)'],
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'const how = { projectKey, inPage }', 'const how = { projectKey }'],
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'const how = { projectKey, inPage }', 'const how = { inPage }'],
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', "tell({ when: gone ? 'now' : names?.length && names.every((name) => name === 'sharingRevision') ? 'mark' : 'soon' })", 'void tell'],
  ['project-link-comments', 'server/projects/core.mjs', 'if (narrowed) await askAgainIn([drive._id], { session })', ''],
  ['project-link-comments', 'server/actions/slate-access.mjs', 'projectKey: byProjectLink ? ctx.projectKey : null', 'projectKey: null'],
  ['project-link-comments', 'server/methods/comments.js', '{ projectKey: cleanProjectKey(opts.projectKey), inPage: true }))\n    throw new Meteor.Error(403, \'You can', '{ projectKey: cleanProjectKey(opts.projectKey) }) && !comment)\n    throw new Meteor.Error(403, \'You can'],
  ['meteor-publications', 'server/publications.js', 'if (!slate || !await canReadTalk(this.userId, slate, { inPage: true })) {', 'if (!slate) {'],
  ['meteor-publications', 'server/publications.js', 'if (!await canReadSlate(this.userId, slate, { architectureLink: true, inPage: true })) continue', ''],
  ['meteor-publications', 'server/publications.js', 'if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true, ...byLink })) {', 'if (!slate) {'],
  // a page opened by a project's link: voice and calls are for whom its comments are for
  ['project-link-page', 'server/voice/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> canReadComments(userId, slate)'],
  ['project-link-page', 'server/methods/daily.js', 'keepSlateReadable(this, slate, { inPage: true, may: canReadComments })', 'keepSlateReadable(this, slate, { inPage: true })'],
  ['project-link-page', 'server/voice/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> Boolean(slate)'],
  ['project-link-page', 'server/metering/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> canReadComments(userId, slate)'],
  ['project-link-page', 'server/metering/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> Boolean(slate)'],
  // every other door answers a project's link as the slate's own link of that kind, for a page alone
  ['project-link-same-as-slate', 'server/actions/walkthroughs.mjs', 'inPage: ctx.inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/walkthroughs.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/learn.mjs', 'inPage: ctx.inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/learn.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/slate-copy.mjs', 'inPage: inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/slate-copy.mjs', 'inPage: inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/slate-access.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: false'],
  ['project-link-same-as-slate', 'server/actions/slate-access.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-same-as-slate', 'server/actions/slate-security.mjs', '{ inPage: inPage === true }', '{}'],
  ['project-link-same-as-slate', 'server/actions/slate-security.mjs', '{ inPage: inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/slate-import-core.mjs', '{ inPage: inPage === true }', '{}'],
  ['project-link-same-as-slate', 'server/actions/slate-import-core.mjs', '{ inPage: inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/slate-diagram-import.mjs', '  if (checked.byLink) throw ownRightRequired()\n', ''],
  ['project-link-same-as-slate', 'server/actions/slate-diagram-import.mjs', 'if (checked.byLink && input.url !== undefined) throw ownRightRequired()', ''],
  ['project-link-same-as-slate', 'server/actions/attestations.mjs', 'deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })', 'deps.resolveSlateForUser(shareId, principal.userId)'],
  ['attestations', 'server/attestations/core.mjs', 'if (!row.slateDeleted && await heldBack({ canEdit: own?.canEdit === true, slate: { shareId: row.shareId } })) throw', 'if (false) throw'],
  ['attestations', 'server/attestations/core.mjs', 'if (await heldBack({ slate: { shareId: row.shareId } })) throw', 'if (false) throw'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', '  async function readable(principal, shareId, { inPage = false } = {}) {', '  async function readable(principal, shareId, { inPage = true } = {}) {\n    inPage = true'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', "${page ? '|page' : ''}", ''],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', "id, { inPage: page === '1' })", 'id)'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', 'page: Boolean(by) && inPage === true', 'page: Boolean(by)'],
  ['project-link-same-as-slate', 'server/actions/slate-update-settings.mjs', 'inPage: ctx.inPage === true', 'inPage: false'],
  ['project-link-same-as-slate', 'server/actions/slate-update-settings.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/audit.mjs', ', { inPage: inPage === true }', ''],
  ['project-link-same-as-slate', 'server/vendor-icon-credits.js', ', true, null, { inPage: true }', ''],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', 'resolvePresentationSlate(id, userId, true, null, { inPage: true })', 'resolvePresentationSlate(id, userId)'],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', 'principal.userId, { inPage: ctx.inPage === true })', 'principal.userId)'],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', 'principal.userId, { inPage: ctx.inPage === true })', 'principal.userId, { inPage: true })'],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', '        inPage: inPage === true,\n', ''],
  ['project-link-same-as-slate', 'server/rooms/meteor.js', '{ inPage: room.inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/slate-trail.mjs', 'const look = lookOf(deps, principal, inPage === true)', 'const look = lookOf(deps, principal)'],
  ['project-link-same-as-slate', 'server/actions/slate-trail.mjs', 'const look = lookOf(deps, principal, inPage === true)', 'const look = lookOf(deps, principal, true)'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', 'guardPresentation(args.slate.shareId, user._id, { inPage: true })', 'guardPresentation(args.slate.shareId, user._id)'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', '  const slateOf = await guardPublishing(slateShareId, user._id)', '  const slateOf = await guardPresentation(slateShareId, user._id, { inPage: true })'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', '  const mayPublish = !slateDetails || ', '  const mayPublish = true || '],
  ['project-link-same-as-slate', 'server/actions/agent-suggestions.mjs', '{ inPage: ctx.inPage === true }', '{ inPage: false }'],
  ['project-link-same-as-slate', 'server/actions/agent-suggestions.mjs', '{ inPage: ctx.inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', 'const byLink = { projectKey: ctx.projectKey, inPage: ctx.inPage === true }', 'const byLink = { projectKey: ctx.projectKey }'],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', '(ctx.projectKey || ctx.inPage === true) && !(await', 'ctx.projectKey && !(await'],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', 'Boolean(projectKey || inPage === true)', 'Boolean(projectKey)'],
  ['project-link-same-as-slate', 'server/actions/pending-cards.mjs', '  load: loadSlateForCaller(false, { byProjectLink: true }),', '  load: loadSlateForCaller(false),'],
  ['project-link-same-as-slate', 'server/common/chat-line.js', 'await findSlate({ shareId: doc.slateShareId }), { inPage: true })', 'await findSlate({ shareId: doc.slateShareId }))'],
  ['project-link-same-as-slate', 'server/permissions.js', 'canCommentSlate(userId, await findSlate({ slateId: doc.slateId }), { inPage: true })', 'canCommentSlate(userId, await findSlate({ slateId: doc.slateId }))'],
  ['project-link-same-as-slate', 'server/permissions.js', 'canReadSlate(userId, await findSlate({ slateId: doc.slateId }), { inPage: true })', 'canReadSlate(userId, await findSlate({ slateId: doc.slateId }))'],
  ['project-link-same-as-slate', 'server/methods/presentationStepSlate.js', 'canReadSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate)'],
  ['project-link-same-as-slate', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable(', 'if (slate && await canReadComments(this.userId, slate)) await showWhileReadable('],
  ['project-link-same-as-slate', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable(', 'if (slate && await canReadSlate(this.userId, slate, { inPage: true })) await showWhileReadable('],
  ['project-link-same-as-slate', 'server/methods/comments.js', 'await findSlate({ slateId: comment.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true })', 'await findSlate({ slateId: comment.slateId }), { projectKey: cleanProjectKey(opts.projectKey) })'],
  ['project-link-same-as-slate', 'server/methods/comments.js', 'await findSlate({ slateId: opts.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true })', 'await findSlate({ slateId: opts.slateId }), { projectKey: cleanProjectKey(opts.projectKey) })'],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', "!board) throw unavailable()\n    const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })", "!board) throw unavailable()\n    const access = await resolveCreativeSlate(shareId, this.userId)"],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', '      const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })', '      const access = await resolveCreativeSlate(shareId, this.userId)'],
  // a mention tells who may read the comments, and answers only about people its author was offered
  ['project-link-comments', 'server/methods/messages.js', '  const told = recipients.filter((_, i) => reads[i])', '  const told = recipients'],
  ['project-link-comments', 'server/methods/messages.js', 'canReadComments(id, slate, { inPage: true })', 'canReadComments(id, slate)'],
  ['meteor-admin-guards', 'server/methods/messages.js', '  return { told, missed: kept.filter((id) => offered.has(id)) }', '  return { told, missed: kept }'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (seesTeamList(author, author.orgId) && await AuthManager', 'if (await AuthManager'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (slate.orgId !== author.orgId && seesTeamList(author, slate.orgId)) lists', 'if (slate.orgId !== author.orgId) lists'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'inPage: true })) return { cannot: [] }', 'inPage: true })) return { cannot: opts.ids }'],
  ['project-link-comments', 'server/publications.js', '!row.commentId || mayRead(row.slateId)', 'true'],
  ['project-link-comments', 'server/publications.js', '{ mayShow: bellReader(this.userId) }', '{}'],
  ['meteor-publications', 'server/common/outside-names.mjs', 'if (mayShow && !(await mayShow(row))) return null', ''],
  ['meteor-publications', 'server/common/outside-names.mjs', 'if (!now) { if (sent.delete(id)) sub.removed(name, id) }', 'if (!now) return'],
  ['project-link-comments', 'server/methods/users.js', 'slateProjectRoleOf(slate, user, { inPage: true })', 'slateProjectRoleOf(slate, user)'],
  // whoever talks or starts a call by a project's link pays for it themselves
  ['project-link-payer', 'server/voice/open.mjs', 'deps.tickets.mint({ userId: user._id,', 'deps.tickets.mint({ userId: slate?.userId ?? user._id,'],
  ['project-link-payer', 'server/methods/daily.js', "payer: { type: 'user', id: user._id } }\n  if (meterOn()) {", "payer: { type: 'user', id: user._id } }\n  user = await Meteor.users.findOneAsync('owner')\n  if (meterOn()) {"],
  // the vote, the timer, the private round and the workshop room of a page opened by a project's link
  ['project-link-facilitation', 'server/voting/meteor.js', 'userId, true, null, { inPage: true })', 'userId)'],
  ['project-link-facilitation', 'server/voting/meteor.js', 'canCommentSlate(userId, slate, { inPage: true })', 'canCommentSlate(userId, slate)'],
  ['project-link-facilitation', 'server/ideas/meteor.js', 'userId, true, null, { inPage: true })', 'userId)'],
  ['project-link-facilitation', 'server/ideas/meteor.js', 'canCommentSlate(userId, slate, { inPage: true })', 'canCommentSlate(userId, slate)'],
  ['project-link-facilitation', 'server/methods/workshop-rooms.js', 'canReadSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate)'],
  ['project-link-facilitation', 'server/methods/workshop-rooms.js', 'canEditSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate, { inPage: true })'],
  ['project-link-facilitation', 'server/actions/votes.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-facilitation', 'server/actions/votes.mjs', "loadFor('run', { byProjectLink: false })", "loadFor('run')"],
  ['project-link-facilitation', 'server/actions/ideas.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-facilitation', 'server/actions/ideas.mjs', "loadFor('run', { byProjectLink: false })", "loadFor('run')"],
  ['project-link-facilitation', 'server/actions/ddp.mjs', 'projectKey, inPage: true }))', 'projectKey }))'],
  ['project-link-agent-feed', 'server/publications.js', 'if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true, ...byLink })) {', 'if (!canEdit && !byLink.projectKey && !await canReadSlate(this.userId, slate, { architectureLink: true })) {'],
  ['meteor-publications', 'server/publications.js', '{ fields: runFields(canEdit) }', '{ fields: runFields(true) }'],
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadTalk(this.userId, slate, { inPage: true })) {', 'if (slate) {'],
  ['meteor-publications', 'server/sharing/access-publication.mjs', '$or: [', '$or: [{},'],
  // the managed slate's rows only for someone who may manage it (sharing/link-owner.js)
  ['meteor-publications', 'server/publications.js', 'slateId && await keepSlateManaged(this, slateId) ? slateId : null', 'slateId'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'if (!await linkOwnerFor(slateId, userId)) return false', ''],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'async () => Boolean(await linkOwnerFor(slateId, userId))', 'async () => true'],
  // open subscriptions hear of every change their person's right rests on, in the project their slate is in now
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: (fresh, unmarked) => slateStillReadable({', 'ask: async () => true, still: () => slateStillReadable({'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '(now) => canEditSlate(sub.userId, now, { projectKey, inPage }), canEdit)', '() => canEdit, canEdit)'],
  ['meteor-publications', 'server/link-protection/live-recheck.mjs', '...await projectKeys(subject.projectId)', ''],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'ProjectAccess.find({ projectId: driveId }', "ProjectAccess.find({ projectId: 'none' }"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', ", 'options.isPublic', 'options.isUnlisted', 'options.isPrivate'], (", '], ('],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Projects.find({ _id: projectId }', "Projects.find({ _id: 'none' }"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Permissions.find({ userId }', "Permissions.find({ userId: 'none' }"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Meteor.users.find({ _id: userId }', "Meteor.users.find({ _id: 'none' }"],
  // a row that names someone else, or an address, is not asked about; and nothing stays open that ended while it opened
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "tell({ when: 'now', who: row.userId })", "tell({ when: 'now' })"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "else if (row.kind !== 'user') tell", 'else tell'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '  await kept.ready\n', ''],
  // the people after "@": a page left open follows its person
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '...PERSON_FIELDS, ...VIEWER_FIELDS, isMasterUser', '...PERSON_FIELDS, isMasterUser'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '`follows ${followed += 1}`', "'follows'"],
  ['meteor-publications', 'server/common/slate-people.mjs', 'if (part && right !== wanted) { part.end(true)', 'if (part && right !== wanted) { part.end(false)'],
  ['meteor-publications', 'server/common/slate-people.mjs', 'wanted = seesTeamList(viewer, orgId)', 'wanted = wanted || seesTeamList(viewer, orgId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (!(await listenTo(seat, keys))) return out', 'listenTo(seat, keys)\n      return out'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'let seat = seats.get(key)', 'let seat = null'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "if (when !== 'join') doubt(seat)", ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (seat.heard === heard) {', '{'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (whole && seat.own) doubt(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (projectIds.some((id) => !seat.watches.has(`project:${id}`))) doubt(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '!quiet || seat.known.get(one.name) !== one.want', '!quiet || !seat.known.has(one.name)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.settled && seat.known.get(name) === want', 'seat.settled && seat.known.has(name)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'const line = lines.find((one) => one.size)', 'const line = lines.findLast((one) => one.size)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', ' && asking < atMost', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.since !== null) one.since += waited(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'one.since + waited(seat) + UNANSWERED_MS', 'one.since + UNANSWERED_MS'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', ', one.first + MOST_MS)', ')'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.lined === null ? Infinity : Math.max(seat.lined, answeredAt) + UNANSWERED_MS', 'Infinity'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '        answeredAt = now()\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'hold = setTimer(() => { free(); work() }, HOLD_MS)', 'hold = setTimer(() => {}, HOLD_MS)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "when === 'mark' ? Math.max(now() + SOON_MS, seat.marked + MARK_REST_MS) : ", "when === 'mark' ? now() : "],
  // no notice of a change came, and no answer to a question
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '  regular: regularPass,\n', ''],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'recipe: unmarked,', 'recipe: () => unmarked(false),'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '  regular?.also?.(', '  void (() => '],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'some((one) => seat.unmarked.has(one.name))', 'some(() => false)'],
  // one recheck of what is open on a slate: the ears are the slate's marks, and what each side brought stays
  ['live-recheck-pass', 'server/link-protection/live-recheck.mjs', 'seat.gone || [...seat.members]', '[...seat.members]'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'await ownerInTrash(slateId) === sub.userId ? want : !want', 'false ? want : !want'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '      ownerWhileTrashed,\n', '      ownerWhileTrashed: async () => null,\n'],
  ['live-recheck-pass', 'server/link-protection/live-recheck.mjs', 'return Boolean(sub.userId) && (await ownerWhileTrashed()) === sub.userId', 'return Boolean(sub.userId)'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', "  if (strange.length) throw new TypeError(", "  if (strange.length) console.warn("],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'return JSON.stringify([typeof right === \'function\' ? rights.get(right) : right, how])', 'return JSON.stringify([typeof right === \'function\' ? rights.get(right) : right])'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', "rights.set(right, `may ${named += 1}`)", "rights.set(right, 'may')"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "name ? `named ${name}` : may || ", "name ? `named ${name}` : "],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "['sharingRevision', 'userId', 'projectId', ", "['sharingRevision', 'userId', "],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "['sharingRevision', 'userId', 'projectId', ", "['sharingRevision', 'projectId', "],
  ['followed-feeds', 'server/presence/publication.js', "['userId', 'orgId', 'projectId', ", "['userId', 'orgId', "],
  ['followed-feeds', 'server/agents/suggestions-publication.js', "['userId', 'orgId', 'projectId', ", "['userId', 'orgId', "],
  ['followed-feeds', 'server/methods/creative-slates.js', "'userId', 'orgId', 'projectId', 'sharingRevision', ", "'userId', 'orgId', 'sharingRevision', "],
  ['meteor-publications', 'server/publications.js', "    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })\n    msearch", '    await keepSlateReadable(this, slate, { inPage: true })\n    msearch'],
  ['meteor-publications', 'server/publications.js', "    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })\n    return Transcripts", '    await keepSlateReadable(this, slate, { inPage: true })\n    return Transcripts'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '() => { seat.passed = false }', '() => {}'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '      else if (!one.open) finish(one)\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "    if (retry) again(seat, 'retry')\n", ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '    if (!seat.limit) limit(seat)\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '{ one.since = null; one.open = true }', '{ one.open = true }'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'answers.set(name, await inTime(() => ask(subject, unmarked)))', 'answers.set(name, await ask(subject, unmarked))'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'const slateOf = (slateId) => inTime(() => readSlate(slateId))', 'const slateOf = async (slateId) => readSlate(slateId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => driveIdOf(projectId))', 'await driveIdOf(projectId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => nextEnd(seat.slateId))', 'await nextEnd(seat.slateId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'one.ready = inTime(() => opening)', 'one.ready = opening'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.hear.size && !one.failed) one.handle = handle; else handle.stop()', 'one.handle = handle'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '{ one.stop(); if (seat.watches.get(key) === one) seat.watches.delete(key) }', '{}'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'hold = setTimer(() => { free(); work() }, HOLD_MS)', 'hold = setTimer(() => {}, HOLD_MS)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.name === name && one.want !== answers.get(name)) finish(one)', 'void one'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (late) return; ', ''],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'if (mine === asked) tell(viewer)', 'tell(viewer)'],
  // the regular pass over what is open of projects: read together, asked where it changed; nobody asked while the database is
  // away, and everyone whose part cannot be read twice in a row while it is there
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'was?.print !== rests.print || ', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'some(({ name }) => seat.unmarked.has(name))', 'some(() => false)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (rests) seat.rests = rests', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (prints) ({ found, error } = await readPrints(open))', 'if (prints) { ({ found, error } = await readPrints(open)); if (error) found = null }'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (there) seat.unread += 1', 'seat.unread += 1'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (seat.unread < 2) return false', 'if (seat.unread < 1) return false'],
  ['live-recheck-away', 'server/link-protection/live-recheck.mjs', 'if (seat.unread < 2) return false', 'return false'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.rests = rests\n      seat.unread = 0', 'seat.rests = rests'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (now() - began >= ANSWER_MS) break', 'break'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (now() - began >= ANSWER_MS) break', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (error) throw error', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(answers)', 'await answers()'],
  ['live-recheck-away', 'server/link-protection/live-recheck-meteor.js', '  answers: () => Slates.rawCollection().findOne({}, { projection: { _id: 1 } }),\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'passAgain = setTimer(() => { passProjects().catch(() => {}) }, PASS_AGAIN_MS)', 'void 0'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => prints(part))', 'await prints(part)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'settled(seat, () => listKeys(seat)), readBefore(seat)]', 'settled(seat, () => listKeys(seat))]'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '...await projectKeys(seat.projectId)] })), readBefore(seat)]', '...await projectKeys(seat.projectId)] }))]'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'projectIds.every((id) => one.of.has(id))', 'true'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '  prints,\n', ''],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'ask: (...given) => onlyKnown(() => ask(...given))', 'ask'],
  ['live-recheck-pass', 'server/recipes-hooks.mjs', 'return notKnown(error, null)', 'return null'],
  ...["among('permissions', 'userId', userIds, CLAIM)", "among('identities', 'userId', userIds, ROSTER_ROW)", "among('classes', 'teacherUserId', userIds, CLASS_ROW)", "among('organizations', 'classroom.teacherId', userIds, TEAM)",
    "among('users', '_id', owners, { 'classroom.student': 1 })", "among('identities', 'userId', owners, ROSTER_ROW)", "among('connections', '_id', rosterIds, ROSTER)"]
    .map((read) => ['project-prints', 'server/projects/project-prints.mjs', read, '[]']),
  ['project-prints', 'server/projects/project-prints.mjs', 'const held = await heldOf(left)', 'const held = new Map()'],
  ['project-prints', 'server/projects/project-prints.mjs', '...projectIds.filter((id) => !project.has(id))', ''],
  ['project-prints', 'server/projects/project-access.mjs', '(reads ? reads.held : await heldDrives(user._id))', '(reads ? null : await heldDrives(user._id))'],
  ['project-prints', 'server/projects/api.mjs', 'JSON.stringify([userId, isOnlyKnown()])', 'JSON.stringify([userId])'],
  ['project-prints', 'server/roster/staff-reach.mjs', 'return notKnown(error, fallback)', 'return fallback'],
  // what is open of projects, recipes, agents and boards (their publications as they are written)
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: async () => Boolean(await roleFor())', 'ask: async () => true'],
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: async () => Boolean(await mayStill())', 'ask: async () => true'],
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'projectIds: driveIds, ', ''],
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', '`${name} ${JSON.stringify(driveIds)}`', 'name'],
  ['live-recheck-publications', 'server/methods/creative-slates.js', 'opens: Boolean(opened?.slate && opened.accessLevel)', 'opens: true'],
  ['live-recheck-publications', 'server/methods/creative-slates.js', "'projectId', 'sharingRevision', ", ''],
  ['meteor-publications', 'server/publications.js', 'return Slates.find({ _id: slateId, userId: Meteor.userId() })', 'return Slates.find({ _id: slateId })'],
  ['meteor-publications', 'server/publications.js', '  ) {\n    msearch.userId = this.userId\n  } else if', '  ) {\n  } else if'],
  // aiContent (edges A3): an aid alone is not a key
  ['meteor-publications', 'server/publications.js', 'userId: { $ne: this.userId } })\n      }\n      return', '})\n      }\n      return'],
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable', 'await showWhileReadable'],
  ['meteor-publications', 'server/publications.js', "      for (const id of sent) sub.removed('aiContent', id)\n", ''],
  // social-signin/connect.js and meteor.js
  ['meteor-social-signin', 'server/social-signin/connect.js', 'const tokenHash = connectionId ? Accounts._getLoginToken(connectionId) : null', "const tokenHash = 'one-session-for-all'"],
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, usedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, returnedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (await captureConnect(key, credential, rest[0])) return undefined', 'await captureConnect(key, credential, rest[0])'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', '    keepIdentityOnly(credential.serviceName, credential.serviceData)\n', '\n'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  // openai.js
  ['meteor-openai', 'server/methods/openai.js', '  if (!user || !slate) return false\n  return canEditSlate(user._id, slate)', '  if (!user || !slate) return false\n  return slate.userId === user._id || Boolean(slate.options?.isPublic) || canEditSlate(user._id, slate)'],
  ['meteor-openai', 'server/methods/openai.js', "if (!canEdit) throw new Meteor.Error('not-authorized')", ''],
  ['meteor-openai', 'server/methods/openai.js', 'if (!(await canUserEditSlate(user, slate))) {', 'if (false) {'],
  ['meteor-openai', 'server/methods/openai.js', 'if (slate && !await canEditSlate(user._id, slate)) throw', 'if (false) throw'],
  ['meteor-openai', 'server/methods/openai.js', 'if (owner && owner.userId !== user._id && !(opts.shareId && owner.slateShareId === opts.shareId)) {', 'if (false) {'],
  ['meteor-openai', 'server/methods/openai.js', '!d.url.startsWith(ownFiles) ||', ''],
  ['meteor-openai', 'server/methods/openai.js', '{ _id: doc._id, userId: this.userId }', '{ _id: doc._id }'],
  ['meteor-openai', 'server/methods/openai.js', 'if (user && shareId && await canReadComments(user._id, await findSlate({ shareId }), { inPage: true })) {', 'if (user && shareId) {'],
  ['meteor-openai', 'server/methods/openai.js', '          userId: Meteor?.userId(),\n          orgId: user.orgId,\n          shareId: opts.shareId,', '          userId: opts.userId || Meteor?.userId(),\n          orgId: opts.orgId || user.orgId,\n          shareId: opts.shareId,'],
  // Meteor 3 answers Meteor.user() on the server with a promise: the conversation lost its team
  ['meteor-openai', 'server/methods/openai.js', '          orgId: user.orgId,\n          shareId: opts.shareId,', '          orgId: Meteor?.user()?.orgId,\n          shareId: opts.shareId,'],
  // ai/processConversation.js
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const delQuery = {\n      slateShareId: aiOpts.shareId,\n', '    const delQuery = {\n'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', 'userId: `ai`,\n    text,\n    type: CONSTANTS.messageTypes.chat,\n    // a meter refusal handed to the pipeline: the person refused is offered the pay sheet\'s action\n    ...(refusal && { refusal: { code: refusal.code, userId: aiOpts.userId } }),', 'userId: `ai`,\n    text,\n    type: CONSTANTS.messageTypes.chat,\n    ...(refusal && { refusal: { code: refusal.code } }),'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const node = {\n      aid: aiOpts.id,\n      userId: aiOpts.userId,\n', '    const node = {\n      aid: aiOpts.id,\n'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n      userId: Meteor.userId(),\n', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n'],
  // meteor-admin-guards (posture-1213 P2-1): every administrator guard, then the owner-scoped methods
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free budget.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free agent allowance.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free agent allowance.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see Slatebox staff metering.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change Slatebox staff metering.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(adminId)) throw new Meteor.Error('denied', 'Only an administrator can change free use.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free budget.')", ''],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'const REAL = { isAnonymous: { $ne: true }, isDisabled: { $ne: true } }', 'const REAL = {}'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (opts.confirm !== true) {', 'if (false) {'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'await Messages.countDocuments({ ...which, read: true })', 'await Messages.countDocuments({ ...which })'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (sent) await auditSend(adminId, resolved, template, { sendId, sent, stopped: true })', ''],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (page.length < SEND_BATCH) break', 'break'],
  ['meteor-admin-guards', 'server/growth/meteor.js', "if (!(await isInstanceAdmin(this.userId))) throw new Meteor.Error('denied',", 'if (false) throw new Meteor.Error(\'denied\','],
  ['meteor-admin-guards', 'server/upload-removal.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/installs/meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/installs/pings-meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/installs/hostnames-meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/library/demand-meteor.js', "if (!(await isInstanceAdmin(this.userId))) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/agent-reach/sov-meteor.js', "if (!userId || (await isInstanceAdmin(userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/admin/unlinked-meteor.js', "if (!await isInstanceAdmin(userId)) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/education/meteor.js', "if (!userId || !(await isInstanceAdmin(userId))) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/rooms/meteor.js', "if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\\'s admins see this.')", ''],
  ['meteor-admin-guards', 'server/rooms/meteor.js', "if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\\'s admins change this.')", ''],
  ['meteor-admin-guards', 'server/social-signin/meteor.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/users.js', '    await isInstanceAdmin(Meteor.userId())\n  ) {', '    true\n  ) {'],
  // users.delete: never while in a team; only the caller's own rows
  ['meteor-admin-guards', 'server/methods/users.js', 'if (!user || user.orgId || activeMemberships(user).length) return false', 'if (!user) return false'],
  ['meteor-admin-guards', 'server/methods/users.js', '  const owner = { userId: user._id }\n  // their integrations', '  const owner = {}\n  // their integrations'],
  // excalidraw.fetchShare: the id's shape, 20 an hour, the size cap, no redirects
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', "if (typeof id !== 'string' || !SHARE_ID.test(id)) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', 'if (mine.length >= 20) throw', 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', 'if (size > MAX_BYTES) throw', 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', "redirect: 'error', ", ''],
  // workshops.restore and saveCanvas; nativeCanvas.recipe
  ['meteor-admin-guards', 'server/methods/workshops.js', 'const slate = await Slates.findOneAsync({ shareId, userId: this.userId }, { fields: { workshop: 1 } })', 'const slate = await Slates.findOneAsync({ shareId }, { fields: { workshop: 1 } })'],
  ['meteor-admin-guards', 'server/methods/workshops.js', "if (!user) throw new Meteor.Error('sign-in', 'Open a guest account or sign in to save a slate.')", ''],
  ['meteor-admin-guards', 'server/methods/recipe-conversation.js', "if (!access?.slateBase || !access.accessLevel) throw new Meteor.Error('unavailable', 'Open a slate you can see.')", ''],
  ['meteor-admin-guards', 'server/methods/chatWoot.js', 'if (Meteor.userId() && token) {', 'if (token) {'],
  ['meteor-admin-guards', 'server/methods/chatWoot.js', 'if (Meteor.settings?.public?.chatWoot?.enabled === false) return null', ''],
  // creativeSlates.save: every creative kind saves (walk D 2026-12-13: moon gallery refused), for those who may edit, as its own kind
  ['meteor-creative-save', 'server/methods/creative-slates.js', 'const slate = slateAsCreative(access.slateBase, board)', 'const slate = slateAsBoard(access.slateBase, board)'],
  ['meteor-creative-save', 'server/methods/creative-slates.js', "    if (!access?.canEdit) throw unavailable()\n    // The slate as this board sees it", '    // The slate as this board sees it'],
  ['meteor-creative-save', 'server/methods/creative-slates.js', 'if (!config || draft?.kind !== config.kind) throw unavailable()', 'if (!config) throw unavailable()'],
  ['meteor-creative-save', 'imports/api/common/slate-boards.mjs', "if (id !== MAIN_BOARD || model.kind === 'workshop') return slateAsBoard(slate, id)", "if (model.kind === 'workshop') return slateAsBoard(slate, id)"],
  // meteor-owner-guards (posture-1214 P2-3): the owner-scoped wrappers' checks
  ['meteor-owner-guards', 'server/methods/live-presentation.mjs', 'if (!access?.canEdit || !drawn) throw', 'if (!drawn) throw'],
  ['meteor-owner-guards', 'server/methods/live-presentation.mjs', 'digest(userId, args.controlKey) !== live.sessionId ||', ''],
  ['meteor-owner-guards', 'server/vendor-icon-credits.js', "if (!access?.canEdit) throw new Meteor.Error('unavailable', 'Open a slate you can edit.')", ''],
  ['meteor-owner-guards', 'server/methods/workshop-rooms.js', 'const slate = await Slates.findOneAsync({ shareId, userId: this.userId }, { fields: { ...slateFields, workshop: 1 } })', 'const slate = await Slates.findOneAsync({ shareId }, { fields: { ...slateFields, workshop: 1 } })'],
  ['meteor-owner-guards', 'server/methods/workshops.js', "const selector = { userId: this.userId, 'workshop.version': 1 }", "const selector = { 'workshop.version': 1 }"],
  ['meteor-owner-guards', 'server/voice/meteor.js', "if (!this.userId) return { available: false, code: 'sign-in' }", ''],
  // a team's own feeds, and what shows the agents on a slate, end with their person's right
  ['feeds-end', 'server/publications.js', 'if (user?.orgId) await keepTeamOpen(this, user.orgId)\n  // A team import', '// A team import'],
  ['feeds-end', 'server/publications.js', '    await keepTeamPeople(this, user.orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '  await keepTeamPeople(this, orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '    // the team\'s packs are among them\n    if (user?.orgId) await keepTeamOpen(this, user.orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '    await keepTeamOpen(this, user.orgId)\n    return Permissions', '    return Permissions'],
  ['feeds-end', 'server/publications.js', '    await keepTeamOpen(this, user.orgId)\n    return OrganizationSettings', '    return OrganizationSettings'],
  ['feeds-end', 'server/publications.js', '        askAgain(0)\n', ''],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'person?.orgId === orgId && (!right', '(!right'],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', '(!right || Boolean(await right(userId, orgId)))', 'true'],
  // a read that fails is never a no: each back to a read of Meteor's own, which answers that there is no row
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'const person = await readOne(Meteor.users, { _id: userId }, { orgId: 1 })', 'const person = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })'],
  ['feeds-end', 'imports/api/common/AuthManager.js', 'await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { orgId: 1 } })', 'await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })'],
  ['feeds-end', 'imports/api/common/AuthManager.js', 'const permissions = Meteor.isServer', 'const permissions = false'],
  ['feeds-end', 'server/common/known-read.js', '(userId ? onlyKnown(() => readOne(Meteor.users, { _id: userId }, fields)) : undefined)', '(userId ? readOne(Meteor.users, { _id: userId }, fields) : undefined)'],
  ['feeds-end', 'server/common/known-read.js', 'const answer = notKnown(error, otherwise)', 'const answer = otherwise'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', '    for (const one of seat.members) if (!present.includes(one)) one.open = true\n', ''],
  ['feeds-end', 'server/common/slate-access.js', 'return readOne(Meteor.users, { _id: userId }, {', 'return Meteor.users.findOneAsync({ _id: userId }, {'],
  ['feeds-end', 'server/common/slate-access.js', 'readAll(SlateAccess, query, grantFields)', 'SlateAccess.find(query, { fields: grantFields }).fetchAsync()'],
  ['link-reads', 'server/common/slate-access.js', '    if (!links) return false\n    if (!links.some(isGuarded)) return true', '    if (!links?.some(isGuarded)) return true'],
  ['link-reads', 'server/common/slate-access.js', 'await knownOrNull(() => readAll(SlateAccess, { slateId: slate._id,', 'await (async (ask) => ask())(() => readAll(SlateAccess, { slateId: slate._id,'],
  ['link-reads', 'server/methods/slates.js', 'listGrants: query => onlyKnown(() => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 }))', 'listGrants: query => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 })'],
  ['link-reads', 'server/methods/slates.js', 'findGrant: query => onlyKnown(() => readOne(SlateAccess, query))', 'findGrant: query => readOne(SlateAccess, query)'],
  ['feeds-end', 'server/publications.js', 'may = await onlyKnown(async () => {', 'may = await (async (fn) => fn())(async () => {'],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'end() { open = false; if (!over) changed() }', 'end() { if (!over) changed() }'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`] })), readBefore(seat)', 'settled(seat, async () => ({ keys: [] })), readBefore(seat)'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`] })), readBefore(seat)', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`, `given:${seat.userId}`] })), readBefore(seat)'],
  ['feeds-end', 'server/presence/publication.js', '  reading.again()\n  refresh()', '  refresh()'],
  ['feeds-end', 'server/agents/suggestions-publication.js', '  reading.again()\n  refresh()', '  refresh()'],
  ['feeds-end', 'server/methods/creative-slates.js', '    handles.push(slate)\n    reading.again()\n', '    handles.push(slate)\n'],
  ['feeds-end', 'server/ideas/meteor.js', '  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()\n', ''],
  ['feeds-end', 'server/voting/meteor.js', '  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()\n', ''],
  // sharing/named-access.mjs: a name on a slate lasts as long as the person is in its team
  ['named-access', "server/sharing/named-access.mjs", "    if (row.endedAt) return false\n", ""],
  ['named-access', "server/sharing/named-access.mjs", "if (team) return isMemberOf(user, team)", "if (team) return true"],
  ['named-access', "server/sharing/named-access.mjs", "const byId = new Map([...trashed, ...here]", "const byId = new Map([...here]"],
  ['named-access', "server/sharing/named-access.mjs", "    await askAgain(rows)\n    return rows.length\n  }\n\n  return", "    return rows.length\n  }\n\n  return"],
  // ownerLeft: a classmate's kept name ended with its student owner leaving the roster, and open pages ask again
  ['named-access', "server/sharing/named-access.mjs", "    await askAgain(rows)\n    return rows.length\n  }\n\n  // studentsKeep", "    return rows.length\n  }\n\n  // studentsKeep"],
  ['named-access', 'server/teams/store.js', 'namedAccess.membershipEnded(userId, orgId, ENDED.left)', 'null'],
  ['named-access', "server/teams/teams-core.mjs", "if (!joined) await io.membershipStarting(userId, row.orgId)", ""],
  ['named-access', 'server/methods/team-member-slates.js', 'namedAccess.membershipEnded(memberId, orgId, ENDED.removed)', 'null'],
  ['named-access', "server/methods/account-rows.js", "await namedAccess.accountGone(userId)", ""],
  ['named-access', 'server/scim/service.mjs', 'store.endNamedAccess(orgId, user._id)', 'null'],
  ['named-access', "server/scim/service.mjs", "await store.membershipStarting(orgId, existing._id)", "{}"],
  ['named-access', 'server/methods/slate-role.mjs', 'endedAt: null, slateAccessPermissionId: row.endedRole }', 'endedAt: null }'],
  ['named-access', 'server/methods/slate-role.mjs', ', (_board, all) => all), projectRole', '), projectRole'],
  ['meteor-team-changes', 'server/methods/presentations.js', '(userId) => deckAuthorMayKeep(userId, slateDetails)', '(userId) => canEditSlate(userId, slateDetails)'],
  ['named-access', 'server/join-requests/meteor.js', 'await namedAccess.membershipStarting(person._id, orgId)', ''],
  ['named-access', 'server/scim/service.mjs', '(existing.scimRemovedAt && existing.isDisabled)', 'existing.scimRemovedAt'],
  ['named-access', "server/scim/meteor.js", "await namedAccess.membershipPaused(userId, orgId)", ""],
  // both ways out of the team, kept names (studentsKeep) or not
  ['named-access', "server/roster/service.mjs", "      if (!keepShares) await io.endNamedAccess(userId, orgId, { until })\n      else await io.endNamedAccess(userId, orgId, { until, studentsKeep: true })\n", ""],
  ['named-access', "server/methods/users.js", "standingGrants(slate, await SlateAccess", "((_s, rows) => rows)(slate, await SlateAccess"],
  ['named-access', 'server/sharing/access-publication.mjs', '...(former.length && { _id: { $nin: former } })', ''],
  // whom the owner named on a public slate with no link row keeps the name's role (methods/slate-role.mjs)
  ['named-access', 'server/methods/slate-role.mjs', "return maxSlateRole('READ', permitted(own))", "return 'READ'"],
  ['named-access', 'server/methods/slate-role.mjs', "if (slateVisibility(board) !== 'public' || !user?._id || user._id === board.userId) return null", 'return null'],
  ['named-access', "server/methods/slateAccess.js", "$unset: { endedAt: '', endedWhy: '', endedRole: '', endedUntil: '' },", ""],
]

// run each test file as a plain script (it exits non-zero when a test fails)
function runMutated(testFile, mutation) {
  return new Promise((resolve) => {
    // (a test file without the Meteor stand-ins gets them for the file they load changed)
    const stubs = /meteor-stubs\.mjs/.test(readFileSync(join(root, `scripts/${testFile}.test.mjs`), 'utf8')) ? [] : ['--import', './scripts/enterprise-resolve.mjs', '--import', './scripts/meteor-stubs.mjs']
    const child = spawn(process.execPath, ['--import', './scripts/one-engine.mjs', ...stubs, `scripts/${testFile}.test.mjs`], {
      cwd: root,
      env: { ...process.env, SLATEBOX_METEOR_MUTATION: JSON.stringify(mutation), NODE_TEST_CONTEXT: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { out += chunk })
    child.on('close', (code) => resolve({ code, out }))
  })
}

const label = (find) => find.split('\n').map((line) => line.trim()).filter(Boolean).join(' ').slice(0, 90)

const goesRed = ([testFile, file, find, replace]) => {
  test(`${testFile} goes red without: ${file} ${label(find)}`, { skip: testFile.endsWith('-mongo') && replicaSetUnavailable('ATTESTATIONS_MONGO_PORT') }, async () => {
    const source = readFileSync(join(app, file), 'utf8')
    assert.equal(source.split(find).length - 1, 1, `the guard should occur once in ${file}`)
    const { code, out } = await runMutated(testFile, { file, find, replace })
    assert.match(out, /meteor-stubs: mutated/, 'the mutated file was not loaded')
    assert.notEqual(code, 0, `scripts/${testFile}.test.mjs passed with the guard taken out:\n${out.slice(-1500)}`)
    // the child's own report says some test failed (not a load error)
    assert.match(out, /(# fail|ℹ fail) [1-9]/, out.slice(-1500))
    assert.doesNotMatch(out, /(# fail|ℹ fail) 0\b/)
  })
}

// Every entry is a process of its own, 1 to 20 seconds long: one after another they held a release up for 15 minutes on a
// machine with 28 cores (2026-12-24). They run a quarter of the cores at once, six at most, the slow test files first, so
// that none of them is left alone at the end. What a test file opens is its own (stand-ins, or a port the system gives),
// but for the ones on a real database: that server may be one they share (ATTESTATIONS_MONGO_PORT), so they go one by one.
const AT_ONCE = Math.min(6, Math.max(1, Math.floor(availableParallelism() / 4)))
const SLOW_FIRST = ['live-recheck-publications', 'live-recheck-pass', 'project-link-comments', 'role-change', 'meteor-publications', 'followed-feeds'] // 6 to 14 seconds each
const onDatabase = ([testFile]) => testFile.endsWith('-mongo')
const turn = ([testFile]) => (SLOW_FIRST.includes(testFile) ? SLOW_FIRST.indexOf(testFile) : SLOW_FIRST.length)

suite('without its guard, several at a time', { concurrency: AT_ONCE }, () => {
  MUTATIONS.filter((entry) => !onDatabase(entry)).sort((a, b) => turn(a) - turn(b)).forEach(goesRed)
})
suite('without its guard, on a database, one at a time', { concurrency: 1 }, () => {
  MUTATIONS.filter(onDatabase).forEach(goesRed)
})
