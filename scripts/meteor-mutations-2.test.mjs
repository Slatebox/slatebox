// Proves the meteor-*.test.mjs behaviour tests guard what they say (2026-12-11 audit C4/T3: "each new test
// fails if the permission check is removed from the method body"). For each guard: the server file loads with
// that guard taken out (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file
// must fail. A guard reworded in the source fails here with "occurs 0 times": move the mutation with it.
// Part 2 of 3 (the others: meteor-mutations.test.mjs, meteor-mutations-3.test.mjs); they share one runner, scripts/meteor-mutation-runner.mjs.
import { mutationSuites } from './meteor-mutation-runner.mjs'

// [test file, server file under web/app, the guard, what it becomes]
const MUTATIONS = [
  // imports/api/common/AuthManager.js userHasClaim: a right counts in the team it is asked for
  ['claim-in-its-team', 'server/methods/users.js', '[CONSTANTS.claims.canEditUsers._id], undefined, { inTeam: actor.orgId }', '[CONSTANTS.claims.canEditUsers._id]'],
  ['claim-in-its-team', 'server/common/slate-access.js', ', undefined, { inTeam: orgId }', ''],
  // slateAccess.js
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'if (user && await linkOwnerFor(opts.id, user._id)) {', 'if (user) {'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (!initialize && type !== 'private') await refuseSharing(", 'if (false) await refuseSharing('],
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'const owner = { _id: slateId, userId }', 'const owner = { _id: slateId }'],
  // collaborators.js
  ['meteor-collaborators', 'server/methods/collaborators.js', 'const wsParams = relayParams({ settings: Meteor.settings, access, legacy: false, short: shortFor(ask) })', "const wsParams = relayParams({ settings: Meteor.settings, access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-edit' }, legacy: false, short: shortFor(ask) })"],
  // account removal: never in a team, nothing before the refund, and the person's own API credentials go
  ['meteor-account-removal', 'server/methods/users.js', 'await SlateApiTokens.removeAsync(owner)', ''],
  // guest-id: a guest's id counts only with its secret, at every door, and the secret goes no further
  ['guest-id', 'server/methods/collaborators.js', 'visitor: guestIdOf(id, guestSecret) ?? undefined,', 'visitor: text(id),'],
  ['guest-id', 'imports/api/client/saveSlateLite.js', "|| !await letInAgain({ slateId: slate.options.id, guestCollaboratorId, guestSecret })) throw error", ') throw error'],
  // a sign-off: what its answer names, and a record from before a slate's place stood beside its content
  ['restore-by-person', 'server/slate-versions/core.mjs', ' || (whole && MAKERS_WORDS.includes(key))', ''],
  // relay-seats: each field a way of losing access shows in, and what is told when it does
  ['relay-seats', 'server/common/relay-seat-prints.mjs', "find('slateAccess', 'slateId', slateIds, GRANT)", '[]'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'isDisabled: { $ne: true }, ', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', ' || parts.at(-1).length >= PART_ENTRIES', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', '(!seat.ask.readOnly || seat.recheck) && at -', '!seat.ask.readOnly && at -'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'if (open) recheck = true', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', 'JSON.stringify([who, room])', 'JSON.stringify([who])'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'for (const page of seat.pages) page(role)', ''],
  // comments through a project's link: the key's role, that project only, asked again while a drawer is open
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'may(userId, record, how)', 'may(userId, record)'],
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', "tell({ when: gone ? 'now' : names?.length && names.every((name) => name === 'sharingRevision') ? 'mark' : 'soon' })", 'void tell'],
  ['project-link-comments', 'server/methods/comments.js', '{ projectKey: cleanProjectKey(opts.projectKey), inPage: true }))\n    throw new Meteor.Error(403, \'You can', '{ projectKey: cleanProjectKey(opts.projectKey) }) && !comment)\n    throw new Meteor.Error(403, \'You can'],
  ['meteor-publications', 'server/publications.js', 'if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true, ...byLink })) {', 'if (!slate) {'],
  // a page opened by a project's link: voice and calls are for whom its comments are for
  ['project-link-page', 'server/voice/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> Boolean(slate)'],
  // every other door answers a project's link as the slate's own link of that kind, for a page alone
  ['project-link-same-as-slate', 'server/actions/walkthroughs.mjs', 'inPage: ctx.inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/learn.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/slate-access.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: false'],
  ['project-link-same-as-slate', 'server/actions/slate-security.mjs', '{ inPage: inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/slate-diagram-import.mjs', '  if (checked.byLink) throw ownRightRequired()\n', ''],
  ['attestations', 'server/attestations/core.mjs', 'if (!row.slateDeleted && !sawItAll(own?.canRead ? by : null, row) && await heldBack({ canEdit: own?.canEdit === true, slate: { shareId: row.shareId } })) throw', 'if (false) throw'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', "${page ? '|page' : ''}", ''],
  ['project-link-same-as-slate', 'server/actions/slate-update-settings.mjs', 'inPage: ctx.inPage === true', 'inPage: false'],
  ['project-link-same-as-slate', 'server/vendor-icon-credits.js', ', true, null, { inPage: true }', ''],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', 'principal.userId, { inPage: ctx.inPage === true })', 'principal.userId, { inPage: true })'],
  ['project-link-same-as-slate', 'server/actions/slate-trail.mjs', 'const look = lookOf(deps, principal, inPage === true)', 'const look = lookOf(deps, principal)'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', '  const slateOf = await guardPublishing(slateShareId, user._id)', '  const slateOf = await guardPresentation(slateShareId, user._id, { inPage: true })'],
  ['project-link-same-as-slate', 'server/actions/agent-suggestions.mjs', '{ inPage: ctx.inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', 'Boolean(projectKey || inPage === true)', 'Boolean(projectKey)'],
  ['project-link-same-as-slate', 'server/permissions.js', 'canCommentSlate(userId, await findSlate({ slateId: doc.slateId }), { inPage: true })', 'canCommentSlate(userId, await findSlate({ slateId: doc.slateId }))'],
  ['project-link-same-as-slate', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable(', 'if (slate && await canReadComments(this.userId, slate)) await showWhileReadable('],
  ['project-link-same-as-slate', 'server/methods/comments.js', 'await findSlate({ slateId: opts.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true })', 'await findSlate({ slateId: opts.slateId }), { projectKey: cleanProjectKey(opts.projectKey) })'],
  // a mention tells who may read the comments, and answers only about people its author was offered
  ['project-link-comments', 'server/methods/messages.js', '  const told = recipients.filter((_, i) => reads[i])', '  const told = recipients'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (seesTeamList(author, author.orgId) && await AuthManager', 'if (await AuthManager'],
  ['project-link-comments', 'server/publications.js', '!row.commentId || mayRead(row.slateId)', 'true'],
  ['meteor-publications', 'server/common/outside-names.mjs', 'if (!now) { if (sent.delete(id)) sub.removed(name, id) }', 'if (!now) return'],
  // whoever talks or starts a call by a project's link pays for it themselves
  ['project-link-payer', 'server/methods/daily.js', "payer: { type: 'user', id: user._id } }\n  if (meterOn()) {", "payer: { type: 'user', id: user._id } }\n  user = await Meteor.users.findOneAsync('owner')\n  if (meterOn()) {"],
  // the vote, the timer, the private round and the workshop room of a page opened by a project's link
  ['project-link-facilitation', 'server/ideas/meteor.js', 'userId, true, null, { inPage: true })', 'userId)'],
  ['project-link-facilitation', 'server/methods/workshop-rooms.js', 'canEditSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate, { inPage: true })'],
  ['project-link-facilitation', 'server/actions/ideas.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-agent-feed', 'server/publications.js', 'if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true, ...byLink })) {', 'if (!canEdit && !byLink.projectKey && !await canReadSlate(this.userId, slate, { architectureLink: true })) {'],
  ['meteor-publications', 'server/sharing/access-publication.mjs', '$or: [', '$or: [{},'],
  // the managed slate's rows only for someone who may manage it (sharing/link-owner.js)
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'async () => Boolean(await linkOwnerFor(slateId, userId))', 'async () => true'],
  // open subscriptions hear of every change their person's right rests on, in the project their slate is in now
  ['meteor-publications', 'server/link-protection/live-recheck.mjs', '...await projectKeys(subject.projectId)', ''],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Projects.find({ _id: projectId }', "Projects.find({ _id: 'none' }"],
  // a row that names someone else, or an address, is not asked about; and nothing stays open that ended while it opened
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "tell({ when: 'now', who: row.userId })", "tell({ when: 'now' })"],
  // the people after "@": a page left open follows its person
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '...PERSON_FIELDS, ...VIEWER_FIELDS, isMasterUser', '...PERSON_FIELDS, isMasterUser'],
  ['meteor-publications', 'server/common/slate-people.mjs', 'wanted = seesTeamList(viewer, orgId)', 'wanted = wanted || seesTeamList(viewer, orgId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "if (when !== 'join') doubt(seat)", ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (projectIds.some((id) => !seat.watches.has(`project:${id}`))) doubt(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'const line = lines.find((one) => one.size)', 'const line = lines.findLast((one) => one.size)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'one.since + waited(seat) + UNANSWERED_MS', 'one.since + UNANSWERED_MS'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '        answeredAt = now()\n', ''],
  // no notice of a change came, and no answer to a question
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '  regular: regularPass,\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'some((one) => seat.unmarked.has(one.name))', 'some(() => false)'],
  // one recheck of what is open on a slate: the ears are the slate's marks, and what each side brought stays
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '      ownerWhileTrashed,\n', '      ownerWhileTrashed: async () => null,\n'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'return JSON.stringify([typeof right === \'function\' ? rights.get(right) : right, how])', 'return JSON.stringify([typeof right === \'function\' ? rights.get(right) : right])'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "['sharingRevision', 'userId', 'projectId', ", "['sharingRevision', 'userId', "],
  ['followed-feeds', 'server/agents/suggestions-publication.js', "['userId', 'orgId', 'projectId', ", "['userId', 'orgId', "],
  ['meteor-publications', 'server/publications.js', "    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })\n    return Transcripts", '    await keepSlateReadable(this, slate, { inPage: true })\n    return Transcripts'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "    if (retry) again(seat, 'retry')\n", ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'answers.set(name, await inTime(() => ask(subject, unmarked)))', 'answers.set(name, await ask(subject, unmarked))'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => nextEnd(seat.slateId))', 'await nextEnd(seat.slateId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '{ one.stop(); if (seat.watches.get(key) === one) seat.watches.delete(key) }', '{}'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (late) return; ', ''],
  // the regular pass over what is open of projects: read together, asked where it changed; nobody asked while the database is
  // away, and everyone whose part cannot be read twice in a row while it is there
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'some(({ name }) => seat.unmarked.has(name))', 'some(() => false)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (there) seat.unread += 1', 'seat.unread += 1'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.rests = rests\n      seat.unread = 0', 'seat.rests = rests'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (error) throw error', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'passAgain = setTimer(() => { passProjects().catch(() => {}) }, PASS_AGAIN_MS)', 'void 0'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '...await projectKeys(seat.projectId)] })), readBefore(seat)]', '...await projectKeys(seat.projectId)] }))]'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'ask: (...given) => onlyKnown(() => ask(...given))', 'ask'],
  ['project-prints', 'server/projects/project-prints.mjs', 'const held = await heldOf(left)', 'const held = new Map()'],
  ['project-prints', 'server/projects/api.mjs', 'JSON.stringify([userId, isOnlyKnown()])', 'JSON.stringify([userId])'],
  // what is open of projects, recipes, agents and boards (their publications as they are written)
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: async () => Boolean(await mayStill())', 'ask: async () => true'],
  ['live-recheck-publications', 'server/methods/creative-slates.js', 'opens: Boolean(opened?.slate && opened.accessLevel)', 'opens: true'],
  ['meteor-publications', 'server/publications.js', '  ) {\n    msearch.userId = this.userId\n  } else if', '  ) {\n  } else if'],
  // aiContent (edges A3): an aid alone is not a key
  ['meteor-publications', 'server/publications.js', "      for (const id of sent) sub.removed('aiContent', id)\n", ''],
  ['meteor-publications', 'server/publications.js', "userId: Meteor.userId() }, { fields: { recentTouches: 0 } })\n  }\n  this.ready()\n", "userId: Meteor.userId() }, { fields: { recentTouches: 0 } })\n  }\n"],
  // social-signin/connect.js and meteor.js
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, returnedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  // openai.js
  ['meteor-openai', 'server/methods/openai.js', 'if (!(await canUserEditSlate(user, slate))) {', 'if (false) {'],
  ['meteor-openai', 'server/methods/openai.js', '!d.url.startsWith(ownFiles) ||', ''],
  ['meteor-openai', 'server/methods/openai.js', '          userId: Meteor?.userId(),\n          orgId: user.orgId,\n          shareId: opts.shareId,', '          userId: opts.userId || Meteor?.userId(),\n          orgId: opts.orgId || user.orgId,\n          shareId: opts.shareId,'],
  // ai/processConversation.js
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', 'userId: `ai`,\n    text,\n    type: CONSTANTS.messageTypes.chat,\n    // a meter refusal handed to the pipeline: the person refused is offered the pay sheet\'s action\n    ...(refusal && { refusal: { code: refusal.code, userId: aiOpts.userId } }),', 'userId: `ai`,\n    text,\n    type: CONSTANTS.messageTypes.chat,\n    ...(refusal && { refusal: { code: refusal.code } }),'],
  // meteor-admin-guards (posture-1213 P2-1): every administrator guard, then the owner-scoped methods
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free budget.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see Slatebox staff metering.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free budget.')", ''],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (opts.confirm !== true) {', 'if (false) {'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (page.length < SEND_BATCH) break', 'break'],
  ['meteor-admin-guards', 'server/installs/meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/library/demand-meteor.js', "if (!(await isInstanceAdmin(this.userId))) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/education/meteor.js', "if (!userId || !(await isInstanceAdmin(userId))) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/social-signin/meteor.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  // users.delete: never while in a team; only the caller's own rows
  ['meteor-admin-guards', 'server/methods/users.js', '  const owner = { userId: user._id }\n  // their integrations', '  const owner = {}\n  // their integrations'],
  // excalidraw.fetchShare: the id's shape, 20 an hour, the size cap, no redirects
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', 'if (size > MAX_BYTES) throw', 'if (false) throw'],
  // workshops.restore and saveCanvas; nativeCanvas.recipe
  ['meteor-admin-guards', 'server/methods/workshops.js', "if (!user) throw new Meteor.Error('sign-in', 'Open a guest account or sign in to save a slate.')", ''],
  ['meteor-admin-guards', 'server/methods/chatWoot.js', 'if (Meteor.settings?.public?.chatWoot?.enabled === false) return null', ''],
  // creativeSlates.save: every creative kind saves (walk D 2026-12-13: moon gallery refused), for those who may edit, as its own kind
  ['meteor-creative-save', 'server/methods/creative-slates.js', 'if (!config || draft?.kind !== config.kind) throw unavailable()', 'if (!config) throw unavailable()'],
  // meteor-owner-guards (posture-1214 P2-3): the owner-scoped wrappers' checks
  ['meteor-owner-guards', 'server/methods/live-presentation.mjs', 'digest(userId, args.controlKey) !== live.sessionId ||', ''],
  ['meteor-owner-guards', 'server/methods/workshops.js', "const selector = { userId: this.userId, 'workshop.version': 1 }", "const selector = { 'workshop.version': 1 }"],
  // a team's own feeds, and what shows the agents on a slate, end with their person's right
  ['feeds-end', 'server/publications.js', '    await keepTeamPeople(this, user.orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '    await keepTeamOpen(this, user.orgId)\n    return Permissions', '    return Permissions'],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'person?.orgId === orgId && (!right', '(!right'],
  // a read that fails is never a no: each back to a read of Meteor's own, which answers that there is no row
  ['feeds-end', 'imports/api/common/AuthManager.js', 'await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { orgId: 1 } })', 'await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })'],
  ['feeds-end', 'server/common/known-read.js', 'const answer = notKnown(error, otherwise)', 'const answer = otherwise'],
  ['feeds-end', 'server/common/slate-access.js', 'readAll(SlateAccess, query, grantFields)', 'SlateAccess.find(query, { fields: grantFields }).fetchAsync()'],
  ['link-reads', 'server/methods/slates.js', 'listGrants: query => onlyKnown(() => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 }))', 'listGrants: query => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 })'],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'end() { open = false; if (!over) changed() }', 'end() { if (!over) changed() }'],
  ['feeds-end', 'server/presence/publication.js', '  reading.again()\n  refresh()', '  refresh()'],
  ['feeds-end', 'server/ideas/meteor.js', '  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()\n', ''],
  // sharing/named-access.mjs: a name on a slate lasts as long as the person is in its team
  ['named-access', "server/sharing/named-access.mjs", "if (team) return isMemberOf(user, team)", "if (team) return true"],
  // ownerLeft: a classmate's kept name ended with its student owner leaving the roster, and open pages ask again
  ['named-access', "server/sharing/named-access.mjs", "    await askAgain(rows)\n    return rows.length\n  }\n\n  // studentsKeep", "    return rows.length\n  }\n\n  // studentsKeep"],
  ['named-access', 'server/methods/team-member-slates.js', 'namedAccess.membershipEnded(memberId, orgId, ENDED.removed)', 'null'],
  ['named-access', "server/scim/service.mjs", "await store.membershipStarting(orgId, existing._id)", "{}"],
  ['meteor-team-changes', 'server/methods/presentations.js', '(userId) => deckAuthorMayKeep(userId, slateDetails)', '(userId) => canEditSlate(userId, slateDetails)'],
  ['named-access', "server/scim/meteor.js", "await namedAccess.membershipPaused(userId, orgId)", ""],
  // both ways out of the team, kept names (studentsKeep) or not
  ['named-access', 'server/sharing/access-publication.mjs', '...(former.length && { _id: { $nin: former } })', ''],
  // whom the owner named on a public slate with no link row keeps the name's role (methods/slate-role.mjs)
  ['named-access', 'server/methods/slateAccess.js', "const ended = { endedAt: '', endedWhy: '', endedRole: '', endedUntil: '' }", "const ended = { nothing: '' }"],
  // an account that ends: its id goes from what it handed over, before the trash is read and after (moves meanwhile)
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await forget(collection('slateTrash'), 'slate.formerOwnerId'),\n      await forget(collection('slates'), 'formerOwnerId'),", "await forget(collection('slateTrash'), 'slate.formerOwnerId'),"],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "{ $pull: { teamGrantsBefore: { ownerId: userId } } }", "{ $set: {} }"],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await forget(collection('libraryItems'), 'sourceOwnerId'),", ""],
  ['account-private-rows', 'server/roster/held-slates.mjs', "[slateTrash, 'heldOwnerId'], ", ""],
  ['named-team', 'server/library/core.mjs', 'const orgId = inTeam(await orgOf(principal))', 'const orgId = await orgOf(principal)'],
  ['named-team', 'server/shapes/meteor.js', "if (visibility === 'team') requireNamedTeam(who.teamId, teamId, { here: true })", ''],
  ['named-team', 'server/actions/shapes.mjs', "if (input.visibility === 'team') namedTeamOf(principal, ctx, who.teamId, { here: true })", ''],
  ['named-team', 'server/methods/iconPacks.js', "if (iconPack.visibility === 'org') requireNamedTeam(user.orgId, iconPack.teamId, { here: true })", ''],
  ['named-team', 'server/teams/from-slate-core.mjs', 'let orgId = inTeam(owner.orgId)', 'let orgId = owner.orgId'],
  ['named-team', 'server/actions/team-from-slate.mjs', ', inTeam: inTeamOf(principal, ctx, { here: true })', ''],
  ['named-team', 'server/teams/named-team.mjs', "return namedTeam(current, principal.teamId, { here })", 'return current || null'],
  ['named-team', 'server/methods/canvas-conversation.js', 'this.connection.id, shownTeam(page)), PANE_ACTIONS', 'this.connection.id), PANE_ACTIONS'],
  ['named-team', 'server/methods/canvas-conversation.js', 'const principal = sessionPrincipal(this.userId, this.connection.id, shownTeam(page))', 'const principal = sessionPrincipal(this.userId, this.connection.id)'],
  ['named-team', 'server/teams/from-slate-core.mjs', 'let orgId = inTeam(owner.orgId)', 'let orgId = team ? inTeam(owner.orgId) : owner.orgId'],
  ['named-team', 'server/teams/from-slate-core.mjs', 'orgId = await io.makeTeam(owner, name)', 'const orgId = await io.makeTeam(owner, name)'],
  ['named-team', 'server/projects/core.mjs', '    inTeam(who.user.orgId)\n', ''],
  ['remove-member', 'server/methods/team-member-slates.js', '  shownTeam(self, shownTeamId)\n', "  if (shownTeamId) shownTeam(self, shownTeamId)\n"],
  ['remove-member', 'server/methods/team-member-slates.js', 'const orgId = shownTeam(self, teamId)', 'const orgId = self?.orgId'],
]

mutationSuites(MUTATIONS)
