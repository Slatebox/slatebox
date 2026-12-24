// Is every name the app uses there? In all of web/app, enterprise/ and packages/, not only in what a change touches:
//
//   node scripts/check-names.mjs
//
//   - a name used in a file that nothing declares or imports there. On 2026-12-23 a page used `useRef` without importing it:
//     it threw as it was drawn and no slate opened, while every unit test passed, since none of them draws that page;
//   - a name imported from another file of the repository that this file does not export, or a file that is not there. It is
//     `undefined` then, and only the click that needs it finds out.
//
// scripts/check-built-names.mjs is the other half: it finds a declaration that Meteor's compiler loses, and cannot see a name
// that never had one. This one reads the code as written, from the checkout (no Meteor, no build). Its parser and its lists of
// what browsers and Node give are packages web/app already has (web/app/package-lock.json).
//
// A file .gitignore names is left out: what a script once wrote there is on that machine only. It does not count as there
// either, so a file of ours that imports one is named. In a copy without git every file is read.
//
// Exit 0: every name is there. 1: one is not, or a file could not be read.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
const ROOT = resolve(dirname(self), '..')
const PLACES = ['web/app', 'enterprise', 'packages']
/** Not ours to read: installed, built, or served as it is. web/app/enterprise is enterprise/ again (enterprise-stage.mjs). */
const SKIP = new Set(['node_modules', '.meteor', '.git', 'dist', 'build', 'coverage', 'public', 'web/app/enterprise'])
const ENDINGS = ['', '.js', '.jsx', '.mjs', '.cjs', '.json', '/index.js', '/index.jsx', '/index.mjs']

/**
 * What a place has beyond a browser's and Node's own names. `in`: a file, or a folder (ends with /). Names of window that are
 * as likely a forgotten variable (`location`, `name`, `event`, `history`…) count as missing too: write window.location.
 */
export const GIVEN = [
  { in: 'web/app/packages/', names: ['Meteor', 'Package', '__meteor_runtime_config__'], why: 'a Meteor package: Meteor gives it these' },
  { in: 'web/app/packages/dynamic-import/', names: ['dynamicImportInfo', 'arguments', 'location', 'webkitIndexedDB', 'mozIndexedDB', 'OIndexedDB', 'msIndexedDB'], why: "Meteor's own dynamic-import, kept as Meteor writes it" },
  { in: 'web/app/server/', names: ['Assets', '__meteor_bootstrap__'], why: 'Meteor gives every server file these' },
  { in: 'web/app/client/arch-pin.js', names: ['Package'], why: 'Meteor gives every client file this' },
  { in: 'web/app/imports/ui/pages/Canvas.jsx', names: ['innerWidth', 'innerHeight', 'addEventListener', 'removeEventListener'], why: "the window's own" },
  { in: 'web/app/imports/ui/components/SlateTrail.jsx', names: ['location'], why: "the window's own" },
  { in: 'web/app/imports/api/client/draw-page/', names: ['self'], why: "the page's own, in a worker too" },
  { in: 'web/app/private/rooms/phone-client.js', names: ['location', 'history'], why: "the phone page's own" },
  { in: 'web/app/imports/api/common/solids/browser-worker.entry.mjs', names: ['self', 'MANIFOLD'], why: "a worker's own, and the mesh kernel's address, which scripts/solid-files.mjs puts in as it bundles the worker" },
]

/** Served as one script, in this order: the second uses what the first declares (web/app/server/rooms/phone-page.mjs). */
export const JOINED = { 'web/app/private/rooms/phone-client.js': 'web/app/private/rooms/phone-logic.mjs' }

/**
 * Missing already when this check was written (2026-12-23), each with its reason. Nothing may be added: the list only gets
 * shorter, and an entry that is no longer missing has to go (scripts/check-names.test.mjs).
 */
const OLD_AI = 'from the first AI flow: common/ai.js stopped exporting it, and what still calls it throws. Take the call out, or give it back its function'
export const KNOWN_MISSING = [
  { file: 'web/app/imports/api/client/createSlate.js', name: 'createAINodes', why: OLD_AI },
  { file: 'web/app/imports/ui/components/ai/AIContentListener.jsx', name: 'createAINodes', why: OLD_AI },
  { file: 'web/app/imports/ui/components/ai/AIContentListener.jsx', name: 'createAISticky', why: OLD_AI },
  { file: 'web/app/imports/ui/components/ai/AIContentListener.jsx', name: 'updateAINode', why: OLD_AI },
]

const fromApp = createRequire(join(ROOT, 'web/app/package.json'))
const { parse } = fromApp('@babel/parser')
const traverse = fromApp('@babel/traverse').default
const lists = fromApp('globals')
const eitherWay = new Set(fromApp('confusing-browser-globals'))
const everywhere = new Set(['browser', 'node', 'es2021', 'worker', 'serviceworker'].flatMap((list) => Object.keys(lists[list])).filter((name) => !eitherWay.has(name)))

const isImport = (node) => node?.type === 'CallExpression' && node.callee.type === 'Import' && node.arguments[0]?.type === 'StringLiteral'
const keysOf = (pattern) => pattern.properties.filter((one) => one.type === 'ObjectProperty' && !one.computed).map((one) => ({ name: one.key.name ?? one.key.value, line: one.loc.start.line }))
const declared = (pattern) => {
  if (!pattern) return []
  if (pattern.type === 'Identifier') return [pattern.name]
  if (pattern.type === 'ObjectPattern') return pattern.properties.flatMap((one) => declared(one.value ?? one.argument))
  if (pattern.type === 'ArrayPattern') return pattern.elements.flatMap(declared)
  return declared(pattern.left)
}

/** What one file says: the names nothing in it declares, what it asks of other files, and what it gives them. */
export function factsOf(code) {
  const facts = { undeclared: [], asks: [], gives: new Set(), all: [], open: false }
  const ast = parse(code, { sourceType: 'unambiguous', allowImportExportEverywhere: true, allowReturnOutsideFunction: true, plugins: ['jsx'] }) // (Meteor takes an import in a block)
  const ask = (from, name, line) => facts.asks.push({ from, name, line })
  // `it.name` and `const { name } = it`, wherever `it` is the other file
  const asked = (from, binding) => {
    for (const { parent, node, parentPath } of binding?.referencePaths ?? []) {
      if (/^(Optional)?MemberExpression$/.test(parent.type) && parent.object === node && !parent.computed) ask(from, parent.property.name, parent.loc.start.line)
      else if (parent.type === 'JSXMemberExpression' && parent.object === node) ask(from, parent.property.name, parent.loc.start.line)
      else if (parentPath.isVariableDeclarator() && parent.init === node && parent.id.type === 'ObjectPattern') keysOf(parent.id).forEach((one) => ask(from, one.name, one.line))
    }
  }
  traverse(ast, {
    Program(path) {
      facts.undeclared = Object.entries(path.scope.globals).map(([name, node]) => ({ name, line: node.loc.start.line }))
      facts.top = Object.keys(path.scope.bindings)
      if (ast.program.sourceType !== 'module') facts.open = true
    },
    ImportDeclaration({ node, scope }) {
      const from = node.source.value
      ask(from, null, node.loc.start.line)
      for (const one of node.specifiers) {
        if (one.type === 'ImportNamespaceSpecifier') asked(from, scope.getBinding(one.local.name))
        else ask(from, one.type === 'ImportDefaultSpecifier' ? 'default' : one.imported.name ?? one.imported.value, one.loc.start.line)
      }
    },
    ExportNamedDeclaration({ node }) {
      for (const one of node.specifiers) {
        facts.gives.add(one.exported.name ?? one.exported.value)
        if (node.source && one.type === 'ExportSpecifier') ask(node.source.value, one.local.name ?? one.local.value, one.loc.start.line)
      }
      if (!node.declaration) return
      const names = node.declaration.declarations ? node.declaration.declarations.flatMap((one) => declared(one.id)) : [node.declaration.id.name]
      names.forEach((name) => facts.gives.add(name))
    },
    ExportDefaultDeclaration() { facts.gives.add('default') },
    ExportAllDeclaration({ node }) { facts.all.push(node.source.value); ask(node.source.value, null, node.loc.start.line) },
    // import('./x'): awaited, or with .then
    CallExpression({ node, parent, parentPath, scope }) {
      if (!isImport(node)) return
      const from = node.arguments[0].value
      ask(from, null, node.loc.start.line)
      let then = null
      if (parent.type === 'AwaitExpression') {
        const { parent: use } = parentPath
        if (use.type === 'MemberExpression' && !use.computed) ask(from, use.property.name, use.loc.start.line)
        if (use.type === 'VariableDeclarator') {
          if (use.id.type === 'ObjectPattern') keysOf(use.id).forEach((one) => ask(from, one.name, one.line))
          else asked(from, scope.getBinding(use.id.name))
        }
      } else if (parent.type === 'MemberExpression' && parent.property.name === 'then') then = parentPath.parentPath.get('arguments.0')
      const first = then?.isFunction() ? then.node.params[0] : null
      if (first?.type === 'ObjectPattern') keysOf(first).forEach((one) => ask(from, one.name, one.line))
      if (first?.type === 'Identifier') asked(from, then.scope.getBinding(first.name))
      // React.lazy(() => import('./x')) draws what the file gives as its default
      const lazy = parentPath.isArrowFunctionExpression() ? parentPath.parent : null
      if (lazy?.type === 'CallExpression' && (lazy.callee.name === 'lazy' || (lazy.callee.object?.name === 'React' && lazy.callee.property.name === 'lazy'))) ask(from, 'default', node.loc.start.line)
    },
  })
  return facts
}

/** Whether .gitignore leaves a path out: (path) → boolean. A file git has is never left out, wherever it lies. */
export function ignoredIn(root = ROOT, places = PLACES) {
  const git = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-per-directory=.gitignore', '--directory', '-z', '--', ...places], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
  const paths = git.status === 0 ? git.stdout.split('\0').filter(Boolean) : []
  const [folders, files] = [new Set(paths.filter((path) => path.endsWith('/'))), new Set(paths)]
  return (path) => {
    if (files.has(path)) return true
    for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) if (folders.has(path.slice(0, at + 1))) return true
    return false
  }
}

/** Every file to read, from the checkout. */
export function filesOf(root = ROOT, places = PLACES, ignored = ignoredIn(root, places)) {
  const found = []
  const walk = (at) => {
    for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
      const path = `${at}/${entry.name}`
      if (SKIP.has(entry.name) || SKIP.has(path)) continue
      if (entry.isDirectory()) walk(path)
      else if (/\.(m?js|jsx|cjs)$/.test(entry.name) && !/\.min\./.test(entry.name) && !ignored(path)) found.push(path)
    }
  }
  places.filter((place) => existsSync(join(root, place))).forEach(walk)
  return found
}

/**
 * read(file) → its text; there(file) → whether there is one (of any kind, also outside `files`).
 * → [{ file, line, name, said }]: what is missing, KNOWN_MISSING included.
 */
export function missingNames(files, { read, there, given = GIVEN, joined = JOINED }) {
  const facts = new Map()
  const missing = []
  for (const file of files) {
    try {
      facts.set(file, factsOf(read(file)))
    } catch (error) {
      missing.push({ file, line: error.loc?.line ?? 1, name: null, said: `cannot be read: ${error.message}` })
    }
  }
  // enterprise/ is written for the place it runs in, web/app/enterprise
  const placeOf = (file) => (file.startsWith('enterprise/') ? `web/app/${file}` : file)
  const target = (file, from) => {
    const path = from.startsWith('/') ? `web/app${from}` : /^\.\.?(\/|$)/.test(from) ? posix.join(posix.dirname(placeOf(file)), from) : null
    if (path === null) return undefined // a package, or meteor/…
    const base = path.replace(/^web\/app\/enterprise\//, 'enterprise/').replace(/\/$/, '')
    return ENDINGS.map((ending) => base + ending).find((one) => facts.has(one) || (/\.\w+$/.test(one) && there(one))) ?? null
  }
  const given_ = new Map()
  const gives = (file) => {
    if (given_.has(file)) return given_.get(file)
    const own = facts.get(file)
    const answer = { names: new Set(own.gives), open: own.open }
    given_.set(file, answer) // before the others are asked: two files may give each other's
    for (const from of own.all) {
      const other = target(file, from)
      if (!other || !facts.has(other)) answer.open = true
      else {
        const more = gives(other)
        more.names.forEach((name) => { if (name !== 'default') answer.names.add(name) })
        answer.open ||= more.open
      }
    }
    return answer
  }
  for (const [file, { undeclared, asks }] of facts) {
    const here = new Set(given.filter((one) => (one.in.endsWith('/') ? file.startsWith(one.in) : file === one.in)).flatMap((one) => one.names))
    if (joined[file]) facts.get(joined[file])?.top.forEach((name) => here.add(name))
    for (const { name, line } of undeclared) {
      if (!everywhere.has(name) && !here.has(name)) missing.push({ file, line, name, said: `'${name}' is used here, and nothing declares or imports it` })
    }
    for (const { from, name, line } of asks) {
      const other = target(file, from)
      if (other === undefined) continue
      if (other === null) {
        if (name === null) missing.push({ file, line, name: from, said: `there is no file '${from}'` })
      } else if (name !== null && facts.has(other)) {
        const { names, open } = gives(other)
        if (!open && !names.has(name)) missing.push({ file, line, name, said: `'${name}' is not exported by ${other}` })
      }
    }
  }
  return missing
}

const isKnown = (one) => KNOWN_MISSING.some((known) => known.file === one.file && known.name === one.name)

/** The whole checkout. → { files, missing, known, gone }: `gone`, entries of KNOWN_MISSING that are missing no more. */
export function checkNames(root = ROOT) {
  const ignored = ignoredIn(root)
  const files = filesOf(root, PLACES, ignored)
  const all = missingNames(files, { read: (file) => readFileSync(join(root, file), 'utf8'), there: (file) => existsSync(join(root, file)) && !ignored(file) })
  return {
    files: files.length,
    missing: all.filter((one) => !isKnown(one)),
    known: all.filter(isKnown),
    gone: KNOWN_MISSING.filter((known) => !all.some((one) => one.file === known.file && one.name === known.name)),
  }
}

export const lineOf = ({ file, line, said }) => `${file}:${line} ${said}`

if (process.argv[1] && resolve(process.argv[1]) === self) {
  const start = performance.now()
  const { files, missing, known, gone } = checkNames()
  missing.forEach((one) => console.error(lineOf(one)))
  gone.forEach((one) => console.error(`scripts/check-names.mjs: ${one.name} in ${one.file} is there again; take it out of KNOWN_MISSING`))
  const bad = missing.length + gone.length
  console.log(`Names: ${bad ? `${bad} to repair` : 'all there'}. ${files} files, ${known.length} known from before, ${Math.round((performance.now() - start) / 1000)} s.`)
  if (bad) process.exitCode = 1
}
