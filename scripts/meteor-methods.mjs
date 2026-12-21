// Every Meteor method the app's server defines, by name, read from the source (MIT, test support). The action registry
// lists its own methods; this finds the rest, the older ones a person's screen calls directly, so
// scripts/agent-coverage.test.mjs can hold each to a row. Nothing runs: the files are parsed.
//   Meteor.methods({ 'a.b'() {} })            the key itself
//   Meteor.methods({ [NAMES.x]: ... })        a constant, in this file or in the one it is imported from
//   const method = {}; method[NAMES.x] = ...  the same, filled in first (server/methods/*.js)
// A name that cannot be read is in `unread`, and the test fails on it: a new way of writing one is taught here.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'

const DIRS = ['web/app/server', 'web/app/imports', 'enterprise']
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.name === 'node_modules' || entry.name.startsWith('.') ? [] : entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])

/** { methods: [{ name, file }], unread: ['file:line', ...] } for the app at `root`. */
export function meteorMethods(root) {
  const { parse } = createRequire(join(root, 'web/app/package.json'))('@babel/parser')
  const modules = new Map()
  const load = (file) => {
    if (!modules.has(file)) modules.set(file, parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] }).program)
    return modules.get(file)
  }
  const fileOf = (from, spec) => {
    const base = spec.startsWith('/') ? join(root, 'web/app', spec) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
    return base && ['', '.js', '.mjs', '.jsx', '/index.js', '/index.mjs'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
  }
  const bare = (node) => (node?.type === 'CallExpression' && node.callee.property?.name === 'freeze' ? bare(node.arguments[0]) : node)
  // what a top-level name of a module stands for: [node, the file it is written in]
  const named = (file, name, depth = 0) => {
    if (depth > 6) return null
    for (const top of load(file).body) {
      const said = top.type === 'ExportNamedDeclaration' || top.type === 'ExportDefaultDeclaration' ? top.declaration ?? top : top
      if (said.type === 'VariableDeclaration') for (const one of said.declarations) if (one.id.name === name && one.init) return [bare(one.init), file]
      if (top.type === 'ExportDefaultDeclaration' && name === 'default') return top.declaration.type === 'Identifier' ? named(file, top.declaration.name, depth + 1) : [bare(top.declaration), file]
      for (const spec of top.specifiers ?? []) {
        const here = top.type === 'ImportDeclaration' ? spec.local.name : spec.exported?.name
        if (here !== name) continue
        const there = spec.type === 'ImportDefaultSpecifier' ? 'default' : (spec.imported?.name ?? spec.local.name)
        if (!top.source) return named(file, there, depth + 1)
        const next = fileOf(file, top.source.value)
        return next ? named(next, there, depth + 1) : null
      }
    }
    return null
  }
  // the value of NAMES.a.b, 'text' or NAME
  const value = (node, file) => {
    if (node.type === 'StringLiteral') return [node, file]
    if (node.type === 'TemplateLiteral' && !node.expressions.length) return [{ type: 'StringLiteral', value: node.quasis[0].value.cooked }, file]
    if (node.type === 'ObjectExpression') return [node, file]
    if (node.type === 'Identifier') { const found = named(file, node.name); return found && value(...found) }
    if (node.type !== 'MemberExpression') return null
    const owner = value(node.object, file)
    const key = node.computed ? node.property.value : node.property.name
    const prop = owner?.[0].properties?.find((one) => (one.key?.name ?? one.key?.value) === key)
    return prop ? value(bare(prop.value), owner[1]) : null
  }
  const methods = []
  const unread = []
  const add = (key, computed, file) => {
    const name = computed ? value(key, file)?.[0] : { type: 'StringLiteral', value: key.name ?? key.value }
    const at = relative(root, file)
    if (name?.type === 'StringLiteral') methods.push({ name: name.value, file: at })
    else unread.push(`${at}:${key.loc.start.line}`)
  }
  const visit = (node, file, bags) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((one) => visit(one, file, bags))
    const defines = node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.object.name === 'Meteor' && node.callee.property.name === 'methods'
    if (defines) {
      const given = node.arguments[0]
      if (given?.type === 'ObjectExpression') given.properties.forEach((one) => (one.key ? add(one.key, one.computed, file) : unread.push(`${relative(root, file)}:${one.loc.start.line}`)))
      else if (given?.type === 'Identifier') bags.add(given.name)
      else unread.push(`${relative(root, file)}:${node.loc.start.line}`)
    }
    for (const [key, child] of Object.entries(node)) if (key !== 'loc' && child && typeof child === 'object') visit(child, file, bags)
  }
  const filled = (node, file, bags) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((one) => filled(one, file, bags))
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' && bags.has(node.left.object.name)) add(node.left.property, node.left.computed, file)
    if (node.type === 'VariableDeclarator' && bags.has(node.id.name) && bare(node.init)?.type === 'ObjectExpression') bare(node.init).properties.forEach((one) => one.key && add(one.key, one.computed, file))
    for (const [key, child] of Object.entries(node)) if (key !== 'loc' && child && typeof child === 'object') filled(child, file, bags)
  }
  for (const file of DIRS.flatMap((dir) => walk(join(root, dir))).filter((path) => /\.m?jsx?$/.test(path) && /Meteor\.methods\(/.test(readFileSync(path, 'utf8')))) {
    const bags = new Set()
    visit(load(file), file, bags)
    if (bags.size) filled(load(file), file, bags)
  }
  return { methods, unread }
}
