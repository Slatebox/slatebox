// Every MongoDB collection the app's code names (test support): made with new Mongo.Collection('x'), read with
// .collection('x'), or listed in a COLLECTIONS constant. → Map(name → [files])
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))

export function appSources() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'web/app/server', 'web/app/imports', 'enterprise'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((path) => /\.(m?js|jsx)$/.test(path) && !/\.test\./.test(path))
  return new Map(files.map((path) => [path, readFileSync(root + path, 'utf8')]))
}

export function collectionsNamed(sources = appSources()) {
  const found = new Map()
  const add = (name, path) => found.set(name, [...new Set([...(found.get(name) || []), path])])
  for (const [path, text] of sources) {
    const code = text.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line)).join('\n')
    for (const [, , name] of code.matchAll(/(?:Mongo\.Collection|\.collection|\bcollection)\(\s*(['"`])([A-Za-z][A-Za-z0-9_.]*)\1/g)) add(name, path)
    if (/const raw = \(name\) => /.test(code)) for (const [, name] of code.matchAll(/\braw\(\s*'([A-Za-z]\w*)'/g)) add(name, path)
    // const LIVE_COLLECTIONS = Object.freeze({ usage: 'liveUsage', ... }), const EVENTS_COLLECTION = 'x'
    for (const [, body] of code.matchAll(/const \w*COLLECTIONS = Object\.freeze\(\{([^}]*)\}\)/g)) for (const [, name] of body.matchAll(/\w+: '(\w+)'/g)) add(name, path)
    for (const [, name] of code.matchAll(/const \w*COLLECTION = '(\w+)'/g)) add(name, path)
  }
  return found
}
