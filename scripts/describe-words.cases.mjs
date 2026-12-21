// What people ask for, in their own words, and the method describe({ q }) must bring back for it
// (scripts/describe-words.test.mjs). An agent hears "make me a flowchart of our signup", not
// "slates.importMermaid": when describe misses the word, the agent tells its person Slatebox can't do it.
//
// A case: [what the person says, the methods any one of which answers it].
// The words are written the way a person would type them, never copied from a title or summary. When one fails, give
// the action better `words` (web/app/server/actions/find-words.mjs, or `words` on defineAction); never reword
// the question to fit.

export const LIVE = Object.freeze([
  // making and changing slates
  ['make me a flowchart of our signup', ['slates.importMermaid', 'slates.create', 'slates.applyOperations']],
  ['org chart', ['slates.importMermaid', 'slates.create', 'slates.applyOperations']],
  ['mind map', ['slates.importMermaid', 'slates.create', 'slates.applyOperations']],
  ['change the color of a sticky note', ['slates.applyOperations']],
  ['add an arrow between two boxes', ['slates.applyOperations']],
  ['start a blank whiteboard', ['slates.create']],
  ['architecture diagram', ['slates.importMermaid', 'slates.create', 'slates.applyOperations', 'architecture.drill']],
  ['duplicate my board', ['slates.copy']],
  ['take back what you just did', ['slates.undo']],
  ['which boards do I have', ['slates.list']],
  ['read what is on this canvas', ['slates.get', 'slates.view']],
  ['throw this slate away', ['slates.delete']],
  ['get back something I deleted', ['trash.restore', 'trash.list']],
  ['go back to how it looked yesterday', ['versions.restore', 'versions.list']],
  ['embed a youtube video', ['slates.addMedia', 'media.lookup']],
  ['turn off the grid', ['slates.updateSettings']],
  ['our logo and brand colors', ['brand.get', 'brand.apply']],
  // files in and out
  ['download as a PDF', ['exports.slate', 'exports.presentation']],
  ['save as an image', ['exports.slate']],
  ['give me a powerpoint', ['exports.presentation', 'infographics.export']],
  ['open a visio file', ['slates.importDiagram']],
  ['bring in a draw.io diagram', ['slates.importDiagram']],
  ['import from Miro', ['miro.importBoard', 'miro.boards']],
  ['lucidchart', ['slates.importDiagram']],
  ['put it on our website', ['embeds.get']],
  ['paste mermaid code', ['slates.importMermaid']],
  ['send it to google slides', ['google.exportSlides']],
  ['canva', ['canva.importDesign', 'canva.designs', 'places.saveTo']],
  // sharing
  ['invite a coworker', ['invites.email', 'slates.issueInvite']],
  ['share link', ['slates.issueInvite']],
  ['put a password on the link', ['invites.protect']],
  ['stop people using the old link', ['slates.revokeInvite', 'invites.protect']],
  ['make it public', ['security.set', 'library.setAudience', 'slates.updateSettings', 'slates.issueInvite']],
  ['leave a comment for Dana', ['comments.add']],
  // presenting
  ['make a slide deck', ['presentations.create']],
  ['present to the class', ['presentations.live.start', 'presentations.create', 'rooms.open']],
  ['what should I say on each slide', ['presentations.notes.set', 'presentations.coach.keep']],
  ['next slide', ['presentations.live.move']],
  ['let the audience answer on their phones', ['rooms.ask', 'rooms.open', 'rooms.openActivity']],
  ['QR code to join', ['rooms.showJoinCard', 'rooms.open']],
  // workshops and meetings
  ['run a dot vote', ['votes.start']],
  ['five minute countdown', ['timer.set']],
  ['retro', ['components.list', 'components.get', 'slates.create', 'library.fork', 'library.list']],
  ['brainstorm without everyone seeing', ['ideas.start']],
  ['kanban', ['components.list', 'components.get', 'library.list', 'library.fork', 'slates.create', 'smartComponents.draft']],
  ['listen to my zoom call', ['live.startLink', 'live.status']],
  ['video call', ['huddle.link']],
  // pictures and shapes
  ['find an icon of a truck', ['shapes.searchIcons']],
  ['draw a custom shape', ['shapes.generate']],
  ['infographic about coffee', ['infographics.create', 'infographics.plan']],
  ['chart of our sales', ['infographics.create', 'infographics.plan']],
  // courses and classes
  ['build a training course', ['courses.build.start', 'courses.fromSlate', 'learn.build.propose']],
  ['quiz my team', ['courses.build.start', 'learn.exercise.start', 'rooms.ask', 'courses.build.component', 'learn.setKey']],
  ['who finished the training', ['learn.report', 'learn.teamReport', 'learn.progress']],
  ['certificate', ['learn.certificates', 'learn.getCertificate']],
  ['add students to my class', ['classes.addStudents']],
  ['google classroom', ['classroom.courses', 'classroom.status', 'classroom.post', 'classroom.importClass']],
  ['teacher discount', ['education.verify', 'education.get', 'education.request']],
  // projects, agents, tools
  ['put this in a folder', ['projects.moveSlate', 'projects.organize.moveSlates']],
  ['tidy up my slates', ['projects.organize.propose']],
  ['keep a diagram in sync with our repo', ['recipes.setRepoSync', 'recipes.catalog', 'recipes.create', 'recipes.draft']],
  ['every monday morning', ['recipes.draft', 'recipes.create', 'recipes.catalog']],
  ['connect Linear', ['integrations.connectLink', 'linear.status', 'connectors.connect']],
  ['slack', ['slack.status', 'integrations.connectLink']],
  ['how much credit do I have left', ['account.get']],
  ['report a bug', ['feedback.send']],
  ['compliance evidence for SOC 2', ['evidence.request', 'evidence.destinations', 'learn.evidence.training', 'learn.evidence.list']],
  ['sign off this version', ['signoffs.request']],
  ['export everything our team has', ['team.export']],
  ['ready made templates', ['library.list', 'components.list']],
])

// Asked for things that are being built (the design studio, 3D, "get it made"). A case waits while none of its
// methods is in the registry, and is tested, with no edit here, from the commit that adds the first of them: that
// commit gives its action the words. Taken from the map of 2026-12-21, section 4.
export const WAITING = Object.freeze([
  ...['3D', 'STL', 'STEP file', 'DXF', 'CNC', 'laser cut', 'extrude this logo', '3D print', 'make a bracket I can cut', 'real size in millimeters', 'GLB', 'CAD'].map((q) => [q, ['solids.check', 'solids.export', 'solids.picture']]),
  ...['poster', 'flyer', 'Instagram post', 'make a poster', 'a story for social media', 'banner', 'invitation', 'business card', 'resize for LinkedIn', 'JPEG'].map((q) => [q, ['designs.starters', 'designs.start', 'designs.check', 'designs.export', 'designs.resize']]),
  ...['find a photo', 'stock photo', 'picture of a mountain', 'background image', 'public domain'].map((q) => [q, ['pictures.search', 'slates.addPicture']]),
  ...['mug', 't-shirt', 'photo book', 'print this', 'print PDF', 'sticker', 'order a mug', 'open it in Figma'].map((q) => [q, ['make.options', 'make.check', 'make.file', 'make.prepare']]),
  ...['present in 3D', 'lift the boxes off the slide'].map((q) => [q, ['presentations.setLift']]),
])
