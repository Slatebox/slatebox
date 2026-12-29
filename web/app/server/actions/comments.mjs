// Comments on a slate's notes, by the rules the comment drawer follows (the drawer posts, resolves
// and removes through these actions; server/methods/comments.js keeps only the deleted-note cascade):
//   read                anyone who may open the slate (a token acts as its account)
//   add, resolve        the slate's comment role: COMMENT or EDIT by its sharing (owner decision
//                       2026-11-23), never plain read access
//                       A project link opens the slate at its role for the page it was opened with (ctx.projectKey):
//                       a link for commenting or editing shows the comments, and an account posts by it; a link for
//                       viewing shows none (canReadComments, server/common/slate-access.js)
//   start               a comment on a new bubble, by the same right as add: the page's own ("Comment" in "+"), never a tool
//   remove              your own comment; the Slatebox agent's replies, by anyone who may edit; anyone's, by a person who
//                       holds "Remove comments" in the slate's team (deps.mayRemoveOthersComments), in the app only: a
//                       token, a connected app or a script removes no more than its person's own; and one whose note was deleted, by a
//                       person who may edit the slate, in the app only. The last comment of a
//                       bubble its author started takes the bubble with it
// "@Slatebox ..." in a comment asks the Slatebox agent here, on the server, whichever surface
// posted it (the drawer, REST, MCP add_comment, exec).
// slates.get counts each note's comments; these read and write the comments themselves.
import { createHash } from 'node:crypto'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateboxRequest } from '../../imports/api/common/agent-mention.mjs'
import { audit } from '../audit/recorder.mjs'
import { cardIds } from '../../imports/api/common/notes-back.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { addBubblePlan, bubbleOptions, removeBubblePlan } from '../../imports/api/common/comment-bubble.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { TASK_LIMITS } from '../agents/agentTasks.mjs'
import { leftOutOfRead } from '../common/slate-for-reader.mjs'
import { madeThrough } from '../connections/connection-id.mjs'

const noteId = { type: 'string', minLength: 1, maxLength: 128, description: 'The note\'s id, as slates.get gives it.' }
const commentId = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }

const comment = {
  type: 'object',
  properties: {
    commentId: { type: 'string' },
    noteId: { type: 'string' },
    author: { type: 'string' },
    yours: { type: 'boolean' },
    text: { type: 'string' },
    resolved: { type: 'boolean' },
    created: { type: ['string', 'null'] },
  },
  required: ['commentId', 'noteId', 'author', 'text', 'resolved'],
}

export const commentEntry = (row, userId) => ({
  commentId: row._id,
  noteId: row.nodeId,
  author: row.createdByUserName || '',
  yours: row.createdByUserId === userId,
  text: row.text || '',
  resolved: Boolean(row.resolved),
  created: row.timestamp ? new Date(row.timestamp).toISOString() : null,
})

const COMMENT_ROLES = ['COMMENT', 'EDIT']
const noCommentRole = () =>
  problem(403, 'comment_role_required', 'Your role on this slate does not include commenting. Ask its owner to share it with you as a commenter.')

// A token by its account's role on the slate (authorizeTokenForSlate); a signed-in page (the
// drawer) by the session's rule (deps.canComment, or the edit right where that is not given).
const loadCommenter = async (principal, input, ctx) => {
  if (principal.kind === 'person') {
    const byLink = { projectKey: ctx.projectKey, inPage: ctx.inPage === true }
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, byLink)
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    const may = found.canEdit || (ctx.deps.canComment ? await ctx.deps.canComment(found.slate, principal.userId, byLink) : false)
    if (!may) throw noCommentRole()
    ctx.access = { canEdit: Boolean(found.canEdit), role: found.canEdit ? 'EDIT' : 'COMMENT' }
    return found.slate
  }
  const slate = await loadSlate(false)(principal, input, ctx)
  if (!ctx.access?.canEdit && !COMMENT_ROLES.includes(ctx.access?.role)) throw noCommentRole()
  return slate
}

// "@Slatebox ..." asks the Slatebox agent, as the commenter, when they may edit the slate (the agent
// works with the asker's rights). The comment is kept either way; agentNote says why no task.
async function askFromComment({ principal, deps, slate, canEdit, byLink, text, nodeId, commentId }) {
  const request = slateboxRequest(text)
  const tasks = deps.agentTasks
  if (!request || !tasks?.store) return {}
  if (request.length > TASK_LIMITS.textChars) return { agentNote: `Your comment is posted. The Slatebox agent takes up to ${TASK_LIMITS.textChars} characters from a comment and this one has ${request.length.toLocaleString('en-US')}, so it was not asked. Ask it in Ask Slatebox, or in a shorter comment.` }
  if (!canEdit) return { agentNote: 'The Slatebox agent works only for people who can edit this slate, so it was not asked.' }
  // It works as the asker, without the page's project link: where only that link lets them edit, it could do nothing.
  if (byLink && !(await deps.resolveSlateForUser(slate.shareId, principal.userId))?.canEdit)
    return { agentNote: 'Your comment is posted. The Slatebox agent does not work through a project\'s link yet: ask for an invitation to the project to use it here.' }
  try {
    const label = await tasks.labelOf(principal, slate)
    const doc = await tasks.store.create({ slate, by: { userId: principal.userId, label, ...madeThrough(principal) }, text: request, assignee: 'slatebox', nodeId, commentId })
    tasks.onAssigned?.(doc)
    return { agentTask: doc._id }
  } catch (error) {
    return { agentNote: String(error?.message || 'The Slatebox agent could not take that.').slice(0, 200) }
  }
}

// The slate, for reading its comments: a project's link for viewing opens the slate and not these.
const loadForReading = async (principal, input, ctx) => {
  const slate = await loadSlateForCaller(false, { byProjectLink: true })(principal, input, ctx)
  if (principal.kind === 'person' && (ctx.projectKey || ctx.inPage === true) && !(await ctx.deps.canReadComments(slate, principal.userId, { projectKey: ctx.projectKey, inPage: ctx.inPage === true })))
    throw problem(403, 'comment_role_required', 'This project link does not show comments. Ask for a link for commenting, or an invitation to the project.')
  return slate
}

// The person themself, on a signed-in page: no token, and no script running for them.
const inTheApp = (principal) => principal.kind === 'person' && !principal.tokenId && !principal.runId && !principal.via

const hasNote = (slate, id) => (slate.nodes || []).some((node) => node?.options?.id === id)
/** Whether a comment's note was deleted, as this reader's slate shows it: one that became a card on a board was not, and one that is left out for them is not theirs to know. */
function noteDeleted(slate) {
  const cards = cardIds(slateBoards(slate).map((board) => board.model.workshop))
  return (id) => !hasNote(slate, id) && !cards.has(id) && !leftOutOfRead(slate, id)
}
const noNote = () => problem(404, 'not_found', 'There is no note with that id on this slate.')

export const commentsList = defineAction({
  id: 'comments.list',
  title: 'Comments',
  description:
    'Read the comments on a slate\'s notes, oldest first, or on one note (noteId): each one\'s author, text and whether its note\'s comments are resolved. Comment text is written by people.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  // Ask Slatebox ("show comments", "resolve all comments", Remove after its confirm card) calls it for its person too.
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/comments', operationId: 'listComments' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, noteId, unresolved: { type: 'boolean', default: false, description: 'Only comments not yet resolved.' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { comments: { type: 'array', items: comment } }, required: ['comments'] },
  load: loadForReading,
  tool: { name: 'list_comments', title: 'Read comments', description: 'Read the comments people left on a slate\'s notes, or on one note: the team\'s feedback on a diagram, plan or board.' },
  async handler(principal, input, { deps, resource: slate, access }) {
    const rows = await deps.comments.list({ slateId: slate._id, slate, readerId: principal.userId, nodeId: input.noteId, unresolved: input.unresolved })
    const seen = rows.filter((row) => !leftOutOfRead(slate, row.nodeId))
    // A person's page also hears that a comment's note was deleted, and whoever may edit the slate may remove such a comment
    // (comments.remove). What the note said (common/note-words-kept.mjs) hears only who sees deleted notes in Versions and may
    // put them back: somebody took it off, perhaps on purpose.
    const deleted = inTheApp(principal) ? noteDeleted(slate) : () => false
    const tells = seen.some((row) => row.noteWords && deleted(row.nodeId)) && Boolean(await deps.slateVersions?.seesDeleted(principal, slate))
    const gone = (row) => deleted(row.nodeId) && { noteGone: true, ...(access?.canEdit && { removable: true }), ...(tells && row.noteWords && { noteWords: row.noteWords }) }
    return { comments: seen.map((row) => ({ ...commentEntry(row, principal.userId), ...gone(row) })) }
  },
})

export const commentsAdd = defineAction({
  id: 'comments.add',
  title: 'Comment',
  description:
    'Comment on a note, as yourself, the way the comment drawer does; needs the slate\'s comment role. The comment is shown with your name to everyone who opens the slate. "@Slatebox ..." asks the Slatebox agent (if you may edit).',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  // A retried comment answers the first instead of posting it twice.
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/comments', operationId: 'addComment' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, noteId, text: { type: 'string', minLength: 1, maxLength: 4000 } },
    required: ['shareId', 'noteId', 'text'],
    additionalProperties: false,
  },
  output: {
    ...comment,
    properties: {
      ...comment.properties,
      agentTask: { type: 'string', description: 'The agent task a "@Slatebox ..." comment started.' },
      agentNote: { type: 'string', description: 'Why a "@Slatebox ..." comment started no task.' },
    },
  },
  load: loadCommenter,
  // Hints for hosts (OpenAI plugin review, 2026-11-30): openWorldHint true. The comment is
  // published under the person's name to everyone the slate is shared with, live, and on a slate
  // shared by an unlisted link that is anyone holding the link: an open-ended audience the person
  // does not pick, not a closed store only they read (MCP: "may interact with an 'open world' of
  // external entities"; OpenAI: a bounded private workspace may say false, this one need not be
  // bounded). A "@Slatebox" comment also starts the Slatebox agent on the slate. destructiveHint
  // stays false: the call only adds a comment and deletes or overwrites nothing (the agent run it
  // may start is its own task, under its own holds); remove_comment, the removal, is destructive.
  tool: { name: 'add_comment', title: 'Comment on a note', description: 'Leave a comment on a note of a shared slate, under the person\'s name, where the team sees it live.', annotations: { openWorldHint: true } },
  async handler(principal, input, { deps, now, resource: slate, access, projectKey, inPage }) {
    if (!hasNote(slate, input.noteId)) throw noNote()
    return posted({ principal, deps, now, slate, access, projectKey, inPage, sent: input.text, nodeId: input.noteId, store: (row) => deps.comments.add(row) })
  },
})

// One comment posted as this person, on a note (add) or with the bubble it starts (start). store(row) → its id.
async function posted({ principal, deps, now, slate, access, projectKey, inPage, sent, nodeId, store }) {
  const text = sent.trim()
  if (!text) throw problem(400, 'invalid_request', 'Write the comment.')
  const row = {
    timestamp: now(),
    createdByUserId: principal.userId,
    createdByUserName: (await deps.userName(principal.userId)) || '',
    mentionedTeamMembers: [],
    text,
    read: false,
    priority: 5,
    slateId: slate._id,
    nodeId,
    resolved: false,
  }
  const id = await store(row)
  const asked = await askFromComment({ principal, deps, slate, canEdit: Boolean(access?.canEdit), byLink: principal.kind === 'person' && Boolean(projectKey || inPage === true), text, nodeId, commentId: id })
  return { ...commentEntry({ ...row, _id: id }, principal.userId), ...asked }
}

// Who started a bubble, kept on it: a name only the server matches to an account, as everyone on the slate is sent it.
const starter = (slateId, userId) => createHash('sha256').update(JSON.stringify(['bubble', slateId, userId])).digest('base64url').slice(0, 16)

// A bubble stored or taken away, with what goes with it (also(session)): the slate's next revision, its other notes, their
// order and its settings as they are, and the run open pages draw it from. All of it, or none.
function saveBubble({ principal, deps, now, slate, build, plan, also = async () => {} }) {
  return deps.withTransaction(async (session) => {
    let nodes = null
    const saved = await deps.saveCore.save({
      slateId: slate._id,
      actor: principal,
      source: 'comments',
      conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
      session,
      async build(current) {
        nodes = await build(current)
        return nodes && { set: { nodes } }
      },
    })
    if (!saved.saved) return
    await also(session)
    await deps.bubbleRuns.insertOne({
      _id: deps.newId(),
      userId: principal.userId,
      tokenId: principal.tokenId ?? null,
      slateId: slate._id,
      slateShareId: slate.shareId,
      idempotencyKey: null,
      revision: saved.revision,
      plan,
      userMessage: '',
      ...deps.replaced?.of(slate._id, saved.slate?.nodes, nodes),
      createdAt: now(),
      ...runKept(now()),
    }, { session })
  })
}

export const commentsStart = defineAction({
  id: 'comments.start',
  title: 'Start a comment',
  description: 'A comment on a new bubble at a place on the slate, by the comment role. The bubble and the comment are saved together.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  // the page's own: no token, tool or script starts one
  principals: ['person'],
  // a second press, or a call sent again after a drop, is answered with the first
  idempotency: 'required',
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, x: { type: 'number' }, y: { type: 'number' }, text: commentsAdd.input.properties.text },
    required: ['shareId', 'x', 'y', 'text'],
    additionalProperties: false,
  },
  output: commentsAdd.output,
  load: loadCommenter,
  async handler(principal, input, { deps, now, resource: slate, access, projectKey, inPage }) {
    const nodeId = deps.newId()
    const note = { options: { ...bubbleOptions({ id: nodeId, x: input.x, y: input.y }), startedBy: starter(slate._id, principal.userId) }, relationships: { associations: [] } }
    return posted({
      principal, deps, now, slate, access, projectKey, inPage, sent: input.text, nodeId,
      async store(row) {
        const id = deps.newId()
        try {
          await saveBubble({
            principal, deps, now, slate, plan: addBubblePlan(note),
            build: (current) => [...(current.nodes || []), note],
            also: (session) => deps.comments.addWithin({ _id: id, ...row }, session),
          })
        } catch (error) {
          if (error?.code !== 'save_refused' && error?.code !== 'slate_changed') throw error
          throw problem(409, 'slate_changed', 'The slate changed while your comment was posted. Try again.')
        }
        // open drawers list it now; the comment is stored either way
        await deps.comments.stored({ slateId: slate._id, commentId: id }).catch((error) => console.error('[comments.start]', error?.message)) // eslint-disable-line no-console
        return id
      },
    })
  },
})

// A bubble goes with its last comment when the person who started it takes back their own. Asked again as it is saved.
async function clearBubble({ principal, deps, now, slate, noteId }) {
  const bare = async (current) => {
    const note = (current.nodes || []).find((node) => node?.options?.id === noteId)
    return note?.options?.isComment === true && note.options.startedBy === starter(slate._id, principal.userId) &&
      (await deps.comments.left({ slateId: slate._id, nodeId: noteId })) === 0
  }
  if (!(await bare(slate))) return
  await saveBubble({
    principal, deps, now, slate, plan: removeBubblePlan(noteId),
    build: async (current) => ((await bare(current)) ? current.nodes.filter((node) => node?.options?.id !== noteId) : null),
  }).catch((error) => {
    // the comment is gone, as asked; a bubble that could not go with it stays, empty
    if (error?.code !== 'save_refused' && error?.code !== 'slate_changed') console.error('[comments.remove]', error?.message) // eslint-disable-line no-console
  })
}

export const commentsResolve = defineAction({
  id: 'comments.resolve',
  title: 'Resolve',
  description:
    'Mark the comments on a note resolved, or open them again (resolved: false), as the comment drawer does; needs the slate\'s comment role.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  // Ask Slatebox ("show comments", "resolve all comments", Remove after its confirm card) calls it for its person too.
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/comments/resolve', operationId: 'resolveComments' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, noteId, resolved: { type: 'boolean', default: true } },
    required: ['shareId', 'noteId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { noteId: { type: 'string' }, resolved: { type: 'boolean' }, comments: { type: 'integer' } },
    required: ['noteId', 'resolved', 'comments'],
  },
  successStatus: 200,
  load: loadCommenter,
  tool: { name: 'resolve_comments', title: 'Resolve a note\'s comments', description: 'Mark the comments on a note resolved, or open them again.' },
  async handler(principal, input, { deps, resource: slate }) {
    // (the comments on a deleted note can still be closed, by a person who sees them listed)
    if (!hasNote(slate, input.noteId) && !(principal.kind === 'person' && !leftOutOfRead(slate, input.noteId) && await deps.comments.left({ slateId: slate._id, nodeId: input.noteId }))) throw noNote()
    const comments = await deps.comments.resolve({ slateId: slate._id, nodeId: input.noteId, resolved: input.resolved })
    return { noteId: input.noteId, resolved: input.resolved, comments }
  },
})

export const commentsRemove = defineAction({
  id: 'comments.remove',
  title: 'Uncomment',
  description: 'Remove a comment you wrote on a slate (or, if you may edit it, a Slatebox agent reply).',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:delete',
  // Ask Slatebox ("show comments", "resolve all comments", Remove after its confirm card) calls it for its person too.
  principals: ['person', 'agent'],
  // destructive (destructiveHint true, reviewed 2026-12-04): the comment is deleted, not hidden,
  // and nothing brings it back, even though only its author (or an editor, for an agent reply) may.
  destructive: true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/slates/{shareId}/comments/{commentId}', operationId: 'removeComment' } },
  input: { type: 'object', properties: { shareId: shareIdInput, commentId }, required: ['shareId', 'commentId'], additionalProperties: false },
  output: { type: 'object', properties: { commentId: { type: 'string' }, removed: { type: 'boolean' } }, required: ['commentId', 'removed'] },
  successStatus: 200,
  load: loadSlateForCaller(false, { byProjectLink: true }),
  tool: { name: 'remove_comment', title: 'Remove your comment', description: 'Remove a comment the person wrote on a slate.' },
  async handler(principal, input, { deps, now, resource: slate, access, projectKey, inPage }) {
    const row = await deps.comments.get({ slateId: slate._id, commentId: input.commentId })
    if (!row) throw problem(404, 'not_found', 'There is no such comment on this slate.')
    const agentReply = row.fromAgent === true && row.createdByUserId === 'slatebox-agent'
    const own = row.createdByUserId === principal.userId || (agentReply && Boolean(access?.canEdit))
    // (one whose note was deleted hangs on nothing: whoever may edit the slate takes it away)
    const left = !own && inTheApp(principal) && Boolean(access?.canEdit) && noteDeleted(slate)(row.nodeId)
    if (!own && !left && !(inTheApp(principal) && await deps.mayRemoveOthersComments?.(principal.userId, slate)))
      throw problem(403, 'forbidden', 'Only its author can remove a comment; the Slatebox agent\'s replies, whoever may edit the slate.')
    const removed = await deps.comments.remove({ slateId: slate._id, commentId: input.commentId })
    // whose it was, when it was not their own; never its words
    if (removed) await audit.record({
      action: 'comment.removed', target: { type: 'slate', id: slate.shareId }, slateId: slate.shareId,
      ...(row.createdByUserId !== principal.userId && { details: { mode: 'other', from: row.createdByUserName || 'someone', authorId: row.createdByUserId } }),
    })
    // (someone who may no longer comment here takes back their words, and changes nothing on the slate)
    const mayComment = access?.canEdit || COMMENT_ROLES.includes(access?.role) ||
      (principal.kind === 'person' && await deps.canComment?.(slate, principal.userId, { projectKey, inPage: inPage === true }))
    if (mayComment && row.createdByUserId === principal.userId) await clearBubble({ principal, deps, now, slate, noteId: row.nodeId })
    return { commentId: input.commentId, removed: true }
  },
})

export default [commentsList, commentsAdd, commentsStart, commentsResolve, commentsRemove]
