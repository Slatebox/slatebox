// A page that waits for the server's answer gets it (1225). On a page, Meteor's applyAsync answers undefined at once
// unless it is called with returnServerResultPromise: true or a callback, and Meteor.call and Meteor.apply answer only
// through their callback (ddp-client common/livedata_connection.js _apply). The page that deletes a team left the option
// out and never heard that the team was deleted. Every such call in the code the browser runs is read here.
// Run: node --test scripts/server-answers.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { callOnce } from '../web/app/imports/ui/components/teams/remove-member-model.mjs'

const root = new URL('../', import.meta.url)
const { parse } = createRequire(new URL('web/app/package.json', root))('@babel/parser')
const BROWSER = ['web/app/client', 'web/app/imports', 'enterprise/client']

const isFunction = (node) => ['ArrowFunctionExpression', 'FunctionExpression'].includes(node?.type)
const nameOf = (node) => (node?.computed ? node.property?.value : node?.property?.name)
const isMember = (node) => node?.type === 'MemberExpression' || node?.type === 'OptionalMemberExpression'
const isCall = (node) => node?.type === 'CallExpression' || node?.type === 'OptionalCallExpression'
/** Meteor, window.Meteor, Meteor.connection: whose .call and .apply are method calls (any function has those two names). */
const isMeteor = (node) => (node?.type === 'Identifier' && node.name === 'Meteor')
  || (isMember(node) && (nameOf(node) === 'Meteor' || (nameOf(node) === 'connection' && isMeteor(node.object))))

/** The calls in `source` whose answer the page would never get: [{ line, why }], and how many calls were looked at. */
export function lostAnswers(source) {
  const found = []
  let calls = 0
  const say = (node, why) => found.push({ line: node.loc.start.line, why })
  // callOnce(Meteor.applyAsync.bind(Meteor), name, args): the one that asks for the answer itself (its own test below)
  const handedToCallOnce = new Set()
  const visit = (node, parent) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { for (const one of node) visit(one, parent); return }
    if (typeof node.type !== 'string') return
    const given = isCall(node) && node.callee.name === 'callOnce' ? node.arguments[0] : null
    if (isCall(given) && nameOf(given.callee) === 'bind' && nameOf(given.callee.object) === 'applyAsync') { calls += 1; handedToCallOnce.add(given.callee.object) }
    if (isMember(node) && nameOf(node) === 'applyAsync' && !handedToCallOnce.has(node)) {
      if (!(isCall(parent) && parent.callee === node)) say(node, 'applyAsync handed on: whether it is asked for the answer cannot be read')
      else {
        calls += 1
        const [, , options, callback] = parent.arguments
        const asked = options?.type === 'ObjectExpression'
          && options.properties.some((p) => (p.key?.name ?? p.key?.value) === 'returnServerResultPromise' && p.value?.value === true)
        if (!asked && !callback && !isFunction(options)) say(node, 'applyAsync without returnServerResultPromise: true answers nothing')
      }
    }
    // const { applyAsync } = Meteor
    if (node.type === 'ObjectPattern' && node.properties.some((p) => p.key?.name === 'applyAsync')) say(node, 'applyAsync taken out of its object')
    if (isCall(node) && isMember(node.callee) && isMeteor(node.callee.object)) {
      const name = nameOf(node.callee)
      const last = node.arguments.at(-1)
      if (name === 'call' || name === 'apply') {
        calls += 1
        const unused = parent?.type === 'ExpressionStatement' || (parent?.type === 'UnaryExpression' && parent.operator === 'void')
        // a callback by name (Meteor.call(name, done)) is one too; literals, objects and arrays are the method's own values
        if (!unused && !isFunction(last) && !(node.arguments.length > 1 && last.type === 'Identifier')) say(node, `Meteor.${name} answers only through a callback`)
      }
      if (name === 'callAsync' && isFunction(last)) say(node, 'callAsync takes no callback')
    }
    for (const key of Object.keys(node)) if (!['loc', 'leadingComments', 'trailingComments', 'innerComments', 'tokens', 'extra'].includes(key)) visit(node[key], node)
  }
  visit(parse(source, { sourceType: 'module', errorRecovery: true, plugins: ['jsx', 'topLevelAwait', 'importAttributes'] }).program, null)
  return { found, calls }
}

test('the check itself: what answers and what does not', () => {
  const lost = (source) => lostAnswers(source).found.length
  for (const bad of [
    'const out = await Meteor.applyAsync(name, [], { noRetry: true })',
    'const ask = () => Meteor.applyAsync(name, [])',
    'const out = await Meteor.applyAsync(name, [], { returnServerResultPromise: false })',
    'const out = await Meteor.applyAsync(name, [], options)',
    'const out = await other.applyAsync(name, [], {})',
    'const send = Meteor.applyAsync',
    'askTwice(Meteor.applyAsync.bind(Meteor), name, [])',
    'const { applyAsync } = Meteor',
    'const out = await Meteor.call(name, 1)',
    'const ask = () => Meteor.apply(name, [], { wait: true })',
    'Meteor.callAsync(name, (error) => {})',
  ]) assert.equal(lost(bad), 1, bad)
  for (const good of [
    'const out = await Meteor.applyAsync(name, [], { noRetry: true, returnServerResultPromise: true })',
    'Meteor.applyAsync(name, [], {}, (error, out) => {})',
    'const out = await callOnce(Meteor.applyAsync.bind(Meteor), name, [])',
    'const out = await Meteor.callAsync(name, 1)',
    'Meteor.call(name, 1)',
    'const ask = () => Meteor.call(name, (error, out) => {})',
    'const out = list.map.call(node, 1); const all = Math.max.apply(null, list)',
  ]) assert.equal(lost(good), 0, good)
})

test('callOnce asks for the answer', async () => {
  // as Meteor's client: nothing at once without the option
  const apply = async (name, args, options) => (options.returnServerResultPromise === true ? { name, args } : undefined)
  assert.deepEqual(await callOnce(apply, 'organizations.isMember', ['x']), { name: 'organizations.isMember', args: ['x'] })
})

test('every call from a page that waits for the server\'s answer is asked for it', () => {
  const lost = []
  let files = 0
  let calls = 0
  for (const dir of BROWSER) {
    for (const entry of readdirSync(new URL(`${dir}/`, root), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(js|jsx|mjs)$/.test(entry.name) || /\.(vendor|min|test)\./.test(entry.name)) continue
      const file = `${entry.parentPath}/${entry.name}`
      const source = readFileSync(file, 'utf8')
      files += 1
      if (!/\b(applyAsync|callAsync|call|apply)\b/.test(source)) continue
      const seen = lostAnswers(source)
      calls += seen.calls
      for (const one of seen.found) lost.push(`${file.slice(fileURLToPath(root).length)}:${one.line} ${one.why}`)
    }
  }
  assert.deepEqual(lost, [])
  // the folders are where they are looked for, and the four calls known today are among those read
  assert.ok(files > 1000, `${files} files read`)
  assert.ok(calls >= 4, `${calls} calls read`)
})
