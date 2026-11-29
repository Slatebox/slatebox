'use strict'

// What each Slatebox record looks like in a Zap: snake_case keys, an `id` Zapier deduplicates
// on, and a link to open the slate.

const { slateUrl } = require('./api')

const slate = (row) => ({
  id: row.shareId,
  share_id: row.shareId,
  name: row.name,
  description: row.description || '',
  visibility: row.visibility,
  owner: row.owner,
  project_id: row.projectId || null,
  created: row.created ?? null,
  updated: row.updated ?? null,
  url: row.url || slateUrl(row.shareId),
})

const slateOutputFields = [
  { key: 'id', label: 'Slate ID' },
  { key: 'share_id', label: 'Share ID' },
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'visibility', label: 'Visibility' },
  { key: 'owner', label: 'Owner (you, team or someone)' },
  { key: 'project_id', label: 'Project ID' },
  { key: 'created', label: 'Created', type: 'datetime' },
  { key: 'updated', label: 'Last Edited', type: 'datetime' },
  { key: 'url', label: 'Slate URL' },
]

const comment = (row, shareId) => ({
  id: row.commentId,
  note_id: row.noteId,
  author: row.author,
  text: row.text,
  resolved: Boolean(row.resolved),
  created: row.created ?? null,
  share_id: shareId,
  slate_url: slateUrl(shareId),
})

const commentOutputFields = [
  { key: 'id', label: 'Comment ID' },
  { key: 'note_id', label: 'Note ID' },
  { key: 'author', label: 'Author' },
  { key: 'text', label: 'Comment' },
  { key: 'resolved', label: 'Resolved', type: 'boolean' },
  { key: 'created', label: 'Created', type: 'datetime' },
  { key: 'share_id', label: 'Slate ID' },
  { key: 'slate_url', label: 'Slate URL' },
]

const lastLog = (task) => {
  const log = Array.isArray(task.log) ? task.log : []
  return log.length ? log[log.length - 1].text : ''
}

const agentTask = (task) => ({
  id: `${task.id}:${task.status}`,
  task_id: task.id,
  status: task.status,
  text: task.text,
  asked_by: task.askedBy,
  assignee: task.assignee,
  result: lastLog(task),
  created_at: task.createdAt ?? null,
  updated_at: task.updatedAt ?? null,
  share_id: task.shareId,
  slate_url: slateUrl(task.shareId),
})

const agentTaskOutputFields = [
  { key: 'id', label: 'Event ID' },
  { key: 'task_id', label: 'Task ID' },
  { key: 'status', label: 'Status' },
  { key: 'text', label: 'Request' },
  { key: 'asked_by', label: 'Asked By' },
  { key: 'assignee', label: 'Assigned To' },
  { key: 'result', label: 'Result' },
  { key: 'created_at', label: 'Created', type: 'datetime' },
  { key: 'updated_at', label: 'Updated', type: 'datetime' },
  { key: 'share_id', label: 'Slate ID' },
  { key: 'slate_url', label: 'Slate URL' },
]

const project = (row, names = {}) => ({
  id: row.projectId,
  name: row.name,
  path: row.kind === 'folder' && row.parentId && names[row.parentId] ? `${names[row.parentId]} › ${row.name}` : row.name,
  kind: row.kind === 'drive' ? 'project' : row.kind,
  role: row.role,
  created: row.created ?? null,
  updated: row.updated ?? null,
  url: row.url || null,
})

const projectOutputFields = [
  { key: 'id', label: 'Project ID' },
  { key: 'name', label: 'Name' },
  { key: 'path', label: 'Full Name' },
  { key: 'kind', label: 'Kind (project or folder)' },
  { key: 'role', label: 'Your Role' },
  { key: 'created', label: 'Created', type: 'datetime' },
  { key: 'updated', label: 'Updated', type: 'datetime' },
  { key: 'url', label: 'Project URL' },
]

module.exports = {
  slate, slateOutputFields, comment, commentOutputFields, agentTask, agentTaskOutputFields, project, projectOutputFields,
}
