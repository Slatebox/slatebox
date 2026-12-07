// Library items in a project: add a slate, infographic, smart component or presentation from the library to a
// project (a copy, made in the project or one of its folders), and list what a project holds by kind. Adding needs
// an editor of the project (place.mjs, the check every new slate meets); listing, any role in it.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { projectIdInput, projectsOf } from './project-schemas.mjs'
import { itemRef, versionInput } from './library-schemas.mjs'
import { PROJECT_ITEM_KINDS } from '../../imports/api/common/project-items.mjs'

const kindOutput = { type: 'string', enum: [...PROJECT_ITEM_KINDS], description: 'slate (an infographic is a slate), component (a smart component\'s board) or presentation.' }
const libraryRefOutput = {
  type: 'object',
  description: 'The library item it was added from, and the version (rev).',
  properties: { itemId: { type: 'string' }, kind: kindOutput, rev: { type: 'integer' } },
  required: ['itemId', 'kind', 'rev'],
}

export const projectsAddLibraryItem = defineAction({
  id: 'projects.items.add',
  title: 'Add library item to project',
  description:
    'Add an item from the shared library to a project: a slate, an infographic (its plan and look come along), a smart component (a new slate holding its board) or a presentation (with its deck). It is a copy, a new slate of yours in the project, or in folderId, one of its folders; the library item is not changed. The copy remembers the item and version it came from (libraryRef). Only an editor of the project may add (403 forbidden for a viewer or commenter). Recipes are added from their own page, integrations from Connect an integration. Preview first to see what it adds.',
  toolset: 'organize',
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/items', operationId: 'addLibraryItemToProject' } },
  input: {
    type: 'object',
    properties: {
      projectId: projectIdInput,
      itemId: itemRef,
      folderId: { ...projectIdInput, description: 'A folder of the project to put it in (the project itself by default).' },
      version: versionInput,
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (the item\'s title by default).' },
    },
    required: ['projectId', 'itemId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: ['string', 'null'], description: 'The new slate (null in a preview).' },
      revision: { type: 'integer' },
      itemId: { type: 'string' },
      version: { type: 'integer' },
      kind: kindOutput,
      name: { type: 'string' },
      projectId: { type: 'string', description: 'The project or folder it is in.' },
      url: { type: ['string', 'null'] },
    },
    required: ['shareId', 'itemId', 'version', 'kind', 'projectId'],
  },
  tool: {
    name: 'add_library_item_to_project',
    title: 'Add a library item to a project',
    description: 'Copy a slate, infographic, smart component or presentation from the shared library into one of the person\'s projects (or a folder of it), as a new slate there.',
  },
  async handler(principal, input, { deps, mode }) {
    const user = await deps.loadUser(principal.userId)
    if (!user) throw problem(404, 'not_found', 'Project not found or unavailable.')
    const token = principal.kind === 'agent'
    if (input.folderId && input.folderId !== input.projectId) {
      const access = projectsOf(deps).access
      const [drive, folderDrive] = await Promise.all([access.driveOf(input.projectId), access.driveOf(input.folderId)])
      if (!drive || !folderDrive || drive._id !== folderDrive._id) throw problem(404, 'not_found', 'That folder is not in this project.')
    }
    const placement = await deps.placeSlate(user, input.folderId || input.projectId, { token })
    const made = await deps.library.addToProject(principal, input, { placement, mode })
    return { ...made, url: made.shareId ? new URL(`/canvas/${made.shareId}`, deps.appOrigin()).href : null }
  },
})

export const projectsListItems = defineAction({
  id: 'projects.items.list',
  title: 'List project items',
  description:
    'List what a project holds, newest first, each with its kind: slate, infographic, component (a smart component\'s board) or presentation, and the library item it was added from (libraryRef) when it came from the library. kind lists that kind only. Anyone with a role in the project may, a drive link\'s holder too (linkKey).',
  toolset: 'organize',
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}/items', operationId: 'listProjectItems' } },
  input: {
    type: 'object',
    properties: {
      projectId: projectIdInput,
      kind: kindOutput,
      nested: { type: 'boolean', default: true, description: 'Include what its folders hold.' },
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      linkKey: { type: 'string', minLength: 16, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The key of a link to the project (/p/<key>). Not used by tokens.' },
    },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            shareId: { type: 'string' },
            name: { type: 'string' },
            kind: kindOutput,
            libraryRef: libraryRefOutput,
            owner: { type: 'string', enum: ['you', 'someone'] },
            projectId: { type: 'string' },
            updated: { type: ['string', 'null'] },
            url: { type: 'string' },
          },
          required: ['shareId', 'name', 'kind', 'owner', 'projectId', 'url'],
        },
      },
    },
    required: ['items'],
  },
  tool: { name: 'list_project_items', title: 'List what a project holds', description: 'List the slates, infographics, smart components and presentations in one of the person\'s projects, by kind, with each one\'s link.' },
  async handler(principal, input, { deps }) {
    const rows = await projectsOf(deps).listItems(principal, input.projectId, { kind: input.kind ?? null, nested: input.nested !== false, limit: input.limit ?? 50, linkKey: input.linkKey || null })
    const origin = deps.appOrigin()
    return {
      items: rows.map((row) => ({
        shareId: row.shareId,
        name: row.options?.name || '',
        kind: row.kind,
        ...(row.libraryRef?.itemId && { libraryRef: { itemId: row.libraryRef.itemId, kind: row.libraryRef.kind, rev: row.libraryRef.rev } }),
        owner: row.userId === principal.userId ? 'you' : 'someone',
        projectId: row.projectId,
        updated: row.lastSaved ? new Date(row.lastSaved).toISOString() : null,
        url: new URL(`/canvas/${row.shareId}`, origin).href,
      })),
    }
  },
})

export default [projectsAddLibraryItem, projectsListItems]
