// What a person can do in Slatebox, and whether an agent can do it too: ONE table (owner, 2026-12-21: a capability is not
// released until an outside agent has it, on every surface). scripts/agent-coverage.test.mjs reads it and fails when
//   1. an action in the registry has no line in CAPABILITIES (or a line has no action)
//   2. an action misses a surface with no entry in NOT_BY_AGENTS or NOT_IN_CHAT that says why
//   3. an entry is no longer true (built now, or gone): the lists only shrink
//   4. a Meteor method the app defines outside the registry has no entry in OUTSIDE_THE_REGISTRY
// What it can't see: something a screen does with no call to the server (a file the browser draws, a gesture). Those are
// rows with no actionId in scripts/conversational-parity.table.mjs, written by hand.
//
// ADDING A CAPABILITY. One action in the registry gives exec, describe, REST, OpenAPI, the typed client, the CLI, the npm
// package and self-hosted servers together. Then, in the same commit:
//   - its line here, in CAPABILITIES. For 3D and "get it made", say:
//         solids: { guide: 'solids.md', actions: 'check export picture' },
//         make: { guide: 'make.md', actions: 'options check file prepare' },
//   - `heldTool: true` on the action and its tool's name in scripts/held-tools.mjs, while the directories review
//   - `words` on the action: what people call it (scripts/describe-words.test.mjs has the requests that wait for it)
//   - its Ask Slatebox intent or card, and its row in scripts/conversational-parity.table.mjs
//   - the guide page, naming the method; then node scripts/generate-agent-tools-doc.mjs
//   - two lists every method joins, and their tests say so: the ones with ddp (scripts/action-registry.test.mjs), and one
//     call of each (packages/slatebox-mcp/test/tools-against-app.integration.test.js)
// An entry in NOT_BY_AGENTS is refused for these areas (ALWAYS_FOR_AGENTS): they have no reason an agent can't.
// No test needs an edit for a new capability, only these lists. A method that is bound and still refuses every agent
// (personOnly, or words that say a token is refused) is not one agents have: it needs its entry in NOT_BY_AGENTS too.
//
// KINDS of reason:
//   gap       nothing stops it but that nobody built it. `since` is the day it was written here; `closes` says how.
//   consent   connecting, signing in or allowing: the person's press. `handOver` is the method that brings them to it.
//   outside   sends something outside Slatebox, or pays: the person's press. `handOver` prepares it.
//   decision  the person's own answer about what an agent did or may do, or a loss nothing brings back
//   secret    holds a key, a password or a token, or signs somebody in
//   settings  a settings or admin page of a server, a team or a school, off the slate
//   page      a page of its own, off the slate (the course player, the library, the start page)
//   step      a step of something chat starts, done on the card, board or page it opens. `of` is what chat starts.
//   agents    an agent's own work; a person has no such button
//   counts    says what happened; it does nothing for a person
//   covered   the browser's own way to do what a method already does. `by` is the method.
//   screen    how the page loads, draws or plays; nothing an agent would ask for

export const KINDS = Object.freeze(['gap', 'consent', 'outside', 'decision', 'secret', 'settings', 'page', 'step', 'agents', 'counts', 'covered', 'screen'])
const DAY = '2026-12-21'
const gap = (actions, why, closes, since = DAY) => ({ kind: 'gap', actions, why, closes, since })
const oldGap = (methods, why, closes, since = DAY) => ({ kind: 'gap', methods, why, closes, since })

/** The areas that are agents' from the first day: no NOT_BY_AGENTS entry is taken for them. */
export const ALWAYS_FOR_AGENTS = /^(?:solids|designs|pictures|make)\.|^slates\.addPicture$/

// Every action of the registry, by area. guide: the page in docs/ that explains the area and names a method of it.
export const CAPABILITIES = Object.freeze({
  slates: { guide: 'conversation.md', actions: `
      get live view create applyOperations issueInvite revokeInvite updateSettings copy exportMermaid saveToCanva importMermaid importDiagram checkMove undo
      redo list delete addMedia addPhoto addPicture attest notesTo takeNotes editablePowerPoint` },
  designs: { guide: 'designs-for-agents.md', actions: 'starters start resize check export' },
  solids: { guide: '3d-slates.md', actions: 'check export picture' },
  drawings: { guide: 'designs-for-agents.md', actions: 'create place list update remove recolor' },
  pictures: { guide: 'designs-for-agents.md', actions: 'search cutOut' },
  photoLinks: { guide: 'designs-for-agents.md', actions: 'start get stop place remove' },
  fonts: { guide: 'fonts.md', actions: 'list' },
  embeds: { guide: 'embeds.md', actions: 'get' },
  links: { guide: 'shared-links.md', actions: 'get share turnOff list copy' },
  invites: { guide: 'sharing-safety.md', actions: 'protect email approveEmail declineEmail pendingEmail' },
  exports: { guide: 'export.md', actions: 'slate presentation' },
  security: { guide: 'security-architecture.md', actions: 'get set draw' },
  apiTokens: { actions: 'list create revoke' },
  instance: { actions: 'describe' },
  account: { guide: 'zapier.md', actions: 'get' },
  accounts: { guide: 'sharing-safety.md', actions: 'turnedOff turnOn' },
  education: { actions: 'get verify request staffMode' },
  classroom: { guide: 'education/google-classroom.md', actions: 'status connect courses importClass post posts sendGrades disconnect' },
  exec: { actions: 'run get' },
  ai: { actions: `
      get update check control.get control.effective control.health audit.list control.reset providers.add providers.save providers.archive keys.list
      keys.add keys.test keys.activate keys.rotate keys.revoke keys.remove models.save models.remove models.discover models.test bindings.list bindings.set
      prompts.list prompts.get prompts.saveDraft prompts.render prompts.test prompts.publish prompts.rollback control.setGlobal agents.gallery.list
      agents.gallery.save agents.gallery.reorder` },
  oauthIntegrations: { actions: 'get set' },
  oauthClients: { actions: 'list remove' },
  presence: { actions: 'plan step' },
  components: { actions: 'list get' },
  versions: { guide: 'conversation.md', actions: 'list get restore putBack' },
  team: { guide: 'team-export.md', actions: 'export togetherCard fromSlate' },
  teamInvitations: { guide: 'sharing-safety.md', actions: 'list resend takeBack' },
  teamImports: { guide: 'team-export.md', actions: 'start list get confirm invite discard' },
  teamMove: { actions: 'start list get confirm invite join discard' },
  teamScim: { actions: 'get createToken revokeToken mapGroup setRecipient' },
  classes: { guide: 'classes.md', actions: 'list get create readPhoto addStudents removeStudent ending end rotateCode cards cardsPrinted cardsSafe setGroupWork copyForward' },
  rosters: { guide: 'classes.md', actions: 'status sync disconnect connectOneRoster importCsv setPolicy setCertificateMoves setSchoolBand students deleteStudent export' },
  shapes: { actions: 'generate list searchIcons apply' },
  presentations: { guide: 'export.md', actions: 'create createForSlate get setStyle getSound setSound soundPart library.getSound library.soundPart coach.keep notes.set setLift live.start live.move live.end live.get' },
  huddle: { actions: 'link' },
  trash: { guide: 'sharing-safety.md', actions: 'list restore purge purgeAll' },
  comments: { guide: 'zapier.md', actions: 'list add start resolve remove' },
  agentTasks: { guide: 'zapier.md', actions: 'list create update' },
  suggestions: { guide: 'integrations.md', actions: 'list decide' },
  agents: { actions: 'control' },
  media: { actions: 'lookup' },
  library: { guide: 'library.md', actions: `
      review.queue review.open review.refine review.update review.approve review.requestChanges review.reject review.unpublish review.feature fork branch
      saveDraft submit setAudience withdraw discard comment stats export mine list get` },
  packages: { guide: 'library-package.md', actions: 'catalog get import remote setSync' },
  smartComponents: { guide: 'knowledge-checks.md', actions: 'draft refine' },
  profile: { actions: 'facts.list facts.add facts.update facts.hide facts.remove facts.clear settings.get settings.set' },
  personal: { actions: 'ideas.list ideas.refresh ideas.dismiss ideas.build' },
  infographics: { guide: 'infographics-contract.md', actions: 'plan create get update themes hero export fonts sendToCanva facts.get facts.update relayout' },
  start: { actions: 'tiles.list tiles.rename tiles.remove tiles.build tiles.rebuild' },
  audit: { actions: 'list verify export scopes recordDownload' },
  sso: { actions: 'signOutUrl' },
  teamSso: { actions: 'get saveConnection removeConnection addDomain checkDomain removeDomain setPolicy tryConnection' },
  ltiPlatforms: { guide: 'lti.md', actions: 'get save remove makeLink names setPerson' },
  ltiClasses: { guide: 'lti.md', actions: 'list get sync' },
  ltiPicker: { actions: 'choices respond' },
  projects: { guide: 'projects.md', actions: `
      list get create update delete slates moveSlate organize.moveSlates items.add items.list view.set organize.propose organize.get organize.apply
      organize.undo access share` },
  attestations: { actions: 'list get content restoreSecurity' },
  feedback: { guide: 'feedback.md', actions: 'send' },
  growth: { actions: 'prompt' },
  votes: { guide: 'voting.md', actions: 'get start cast reveal clear summarize' },
  timer: { guide: 'voting.md', actions: 'set' },
  ideas: { guide: 'private-ideas.md', actions: 'get start add reveal clear cluster' },
  brand: { actions: 'get apply' },
  signoffs: { actions: 'request' },
  evidence: { guide: 'conversation.md', actions: 'request destinations connect disconnect targets send sent' },
  pendingCards: { actions: 'list resolve' },
  walkthroughs: { guide: 'walkthroughs.md', actions: 'start addAudio finish audio list get delete' },
  learn: { guide: 'courses.md', actions: `
      startAttempt answer submit attempts setKey getKey setCourse updatePath publishCourse progress markSeen mine enroll course courseStep respond checkCard checkPractice tally
      courseResults myEnrollments certificates getCertificate revokeCertificate setCertificateSharing certificateMoveStatus requestCertificateMove
      previewCertificateMove confirmCertificateMove assign unassign report build.propose build.list
      build.apply build.undo build.draftStep build.revise build.review build.slates exercise.start exercise.join exercise.get exercise.next exercise.reveal
      exercise.close exercise.idea exercise.vote publicCourses.today publicCourses.caps.get publicCourses.caps.set teamReport teamRules.get teamRules.set
      evidence.training evidence.exercise evidence.list evidence.controls evidence.send evidence.file evidence.schedules evidence.schedule` },
  courses: { guide: 'conversation.md', actions: `
      recall recallAnswer build.start resources.add fromSlate build.talk build.answer build.revise build.improve build.keep build.discard build.status
      build.preview build.component build.check build.slates build.try view publish setVisibility report rate feature mine unpublish catalog shelves export
      page myCourses` },
  trail: { guide: 'courses.md', actions: 'get setParent' },
  rooms: { guide: 'conversation.md', actions: `
      open get lock unlock rotateCode removeSeat end openActivity closeActivity results moderateQuestion showJoinCard ask asks removeAsk reveal people
      questions` },
  teamAgentPolicy: { guide: 'agent-policy.md', actions: 'get set' },
  recipes: { guide: 'recipes.md', actions: `
      draft catalog mine pickerOptions hooks.list hooks.add deliveries hooks.rotate hooks.test hooks.remove list create get update preview activate run
      setRepoSync checkRepoSync repoSyncStatus saveNow pause resume delete runs undoRun undoPlan notesOn syncedOn makeMine keepUpdating transfer copyTo grant revoke
      decideWrite admin.status pauseProject pauseMine team.get team.set clouds.connect clouds.disconnect admin.pauseAll admin.setEnabled install.start
      install.get install.set install.describe install.preview install.turnOn install.abandon github.installations` },
  architecture: { actions: 'drill' },
  connectors: { guide: 'integrations.md', actions: `
      githubApp.get githubApp.set githubApp.clear githubApp.manifest list gallery discover signIn signInStatus useKey connect disconnect call outsideActions
      approve decline setActing apps.list apps.set apps.slackManifest apps.clear` },
  live: { guide: 'live.md', actions: `
      status startLink usage open undo undoAll instruct optOut catchUp zoom.prepare zoom.state zoom.stop zoom.slates zoom.importReady zoom.meetings
      zoom.import zoom.signInCode zoom.forget zoom.pairings zoom.unpair me.get me.set team.get team.set admin.get admin.set transcript.get transcript.delete
      sessions.list actions.list actions.update actions.push history` },
  canva: { guide: 'canva.md', actions: 'status connect disconnect designs importDesign' },
  integrations: { guide: 'integrations.md', actions: 'list discover useKey connect review setRule setActing allowChanges disconnect invite applyRules slateSetting setSlateSetting connectLink connectables' },
  places: { guide: 'integrations.md', actions: 'list run saveTo pending settlePending hide suggested keepSuggested notNowSuggested restore resumeStart resumeTake addStep listLibrary result' },
  google: { guide: 'integrations.md', actions: 'status connect saveToDrive exportDoc lastDoc exportSlides exportEditableSlides importFile slateFiles attachFiles' },
  slack: { actions: 'status connect' },
  linear: { actions: 'status connect disconnect' },
  cards: { guide: 'synced-cards.md', actions: 'bind sync' },
  miro: { guide: 'conversation.md', actions: 'status connect disconnect boards importBoard' },
  microsoft: { actions: 'status connect disconnect browse importFile' },
  vanta: { actions: 'status connect disconnect send sent' },
})

// Areas with no page in docs/ that explains them. The reference pages (docs/agent-tools.md, docs/agent-tools-cloud.md) list
// their methods; nothing tells a person or an agent when to use them.
export const NO_GUIDE = Object.freeze({
  since: DAY,
  areas: 'instance education ai presence components shapes huddle media profile personal attestations brand signoffs architecture slack linear vanta',
})

// ─── Actions no outside agent can call (no exec, describe, typed client or CLI) ───────────────────────────────────────
export const NOT_BY_AGENTS = Object.freeze([
  // gaps: real, on main today
  gap('suggestions.list', 'What waits on a slate as a ghost, in one list. slates.get with include suggestions gives an agent the same per slate.', 'bind it, or say in describe to use slates.get'),
  gap('attestations.content', 'The exact bytes a signed-off version\'s hash is of. attestations.get says whether the chain checks out.', 'an HTTP route'),
  gap('learn.evidence.exercise learn.evidence.controls learn.evidence.schedules', 'Reads and drafts of training evidence made for the page alone.', 'HTTP routes; sending stays the person\'s'),
  gap('start.tiles.list start.tiles.rename start.tiles.remove start.tiles.build start.tiles.rebuild', 'The tiles a person\'s talks on the start page made.', 'HTTP routes, if people ask for them'),
  gap('microsoft.status microsoft.browse microsoft.importFile', 'Importing a file from SharePoint or OneDrive has no route, though Google Drive\'s does (google.importFile).', 'HTTP routes like google.*, before the import is turned on'),
  gap('places.listLibrary', 'Which recipes fit the tools a person connected.', 'an HTTP route'),
  gap('live.undo live.undoAll live.instruct live.catchUp live.zoom.slates live.zoom.state', 'Steering the agent that listens to a call, while it listens.', 'HTTP routes for a person\'s own session'),
  gap('evidence.targets evidence.sent vanta.sent', 'What a connected compliance tool offers and what was sent to it. evidence.destinations lists the tools.', 'HTTP routes: they are reads'),
  gap('rosters.students', 'A roster\'s students by name, for whoever oversees it.', 'a decision first: students\' names would reach an agent'),
  // bound, so exec and describe know them, and refused to every agent with a sentence that says whose step it is
  { kind: 'decision', handOver: 'courses.view', actions: 'learn.checkCard learn.checkPractice', why: 'A badge says a person passed the check themselves: looking again at what they missed, and the answers after a pass, are theirs.' },
  { kind: 'secret', actions: 'classes.rotateCode classes.cards classes.cardsPrinted classes.cardsSafe', why: 'A class\'s code and its students\' sign-in cards let a child in. The teacher presses for them (personOnly).' },
  { kind: 'decision', handOver: 'classes.list', actions: 'classes.ending classes.end', why: 'Ending a class deletes its students\' accounts and work after 30 days, and nothing brings them back. Its teacher types the class\'s name on the Classes page.' },
  { kind: 'decision', handOver: 'trash.list', actions: 'trash.purge trash.purgeAll', why: 'Deleting for good. An agent moves a slate to the trash and brings it back; the person empties it (personOnly).' },
  { kind: 'decision', handOver: 'rosters.status', actions: 'rosters.deleteStudent', why: 'Deleting a student\'s records for good is the school\'s press (personOnly).' },
  { kind: 'decision', actions: 'learn.certificateMoveStatus learn.requestCertificateMove learn.previewCertificateMove learn.confirmCertificateMove', why: 'A student moves their own certificates to an account of their own, confirmed from their own email: nobody and nothing does it for them.' },
  { kind: 'decision', handOver: 'rosters.status', actions: 'rosters.setCertificateMoves', why: 'Whether students may take their certificates along is the school\'s own word, in the roster settings.' },
  { kind: 'outside', handOver: 'places.saveTo', actions: 'google.saveToDrive google.exportDoc google.exportSlides google.exportEditableSlides', why: 'Writes into the person\'s Google Drive. The agent leaves the card with places.saveTo; the person presses Save.' },
  // the person's press
  { kind: 'consent', handOver: 'integrations.connectLink', actions: 'classroom.connect canva.connect connectors.signIn connectors.signInStatus integrations.connect integrations.useKey integrations.allowChanges google.connect slack.connect linear.connect miro.connect microsoft.connect vanta.connect evidence.connect places.resumeStart places.resumeTake', why: 'Signing in to another service, and saying what it may do, is the person\'s.' },
  { kind: 'consent', actions: 'canva.disconnect integrations.disconnect linear.disconnect miro.disconnect microsoft.disconnect vanta.disconnect evidence.disconnect', why: 'Ending a connection the person made. An agent can take an integration off a slate (connectors.disconnect).' },
  { kind: 'consent', handOver: 'live.startLink', actions: 'live.open live.optOut live.zoom.prepare live.zoom.stop live.zoom.signInCode live.zoom.forget live.transcript.delete live.me.get live.me.set', why: 'Listening to people starts, stops and is forgotten by a person in the call.' },
  { kind: 'consent', actions: 'walkthroughs.start walkthroughs.addAudio walkthroughs.finish walkthroughs.audio', why: 'A recording of the person\'s own voice.' },
  { kind: 'outside', handOver: 'places.saveTo', actions: 'slates.saveToCanva infographics.sendToCanva', why: 'Writes into the person\'s Canva. The agent leaves the card; the person presses Save.' },
  { kind: 'outside', handOver: 'evidence.request', actions: 'evidence.send vanta.send learn.evidence.send learn.evidence.schedule', why: 'Sends to an auditor\'s tool. The agent leaves the card; the person sends.' },
  { kind: 'decision', handOver: 'signoffs.request', actions: 'slates.attest attestations.restoreSecurity', why: 'A sign-off is the person\'s own word.' },
  { kind: 'decision', handOver: 'invites.email', actions: 'invites.approveEmail invites.declineEmail invites.pendingEmail', why: 'The person\'s answer to an invite an agent asked to send.' },
  { kind: 'decision', actions: 'agents.control connectors.setActing integrations.setActing integrations.setRule pendingCards.list pendingCards.resolve places.pending places.settlePending places.suggested places.keepSuggested places.notNowSuggested places.hide places.restore profile.settings.set teamMove.join', why: 'What agents may do, the cards they left, and what the person\'s own menus and profile hold.' },
  { kind: 'decision', handOver: 'recipes.draft', actions: 'recipes.install.start recipes.install.get recipes.install.set recipes.install.describe recipes.install.preview recipes.install.turnOn recipes.install.abandon', why: 'The set-up wizard\'s own state. An agent drafts, previews, creates and turns on a recipe with recipes.draft, preview, create and activate.' },
  // keys, tokens and servers
  { kind: 'secret', actions: 'apiTokens.list apiTokens.create apiTokens.revoke ai.keys.add ai.keys.activate ai.keys.rotate ai.keys.revoke ai.keys.remove teamScim.createToken teamScim.revokeToken recipes.clouds.connect recipes.clouds.disconnect rosters.connectOneRoster connectors.githubApp.set connectors.githubApp.clear connectors.githubApp.manifest connectors.apps.set connectors.apps.clear oauthIntegrations.get oauthIntegrations.set', why: 'A script must never mint, read or change a credential.' },
  { kind: 'settings', actions: 'ai.providers.archive ai.models.remove ai.prompts.publish ai.prompts.rollback ai.control.setGlobal ai.agents.gallery.save ai.agents.gallery.reorder oauthClients.list oauthClients.remove teamScim.get teamScim.mapGroup teamScim.setRecipient teamSso.get teamSso.saveConnection teamSso.removeConnection teamSso.addDomain teamSso.checkDomain teamSso.removeDomain teamSso.setPolicy teamSso.tryConnection sso.signOutUrl ltiPlatforms.save ltiPlatforms.remove ltiPlatforms.makeLink ltiPlatforms.names ltiPlatforms.setPerson recipes.admin.status recipes.admin.pauseAll recipes.admin.setEnabled recipes.team.set live.team.get live.team.set live.admin.get live.admin.set', why: 'An administrator\'s decision over everyone on a server or a team.' },
  { kind: 'settings', actions: 'audit.list audit.verify audit.export audit.scopes', why: 'The whole team\'s activity: an audit:read token reads it over REST, never a script that hands it to a model.' },
  { kind: 'settings', actions: 'teamMove.start teamMove.list teamMove.get teamMove.confirm teamMove.invite teamMove.discard', why: 'Moving a whole team needs its archive\'s bytes: npx slatebox migrate, or REST.' },
  { kind: 'page', actions: 'links.copy', why: 'Make a copy, for somebody who opened a link: their own press on the link\'s page.' },
  { kind: 'page', actions: 'ltiPicker.choices ltiPicker.respond', why: 'The picker a school\'s LMS opens inside its own page.' },
  // no person has a button for these, or an agent has another
  { kind: 'agents', actions: 'exec.run exec.get', why: 'A script does not start or read scripts. The exec tool, REST and the CLI run them.' },
  { kind: 'covered', by: 'slates.list', actions: 'slates.notesTo', why: 'The slates a name may mean, for the card in chat. An agent finds them with slates.list.' },
  { kind: 'covered', by: 'presentations.create', actions: 'presentations.createForSlate', why: 'The same presentation, by the route the Zapier and Make apps call.' },
  { kind: 'covered', by: 'infographics.export', actions: 'slates.editablePowerPoint', why: 'Editable notes in the Export window. An agent\'s export_infographic makes the same file of any slate it can read.' },
  { kind: 'covered', by: 'versions.restore', actions: 'versions.putBack', why: 'The Versions panel\'s own Restore, a signed-off version too.' },
  { kind: 'covered', by: 'comments.add', actions: 'comments.start', why: 'A comment on a new bubble, from "Comment" in "+". An agent comments on a note, one it adds first if need be.' },
  { kind: 'covered', by: 'recipes.undoRun', actions: 'recipes.undoPlan', why: 'What the window before Undo this run says goes back and stays. An agent\'s undoRun shows its person the same first (its peek).' },
  { kind: 'counts', actions: 'audit.recordDownload growth.prompt', why: 'The page\'s own note of a click.' },
  { kind: 'screen', actions: 'infographics.fonts team.togetherCard', why: 'What the page needs to draw (font files), and whether a card shows.' },
  { kind: 'screen', actions: 'presentations.soundPart presentations.library.soundPart', why: 'The sound itself, part by part, for the page that plays it. presentations.getSound, setSound and presentations.library.getSound are an agent\'s.' },
])

// ─── Actions Ask Slatebox has no words or card for ────────────────────────────────────────────────────────────────────
// The rule since 2026-12-04 is the slate's: what its menus do, chat does. So a settings page is a reason; a slate's own
// feature is a gap.
export const NOT_IN_CHAT = Object.freeze([
  gap('slates.create', 'Chat edits the slate it is on and copies it; it does not start another. The start page does.', 'an intent, "start a new slate about ..."'),
  gap('slates.list slates.view', 'Chat can\'t find or show the person\'s other slates.', 'an intent, "find my slate about ..."'),
  gap('slates.addMedia media.lookup', 'A video is pasted on the canvas, never asked for.', 'an intent for a pasted address'),
  gap('shapes.generate shapes.list shapes.searchIcons shapes.apply', 'The Custom shape row waits for its intent (conversational-parity.table.mjs).', 'unit u5-facilitation'),
  gap('presentations.setStyle presentations.notes.set', 'Speaker notes and a deck\'s look are changed in presenter view and the Present menu.', 'intents on the present card'),
  gap('infographics.export', 'Export says PDF, PNG, PowerPoint of the slate; not an infographic\'s editable file.', 'the download card\'s format list'),
  gap('security.get security.set security.draw', 'What a threat model says of a note or a line, and the threat model and CRA templates, are in the Security panel.', 'an intent'),
  gap('trail.get trail.setParent', 'Where a slate sits under another.', 'an intent'),
  gap('architecture.drill', 'Opening a part of the architecture one level deeper is a press on the part.', 'an intent that names the part'),
  gap('account.get', '"How many agent requests do I have left?" gets no card.', 'an intent'),
  gap('walkthroughs.start walkthroughs.addAudio walkthroughs.finish walkthroughs.audio walkthroughs.list walkthroughs.get walkthroughs.delete', 'The Record a walkthrough row waits for its intent.', 'unit u4-share-present-live'),
  gap('projects.create projects.get projects.update projects.delete projects.slates projects.organize.moveSlates projects.organize.propose projects.organize.get projects.organize.apply projects.organize.undo projects.items.add projects.items.list projects.view.set projects.access projects.share', 'Chat moves a slate to a project and lists projects; it does not make, open, share or tidy one.', 'the Create a project row (u5), then the project page\'s own'),
  gap('agents.control', 'The Pause agents row waits for its intent.', 'unit u5-facilitation'),
  gap('recipes.resume recipes.runs recipes.undoRun recipes.delete', 'Chat pauses and runs a recipe; turning it back on, its history and undoing a run are on its page.', 'intents beside recipe.pause'),
  gap('classroom.status classroom.courses classroom.importClass classroom.post classroom.posts classroom.sendGrades classroom.disconnect', 'Google Classroom is on the course and class pages (developer preview until Google\'s release).', 'intents once customers may use it'),
  // steps of something chat starts
  { kind: 'step', of: 'votes.start', actions: 'votes.get votes.cast votes.clear', why: 'On the voting bar the vote opens.' },
  { kind: 'step', of: 'ideas.start', actions: 'ideas.get ideas.add ideas.clear', why: 'On the private round\'s bar: what a person writes is theirs, and Clear round is a press.' },
  { kind: 'step', of: 'rooms.open', actions: 'rooms.get rooms.removeSeat rooms.closeActivity rooms.moderateQuestion rooms.asks rooms.removeAsk rooms.people rooms.questions', why: 'In the room\'s own controls, on the card and in presenter view.' },
  { kind: 'step', of: 'presentations.setSound', actions: 'presentations.soundPart presentations.library.soundPart', why: 'The player reads the music by it.' },
  { kind: 'step', of: 'presentations.create', actions: 'presentations.get presentations.createForSlate presentations.live.get', why: 'Read by the present card and the player.' },
  { kind: 'step', of: 'photoLinks.start', actions: 'photoLinks.get photoLinks.stop photoLinks.place photoLinks.remove', why: 'On the photos card: whose photos wait, which go on the slate, and stopping the link.' },
  { kind: 'step', of: 'comments.add', actions: 'comments.start', why: 'Pressed at a place on the slate: chat comments on a note.' },
  { kind: 'step', of: 'versions.list', actions: 'versions.get versions.putBack attestations.get attestations.content attestations.restoreSecurity', why: 'In the versions picker, on the version chosen.' },
  { kind: 'step', of: 'trash.restore', actions: 'trash.purge trash.purgeAll', why: 'Deleting for good is a press on the Trash page (person only).' },
  { kind: 'step', of: 'library.fork', actions: 'presentations.library.getSound', why: 'What an item plays where it stands in the library; a copy has it, and chat changes it there.' },
  { kind: 'step', of: 'library.fork', actions: 'library.list library.get components.list components.get', why: 'The catalog chat answers "add a retro" from.' },
  { kind: 'step', of: 'smartComponents.draft', actions: 'smartComponents.refine', why: 'The next message to the same builder.' },
  { kind: 'step', of: 'infographics.create', actions: 'infographics.plan infographics.get infographics.update infographics.themes infographics.hero infographics.fonts infographics.sendToCanva', why: 'On the infographic card and its panel.' },
  { kind: 'step', of: 'agentTasks.create', actions: 'agentTasks.list agentTasks.update suggestions.list suggestions.decide', why: 'The task panel, and Keep or Discard on what the agent drew.' },
  { kind: 'step', of: 'team.fromSlate', actions: 'team.togetherCard', why: 'Whether the card shows.' },
  { kind: 'step', of: 'courses.build.start', actions: 'courses.build.talk courses.build.answer courses.build.revise courses.build.improve courses.build.keep courses.build.discard courses.build.status courses.build.preview courses.build.component courses.build.check courses.build.slates courses.build.try courses.publish courses.view', why: 'The course card\'s own conversation; publishing is the person\'s press.' },
  { kind: 'step', of: 'live.open', actions: 'live.status live.startLink live.usage live.undo live.undoAll live.instruct live.optOut live.catchUp live.zoom.state live.zoom.stop live.zoom.slates live.zoom.importReady live.zoom.meetings live.zoom.signInCode live.zoom.forget live.zoom.pairings live.zoom.unpair live.transcript.get live.transcript.delete live.sessions.list live.actions.list live.actions.update live.actions.push live.history', why: 'The Live panel chat opens, and Zoom\'s own.' },
  { kind: 'step', of: 'evidence.send', actions: 'evidence.request evidence.disconnect evidence.targets evidence.sent vanta.status vanta.disconnect vanta.send vanta.sent signoffs.request learn.evidence.file', why: 'On the send card, and what an agent asks its person for.' },
  { kind: 'step', of: 'integrations.connectLink', actions: 'integrations.review integrations.useKey integrations.setRule integrations.setActing integrations.allowChanges integrations.applyRules integrations.slateSetting integrations.setSlateSetting connectors.gallery connectors.signInStatus connectors.useKey connectors.outsideActions connectors.approve connectors.decline connectors.setActing teamAgentPolicy.get canva.status google.status slack.status miro.status microsoft.status', why: 'On the integration\'s card and page once it is connected.' },
  { kind: 'step', of: 'integrations.disconnect', actions: 'canva.disconnect linear.disconnect miro.disconnect microsoft.disconnect', why: 'What the confirm card runs for that tool.' },
  { kind: 'step', of: 'canva.importDesign', actions: 'canva.designs', why: 'The picker\'s list.' },
  { kind: 'step', of: 'miro.importBoard', actions: 'miro.boards', why: 'The picker\'s list.' },
  { kind: 'step', of: 'microsoft.importFile', actions: 'microsoft.browse', why: 'The picker\'s list.' },
  { kind: 'step', of: 'google.importFile', actions: 'google.lastDoc google.slateFiles google.attachFiles', why: 'On the Google card.' },
  { kind: 'step', of: 'places.run', actions: 'places.list places.addStep places.pending places.settlePending places.hide places.restore places.suggested places.keepSuggested places.notNowSuggested places.resumeStart places.resumeTake places.listLibrary', why: 'The menus\' own rows and the card a save waits on.' },
  { kind: 'step', of: 'recipes.draft', actions: 'recipes.catalog recipes.pickerOptions recipes.get recipes.undoPlan recipes.update recipes.preview recipes.activate recipes.hooks.list recipes.hooks.add recipes.hooks.rotate recipes.hooks.test recipes.hooks.remove recipes.deliveries recipes.makeMine recipes.keepUpdating recipes.transfer recipes.copyTo recipes.grant recipes.revoke recipes.decideWrite recipes.pauseProject recipes.github.installations recipes.install.start recipes.install.get recipes.install.set recipes.install.describe recipes.install.preview recipes.install.turnOn recipes.install.abandon', why: 'In the set-up wizard and the recipe\'s page, which chat opens.' },
  { kind: 'step', of: 'classes.list', actions: 'classes.get classes.create classes.readPhoto classes.addStudents classes.removeStudent classes.ending classes.end classes.rotateCode classes.cards classes.cardsPrinted classes.cardsSafe classes.setGroupWork classes.copyForward', why: 'On the Classes page chat opens.' },
  // pages of their own
  { kind: 'page', actions: 'learn.startAttempt learn.answer learn.submit learn.attempts learn.setKey learn.getKey learn.setCourse learn.updatePath learn.publishCourse learn.progress learn.markSeen learn.mine learn.enroll learn.course learn.courseStep learn.respond learn.checkCard learn.checkPractice learn.tally learn.courseResults learn.myEnrollments learn.certificates learn.getCertificate learn.revokeCertificate learn.setCertificateSharing learn.certificateMoveStatus learn.requestCertificateMove learn.previewCertificateMove learn.confirmCertificateMove learn.assign learn.unassign learn.report learn.build.propose learn.build.list learn.build.apply learn.build.undo learn.build.draftStep learn.build.revise learn.build.review learn.build.slates learn.exercise.start learn.exercise.join learn.exercise.get learn.exercise.next learn.exercise.reveal learn.exercise.close learn.exercise.idea learn.exercise.vote learn.teamReport learn.evidence.exercise learn.evidence.schedules learn.evidence.schedule', why: 'The course player, a project\'s Course tab and the training reports.' },
  { kind: 'page', actions: 'links.copy', why: 'On the page a shared link opens, for whoever opened it.' },
  { kind: 'page', actions: 'courses.recall courses.recallAnswer courses.setVisibility courses.report courses.rate courses.feature courses.unpublish courses.catalog courses.shelves courses.export courses.page', why: 'The public course pages and their review.' },
  { kind: 'page', actions: 'library.review.queue library.review.open library.review.refine library.review.update library.review.approve library.review.requestChanges library.review.reject library.review.unpublish library.review.feature library.branch library.saveDraft library.setAudience library.withdraw library.discard library.comment library.stats library.export library.mine packages.catalog packages.get packages.import packages.remote packages.setSync', why: 'The library, My library and its review queue.' },
  { kind: 'page', actions: 'start.tiles.list start.tiles.rename start.tiles.remove start.tiles.build start.tiles.rebuild personal.ideas.list personal.ideas.refresh personal.ideas.dismiss personal.ideas.build', why: 'The start page and My slates.' },
  // settings, credentials and agents' own
  { kind: 'settings', actions: 'ai.get ai.update ai.check ai.control.get ai.control.effective ai.control.health ai.audit.list ai.control.reset ai.providers.add ai.providers.save ai.providers.archive ai.keys.list ai.keys.add ai.keys.test ai.keys.activate ai.keys.rotate ai.keys.revoke ai.keys.remove ai.models.save ai.models.remove ai.models.discover ai.models.test ai.bindings.list ai.bindings.set ai.prompts.list ai.prompts.get ai.prompts.saveDraft ai.prompts.render ai.prompts.test ai.prompts.publish ai.prompts.rollback ai.control.setGlobal ai.agents.gallery.list ai.agents.gallery.save ai.agents.gallery.reorder', why: 'Admin > AI control.' },
  { kind: 'settings', actions: 'apiTokens.list apiTokens.create apiTokens.revoke oauthIntegrations.get oauthIntegrations.set oauthClients.list oauthClients.remove teamScim.get teamScim.createToken teamScim.revokeToken teamScim.mapGroup teamScim.setRecipient sso.signOutUrl teamSso.get teamSso.saveConnection teamSso.removeConnection teamSso.addDomain teamSso.checkDomain teamSso.removeDomain teamSso.setPolicy teamSso.tryConnection teamAgentPolicy.set audit.list audit.verify audit.export audit.scopes', why: 'Sign-in, tokens, policy and the activity log, in Profile and Team settings.' },
  { kind: 'settings', actions: 'team.export teamImports.start teamImports.list teamImports.get teamImports.confirm teamImports.invite teamImports.discard teamMove.start teamMove.list teamMove.get teamMove.confirm teamMove.invite teamMove.join teamMove.discard', why: 'Taking a team in or out of a server, in Team settings and Admin.' },
  { kind: 'settings', actions: 'rosters.status rosters.sync rosters.disconnect rosters.connectOneRoster rosters.importCsv rosters.setPolicy rosters.setCertificateMoves rosters.setSchoolBand rosters.students rosters.deleteStudent rosters.export ltiPlatforms.get ltiPlatforms.save ltiPlatforms.remove ltiPlatforms.makeLink ltiPlatforms.names ltiPlatforms.setPerson ltiClasses.list ltiClasses.get ltiClasses.sync ltiPicker.choices ltiPicker.respond education.get education.request education.staffMode', why: 'A school\'s own set-up.' },
  { kind: 'settings', actions: 'profile.facts.list profile.facts.add profile.facts.update profile.facts.hide profile.facts.remove profile.facts.clear profile.settings.get profile.settings.set live.me.get live.me.set', why: 'Profile: what Slatebox knows about the person.' },
  { kind: 'settings', actions: 'accounts.turnedOff accounts.turnOn', why: 'A self-hosted server\'s people, in Admin.' },
  { kind: 'settings', actions: 'teamInvitations.list teamInvitations.resend teamInvitations.takeBack', why: 'Whom a team invited, on the Team page.' },
  { kind: 'settings', actions: 'recipes.admin.status recipes.admin.pauseAll recipes.admin.setEnabled recipes.team.get recipes.team.set recipes.clouds.connect recipes.clouds.disconnect live.team.get live.team.set live.admin.get live.admin.set learn.teamRules.get learn.teamRules.set learn.publicCourses.today learn.publicCourses.caps.get learn.publicCourses.caps.set connectors.githubApp.get connectors.githubApp.set connectors.githubApp.clear connectors.githubApp.manifest connectors.apps.list connectors.apps.set connectors.apps.slackManifest connectors.apps.clear', why: 'A team\'s and a server\'s switches.' },
  { kind: 'agents', actions: 'designs.starters designs.resize designs.export', why: 'How an outside agent makes a design. A person says what they want made and the page makes it, and Download is on the page\'s own bar.' },
  { kind: 'agents', actions: 'solids.check solids.export solids.picture', why: 'How an outside agent checks a slate in 3D, looks at it and gets its files. A person presses 3D on the slate, sees it turn and gets the files there.' },
  { kind: 'agents', actions: 'places.result', why: 'How an outside agent hears what became of a save it asked for. The person sees it on the card they pressed.' },
  { kind: 'agents', actions: 'exec.run exec.get instance.describe presence.plan presence.step slates.checkMove slates.live', why: 'How an agent looks before it acts and shows what it is doing; the page has its own.' },
  { kind: 'counts', actions: 'audit.recordDownload growth.prompt', why: 'The page\'s own note of a click.' },
])

// ─── Meteor methods outside the registry: the older ones a screen calls directly ──────────────────────────────────────
// No agent surface comes from them. scripts/meteor-methods.mjs reads their names from the source. A new capability is an
// action, not one of these (defineAction gives both); a new name here needs its reason.
export const OUTSIDE_THE_REGISTRY = Object.freeze([
  // gaps: a person can, no agent can
  oldGap('stabilityai.generate', 'Drawing a picture from words, for a note or a background.', 'an action, metered as the page is'),
  oldGap('slateAccess.configureLink slateAccess.get slateAccess.recipients', 'Making a slate private, unlisted or public, and seeing who has access. slates.issueInvite turns on an unlisted link and slates.revokeInvite turns it off; nothing makes a slate public or lists its people, so an agent gives its person the slate\'s link for the Share dialog (describe says so: ACCESS_NEXT in describe-find.mjs, which goes when this closes).', 'a held slates.sharing (read) and slates.setVisibility under slates:share; public asks its person first'),
  oldGap('slateAccess.configureMember slateAccess.setCopy workshops.setMember', 'Changing what one person may do on a slate, and whether readers may copy it. slates.issueInvite and invites.email only add people, and slates.revokeInvite leaves everyone added by name (ACCESS_NEXT says so too).', 'two held actions under slates:share'),
  oldGap('presentations.publish presentations.unpublish presentations.update presentations.analyze', 'Publishing a presentation at its own address from the Present page. An agent makes decks and shares the slate.', 'a held presentations.publish'),
  oldGap('organizationSettings.save organizationSettings.deletePreset', 'Changing the team\'s brand kit. An agent reads it and puts it on a slate.', 'brand.set, for a team\'s admins'),
  oldGap('users.invite users.resendEnrollment users.changeRoles organizations.removeMember organizations.removalPreview organizations.isMember joinRequests.list joinRequests.decide joinRequests.setOpen', 'Who is in the team. An agent invites to a slate, not to a team.', 'a decision first: a team\'s members are its admins\''),
  oldGap('shapes.save shapes.update shapes.remove', 'Naming, changing and removing a saved custom shape. An agent draws, lists and uses them.', 'actions beside shapes.generate'),
  oldGap('iconPacks.get iconPacks.update iconPacks.removeIcon iconPacks.delete', 'A team\'s own icon packs.', 'actions beside shapes.*'),
  oldGap('repoMap.copy', 'Copying the public map of a repository to a slate.', 'an action, or a repo input on slates.create'),
  oldGap('messages.markAllRead messages.priority.send messages.priority.sent messages.sendPriority', 'The message center.', 'actions, if people ask for them'),
  // the person's own
  { kind: 'secret', methods: 'auth.isAuthenticated users.verificationMailAvailable users.sendVerification users.createAnonymous users.createGuestFromLink users.handOverGuest users.allowedInPrivateBeta users.identify users.resetPassword users.generateSpecialUseLoginToken users.attemptLoginWithLink users.extractUserAndOrgNamesByResetToken users.changeEmail users.delete pro.setPassword classes.lookupCode classes.lookupCard classes.signInOptions slateAccess.linkGate slateAccess.unlockLink', why: 'Signing in, passwords and closing an account.' },
  { kind: 'secret', methods: 'confirmAddress.look confirmAddress.confirm confirmAddress.passkeyOptions confirmAddress.startProvider confirmAddress.setPassword confirmAddress.resendChange confirmAddress.cancelChange confirmAddress.closeNotice passkeys.available passkeys.loginOptions passkeys.registerOptions passkeys.register passkeys.claimOptions passkeys.claim passkeys.list passkeys.rename passkeys.remove passkeys.confirmOptions signInMethods.list signInMethods.start signInMethods.finish signInMethods.merge signInMethods.disconnect signInMethods.confirm probe.signInMethods devices.list devices.revoke devices.signOutAll keys.list keys.save keys.remove', why: 'Passkeys, linked accounts, devices and the person\'s own model keys.' },
  { kind: 'decision', methods: 'slateReports.report slateReports.blocked slateReports.unblock', why: 'Saying that somebody\'s slate is harmful, and whom a person blocks: their own word, with their name behind it. An agent\'s reports would close slates nobody complained about.' },
  { kind: 'decision', methods: 'slateReports.list slateReports.open slateReports.decide slateReports.forTeacher slateReports.teacherDecide', why: 'Whether a reported slate stays: a server administrator or the class\'s teacher reads it and decides. It may hold what no agent should be given.' },
  { kind: 'screen', methods: 'slateReports.may slateReports.closed slateReports.waiting', why: 'Whether Report shows for this person, what a closed slate\'s page says, and whether the administrators\' tab shows.' },
  { kind: 'decision', methods: 'rosters.confirmRemoval rosters.missingDistricts rosters.confirmDistricts rosters.confirmGone rosters.putBack rosters.unattended', why: 'Whether the people a school\'s list dropped may be taken out or deleted: whoever oversees the roster, or the server\'s administrator, answers on the page, never an agent.' },
  { kind: 'decision', methods: 'classes.sameStudent classes.sameAfterAll rosters.confirmRenamed rosters.sameAfterAll rosters.sameStaff', why: 'Whether a student, a teacher or an admin whose school ID came with another name is the same person: a student\'s teacher, or whoever oversees the roster, answers on the Classes page, never an agent.' },
  { kind: 'decision', methods: 'presentations.stillShown presentations.publishAgain presentations.updateLinks', why: 'A board hides its answers again, and what was published or shared before still shows them: whoever may edit the slate is asked on the canvas, and says whether it goes out again without them.' },
  { kind: 'consent', methods: 'oauth.describe oauth.needsAccess oauth.updateAccess oauth.decide oauth.deviceDescribe oauth.deviceDecide oauth.deviceOutcome joinRequests.request teams.mine teams.switch teams.invitation teams.accept teams.decline teams.leave', why: 'Letting an agent in, and which team the person is in.' },
  { kind: 'secret', methods: 'movedResults.byLink movedResults.removeByLink', why: 'The link in an invitation: whoever holds it reads the quiz scores that wait for that person, before they have an account.' },
  { kind: 'decision', methods: 'movedResults.remove', why: 'Deleting a quiz score that came from another server: nothing brings it back.' },
  { kind: 'page', methods: 'movedResults.mine', why: 'The quiz scores a person brought from another server, on their own profile: shown to nobody else.' },
  { kind: 'consent', methods: 'tips.interests', why: 'What the person says they do and want, for the tips they get: their own answer.' },
  { kind: 'consent', methods: 'tips.preference', why: 'Whether the person gets tips by email: their own yes or no.' },
  { kind: 'consent', handOver: 'huddle.link', methods: 'daily.join daily.leave daily.useVideo voice.open voice.status', why: 'The person\'s camera and microphone.' },
  { kind: 'outside', handOver: 'account.get', methods: 'pro.checkout pro.preview pro.switchInterval pro.renewal pro.cardSession pro.cardConfirm pro.actionSecret pro.invoices pro.confirm pro.portal pro.sheetClosed pro.nudge pro.nudgeOff pro.refresh business.prices business.offer business.checkout business.confirm business.renewal business.portal wallet.quote wallet.createTopUp wallet.confirmTopUp wallet.refund wallet.charges meter.proOffer selfhost.upgradePrices selfhost.upgradeCheckout selfhost.upgradeConfirm', why: 'Paying. An agent reads the plan and what is left, and gives the person the link.' },
  { kind: 'settings', methods: 'pictureSearch.get pictureSearch.set', why: 'Whether a team has the picture and icon search: its owner\'s and admins\' switch in Manage team.' },
  { kind: 'settings', methods: 'organizations.create organizations.getCancellationImplications organizations.get organizations.delete organizations.deleteTeam users.update users.nameKeptBy users.setCreditName madeWith.status madeWith.setHidden', why: 'The person\'s profile, and making or closing a team.' },
  { kind: 'settings', methods: 'admin.status admin.dashboard admin.unlinked.list admin.unlinked.cancel admin.unlinked.resolve admin.shareOfVoice admin.shareOfVoice.questions admin.shareOfVoice.run admin.growth admin.installs admin.installPings admin.installRegistrations admin.installHostnames admin.removeInstallRegistration admin.libraryDemand admin.orphanPhotos accountReview.list accountReview.decide accountReview.keepAll education.admin.queue education.admin.decide education.admin.search education.admin.grant education.admin.revoke education.admin.domains education.admin.setDomain feedback.admin.list feedback.admin.get feedback.admin.counts feedback.admin.digest feedback.admin.setStatus feedback.admin.setTags feedback.admin.reply feedback.admin.remove feedback.admin.shot feedback.settings.get feedback.settings.set meter.adminSummary meter.agentAllowanceAdmin meter.setAgentAllowance meter.staffAdmin meter.setStaff meter.setFreeStopped meter.setBudget repoMap.admin.list repoMap.admin.block users.isMasterUser users.search users.removeUnconfirmedAddress', why: 'Admin pages.' },
  { kind: 'settings', methods: 'cloudConnect.status cloudConnect.start cloudConnect.follow cloudConnect.cancel cloudConnect.disconnect cloudConnect.remote cloudConnect.setServices cloudConnect.setVendorSource cloudConnect.bindRelay enterprise.status iconCredits.set phones.status phones.set phones.revoke phones.signOutAll registration.status registration.forget rooms.adminSettings rooms.setGuests selfhost.status selfhost.startMove selfhost.resumeMove selfhost.confirmMove selfhost.cancel selfhost.follow selfhost.movedBanner selfhost.leftSlates selfhost.findSlates selfhost.sendSlates selfhost.closeLeftNotice signInProviders.list signInProviders.set signInProviders.clear telemetry.status telemetry.set updates.status updates.checkNow updates.setPolicy updates.adoptTimeZone updates.approve updates.applyNow updates.retry updates.cancel updates.rollback', why: 'Running a server: updates, sign-in providers, phones and the link to Slatebox Cloud.' },
  { kind: 'settings', methods: 'teamAddresses.admin.list teamAddresses.admin.why teamAddresses.admin.suspend teamAddresses.admin.unsuspend teamAddresses.admin.release teamAddresses.admin.pause teamAddresses.admin.blocklist teamAddresses.admin.blockAdd teamAddresses.admin.blockRemove teamAddresses.admin.audit connectHub.servers connectHub.suspend connectHub.resume connectHub.remove connectHub.setLimits connectHub.setTeamCeiling', why: 'Slatebox Cloud\'s own administration.' },
  { kind: 'settings', methods: 'admin.mail.list admin.mail.detail admin.mail.settings admin.mail.preview admin.mail.configure admin.mail.library admin.mail.heldArt admin.mail.priority', why: 'What the server sent by email, the tips it holds, and whether they go out: its own administration.' },
  // the browser's way to what a method does
  { kind: 'covered', by: 'slates.get', methods: 'slates.open slates.canKeepNativeEdit collaborators.init collaborators.refresh', why: 'Opening a slate.' },
  { kind: 'covered', by: 'slates.applyOperations', methods: 'agentBoardMoves.undo', why: 'A person\'s Undo of an agent\'s change to the cards on a board; the agent takes back its own with undo_workshop_edit.' },
  { kind: 'covered', by: 'slates.applyOperations', methods: 'slates.update creativeSlates.save creativeSlates.reshape creativeSlates.play nativeCanvas.preview nativeCanvas.keep nativeCanvas.land nativeCanvas.takeBack canvasConversation.preview canvasConversation.shown canvasConversation.discard canvasConversation.keep canvasConversation.land canvasConversation.leave asks.leave canvasConversation.unrevise canvasConversation.bring nativeCanvas.unrevise nativeCanvas.bring chatActions.run openai.welcome openai.operationCompleted openai.routeSlateMessage openai.chat openai.deleteAIContent openai.fetchOriginalPrompt workshops.account workshops.mapChat workshops.laneChat workshops.draft workshops.saveCanvas workshops.recent workshops.restore workshops.openRoom workshops.move workshops.undoReleaseMove', why: 'Saving an edit, a board move or what the chat drew.' },
  { kind: 'covered', by: 'slates.applyOperations', methods: 'boards.mayDelete boards.delete boards.putBack', why: 'Deleting a board, whether this person may, and their Undo. An agent sends a delete_board plan, which waits for a person to keep it.' },
  { kind: 'covered', by: 'slates.applyOperations', methods: 'boardSource.examples', why: 'Clearing the cards the agent wrote as examples. An agent takes a board\'s cards away by name.' },
  { kind: 'covered', by: 'slates.create', methods: 'slates.generateShareId creativeSlates.create creativeSlates.createGuest firstSlate.create firstSlate.open educatorStart.create drawLink.keep start.interview.turn start.talk.build', why: 'Starting a slate.' },
  { kind: 'covered', by: 'slates.list', methods: 'slates.kinds', why: 'The tags over My slates, Team slates and a project\'s slates, with how many slates each has. An agent lists the slates of a kind (kinds and notKinds); it is not told how many there are of each.' },
  { kind: 'covered', by: 'slates.delete', methods: 'slates.remove', why: 'Moving a slate to the trash.' },
  { kind: 'screen', methods: 'chatFiles.remove', why: 'Taking back a file attached to a message in Ask Slatebox before it is sent. An agent reads its own files and sends what is in them.' },
  { kind: 'covered', by: 'slates.importDiagram', methods: 'excalidraw.fetchShare', why: 'Reading an Excalidraw link; an agent sends the file.' },
  { kind: 'covered', by: 'comments.add', methods: 'comments.saveOwn', why: 'Changing the words of one\'s own comment. An agent takes its comment away (comments.remove) and writes it again.' },
  { kind: 'covered', by: 'embeds.get', methods: 'slates.getEmbedCode', why: 'The embed code.' },
  { kind: 'covered', by: 'versions.list', methods: 'slates.getSnapshots', why: 'The versions a slate has.' },
  { kind: 'covered', by: 'presentations.live.start', methods: 'creativeSlates.startPresentation creativeSlates.movePresentation creativeSlates.endPresentation', why: 'Presenting live.' },
  { kind: 'covered', by: 'presentations.get', methods: 'presentations.forPlayer presentations.load presentations.stepSlate', why: 'Reading a deck to play it.' },
  { kind: 'covered', by: 'pictures.search', methods: 'images.search images.searchReady', why: 'Finding a picture. An agent gets the free ones, from museums; the web search is the page\'s.' },
  { kind: 'covered', by: 'slates.addPicture', methods: 'images.use', why: 'Copying a found picture into the server\'s files, before the page puts it in a note.' },
  { kind: 'covered', by: 'designs.start', methods: 'canvasConversation.designProgress canvasConversation.designStop canvasConversation.making canvasConversation.designPick canvasConversation.designMore canvasConversation.designSize canvasConversation.teamKit canvasConversation.teamLogo', why: 'Watching the agent\'s own designs being made, stopping, choosing one, asking for others and for the same one in another size. An outside agent starts from a ready design and changes it with slates.applyOperations.' },
  { kind: 'covered', by: 'drawings.create', methods: 'shapes.draw designDrawings.run designDrawings.keep canvasConversation.redraw canvasConversation.pickDrawing designSwap.ours designSwap.start designSwap.progress designSwap.stop', why: 'The page\'s own way to describe a drawing, ask for another and choose one.' },
  { kind: 'covered', by: 'shapes.searchIcons', methods: 'nounProject.get iconCredits.get', why: 'Finding an icon, and its credit.' },
  { kind: 'covered', by: 'brand.get', methods: 'organizationSettings.get organizationSettings.getByQuery organizationSettings.getAll', why: 'Reading the team\'s style.' },
  { kind: 'covered', by: 'smartComponents.draft', methods: 'boardSource.read boardSource.make', why: 'A board of the person\'s own items from a tool they connected: an agent\'s draft about one is filled the same way.' },
  { kind: 'covered', by: 'recipes.draft', methods: 'nativeCanvas.recipe', why: 'Chat\'s way to a recipe.' },
  { kind: 'covered', by: 'projects.access', methods: 'projects.openLinks', why: 'Whether the link of a class project that came to its owner without the class is open; projects.share turns it off.' },
  { kind: 'covered', by: 'projects.get', methods: 'projects.openLink', why: 'Opening a project by its link.' },
  { kind: 'covered', by: 'links.share', methods: 'sharedLinks.setPictures', why: 'The pictures the page draws for a link its person has just made or brought up to date.' },
  { kind: 'covered', by: 'trail.get', methods: 'trail.visitor', why: 'The trail, for a visitor.' },
  { kind: 'covered', by: 'personal.ideas.list', methods: 'personal.ideas.line', why: 'The one line For you is on My slates: how many ideas wait, and the ideas once it is open.' },
  { kind: 'page', methods: 'teams.pageShows', why: 'The page tells the server which team it shows, for what it asks without a slate. A token has its own team.' },
  { kind: 'page', methods: 'slates.movedHere', why: 'Where a pressed link goes: a slate of a team that moved here.' },
  { kind: 'covered', by: 'account.get', methods: 'meter.summary meter.agentAllowance', why: 'What is used and what is left.' },
  { kind: 'covered', by: 'education.verify', methods: 'education.status education.start education.confirm education.signIn education.classroomHint', why: 'A teacher\'s own proof; the confirming press is in their school mail.' },
  { kind: 'covered', by: 'feedback.send', methods: 'feedback.options', why: 'What the form offers.' },
  { kind: 'covered', by: 'profile.facts.add', methods: 'interview.start interview.turn interview.keep profile.import.list profile.import.read profile.import.keep profile.sources.list profile.sources.read profile.sources.keep', why: 'Ways the page fills in About you.' },
  { kind: 'decision', methods: 'rosters.heldOwnLists rosters.confirmOwnLists', why: 'Whether the classes of teachers who left, held over the ceiling, may end: this server\'s administrator says it on the Classes page, as for the districts.' },
  // the page itself
  { kind: 'screen', methods: 'slates.createSnapshot slates.scale slates.translate images.getColors images.removeImage colors.buildColorPalette comments.removeForDeletedNote messages.recreateMessagesForComment utils.getCloudLink utils.base64StringFromRemoteUrl utils.urlExists users.get users.getSlateAccessUrl videoHelpGuides.get videoHelpGuideLikes.post videoHelpGuideLikes.get classes.closeMoved', why: 'Drawing, keeping a version as the person works, tidying up after an edit, and help.' },
  { kind: 'screen', methods: 'slateAccess.projectReach slateAccess.pictureGoes classroom.outsideSearch offlineDevice.accountGone', why: 'What the Share window says of the slate\'s project (projects.get tells an agent) and of its earlier picture, whether the picture and icon searches show, and forgetting an account that is gone.' },
  { kind: 'covered', by: 'slates.takeNotes', methods: 'classroom.notesArrive', why: 'A page says which slate the notes are from before it pastes them; slates.takeNotes knows it by itself.' },
  { kind: 'covered', by: 'library.get', methods: 'library.play', why: 'Playing a library board on its page, step by step. An agent reads the board itself.' },
  { kind: 'screen', methods: 'sharedLinks.forPlayer', why: 'Playing the presentation of a shared link, for whoever opened it.' },
  { kind: 'screen', methods: 'projects.waitsFor', why: 'The words on a project or slate that opens once the person confirmed their own address: that address.' },
  { kind: 'screen', methods: 'teams.formerOf', why: 'The words on a slate that no longer opens, for someone who was in its team: the team\'s name.' },
  { kind: 'screen', methods: 'users.classesEndWithAccount', why: 'How many classes end with the account, said in the Delete account window. An agent never deletes an account.' },
  { kind: 'screen', methods: 'personal.ideas.fold', why: 'Whether the person keeps For you open or closed on My slates.' },
  { kind: 'screen', methods: 'messages.mentionAccess', why: 'The marks in the comment drawer\'s "@" list. An agent\'s comment names nobody.' },
  { kind: 'screen', methods: 'designs.lab designs.spent designs.ask', why: 'For a site made for trying things: one step of a design, and what a design run costs. It answers on no other server.' },
  { kind: 'screen', methods: 'comments.mayRemoveOthers', why: 'Whether the comment drawer shows Delete on other people\'s comments. The server asks again when one is removed (comments.remove).' },
  { kind: 'counts', methods: 'tips.follow growth.visit growth.starter growth.live growth.teammate growth.saveCard growth.library growth.drawLink growth.viewer growth.joiner growth.own growth.pay growth.foundUs growth.forget slates.workedOn library.demand architecturePublic.view architecturePublic.event connection.report firstSlate.shareSeen organizations.trackGuest shapes.used chatWoot.identifyUser', why: 'What happened, for the counts.' },
])

// ─── How many gaps there are ──────────────────────────────────────────────────────────────────────────────────────────
// A gap may only go. A new one is a decision someone reads in review: lower these when a gap closes, and raise one only
// with the owner's word. (On 2026-12-21, in review: 32 to 36 outside the registry, since who can open a slate and a
// workshop's members had been written as covered; 52 to 54 in chat, since security.set had been taken for the Share dialog.)
export const MOST_GAPS = Object.freeze({ NOT_BY_AGENTS: 24, NOT_IN_CHAT: 53, OUTSIDE_THE_REGISTRY: 34, NO_GUIDE: 17 })
