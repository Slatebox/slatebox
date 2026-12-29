// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Can this server still answer a page of the previous release? A page that is open when a release goes out may keep running
// its own code for hours (docs/releasing.md, "Pages that are still open"), and its calls go to the new server.
//
//   node --import ./scripts/enterprise-resolve.mjs scripts/previous-page.mjs [--from <sha that is live>] [--json]
//
// Reads both versions from their source (the previous one from git; the newest v* tag unless --from says) and names every
// call the previous page's code has that this server no longer defines, or takes less of:
// - gone: a Meteor method, an action or a subscription is not defined any more;
// - stricter: an action's input schema refuses something it took;
// - look: the check() of a plain method changed, or a subscription's. Only a person can say whether the old call still passes.
// What it cannot see: a changed answer, and a rule inside the code a method calls. A finding that is fine is written down in
// scripts/previous-page-accepted.json with why; an entry that finds nothing any more fails, so the list stays short. The next app
// release stamps the entry with its version ({ release, why }): it excuses pages older than that and no others, and the release
// after it takes it out (scripts/release.mjs acceptedAfter).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ACCEPTED_FILE as ACCEPTED, acceptedFor } from './release.mjs'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SERVER = ['web/app/server', 'enterprise', 'web/app/imports']
const PAGE = ['web/app/client', 'web/app/imports', 'enterprise/client', 'enterprise/common']
// Where a call is defined under a name only the running server has. Each is read another way: the actions from their registry
// (actionsOf), a subscription made with makePublication where that is called, enterprise methods where they are added.
const ELSEWHERE = new Set(['web/app/server/actions/mount.js: methods', 'web/app/server/common/makePublication.js: publish({ [name]: fn })', 'web/app/server/common/makePublication.js: publish(name)', 'web/app/server/enterprise.js: enterpriseHost.methods',
  'web/app/server/enterprise-loader.mjs: methods[name]', 'web/app/server/enterprise-loader.mjs: Object.fromEntries(Object.entries(map || {}).map(([name, fn]'])
const { parse } = createRequire(join(ROOT, 'web/app/package.json'))('@babel/parser')

const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((entry) => (
  entry.name === 'node_modules' ? [] : entry.isDirectory() ? walk(join(dir, entry.name)) : /\.(js|jsx|mjs)$/.test(entry.name) ? [join(dir, entry.name)] : []))
const each = (node, visit) => {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach((one) => each(one, visit)); return }
  if (typeof node.type === 'string') visit(node)
  for (const [key, value] of Object.entries(node)) if (value && typeof value === 'object' && key !== 'loc' && !key.endsWith('Comments')) each(value, visit)
}

/** The source of one tree, its constants resolved across files. */
function reader(root) {
  const app = join(root, 'web/app')
  const files = new Map()
  const load = (path) => {
    if (files.has(path)) return files.get(path)
    const code = readFileSync(path, 'utf8')
    const { program } = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
    const file = { path, code, program, consts: new Map(), imports: new Map(), exports: new Map(), from: [] }
    files.set(path, file)
    for (const statement of program.body) {
      if (statement.type === 'ImportDeclaration') {
        for (const one of statement.specifiers) file.imports.set(one.local.name, { source: statement.source.value, name: one.type === 'ImportDefaultSpecifier' ? 'default' : one.type === 'ImportNamespaceSpecifier' ? '*' : one.imported.name ?? one.imported.value })
      }
      const declared = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
      if (declared?.type === 'VariableDeclaration') declared.declarations.forEach((one) => { if (one.id.type === 'Identifier') file.consts.set(one.id.name, one.init) })
      if (declared?.type === 'FunctionDeclaration') file.consts.set(declared.id.name, declared)
      if (statement.type === 'ExportDefaultDeclaration') file.exports.set('default', statement.declaration)
      if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) statement.specifiers.forEach((one) => file.exports.set(one.exported.name ?? one.exported.value, statement.source ? { reexport: statement.source.value, name: one.local.name } : one.local))
      if (statement.type === 'ExportAllDeclaration') file.from.push(statement.source.value)
    }
    return file
  }
  const find = (from, source) => {
    const base = source.startsWith('.') ? resolve(dirname(from), source) : source.startsWith('/enterprise/') ? join(root, source) : /^\/(server|imports|client)\//.test(source) ? join(app, source) : null
    const path = base && ['', '.js', '.mjs', '.jsx', '/index.js', '/index.mjs'].map((end) => base + end).find((one) => /\.(js|mjs|jsx)$/.test(one) && existsSync(one))
    return path ? load(path) : null
  }
  const exported = (file, name, depth) => {
    if (!file || depth > 12) return null
    const own = file.exports.get(name)
    if (own?.reexport) return exported(find(file.path, own.reexport), own.name, depth + 1)
    if (own) return value(own, file, depth + 1) // eslint-disable-line no-use-before-define
    if (file.consts.has(name)) return value(file.consts.get(name), file, depth + 1) // eslint-disable-line no-use-before-define
    for (const source of file.from) { const found = exported(find(file.path, source), name, depth + 1); if (found) return found }
    return null
  }
  /** What an expression stands for: { node, file }, its names followed; null when that cannot be read. */
  const value = (node, file, depth = 0) => {
    if (!node || depth > 12) return null
    if (node.type === 'Identifier') {
      if (file.consts.has(node.name)) return value(file.consts.get(node.name), file, depth + 1)
      const from = file.imports.get(node.name)
      if (!from) return null
      const target = find(file.path, from.source)
      return from.name === '*' ? target && { namespace: target } : exported(target, from.name, depth + 1)
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.object.name === 'Object' && node.callee.property.name === 'freeze') return value(node.arguments[0], file, depth + 1)
    if (node.type === 'MemberExpression') {
      const held = value(node.object, file, depth + 1)
      const key = node.computed ? textOf(node.property, file, depth + 1) : node.property.name // eslint-disable-line no-use-before-define
      if (held?.namespace) return exported(held.namespace, key, depth + 1)
      if (held?.node?.type !== 'ObjectExpression') return null
      const property = held.node.properties.findLast((one) => one.type !== 'SpreadElement' && nameOf(one, held.file, depth + 1) === key) // eslint-disable-line no-use-before-define
      return property ? value(property.shorthand ? property.key : property.value ?? property, held.file, depth + 1) : null
    }
    // a function of ours that makes the thing: what it returns
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
      const made = value(node.callee, file, depth + 1)
      const body = /Function/.test(made?.node?.type ?? '') ? made.node.body : null
      const given = body?.type === 'BlockStatement' ? body.body.findLast((one) => one.type === 'ReturnStatement')?.argument : body
      if (given?.type === 'ObjectExpression') return { node: given, file: made.file }
    }
    return { node, file }
  }
  const textOf = (node, file, depth = 0) => {
    const found = value(node, file, depth)
    if (found?.node?.type === 'StringLiteral') return found.node.value
    if (found?.node?.type === 'TemplateLiteral') {
      const parts = found.node.expressions.map((one) => textOf(one, found.file, depth + 1))
      return parts.every((part) => typeof part === 'string') ? found.node.quasis.map((one, i) => one.value.cooked + (parts[i] ?? '')).join('') : null
    }
    return null
  }
  const nameOf = (property, file, depth) => (property.computed ? textOf(property.key, file, depth) : property.key.name ?? property.key.value)
  return { load, value, textOf, nameOf, files }
}

const squash = (code) => code.replace(/\s+/g, ' ').replace(/,\s*([}\])])/g, '$1').trim()
/** The check() calls written in a method: what it takes, as far as its own code says. */
const checksOf = (node, file) => {
  const found = []
  each(node, (one) => { if (one.type === 'CallExpression' && one.callee.name === 'check') found.push(squash(file.code.slice(one.start, one.end))) })
  return found.join('; ')
}

/** Every plain Meteor method and subscription the server code of `root` defines: Map name -> { kind, checks }; and what could not be read. */
export function definedCalls(root) {
  const { load, value, textOf, nameOf } = reader(root)
  const calls = new Map()
  const unread = []
  const add = (kind, name, node, file) => { calls.set(`${kind} ${name}`, { kind, name, checks: node ? checksOf(node, file) : '' }) }
  for (const path of SERVER.flatMap((dir) => walk(join(root, dir)))) {
    if (!/Meteor\.(methods|publish)\(|\.addMethods\(|makePublication\(/.test(readFileSync(path, 'utf8'))) continue
    const file = load(path)
    // onSlates as teams/working-on.mjs exports it keeps every name and what each method takes: what is inside is read (as scripts/meteor-methods.mjs does)
    const inside = (node, at) => {
      const from = node?.type === 'CallExpression' && node.arguments.length === 1 ? at.imports.get(node.callee.name) : null
      return from?.name === 'onSlates' && /\/teams\/working-on\.mjs$/.test(from.source) ? node.arguments[0] : node
    }
    const object = (node, at = file, kind = 'method', depth = 0) => {
      const held = value(inside(node, at), at)
      if (held?.node?.type !== 'ObjectExpression' || depth > 5) { unread.push(`${path.slice(root.length + 1)}: ${squash(file.code.slice(node.start, node.end)).slice(0, 60)}`); return }
      for (const one of held.node.properties) {
        if (one.type === 'SpreadElement') { object(one.argument, held.file, kind, depth + 1); continue }
        const name = nameOf(one, held.file)
        if (typeof name !== 'string') { unread.push(`${path.slice(root.length + 1)}: [${squash(held.file.code.slice(one.key.start, one.key.end))}]`); continue }
        const body = one.type === 'ObjectMethod' ? { node: one, file: held.file } : value(one.value, held.file)
        add(kind, name, body?.node, body?.file)
      }
    }
    each(file.program, (node) => {
      if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' && node.left.computed && /^methods?$/i.test(node.left.object.name ?? '')) {
        const name = textOf(node.left.property, file)
        const body = value(node.right, file)
        if (typeof name === 'string') add('method', name, body?.node, body?.file)
        else unread.push(`${path.slice(root.length + 1)}: ${squash(file.code.slice(node.left.start, node.left.end))}`)
      }
      if (node.type !== 'CallExpression') return
      const callee = node.callee.type === 'MemberExpression' ? `${node.callee.object.name}.${node.callee.property.name}` : node.callee.name
      if (callee === 'Meteor.methods' || callee?.endsWith('.addMethods')) object(node.arguments[0])
      if ((callee === 'Meteor.publish' || callee === 'makePublication') && node.arguments[0].type !== 'NullLiteral') {
        const name = textOf(node.arguments[0], file)
        const body = value(node.arguments[1], file)
        if (typeof name === 'string') add('subscription', name, body?.node, body?.file)
        else unread.push(`${path.slice(root.length + 1)}: publish(${squash(file.code.slice(node.arguments[0].start, node.arguments[0].end)).slice(0, 50)})`)
      }
    })
  }
  return { calls, unread: [...new Set(unread)].filter((one) => !ELSEWHERE.has(one)) }
}

/** Every piece of text in quotes in the page's code: a call is in the page only if its name is. */
export function pageWords(root) {
  const words = new Set()
  for (const path of PAGE.flatMap((dir) => walk(join(root, dir)))) for (const [, , word] of readFileSync(path, 'utf8').matchAll(/(['"`])([A-Za-z][\w.:-]{2,80})\1/g)) words.add(word)
  return words
}

/** The actions a page may call, with their input schemas: read in a process of its own, as each tree builds them. */
export function actionsOf(root) {
  const code = `const { fullRegistry } = await import(${JSON.stringify(pathToFileURL(join(root, 'scripts/advertised-surface.mjs')).href)})
    const registry = fullRegistry('cloud')
    process.stdout.write(JSON.stringify({ components: registry.components, actions: Object.fromEntries(registry.list().filter((a) => a.mounts.ddp).map((a) => [a.id, a.input ?? {}])) }), () => process.exit(0))`
  return JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--import', pathToFileURL(join(root, 'scripts/enterprise-resolve.mjs')).href, '--input-type=module', '-e', code], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }))
}

const list = (value) => (value === undefined ? null : [].concat(value))
/** What `next` refuses of what `was` took: words, one per difference. Schemas as the registry keeps them (JSON Schema). */
export function stricter(was, next, { old = {}, now = {}, at = 'input', depth = 0 } = {}) {
  const follow = (schema, components) => { let found = schema; for (let i = 0; i < 9 && found?.$ref; i += 1) { const parts = found.$ref.split('/').slice(1); found = parts.reduce((o, k) => o?.[k], { components }) ?? components[parts.at(-1)] ?? components.schemas?.[parts.at(-1)] } return found ?? {} }
  const a = follow(was, old)
  const b = follow(next, now)
  if (depth > 14) return []
  const go = (x, y, where) => stricter(x, y, { old, now, at: where, depth: depth + 1 })
  const ways = (schema) => schema.anyOf ?? schema.oneOf
  if (ways(a)) return ways(a).flatMap((one) => go(one, b, at))
  if (ways(b)) { const tries = ways(b).map((one) => go(a, one, at)); return tries.some((one) => !one.length) ? [] : [`${at}: no form it takes fits what it took`] }
  const found = []
  const types = list(b.type)
  if (types && !(list(a.type) ?? ['anything']).every((one) => types.includes(one) || (one === 'integer' && types.includes('number')))) found.push(`${at}: takes ${types.join(' or ')}, took ${(list(a.type) ?? ['anything']).join(' or ')}`)
  const values = b.enum ?? (b.const !== undefined ? [b.const] : null)
  if (values) {
    const had = a.enum ?? (a.const !== undefined ? [a.const] : null)
    const lost = had?.filter((one) => !values.includes(one))
    if (!had) found.push(`${at}: takes only named values`)
    else if (lost.length) found.push(`${at}: no longer takes ${lost.join(', ')}`)
  }
  for (const [limit, tighter] of [['maxLength', (x, y) => y < x], ['maximum', (x, y) => y < x], ['maxItems', (x, y) => y < x], ['maxProperties', (x, y) => y < x], ['minLength', (x, y) => y > x], ['minimum', (x, y) => y > x], ['minItems', (x, y) => y > x]]) {
    const usual = limit.startsWith('max') ? Infinity : limit === 'minimum' ? -Infinity : 0
    if (b[limit] !== undefined && tighter(a[limit] ?? usual, b[limit])) found.push(`${at}: ${limit} is ${b[limit]}, was ${a[limit] ?? 'none'}`)
  }
  if (b.pattern !== undefined && b.pattern !== a.pattern) found.push(`${at}: its pattern changed`)
  if (b.format !== undefined && b.format !== a.format) found.push(`${at}: its format changed`)
  for (const name of b.required ?? []) if (!(a.required ?? []).includes(name)) found.push(`${at}.${name}: needed now`)
  if (b.additionalProperties === false && (a.type === 'object' || a.properties) && a.additionalProperties !== false) found.push(`${at}: refuses fields it does not name`)
  for (const [name, schema] of Object.entries(a.properties ?? {})) {
    if (b.properties?.[name]) found.push(...go(schema, b.properties[name], `${at}.${name}`))
    else if (b.additionalProperties === false) found.push(`${at}.${name}: no longer taken`)
  }
  if (a.items && b.items) found.push(...go(a.items, b.items, `${at}[]`))
  else if (b.items && Object.keys(b.items).length && list(a.type)?.includes('array')) found.push(`${at}[]: says what it holds now`)
  return found
}

/** The findings: { kind: 'gone' | 'stricter' | 'look', name, why }, for what the previous page's code names. */
export function compare(before, after, words) {
  const found = []
  const has = (kind, name) => after.calls.has(`${kind} ${name}`) || (kind === 'method' && name in after.actions.actions)
  for (const { kind, name, checks } of before.calls.values()) {
    if (!words.has(name)) continue
    const next = after.calls.get(`${kind} ${name}`)
    if (!has(kind, name)) found.push({ kind: 'gone', name, why: `${kind} no longer defined` })
    else if (!next ? checks : next.checks && next.checks !== checks) found.push({ kind: 'look', name, why: next ? `its check() was: ${checks || 'none'}; is: ${next.checks}` : `an action now; its check() was: ${checks}` })
  }
  for (const [name, input] of Object.entries(before.actions.actions)) {
    if (!words.has(name)) continue
    if (!has('method', name)) found.push({ kind: 'gone', name, why: 'action no longer defined for the app' })
    else if (after.actions.actions[name]) stricter(input, after.actions.actions[name], { old: before.actions.components, now: after.actions.components }).forEach((why) => found.push({ kind: 'stricter', name, why }))
    else found.push({ kind: 'look', name, why: 'a plain method now' })
  }
  return found
}

/** Reads the source of `ref` into a folder of its own, and answers what `read(folder)` does. */
export function withRelease(ref, read, { root = ROOT } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-previous-page-'))
  try {
    const tar = execFileSync('git', ['archive', '--format=tar', ref, 'scripts', 'package.json', 'packages', 'enterprise', 'web/app/server', 'web/app/imports', 'web/app/client', 'web/app/package.json'], { cwd: root, maxBuffer: 1 << 30 })
    execFileSync('tar', ['-xf', '-', '-C', dir], { input: tar })
    for (const modules of ['node_modules', 'web/app/node_modules']) if (existsSync(join(root, modules))) symlinkSync(join(root, modules), join(dir, modules))
    return read(dir)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
/** The commit `ref` names, or an error that says it is not here: never another release instead. */
export function commitOf(ref, root = ROOT) {
  if (!ref || ref.startsWith('-')) throw new Error('--from needs the tag or sha of the release that is live.')
  try { return git(root, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`) } catch { throw new Error(`${ref} is not in this clone, so nothing was compared. Fetch it, then run this again.`) }
}
/** The newest v* tag, and on the tagged commit itself the one before it: a release compared with itself says nothing. */
export function previousRelease(root = ROOT) {
  const tag = (at) => git(root, 'describe', '--tags', '--match', 'v*', '--abbrev=0', at)
  const newest = tag('HEAD')
  return commitOf(newest, root) === commitOf('HEAD', root) ? tag('HEAD^') : newest
}
const surface = (root) => ({ ...definedCalls(root), actions: actionsOf(root) })

/** The entries about a page of version `from`; one of a release that page already has excuses nothing. */
export const acceptedHere = (accepted, from) => Object.fromEntries(Object.entries(accepted).filter(([, entry]) => acceptedFor(entry, from)))
/** What stands: findings nobody accepted, and entries that find nothing. */
export const judged = (all, accepted) => ({
  findings: all.filter((one) => !Object.hasOwn(accepted, one.name)),
  stale: Object.keys(accepted).filter((name) => !all.some((one) => one.name === name)),
})

export function check({ from = previousRelease(), root = ROOT } = {}) {
  const { before, words, version } = withRelease(commitOf(from, root), (dir) => ({
    before: surface(dir), words: pageWords(dir), version: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version,
  }), { root })
  const after = surface(root)
  const accepted = acceptedHere(JSON.parse(readFileSync(join(root, ACCEPTED), 'utf8')), version)
  const all = compare(before, after, words)
  return {
    from, calls: [...before.calls.values()].filter((one) => words.has(one.name)).length + Object.keys(before.actions.actions).filter((name) => words.has(name)).length,
    unread: [...new Set([...before.unread, ...after.unread])],
    ...judged(all, accepted),
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const at = process.argv.indexOf('--from')
  let result
  try { result = check(at > 0 ? { from: process.argv[at + 1] ?? '' } : {}) } catch (error) { console.error(`previous-page: ${error.message}`); process.exit(2) }
  if (!result.calls) { console.error(`previous-page: no call of a page from ${result.from} could be read, so nothing was compared.`); process.exit(2) }
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 1))
  else {
    result.findings.forEach((one) => console.log(`${one.kind.padEnd(9)} ${one.name}: ${one.why}`))
    result.stale.forEach((name) => console.log(`${ACCEPTED} names ${name}, and nothing about it changed`))
    result.unread.forEach((one) => console.log(`could not be read: ${one}`))
    console.log(`${result.calls} calls of a page from ${result.from}; ${result.findings.length} this server may not answer as it did.`)
  }
  // (an exception nobody needs any more is said, and the tests ask for it to go; it never stops a ship)
  process.exit(result.findings.length || result.unread.length ? 1 : 0)
}
