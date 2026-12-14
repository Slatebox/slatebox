// Every declared index, in the order they are made. A new index goes in one of these files, never in a
// createIndex call elsewhere (scripts/index-sites.test.mjs).
import launch from './launch.mjs'
import publications from './publications.mjs'
import projects from './projects.mjs'
import slateApi from './slate-api.mjs'
import sweeps from './sweeps.mjs'
import learn from './learn.mjs'
import startup from './startup.mjs'

export const INDEX_GROUPS = Object.freeze({ launch, publications, projects, slateApi, sweeps, learn, startup })
export const ALL_INDEXES = Object.freeze(Object.values(INDEX_GROUPS).flat())
