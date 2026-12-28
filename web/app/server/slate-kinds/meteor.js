// The Meteor side of server/slate-kinds: the kinds of the slates a list holds, over the app's collections.
import { Projects, SlatePresentations, Slates } from '../../imports/api/common/models'
import { recipeHooks } from '../recipes-hooks.mjs'
import { createSlateKinds } from './core.mjs'

export const slateKinds = createSlateKinds({
  slates: Slates.rawCollection(),
  presentations: SlatePresentations.rawCollection(),
  // A recipe belongs to a project or a folder of it, and puts its slates in folders under that: every folder of the
  // projects these slates are in is asked for.
  async keptByRecipes({ projectIds, userId }) {
    const places = Projects.rawCollection()
    const roots = projectIds.length ? (await places.find({ _id: { $in: projectIds } }, { projection: { rootId: 1 } }).toArray()).map((folder) => folder.rootId ?? folder._id) : []
    const folders = roots.length ? await places.find({ rootId: { $in: [...new Set(roots)] } }, { projection: { _id: 1 } }).toArray() : []
    return recipeHooks.keptSlates({ projectIds: [...new Set([...projectIds, ...folders.map((folder) => folder._id)])], userId })
  },
})
