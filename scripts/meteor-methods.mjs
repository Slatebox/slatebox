// Every Meteor method the app's server defines, by name, read from the source (MIT, test support). The action registry
// lists its own methods; this finds the rest, the older ones a person's screen calls directly, so
// scripts/agent-coverage.test.mjs can hold each to a row. Nothing runs: the files are parsed.
//   Meteor.methods({ 'a.b'() {} })            the key itself
//   Meteor.methods({ [NAMES.x]: ... })        a constant, in this file or in the one it is imported from
//   const method = {}; method[NAMES.x] = ...  the same, filled in first (server/methods/*.js)
//   Meteor.methods(onSlates({ 'a.b'() {} }))  the names inside, for onSlates of server/teams/working-on.mjs, which keeps them
// Anything else is in `unread` as file:line, and the test fails on it: a bag that is imported, comes out of a function,
// is exported, spread, copied or handed to other code (which may add to it), Meteor.methods under another name, Meteor
// handed to other code, and .methods({...}) called on anything not known to be Meteor. (const M = Meteor is read.) Silence would
// say "no method here"; a new way of writing one is taught here instead.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'

const DIRS = ['web/app/server', 'web/app/imports', 'enterprise']
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.name === 'node_modules' || entry.name.startsWith('.') ? [] : entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])

/**
 * { methods: [{ name, file }], unread: ['file:line', ...] } for the app at `root`.
 * instead: { path: source } to read those in place of the app's files (the reader's own test).
 */
export function meteorMethods(root, instead = null) {
  const sources = instead && new Map(Object.entries(instead).map(([path, text]) => [join(root, path), text]))
  const files = sources ? [...sources.keys()] : DIRS.flatMap((dir) => walk(join(root, dir))).filter((path) => /\.m?jsx?$/.test(path))
  const source = (file) => sources?.get(file) ?? readFileSync(file, 'utf8')
  const { parse } = createRequire(join(root, 'web/app/package.json'))('@babel/parser')
  const modules = new Map()
  const load = (file) => {
    if (!modules.has(file)) modules.set(file, parse(source(file), { sourceType: 'module', plugins: ['jsx'], allowImportExportEverywhere: true }).program)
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
  const at = (node, file) => `${relative(root, file)}:${node.loc.start.line}`
  const add = (key, computed, file) => {
    const name = computed ? value(key, file)?.[0] : { type: 'StringLiteral', value: key.name ?? key.value }
    if (name?.type === 'StringLiteral') methods.push({ name: name.value, file: relative(root, file) })
    else unread.push(at(key, file))
  }
  const readObject = (node, file) => node.properties.forEach((one) => (one.key ? add(one.key, one.computed, file) : unread.push(at(one, file))))
  // every node under `node`, with the nodes above it
  const each = (node, see, above = []) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((one) => each(one, see, above))
    if (node.type) see(node, above)
    const next = node.type ? [node, ...above] : above
    for (const [key, child] of Object.entries(node)) if (key !== 'loc' && !key.endsWith('Comments') && child && typeof child === 'object') each(child, see, next)
  }
  const keyOf = (node) => (node.computed ? node.property.value : node.property.name)
  const isObjectCall = (node, names) => node?.type === 'CallExpression' && /MemberExpression$/.test(node.callee.type) && node.callee.object.name === 'Object' && names.includes(node.callee.property.name)

  // Meteor.methods(bag): every name put in the bag, and `unread` for each use of it that could put in one we don't see
  const readBag = (bag, call, file) => {
    const before = methods.length + unread.length
    let declared = false
    each(load(file), (node, [parent, grand, above]) => {
      if (node.type !== 'Identifier' || node.name !== bag || parent === call) return
      if (/MemberExpression$/.test(parent.type) && parent.object === node) {
        if (grand.type === 'AssignmentExpression' && grand.left === parent) add(parent.property, parent.computed, file)
        return
      }
      // a key or a property that only shares the name
      if ((/MemberExpression$/.test(parent.type) && !parent.computed) || (/^Object(?:Property|Method)$/.test(parent.type) && parent.key === node && !parent.computed && !parent.shorthand)) return
      if (parent.type === 'VariableDeclarator' && parent.id === node && bare(parent.init)?.type === 'ObjectExpression' && above?.type !== 'ExportNamedDeclaration') { declared = true; readObject(bare(parent.init), file); return }
      if (isObjectCall(parent, ['keys', 'entries', 'values', 'freeze'])) return
      if (isObjectCall(parent, ['assign']) && parent.arguments[0] === node) {
        for (const more of parent.arguments.slice(1)) if (bare(more).type === 'ObjectExpression') readObject(bare(more), file); else unread.push(at(more, file))
        return
      }
      unread.push(at(node, file))
    })
    if (!declared || methods.length + unread.length === before) unread.push(at(call, file))
  }

  for (const file of files) {
    const text = source(file)
    if (!/\bMeteor\b/.test(text) && !/\bmethods\b['\"`\]\s]*(?:\?\.\s*)?\(/.test(text)) continue
    const program = load(file)
    const meteor = new Set(['Meteor'])
    for (const top of program.body) if (top.type === 'ImportDeclaration' && top.source.value === 'meteor/meteor') for (const spec of top.specifiers) meteor.add(spec.local.name)
    // onSlates as working-on.mjs exports it, and nothing else that goes by the name
    const keepsNames = new Set(program.body.filter((top) => top.type === 'ImportDeclaration' && /\/teams\/working-on\.mjs$/.test(top.source.value))
      .flatMap((top) => top.specifiers).filter((spec) => spec.imported?.name === 'onSlates').map((spec) => spec.local.name))
    const inside = (node) => (node?.type === 'CallExpression' && node.callee.type === 'Identifier' && keepsNames.has(node.callee.name) && node.arguments.length === 1 ? node.arguments[0] : node)
    const isMeteor = (node) => (node?.type === 'Identifier' ? meteor.has(node.name) : /MemberExpression$/.test(node?.type ?? '') && keyOf(node) === 'Meteor')
    // const M = Meteor, and const N = M after it
    for (let size = 0; size !== meteor.size;) {
      size = meteor.size
      each(program, (node) => {
        const [name, from] = node.type === 'VariableDeclarator' ? [node.id, node.init] : node.type === 'AssignmentExpression' ? [node.left, node.right] : []
        if (name?.type === 'Identifier' && isMeteor(from)) meteor.add(name.name)
      })
    }
    // const methods = Meteor.methods; Meteor.methods = function (...args) { return methods.apply(this, args) }: a guard
    // around it (argument-guard.js), which every call still goes through by the name read here
    const wraps = (name) => {
      let only = true
      each(program, (node, [parent, grand]) => {
        if (node.type !== 'Identifier' || node.name !== name || (parent.type === 'VariableDeclarator' && parent.id === node)) return
        if (/MemberExpression$/.test(parent.type) && parent.property === node && !parent.computed) return
        if (!(/MemberExpression$/.test(parent.type) && parent.object === node && keyOf(parent) === 'apply' && grand.callee === parent && grand.arguments[0]?.type === 'ThisExpression')) only = false
      })
      return only
    }
    each(program, (node, [parent]) => {
      if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && isMeteor(node.init) && node.id.properties.some((one) => !one.key || (one.key.name ?? one.key.value) === 'methods')) unread.push(at(node, file))
      // wire(Meteor), and what it may do there: M.methods({...}) on a name that isn't known to be Meteor
      if (/CallExpression$/.test(node.type)) {
        if (node.arguments.some(isMeteor) && !(/MemberExpression$/.test(node.callee.type) && /MemberExpression$/.test(node.callee.object.type) && isMeteor(node.callee.object.object))) unread.push(at(node, file))
        if (/MemberExpression$/.test(node.callee.type) && keyOf(node.callee) === 'methods' && !isMeteor(node.callee.object)) unread.push(at(node, file))
      }
      if (!/MemberExpression$/.test(node.type) || !isMeteor(node.object) || keyOf(node) !== 'methods') return
      if (parent.type === 'AssignmentExpression' && parent.left === node) return
      if (parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier' && wraps(parent.id.name)) return
      const call = /CallExpression$/.test(parent.type) && parent.callee === node ? parent : null
      const given = bare(inside(call?.arguments[0]))
      if (given?.type === 'ObjectExpression') readObject(given, file)
      else if (given?.type === 'Identifier') readBag(given.name, call, file)
      else unread.push(at(call ?? node, file))
    })
  }
  return { methods, unread: [...new Set(unread)] }
}
