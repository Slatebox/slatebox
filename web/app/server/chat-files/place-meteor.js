// What a message asks for that no agent has to think about (place.mjs): a picture put on the slate, a table's rows drawn, a
// diagram imported. No model is asked and nothing is counted, so it works without a key too. A picture is a preview like any
// other (Keep, Discard); a table and a diagram arrive as the import's own suggestions, with theirs.
import { Meteor } from 'meteor/meteor'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { drawImport } from '../actions/slate-diagram-import.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { filesRefusal, messageFiles } from './meteor'
import { refuseFile } from './kinds.mjs'
import { placement, tableModel } from './place.mjs'

const used = (rows, say) => rows.map(({ _id, name }) => ({ id: _id, name, used: true, ...(say && { say }) }))

/**
 * null when the message asks more than that. Else a preview to keep (preview: with its writes, for the caller to hold) or
 * a reply (reply: what was drawn as suggestions). previewPlan: the conversation's; registry, deps: the app's.
 */
export async function placeMessageFiles({ rows, message, board, shareId, id, principal, userId, pageId, previewPlan, registry, deps, sessionAuthorize }) {
  const found = placement(message, rows)
  if (!found) return null
  const user = await Meteor.users.findOneAsync({ _id: userId })
  // as when it is attached (meteor.js mayAttach), asked again: their school may have turned the agent off since
  const refused = !found.diagrams.length && isStudentAccount(user) ? await filesRefusal(user) : null
  if (refused) throw refused
  if (found.pictures.length) {
    const made = await messageFiles.asPictures(rows, userId, { nodes: board.nodes, pageId })
    if (!made) throw new Meteor.Error('busy', 'Too many photos added in the last hour. Try again later.')
    const preview = await previewPlan({ principal, shareId, board, message, id, plan: made.plan, labels: made.labels })
    return { preview: { ...preview, files: used(rows) } }
  }
  const person = principalFromUser(user, API_TOKEN_SCOPES)
  const [row] = rows
  const answer = (reply) => ({ reply: { id, mode: 'draw', format: 'drawing', provider: 'direct', reply, suggested: true, labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], files: used(rows) } })
  if (found.diagrams.length) {
    const { body } = await messageFiles.inPlace(rows, userId, async () => registry.run(person, 'slates.importDiagram', { shareId, fileName: row.name, format: row.format, suggest: true }, { inPage: true, file: await messageFiles.bytesOf(row) }))
    return answer(body.message)
  }
  const [{ table, empty }] = await messageFiles.inPlace(rows, userId, () => messageFiles.read(rows))
  if (empty || !table?.sheets.length) throw refuseFile('file-broken', row.name, { message: `Nothing is written in "${row.name}".` })
  const { model, say } = tableModel(table, row.name)
  const ctx = { deps: { ...deps, authorizeTokenForSlate: sessionAuthorize }, mode: 'save', now: () => new Date(), idempotencyKey: null, inPage: true }
  const { body } = await drawImport(person, { shareId, suggest: true }, model, { format: 'table', label: 'table', fileName: row.name }, ctx)
  return answer(body.outcome === 'suggested' ? `${say} Keep it, or discard it.` : say)
}
