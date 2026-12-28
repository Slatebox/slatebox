// What the pages outside <App/> can reach (test support). web/app/client/main.jsx draws them itself, as routes beside
// <App/>: InitSubscriptions is not there, so nothing subscribes to the account's team fields and nothing tells the page
// which team it shows (imports/ui/common/page-team.js). A page that has to name a team there asks the server for it.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const ui = join(app, 'imports/ui/')
const file = (path) => ['', '.js', '.jsx', '.mjs', '/index.js', '/index.jsx', '/index.mjs'].map((end) => path + end).find((one) => existsSync(one) && statSync(one).isFile())
const code = (path) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const SPEC = /(?:\bfrom|\bimport|\bimport\(|\bslicedImport\(\s*module,)\s*['"](\.{1,2}\/[^'"]+|\/imports\/[^'"]+)['"]/g
const named = (path) => [...code(path).matchAll(SPEC)].map(([, spec]) => file(spec.startsWith('/') ? join(app, spec) : join(dirname(path), spec))).filter((one) => one && /\.(m?js|jsx)$/.test(one))

/** The parts of imports/ui that client/main.jsx names itself, all but <App/>. */
export const outsidePages = () => named(join(app, 'client/main.jsx')).filter((path) => path.startsWith(ui) && path !== join(ui, 'App.jsx'))

/** Every module they reach, what loads later included: Map of its path in imports/ui (or from web/app) → its code without comments. */
export function reachedOutside() {
  const found = new Map()
  const queue = outsidePages()
  while (queue.length) {
    const path = queue.pop()
    const name = path.startsWith(ui) ? relative(ui, path) : relative(app, path)
    if (found.has(name)) continue
    found.set(name, code(path))
    queue.push(...named(path))
  }
  return found
}
