// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where a package starts and what it is, from its package.json (names only): its name, description,
// main, module and bin
// files, the file its start script runs, a Meteor app's client and server main modules, and the
// dependencies that name an outside vendor (vendor-catalog.mjs). A scan reads package.json files
// anyway (context.mjs); these facts sit beside them.
import { vendorFor } from '../vendor-catalog.mjs'
import { dirname, joinPath } from './paths.mjs'

export const match = (path) => /(?:^|\/)package\.json$/.test(path) && !/(?:^|\/)node_modules\//.test(path)

const json = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
const fileIn = (dir, file) => (typeof file === 'string' && file ? joinPath(dir, file.replace(/^\.\//, '')) : null)

export function extract(path, text) {
  const pkg = json(text)
  if (!pkg || typeof pkg !== 'object') return {}
  const dir = dirname(path)
  const entries = []
  const add = (kind, file, name) => {
    const at = fileIn(dir, file)
    if (at) entries.push({ kind, path: at, ...(name && { name: `${name}` }) })
  }
  add('main', pkg.main)
  add('module', pkg.module)
  if (typeof pkg.bin === 'string') add('bin', pkg.bin, pkg.name)
  else if (pkg.bin && typeof pkg.bin === 'object') for (const [name, file] of Object.entries(pkg.bin).sort()) add('bin', file, name)
  // "start": "node server.js" (the first file the script names)
  const start = typeof pkg.scripts?.start === 'string' ? pkg.scripts.start.match(/(?:^|\s)(?:node|tsx|ts-node|bun|deno run)\s+(?:--?\S+\s+)*([\w./-]+\.(?:[cm]?[jt]sx?))/)?.[1] : null
  if (start) add('start', start)
  const meteor = pkg.meteor?.mainModule
  if (meteor && typeof meteor === 'object') {
    add('meteor-client', meteor.client)
    add('meteor-server', meteor.server)
  }
  const deps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.peerDependencies || {}) }).sort()
  const sdks = deps.filter((d) => vendorFor({ pkg: d }))
  const out = {}
  // what it says it is (package.json description, one sentence's worth) and whether it exports
  // entry points for other code (exports, types: a library even when main is a built file)
  const description = typeof pkg.description === 'string' && pkg.description.trim() ? pkg.description.trim().replace(/\s+/g, ' ').slice(0, 300) : null
  const exportsCode = Boolean(pkg.exports || pkg.types || pkg.typings)
  // the packages it builds on, by name (the organization overview draws one repository's package
  // used by another: recipes/github-architecture/overview.mjs); at most 300
  const uses = [...new Set([...deps, ...Object.keys({ ...(pkg.devDependencies || {}), ...(pkg.optionalDependencies || {}) })])].sort().slice(0, 300)
  if (pkg.name || entries.length) out.package = { dir, ...(pkg.name && { name: `${pkg.name}` }), ...(pkg.private && { private: true }), ...(description && { description }), ...(exportsCode && { exports: true }), entries, ...(uses.length && { deps: uses }) }
  if (sdks.length) out.sdks = sdks
  return out
}
