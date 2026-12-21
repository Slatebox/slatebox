// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Meteor runs one code base in two places. `meteor/mongo` in the browser is a copy in the page's memory that the server
// fills, not a client of MongoDB, so only code that runs on the server shows that a part uses the database. Pure.

import { dirname } from '../architecture/extract/paths.mjs'

/** Every file that some files use, and what those use, themselves first: each read once, however many apps there are. */
function reached(starts, next) {
  const all = new Set(starts.filter(Boolean))
  for (const f of all) for (const to of next.get(f) || []) all.add(to)
  return all
}

// what an app with no mainModule loads by itself: everything but `imports`, and on each side not what is named for the other
const steps = (f, dir) => (dir ? f.slice(dir.length + 1) : f).split('/').slice(0, -1)
const loadsItself = (f, dir, not) => !steps(f, dir).some((s) => s === not || /^(?:imports|public|private|tests?|node_modules)$/.test(s))

/**
 * The Meteor apps of a repository. browser(file): it runs only in the browser: what the client's start reaches and the
 * server's does not (`meteor.mainModule` in package.json, or for a side it does not name the files Meteor loads by
 * itself), and what lies in a folder called client, which Meteor never loads on the server. In an app that does not say
 * where its server starts, a folder called ui is the page's too, whoever imports it. loads(file, dir): the app there does.
 */
export function meteorApps({ code, uses, manifests, paths }) {
  const apps = new Map(manifests.filter((m) => m.meteor).map((m) => [m.dir, m.meteor]))
  for (const p of paths) {
    const at = p.match(/^(?:(.*)\/)?\.meteor\/(?:packages|release)$/)
    if (at && !apps.has(at[1] || '')) apps.set(at[1] || '', {})
  }
  if (!apps.size) apps.set('', {})
  const homes = new Map()
  const homeOf = (dir) => {
    if (!homes.has(dir)) homes.set(dir, apps.has(dir) ? dir : dir ? homeOf(dirname(dir)) : null)
    return homes.get(dir)
  }
  const next = new Map()
  for (const u of uses) if (u.path) (next.get(u.from) || next.set(u.from, []).get(u.from)).push(u.path)
  const from = (side, other) => {
    const starts = [...apps.values()].map((m) => m[side])
    for (const f of code) {
      const home = homeOf(dirname(f))
      if (home !== null && !apps.get(home)[side] && loadsItself(f, home, other)) starts.push(f)
    }
    return reached(starts, next)
  }
  const server = from('server', 'client')
  const client = from('client', 'server')
  const page = (f) => {
    const home = homeOf(dirname(f))
    return home !== null && !apps.get(home).server && steps(f, home).includes('ui') && !steps(f, home).includes('server')
  }
  return {
    browser: (f) => page(f) || (!server.has(f) && (client.has(f) || /(?:^|\/)client\//.test(f))),
    loads: (f, dir) => server.has(f) || client.has(f) || /^(?:imports|client|server|both|lib)$/.test(steps(f, dir)[0] || ''),
  }
}
