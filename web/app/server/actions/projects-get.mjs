// One project or folder: what it is, the caller's role, the folders in it and the way up to its drive.
import { defineAction } from './registry.mjs'
import { projectIdInput, projectOutput, projectsOf } from './project-schemas.mjs'

export default defineAction({
  id: 'projects.get',
  title: 'Get project',
  description:
    'Read a project or folder: your role, its folders, path and counts. It answers its name, your role, the folders directly in it, the folders above it and how many slates it holds. A drive link\'s key (linkKey, the part after /p/) opens a project shared by link.',
  toolset: 'projects',
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}', operationId: 'getProject' } },
  input: {
    type: 'object',
    properties: {
      projectId: projectIdInput,
      linkKey: { type: 'string', minLength: 16, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The key of a link to the project (/p/<key>). Not used by tokens.' },
    },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ...projectOutput.properties,
      path: { type: 'array', items: { type: 'object', properties: { projectId: { type: 'string' }, name: { type: 'string' } }, required: ['projectId', 'name'] } },
      folders: { type: 'array', items: { type: 'object', properties: { projectId: { type: 'string' }, name: { type: 'string' }, depth: { type: 'integer' } }, required: ['projectId', 'name'] } },
      driveFolders: {
        type: 'array',
        description: 'Every folder in the project (the drive), at any depth, with the slates directly in it (slateCount) and in it and its folders (totalCount); managed: a recipe keeps it.',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'string' }, parentId: { type: 'string' }, name: { type: 'string' }, depth: { type: 'integer' },
            slateCount: { type: 'integer', minimum: 0 }, totalCount: { type: 'integer', minimum: 0 }, managed: { type: 'boolean' },
          },
          required: ['projectId', 'parentId', 'name'],
        },
      },
      slateCount: { type: 'integer', minimum: 0 },
      totalCount: { type: 'integer', minimum: 0, description: 'Slates in it and its folders.' },
      view: {
        type: 'object',
        description: 'How you list its slates (projects.view.set).',
        properties: { view: { type: 'string' }, sort: { type: 'string' }, dir: { type: 'string' }, tree: { type: 'boolean' }, nested: { type: 'boolean' } },
      },
      ownerName: { type: 'string' },
      sharedByLink: { type: 'boolean', description: 'Anyone with the project\'s link can open it (and its slates).' },
      course: {
        type: ['object', 'null'],
        description: 'The project is a course (Slatebox Learn): its title, published version and how many steps. learn.progress reads it whole.',
        properties: { title: { type: 'string' }, version: { type: 'integer' }, steps: { type: 'integer' } },
      },
    },
    required: [...projectOutput.required, 'path', 'folders', 'slateCount'],
  },
  tool: { name: 'get_project', title: 'Read a project', description: 'Read one of the person\'s projects or folders: its folders, its place in the project and the person\'s role.' },
  async handler(principal, input, { deps }) {
    return projectsOf(deps).get(principal, input.projectId, { linkKey: input.linkKey || null })
  },
})
