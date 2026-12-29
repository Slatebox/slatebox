// The page's side of Ask Slatebox's facilitation and slate controls: the context facilitation-run.mjs gets.
// call: the registry action as a Meteor method (the same action MCP, exec and /api/v1 run). local: what only
// this page does: its own Undo and Redo (the corner pill's), and drawing a settings change it saved, as the
// Slate settings panel draws its own (the engine's update_slate on the live canvas, sent to the room; follow
// me as the panel's package).
import { Meteor } from 'meteor/meteor'
import executeSlateOperations from './executeSlateOperations'
import { commentOptions } from '../../ui/components/comment-calls.mjs'
import { callForTeam } from '../../ui/common/page-team'
import { pageProjectKey } from './pageProjectKey'
import { engineSettingChanges } from '../common/chat-intents/facilitation-words.mjs'

const liveSlate = () => (typeof window === 'undefined' ? null : window.slate ?? null)

function drawSettings(changes) {
  const slate = liveSlate()
  if (!slate) return
  const engine = engineSettingChanges(changes)
  if (Object.keys(engine).length) {
    executeSlateOperations({ slate, plan: { message: 'Slate settings', operations: [{ kind: 'update_slate', changes: engine }] } })
      .catch((error) => console.error('Unable to draw the slate settings', error))
  }
  if (changes.followMe !== undefined && slate.collab) {
    const pkg = { type: 'onSlateFollowMeChanged', data: { followMe: changes.followMe } }
    slate.collab.invoke(pkg)
    slate.collab.send(pkg)
  }
}

// typed: false for words the person did not type (a starter, a library entry, the voice agent): nothing saves before a click.
export function facilitationContext({ shareId, board, readNodes, readSelection, typed = true }) {
  const nodes = () => { try { return JSON.parse(readNodes()) } catch { return board?.nodes || [] } }
  const selected = readSelection?.()
  return {
    shareId,
    typed,
    // (the brand kit is that of the team this page shows)
    call: (actionId, input) => (actionId === 'brand.apply' ? callForTeam(actionId, input) : Meteor.callAsync(actionId, input, ...commentOptions(actionId, pageProjectKey()))),
    // whether this person may remove other people's comments here (the drawer asks the same: CommentDrawer)
    removesOthers: async () => {
      const slateId = liveSlate()?.options?.id ?? board?._id
      if (!slateId || !Meteor.userId()) return false
      const projectKey = pageProjectKey()
      return Meteor.callAsync('comments.mayRemoveOthers', { slateId, ...(projectKey && { projectKey }) })
    },
    now: () => new Date(),
    slate: { name: board?.options?.name || liveSlate()?.options?.name || '', nodes: nodes(), projectId: board?.projectId ?? null, options: liveSlate()?.options ?? board?.options ?? {} },
    selection: selected?.noteId ? { noteId: selected.noteId } : null,
    local: {
      undo: () => { const slate = liveSlate(); if (!slate?.undo) return false; slate.undo(); return true },
      redo: () => { const slate = liveSlate(); if (!slate?.redo) return false; slate.redo(); return true },
      applySettings: drawSettings,
      leaveSlate: () => { if (typeof window !== 'undefined') window.location.assign('/') },
    },
  }
}
