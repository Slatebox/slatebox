// The words for each token scope, shared by the token form in Profile → Developer and the
// consent page an MCP app sends a person to (/oauth/consent). explain: one plain sentence on what
// allowing it lets the app do, shown under the label.
export const tokenPermissions = [
  { scope: 'slates:read', label: 'Read slates', explain: 'See the slates you can open, their notes, comments and the agent tasks on them.' },
  { scope: 'slates:write', label: 'Create and edit slates', explain: 'Make slates, change notes, add and resolve comments, and ask or update agent tasks, as you.' },
  { scope: 'slates:add-photo', label: 'Add photos to slates I can edit', explain: 'Take a photo or pick one from your phone and add it to a slate as a picture note. It cannot change, move or delete anything else. The photo\'s location data is removed before it\'s saved.' },
  { scope: 'slates:share', label: 'Invite people to slates I own, and send my work to the library', explain: 'Make and turn off invite links, so your team can open and edit slates you own with you, and send your work to the library for review. Slatebox holds each new link for you to agree to first.' },
  { scope: 'slates:delete', label: 'Delete slates I own and remove comments', explain: 'Delete whole slates you own, and remove your comments (or the Slatebox agent\'s replies on slates you edit). Nothing else can delete.' },
  { scope: 'ai:settings', label: 'Read, change and test my own agent connections', explain: 'See and change which model services your agent uses, and check that they answer.' },
  { scope: 'ai:admin', label: 'Change and test the agent models for my team or this server (team admins and administrators only)', explain: 'Change the models the agent uses for everyone on your team or this server. Only if you are an admin.' },
  { scope: 'ai:admin:read', label: 'Read this server\'s agent settings: which model answers each agent feature, its problems and its change history (administrators only)', explain: 'See which model answers each part of Slatebox, any problems with that setup, and who changed it. It cannot change anything, and never sees a key. Only if you are an administrator.' },
  { scope: 'team:export', label: 'Export everything my team owns (team admins only)', explain: 'Download a copy of every slate and setting your team owns. Only if you are a team admin.' },
  { scope: 'team:import', label: 'Import a team export as a new team, and confirm or discard it (administrators only)', explain: 'Bring a team\'s exported copy into this server as a new team. Only for administrators.' },
  { scope: 'team:move', label: 'Move a team here from another Slatebox server, and confirm or discard the move (team owners, or people in no team yet)', explain: 'Bring your team\'s exported copy from another Slatebox server into this one, as your team. Only if you own your team here or are in no team yet.' },
  { scope: 'library:review', label: 'Review library submissions (administrators)', explain: 'Open, refine, publish and take down what people submit to the shared library. Only for administrators.' },
  { scope: 'profile:read', label: 'Read what Slatebox knows about me (About you)', explain: 'See the facts in your About you, such as your role, your tools and your goals, so the app can make things for your work.' },
  { scope: 'profile:write', label: 'Add to and change what Slatebox knows about me (About you)', explain: 'Add, change, hide and remove facts in your About you. It cannot turn personalization or its sources on or off.' },
  { scope: 'audit:read', label: "Read my team's activity log (team owners and admins only)", explain: 'See who did what to which slate, when and through which door, and export it. Names and ids only, never note text or comments. Only if you own your team or are an admin of it.' },
  { scope: 'projects:read', label: 'See my projects and the slates in them', explain: 'See the projects you own or that are shared with you, their folders and the slates in them.' },
  { scope: 'projects:write', label: 'Organize my projects', explain: 'Make projects and folders, rename them, move slates into and out of them, and delete projects you own. Your role in each project still decides what you can do there.' },
  { scope: 'projects:share', label: 'Share projects I manage', explain: 'See who has access to a project you manage, and invite people, your team or anyone with the link. Widening who can open a project always asks you first in a script.' },
  { scope: 'classes:read', label: 'See my classes and the school rosters I look after', explain: 'See the classes you teach, their students by first name and last initial, and how your school rosters last synced.' },
  { scope: 'classes:write', label: 'Add and change my classes, and sync school rosters', explain: 'Add classes and students, print sign-in cards, make class codes, and sync, set up or disconnect the school rosters you look after.' },
  { scope: 'recipes:read', label: 'See the recipes in my projects and their runs', explain: 'See which recipes keep your projects up to date, when they ran, what they changed and the webhooks they send.' },
  { scope: 'recipes:write', label: 'Add, change, pause and delete recipes, and their webhooks', explain: 'Add recipes to projects you edit, change, turn on or pause the ones that run for you, and add webhooks. Letting a recipe change anything outside Slatebox needs the next permission too.' },
  { scope: 'recipes:run', label: 'Run and preview recipes, with my data', explain: 'Run a recipe now or preview it, and send it data to draw, such as a dependency graph from your build.' },
  { scope: 'recipes:grant', label: 'Let my recipes change things outside Slatebox, and approve their changes', explain: 'Turn on recipes that act outside Slatebox through your accounts, let them skip asking, and approve their changes. Team settings still decide, the activity log shows each step, and you can undo it.' },
  { scope: 'live:read', label: 'See my listening minutes, the calls the agent heard and their transcripts, and my recent Zoom meetings', explain: 'See your listening minutes, the calls the agent listened to and their kept transcripts, and your recent Zoom meetings through your own Zoom.' },
  { scope: 'live:write', label: 'Turn a past Zoom meeting into a slate I can edit', explain: 'Read a past meeting\'s transcript through your own Zoom connection and build a slate from it, using your listening minutes where they are counted.' },
]

export const permissionLabel = (scope) => tokenPermissions.find((item) => item.scope === scope)?.label || scope

// A connected app that lacks a default permission (Profile → Developer, "Update access"): what it cannot do yet.
const CANNOT = { 'slates:read': 'open your slates', 'slates:write': 'edit your slates', 'slates:share': 'invite people to your slates' }
export const missingAccessText = (name, missing) =>
  `${name} can't ${missing.map((scope) => CANNOT[scope] || permissionLabel(scope).toLowerCase()).join(' or ')} yet. Update its access to allow it.`
