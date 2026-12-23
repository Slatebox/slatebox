// Does every name in the app still have its declaration once Meteor has built it?
//
//   node scripts/check-built-names.mjs [--root DIR]
//
// Meteor's compiler can break correct code: on 2026-12-22 it dropped a parameter, and every PNG and PDF download stopped at
// "callback is not defined", on a build only. Unit tests run the code as written and cannot see that. This runs the app's own
// compiler (the babel-compiler version in web/app/.meteor/versions, with the plugins web/app/package.json adds) over every
// script of web/app and enterprise/, for the server, today's browsers and older ones, and refuses:
//   - a name that had a declaration as written and has none once built;
//   - a name that means another one of the same name once built, declared further out: a wrong value, and nothing fails;
//   - an arrow function that reads `arguments` once built: those belong to the function around it, so it works on wrong
//     values and nothing fails.
// It looks for the damage, not for one shape of code (scripts/parameters-survive-the-build.test.mjs refuses the known shape
// without needing Meteor). npm packages are not read: Meteor takes them as they are published.
//
// Exit 0: all of it was compiled and nothing is lost. 1: something is lost, or a file does not compile. 2: this could not be
// checked, and why; never a pass. Three processes at most, at a low priority.
import { fork } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire, Module } from 'node:module'
import { homedir, setPriority } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
const TARGETS = {
  server: { features: { nodeMajorVersion: 26 }, skip: 'client' },
  browser: { features: { modernBrowsers: true }, skip: 'server' },
  'older browsers': { features: {}, skip: 'server' },
}
/** What the built code may name without declaring it: Meteor gives these to every module. */
const GIVEN = new Set(['module', 'require', 'exports', 'arguments', 'meteorBabelHelpers'])

class CannotCheck extends Error {}

// ─── What is lost ──────────────────────────────────────────────────────────────────────────────────

/** tools: { parse, traverse } of @babel. → (code, built: its syntax tree once compiled) → [{ line, inside, name, kind }]: the function's own line and name */
export function lostNames({ parse, traverse }) {
  const named = (path) => {
    const { node, parent } = path
    const name = node.id ?? node.key ?? (parent.type === 'VariableDeclarator' ? parent.id : parent.type === 'AssignmentExpression' ? parent.left : /Property$/.test(parent.type) ? parent.key : null)
    return name?.name ?? name?.id?.name ?? name?.property?.name ?? name?.value ?? null
  }
  // Declared at the top of the file itself, in no block or function. On the server Meteor puts the file in one of each:
  // module.wrapAsync(async function (module, …) { try { …the file… } … }).
  const isAtTheTop = ({ path }) => {
    if (path.isProgram()) return true
    const around = path.parentPath.isTryStatement() ? path.parentPath.parentPath.parentPath : path
    return Boolean(around?.isFunction() && around.parentPath.isCallExpression() && around.parentPath.get('callee').matchesPattern('module.wrapAsync'))
  }
  const isUse = (path) => path.isReferencedIdentifier() || (path.parentPath.isAssignmentExpression() && path.key === 'left')
  return (code, built) => {
    // As written: each use of a name by its place, with where it is declared and how far that declaration reaches.
    const uses = new Map()
    const free = new Set()
    const declared = new Set()
    let atTheTop
    const functions = []
    traverse(parse(code, { sourceType: 'module', errorRecovery: true, allowReturnOutsideFunction: true, plugins: ['jsx'] }), {
      Program(path) { atTheTop = new Set(Object.keys(path.scope.bindings)) },
      Function(path) { functions.push({ start: path.node.start, end: path.node.end, inside: named(path) }) },
      Scopable(path) { for (const name of Object.keys(path.scope.bindings)) declared.add(name) },
      'Identifier|JSXIdentifier'(path) {
        if (!isUse(path)) return
        const { name, start } = path.node
        const its = path.scope.getBinding(name)
        if (its) uses.set(`${start} ${name}`, { at: its.identifier.start, whole: its.scope.path.isProgram(), from: its.scope.block.start, to: its.scope.block.end })
        else free.add(name)
      },
    })
    // Once built: the same use at the same place must have a declaration, and one no further out.
    const found = []
    traverse(built, {
      Program(path) { path.scope.crawl() },
      'Identifier|JSXIdentifier'(path) {
        const { name, start } = path.node
        if (name === 'arguments') {
          if (!path.isReferencedIdentifier() || code.startsWith('arguments', start)) return
          const around = path.getFunctionParent()
          if (!around || around.isArrowFunctionExpression()) found.push({ name, kind: 'arguments', at: placeOf(path) })
          return
        }
        if (GIVEN.has(name) || !isUse(path)) return
        const its = path.scope.getBinding(name)
        const was = uses.get(`${start} ${name}`)
        if (!its) {
          if (was || (!free.has(name) && (declared.has(name) || !(name in globalThis)))) found.push({ name, kind: 'lost', at: was?.at ?? placeOf(path) })
        } else if (was && !was.whole) {
          // By where its declaration stands in the file; one that Meteor wrote (an import's) has no place of its own.
          const at = its.identifier.start
          const further = Number.isInteger(at) && code.startsWith(name, at) ? at < was.from || at >= was.to : atTheTop.has(name) && isAtTheTop(its.scope)
          if (further) found.push({ name, kind: 'other', at: was.at })
        }
      },
    })
    const lost = new Map()
    for (const { name, kind, at } of found) {
      const around = functions.filter((one) => one.start <= at && at < one.end)
      const place = around.findLast((one) => one.inside) ?? around.at(-1)
      const line = code.slice(0, place?.start ?? at).split('\n').length
      lost.set([line, place?.inside, name].join(), { line, inside: place?.inside ?? null, name, kind })
    }
    return [...lost.values()]
  }
}

/** Where a piece of the built code comes from: its own place in the file as written, or that of what it stands in. */
function placeOf(path) {
  for (let one = path; one; one = one.parentPath) if (one.node.type !== 'Program' && Number.isInteger(one.node.start)) return one.node.start
  return 0
}

export const wordsFor = ({ file, line, inside, name, kind, targets }) =>
  `${file}:${line}  ${inside ? `${inside}()` : 'a function without a name'}: ` +
  ({ arguments: 'this arrow function reads the arguments of the function around it', other: `"${name}" is another "${name}", declared further out,` }[kind] ?? `"${name}" has no declaration`) + ` once built (${targets.join(', ')})`

// ─── The app's own compiler ────────────────────────────────────────────────────────────────────────

/** The compiler as Meteor sets it up for this app: (code, target) → the built code's syntax tree. Throws CannotCheck. */
export function appCompiler(root, { meteor = process.env.METEOR_WAREHOUSE_DIR || join(homedir(), '.meteor') } = {}) {
  const app = join(root, 'web/app')
  const read = (path) => { try { return readFileSync(join(app, path), 'utf8') } catch { throw new CannotCheck(`${join(app, path)} is not there.`) } }
  const version = /^babel-compiler@(\S+)$/m.exec(read('.meteor/versions'))?.[1]
  if (!version) throw new CannotCheck('web/app/.meteor/versions names no babel-compiler.')
  const settings = JSON.parse(read('package.json'))
  const { modern } = settings.meteor ?? {}
  if (modern === true || modern?.transpiler) throw new CannotCheck('web/app/package.json turns on Meteor\'s other compiler (meteor.modern), which this check does not run.')
  for (const file of ['.babelrc', '.swcrc']) if (existsSync(join(app, file))) throw new CannotCheck(`web/app/${file} changes the compiler, and this check does not read it.`)
  const home = join(meteor, 'packages/babel-compiler', version, 'npm/node_modules/@meteorjs/babel')
  if (!existsSync(join(home, 'package.json'))) throw new CannotCheck(`Meteor's compiler, babel-compiler ${version}, is not on this machine (looked in ${home}). Build the app here once, or name Meteor's folder in METEOR_WAREHOUSE_DIR.`)

  // (Meteor adds this to Node's modules; its compiler expects it)
  Module.prototype.resolve ||= function (id) { return Module._resolveFilename(id, this) }
  const fromApp = createRequire(join(app, 'package.json'))
  const load = (one) => { const [name, ...how] = [one].flat(); const found = fromApp(name); return [found.default ?? found, ...how] }
  let babel, extra
  try {
    babel = createRequire(import.meta.url)(home)
    extra = { plugins: (settings.babel?.plugins ?? []).map(load), presets: (settings.babel?.presets ?? []).map(load) }
  } catch (error) {
    throw new CannotCheck(`Meteor's compiler does not load: ${error.message.split('\n')[0]}`)
  }
  return (code, target, filename = 'file.js') => {
    const how = babel.getDefaultOptions({ react: true, jscript: true, topLevelAwait: target === 'server', useNativeAsyncAwait: true, ...TARGETS[target].features })
    Object.assign(how, { filename, sourceFileName: filename, sourceMaps: false, ast: true, caller: { name: 'meteor', arch: target } })
    how.plugins = [...(how.plugins ?? []), ...extra.plugins]
    how.presets = [...(how.presets ?? []), ...extra.presets]
    return babel.compile(code, how, false).ast
  }
}

/** Every script Meteor may build, as paths from the root. */
export function scriptsOf(root) {
  const files = []
  const look = (dir) => {
    if (existsSync(dir)) for (const one of readdirSync(dir, { withFileTypes: true })) {
      if (/^(node_modules|public|private|tests)$|^\./.test(one.name)) continue
      const path = join(dir, one.name)
      if (one.isDirectory()) look(path)
      else if (one.isFile() && /\.(m?js|jsx)$/.test(one.name) && !/\.es5\.js$/.test(one.name)) files.push(relative(root, path))
    }
  }
  for (const dir of ['api', 'client', 'imports', 'packages', 'server']) look(join(root, 'web/app', dir))
  look(join(root, 'enterprise'))
  return files
}

/** Meteor leaves folders named server out of the browser's code, and folders named client out of the server's. */
const targetsOf = (file) => Object.keys(TARGETS).filter((target) => !file.split('/').slice(0, -1).includes(TARGETS[target].skip))

// ─── The run ───────────────────────────────────────────────────────────────────────────────────────

function part(root, files) {
  const compile = appCompiler(root)
  const fromApp = createRequire(join(root, 'web/app/package.json'))
  const lost = lostNames({ parse: fromApp('@babel/parser').parse, traverse: fromApp('@babel/traverse').default })
  const found = new Map()
  const failed = []
  let builds = 0
  const why = (error) => error.message.split('\n')[0].replace(/^\S+?: /, '')
  for (const file of files) {
    const code = readFileSync(join(root, file), 'utf8')
    for (const target of targetsOf(file)) {
      let built
      try { built = compile(code, target, file) } catch (error) { failed.push(`${file}  does not compile (${target}): ${why(error)}`); continue }
      builds += 1
      for (const one of lost(code, built)) {
        const key = JSON.stringify([one.line, one.inside, one.name, file])
        if (!found.has(key)) found.set(key, { ...one, file, targets: [] })
        found.get(key).targets.push(target)
      }
    }
  }
  return { builds, found: [...found.values()], failed }
}

async function run(root) {
  const began = Date.now()
  appCompiler(root) // (says at once what is missing)
  const files = scriptsOf(root)
  if (files.length < 1000) throw new CannotCheck(`only ${files.length} scripts found under ${root}; the app has thousands.`)
  try { setPriority(0, 10) } catch { /* as it is */ }
  // the largest first, dealt out, so that all three end at about the same time
  const bySize = files.map((file) => [statSync(join(root, file)).size, file]).sort((a, b) => b[0] - a[0]).map(([, file]) => file)
  const parts = await Promise.all([0, 1, 2].map((n) => new Promise((done, fail) => {
    const child = fork(self, ['--part', '--root', root])
    child.once('message', done)
    child.once('error', fail)
    child.once('exit', (exit) => fail(new CannotCheck(`one of the three processes stopped before it was done (exit ${exit}).`)))
    child.send(bySize.filter((_, i) => i % 3 === n))
  })))
  // (for older browsers an arrow becomes a function, and the arguments it reads are named above it: the arrow itself is in the others' list)
  const found = parts.flatMap((one) => one.found).filter((one, _, all) => one.inside || !all.some((other) => other.file === one.file && other.kind === one.kind && other.inside)).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
  const failed = parts.flatMap((one) => one.failed)
  const all = `${files.length} scripts, ${parts.reduce((sum, one) => sum + one.builds, 0)} builds of them (${Object.keys(TARGETS).join(', ')}), ${Math.round((Date.now() - began) / 1000)} s`
  if (!found.length && !failed.length) return console.log(`Built names: all there. ${all}.`)
  console.error(`Built names: REFUSED. ${all}.`)
  for (const one of found) console.error(`  ${wordsFor(one)}`)
  for (const one of failed) console.error(`  ${one}`)
  if (found.length) console.error('The code is right as written, and Meteor\'s compiler breaks it. Write it another way: for a parameter, take the object or array apart inside the function.')
  process.exitCode = 1
}

// (the real path: called through a linked folder this would otherwise do nothing, and look like a pass)
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(self)) {
  const at = process.argv.indexOf('--root')
  const root = at < 0 ? resolve(self, '../..') : resolve(process.argv[at + 1] ?? '')
  if (process.argv.includes('--part')) process.once('disconnect', () => process.exit(1)).once('message', (files) => process.send(part(root, files), () => process.exit(0)))
  else {
    try {
      if (at > 0 && !process.argv[at + 1]) throw new CannotCheck('--root needs a folder after it.')
      await run(root)
    } catch (error) {
      console.error(`Built names: NOT CHECKED. ${error instanceof CannotCheck ? error.message : error.stack}`)
      process.exitCode = 2
    }
  }
}
