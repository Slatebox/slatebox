// Tidy a project: move up to 100 of its slates between its folders in one go (the project page's
// drag and drop, its Move to… and the Undo after either; agents through the same action). Every
// slate and every place it goes are in the project projectId belongs to, so who can open a slate
// never changes and nothing is held for a yes: putting a slate in a project, or taking it out, is
// projects.moveSlate. All or nothing (server/projects/core.mjs moveSlates). It is part of organizing a project
// (projects.organize.*), a tool-only namespace (client-render.mjs TOOL_ONLY_TOOLSETS).
import { defineAction } from './registry.mjs'
import { projectIdInput, projectsOf } from './project-schemas.mjs'
import { shareIdInput } from './slate-schemas.mjs'

export default defineAction({
  id: 'projects.organize.moveSlates',
  title: 'Move slates between folders',
  description:
    'Move up to 100 slates between the folders of one project, all or none. Each slate is in the project (or one of its folders) and goes to a folder of it or the project itself (projectId). Its owner may move it as an editor of the project; a manager may move anyone\'s. Who can open the slates does not change. A move with from is made only if the slate is still there (an undo). One refused move refuses all, each refused slate named in details.refused with its code (not_found, outside_project, slate_changed, forbidden). To put a slate in a project or take it out, use projects.moveSlate.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/slates/move', operationId: 'moveProjectSlates' } },
  input: {
    type: 'object',
    properties: {
      projectId: { ...projectIdInput, description: 'The project (or any folder of it) the slates are tidied in.' },
      moves: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            shareId: shareIdInput,
            projectId: { ...projectIdInput, description: 'The folder it goes in, or the project itself.' },
            from: { ...projectIdInput, description: 'Move it only if it is still here.' },
          },
          required: ['shareId', 'projectId'],
          additionalProperties: false,
        },
      },
    },
    required: ['projectId', 'moves'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      projectId: { type: 'string', description: 'The project.' },
      moved: { type: 'integer', minimum: 0 },
      slates: {
        type: 'array',
        items: {
          type: 'object',
          properties: { shareId: { type: 'string' }, from: { type: 'string' }, projectId: { type: 'string' }, moved: { type: 'boolean' } },
          required: ['shareId', 'from', 'projectId', 'moved'],
        },
      },
    },
    required: ['projectId', 'moved', 'slates'],
  },
  tool: { name: 'move_slates', title: 'Move slates between folders', description: 'Move slates between the folders of one of the person\'s projects, all or none.' },
  async handler(principal, input, { deps }) {
    return projectsOf(deps).moveSlates(principal, input.projectId, input.moves)
  },
})
