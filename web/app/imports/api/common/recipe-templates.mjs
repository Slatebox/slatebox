// The recipes Slatebox puts in the library (author Slatebox, origin builtin), as specs
// (recipe-spec.mjs): the fourteen built-in recipes, each by its engine and a non-personal preset,
// and the recipes built from words that people see and fork. slatebox.com/recipes/ links each page to
// its item by `page` (Install this recipe → /recipes/install/<id>, the install wizard). Seeded by server/library/builtins.mjs
// seedRecipeBuiltins where recipes run. Pure.
import { RECIPE_SCHEMA } from './recipe-spec.mjs'

const builtin = (engine, fields) => ({ schema: RECIPE_SCHEMA, engine, ...fields })

export const RECIPE_TEMPLATES = Object.freeze([
  // Living architecture, in two (owner 2026-12-03, "why 3 here?"): code (pull request comments and
  // Mermaid files in the repository are its switches) and infrastructure. Pull request impact and
  // Mermaid diagrams in your repository are no longer listed: the Library unpublishes their items.
  {
    // (slatebox.com's Mermaid page opens it too: Mermaid files in the repository are its switch now)
    id: 'github-architecture', page: 'architecture-diagram-from-code', pages: ['mermaid-diagrams-in-your-repo'], also: { id: 'github-infrastructure', label: 'Also map the infrastructure' },
    spec: builtin('github-architecture', { name: 'Living architecture: code', summary: 'Services, modules, APIs and how they connect, from a repository: redrawn on every push, with pull request comments and Mermaid files kept in step.', agentName: 'GitHub architect', category: 'map' }),
  },
  {
    // (slatebox.com/recipes/architecture-diagram-from-infrastructure/, 2026-12-05; the clouds' own pages are /integrations/<cloud>/)
    id: 'github-infrastructure', page: 'architecture-diagram-from-infrastructure',
    spec: builtin('github-infrastructure', { name: 'Living architecture: infrastructure', summary: 'What runs where, from your repository\'s infrastructure files and the clouds you connect, with drift marked.', agentName: 'Infrastructure mapper', category: 'map' }),
  },
  {
    id: 'linear-roadmap', page: 'linear-roadmap-board', also: { id: 'linear-release-map', label: 'Also map releases from GitHub' },
    spec: builtin('linear-roadmap', { name: 'Linear roadmap board', summary: 'Your Linear projects on a now, next, later roadmap, with their health and target dates, kept current as they change.', agentName: 'Roadmap keeper', category: 'plan', preset: { component: 'now-next-later' } }),
  },
  {
    id: 'linear-release-map', page: null,
    spec: builtin('linear-release-map', { name: 'Release map from Linear and GitHub', summary: 'What shipped in each release and the Linear work behind it, from your releases and their issues.', agentName: 'Release mapper', category: 'track' }),
  },
  {
    id: 'linear-cycle-board', page: 'planning-call-to-linear', pairsWith: 'Pairs with Slatebox Live',
    spec: builtin('linear-cycle-board', { name: 'Cycle board from Linear', summary: 'The current Linear cycle as a board: each issue in its state, kept current, so a planning call works from the real cycle.', agentName: 'Cycle keeper', category: 'plan', preset: { pairsWith: 'live' } }),
  },
  {
    id: 'slack-decision-log', page: 'slack-decision-log',
    spec: builtin('slack-decision-log', { name: 'Slack decision log', summary: 'Every decision made in your channels, with who made it and a link to the message, as a log that keeps itself.', agentName: 'Decision keeper', category: 'decide' }),
  },
  {
    id: 'slack-timeline', page: 'launch-commitments-from-slack',
    spec: builtin('slack-timeline', { name: 'Launch commitments from Slack', summary: 'The dates people commit to in your channels on one timeline, with slips marked as they move.', agentName: 'Timeline keeper', category: 'track' }),
  },
  {
    id: 'slack-digest', page: 'weekly-status-update',
    spec: builtin('slack-digest', { name: 'Weekly status update', summary: 'Every Monday, last week in your channels on one slate: decisions, slips, open questions and a short summary.', agentName: 'Digest writer', category: 'meetings', preset: { cron: '30 7 * * 1' } }),
  },
  {
    id: 'webhook-render', page: 'incident-board-from-alerts', hook: true,
    spec: builtin('webhook-render', { name: 'Incident board from alerts', summary: 'Alerts your tools post to a signed webhook land on an incident review board in your project, one card each.', agentName: 'Incident board keeper', category: 'track', preset: { format: 'board', component: 'incident-review', merge: 'append' } }),
  },
  {
    id: 'slack-concepts', page: null,
    spec: builtin('slack-concepts', { name: 'Concept map from Slack', summary: 'The words your channels use as a mind map: each term, what it means, and the terms it goes with.', agentName: 'Concept mapper', category: 'map' }),
  },
  {
    id: 'google-sheet-board', page: null,
    spec: builtin('google-sheet-board', { name: 'Board from a Google Sheet', summary: 'Rows of a Google Sheet as cards on a board, kept current as the sheet changes.', agentName: 'Sheet keeper', category: 'track' }),
  },
  {
    id: 'google-design-doc', page: null,
    spec: builtin('google-design-doc', { name: 'Design doc to diagram', summary: 'A design doc mirrored as a slate: its diagrams, its outline and its components, each note linked to its section.', agentName: 'Design doc mirror', category: 'map' }),
  },
  {
    id: 'project-index', page: null,
    spec: builtin('project-index', { name: 'Project index', summary: 'One slate listing every slate in this project, newest first, with which agent keeps each.', agentName: 'Project indexer', category: 'track' }),
  },
  // Built from words: the example people read and fork, and the call recipes (slice 6: call_ended).
  {
    id: 'weekly-status-words', page: 'weekly-status-update', example: true,
    spec: {
      schema: RECIPE_SCHEMA, engine: 'custom', name: 'Weekly status from Slack', summary: 'Every Monday at 9, last week\'s decisions and open questions from a channel on a status board, with the link posted for the team.',
      agentName: 'Status writer', category: 'meetings',
      when: { kind: 'schedule', cron: '0 9 * * 1' },
      read: [{ op: 'slack.channel_messages', slot: 'channel', since: '7d', as: 'messages' }],
      make: { kind: 'board', component: 'team-board', lanesBy: 'status' },
      into: { slate: 'new', name: 'Status, week of {date}', per: 'key', merge: 'replace' },
      write: [{ kind: 'slack.post', to: '{post_to}', text: 'link', mode: 'approve' }],
      slots: { channel: { picker: 'slack-channels', label: 'Channel to read', max: 1 }, post_to: { picker: 'slack-channels', label: 'Channel to post in', max: 1, optional: true } },
    },
  },
  {
    id: 'web-bugs-triage', page: null, example: true,
    spec: {
      schema: RECIPE_SCHEMA, engine: 'custom', name: 'Monday bug triage', summary: 'Every Monday at 9, the open Linear bugs for a team on a triage board, with the link posted in a channel.',
      agentName: 'Triage keeper', category: 'track',
      when: { kind: 'schedule', cron: '0 9 * * 1' },
      read: [{ op: 'linear.issues', slot: 'team', filter: { state: 'open', label: 'Bug' }, as: 'bugs' }],
      make: { kind: 'board', component: 'triage', lanesBy: 'status' },
      into: { slate: 'new', name: 'Bugs', per: 'run', merge: 'replace' },
      write: [{ kind: 'slack.post', to: '{channel}', text: 'link', mode: 'approve' }],
      slots: { team: { picker: 'linear-teams', label: 'Linear team', max: 1 }, channel: { picker: 'slack-channels', label: 'Channel to post in', max: 1 } },
    },
  },
])

/** The templates as library items list them: built-ins first, then the examples. */
export const recipeTemplate = (id) => RECIPE_TEMPLATES.find((t) => t.id === id) || null
/** The template a site page's Use button opens. */
const onPage = (t, page) => t.page === page || (Array.isArray(t.pages) && t.pages.includes(page))
export const templateForPage = (page) => RECIPE_TEMPLATES.find((t) => onPage(t, page) && !t.example) || RECIPE_TEMPLATES.find((t) => onPage(t, page)) || null
/** Six chips for the describe box: the examples and the most used built-ins (recipeId: install that built-in instead). */
export const RECIPE_CHIPS = Object.freeze([
  { label: 'Monday bug triage', words: 'Every Monday at 9, put open Linear bugs for my team on a triage board and post the link in Slack.' },
  { label: 'Weekly status', words: 'Every Monday morning, put last week\'s decisions and open questions from a Slack channel on a status board.' },
  { label: 'Roadmap from Linear', words: 'Keep a now, next, later roadmap of our Linear projects up to date.' },
  { label: 'Decision log', words: 'Whenever someone makes a decision in a Slack channel, add it to a decision log.' },
  // a built-in by name: the chip installs it (the recipe install wizard), never drafts a copy of it
  { label: 'Living architecture: code', recipeId: 'github-architecture', words: 'Keep an architecture diagram of our repository up to date on every push.' },
  { label: 'Incident board', words: 'When our alerting tool posts to a webhook, add the alert to an incident review board.' },
])
