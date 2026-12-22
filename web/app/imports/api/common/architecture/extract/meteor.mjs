// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A Meteor app's surface, by name: the methods it defines (the keys of its methods object, which
// Meteor apps name "area.action"), its publications, its Mongo collections (new Mongo.Collection) and
// the HTTP paths it serves (WebApp.connectHandlers / handlers.use). Names only, never code.

export const match = (path) => /\.(?:[cm]?[jt]sx?)$/.test(path)

const uniq = (list) => [...new Set(list)].sort()

export function extract(path, text) {
  if (!/\bMeteor\b|\bMongo\.Collection\b|\bWebApp\b/.test(text)) return {}
  const methods = []
  if (/\bMeteor\.methods\s*\(/.test(text)) {
    // keys of the methods object: 'area.action': or 'area.action'( or async 'area.action'(
    for (const m of text.matchAll(/^[^\S\r\n\u2028\u2029]*(?:async\s+)?['"`]([A-Za-z][\w-]*(?:[./][\w-]+)+)['"`]\s*(?::|\()/gm)) methods.push(m[1])
    // [CONSTANTS.methods.area.action]: a constant's path names the method's area and action
    for (const m of text.matchAll(/\[\s*(?:[\w$]+\.)*methods\.([A-Za-z]\w*)\.([A-Za-z]\w*)\s*\]\s*(?::|\()/g)) methods.push(`${m[1]}.${m[2]}`)
  }
  const publications = [...text.matchAll(/\bMeteor\.publish\(\s*['"`]([\w./-]+)['"`]/g)].map((m) => m[1])
  const collections = [...text.matchAll(/\bnew\s+Mongo\.Collection\(\s*['"`]([\w.-]+)['"`]/g)].map((m) => m[1])
  const http = [...text.matchAll(/\b(?:WebApp\.(?:connectHandlers|rawConnectHandlers|handlers)|handlers)\.(?:use|get|post|put|delete)\(\s*['"`](\/[\w./:-]*)['"`]/g)].map((m) => m[1])
  const meteor = {}
  if (methods.length) meteor.methods = uniq(methods)
  if (publications.length) meteor.publications = uniq(publications)
  if (collections.length) meteor.collections = uniq(collections)
  if (http.length) meteor.http = uniq(http)
  return Object.keys(meteor).length ? { meteor } : {}
}
