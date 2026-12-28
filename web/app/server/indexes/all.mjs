// Every declared index, in the order they are made. A new index goes in one of these files, never in a
// createIndex call elsewhere (scripts/index-sites.test.mjs).
import launch from './launch.mjs'
import publications from './publications.mjs'
import projects from './projects.mjs'
import slateApi from './slate-api.mjs'
import sweeps from './sweeps.mjs'
import learn from './learn.mjs'
import startup from './startup.mjs'
import slates from './slates.mjs'
import email from './email.mjs'
import messages from './messages.mjs'
import repoMaps from './repo-maps.mjs'
import accounts from './accounts.mjs'
import roster from './roster.mjs'
import installs from './installs.mjs'
import shapes from './shapes.mjs'
import designs from './designs.mjs'
import sound from './sound.mjs'
import imports from './imports.mjs'
import sharedLinks from './shared-links.mjs'

export const INDEX_GROUPS = Object.freeze({ launch, publications, projects, slateApi, sweeps, learn, startup, slates, messages, email, repoMaps, accounts, roster, installs, shapes, designs, sound, imports, sharedLinks })
export const ALL_INDEXES = Object.freeze(Object.values(INDEX_GROUPS).flat())
