// Reads from the source every place that writes to the activity log (server/audit): which names an entry can have and which
// details it can hold. What cannot be read is said, never skipped. Used by scripts/activity-log-complete.test.mjs.
// It does not see: a detail whose value is only known while it runs (a list from a call), a name put together from parts,
// and an entry handed to a function that is called none of LOG_CALL's names and looks like none. For those the server's
// log says which entry was refused, and which field.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

const SKIP = new Set(['node_modules', 'generated', 'dist', 'public'])
export function sourcesIn(root, dirs) {
  const out = []
  const walk = (path) => {
    for (const name of readdirSync(path)) {
      if (SKIP.has(name) || name.startsWith('.')) continue
      const at = join(path, name)
      if (statSync(at).isDirectory()) walk(at)
      else if (/\.(m?js|jsx)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(at)
    }
  }
  for (const dir of dirs) walk(join(root, dir))
  return out
}

const FUNCTION = /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration|ObjectMethod|ClassMethod)$/
const CALL = /^(Optional)?CallExpression$/
const isFn = (node) => FUNCTION.test(node?.type || '')
export const keyOf = (key) => (key?.type === 'Identifier' ? key.name : key?.type === 'StringLiteral' ? key.value : null)

/** Files read once, and what their expressions can be. values(node) → [{ object } | { text, node } | { fn } | { plain } | { open: why }] */
export function createReader(root) {
  const { parse } = createRequire(join(root, 'web/app/package.json'))('@babel/parser')
  const files = new Map()
  const up = new Map()

  function file(path) {
    if (files.has(path)) return files.get(path)
    const { program } = parse(readFileSync(path, 'utf8'), { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
    const one = { path, program, nodes: [], calls: new Map(), set: new Map(), given: new Map() }
    const note = (map, name, node) => map.set(name, [...(map.get(name) || []), node])
    const walk = (node, parent) => {
      up.set(node, parent)
      one.nodes.push(node)
      if (CALL.test(node.type) && node.callee.type === 'Identifier') note(one.calls, node.callee.name, node)
      if (node.type === 'AssignmentExpression' && node.operator === '=') {
        if (node.left.type === 'Identifier') note(one.given, node.left.name, node.right)
        else if (node.left.type === 'MemberExpression' && node.left.object.type === 'Identifier' && !node.left.computed) note(one.set, node.left.object.name, node)
      }
      for (const [key, value] of Object.entries(node)) {
        if (['loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'errors'].includes(key)) continue
        for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child.type === 'string') walk(child, node)
      }
    }
    walk(program, null)
    program.file = one
    files.set(path, one)
    return one
  }
  const homeOf = (node) => { let at = node; while (up.get(at)) at = up.get(at); return at.file }
  const open = (why, node) => [{ open: `${why} (line ${node.loc.start.line})` }]

  // where a name inside a pattern sits: the keys that lead to it, or null
  function pathIn(pattern, name) {
    if (pattern?.type === 'AssignmentPattern') return pathIn(pattern.left, name)
    if (pattern?.type === 'Identifier') return pattern.name === name ? [] : null
    if (pattern?.type !== 'ObjectPattern') return null
    for (const one of pattern.properties) {
      const deeper = one.type === 'RestElement' ? null : pathIn(one.value, name)
      if (deeper) return [keyOf(one.key), ...deeper]
    }
    return null
  }
  function declared(name, from) {
    for (let at = up.get(from); at; at = up.get(at)) {
      if (isFn(at)) for (const [index, param] of at.params.entries()) { const path = pathIn(param, name); if (path) return { fn: at, index, path } }
      const lines = at.type === 'BlockStatement' || at.type === 'Program' ? at.body : at.type === 'SwitchCase' ? at.consequent : at.type === 'ForOfStatement' ? [at.left] : []
      for (const line of lines) {
        const one = line?.type === 'ExportNamedDeclaration' && line.declaration ? line.declaration : line
        if (one?.type === 'FunctionDeclaration' && one.id?.name === name) return { value: one, path: [] }
        if (one?.type === 'VariableDeclaration') for (const d of one.declarations) { const path = pathIn(d.id, name); if (path) return { value: d.init, path } }
        if (one?.type === 'ImportDeclaration') for (const s of one.specifiers) if (s.local.name === name) return { from: one.source.value, name: s.type === 'ImportSpecifier' ? keyOf(s.imported) : s.type === 'ImportDefaultSpecifier' ? 'default' : '*' }
      }
    }
    return null
  }
  function imported({ from, name }, node) {
    const path = from.startsWith('.') ? resolve(dirname(homeOf(node).path), from) : null
    const found = path && [path, `${path}.js`, `${path}.mjs`].find((one) => existsSync(one) && statSync(one).isFile())
    if (!found || name === '*' || name === 'default') return open(`${name} of ${from} is not read`, node)
    const { program } = file(found)
    const probe = { type: 'Identifier', name, loc: node.loc }
    up.set(probe, program)
    return values(probe)
  }
  const returnsOf = (fn) => (fn.body.type !== 'BlockStatement' ? [fn.body] : homeOf(fn).nodes.filter((node) => {
    if (node.type !== 'ReturnStatement' || !node.argument) return false
    let at = up.get(node)
    while (at && !isFn(at)) at = up.get(at)
    return at === fn
  }).map((node) => node.argument))

  // each expression is read once; one that leads back to itself adds nothing
  const known = new Map()
  const busy = new Set()
  const unlike = (list) => {
    const had = new Set()
    return list.filter((one) => { const key = one.object || one.list || one.fn || one.plain || one.node || `open ${one.open}`; return !had.has(key) && had.add(key) })
  }
  function values(node) {
    let at = node
    while (['AwaitExpression', 'ParenthesizedExpression'].includes(at?.type)) at = at.argument || at.expression
    if (!at) return []
    if (known.has(at)) return known.get(at)
    if (busy.has(at)) return []
    busy.add(at)
    const out = unlike(read(at))
    busy.delete(at)
    known.set(at, out)
    return out
  }
  function read(node) {
    switch (node.type) {
      case 'ObjectExpression': return [{ object: node }]
      case 'ArrayExpression': return [{ list: node }]
      case 'StringLiteral': return [{ text: node.value, node }]
      case 'NullLiteral': case 'BooleanLiteral': case 'NumericLiteral': return [{ plain: node }]
      case 'TemplateLiteral': return node.expressions.length ? open('a text made while it runs', node) : [{ text: node.quasis[0].value.cooked, node }]
      case 'ConditionalExpression': return [...values(node.consequent), ...values(node.alternate)]
      case 'LogicalExpression': return node.operator === '&&' ? values(node.right) : [...values(node.left), ...values(node.right)]
      case 'ArrowFunctionExpression': case 'FunctionExpression': case 'FunctionDeclaration': case 'ObjectMethod': return [{ fn: node }]
      case 'Identifier': {
        if (node.name === 'undefined') return []
        const found = declared(node.name, node)
        if (!found) return open(`${node.name} is not declared here`, node)
        if (found.fn) return handedIn(found, node)
        if (found.from) return imported(found, node)
        const first = [found.value, ...(homeOf(node).given.get(node.name) || [])].filter(Boolean)
        if (!first.length) return open(`${node.name} has no value here`, node)
        return found.path.reduce((list, key) => list.flatMap((one) => part(one, key)), first.flatMap(values))
      }
      case 'MemberExpression': case 'OptionalMemberExpression':
        if (!node.computed) return values(node.object).flatMap((one) => part(one, node.property.name))
        return values(node.object).flatMap((one) => (one.object ? [...fields(one.object).keys.values()].flat().flatMap(values) : open('a part chosen while it runs', node)))
      case 'CallExpression': case 'OptionalCallExpression': {
        // Object.freeze({ … }) is the object
        if (node.callee.type === 'MemberExpression' && node.callee.object.name === 'Object' && node.callee.property.name === 'freeze') return values(node.arguments[0])
        return values(node.callee).flatMap((one) => (one.fn ? returnsOf(one.fn).flatMap(values) : one.open ? [one] : open('a call', node)))
      }
      default: return open(node.type, node)
    }
  }
  function part(value, key) {
    if (value.open) return [value]
    if (!value.object) return []
    const { keys, opens } = fields(value.object)
    return keys.has(key) ? keys.get(key).flatMap(values) : opens.map((why) => ({ open: why }))
  }
  function handedIn({ fn, index, path }, node) {
    const holder = up.get(fn)
    const name = fn.type === 'FunctionDeclaration' ? fn.id?.name : holder?.type === 'VariableDeclarator' ? holder.id.name : null
    const sites = (name && homeOf(fn).calls.get(name)) || []
    if (!sites.length) return open(`${node.name} is handed in`, node)
    return sites.flatMap((site) => {
      if (site.arguments.slice(0, index + 1).some((one) => one.type === 'SpreadElement')) return open('arguments spread', site)
      const given = site.arguments[index] || (fn.params[index].type === 'AssignmentPattern' ? fn.params[index].right : null)
      return path.reduce((list, key) => list.flatMap((one) => part(one, key)), given ? values(given) : [])
    })
  }

  const read_ = new Map()
  /** An object's names, each with the expressions it can be, and what of the object cannot be read. */
  function fields(object) {
    if (read_.has(object)) return read_.get(object)
    const keys = new Map()
    const opens = []
    // (said before it is filled: an object that spreads what it was made from is read once)
    read_.set(object, { keys, opens })
    const add = (key, value) => { const list = keys.get(key) || []; if (!list.includes(value)) list.push(value); keys.set(key, list) }
    for (const one of object.properties) {
      if (one.type === 'SpreadElement') {
        for (const value of values(one.argument)) {
          if (value.open) opens.push(value.open)
          else if (value.object) { const inner = fields(value.object); for (const [key, list] of [...inner.keys]) for (const x of [...list]) add(key, x); opens.push(...inner.opens) }
        }
      } else if (one.computed || keyOf(one.key) === null) opens.push(`a name made while it runs (line ${one.loc.start.line})`)
      else add(keyOf(one.key), one.type === 'ObjectMethod' ? one : one.value)
    }
    // and what is set on it afterwards: const entry = { … }; entry.details = …
    const holder = up.get(object)
    if (holder?.type === 'VariableDeclarator' && holder.id.type === 'Identifier') for (const set of homeOf(object).set.get(holder.id.name) || []) add(set.left.property.name, set.right)
    return { keys, opens }
  }

  return { file, values, fields, returnsOf, parentOf: (node) => up.get(node) }
}

// what audit.record takes (server/audit/recorder.mjs)
const ENTRY_KEYS = ['action', 'target', 'slateId', 'orgId', 'details', 'actor', 'via', 'address', 'scope', 'at', 'expiresAt']
// (onEvent: how the directory sync hands its entries on, server/scim)
const LOG_CALL = /^(audit|record|recordMany|onEvent)$/
const calleeName = (call) => call.callee.name || call.callee.property?.name || ''
// the log itself: audit.record({ … }), api.audit({ … })
const toTheLog = (call) => call.callee.type.endsWith('MemberExpression') && ['audit.record', 'api.audit'].includes(`${call.callee.object.name || call.callee.object.property?.name}.${call.callee.property.name}`)

/**
 * Every entry the code under dirs can write, against the log's own rule. others: the names that go to another log (a pattern
 * each), skip: folders that write none of ours. Any other name the log does not know is a problem, whoever is handed the entry.
 * → { entries: how many places were read, problems: ['file:line …'], unread: ['file:line …'], handedOn: ['file:line …'] (entries
 *   whose name comes from outside the file that writes them: each is read where the name is) }
 */
export function checkEntries({ root, dirs, actions, detailKeys, targetTypes, actorKinds, vias, others = [], skip = [] }) {
  const reader = createReader(root)
  const unknown = (name) => !Object.hasOwn(actions, name) && !others.some((one) => one.test(name))
  const problems = new Set()
  const unread = new Set()
  const handedOn = new Set()
  let entries = 0
  const paths = sourcesIn(root, dirs).filter((path) => !skip.some((one) => path.includes(one)) && /audit|record|action/.test(readFileSync(path, 'utf8')))
  // the objects handed to something that writes entries (audit.record, a service's own audit or record), and an action's audit spec
  const written = new Set()
  const write = (values) => {
    for (const { object } of values) {
      if (!object || written.has(object)) continue
      written.add(object)
      // { ...entry, at }: what it was made from is the entry
      for (const one of object.properties) if (one.type === 'SpreadElement') write(reader.values(one.argument))
    }
  }
  for (const path of paths) {
    for (const node of reader.file(path).nodes) {
      const given = CALL.test(node.type) && LOG_CALL.test(calleeName(node)) ? node.arguments[0] : node.type === 'ObjectProperty' && keyOf(node.key) === 'audit' && node.value.type === 'ObjectExpression' ? node.value : null
      if (given && given.type !== 'SpreadElement') write(reader.values(given))
    }
  }
  for (const path of paths) {
    const { nodes } = reader.file(path)
    const at = (node, words) => `${path.slice(root.length)}:${node.loc.start.line} ${words}`
    const accounted = new Set()
    const holds = (node, names, list) => {
      for (const one of list) {
        if (one.fn) { holds(node, names, reader.returnsOf(one.fn).flatMap(reader.values)); continue }
        // (an entry with no name of its own hands on what it was given: that is read where the name is)
        if (one.open) { if (names) unread.add(at(node, `${names}: its details, ${one.open}`)); continue }
        if (!one.object) continue
        const { keys, opens } = reader.fields(one.object)
        if (names) for (const why of opens) unread.add(at(node, `${names}: its details, ${why}`))
        for (const [key, value] of keys) {
          if (!detailKeys.includes(key)) problems.add(at(node, `${names || 'an entry'}: the log knows no detail "${key}"`))
          else if (value.flatMap(reader.values).some((v) => v.object || v.list || v.fn)) problems.add(at(node, `${names || 'an entry'}: the detail "${key}" is a list or an object`))
        }
      }
    }
    for (const node of nodes) {
      if (node.type === 'ObjectExpression' && node.properties.some((one) => keyOf(one.key) === 'action')) {
        const { keys } = reader.fields(node)
        const named = keys.get('action').flatMap(reader.values)
        const known = named.filter((one) => one.text !== undefined && Object.hasOwn(actions, one.text))
        const parent = reader.parentOf(node)
        const direct = CALL.test(parent?.type || '') && parent.arguments[0] === node && toTheLog(parent)
        // built here and handed over elsewhere: what has the shape of an entry, and a name like ours (a.b), is one
        const shaped = named.some((one) => /^\w+(\.\w+)+$/.test(one.text ?? '')) && ['target', 'actor', 'details'].some((key) => keys.has(key))
        if (!known.length && !written.has(node) && !shaped) continue
        // (what goes straight to our log has no other to go to; an entry whose name comes from elsewhere is held to the rule there)
        if (!direct && !known.length && named.every((one) => one.text === undefined || others.some((other) => other.test(one.text)))) continue
        entries += 1
        for (const one of named) {
          if (one.node) accounted.add(one.node)
          if (one.text !== undefined && (direct ? !Object.hasOwn(actions, one.text) : unknown(one.text))) problems.add(at(node, `the log knows no "${one.text}"`))
        }
        const names = [...new Set(known.map((one) => one.text))].join(', ')
        if (direct) {
          for (const key of keys.keys()) if (!ENTRY_KEYS.includes(key)) problems.add(at(node, `${names || 'an entry'}: an entry holds no "${key}"`))
          for (const one of named) if (one.open) handedOn.add(at(node, one.open))
        }
        holds(node, names, (keys.get('details') || []).flatMap(reader.values))
        for (const via of (keys.get('via') || []).flatMap(reader.values)) if (via.text !== undefined && !vias.includes(via.text)) problems.add(at(node, `${names || 'an entry'}: nothing comes through "${via.text}"`))
        for (const actor of (keys.get('actor') || []).flatMap(reader.values)) {
          for (const kind of actor.object ? (reader.fields(actor.object).keys.get('kind') || []).flatMap(reader.values) : []) if (kind.text !== undefined && !actorKinds.includes(kind.text)) problems.add(at(node, `${names || 'an entry'}: no actor is a "${kind.text}"`))
        }
        for (const target of (keys.get('target') || []).flatMap(reader.values).flatMap((one) => (one.fn ? reader.returnsOf(one.fn).flatMap(reader.values) : [one]))) {
          if (!target.object) continue
          const has = reader.fields(target.object).keys
          for (const key of has.keys()) if (!['type', 'id', 'name'].includes(key)) problems.add(at(node, `${names || 'an entry'}: a target holds no "${key}"`))
          for (const type of (has.get('type') || []).flatMap(reader.values)) if (type.text !== undefined && !targetTypes.includes(type.text)) problems.add(at(node, `${names || 'an entry'}: no target is a "${type.text}"`))
        }
      }
      // record('slate.renamed', what, { … }): the name first, its details in an object after it
      if (CALL.test(node.type) && LOG_CALL.test(calleeName(node)) && ['StringLiteral', 'ConditionalExpression'].includes(node.arguments[0]?.type)) {
        const [first, ...rest] = node.arguments
        for (const { text, node: name } of reader.values(first).filter((one) => one.text !== undefined)) {
          if (Object.hasOwn(actions, text)) {
            entries += accounted.has(name) ? 0 : 1
            accounted.add(name)
            // what stands after the name and can be read as an object with details; the thing itself (a recipe, a slate) cannot
            holds(node, text, rest.flatMap((one, i) => (i > 0 || /^(ObjectExpression|ConditionalExpression|CallExpression)$/.test(one.type) ? reader.values(one) : [])))
          } else if (unknown(text)) problems.add(at(node, `the log knows no "${text}"`))
        }
      }
    }
    // no name of the log's is left unread: a name that is compared, listed or a key of something else is no entry
    for (const node of nodes) {
      if (node.type !== 'StringLiteral' || !Object.hasOwn(actions, node.value) || accounted.has(node)) continue
      let parent = reader.parentOf(node)
      while (parent.type === 'ConditionalExpression') parent = reader.parentOf(parent)
      const elsewhere = parent.type === 'BinaryExpression' || parent.type === 'ArrayExpression' || (parent.type === 'ObjectProperty' && keyOf(parent.key) !== 'action') || (CALL.test(parent.type) && /^(add|has|includes)$/.test(calleeName(parent)))
      if (!elsewhere) unread.add(at(node, `${node.value}: named where no entry was read`))
    }
  }
  return { entries, problems: [...problems], unread: [...unread], handedOn: [...handedOn] }
}
