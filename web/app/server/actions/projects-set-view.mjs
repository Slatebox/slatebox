// How a person lists a project's slates: grid, list or large pictures, the sort, and whether the
// folder tree shows. Kept per person and project (projects.get answers it as view); the last one set
// is the default for the person's other projects. Named projects.view.set: an action of its own namespace.
import { defineAction } from './registry.mjs'
import { projectIdInput, projectsOf } from './project-schemas.mjs'
import { PROJECT_SORTS, PROJECT_VIEWS } from '../projects/core.mjs'

const viewProperties = {
  view: { type: 'string', enum: [...PROJECT_VIEWS], description: 'grid (pictures), list (rows), large (bigger pictures with descriptions) or path (a course\'s path of steps, where the project is a course).' },
  sort: { type: 'string', enum: [...PROJECT_SORTS] },
  dir: { type: 'string', enum: ['asc', 'desc'] },
  tree: { type: 'boolean', description: 'Show the folder tree beside the slates.' },
  nested: { type: 'boolean', description: 'List the slates in its folders too.' },
}

export default defineAction({
  id: 'projects.view.set',
  title: 'Set project view',
  description:
    'Choose how you list a project\'s slates: view, sort and folder tree. On its page: view (grid, list, large), sort (updated, name, created, owner) and dir, the folder tree (tree) and whether subfolders\' slates show (nested). Kept for you in that project, and the default for your other projects. projects.get answers it as view.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  changesNoSlate: true,
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'PUT', path: '/projects/{projectId}/view', operationId: 'setProjectView' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, ...viewProperties },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { projectId: { type: 'string' }, ...viewProperties },
    required: ['projectId', 'view', 'sort', 'dir', 'tree', 'nested'],
  },
  audit: { off: 'a person\'s own view of a project, not team activity' },
  tool: { name: 'set_project_view', title: 'Choose how a project lists its slates', description: 'Choose grid, list or large pictures, the sort and the folder tree for one of the person\'s projects.' },
  async handler(principal, input, { deps }) {
    const { projectId, ...view } = input
    return projectsOf(deps).setView(principal, projectId, view)
  },
})
