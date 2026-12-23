// Does every name in the app still have its declaration once Meteor has built it?
//
//   node scripts/check-built-names.mjs [--root DIR]
//
// Meteor's compiler can break correct code: on 2026-12-22 it dropped a parameter, and every PNG and PDF download stopped at
// "callback is not defined", on a build only. Unit tests run the code as written and cannot see that. This runs the app's own
// compiler (the babel-compiler version in web/app/.meteor/versions, with the plugins web/app/package.json adds) over every
// script of web/app and enterprise/, for the server, today's browsers and older ones, and refuses:
//   - a name that had a declaration as written and has none once built;
//   - an arrow function that reads `arguments` once built: those belong to the function around it, so it works on wrong
//     values and nothing fails.
// It looks for the damage, not for one shape of code (scripts/parameters-survive-the-build.test.mjs refuses the known shape
// without needing Meteor). npm packages are not read: Meteor takes them as they are published.
//
// Exit 0: all of it was compiled and nothing is lost. 1: something is lost, or a file does not compile. 2: this could not be
// checked, and why; never a pass. Three processes at most, at a low priority.
import { fork } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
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
  return (code, built) => {
    const written = { free: null, declared: new Set() }
    const source = parse(code, { sourceType: 'module', errorRecovery: true, allowReturnOutsideFunction: true, plugins: ['jsx'] })
    traverse(source, {
      Program(path) { written.free = new Set(Object.keys(path.scope.globals)) },
      Scopable(path) { for (const name of Object.keys(path.scope.bindings)) written.declared.add(name) },
    })
    let suspects
    const found = []
    traverse(built, {
      Program(path) {
        path.scope.crawl()
        suspects = new Set(Object.keys(path.scope.globals).filter((name) => !GIVEN.has(name) && (written.declared.has(name) || !(written.free.has(name) || name in globalThis))))
      },
      Identifier(path) {
        const { name } = path.node
        if (name === 'arguments') {
          if (!path.isReferencedIdentifier() || code.startsWith('arguments', path.node.start)) return
          const around = path.getFunctionParent()
          if (!around || around.isArrowFunctionExpression()) found.push({ name, kind: 'arguments', at: placeOf(path) })
        } else if (suspects.has(name) && (path.isReferencedIdentifier() || path.parentPath.isAssignmentExpression({ left: path.node })) && !path.scope.hasBinding(name, true)) {
          found.push({ name, kind: 'lost', at: placeOf(path), sure: !written.free.has(name) })
        }
      },
    })
    if (!found.length) return []

    // Where that was in the file as written: the innermost function around its declaration, and whether the name had a declaration there
    // (one like `name` or `event` may be the browser's in one function and a parameter in another).
    const places = []
    traverse(source, {
      Function(path) { places.push({ start: path.node.start, end: path.node.end, inside: named(path) }) },
      ReferencedIdentifier(path) {
        for (const one of found) if (path.node.start === one.at && path.node.name === one.name && path.scope.hasBinding(one.name, true)) {
          one.sure = true
          one.at = path.scope.getBinding(one.name).identifier.start // where it was declared: that function lost it
        }
      },
    })
    const lost = new Map()
    for (const { name, kind, at, sure } of found) {
      if (kind === 'lost' && !sure) continue
      const around = places.filter((one) => one.start <= at && at < one.end)
      const place = around.findLast((one) => one.inside) ?? around.at(-1)
      const line = code.slice(0, place?.start ?? at ?? 0).split('\n').length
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
  (kind === 'arguments' ? 'this arrow function reads the arguments of the function around it' : `"${name}" has no declaration`) + ` once built (${targets.join(', ')})`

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

if (process.argv[1] && resolve(process.argv[1]) === self) {
  const at = process.argv.indexOf('--root')
  const root = at > 0 ? resolve(process.argv[at + 1]) : resolve(self, '../..')
  if (process.argv.includes('--part')) process.once('disconnect', () => process.exit(1)).once('message', (files) => process.send(part(root, files), () => process.exit(0)))
  else {
    try { await run(root) } catch (error) {
      console.error(`Built names: NOT CHECKED. ${error instanceof CannotCheck ? error.message : error.stack}`)
      process.exitCode = 2
    }
  }
}
