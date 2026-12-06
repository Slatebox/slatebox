// A recipes world for Sync to GitHub's service tests (MIT, test support): the real keeper
// (github-mermaid-sync), a recipe that keeps a diagram and a board (test-graph), Living architecture:
// infrastructure's manifest, and helpers that make a recipe as if its first run had made its slates.
import githubMermaidSync from '../../../enterprise/recipes/github-mermaid-sync/index.mjs'
import { manifest as infraManifest } from '../../../enterprise/recipes/github-infrastructure/manifest.mjs'
import * as testGraph from './test-graph.mjs'
import { createRecipeWorld } from '../../fakes/recipe-world.mjs'

const idle = async () => ({ desired: { slates: [] }, writes: [], summary: 'idle' })

export function repoSyncWorld({ repoCheck = null, via = 'cloud' } = {}) {
  const w = createRecipeWorld({
    via,
    recipes: [{ manifest: testGraph.manifest, run: testGraph.run }, githubMermaidSync, { manifest: infraManifest, run: idle }],
    vendors: { github: { tree: async () => ({ sha: 'abc1234', nodes: [], edges: [] }) } },
    ...(repoCheck && { repoCheck }),
  })
  if (via !== 'cloud') w.state.installEnabled = true
  const drives = { ana: w.projects.addDrive({ ownerId: 'ana', name: 'Ana' }), ben: w.projects.addDrive({ ownerId: 'ben', name: 'Ben' }) }
  /** A recipe of who's, on, with the slates its first run made (role → slate name). */
  async function made(who, { recipeId = 'test-graph', config = { repo: 'acme/api' }, slates = { map: 'Service map', changes: 'What changed' }, name } = {}) {
    let instanceId
    if (recipeId === 'test-graph') ({ recipe: { instanceId } } = await w.service.create(w.person(who), drives[who], { recipeId, config, ...(name && { name }) }))
    else {
      instanceId = `${recipeId}-${who}-${Math.random().toString(36).slice(2, 7)}`
      await w.store.instances.insertOne({ _id: instanceId, recipeId, recipeVersion: 1, projectId: drives[who], ownerId: who, orgId: null, name: name || recipeId, config, triggers: [{ kind: 'manual' }], match: {}, state: 'draft', applyMode: 'suggest', firstRunKept: false, watchSlates: [], slateSaves: [], cursor: {}, slateMap: {}, failures: 0, lastRun: null, colorIndex: 0, created: new Date(), updated: new Date(), rev: 0 })
    }
    const slateMap = {}
    for (const [role, slateName] of Object.entries(slates)) {
      const slate = await w.projects.api.createSlate(who, drives[who], { name: slateName, source: 'recipe' })
      slateMap[role] = slate.slateId
    }
    await w.store.instances.updateOne({ _id: instanceId }, { $set: { slateMap, state: 'active', firstRunKept: true } })
    return instanceId
  }
  const keepers = () => w.store.instances.find({ recipeId: 'github-mermaid-sync' }).toArray()
  const instance = (id) => w.store.instances.findOne({ _id: id })
  return { w, drives, made, keepers, instance }
}
