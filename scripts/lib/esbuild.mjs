// The esbuild a browser check bundles its page with (MIT, test support). The app has none of its own: it comes with the engine
// under test (a checkout linked at web/app/node_modules/slateboxjs, as the build box's suite links it), or with an install here.
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('../../', import.meta.url)), APP = join(REPO, 'web/app')

/** The esbuild program, or undefined. more: other node_modules folders to look in, after the repo's and the app's. */
export function findEsbuild(...more) {
  const engine = join(APP, 'node_modules/slateboxjs')
  return [join(REPO, 'node_modules'), join(APP, 'node_modules'), ...more, existsSync(engine) && join(realpathSync(engine), 'node_modules')]
    .filter(Boolean).map((modules) => join(modules, '.bin/esbuild')).find((path) => existsSync(path))
}
