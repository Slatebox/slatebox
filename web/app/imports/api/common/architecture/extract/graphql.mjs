// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// Moved out of enterprise/ and relicensed to MIT by Slatebox LLC on 2026-11-30, so the
// architecture GitHub Action (Slatebox/architecture-action) can use it.
//
// GraphQL SDL: the fields of Query, Mutation and Subscription (and extend type ...) are endpoints.
import { nextOf } from '../../mermaid/text-scan.mjs'
import { lineAt } from './paths.mjs'

export const match = (path) => /\.(graphqls?|gql)$/i.test(path)

const ROOTS = { Query: 'QUERY', Mutation: 'MUTATION', Subscription: 'SUBSCRIPTION' }

export function extract(path, text) {
  const source = text.replace(/#[^\n]*/g, (m) => ' '.repeat(m.length)).replace(/"""[\s\S]*?"""/g, (m) => m.replace(/[^\n]/g, ' '))
  const endpoints = []
  const opened = nextOf(source, '{')
  const closed = nextOf(source, '}')
  const types = /type\s+(Query|Mutation|Subscription)\b/g
  for (let m = types.exec(source); m; m = types.exec(source)) {
    const bodyStart = opened(types.lastIndex) + 1
    const end = bodyStart ? closed(bodyStart) : -1
    if (end < 0) break
    types.lastIndex = end + 1
    for (const f of source.slice(bodyStart, end).matchAll(/^[^\S\r\n\u2028\u2029]*(\w+)\s*[(:]/gm)) {
      endpoints.push({ method: ROOTS[m[1]], path: f[1], group: m[1], file: path, line: lineAt(text, bodyStart + f.index + f[0].indexOf(f[1])), source: 'graphql' })
    }
  }
  return endpoints.length ? { endpoints } : {}
}
