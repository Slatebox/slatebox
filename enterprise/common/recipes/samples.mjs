// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Fixture samples a reviewer's dry run of a recipe built from words reads instead of anyone's
// connection: one answer per read op, in the shape each session method answers, and one trigger per
// kind. Made-up teams, people and links; never the reviewer's own sign-ins. Pure.

const day = (n) => new Date(Date.UTC(2026, 10, 23 + n, 10)).toISOString()

export const SAMPLE_SESSIONS = Object.freeze({
  linear: {
    teamIssues: async () => ({ complete: true, issues: [
      { id: 's1', identifier: 'WEB-101', title: 'Checkout button does nothing on Safari', url: 'https://linear.app/sample/issue/WEB-101', state: { type: 'started', name: 'In Progress' }, assignee: 'Riley', labels: ['Bug'], project: 'Checkout', due: '2026-12-04', updatedAt: day(1) },
      { id: 's2', identifier: 'WEB-102', title: 'Search results load slowly', url: 'https://linear.app/sample/issue/WEB-102', state: { type: 'unstarted', name: 'Todo' }, assignee: null, labels: ['Bug'], project: 'Search', updatedAt: day(2) },
      { id: 's3', identifier: 'WEB-103', title: 'Typo on the pricing page', url: 'https://linear.app/sample/issue/WEB-103', state: { type: 'backlog', name: 'Backlog' }, assignee: 'Sam', labels: ['Polish'], updatedAt: day(0) },
    ] }),
    projects: async () => ({ complete: true, projects: [
      { id: 'p1', name: 'Checkout v2', url: 'https://linear.app/sample/project/p1', state: 'started', lead: 'Riley', targetDate: '2026-12-15', updatedAt: day(1) },
      { id: 'p2', name: 'Search', url: 'https://linear.app/sample/project/p2', state: 'planned', lead: 'Sam', targetDate: '2027-01-20', updatedAt: day(0) },
    ] }),
    activeCycle: async () => ({ complete: true, cycle: { number: 12, name: 'Cycle 12', issues: [
      { identifier: 'WEB-101', title: 'Checkout button does nothing on Safari', url: 'https://linear.app/sample/issue/WEB-101', state: { name: 'In Progress' }, assignee: 'Riley' },
      { identifier: 'WEB-104', title: 'Add Apple Pay', url: 'https://linear.app/sample/issue/WEB-104', state: { name: 'Todo' }, assignee: 'Sam' },
    ] } }),
  },
  github: {
    releases: async () => [{ tag: 'v2.4.0', name: 'Version 2.4', publishedAt: day(1), url: 'https://github.com/sample/app/releases/tag/v2.4.0', prerelease: false }],
    head: async () => ({ sha: 'f'.repeat(40), defaultBranch: 'main' }),
    compare: async () => ({ commits: [{ sha: 'a'.repeat(40), message: 'Add Apple Pay to checkout', parents: 1 }, { sha: 'b'.repeat(40), message: 'Speed up search', parents: 1 }] }),
    contents: async (_repo, path) => `# ${path}\n\nThe web app calls the checkout service, which writes orders to the orders database.`,
  },
  slack: {
    isMember: async () => true,
    channelInfo: async () => ({ id: 'C0SAMPLE00', name: 'launch' }),
    ledger: () => ({ all: async () => [
      { key: 'decision:1', kind: 'decision', at: new Date(day(1)), data: { title: 'Ship the new checkout on Friday', status: 'decided', day: '2026-11-24', permalink: 'https://sample.slack.com/archives/C0SAMPLE00/p1' } },
      { key: 'commitment:1', kind: 'commitment', at: new Date(day(1)), data: { what: 'Release notes', due: '2026-11-28', done: false, day: '2026-11-24' } },
      { key: 'question:1', kind: 'question', at: new Date(day(2)), data: { text: 'Who tells support?', answered: false, day: '2026-11-25' } },
    ] }),
    claimFold: async () => false,
    names: async () => new Map(),
  },
  google: {
    sheetValues: async () => [['Task', 'Owner', 'Status', 'Due'], ['Book the venue', 'Riley', 'Doing', '2026-12-01'], ['Send invites', 'Sam', 'To do', '2026-12-05']],
    document: async () => ({ blocks: [{ type: 'paragraph', text: 'Checkout', style: 'HEADING_1', headingId: 'h.1' }, { type: 'paragraph', text: 'The web app calls the checkout service.', style: 'NORMAL_TEXT' }] }),
  },
})

// One trigger per kind, as the runner hands it to a run.
export const SAMPLE_TRIGGERS = Object.freeze({
  schedule: { kind: 'schedule' },
  manual: { kind: 'manual' },
  vendor: { kind: 'vendor', event: 'sample.event' },
  slate_saved: { kind: 'slate_saved' },
  inbound: { kind: 'inbound', input: { format: 'board', board: { component: 'incident-review', lanes: [{ key: 'open', label: 'Open' }, { key: 'fixed', label: 'Fixed' }], cards: [{ key: 'alert-1', label: 'Disk 90% full on db-1', lane: 'open' }, { key: 'alert-2', label: 'Error rate above 2%', lane: 'fixed' }] } } },
  call_ended: { kind: 'call_ended', data: { decisions: [{ text: 'Use Postgres for orders' }], actions: [{ text: 'Write the migration', owner: 'Sam' }], openQuestions: [{ text: 'Who reviews the schema?' }] } },
})

// The picks a sample run makes for each picker (made-up ids in the shapes the settings take).
export const SAMPLE_PICKS = Object.freeze({
  'linear-teams': ['00000000-0000-4000-8000-000000000001'],
  'slack-channels': ['C0SAMPLE00'],
  repos: ['sample/app'],
  'google-file': [{ id: '1SampleFileId00000000', name: 'Sample sheet' }],
  slatemaps: ['sampleslate1'],
})

// A slate a sample run reads (slate.notes): a few notes.
export const SAMPLE_SLATE = Object.freeze({ name: 'Sample plan', slate: { nodes: [{ options: { id: 'n1', text: 'Hire a designer' } }, { options: { id: 'n2', text: 'Launch the beta' } }] }, metaNoteIds: [] })
