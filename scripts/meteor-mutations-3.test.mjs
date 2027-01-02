// Proves the meteor-*.test.mjs behaviour tests guard what they say (2026-12-11 audit C4/T3: "each new test
// fails if the permission check is removed from the method body"). For each guard: the server file loads with
// that guard taken out (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file
// must fail. A guard reworded in the source fails here with "occurs 0 times": move the mutation with it.
// Part 3 of 3 (the others: meteor-mutations.test.mjs, meteor-mutations-2.test.mjs); they share one runner, scripts/meteor-mutation-runner.mjs.
import { mutationSuites } from './meteor-mutation-runner.mjs'

// [test file, server file under web/app, the guard, what it becomes]
const MUTATIONS = [
  // imports/api/common/AuthManager.js userHasClaim: a right counts in the team it is asked for
  ['claim-in-its-team', 'server/methods/team-member-slates.js', ', undefined, { inTeam: self.orgId ?? null }', ''],
  ['claim-in-its-team', 'server/projects/access-meteor.js', ', undefined, { inTeam: orgId }', ''],
  // slateAccess.js
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (typeof opts?.id !== 'string')", 'if (false)'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (initialize && type !== 'private' && await sharingRefusalFor(", 'if (false && await sharingRefusalFor('],
  // collaborators.js
  ['meteor-collaborators', 'server/methods/collaborators.js', '    access,\n    short: shortFor(ask),\n  })', "    access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-private' },\n    short: shortFor(ask),\n  })"],
  // account removal: never in a team, nothing before the refund, and the person's own API credentials go
  ['meteor-account-removal', 'server/methods/users.js', 'if (!user || user.orgId || activeMemberships(user).length) return false', 'if (!user) return false'],
  // guest-id: a guest's id counts only with its secret, at every door, and the secret goes no further
  ['guest-id', 'server/methods/organizations.js', 'guestIdOf(asked?.guestCollaboratorId, asked?.guestSecret)', 'asked?.guestCollaboratorId'],
  ['guest-id', 'server/methods/collaborators.js', 'id: ask.visitor,', 'id,'],
  // a sign-off: what its answer names, and a record from before a slate's place stood beside its content
  ['attestations', 'server/attestations/core.mjs', 'const [shown] = await shownRows([row], principal.userId, slate)', 'const shown = row'],
  ['relay-seats', 'server/common/relay-seat-prints.mjs', '...COURSE_MARK_FIELDS,', "'options.learn.compiled': 1,"],
  // relay-seats: each field a way of losing access shows in, and what is told when it does
  ['relay-seats', 'server/common/relay-seat-prints.mjs', 'const signedIn = !login ||', 'const signedIn = true ||'],
  ['relay-seats', 'server/common/relay-seats.mjs', "if (answer !== 'failed') part", 'part'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'if (seat.asked !== asked) return', ''],
  ['relay-seats', 'server/common/relay-seats.mjs', '(seat.until !== null && seat.until <= at)', 'false'],
  ['relay-seats', 'server/common/relay-seats.mjs', 'heldBy(asked.login ?? caller, access.room)', 'heldBy(caller, access.room)'],
  ['relay-seats', 'server/methods/collaborators.js', 'details.wsParams.token, this?.connection?.id)', 'details.wsParams.token)'],
  ['relay-seats', 'server/common/relay-seats-meteor.js', 'if (!held?.n || held.role !== next.role) return', ''],
  // comments through a project's link: the key's role, that project only, asked again while a drawer is open
  ['project-link-comments', 'server/link-protection/live-recheck-meteor.js', 'const how = { projectKey, inPage }', 'const how = { projectKey }'],
  ['project-link-comments', 'server/projects/core.mjs', 'if (narrowed) await askAgainIn([drive._id], { session })', ''],
  ['meteor-publications', 'server/publications.js', 'if (!slate || !await canReadTalk(this.userId, slate, { inPage: true })) {', 'if (!slate) {'],
  // a page opened by a project's link: voice and calls are for whom its comments are for
  ['project-link-page', 'server/voice/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> canReadComments(userId, slate)'],
  ['project-link-page', 'server/metering/meteor.js', '=> canReadComments(userId, slate, { inPage: true })', '=> canReadComments(userId, slate)'],
  // every other door answers a project's link as the slate's own link of that kind, for a page alone
  ['project-link-same-as-slate', 'server/actions/walkthroughs.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/actions/slate-copy.mjs', 'inPage: inPage === true', ''],
  ['project-link-same-as-slate', 'server/actions/slate-access.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-same-as-slate', 'server/actions/slate-import-core.mjs', '{ inPage: inPage === true }', '{}'],
  ['project-link-same-as-slate', 'server/actions/slate-diagram-import.mjs', 'if (checked.byLink && input.url !== undefined) throw ownRightRequired()', ''],
  ['attestations', 'server/attestations/core.mjs', 'if (await heldBack({ slate: { shareId: row.shareId } })) throw', 'if (false) throw'],
  ['project-link-same-as-slate', 'server/attestations/core.mjs', "id, { inPage: page === '1' })", 'id)'],
  ['project-link-same-as-slate', 'server/actions/slate-update-settings.mjs', 'inPage: ctx.inPage === true', 'inPage: true'],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', 'resolvePresentationSlate(id, userId, true, null, { inPage: true })', 'resolvePresentationSlate(id, userId)'],
  ['project-link-same-as-slate', 'server/actions/rooms.mjs', '        inPage: inPage === true,\n', ''],
  ['project-link-same-as-slate', 'server/actions/slate-trail.mjs', 'const look = lookOf(deps, principal, inPage === true)', 'const look = lookOf(deps, principal, true)'],
  ['project-link-same-as-slate', 'server/methods/presentations.js', '  const mayPublish = !slateDetails || ', '  const mayPublish = true || '],
  ['project-link-same-as-slate', 'server/actions/comments.mjs', 'const byLink = { projectKey: ctx.projectKey, inPage: ctx.inPage === true }', 'const byLink = { projectKey: ctx.projectKey }'],
  ['project-link-same-as-slate', 'server/actions/pending-cards.mjs', '  load: loadSlateForCaller(false, { byProjectLink: true }),', '  load: loadSlateForCaller(false),'],
  ['project-link-same-as-slate', 'server/permissions.js', 'canReadSlate(userId, await findSlate({ slateId: doc.slateId }), { inPage: true })', 'canReadSlate(userId, await findSlate({ slateId: doc.slateId }))'],
  ['project-link-same-as-slate', 'server/publications.js', 'if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable(', 'if (slate && await canReadSlate(this.userId, slate, { inPage: true })) await showWhileReadable('],
  ['project-link-same-as-slate', 'server/methods/creative-slates.js', "!board) throw unavailable()\n    const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })", "!board) throw unavailable()\n    const access = await resolveCreativeSlate(shareId, this.userId)"],
  // a mention tells who may read the comments, and answers only about people its author was offered
  ['project-link-comments', 'server/methods/messages.js', 'canReadComments(id, slate, { inPage: true })', 'canReadComments(id, slate)'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (slate.orgId !== author.orgId && seesTeamList(author, slate.orgId)) lists', 'if (slate.orgId !== author.orgId) lists'],
  ['project-link-comments', 'server/publications.js', '{ mayShow: bellReader(this.userId) }', '{}'],
  ['project-link-comments', 'server/methods/users.js', 'slateProjectRoleOf(slate, user, { inPage: true })', 'slateProjectRoleOf(slate, user)'],
  // the vote, the timer, the private round and the workshop room of a page opened by a project's link
  ['project-link-facilitation', 'server/voting/meteor.js', 'userId, true, null, { inPage: true })', 'userId)'],
  ['project-link-facilitation', 'server/ideas/meteor.js', 'canCommentSlate(userId, slate, { inPage: true })', 'canCommentSlate(userId, slate)'],
  ['project-link-facilitation', 'server/actions/votes.mjs', 'inPage: byProjectLink && ctx.inPage === true', 'inPage: byProjectLink'],
  ['project-link-facilitation', 'server/actions/ideas.mjs', "loadFor('run', { byProjectLink: false })", "loadFor('run')"],
  ['meteor-publications', 'server/publications.js', '{ fields: runFields(canEdit) }', '{ fields: runFields(true) }'],
  // the managed slate's rows only for someone who may manage it (sharing/link-owner.js)
  ['meteor-publications', 'server/publications.js', 'slateId && await keepSlateManaged(this, slateId) ? slateId : null', 'slateId'],
  // open subscriptions hear of every change their person's right rests on, in the project their slate is in now
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'ask: (fresh, unmarked) => slateStillReadable({', 'ask: async () => true, still: () => slateStillReadable({'],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'ProjectAccess.find({ projectId: driveId }', "ProjectAccess.find({ projectId: 'none' }"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', 'Permissions.find({ userId }', "Permissions.find({ userId: 'none' }"],
  // a row that names someone else, or an address, is not asked about; and nothing stays open that ended while it opened
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "else if (row.kind !== 'user') tell", 'else tell'],
  // the people after "@": a page left open follows its person
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', '`follows ${followed += 1}`', "'follows'"],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'has(one.name)) || seat.news.size > 0 }', 'has(one.name)) }'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'has(name)) || seat.news.size > 0', 'has(name))'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'for (const name of names) seat.known.delete(name)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', ' && other.want === want', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (!same || !names.length', 'if (!names.length'],
  ['live-recheck-pass', 'server/link-protection/live-recheck.mjs', 'if (isNew && (slateId ? seat.unwatch : !reads && seat.rests)) seat.news.add(name)', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '    seat.heard += 1\n    for (const name', '    for (const name'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (!(await listenTo(seat, keys))) return out', 'listenTo(seat, keys)\n      return out'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (seat.heard === heard) {', '{'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '!quiet || seat.known.get(one.name) !== one.want', '!quiet || !seat.known.has(one.name)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', ' && asking < atMost', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', ', one.first + MOST_MS)', ')'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'hold = setTimer(() => { free(); work() }, HOLD_MS)', 'hold = setTimer(() => {}, HOLD_MS)'],
  // no notice of a change came, and no answer to a question
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'recipe: unmarked,', 'recipe: () => unmarked(false),'],
  // one recheck of what is open on a slate: the ears are the slate's marks, and what each side brought stays
  ['live-recheck-pass', 'server/link-protection/live-recheck.mjs', 'seat.gone || [...seat.members]', '[...seat.members]'],
  ['live-recheck-pass', 'server/link-protection/live-recheck.mjs', 'return Boolean(sub.userId) && (await ownerWhileTrashed()) === sub.userId', 'return Boolean(sub.userId)'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', "rights.set(right, `may ${named += 1}`)", "rights.set(right, 'may')"],
  ['meteor-publications', 'server/link-protection/live-recheck-meteor.js', "['sharingRevision', 'userId', 'projectId', ", "['sharingRevision', 'projectId', "],
  ['followed-feeds', 'server/methods/creative-slates.js', "'userId', 'orgId', 'projectId', 'sharingRevision', ", "'userId', 'orgId', 'sharingRevision', "],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '() => { seat.passed = false }', '() => {}'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', '    if (!seat.limit) limit(seat)\n', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'const slateOf = (slateId) => inTime(() => readSlate(slateId))', 'const slateOf = async (slateId) => readSlate(slateId)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'one.ready = inTime(() => opening)', 'one.ready = opening'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'hold = setTimer(() => { free(); work() }, HOLD_MS)', 'hold = setTimer(() => {}, HOLD_MS)'],
  ['live-recheck-pass', 'server/link-protection/live-recheck-meteor.js', 'if (mine === asked) tell(viewer)', 'tell(viewer)'],
  // the regular pass over what is open of projects: read together, asked where it changed; nobody asked while the database is
  // away, and everyone whose part cannot be read twice in a row while it is there
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (rests) seat.rests = rests', ''],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (seat.unread < 2) return false', 'if (seat.unread < 1) return false'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'if (now() - began >= ANSWER_MS) break', 'break'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(answers)', 'await answers()'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'await inTime(() => prints(part))', 'await prints(part)'],
  ['live-recheck', 'server/link-protection/live-recheck.mjs', 'projectIds.every((id) => one.of.has(id))', 'true'],
  ['live-recheck-pass', 'server/recipes-hooks.mjs', 'return notKnown(error, null)', 'return null'],
  ['project-prints', 'server/projects/project-prints.mjs', '...projectIds.filter((id) => !project.has(id))', ''],
  ['project-prints', 'server/roster/staff-reach.mjs', 'return notKnown(error, fallback)', 'return fallback'],
  // what is open of projects, recipes, agents and boards (their publications as they are written)
  ['live-recheck-publications', 'server/link-protection/live-recheck-meteor.js', 'projectIds: driveIds, ', ''],
  ['live-recheck-publications', 'server/methods/creative-slates.js', "'projectId', 'sharingRevision', ", ''],
  // aiContent (edges A3): an aid alone is not a key
  ['meteor-publications', 'server/publications.js', 'userId: { $ne: this.userId } })\n      }\n      return', '})\n      }\n      return'],
  ['meteor-publications', 'server/publications.js', "then others by _id up to 500 in all\n  }\n  this.ready()\n", "then others by _id up to 500 in all\n  }\n"],
  // social-signin/connect.js and meteor.js
  ['meteor-social-signin', 'server/social-signin/connect.js', 'const tokenHash = connectionId ? Accounts._getLoginToken(connectionId) : null', "const tokenHash = 'one-session-for-all'"],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (await captureConnect(key, credential, rest[0])) return undefined', 'await captureConnect(key, credential, rest[0])'],
  // openai.js
  ['meteor-openai', 'server/methods/openai.js', '  if (!user || !slate) return false\n  return canEditSlate(user._id, slate)', '  if (!user || !slate) return false\n  return slate.userId === user._id || Boolean(slate.options?.isPublic) || canEditSlate(user._id, slate)'],
  ['meteor-openai', 'server/methods/openai.js', 'if (slate && !await canEditSlate(user._id, slate)) throw', 'if (false) throw'],
  ['meteor-openai', 'server/methods/openai.js', '{ _id: doc._id, userId: this.userId }', '{ _id: doc._id }'],
  // Meteor 3 answers Meteor.user() on the server with a promise: the conversation lost its team
  ['meteor-openai', 'server/methods/openai.js', '          orgId: user.orgId,\n          shareId: opts.shareId,', '          orgId: Meteor?.user()?.orgId,\n          shareId: opts.shareId,'],
  // ai/processConversation.js
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const node = {\n      aid: aiOpts.id,\n      userId: aiOpts.userId,\n', '    const node = {\n      aid: aiOpts.id,\n'],
  // meteor-admin-guards (posture-1213 P2-1): every administrator guard, then the owner-scoped methods
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(Meteor.userId())) throw new Meteor.Error('denied', 'Only an administrator can see the free agent allowance.')", ''],
  ['meteor-admin-guards', 'server/metering/meteor.js', "if (!await isUberMensch(userId)) throw new Meteor.Error('denied', 'Only an administrator can change Slatebox staff metering.')", ''],
  ['meteor-admin-guards', 'server/methods/messages.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/messages.js', 'await Messages.countDocuments({ ...which, read: true })', 'await Messages.countDocuments({ ...which })'],
  ['meteor-admin-guards', 'server/growth/meteor.js', "if (!(await isInstanceAdmin(this.userId))) throw new Meteor.Error('denied',", 'if (false) throw new Meteor.Error(\'denied\','],
  ['meteor-admin-guards', 'server/installs/pings-meteor.js', "if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/agent-reach/sov-meteor.js', "if (!userId || (await isInstanceAdmin(userId)) !== true) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/rooms/meteor.js', "if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\\'s admins see this.')", ''],
  ['meteor-admin-guards', 'server/methods/users.js', '    await isInstanceAdmin(Meteor.userId())\n  ) {', '    true\n  ) {'],
  // excalidraw.fetchShare: the id's shape, 20 an hour, the size cap, no redirects
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', "if (typeof id !== 'string' || !SHARE_ID.test(id)) throw", 'if (false) throw'],
  ['meteor-admin-guards', 'server/methods/excalidraw-share.js', "redirect: 'error', ", ''],
  // workshops.restore and saveCanvas; nativeCanvas.recipe
  ['meteor-admin-guards', 'server/methods/recipe-conversation.js', "if (!access?.slateBase || !access.accessLevel) throw new Meteor.Error('unavailable', 'Open a slate you can see.')", ''],
  // creativeSlates.save: every creative kind saves (walk D 2026-12-13: moon gallery refused), for those who may edit, as its own kind
  ['meteor-creative-save', 'server/methods/creative-slates.js', 'const slate = slateAsCreative(access.slateBase, board)', 'const slate = slateAsBoard(access.slateBase, board)'],
  ['meteor-creative-save', 'imports/api/common/slate-boards.mjs', "if (id !== MAIN_BOARD || model.kind === 'workshop') return slateAsBoard(slate, id)", "if (model.kind === 'workshop') return slateAsBoard(slate, id)"],
  // meteor-owner-guards (posture-1214 P2-3): the owner-scoped wrappers' checks
  ['meteor-owner-guards', 'server/vendor-icon-credits.js', "if (!access?.canEdit) throw new Meteor.Error('unavailable', 'Open a slate you can edit.')", ''],
  ['meteor-owner-guards', 'server/voice/meteor.js', "if (!this.userId) return { available: false, code: 'sign-in' }", ''],
  // a team's own feeds, and what shows the agents on a slate, end with their person's right
  ['feeds-end', 'server/publications.js', '  await keepTeamPeople(this, orgId)\n', ''],
  ['feeds-end', 'server/publications.js', '    await keepTeamOpen(this, user.orgId, { name: `reads its look (${may.as})`, right: async (userId, orgId) => (await readsKit(userId, orgId))?.as === may.as })\n', ''],
  ['feeds-end', 'server/link-protection/live-recheck-meteor.js', '(!right || Boolean(await right(userId, orgId)))', 'true'],
  // a read that fails is never a no: each back to a read of Meteor's own, which answers that there is no row
  ['feeds-end', 'imports/api/common/AuthManager.js', 'const permissions = Meteor.isServer', 'const permissions = false'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', '    for (const one of seat.members) if (!present.includes(one)) one.open = true\n', ''],
  ['link-reads', 'server/common/slate-access.js', '    if (!links) return false\n    if (!links.some(isGuarded)) return true', '    if (!links?.some(isGuarded)) return true'],
  ['link-reads', 'server/methods/slates.js', 'findGrant: query => onlyKnown(() => readOne(SlateAccess, query))', 'findGrant: query => readOne(SlateAccess, query)'],
  ['feeds-end', 'server/link-protection/live-recheck.mjs', 'settled(seat, async () => ({ keys: [`person:${seat.userId}`] })), readBefore(seat)', 'settled(seat, async () => ({ keys: [] })), readBefore(seat)'],
  ['feeds-end', 'server/agents/suggestions-publication.js', '  reading.again()\n  refresh()', '  refresh()'],
  ['feeds-end', 'server/voting/meteor.js', '  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()\n', ''],
  // sharing/named-access.mjs: a name on a slate lasts as long as the person is in its team
  ['named-access', "server/sharing/named-access.mjs", "const byId = new Map([...trashed, ...here]", "const byId = new Map([...here]"],
  // ownerLeft: a classmate's kept name ended with its student owner leaving the roster, and open pages ask again
  ['named-access', 'server/teams/store.js', 'namedAccess.membershipEnded(userId, orgId, ENDED.left)', 'null'],
  ['named-access', "server/methods/account-rows.js", "await namedAccess.accountGone(userId)", ""],
  ['named-access', 'server/methods/slate-role.mjs', 'endedAt: null, slateAccessPermissionId: row.endedRole }', 'endedAt: null }'],
  ['named-access', 'server/join-requests/meteor.js', 'await namedAccess.membershipStarting(person._id, orgId)', ''],
  // both ways out of the team, kept names (studentsKeep) or not
  ['named-access', "server/roster/service.mjs", "      if (!keepShares) await io.endNamedAccess(userId, orgId, { until })\n      else await io.endNamedAccess(userId, orgId, { until, studentsKeep: true })\n", ""],
  // whom the owner named on a public slate with no link row keeps the name's role (methods/slate-role.mjs)
  ['named-access', 'server/methods/slate-role.mjs', "return maxSlateRole('READ', permitted(own))", "return 'READ'"],
  // an account that ends: its id goes from what it handed over, before the trash is read and after (moves meanwhile)
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await forget(collection('slateTrash'), 'slate.formerOwnerId'),", ""],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "['formerOwner', () => formerOwner(userId)],", ""],
  ['account-private-rows', 'server/account-data/private-rows.mjs', "await heldSlates.forgetOwner(userId),", ""],
  ['account-private-rows', 'server/roster/held-slates.mjs', "[slateTrash, 'slate.heldOwnerId'], ", ""],
  // a course assigned to an address, by what the app hands the assignments
  ['learn-assign-in-app', 'server/learn/meteor.js', '  accountAt: (...args) => projectsCore.accountAt(...args),\n', ''],
  ['learn-assign-in-app', 'server/confirm-address/meteor.js', 'await learn.assignments.claim(user)', 'await Promise.resolve()'],
  // an invitation's mail: to the typed address, whose covered form anybody else sees, and its key joins
  ['team-invitation-methods', 'server/teams/meteor.js', 'teamsCore.accept(this.userId, invitationId, { key })', 'teamsCore.accept(this.userId, invitationId)'],
  ['team-invitation-methods', 'server/methods/users.js', 'sendTeamInvitation({ to: typed.email,', 'sendTeamInvitation({ to: user.emails[0].address,'],
  ['team-invitation-methods', 'server/teams/teams-core.mjs', 'maskEmail(mailOf(row, key).to)', 'maskEmail(invited.emails[0].address)'],
  ['join-while-deleting', 'server/teams/teams-core.mjs', 'await io.whileItStands(row.orgId, (session) => users.updateOne(selector, update.modifier, { session }))', 'await users.updateOne(selector, update.modifier)'],
  ['join-while-deleting', 'server/teams/deleting-mark.mjs', '{ _id: orgId, deletionBegunAt: null, $or', '{ _id: orgId, $or'],
  ['join-while-deleting', 'server/methods/organizations.js', 'stillInIt(await cancellationImplications(user)) || deleteTeamOnly', 'deleteTeamOnly'],
  ['join-while-deleting', 'server/methods/organizations.js', 'out = await putOutOfTeam(Meteor.users.rawCollection(), orgId, { session })', 'out = []'],
  ['join-while-deleting', 'server/methods/organizations.js', "distinct('scope', { action: 'team.deleted' })", "distinct('scope', {})"],
  ['meteor-turn-on-account', 'server/teams/turn-on-account-meteor.js', '    intoTeam,\n', '    intoTeam: async (_orgId, write) => write(),\n'],
  ['join-every-door', 'server/teams/store.js', 'if (await intoTeam(orgId, () => true)) return true', 'return true'],
  ['join-every-door', 'server/join-requests/meteor.js', 'await intoTeam(orgId, (session) => Meteor.users.rawCollection().updateOne(inNoTeam, member, { session }))', 'await Meteor.users.rawCollection().updateOne(inNoTeam, member)'],
  ['join-every-door', 'server/teams/store.js', ", 'formerTeams.orgId': { $ne: orgId }", ''],
  ['join-every-door', 'server/teams/store.js', '{ _id: userId, notYetIn: orgId,', '{ _id: userId,'],
  ['join-every-door', 'server/scim/service.mjs', "if (joined === null) throw teamDeleted()", ''],
  ['join-every-door', 'server/sso/index.js', 'const inTeam = Boolean(orgId) && await madeInTeam(userId, orgId)', 'const inTeam = Boolean(orgId)'],
  ['join-every-door', 'server/roster/service.mjs', "still.length ? { $set: { placesWait: still } } : {", '{'],
  ['join-every-door', 'server/roster/service.mjs', "{ $set: { moving: true }, $addToSet: { placesWait: row._id } }", '{ $set: { moving: true } }'],
  ['join-every-door', 'server/roster/service.mjs', "if (!update && io.intoTeam && !(await io.intoTeam(orgId, () => true))) return false", ''],
  ['join-every-door', 'server/lti/meteor.js', "!(await madeInTeam(userId, platform.orgId, { waits: true }))", 'false'],
  ['team-move', 'server/team-export/import-core.mjs', "db.imports.updateOne(mine, { $set: { state: 'pending'", "db.imports.updateOne(mine, { $set: { state: 'confirming'"],
  ['team-move', 'server/team-export/import-core.mjs', '    await last()\n', ''],
  ['team-move', 'server/team-export/import-core.mjs', "$set: { orgId: team } }, { session })))) throw teamDeleting()", "$set: { orgId: team } }, { session })))) return"],
  ['join-every-door', 'server/roster/service.mjs', 'if (!(await ownTeam(userId, team._id))) continue', 'await ownTeam(userId, team._id)'],
  ['join-every-door', 'server/lti/meteor.js', "!(await joinAfterAll(found._id, platform.orgId, { via: 'lti' }))", 'false'],
  ['team-delete-once', 'server/teams/picture-search.mjs', "{ $set: { pictureSearch: 'off' } })", "{ $set: { pictureSearch: 'off' } }, { upsert: true })"],
  // teams/named-team.mjs: what is asked for one team is never done in another
  ['named-team', 'server/teams/named-team.mjs', "if (named === undefined) throw refuse('team_not_named', TEAM_NOT_NAMED)", 'if (named === undefined) return current || null'],
  ['named-team', 'server/teams/named-team.mjs', 'if ((named || null) !== (current || null)) throw', 'if (false) throw'],
  ['named-team', 'server/teams/named-team.mjs', 'if (principal.teamId === undefined || (principal.teamId || null) !== (current || null)) {', 'if (false) {'],
  ['named-team', 'server/actions/registry.mjs', 'if (team) actionError.message = actionError.inTeam.say({ team: team.name, why: team.why })', ''],
  ['named-team', 'server/oauth/meteor.js', 'isMemberOf(await Meteor.users.findOneAsync({ _id: userId }, { fields: MEMBERSHIP_FIELDS }), orgId) ?', 'orgId ?'],
  ['named-team', 'server/oauth/core.mjs', "namedTeam(await currentTeam(userId), teamId, { refuse: consentError, here: true })", 'await currentTeam(userId)'],
  ['named-team', 'server/oauth/core.mjs', "if (why) throw consentError('policy_blocked', why)", ''],
  ['named-team', 'server/oauth/core.mjs', 'if (!orgId || !saysNoTeam(row)) throw', 'if (!orgId) throw'],
  ['named-team', 'server/oauth/core.mjs', 'if ((await allowedTeam(user._id, row, teamId)) !== request.forTeam) throw notWaiting()', 'await allowedTeam(user._id, row, teamId)'],
  ['named-team', 'server/oauth/core.mjs', 'if (request.forTeam && team?.id !== request.forTeam) return null', ''],
  ['named-team', 'server/oauth/meteor.js', ' || outsideApps.teamRefusal({ userId, orgId })', ' || null'],
  ['named-team', 'server/oauth/meteor.js', "{ feature: 'outsideClients', probe: true }", "{ feature: 'outsideClients' }"],
  ['named-team', 'server/actions/ddp.mjs', 'projectKey, teamId, inPage: true', 'projectKey, inPage: true'],
  ['named-team', 'server/methods/users.js', 'actor ? requireNamedTeam(actor.orgId, opts.orgId) : null', 'actor?.orgId'],
  ['named-team', 'server/methods/users.js', 'if (!requireNamedTeam(user.orgId, opts.orgId)) return false', 'if (!user.orgId) return false'],
  ['named-team', 'server/metering/meteor.js', 'if (write) requireNamedTeam(user.orgId, teamId, { here: true })', ''],
  ['named-team', 'server/methods/ai/ai-settings-core.mjs', '      inTeam(user.orgId)\n', ''],
  ['named-team', 'server/methods/ai/ai-settings-core.mjs', "if (level === 'team') inTeam(user.orgId)", ''],
  ['named-team', 'server/api-token-core.mjs', 'const orgId = inTeam(typeof', 'const orgId = (typeof'],
  ['named-team', 'server/oauth/core.mjs', 'namedTeam(await currentTeam(user._id), teamId, { refuse: consentError, here: true })', 'await currentTeam(user._id)'],
  ['named-team', 'server/oauth/device.mjs', 'namedTeam(await currentTeam(user._id), teamId, {', 'namedTeam(await currentTeam(user._id), await currentTeam(user._id), {'],
  ['named-team', 'server/oauth/core.mjs', '...(userId && { team: await teamShown(userId) }),', ''],
  ['named-team', 'server/oauth/device.mjs', 'team: teamId && { id: teamId, name: (await teamName(teamId)) || null },', ''],
  ['named-team', 'server/methods/organizations.js', '{ $set: { orgId: first ? orgId : person.orgId } }', '{ $set: { orgId } }'],
  ['named-team', 'server/methods/organizations.js', '{ $set: { orgId: first ? orgId : person.orgId } }', '{ $set: { orgId: person.orgId } }'],
  ['selfhost-options', 'server/selfhost-options/service.mjs', 'if (!teamId || current !== teamId) throw', 'if (false) throw'],
  ['named-team', 'server/methods/organization-settings-core.mjs', 'namedTeam(person.orgId, orgId, { refuse })', 'person.orgId'],
  ['named-team', 'server/actions/team-sso.mjs', '  namedTeamOf(principal, ctx, person.orgId)\n', ''],
  ['named-team', 'server/scim/admin.mjs', 'if (person) inTeam(person.orgId)', ''],
  ['named-team', 'server/actions/lti.mjs', 'input.id ? user?.orgId || null : namedTeamOf(principal, ctx, user?.orgId, { here: true })', 'user?.orgId || null'],
  ['named-team', 'server/actions/lti.mjs', '    namedTeamOf(principal, ctx, user?.orgId, { here: true })\n', ''],
  ['named-team', 'server/team-export/transfer.mjs', 'if (user && !user.isAnonymous) inTeam(user.orgId)', ''],
  ['named-team', 'server/selfhost-options/meteor.js', 'namedTeam(current, teamId, { here: true })', 'current'],
  ['named-team-money', 'server/methods/wallet.js', 'if (write) requireNamedTeam(user.orgId, teamId)', ''],
  ['named-team-money', 'server/methods/business.js', 'teamMember(current => requireNamedTeam(current, teamId))', 'teamMember(current => current)'],
]

mutationSuites(MUTATIONS)
