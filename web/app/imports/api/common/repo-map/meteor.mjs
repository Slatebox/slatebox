// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Meteor runs one code base in two places. `meteor/mongo` in the browser is a copy in the page's memory that the server
// fills, not a client of MongoDB, so only code that runs on the server shows that a part uses the database. Pure.

/** Every file one file uses, and what those use, itself first. uses: graph.mjs's list. */
function reached(start, next) {
  const all = new Set(start ? [start] : [])
  for (const f of all) for (const to of next.get(f) || []) all.add(to)
  return all
}

/**
 * The files that run only in the browser: what Meteor's client start reaches and its server start does not
 * (`meteor.mainModule` in package.json), and what lies in a folder called client, which Meteor never loads on the server.
 */
export function browserOnly({ code, uses, manifests }) {
  const apps = manifests.filter((m) => m.meteor)
  const next = new Map()
  if (apps.length) for (const u of uses) if (u.path) (next.get(u.from) || next.set(u.from, []).get(u.from)).push(u.path)
  const server = new Set(apps.flatMap((m) => [...reached(m.meteor.server, next)]))
  const client = new Set(apps.flatMap((m) => [...reached(m.meteor.client, next)]))
  return new Set(code.filter((f) => !server.has(f) && (client.has(f) || /(?:^|\/)client\//.test(f))))
}
