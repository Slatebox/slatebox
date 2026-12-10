// Team from a shared slate, said in Ask Slatebox (conversational parity, 2026-12-10): "add everyone here to my team",
// "invite the people on this slate to our team", "make a project for this", "keep this slate in a project". The answer
// is the same card the slate's owner gets on the canvas when a second person is live (TogetherTeamCard.jsx): who is
// here now, Add to my team and Start a project with this slate, through the registry action team.fromSlate (MCP's
// team_from_slate, exec and POST /api/v1/slates/{shareId}/team call the same action).
// Narrow on purpose and anchored at both ends: "draw a team org chart", "make a project plan" and "add a note for my
// team" are drawing requests and never match. Pure: no Meteor, no React.

const PEOPLE = String.raw`(?:everyone|everybody|all of them|them all|them|these people|those people|the people|people|the others|my collaborators|the collaborators|both of them|the two of us|us)`
const HERE = String.raw`(?:\s+(?:here|on here|on (?:this|the) (?:slate|board|canvas)|who(?:'s| is| are) here|working here|live here))?`
const TEAM = String.raw`(?:my|our|the) team`
const THIS = String.raw`(?:this|this slate|this board|this canvas|it|us|the slate|what we made|our work)`

const TEAM_PATTERNS = Object.freeze([
  // "add everyone here to my team", "invite the people on this slate to our team", "bring them into my team"
  new RegExp(String.raw`^(?:add|invite|bring|put)\s+${PEOPLE}${HERE}\s+(?:to|into|onto|on|in)\s+${TEAM}$`, 'i'),
  // "make a team with everyone here", "start a team from the people on this slate", "team up with everyone here"
  new RegExp(String.raw`^(?:make|start|create|form)\s+(?:a|our|my)\s+team\s+(?:with|from|of)\s+${PEOPLE}${HERE}$`, 'i'),
  // "turn this into a team", "make us a team"
  new RegExp(String.raw`^(?:turn\s+(?:this|us)\s+into\s+a\s+team|make\s+us\s+a\s+team)$`, 'i'),
])

const PROJECT_PATTERNS = Object.freeze([
  // "make a project for this", "start a project with this slate", "create a project from this"
  new RegExp(String.raw`^(?:make|start|create|set up|open)\s+(?:a\s+|our\s+|a\s+new\s+)?project\s+(?:for|with|from|out of)\s+${THIS}$`, 'i'),
  // "keep this in a project", "keep this slate in a new project"
  new RegExp(String.raw`^keep\s+${THIS}\s+in\s+(?:a|a new|our)\s+project$`, 'i'),
  // "turn this into a project", "make this a project"
  new RegExp(String.raw`^(?:turn\s+${THIS}\s+into\s+a\s+project|make\s+${THIS}\s+a\s+project)$`, 'i'),
])

/** "add everyone here to my team" -> true. */
export const matchTeamFromSlate = (text) => TEAM_PATTERNS.some((pattern) => pattern.test(String(text ?? '').trim()))
/** "make a project for this" -> true. */
export const matchProjectFromSlate = (text) => PROJECT_PATTERNS.some((pattern) => pattern.test(String(text ?? '').trim()))

export const TEAM_ROWS = Object.freeze([
  {
    intent: 'team.fromSlate',
    // a slate is open: the card is about the people on it
    match: (text, ctx) => (ctx?.shareId !== null && matchTeamFromSlate(text) ? { args: { focus: 'team' } } : null),
    actionId: 'team.fromSlate',
    card: 'together-team',
    mcpTool: 'team_from_slate',
    reply: () => 'Here is who is on this slate now. Each person joins your team when they accept the invitation.',
  },
  {
    intent: 'team.project',
    match: (text, ctx) => (ctx?.shareId !== null && matchProjectFromSlate(text) ? { args: { focus: 'project' } } : null),
    actionId: 'team.fromSlate',
    card: 'together-team',
    mcpTool: 'team_from_slate',
    reply: () => 'Start a project with this slate, and add the people here to your team if you like.',
  },
])
