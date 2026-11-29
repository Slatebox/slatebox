'use strict'

const slates = {
  slates: [
    { shareId: 'older001', name: 'Retro notes', description: '', visibility: 'private', owner: 'you', created: '2026-11-20T10:00:00.000Z', updated: '2026-11-28T09:00:00.000Z', url: 'https://app.slatebox.com/canvas/older001' },
    { shareId: 'q8Zt3LmP', name: 'Q3 launch plan', description: 'What we ship in Q3 and who owns it', visibility: 'private', owner: 'you', projectId: 'p_launch', created: '2026-11-28T15:04:11.000Z', updated: '2026-11-28T15:20:42.000Z', url: 'https://app.slatebox.com/canvas/q8Zt3LmP' },
    { shareId: 'legacy01', name: 'Old slate', visibility: 'public', owner: 'you', created: null, updated: '2026-01-01T00:00:00.000Z', url: 'https://app.slatebox.com/canvas/legacy01' },
  ],
}

const teamSlates = {
  slates: [
    { shareId: 'q8Zt3LmP', name: 'Q3 launch plan', visibility: 'private', owner: 'you', created: '2026-11-28T15:04:11.000Z', updated: '2026-11-28T15:20:42.000Z', url: 'https://app.slatebox.com/canvas/q8Zt3LmP' },
    { shareId: 'team0001', name: 'Team roadmap', visibility: 'unlisted', owner: 'team', created: '2026-11-01T00:00:00.000Z', updated: '2026-11-27T00:00:00.000Z', url: 'https://app.slatebox.com/canvas/team0001' },
  ],
}

const comments = {
  comments: [
    { commentId: 'c_1aaa', noteId: 'n_42', author: 'Sam Lee', text: 'First thought', resolved: true, created: '2026-11-28T15:00:00.000Z' },
    { commentId: 'c_7fK2', noteId: 'n_42', author: 'Dana Ortiz', yours: false, text: 'Can we move this to next sprint?', resolved: false, created: '2026-11-28T16:01:00.000Z' },
  ],
}

const lanes = [
  { id: 'lane_todo', label: 'To do', caption: '', held: 1 },
  { id: 'lane_done', label: 'Done', caption: '', held: 1 },
]

const board = (id, title, revision, cards) => ({
  id, title, kind: 'lanes', origin: { x: 0, y: 0 }, revision, experience: null, fixed: { lanes: null, cards: null }, presentationOrder: [],
  lanes, cards, outcomes: [], scenes: [],
})

const boardSlate = {
  shareId: 'q8Zt3LmP', revision: 12, name: 'Q3 launch plan', description: '', url: 'https://app.slatebox.com/canvas/q8Zt3LmP',
  access: { visibility: 'private', yourRole: 'EDIT', isOwner: true, canEdit: true }, nodeCount: 2,
  nodes: [{ id: 'n_42', text: 'Pricing page copy' }], connections: [], nextCursor: null, comments: { count: 2, unresolved: 1 },
  workshop: board('main', 'Launch board', 12, []),
  boards: [
    board('main', 'Launch board', 12, [
      { id: 'card_8', label: 'Draft FAQ', laneId: 'lane_todo', legalLaneIds: ['lane_todo', 'lane_done'] },
      { id: 'card_9', label: 'Ship pricing page', laneId: 'lane_done', legalLaneIds: ['lane_todo', 'lane_done'] },
    ]),
    board('b2', 'Deals', 3, [{ id: 'deal_1', label: 'Acme renewal', laneId: 'lane_todo', legalLaneIds: ['lane_todo'], amount: 12000 }]),
  ],
}

const singleBoardSlate = { ...boardSlate, boards: [boardSlate.boards[0]] }

const plainSlate = { ...boardSlate, workshop: undefined, boards: undefined }

const task = (id, status, updatedAt, extra = {}) => ({
  id, shareId: 'q8Zt3LmP', status, text: 'Group these ideas by theme', assignee: 'slatebox', askedBy: 'Dana Ortiz', claimedBy: null, yours: true,
  log: [{ at: updatedAt, by: 'slatebox', kind: 'note', text: 'Working on it' }, { at: updatedAt, by: 'slatebox', kind: 'done', text: 'Grouped 14 notes into 4 themes.' }],
  createdAt: '2026-11-28T16:05:00.000Z', updatedAt, ...extra,
})

const tasks = {
  shareId: 'q8Zt3LmP',
  tasks: [
    task('task_30', 'working', '2026-11-28T16:10:00.000Z'),
    task('task_29', 'failed', '2026-11-28T15:00:00.000Z'),
    task('task_31', 'completed', '2026-11-28T16:05:41.000Z'),
    task('task_28', 'canceled', '2026-11-27T15:00:00.000Z'),
  ],
}

const projects = {
  projects: [
    { projectId: 'p_launch', kind: 'drive', driveId: 'p_launch', parentId: null, name: 'Launch', role: 'owner', created: '2026-10-02T09:00:00.000Z', updated: '2026-11-28T15:20:42.000Z', url: 'https://app.slatebox.com/projects/p_launch' },
    { projectId: 'f_design', kind: 'folder', driveId: 'p_launch', parentId: 'p_launch', depth: 1, name: 'Design', role: 'owner', created: '2026-10-03T09:00:00.000Z', updated: '2026-11-20T00:00:00.000Z', url: 'https://app.slatebox.com/projects/p_launch/f_design' },
    { projectId: 'p_launch2', kind: 'drive', driveId: 'p_launch2', name: 'Launch party', role: 'editor', created: '2026-11-02T09:00:00.000Z', updated: '2026-11-21T00:00:00.000Z' },
  ],
}

const recipes = {
  recipes: [{ instanceId: 'ri_8Kd1', recipeId: 'github-architect', projectId: 'p_launch', name: 'Architecture map', state: 'active', mine: true, created: '2026-11-01T00:00:00.000Z' }],
}

const runs = {
  runs: [
    { runId: 'run_43', state: 'running', created: '2026-11-28T18:00:00.000Z', startedAt: '2026-11-28T18:00:01.000Z', finishedAt: null, durationMs: null },
    { runId: 'run_42', state: 'done', created: '2026-11-28T17:00:00.000Z', startedAt: '2026-11-28T17:00:04.000Z', finishedAt: '2026-11-28T17:00:12.000Z', durationMs: 8123, stats: { slatesChanged: ['q8Zt3LmP'] } },
    { runId: 'run_41', state: 'failed', created: '2026-11-28T16:00:00.000Z', finishedAt: '2026-11-28T16:00:09.000Z', durationMs: 9000, error: { code: 'github_unavailable' } },
  ],
  next: null,
}

const runFinishedEvent = {
  id: 'evt_5Hq2', type: 'run.finished', at: '2026-11-28T17:00:12.000Z', project: { id: 'p_launch' },
  instance: { id: 'ri_8Kd1', recipeId: 'github-architect', name: 'Architecture map' }, run: { id: 'run_42', trigger: { kind: 'schedule' } },
  data: { state: 'done', durationMs: 8123, stats: { ops: 3 }, slatesChanged: ['q8Zt3LmP'] },
}

const runFailedEvent = {
  id: 'evt_9Zz1', type: 'run.failed', at: '2026-11-28T16:00:09.000Z', project: { id: 'p_launch' },
  instance: { id: 'ri_8Kd1', recipeId: 'github-architect', name: 'Architecture map' }, run: { id: 'run_41', trigger: { kind: 'schedule' } },
  data: { name: 'Error', status: 503, code: 'github_unavailable' },
}

module.exports = { slates, teamSlates, comments, boardSlate, singleBoardSlate, plainSlate, tasks, projects, recipes, runs, runFinishedEvent, runFailedEvent }
