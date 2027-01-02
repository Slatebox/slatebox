// Which team a method acts on, for every method that changes something: ONE table. A person can be in several teams and
// change the current one in another tab, so what moves a team's money, gives someone a right or makes a key is asked for
// one team by id, and refused when it isn't the person's current team any more (web/app/server/teams/named-team.mjs).
// scripts/named-team.test.mjs reads this and fails when
//   1. an action of the registry that writes, or a Meteor method outside the registry, is in no list here
//   2. a method is in two lists, or is in one and gone from the app
//   3. a method in NAMED isn't run for the right team, for another one and with none
//
// ADDING A METHOD. Does it act on the person's current team (users.orgId) without being told which? Then it goes in
// NAMED: check the team with named-team.mjs, on the same read of the person it goes on with; send the team from the page
// (callForTeam in web/app/imports/ui/common/page-team.js); and add its press to scripts/named-team.test.mjs, or to
// scripts/named-team-money.test.mjs for money. Otherwise put it in the list whose reason is true of it.
//
// A list is written by area: { slates: 'undo redo' } is slates.undo and slates.redo.

/** The methods of { area: 'name name' }, by their whole names. */
export const flat = (areas) => Object.entries(areas).flatMap(([area, names]) => names.split(/\s+/).filter(Boolean).map((name) => `${area}.${name}`))

/** Asked for one team by id, and refused for any other team and for none. */
export const NAMED = Object.freeze({
  // scripts/named-team-money.test.mjs
  money: {
    business: 'checkout portal renewal', wallet: 'createTopUp refund',
  },
  // scripts/named-team.test.mjs
  rights: {
    ai: 'check update', apiTokens: 'create', canvasConversation: 'preview teamKit teamLogo', designDrawings: 'run', iconPacks: 'update', keys: 'remove save', library: 'setAudience', ltiPlatforms: 'makeLink save', oauth: 'decide deviceDecide',
    organizationSettings: 'deletePreset save', selfhost: 'startMove upgradeCheckout', shapes: 'save update', team: 'export fromSlate',
    teamScim: 'createToken mapGroup revokeToken setRecipient',
    teamSso: 'addDomain checkDomain removeConnection removeDomain saveConnection setPolicy tryConnection',
    users: 'changeRoles invite resendEnrollment',
  },
  // no page asks for these by itself: a token does, and names its team; Ask Slatebox and the drawing pane run
  // drawings.update as the page's session, which says the page's team (scripts/named-team.test.mjs)
  tokens: { drawings: 'update', teamMove: 'start' },
})

/** Every other method, and why it needs no team named. */
export const OTHERS = Object.freeze([
  {
    why: 'Its input names the team already, and it checks that the person may act there.',
    methods: {
      joinRequests: 'list setOpen', learn: 'assign evidence.schedule evidence.training teamRules.set', live: 'team.set',
      organizations: 'deleteTeam isMember removalPreview removeMember', pictureSearch: 'set', projects: 'share', recipes: 'team.set', teamAgentPolicy: 'set',
      teams: 'accept decline formerOf leave switch',
    },
  },
  {
    why: 'It names something that belongs to one team for good (a request, a payment, a move, a member), and compares that team with the person\'s.',
    methods: {
      business: 'confirm', joinRequests: 'decide request', selfhost: 'cancel closeLeftNotice confirmMove follow resumeMove sendSlates upgradeConfirm',
      teamInvitations: 'resend takeBack', teamMove: 'confirm discard invite join', users: 'update', wallet: 'confirmTopUp',
    },
  },
  {
    why: 'The old way to close a team: it deletes nothing and asks to load the page again.',
    methods: {
      organizations: 'delete',
    },
  },
  {
    why: 'It names the slate, project, recipe, meeting, class, course or other thing it changes. The right comes from that thing, which stays in its team.',
    methods: {
      agentBoardMoves: 'undo', agentTasks: 'create update', agents: 'control', architecture: 'drill', attestations: 'restoreSecurity', boardSource: 'examples make read', boards: 'delete putBack', brand: 'apply',
      canvasConversation: 'designMore designPick designProgress designSize designStop discard keep land leave making pickDrawing redraw shown unrevise', cards: 'bind sync', chatActions: 'run',
      classes: 'addStudents cards cardsPrinted cardsSafe closeMoved copyForward end removeStudent rotateCode sameAfterAll sameStudent setGroupWork',
      classroom: 'importClass notesArrive post sendGrades', collaborators: 'init', comments: 'add remove removeForDeletedNote resolve saveOwn start',
      connectors: 'approve call connect decline disconnect setActing',
      designs: 'resize', designSwap: 'start stop',
      courses: 'build.answer build.check build.component build.discard build.improve build.keep build.revise build.slates build.talk build.try fromSlate publish rate recallAnswer report resources.add setVisibility unpublish',
      creativeSlates: 'endPresentation movePresentation play reshape save startPresentation', drawings: 'place recolor remove',
      evidence: 'request send', google: 'attachFiles exportDoc exportEditableSlides exportSlides saveToDrive', ideas: 'add clear cluster reveal start',
      infographics: 'export facts.update hero relayout sendToCanva update', integrations: 'applyRules invite setSlateSetting',
      invites: 'approveEmail declineEmail email protect',
      learn: 'answer build.apply build.draftStep build.revise build.slates build.undo checkPractice courseStep enroll evidence.exercise evidence.send exercise.close exercise.idea exercise.join exercise.next exercise.reveal exercise.start exercise.vote markSeen publishCourse respond revokeCertificate setCourse setKey startAttempt submit unassign updatePath',
      library: 'branch comment discard withdraw', live: 'actions.push actions.update catchUp instruct transcript.delete undo undoAll zoom.stop',
      ltiClasses: 'sync', ltiPicker: 'respond', ltiPlatforms: 'setPerson', messages: 'recreateMessagesForComment', nativeCanvas: 'keep land preview recipe takeBack unrevise',
      openai: 'chat deleteAIContent operationCompleted routeSlateMessage welcome', pendingCards: 'resolve', photoLinks: 'place remove start stop',
      presence: 'plan step',
      presentations: 'analyze coach.keep createForSlate live.end live.move live.start notes.set publish publishAgain setLift setSound setStyle unpublish update updateLinks',
      projects: 'delete items.add moveSlate openLink organize.apply organize.moveSlates organize.propose organize.undo update view.set',
      recipes: 'activate copyTo create decideWrite delete grant hooks.add hooks.remove hooks.rotate hooks.test install.abandon install.describe install.get install.preview install.set install.turnOn keepUpdating makeMine pause pauseProject resume revoke run saveNow setRepoSync transfer undoRun update',
      rooms: 'ask closeActivity end lock moderateQuestion open openActivity removeAsk removeSeat reveal rotateCode showJoinCard unlock',
      rosters: 'confirmDistricts confirmGone confirmRemoval confirmRenamed putBack sameAfterAll sameStaff', security: 'set',
      shapes: 'apply remove', signoffs: 'request', slateAccess: 'configureLink configureMember linkGate setCopy unlockLink',
      slates: 'addMedia addPhoto addPicture applyOperations attest createSnapshot delete issueInvite open redo remove revokeInvite saveToCanva scale takeNotes translate undo update updateSettings workedOn',
      smartComponents: 'refine', suggestions: 'decide', team: 'togetherCard', timer: 'set', trail: 'setParent', trash: 'purge restore',
      vanta: 'send', versions: 'putBack restore', votes: 'cast clear reveal start summarize', walkthroughs: 'addAudio delete finish start',
      workshops: 'account laneChat mapChat move openRoom restore saveCanvas setMember undoReleaseMove',
      links: 'share turnOff',
      sharedLinks: 'setPictures', slateReports: 'report teacherDecide',
    },
  },
  {
    why: 'It makes something new of the person\'s own (a slate, a draft, a message). It lands in the team they are in; nothing there is changed.',
    methods: {
      canva: 'importDesign', classes: 'create', courses: 'build.start', creativeSlates: 'create createGuest', designDrawings: 'keep',
      designs: 'start', drawLink: 'keep', drawings: 'create', educatorStart: 'create', firstSlate: 'create open', google: 'importFile',
      infographics: 'create', learn: 'build.propose', library: 'fork saveDraft submit',
      live: 'open zoom.import zoom.prepare', microsoft: 'importFile', miro: 'importBoard', packages: 'import',
      presentations: 'create', projects: 'create', recipes: 'install.start', repoMap: 'copy', security: 'draw', shapes: 'draw',
      slates: 'copy create generateShareId importDiagram importMermaid', stabilityai: 'generate', start: 'interview.turn talk.build', workshops: 'draft',
      links: 'copy',
    },
  },
  {
    why: 'The person\'s own: their account, sign-ins, keys, plan, connections, lists and what they said, whichever team they are in.',
    methods: {
      apiTokens: 'revoke', architecturePublic: 'event', asks: 'leave', canva: 'connect disconnect', chatWoot: 'identifyUser', classroom: 'connect disconnect',
      confirmAddress: 'cancelChange closeNotice confirm passkeyOptions resendChange setPassword startProvider', connection: 'report',
      connectors: 'discover signIn useKey', daily: 'join leave useVideo', devices: 'revoke signOutAll', education: 'confirm request signIn start verify',
      evidence: 'connect disconnect', exec: 'run', feedback: 'send', firstSlate: 'shareSeen', google: 'connect',
      growth: 'drawLink forget foundUs joiner library live own pay prompt saveCard starter teammate viewer visit', iconPacks: 'delete removeIcon',
      images: 'removeImage use', integrations: 'allowChanges connect disconnect discover review setActing setRule useKey', interview: 'keep start turn',
      learn: 'confirmCertificateMove requestCertificateMove setCertificateSharing', linear: 'connect disconnect', live: 'me.set optOut zoom.forget zoom.signInCode zoom.unpair',
      messages: 'markAllRead', microsoft: 'connect disconnect', miro: 'connect disconnect', movedResults: 'byLink mine remove removeByLink', oauth: 'updateAccess', organizations: 'create trackGuest',
      passkeys: 'claim claimOptions confirmOptions loginOptions register registerOptions remove rename',
      personal: 'ideas.build ideas.dismiss ideas.fold ideas.refresh',
      places: 'addStep hide keepSuggested notNowSuggested restore resumeStart resumeTake run saveTo settlePending',
      pro: 'actionSecret cardConfirm cardSession checkout confirm nudge nudgeOff portal refresh renewal setPassword sheetClosed switchInterval',
      probe: 'signInMethods',
      profile: 'facts.add facts.clear facts.hide facts.remove facts.update import.keep import.read settings.set sources.keep sources.read',
      recipes: 'clouds.connect clouds.disconnect pauseMine', rosters: 'connectOneRoster deleteStudent disconnect importCsv setCertificateMoves setPolicy setSchoolBand sync',
      shapes: 'generate used', slateReports: 'unblock', signInMethods: 'confirm disconnect finish merge start', slack: 'connect',
      start: 'tiles.build tiles.rebuild tiles.remove tiles.rename', tips: 'follow preference', trash: 'purgeAll',
      users: 'attemptLoginWithLink changeEmail createAnonymous createGuestFromLink delete generateSpecialUseLoginToken handOverGuest identify removeUnconfirmedAddress resetPassword sendVerification setCreditName',
      vanta: 'connect disconnect', videoHelpGuideLikes: 'post', voice: 'open',
      chatFiles: 'remove',
    },
  },
  {
    why: 'For whoever runs the server, or for Slatebox\'s own staff: it is about the whole server.',
    methods: {
      accountReview: 'decide keepAll list', accounts: 'turnOn',
      admin: 'dashboard growth installHostnames installPings installRegistrations installs libraryDemand mail.configure mail.detail mail.heldArt mail.library mail.list mail.preview mail.priority mail.settings orphanPhotos removeInstallRegistration shareOfVoice shareOfVoice.questions shareOfVoice.run status unlinked.cancel unlinked.list unlinked.resolve',
      ai: 'agents.gallery.reorder agents.gallery.save bindings.set control.reset control.setGlobal keys.activate keys.add keys.remove keys.revoke keys.rotate keys.test models.remove models.save models.test prompts.publish prompts.render prompts.rollback prompts.saveDraft prompts.test providers.add providers.archive providers.save',
      audit: 'recordDownload', cloudConnect: 'bindRelay cancel disconnect follow remote setServices setVendorSource start status',
      connectors: 'apps.clear apps.set githubApp.clear githubApp.manifest githubApp.set', courses: 'feature', designs: 'ask lab spent',
      education: 'admin.decide admin.domains admin.grant admin.queue admin.revoke admin.search admin.setDomain staffMode', enterprise: 'status',
      feedback: 'admin.counts admin.digest admin.get admin.list admin.remove admin.reply admin.setStatus admin.setTags admin.shot settings.get settings.set',
      iconCredits: 'set', learn: 'publicCourses.caps.set',
      messages: 'priority.send sendPriority',
      library: 'demand review.approve review.feature review.open review.refine review.reject review.requestChanges review.unpublish review.update',
      live: 'admin.set', ltiPlatforms: 'remove', madeWith: 'setHidden',
      meter: 'adminSummary agentAllowanceAdmin setAgentAllowance setBudget setFreeStopped setStaff staffAdmin', oauthClients: 'remove',
      oauthIntegrations: 'set', packages: 'setSync', phones: 'revoke set signOutAll status', recipes: 'admin.pauseAll admin.setEnabled',
      registration: 'forget status', repoMap: 'admin.block admin.list', rooms: 'adminSettings setGuests', rosters: 'confirmOwnLists', signInProviders: 'clear list set', slateReports: 'decide',
      teamImports: 'confirm discard invite start', telemetry: 'set status',
      updates: 'adoptTimeZone applyNow approve cancel checkNow retry rollback setPolicy status',
    },
  },
  {
    why: 'It changes nothing.',
    methods: {
      architecturePublic: 'view', audit: 'export', auth: 'isAuthenticated', business: 'offer prices',
      classes: 'lookupCard lookupCode readPhoto signInOptions', classroom: 'outsideSearch', collaborators: 'refresh', colors: 'buildColorPalette', comments: 'mayRemoveOthers',
      confirmAddress: 'look', designSwap: 'ours progress', devices: 'list', education: 'classroomHint status', excalidraw: 'fetchShare', feedback: 'options', iconCredits: 'get',
      iconPacks: 'get', images: 'getColors search searchReady', infographics: 'plan', keys: 'list', madeWith: 'status', media: 'lookup',
      messages: 'mentionAccess priority.sent', meter: 'agentAllowance proOffer summary', nounProject: 'get',
      oauth: 'describe deviceDescribe deviceOutcome needsAccess', offlineDevice: 'accountGone', openai: 'fetchOriginalPrompt',
      organizationSettings: 'get getAll getByQuery', organizations: 'get getCancellationImplications', passkeys: 'available list',
      pictureSearch: 'get', presentations: 'forPlayer load stepSlate stillShown', pro: 'invoices preview', profile: 'import.list sources.list',
      recipes: 'checkRepoSync draft preview', rosters: 'heldOwnLists missingDistricts unattended', selfhost: 'findSlates leftSlates movedBanner status upgradePrices',
      signInMethods: 'list', slateAccess: 'get pictureGoes projectReach recipients', slates: 'canKeepNativeEdit getEmbedCode getSnapshots kinds movedHere', smartComponents: 'draft',
      teams: 'invitation mine pageShows', tips: 'interests', trail: 'get visitor',
      users: 'allowedInPrivateBeta classesEndWithAccount extractUserAndOrgNamesByResetToken get getSlateAccessUrl isMasterUser nameKeptBy search verificationMailAvailable',
      utils: 'base64StringFromRemoteUrl getCloudLink urlExists', videoHelpGuideLikes: 'get', videoHelpGuides: 'get', voice: 'status',
      wallet: 'charges quote', workshops: 'recent',
      projects: 'openLinks waitsFor',
      canvasConversation: 'bring',
      slateReports: 'blocked closed forTeacher list may open waiting',
      boards: 'mayDelete',
      nativeCanvas: 'bring',
      personal: 'ideas.line',
      sharedLinks: 'forPlayer',
      library: 'play',
    },
  },
])

/**
 * Every action an agent can call, reads too, and what a token's call of it does while its person has another team open: it
 * waits for its own (409 team_switched, web/app/server/actions/registry.mjs). ADDING ONE: put it here. An action leaves this
 * list only when scripts/own-team.test.mjs runs it with the other team open and finds the same answer, rows and payer.
 */
export const AGENT_WAITS = Object.freeze({
  account: 'get', accounts: 'turnOn turnedOff', agentTasks: 'create list update',
  ai: 'agents.gallery.list audit.list bindings.list bindings.set check control.effective control.get control.health control.reset get keys.list keys.test models.discover models.save models.test prompts.get prompts.list prompts.render prompts.saveDraft prompts.test providers.add providers.save update',
  apiTokens: 'list revoke', architecture: 'drill', attestations: 'get list', audit: 'export list verify', brand: 'apply get',
  canva: 'designs importDesign status', cards: 'bind sync',
  classes: 'addStudents cards cardsPrinted cardsSafe copyForward create get list readPhoto removeStudent rotateCode setGroupWork',
  classroom: 'courses disconnect importClass post posts sendGrades status', comments: 'add list remove resolve', components: 'get list',
  connectors: 'approve apps.list apps.slackManifest call connect decline disconnect discover gallery githubApp.get list outsideActions useKey',
  courses: 'build.answer build.check build.component build.discard build.improve build.keep build.preview build.revise build.slates build.start build.status build.talk build.try catalog export feature fromSlate mine myCourses page publish rate recall recallAnswer report resources.add setVisibility shelves unpublish view',
  designs: 'check export resize start starters', drawings: 'create list place recolor remove update', education: 'get request staffMode verify',
  embeds: 'get', evidence: 'destinations request', exec: 'get run', exports: 'presentation slate', feedback: 'send', fonts: 'list',
  google: 'attachFiles exportDoc exportSlides importFile lastDoc saveToDrive slateFiles status', huddle: 'link',
  ideas: 'add clear cluster get reveal start', infographics: 'create export facts.get facts.update get hero plan relayout themes update',
  instance: 'describe', integrations: 'applyRules connectLink connectables discover invite list review setSlateSetting slateSetting',
  invites: 'email protect',
  learn: 'answer assign attempts build.apply build.draftStep build.list build.propose build.review build.revise build.slates build.undo certificates course courseResults courseStep enroll evidence.file evidence.list evidence.schedules evidence.training exercise.close exercise.get exercise.idea exercise.join exercise.next exercise.reveal exercise.start exercise.vote getCertificate getKey markSeen mine myEnrollments progress publicCourses.caps.get publicCourses.caps.set publicCourses.today publishCourse report respond revokeCertificate setCertificateSharing setCourse setKey startAttempt submit tally teamReport teamRules.get teamRules.set unassign updatePath',
  library: 'branch comment discard export fork get list mine review.approve review.feature review.open review.queue review.refine review.reject review.requestChanges review.unpublish review.update saveDraft setAudience stats submit withdraw',
  linear: 'status', links: 'get list share turnOff',
  live: 'actions.list actions.push actions.update history sessions.list startLink status transcript.get usage zoom.import zoom.importReady zoom.meetings zoom.pairings zoom.unpair',
  ltiClasses: 'get list sync', ltiPlatforms: 'get', media: 'lookup', microsoft: 'status', miro: 'boards importBoard status',
  packages: 'catalog get import remote setSync', personal: 'ideas.build ideas.dismiss ideas.list ideas.refresh',
  photoLinks: 'get place remove start stop', pictures: 'cutOut search', places: 'addStep list result run saveTo', presence: 'plan step',
  presentations: 'coach.keep create createForSlate get getSound library.getSound live.end live.get live.move live.start notes.set setLift setSound setStyle',
  profile: 'facts.add facts.clear facts.hide facts.list facts.remove facts.update settings.get',
  projects: 'access create delete get items.add items.list list moveSlate organize.apply organize.get organize.moveSlates organize.propose organize.undo share slates update view.set',
  recipes: 'activate catalog checkRepoSync copyTo create decideWrite delete deliveries draft get github.installations grant hooks.add hooks.list hooks.remove hooks.rotate hooks.test keepUpdating list makeMine mine notesOn pause pauseMine pauseProject pickerOptions preview repoSyncStatus resume revoke run runs saveNow setRepoSync syncedOn team.get transfer undoRun update',
  rooms: 'ask asks closeActivity end get lock moderateQuestion open openActivity people questions removeAsk removeSeat results reveal rotateCode showJoinCard unlock',
  rosters: 'deleteStudent disconnect export importCsv setPolicy setSchoolBand status sync', security: 'draw get set',
  shapes: 'apply generate list searchIcons', signoffs: 'request', slack: 'status',
  slates: 'addMedia addPhoto addPicture applyOperations checkMove copy create delete exportMermaid get importDiagram importMermaid issueInvite list live redo revokeInvite takeNotes undo updateSettings view',
  smartComponents: 'draft refine', solids: 'check export picture', suggestions: 'decide', team: 'export fromSlate', teamAgentPolicy: 'get set',
  teamImports: 'confirm discard get invite list start', teamInvitations: 'list resend takeBack', teamMove: 'confirm discard get invite list start',
  timer: 'set', trail: 'get setParent', trash: 'list purge purgeAll restore', vanta: 'status', versions: 'get list restore',
  votes: 'cast clear get reveal start summarize', walkthroughs: 'delete get list',
})
/** Those of them a token made in no team may still call once its person is in one (own-team.mjs NO_TEAM_ACTIONS): they ask nothing of the open team. */
export const AGENT_NO_TEAM = Object.freeze({
  comments: 'add list resolve', exec: 'run', instance: 'describe', slates: 'applyOperations exportMermaid get list view',
})
