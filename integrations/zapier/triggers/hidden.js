'use strict'

// The hidden triggers behind the dropdowns (slates, projects, boards, lanes, notes, recipes).

const { call, enc, cut } = require('../lib/api')
const { readSlate, boardsOf } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

const hidden = (key, noun, perform, extra = {}) => ({
  key,
  noun,
  display: { label: `List ${noun}s`, description: `Lists ${noun.toLowerCase()}s for a dropdown.`, hidden: true },
  operation: { perform, sample: samples[key], ...extra },
})

async function slates(z) {
  const [mine, team] = await Promise.all([
    call(z, { path: '/slates', params: { scope: 'mine', limit: 100 } }),
    call(z, { path: '/slates', params: { scope: 'team', limit: 100 } }).catch(() => ({ slates: [] })),
  ])
  const seen = new Set()
  const out = []
  for (const row of [...(mine.slates || []), ...(team.slates || [])]) {
    if (seen.has(row.shareId)) continue
    seen.add(row.shareId)
    out.push({ id: row.shareId, name: row.name || row.shareId })
  }
  return out
}

/** Every project and folder you can see, with folders named "Project › Folder". */
async function listProjects(z) {
  const data = await call(z, { path: '/projects' })
  const rows = data.projects || []
  const names = Object.fromEntries(rows.map((row) => [row.projectId, row.name]))
  return rows.map((row) => shape.project(row, names))
}

async function projects(z) {
  return (await listProjects(z)).map(({ id, path }) => ({ id, path }))
}

async function boards(z, bundle) {
  if (!bundle.inputData.share_id) return []
  const slate = await readSlate(z, bundle.inputData.share_id)
  return boardsOf(slate).map((board) => ({ id: board.id, title: board.title || board.id }))
}

async function lanes(z, bundle) {
  if (!bundle.inputData.share_id) return []
  const slate = await readSlate(z, bundle.inputData.share_id)
  const all = boardsOf(slate)
  const board = bundle.inputData.board_id ? all.find((b) => b.id === bundle.inputData.board_id) : all[0]
  return (board?.lanes || []).map((lane) => ({ id: lane.id, label: lane.label || lane.id }))
}

// Zapier asks for page 0, 1, 2… of a dropdown; Slatebox pages notes with a cursor. Walk the
// cursors from the start to the page asked for (a dropdown rarely goes past a few pages).
const NOTE_PAGES_MAX = 20

async function notes(z, bundle) {
  if (!bundle.inputData.share_id) return []
  const page = Math.min(Number(bundle.meta?.page) || 0, NOTE_PAGES_MAX)
  let cursor
  for (let at = 0; ; at += 1) {
    const data = await call(z, {
      path: `/slates/${enc(bundle.inputData.share_id)}`,
      params: { fields: 'text', limit: 100, cursor },
    })
    if (at === page) return (data.nodes || []).map((node) => ({ id: node.id, label: cut(node.text, 60) || `(note ${node.id})` }))
    if (!data.nextCursor) return []
    cursor = data.nextCursor
  }
}

async function recipes(z, bundle) {
  if (!bundle.inputData.project_id) return []
  const data = await call(z, { path: `/projects/${enc(bundle.inputData.project_id)}/recipes` })
  return (data.recipes || []).map((row) => ({ id: row.instanceId, name: row.name || row.recipeId }))
}

module.exports = {
  slate_list: hidden('slate_list', 'Slate', slates),
  project_list: hidden('project_list', 'Project', projects),
  board_list: hidden('board_list', 'Board', boards),
  lane_list: hidden('lane_list', 'Lane', lanes),
  note_list: hidden('note_list', 'Note', notes, { canPaginate: true }),
  recipe_list: hidden('recipe_list', 'Recipe', recipes),
  listProjects,
}
