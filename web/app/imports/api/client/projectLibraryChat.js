// "Add the retro to project Launch" in chat: the library item and the project the words name, and a copy of the item
// in that project (projects.items.add), with no agent call. Only a project this person can add to (an editor
// or more) and an item close to the words count: anything else answers null, and the message goes on as usual.
import projectsApi from './projects'
import libraryApi from './library'
import { atLeast } from '../common/project-roles.mjs'
import { addedWords, pickLibraryItem, pickProject, readAddToProjectRequest } from '../common/project-items.mjs'

/** → { reply, shareId, projectId } once added, or null when the message is not this request (or names nothing here). */
export async function addLibraryItemFromChat(message) {
  const asked = readAddToProjectRequest(message)
  if (!asked) return null
  const projects = (await projectsApi.list({}).catch(() => null))?.projects || []
  const project = pickProject(projects.filter((p) => atLeast(p.role, 'editor')), asked.project)
  if (!project) return null
  const found = await libraryApi.list({ q: asked.item.slice(0, 100), limit: 12 }).catch(() => null)
  const item = pickLibraryItem(found?.items, asked.item)
  if (!item) return null
  const made = await projectsApi.addLibraryItem({ projectId: project._id, itemId: item.id })
  return { reply: addedWords({ name: made.name, projectName: project.name, kind: made.kind }), shareId: made.shareId, projectId: project._id }
}
