'use strict'

// Input fields more than one step uses, and the reads behind the board and lane dropdowns.

const { call, enc } = require('./api')

const slateField = (extra = {}) => ({
  key: 'share_id',
  label: 'Slate',
  required: true,
  dynamic: 'slate_list.id.name',
  search: 'find_slate.id',
  altersDynamicFields: true,
  helpText: 'Choose a slate, or map a Slate ID from an earlier step.',
  ...extra,
})

const projectField = (extra = {}) => ({
  key: 'project_id',
  label: 'Project',
  required: false,
  dynamic: 'project_list.id.path',
  search: 'find_project.id',
  altersDynamicFields: true,
  ...extra,
})

const noteField = (extra = {}) => ({
  key: 'note_id',
  label: 'Note',
  required: false,
  dynamic: 'note_list.id.label',
  helpText: 'Choose a note on the slate you picked.',
  ...extra,
})

const boardField = (extra = {}) => ({
  key: 'board_id',
  label: 'Board',
  required: false,
  dynamic: 'board_list.id.title',
  altersDynamicFields: true,
  helpText: 'Needed only when the slate has more than one board.',
  ...extra,
})

const laneField = (extra = {}) => ({
  key: 'lane_id',
  label: 'Lane',
  required: false,
  dynamic: 'lane_list.id.label',
  helpText: 'A lane (column) of the board you picked.',
  ...extra,
})

/** The slate with its boards (each with lanes and cards). */
const readSlate = (z, shareId, params = {}) => call(z, { path: `/slates/${enc(shareId)}`, params: { fields: 'text', limit: 1, ...params } })

/** The slate's boards: `boards`, or its one `workshop` when an older read has no list. */
function boardsOf(slate) {
  if (Array.isArray(slate.boards) && slate.boards.length) return slate.boards
  if (slate.workshop) return [{ id: slate.workshop.id || 'main', ...slate.workshop, revision: slate.workshop.revision ?? slate.revision }]
  return []
}

/** The board a step names, or the only one. Throws a sentence a person can act on. */
function pickBoard(z, slate, boardId) {
  const boards = boardsOf(slate)
  if (!boards.length) throw new z.errors.Error('This slate has no board. Choose a slate with a board (for example a kanban, retro or pipeline).', 'no_board', 400)
  if (boardId) {
    const board = boards.find((b) => b.id === boardId)
    if (!board) throw new z.errors.Error('That board is not on this slate any more. Choose the board again.', 'board_not_found', 404)
    return board
  }
  if (boards.length > 1) throw new z.errors.Error(`This slate has ${boards.length} boards. Choose one in Board.`, 'board_required', 400)
  return boards[0]
}

module.exports = { slateField, projectField, noteField, boardField, laneField, readSlate, boardsOf, pickBoard }
