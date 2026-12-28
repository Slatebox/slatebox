// The words for each token scope, shared by the token form in Profile → Developer and the
// consent page an MCP app sends a person to (/oauth/consent). explain: one plain sentence on what
// allowing it lets the app do, shown under the label.
export const tokenPermissions = [
  { scope: 'slates:read', label: 'Read slates', explain: 'See and export the slates you can open, with their notes, comments and agent tasks. See the slates in your trash and which apps you connected.' },
  { scope: 'slates:write', label: 'Create and edit slates', explain: 'Make and change slates, notes, comments, presentations, courses and live rooms, ask or update agent tasks, and use the agents and apps you connected, as you.' },
  { scope: 'slates:add-photo', label: 'Add photos to slates I can edit', explain: 'Take a photo or pick one from your phone and add it to a slate as a picture note. It cannot change, move or delete anything else. The photo\'s location data is removed before it\'s saved.' },
  { scope: 'slates:share', label: 'Invite people to slates I own, and send my work to the library', explain: 'Make and turn off invite links to slates you own, publish your courses, and send your work to the library. Opening something to more people is held until it is confirmed.' },
  { scope: 'slates:delete', label: 'Delete slates I own and remove comments', explain: 'Move slates you own to the trash or restore them, and remove your comments and Slatebox agent replies. Only you empty the trash. Other permissions can delete other things, such as projects.' },
  { scope: 'ai:settings', label: 'Read, change and test my own agent connections', explain: 'See and change which model services your agent uses, and check that they answer.' },
  { scope: 'ai:admin', label: 'Change and test the agent models for my team or this server (team admins and administrators only)', explain: 'Change the models, model providers, agent rules and limits for everyone on your team or this server, and draft prompts. Only if you are an admin.' },
  { scope: 'ai:admin:read', label: 'Read this server\'s agent settings: which model answers each agent feature, its problems and its change history (administrators only)', explain: 'See which model answers each part of Slatebox, any problems, who changed it, and which outside apps are set up. It cannot change anything, and never sees a key. Only if you are an administrator.' },
  { scope: 'team:export', label: 'Export my team (team admins only)', explain: 'Download a copy of your team: its slates, comments, files, people and settings, never keys. Some things stay behind; the export page lists them. Only if you are a team admin.' },
  { scope: 'team:import', label: 'Import a team export as a new team, and confirm or discard it (administrators only)', explain: 'Bring a team\'s exported copy into this server as a new team, invite its people, or discard it before it is confirmed. Only for administrators.' },
  { scope: 'team:move', label: 'Move a team here from another Slatebox server, and confirm or discard the move (team owners, or people in no team yet)', explain: 'Bring your team\'s exported copy from another Slatebox server into this one, invite its people, or discard it before it is confirmed. Only if you own your team here or are in no team yet.' },
  { scope: 'team:invites', label: 'See who was invited to my team, send an invitation again, or take one back', explain: 'See the names and email addresses of people invited to your team who have not answered yet. Send an invitation again, or take one back: each is held until it is confirmed. It cannot invite anyone new, and does only what you may do in your team.' },
  { scope: 'library:review', label: 'Review library submissions (administrators)', explain: 'Open, refine, publish and take down what people submit to the shared library. Only for administrators.' },
  { scope: 'profile:read', label: 'Read what Slatebox knows about me (About you)', explain: 'See the facts in your About you, such as your role, your tools and your goals, and what Slatebox suggested from them, so the app can make things for your work.' },
  { scope: 'profile:write', label: 'Add to and change what Slatebox knows about me (About you)', explain: 'Add, change, hide and remove facts in your About you, ask to verify your school email, and unpair Zoom accounts. It cannot turn personalization or its sources on or off.' },
  { scope: 'audit:read', label: "Read my team's activity log (team owners and admins only)", explain: 'See who did what to which slate, when and through which door, and export it. Names and ids only, never note text or comments. Only if you own your team or are an admin of it.' },
  { scope: 'projects:read', label: 'See my projects and the slates in them', explain: 'See the projects you own or that are shared with you, with their folders, slates and courses, and take those courses as you.' },
  { scope: 'projects:write', label: 'Organize my projects', explain: 'Make, organize and delete projects (your slates in a deleted one go to the trash), run courses, let in the people you assign them to, and send grades to Google Classroom. Your role still decides.' },
  { scope: 'projects:share', label: 'Share projects I manage', explain: 'See who can open a project you manage, and invite or remove people, your team or anyone with the link. Each change is held until it is confirmed.' },
  { scope: 'classes:read', label: 'See my classes and the school rosters I look after', explain: 'See the classes you teach, with students by first name and last initial. See how the school rosters you look after synced, and export their classes and people.' },
  { scope: 'classes:write', label: 'Add and change my classes, and sync school rosters', explain: 'Add and copy classes, change their students and group work, and upload, sync, change or disconnect your school rosters. Only you make sign-in cards or class codes, or delete a student for good.' },
  { scope: 'recipes:read', label: 'See the recipes in my projects and their runs', explain: 'See which recipes keep your projects up to date, when they ran, what they changed and the webhooks they send.' },
  { scope: 'recipes:write', label: 'Add, change, pause and delete recipes, and their webhooks', explain: 'Add recipes to projects you edit, change, turn on, pause or delete them, undo their runs, and add webhooks. Letting a recipe change things outside Slatebox needs its own permission too.' },
  { scope: 'recipes:run', label: 'Run and preview recipes, with my data', explain: 'Run a recipe now or preview it, and send it data to draw, such as a dependency graph from your build.' },
  { scope: 'recipes:grant', label: 'Let my recipes change things outside Slatebox, and approve their changes', explain: 'Turn on recipes that act outside Slatebox through your accounts, let them skip asking, and approve their changes. The activity log shows each one. Slatebox can\'t undo changes made elsewhere.' },
  { scope: 'live:read', label: 'See my listening minutes, the calls the agent heard and their transcripts, and my recent Zoom meetings', explain: 'See your listening minutes, the calls the agent listened to and their kept transcripts, and your recent Zoom meetings through your own Zoom.' },
  { scope: 'live:write', label: 'Turn a past Zoom meeting into a slate I can edit', explain: 'Read a past meeting\'s transcript through your own Zoom connection and build a slate from it, using your listening minutes where they are counted. Update action items and propose issues from them.' },
]

export const permissionLabel = (scope) => tokenPermissions.find((item) => item.scope === scope)?.label || scope

// A connected app that lacks a default permission (Profile → Developer, "Update access"): what it cannot do yet.
const CANNOT = { 'slates:read': 'open your slates', 'slates:write': 'edit your slates', 'slates:share': 'invite people to your slates' }
export const missingAccessText = (name, missing) =>
  `${name} can't ${missing.map((scope) => CANNOT[scope] || permissionLabel(scope).toLowerCase()).join(' or ')} yet. Update its access to allow it.`

// One connected while its person was in no team, now that they are in one. why: the team's rule that keeps it from being allowed.
export const noTeamText = (name, { name: team, why }) =>
  `${name} was connected before you joined ${team || 'your team'}, so it can't share things with the team or change its settings.${why ? ` ${why}` : ''}`
