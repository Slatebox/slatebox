// Public addresses that self-hosted installs chose to share (server/installs/hostnames-core.mjs): one that is not
// sent again goes by itself. A self-hosted install keeps none, so its index stays on an empty collection.
import { HOSTNAME_DAYS } from '../installs/hostnames-core.mjs'

export default [
  ['installHostnames', { at: 1 }, { expireAfterSeconds: HOSTNAME_DAYS * 86400 }],
]
