// Proves the meteor-*.test.mjs behaviour tests guard what they say (2026-12-11 audit C4/T3: "each new test
// fails if the permission check is removed from the method body"). For each guard: the server file loads with
// that guard taken out (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file
// must fail. A guard reworded in the source fails here with "occurs 0 times": move the mutation with it.
// Part 1 of 3 (the others: meteor-mutations-2.test.mjs, meteor-mutations-3.test.mjs); they share one runner, scripts/meteor-mutation-runner.mjs.
// The guards on a real database are all in this part: they share its server and go one by one.
import { mutationSuites } from './meteor-mutation-runner.mjs'

// [test file, server file under web/app, the guard, what it becomes]
const MUTATIONS = [
  // imports/api/common/AuthManager.js userHasClaim: a right counts in the team it is asked for
  ['claim-in-its-team', 'imports/api/common/AuthManager.js', ' || (asked && user.orgId !== asked.inTeam)', ''],
  ['claim-in-its-team', 'server/join-requests/meteor.js', ', undefined, { inTeam: orgId }', ''],
  ['claim-in-its-team', 'server/actions/mount.js', ', undefined, { inTeam: orgId }', ''],
  // slateAccess.js
  ['meteor-slate-access', 'server/sharing/link-owner.js', "return projectCan(await slateProjectRoleOf(board, user), 'share') ? board.userId : null", 'return board.userId'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', '!await users.findOne(withMembers(orgId, { _id: memberId }), { projection: { _id: 1 }, session })', 'false'],
  // collaborators.js
  ['meteor-collaborators', 'server/methods/collaborators.js', 'readOnly: readOnly === true,', 'readOnly: false,'],
  // account removal: never in a team, nothing before the refund, and the person's own API credentials go
  ['meteor-account-removal', 'server/methods/users.js', "refund: () => refundBalance('user:' + user._id),", 'refund: async () => {},'],
  // guest-id: a guest's id counts only with its secret, at every door, and the secret goes no further
  ['guest-id', 'server/methods/slates.js', 'guestIdOf(rest.guestCollaboratorId, guestSecret) ?? undefined', 'rest.guestCollaboratorId'],
  ['guest-id', 'imports/api/client/letInAgain.js', "could && fresh?.relayRole !== 'write' && await again()", 'false'],
  ['guest-id', 'server/methods/creative-slates.js', 'removeAsync({ _id: guest._id, isAnonymous: true })', 'removeAsync({ _id: guest._id })'],
  // a sign-off: what its answer names, and a record from before a slate's place stood beside its content
  ['attestations-mongo', 'server/attestations/store.mjs', 'sealedWithPlace: async (id) => Boolean(', 'sealedWithPlace: async (id) => false && Boolean('],
  ['attestations-mongo', 'server/attestations/core.mjs', 'previous.contentHash === canonicalSlate(slate, { makersWords: true }).hash', 'previous.contentHash === canonicalSlate(slate).hash'],
  ['role-change', 'imports/api/client/offlineCanvas.js', '!mine.length && cards.length ? [cardsAlone(cards)] : withCards(mine[0], mine)', 'mine'],
  ['restore-by-person', 'server/slate-versions/core.mjs', ' || (whole && MAKERS_WORDS.includes(key))', ''],
  ['meteor-team-changes', 'server/methods/slates.js', ', userId: user._id, kept: BEFORE }', ', userId: user._id }'],
  ['meteor-team-changes', 'server/methods/slates.js', "!answer?.slateBase || answer.accessLevel !== CONSTANTS.slateAccessPermissions.edit.id || !Number.isFinite(opts.putBackSince)", '!answer?.slateBase'],
  ['restore-by-person', 'server/slate-versions/core.mjs', '(actor?.userId !== principal.userId || actor.passedOn === true) && (', '('],
  ['restore-by-person', 'server/slate-versions/core.mjs', 'actor?.userId !== principal.userId || actor.passedOn === true', 'actor?.userId !== principal.userId'],
  ['relay-seats', 'server/common/relay-seat-prints.mjs', '...COURSE_MARK_FIELDS,', "'options.learn.compiled': 1,"],
  // relay-seats: each field a way of losing access shows in, and what is told when it does
  ['relay-seats', 'server/common/relay-seat-prints.mjs', "find('projectAccess', 'projectId', roots, PROJECT_GRANT)", '[]'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', "...(login && { 'services.resume.loginTokens.hashedToken': login })", ''],
  ['relay-seats', 'server/common/relay-seats.mjs', 'if (!read) return', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', '(!seat.ask.readOnly || seat.recheck) && at -', 'at -'],
  ['relay-seats', 'server/common/relay-seats.mjs', "over.set(first, { room: token.room, role: 'none', until: token.exp, sentAt: 0 })", 'token.gone = true'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'heldBy(asked.login ?? caller, access.room)', 'heldBy(asked.login, access.room)'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'seat.print = null\n    },', '},'],
  // publications.js
  ['meteor-publications', 'server/publications.js', 'if (!await canReadComments(this.userId, slate, byLink)) return this.ready()', 'if (!slate) return this.ready()'],
  // comments through a project's link: the key's role, that project only, asked again while a drawer is open
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'const how = { projectKey, inPage }', 'const how = { inPage }'],
  ['project-link-comments', 'server/actions/slate-access.mjs', 'projectKey: byProjectLink ? ctx.projectKey : null', 'projectKey: null'],
  ['meteor-publications', 'server/publications.js', 'if (!await canReadSlate(this.userId, slate, { architectureLink: true, inPage: true })) continue', ''],
  // a page opened by a project's link: voice and calls are for whom its comments are for
  ['project-link-page', 'server/methods/daily.js', 'keepSlateReadable(this, slate, { inPage: true, may: canReadComments })', 'keepSlateReadable(this, slate, { inPage: true })'],
  ['project-link-page', 'server/metering/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> Boolean(slate)'],
  // every other door answers a project's link as the slate's own link of that kind, for a page alone
  ['project-link-same-as-slate', 'server/actions/learn.mjs', 'inPage: ctx.inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/slate-copy.mjs', 'inPage: inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/slate-security.mjs', '{ inPage: inPage === true }', '{}'],
  ['project-link-same-as-slate', 'server/actions/slate-import-core.mjs', '{ inPage: inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/actions/attestations.mjs', 'deps.resolveSlateForUser(shareId, principal.userId, { inPage: inPage === true })', 'deps.resolveSlateForUser(shareId, principal.userId)'],
  // (readable() takes the words of its refusal from its caller, so that they fit what was asked for)
  ['project-link-same-as-slate', 'server/attestations/core.mjs', '  async function readable(principal, shareId, { inPage = false, words = WORDS.noAccess } = {}) {', '  async function readable(principal, shareId, { inPage = true, words = WORDS.noAccess } = {}) {\n    inPage = true'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', 'page: Boolean(by) && inPage === true', 'page: Boolean(by)'],
  ['project-link-same-as-slate', 'server/actions/audit.mjs', ', { inPage: inPage === true }', ''],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', 'principal.userId, { inPage: ctx.inPage === true })', 'principal.userId)'],
  ['project-link-same-as-slate', 'server/rooms/meteor.js', '{ inPage: room.inPage === true }', '{ inPage: true }'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', 'guardPresentation(args.slate.shareId, user._id, { inPage: true })', 'guardPresentation(args.slate.shareId, user._id)'],
  ['project-link-same-as-slate', 'server/actions/agent-suggestions.mjs', '{ inPage: ctx.inPage === true }', '{ inPage: false }'],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', '(ctx.projectKey || ctx.inPage === true) && !(await', 'ctx.projectKey && !(await'],
  ['project-link-same-as-slate', 'server/common/chat-line.js', 'await findSlate({ shareId: doc.slateShareId }), { inPage: true })', 'await findSlate({ shareId: doc.slateShareId }))'],
  ['project-link-same-as-slate', 'server/methods/presentationStepSlate.js', 'canReadSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate)'],
  ['project-link-same-as-slate', 'server/methods/comments.js', 'await findSlate({ slateId: comment.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true })', 'await findSlate({ slateId: comment.slateId }), { projectKey: cleanProjectKey(opts.projectKey) })'],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', '      const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })', '      const access = await resolveCreativeSlate(shareId, this.userId)'],
  // a mention tells who may read the comments, and answers only about people its author was offered
  ['meteor-admin-guards', 'server/methods/messages.js', '  return { told, missed: kept.filter((id) => offered.has(id)) }', '  return { told, missed: kept }'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'inPage: true })) return { cannot: [] }', 'inPage: true })) return { cannot: opts.ids }'],
  ['meteor-publications', 'server/common/outside-names.mjs', 'if (mayShow && !(await mayShow(row))) return null', ''],
  // whoever talks or starts a call by a project's link pays for it themselves
  ['project-link-payer', 'server/voice/open.mjs', 'deps.tickets.mint({ userId: user._id,', 'deps.tickets.mint({ userId: slate?.userId ?? user._id,'],
  // the vote, the timer, the private round and the workshop room of a page opened by a project's link
  ['project-link-facilitation', 'server/voting/meteor.js', 'canCommentSlate(userId, slate, { inPage: true })', 'canCommentSlate(userId, slate)'],
  ['project-link-facilitation', 'server/methods/workshop-rooms.js', 'canReadSlate(userId, slate, { inPage: true })', 'canReadSlate(userId, slate)'],
  ['project-link-facilitation', 'server/actions/votes.mjs', "loadFor('run', { byProjectLink: false })", "loadFor('run')"],
  ['project-link-facilitation', 'server/actions/ddp.mjs', 'projectKey, teamId, inPage: true }))', 'projectKey, teamId }))'],
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadTalk(this.userId, slate, { inPage: true })) {', 'if (slate) {'],
  // the managed slate's rows only for someone who may manage it (sharing/link-owner.js)
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'if (!await linkOwnerFor(slateId, userId)) return false', ''],
  // open subscriptions hear of every change their person's right rests on, in the project their slate is in now
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '(now) => canEditSlate(sub.userId, now, { projectKey, inPage }), canEdit)', '() => canEdit, canEdit)'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', ", 'options.isPublic', 'options.isUnlisted', 'options.isPrivate'], (", '], ('],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Meteor.users.find({ _id: userId }', "Meteor.users.find({ _id: 'none' }"],
  // a row that names someone else, or an address, is not asked about; and nothing stays open that ended while it opened
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '  await kept.ready\n', ''],
  // the people after "@": a page left open follows its person
  ['meteor-publications', 'server/common/slate-people.mjs', 'if (part && right !== wanted) { part.end(true)', 'if (part && right !== wanted) { part.end(false)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'let seat = seats.get(key)', 'let seat = null'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (whole && seat.own) doubt(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.settled && seat.known.get(name) === want', 'seat.settled && seat.known.has(name)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.since !== null) one.since += waited(seat)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'seat.lined === null ? Infinity : Math.max(seat.lined, answeredAt) + UNANSWERED_MS', 'Infinity'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', "when === 'mark' ? Math.max(now() + SOON_MS, seat.marked + MARK_REST_MS) : ", "when === 'mark' ? now() : "],
  // no notice of a change came, and no answer to a question
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '  regular?.also?.(', '  void (() => '],
  // one recheck of what is open on a slate: the ears are the slate's marks, and what each side brought stays
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'await ownerInTrash(slateId) === sub.userId ? want : !want', 'false ? want : !want'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', "  if (strange.length) throw new TypeError(", "  if (strange.length) console.warn("],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "name ? `named ${name}` : may || ", "name ? `named ${name}` : "],
  ['followed-feeds', 'server/presence/publication.js', "['userId', 'orgId', 'projectId', ", "['userId', 'orgId', "],
  ['meteor-publications', 'server/publications.js', "    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })\n    msearch", '    await keepSlateReadable(this, slate, { inPage: true })\n    msearch'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '      else if (!one.open) finish(one)\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '{ one.since = null; one.open = true }', '{ one.open = true }'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => driveIdOf(projectId))', 'await driveIdOf(projectId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.hear.size && !one.failed) one.handle = handle; else handle.stop()', 'one.handle = handle'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (one.name === name && one.want !== answers.get(name)) finish(one)', 'void one'],
  // the regular pass over what is open of projects: read together, asked where it changed; nobody asked while the database is
  // away, and everyone whose part cannot be read twice in a row while it is there
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'was?.print !== rests.print || ', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (prints) ({ found, error } = await readPrints(open))', 'if (prints) { ({ found, error } = await readPrints(open)); if (error) found = null }'],
  ['live-recheck-away', 'server/link-protection/live-recheck.mjs', 'if (seat.unread < 2) return false', 'return false'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (now() - began >= ANSWER_MS) break', ''],
  ['live-recheck-away', 'server/link-protection/live-recheck-meteor.js', '  answers: () => Slates.rawCollection().findOne({}, { projection: { _id: 1 } }),\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'settled(seat, () => listKeys(seat)), readBefore(seat)]', 'settled(seat, () => listKeys(seat))]'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', '  prints,\n', ''],
  ...["among('permissions', 'userId', userIds, CLAIM)", "among('identities', 'userId', userIds, ROSTER_ROW)", "among('classes', 'teacherUserId', userIds, CLASS_ROW)", "among('organizations', 'classroom.teacherId', userIds, TEAM)",
    "among('users', '_id', owners, { 'classroom.student': 1 })", "among('identities', 'userId', owners, ROSTER_ROW)", "among('connections', '_id', rosterIds, ROSTER)"]
    .map((read) => ['project-prints', 'server/projects/project-prints.mjs', read, '[]']),
  ['project-prints', 'server/projects/project-access.mjs', '(reads ? reads.held : await heldDrives(user._id))', '(reads ? null : await heldDrives(user._id))'],
  // what is open of projects, recipes, agents and boards (their publications as they are written)
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: async () => Boolean(await roleFor())', 'ask: async () => true'],
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', '`${name} ${JSON.stringify(driveIds)}`', 'name'],
  ['meteor-publications', 'server/publications.js', 'return Slates.find({ _id: slateId, userId: Meteor.userId() }, {', 'return Slates.find({ _id: slateId }, {'],
  // aiContent (edges A3): an aid alone is not a key
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable', 'await showWhileReadable'],
  ['meteor-publications', 'server/publications.js', "hidden: { $ne: true } }, { fields })\n  this.ready()\n", "hidden: { $ne: true } }, { fields })\n"],
  ['meteor-team-changes', 'server/methods/organizations.js', 'hidden: { $ne: true } }, { fields }) : null', 'hidden: { $ne: true } }) : null'],
  // social-signin/connect.js and meteor.js
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, usedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', '    keepIdentityOnly(credential.serviceName, credential.serviceData)\n', '\n'],
  // openai.js
  // (one line for a slate that is not there and one they may not change: both get the same answer; the break lets the second through)
  ['meteor-openai', 'server/methods/openai.js', 'if (!slate || !(await canUserEditSlate(user, slate))) throw', 'if (!slate) throw'],
  ['meteor-openai', 'server/methods/openai.js', 'if (!await mayGoOnWith(user, opts.aid)) throw', 'if (false) throw'],
  ['meteor-openai', 'server/methods/openai.js', 'if (!slate || !await canEditSlate(user._id, slate)) return false', 'if (slate && !await canEditSlate(user._id, slate)) return false'],
  ['meteor-openai', 'server/methods/openai.js', 'if (!slate || !await canEditSlate(user._id, slate)) return false', 'if (!slate) return false'],
  ['meteor-openai', 'server/methods/openai.js', 'isAnonymous: true, handedOverTo: user._id }, { fields: { _id: 1 } }).fetchAsync()).map', 'isAnonymous: true }, { fields: { _id: 1 } }).fetchAsync()).map'],
  ['meteor-openai', 'server/methods/openai.js', '_id: { $in: people }, isAnonymous: true, handedOverTo: user._id', '_id: { $in: people }, handedOverTo: user._id'],
  ['meteor-openai', 'server/methods/openai.js', 'if (user && shareId && await canReadComments(user._id, await findSlate({ shareId }), { inPage: true })) {', 'if (user && shareId) {'],
  // ai/processConversation.js
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const delQuery = {\n      slateShareId: aiOpts.shareId,\n', '    const delQuery = {\n'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n      userId: Meteor.userId(),\n', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n'],
  // meteor-admin-guards (posture-1213 P2-1): every administrator guard, then the owner-scoped methods
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change the free agent allowance.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(adminId)) throw new Meteor.Error('denied', 'Only an administrator can change free use.')", ''],
  ['meteor-admin-guards', 'server/methods/messages.js', 'const REAL = { isAnonymous: { $ne: true }, isDisabled: { $ne: true } }', 'const REAL = {}'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (sent) await auditSend(adminId, resolved, template, { sendId, sent, stopped: true })', ''],
  ['meteor-admin-guards', 'server/upload-removal.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/installs/hostnames-meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/admin/unlinked-meteor.js', "if (!await isInstanceAdmin(userId)) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/rooms/meteor.js', "if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\\'s admins change this.')", ''],
  // users.delete: never while in a team; only the caller's own rows
  ['meteor-admin-guards', 'server/methods/users.js', 'if (!user || user.orgId || activeMemberships(user).length) return false', 'if (!user) return false'],
  // excalidraw.fetchShare: the id's shape, 20 an hour, the size cap, no redirects
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', 'if (mine.length >= 20) throw', 'if (false) throw'],
  // workshops.restore and saveCanvas; nativeCanvas.recipe
  ['meteor-admin-guards', 'server/methods/workshops.js', 'const slate = await Slates.findOneAsync({ shareId, userId: this.userId }, { fields: { workshop: 1 } })', 'const slate = await Slates.findOneAsync({ shareId }, { fields: { workshop: 1 } })'],
  ['meteor-admin-guards', 'server/methods/chatWoot.js', 'if (Meteor.userId() && token) {', 'if (token) {'],
  // creativeSlates.save: every creative kind saves (walk D 2026-12-13: moon gallery refused), for those who may edit, as its own kind
  ['meteor-creative-save', 'server/methods/creative-slates.js', "    if (!access?.canEdit) throw unavailable()\n    // The slate as this board sees it", '    // The slate as this board sees it'],
  // meteor-owner-guards (posture-1214 P2-3): the owner-scoped wrappers' checks
  ['meteor-owner-guards', 'server/methods/live-presentation.mjs', 'if (!access?.canEdit || !drawn) throw', 'if (!drawn) throw'],
  ['meteor-owner-guards', 'server/methods/workshop-rooms.js', 'const slate = await Slates.findOneAsync({ shareId, userId: this.userId }, { fields: { ...slateFields, workshop: 1 } })', 'const slate = await Slates.findOneAsync({ shareId }, { fields: { ...slateFields, workshop: 1 } })'],
  // a team's own feeds, and what shows the agents on a slate, end with their person's right
  ['feeds-end', 'server/publications.js', '  if (fields) await keepTeamOpen(this, user.orgId, { name: `in it as ${placeInTeam(user, user.orgId)}`, right: async (userId, orgId) => teamFieldsFor(await askingPerson(userId, VIEWER_FIELDS), orgId) === fields })\n', ''],
  ['feeds-end', 'server/publications.js', '    // the team\'s packs are among them\n    if (user?.orgId) await keepTeamOpen(this, user.orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '        askAgain(0)\n', ''],
  // a read that fails is never a no: each back to a read of Meteor's own, which answers that there is no row
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', 'const person = await readOne(Meteor.users, { _id: userId }, { orgId: 1 })', 'const person = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })'],
  ['feeds-end', 'server/common/known-read.js', '(userId ? onlyKnown(() => readOne(Meteor.users, { _id: userId }, fields)) : undefined)', '(userId ? readOne(Meteor.users, { _id: userId }, fields) : undefined)'],
  ['feeds-end', 'server/common/slate-access.js', 'return readOne(Meteor.users, { _id: userId }, {', 'return Meteor.users.findOneAsync({ _id: userId }, {'],
  ['link-reads', 'server/common/slate-access.js', 'await knownOrNull(() => readAll(SlateAccess, { slateId: slate._id,', 'await (async (ask) => ask())(() => readAll(SlateAccess, { slateId: slate._id,'],
  ['feeds-end', 'server/publications.js', 'may = await onlyKnown(async () => {', 'may = await (async (fn) => fn())(async () => {'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`] })), readBefore(seat)', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`, `given:${seat.userId}`] })), readBefore(seat)'],
  ['feeds-end', 'server/methods/creative-slates.js', '    handles.push(slate)\n    reading.again()\n', '    handles.push(slate)\n'],
  // sharing/named-access.mjs: a name on a slate lasts as long as the person is in its team
  ['named-access', "server/sharing/named-access.mjs", "    if (row.endedAt) return false\n", ""],
  ['named-access', "server/sharing/named-access.mjs", "    await askAgain(rows)\n    return rows.length\n  }\n\n  return", "    return rows.length\n  }\n\n  return"],
  // ownerLeft: a classmate's kept name ended with its student owner leaving the roster, and open pages ask again
  ['named-access', "server/teams/teams-core.mjs", "if (!joined) await io.membershipStarting(userId, row.orgId)", ""],
  ['named-access', 'server/scim/service.mjs', 'store.endNamedAccess(orgId, user._id)', 'null'],
  ['named-access', 'server/methods/slate-role.mjs', ', (_board, all) => all), projectRole', '), projectRole'],
  ['named-access', 'server/scim/service.mjs', '(existing.scimRemovedAt && existing.isDisabled)', 'existing.scimRemovedAt'],
  // both ways out of the team, kept names (studentsKeep) or not
  ['named-access', "server/methods/users.js", "standingGrants(slate, await SlateAccess", "((_s, rows) => rows)(slate, await SlateAccess"],
  // whom the owner named on a public slate with no link row keeps the name's role (methods/slate-role.mjs)
  ['named-access', 'server/methods/slate-role.mjs', "if (slateVisibility(board) !== 'public' || !user?._id || user._id === board.userId) return null", 'return null'],
  // an account that ends: its id goes from what it handed over, before the trash is read and after (moves meanwhile)
  ['account-private-rows', 'server/account-data/private-rows.mjs', "const cleared = [\n      await forget(collection('slates'), 'formerOwnerId'),", "const cleared = ["],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await forget(collection('projects'), 'formerOwnerId'),", ""],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await forget(collection('slatePresentations'), 'sourceOwnerId'),", ""],
  ['account-private-rows', 'server/roster/held-slates.mjs', "await closeLinks(ownerId, { slates: live, trash: trashed.map((one) => one._id), since: new Map([...live, ...trashed].map((one) => [one._id, one.held?.at])) })", ""],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "(await collection('slateAccess').updateMany({ owningUserId: userId }, { $set: { owningUserId: null } })).modifiedCount,", ""],
  ['named-team', 'server/team-export/transfer.mjs', '    const user = await mover(userId)\n    inTeam(user.orgId)\n', '    const user = await mover(userId)\n'],
  ['named-team-money', 'server/methods/business.js', '{ ...MEMBERSHIP_FIELDS, pro: 1 }', '{ orgId: 1, pro: 1 }'],
  ['business-upgrade', 'server/business-billing.mjs', 'if (!isMemberOf(user, orgId)) {', 'if (user.orgId !== orgId) {'],
  ['team-move', 'server/team-export/transfer.mjs', "if ((user.orgId || null) !== (found.orgId || null)) throw", 'if (false) throw'],
  ['architecture-public', 'server/join-requests/core.mjs', "    if ((done?.modifiedCount ?? 1) === 0) return { status: (await requests.findOne({ _id: row._id }))?.status || status }\n", ''],
  ['architecture-public', 'server/join-requests/core.mjs', 'await quietly(waitAgain); throw error', 'throw error'],
  ['named-team', 'server/join-requests/meteor.js', 'MANAGER_CLAIMS, undefined, { inTeam: orgId }', 'MANAGER_CLAIMS'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (permission === 'NONE' && (await", 'if (false && (await'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', '  grants: SlateAccess.rawCollection(),\n', ''],
  ['meteor-slate-access', 'server/sharing/share-recipients.mjs', 'people.filter((one) => standingGrants(board, rows, one).some((row) => row.userId === one._id))', 'people'],
  // ways out of a team or a class: the trash goes on, what was published stays up, and is marked before any access ends
  ["named-access", "server/methods/team-member-slates.js", "  const move = () => handOverWork({ orgId, from: memberId, to: to.id, note: (going) => removals().note(record._id, going) })\n", "  const move = async () => ({ slates: 0 })\n"],
  ["named-access", "server/teams/hand-over-work.mjs", "    await handOverTrash(orgId, from, to)\n", ""],
  ["named-access", "server/scim/meteor.js", "return (await handOverWork({ orgId, from, to, keepShares: accountOff })).slates", "return 0"],
  ["named-access", "server/teams/store.js", "return (await handOverWork({ orgId, from: fromUserId, to: owner._id })).slates", "return 0"],
  ["named-access", "server/methods/team-member-slates.js", "  await keepPublishedDecks(memberId)\n", ""],
  ["named-access", "server/scim/service.mjs", "    await store.keepPublished?.(user._id)\n    const result", "    const result"],
  ["named-access", "server/scim/service.mjs", "    await store.keepPublished?.(user._id)\n    await endNames()\n", "    await endNames()\n"],
  ["named-access", "server/scim/meteor.js", "  keepPublished: keepPublishedDecks,\n", ""],
  ["named-access", "server/teams/teams-core.mjs", "    await io.keepPublished?.(userId)\n", ""],
  ["named-access", "server/teams/store.js", "    keepPublished: keepPublishedDecks,\n", ""],
  ["named-access", "server/roster/meteor.js", "    keepPublished: keepPublishedDecks,\n", ""],
  ["named-access", "server/roster/service.mjs", "      await io.keepPublished?.(identity.userId)\n", ""],
  ["named-access", "server/roster/service.mjs", "      await io.keepPublished?.(userId)\n", ""],
  ["named-access", "server/methods/organizations.js", "  await keepPublishedDecks(user._id)\n", ""],
  ["named-access", "server/roster/meteor.js", "{ keepDrives: true, keepUntil: until }", "{ keepUntil: until }"],
  ["named-access", "server/roster/meteor.js", "{ keepDrives: true, keepUntil: until }", "{ keepDrives: true }"],
  ["named-access", "server/teams/teams-core.mjs", "    await io.keepPublished?.(userId)\n    // their work first, while they are still in: a stop never leaves the team's slates with someone outside it\n    let moved = await io.handOverSlates(orgId, userId)\n", "    // their work first, while they are still in: a stop never leaves the team's slates with someone outside it\n    let moved = await io.handOverSlates(orgId, userId)\n    await io.keepPublished?.(userId)\n"],
  ["named-access", "server/scim/service.mjs", "    await store.keepPublished?.(user._id)\n    const result = await runDeprovision(plan, store.deprovision)\n", "    const result = await runDeprovision(plan, store.deprovision)\n    await store.keepPublished?.(user._id)\n"],
  ["named-access", "server/methods/team-member-slates.js", "  await keepPublishedDecks(memberId)\n  await move()\n  // what they reach the team with ends before the membership, and once more after: roles, tokens made in it, names on its slates\n  const endAccess = async () => {\n    await endTeamRoles({ userId: memberId, orgId })\n    await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now(), ...endedBecause(PUT_OUT) } })\n    await namedAccess.membershipEnded(memberId, orgId, ENDED.removed)\n  }\n  await endAccess()\n", "  await move()\n  // what they reach the team with ends before the membership, and once more after: roles, tokens made in it, names on its slates\n  const endAccess = async () => {\n    await endTeamRoles({ userId: memberId, orgId })\n    await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now(), ...endedBecause(PUT_OUT) } })\n    await namedAccess.membershipEnded(memberId, orgId, ENDED.removed)\n  }\n  await endAccess()\n  await keepPublishedDecks(memberId)\n"],
  ["named-access", "server/methods/organizations.js", "  await keepPublishedDecks(user._id)\n  // the team's company sign-in, directory tokens and waiting invitations end while they are still its owner: a try that\n  // stops here or later is finished by the same owner's next try, and nobody is signed into the team in between\n  const { endTeamSignIn } = await import('../sso')\n  if (release) Accounts._setLoginToken(user._id, connection, null) // eslint-disable-line no-underscore-dangle\n  try {\n    // their own link to the team's sign-on ends, as leaving and a removal end it (teams/store.js leftTeam): after the\n    // refund, so a refund that fails leaves the link, and the window and its answer say the same at the next try. The\n    // account stays; a link to a deleted team's sign-on counts as none (sso/index.js withLiveLink)\n    await leftTeam(orgId, user._id)\n    await endTeamSignIn(orgId, { endedWords })\n  } catch (error) {\n    if (release) Accounts._setLoginToken(user._id, connection, token) // eslint-disable-line no-underscore-dangle\n    throw error\n  }\n", "  // the team's company sign-in, directory tokens and waiting invitations end while they are still its owner: a try that\n  // stops here or later is finished by the same owner's next try, and nobody is signed into the team in between\n  const { endTeamSignIn } = await import('../sso')\n  if (release) Accounts._setLoginToken(user._id, connection, null) // eslint-disable-line no-underscore-dangle\n  try {\n    // their own link to the team's sign-on ends, as leaving and a removal end it (teams/store.js leftTeam): after the\n    // refund, so a refund that fails leaves the link, and the window and its answer say the same at the next try. The\n    // account stays; a link to a deleted team's sign-on counts as none (sso/index.js withLiveLink)\n    await leftTeam(orgId, user._id)\n    await endTeamSignIn(orgId, { endedWords })\n  } catch (error) {\n    if (release) Accounts._setLoginToken(user._id, connection, token) // eslint-disable-line no-underscore-dangle\n    throw error\n  }\n  await keepPublishedDecks(user._id)\n"],
]

mutationSuites(MUTATIONS)
