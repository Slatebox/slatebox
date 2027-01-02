// Every place the app's pages write a value that is not fixed in the code into a style, a sheet, markup or an address,
// read from the syntax tree (scripts/style-sinks.test.mjs keeps the list). A value counts as fixed when it comes, through
// constants, imports, components' props and functions' answers, from literals, numbers, the theme or a check that lets
// only plain values through.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const K = ts.SyntaxKind
// What lets only a plain color, background, word or quoted address through (svg-values.mjs, canvasTheme and the like).
export const CHECKS = new Set(['plainColor', 'plainColors', 'plainBackground', 'plainFont', 'cssUrl', 'tintCss', 'normalHex', 'agentInk', 'loadsNothing'])
// Answers a number, or text a style cannot be broken with, whatever it is given.
const NUMERIC = new Set(['Number', 'parseInt', 'parseFloat', 'min', 'max', 'round', 'floor', 'ceil', 'abs', 'sqrt', 'toFixed', 'length', 'spacing', 'clamp', 'trunc', 'sin', 'cos', 'hypot', 'pow', 'random', 'now'])
const COLOR_MATH = new Set(['readableInk', 'alpha', 'darken', 'lighten', 'emphasize', 'getContrastText'])
// Style names whose value is never drawn from text: React and Emotion write numbers as they are.
const STYLE_ATTRS = new Set(['sx', 'style', 'css', 'slotProps', 'componentsProps', 'GlobalStyles.styles', 'PaperProps', 'MenuListProps', 'contentStyle', 'containerStyle'])
// MUI's system props: on Box, Typography, Stack, Grid and Link they are styles too.
const SYSTEM = new Set(['bgcolor', 'backgroundColor', 'background', 'color', 'border', 'borderColor', 'borderTop', 'borderBottom', 'borderLeft', 'borderRight', 'borderRadius', 'boxShadow', 'width', 'height', 'maxWidth', 'minWidth', 'maxHeight', 'minHeight', 'fontFamily', 'fontSize', 'fontWeight', 'gridTemplateColumns', 'display', 'gap', 'm', 'p', 'mt', 'mb', 'ml', 'mr', 'mx', 'my', 'pt', 'pb', 'pl', 'pr', 'px', 'py'])
const SYSTEM_ON = new Set(['Box', 'Typography', 'Stack', 'Grid', 'Link', 'Container'])
const ADDRESS = new Set(['href', 'src', 'srcSet', 'xlinkHref', 'xlink:href', 'poster', 'action', 'formAction', 'srcDoc', 'data'])

const LOADS_NOTHING = /^(color|backgroundColor|background-color|(max|min)?-?(width|height)|left|top|right|bottom|opacity|transform|transformOrigin|display|visibility|font(Family|Size|Weight|-family|-size|-weight)?|z-?index|line-?height|(border|margin|padding|outline|text|overflow|white|touch|pointer|user|webkit|align|justify|letter|scroll|grid|stroke|animation|transition)[\w-]*|(flex|gap|inset|position|translate|scale|rotate|resize|direction|caretColor|contain|will-?change|top|order|columns?))$/i

export function walkFiles(roots) {
  const out = []
  const go = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, entry.name)
      if (entry.isDirectory()) { if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) go(at) }
      else if (/\.(jsx?|mjs|tsx?)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) out.push(at)
    }
  }
  roots.filter((root) => fs.existsSync(root)).forEach(go)
  return out
}

export function project(files) {
  const mods = new Map()
  const read = (file) => {
    if (mods.has(file)) return mods.get(file)
    if (!fs.existsSync(file)) { mods.set(file, null); return null }
    const text = fs.readFileSync(file, 'utf8')
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /[xs]$/.test(file) && !/mjs$/.test(file) ? /ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JSX : ts.ScriptKind.JS)
    const mod = { file, source, imports: new Map(), exports: new Map(), stars: [] }
    mods.set(file, mod)
    for (const node of source.statements) {
      if (ts.isImportDeclaration(node)) {
        const from = node.moduleSpecifier.text
        const clause = node.importClause
        if (clause?.name) mod.imports.set(clause.name.text, { from, name: 'default' })
        const named = clause?.namedBindings
        if (named && ts.isNamespaceImport(named)) mod.imports.set(named.name.text, { from, name: '*' })
        else named?.elements.forEach((el) => mod.imports.set(el.name.text, { from, name: (el.propertyName || el.name).text }))
      } else if (ts.isExportDeclaration(node)) {
        const from = node.moduleSpecifier?.text
        if (!node.exportClause) mod.stars.push(from)
        else node.exportClause.elements?.forEach((el) => mod.exports.set(el.name.text, { from, name: (el.propertyName || el.name).text }))
      } else if (ts.isExportAssignment(node)) mod.exports.set('default', { node: node.expression })
      else if (node.modifiers?.some((m) => m.kind === K.ExportKeyword)) {
        const isDefault = node.modifiers.some((m) => m.kind === K.DefaultKeyword)
        if (ts.isVariableStatement(node)) node.declarationList.declarations.forEach((d) => ts.isIdentifier(d.name) && mod.exports.set(d.name.text, { node: d }))
        else if (node.name) mod.exports.set(isDefault ? 'default' : node.name.text, { node })
        else if (isDefault) mod.exports.set('default', { node })
      }
    }
    return mod
  }
  const locate = (mod, from) => {
    if (!from?.startsWith('.')) return null
    const base = path.resolve(path.dirname(mod.file), from)
    for (const end of ['', '.jsx', '.js', '.mjs', '.ts', '.tsx', '/index.js', '/index.jsx', '/index.mjs']) if (fs.existsSync(base + end) && fs.statSync(base + end).isFile()) return read(base + end)
    return null
  }
  files.forEach(read)
  return { mods, read, locate }
}

const isFn = (n) => n && (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n))
const bare = (n) => { while (n && (ts.isParenthesizedExpression(n) || n.kind === K.AsExpression || ts.isAwaitExpression(n))) n = n.expression; return n }
const nameOf = (n) => (n && (ts.isIdentifier(n) || ts.isStringLiteralLike(n) || ts.isNumericLiteral(n)) ? n.text : null)

/** The declaration an identifier means where it stands: { node, kind, path } (path: the property taken from it). */
function declared(id) {
  const name = id.text
  let child = id
  for (let at = id.parent; at; child = at, at = at.parent) {
    if (isFn(at)) {
      for (const [index, p] of at.parameters.entries()) {
        const found = bound(p.name, name, [])
        if (found) return { kind: 'param', fn: at, index, path: found.path, fallback: found.fallback, rest: found.rest || !!p.dotDotDotToken, whole: p.initializer }
      }
      if (at.name && at.name.text === name && ts.isFunctionExpression(at)) return { kind: 'fn', node: at }
    }
    if ((ts.isForOfStatement(at) || ts.isForStatement(at) || ts.isForInStatement(at)) && at.initializer && ts.isVariableDeclarationList(at.initializer)) {
      for (const d of at.initializer.declarations) {
        const found = bound(d.name, name, [])
        if (found) return ts.isForOfStatement(at) ? { kind: 'of', node: at.expression, path: found.path, fallback: found.fallback } : { kind: 'var', node: d, path: found.path, list: at.initializer }
      }
    }
    const statements = ts.isBlock(at) || ts.isSourceFile(at) || ts.isCaseClause(at) || ts.isDefaultClause(at) ? at.statements : null
    for (const s of statements || []) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) {
        const found = bound(d.name, name, [])
        if (found) return { kind: 'var', node: d, path: found.path, fallback: found.fallback, rest: found.rest, scope: at, let: !(s.declarationList.flags & ts.NodeFlags.Const) }
      }
      else if (ts.isFunctionDeclaration(s) && s.name?.text === name) return { kind: 'fn', node: s }
      else if (ts.isClassDeclaration(s) && s.name?.text === name) return { kind: 'class', node: s }
    }
  }
  return null
}
function bound(pattern, name, at) {
  if (ts.isIdentifier(pattern)) return pattern.text === name ? { path: at } : null
  for (const [index, el] of (pattern.elements || []).entries()) {
    if (!ts.isBindingElement(el)) continue
    const key = ts.isArrayBindingPattern(pattern) ? String(index) : nameOf(el.propertyName) ?? nameOf(el.name)
    const found = bound(el.name, name, el.dotDotDotToken ? at : [...at, key ?? '*'])
    if (found) return { fallback: el.initializer, rest: !!el.dotDotDotToken, ...found }
  }
  return null
}

export function analysis(roots) {
  const files = walkFiles(roots)
  const { mods, locate } = project(files)
  const modOf = (node) => mods.get(node.getSourceFile().fileName)
  // Where each component is used, and each function called: name -> [node]
  const uses = new Map()
  const calls = new Map()
  const add = (map, key, value) => (map.get(key) ?? map.set(key, []).get(key)).push(value)
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) add(uses, node.tagName.getText().split('.').pop(), node)
    else if (ts.isCallExpression(node)) add(calls, ts.isIdentifier(node.expression) ? node.expression.text : node.expression.name?.text, node)
    ts.forEachChild(node, visit)
  }
  for (const file of files) visit(mods.get(file).source)

  const exported = (mod, name, seen = new Set()) => {
    if (!mod || seen.has(mod)) return null
    seen.add(mod)
    const found = mod.exports.get(name)
    if (found?.node) return { mod, node: found.node }
    if (found) return found.from ? exported(locate(mod, found.from), found.name, seen) : top(mod, found.name)
    for (const star of mod.stars) { const hit = exported(locate(mod, star), name, seen); if (hit) return hit }
    return null
  }
  const top = (mod, name) => {
    for (const s of mod.source.statements) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (nameOf(d.name) === name) return { mod, node: d }
      if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name?.text === name) return { mod, node: s }
    }
    const imported = mod.imports.get(name)
    return imported ? exported(locate(mod, imported.from), imported.name) : null
  }

  const memo = new Map()
  const busy = new Set()
  /** Why a value is not fixed (its text), or null when it is. `at`: the properties taken from it. */
  function loose(raw, at = [], depth = 0) {
    const node = bare(raw)
    if (!node) return null
    const key = `${node.getSourceFile().fileName}:${node.pos}:${node.end}:${at.join('.')}`
    if (memo.has(key)) return memo.get(key)
    if (busy.has(key)) return null
    if (depth > 60) return 'too deep'
    busy.add(key)
    const answer = judge(node, at, depth + 1)
    busy.delete(key)
    memo.set(key, answer)
    return answer
  }
  const any = (nodes, at, depth) => { for (const n of nodes) { const why = loose(n, at, depth); if (why) return why } return null }
  const short = (node) => node.getText().replace(/\s+/g, ' ').slice(0, 90)

  function answersOf(fn) {
    if (fn.body && !ts.isBlock(fn.body)) return [fn.body]
    const out = []
    const go = (n) => { if (isFn(n)) return; if (ts.isReturnStatement(n)) { if (n.expression) out.push(n.expression) } else ts.forEachChild(n, go) }
    if (fn.body) ts.forEachChild(fn.body, go)
    return out
  }
  function property(object, name) {
    let spread = []
    for (const p of object.properties) {
      if (ts.isSpreadAssignment(p)) spread.push(p.expression)
      else if ((nameOf(p.name)) === name) { spread = []; return { value: ts.isShorthandPropertyAssignment(p) ? p.name : ts.isPropertyAssignment(p) ? p.initializer : p, shorthand: ts.isShorthandPropertyAssignment(p) } }
    }
    return { spread, computed: object.properties.filter((p) => p.name && ts.isComputedPropertyName(p.name) && ts.isPropertyAssignment(p)).map((p) => p.initializer) }
  }

  function fromDeclared(d, at, node, depth) {
    if (d.kind === 'fn') return at.length ? null : null
    if (d.kind === 'class') return null
    if (d.fallback) { const why = loose(d.fallback, at.slice(d.path.length ? 0 : 0), depth); if (why) return why }
    if (d.kind === 'of') return loose(d.node, ['*', ...d.path, ...at], depth)
    if (d.kind === 'var') {
      const init = d.node.initializer
      const parts = []
      if (init) parts.push(loose(init, [...d.path, ...at], depth))
      if (d.let && d.scope) {
        const go = (n) => {
          if (ts.isBinaryExpression(n) && n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment && ts.isIdentifier(n.left) && n.left.text === node.text) parts.push(loose(n.right, at, depth))
          ts.forEachChild(n, go)
        }
        go(d.scope)
      }
      return parts.find(Boolean) || null
    }
    // a parameter: every place that hands it over
    const fn = d.fn
    const name = ts.isFunctionDeclaration(fn) ? fn.name?.text : holderName(fn)
    const isPart = name && /^[A-Z]/.test(name)
    if (d.whole) { const why = loose(d.whole, [...d.path, ...at], depth); if (why) return why }
    if (isPart && d.index === 0 && (uses.get(name)?.length || calls.get(name)?.length)) {
      const [prop, ...more] = [...d.path, ...at]
      if (prop === undefined || d.rest) return `${name}'s props`
      for (const use of uses.get(name) || []) {
        for (const a of use.attributes.properties) {
          if (ts.isJsxSpreadAttribute(a)) { const why = loose(a.expression, [prop, ...more], depth); if (why) return why }
          else if (a.name.getText() === prop && a.initializer) {
            const why = ts.isJsxExpression(a.initializer) ? loose(a.initializer.expression, more, depth) : null
            if (why) return `${why} < ${name}.${prop}`
          }
        }
      }
      return null
    }
    // an inline function handed to map, sort...: the list's items; a callback given the theme: fixed
    const host = fn.parent && ts.isCallExpression(fn.parent) ? fn.parent : null
    const method = host && ts.isPropertyAccessExpression(host.expression) ? host.expression.name.text : null
    if (method && ['map', 'flatMap', 'forEach', 'filter', 'find', 'some', 'every'].includes(method)) return d.index === 0 ? loose(host.expression.expression, ['*', ...d.path, ...at], depth) : null
    if (method === 'from' && d.index === 1) return null
    if (inStyle(fn) || (host && /^(createTheme|styled|useTheme|makeStyles|useMediaQuery)$/.test(host.expression.getText()))) return null
    if (nameIsTheme(fn.parameters[d.index])) return null
    if (name && calls.get(name)?.length) {
      for (const call of calls.get(name)) {
        const given = call.arguments[d.index]
        if (given) { const why = loose(given, [...d.path, ...at], depth); if (why) return `${why} < ${name}()` }
      }
      return null
    }
    return `parameter ${[node.text, ...at].join('.')} of ${name || 'a function'}`
  }
  const nameIsTheme = (p) => p && ts.isIdentifier(p.name) && /^(theme|t)$/i.test(p.name.text) && p.name.text !== 'T'
  const holderName = (fn) => {
    let p = fn.parent
    while (p && ts.isCallExpression(p)) p = p.parent // memo(forwardRef(...))
    return p && ts.isVariableDeclaration(p) ? nameOf(p.name) : p && ts.isPropertyAssignment(p) ? nameOf(p.name) : null
  }
  const inStyle = (fn) => { const p = fn.parent; return (ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent) && STYLE_ATTRS.has(p.parent.name.getText())) || (ts.isPropertyAssignment(p) && inSx(p)) }
  const inSx = (n) => { for (let p = n; p; p = p.parent) { if (ts.isJsxAttribute(p)) return STYLE_ATTRS.has(p.name.getText()); if (isFn(p) && p !== n) return false } return false }

  function judge(node, at, depth) {
    switch (node.kind) {
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: case K.NumericLiteral: case K.TrueKeyword: case K.FalseKeyword: case K.NullKeyword:
      case K.PrefixUnaryExpression: case K.PostfixUnaryExpression: case K.TypeOfExpression: case K.VoidExpression: case K.RegularExpressionLiteral: case K.DeleteExpression: case K.BigIntLiteral:
        return null
      case K.JsxElement: case K.JsxSelfClosingElement: case K.JsxFragment: return null
      case K.TemplateExpression: return any(node.templateSpans.map((s) => s.expression), [], depth)
      case K.ConditionalExpression: return any([hexTested(node.condition, node.whenTrue) ? null : node.whenTrue, node.whenFalse], at, depth)
      case K.TaggedTemplateExpression: return any((node.template.templateSpans || []).map((s) => s.expression), [], depth)
      case K.VariableDeclaration: return node.initializer ? loose(node.initializer, at, depth) : null
      case K.FunctionDeclaration: case K.ArrowFunction: case K.FunctionExpression: case K.MethodDeclaration: return any(answersOf(node), at, depth)
      case K.ArrayLiteralExpression: {
        const [first, ...rest] = at
        if (/^\d+$/.test(first || '') && node.elements[first] && !node.elements.some(ts.isSpreadElement)) return loose(node.elements[first], rest, depth)
        for (const el of node.elements) { const why = ts.isSpreadElement(el) ? loose(el.expression, at, depth) : loose(el, first === undefined ? [] : rest, depth); if (why) return why }
        return null
      }
      case K.ObjectLiteralExpression: {
        const [first, ...rest] = at
        if (first === undefined || first === '*') return any(node.properties.map((p) => (ts.isSpreadAssignment(p) ? p.expression : ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer ?? p)), first === '*' ? rest : [], depth)
        const got = property(node, first)
        if (got.value) return got.shorthand ? identifier(got.value, rest, depth) : loose(got.value, rest, depth)
        return any(got.spread, at, depth) || any(got.computed, rest, depth)
      }
      case K.BinaryExpression: {
        const op = node.operatorToken.kind
        if (op === K.PlusToken) return any([node.left, node.right], [], depth)
        if (op === K.BarBarToken || op === K.QuestionQuestionToken) return any([node.left, node.right], at, depth)
        if (op === K.AmpersandAmpersandToken || op === K.CommaToken) return loose(node.right, at, depth)
        if (op === K.EqualsToken) return loose(node.right, at, depth)
        return null // arithmetic and comparisons answer numbers and booleans
      }
      case K.PropertyAccessExpression: {
        if (/^(theme|t)\.(palette|vars|shape|typography|shadows|transitions|zIndex|breakpoints)\b/.test(node.getText()) || /^theme\.palette\b/.test(node.getText())) return null
        if (/^(length|clientWidth|clientHeight|innerWidth|innerHeight|offsetWidth|offsetHeight|scrollHeight|scrollTop|currentTime|size)$/.test(node.name.text)) return null
        return loose(node.expression, [node.name.text, ...at], depth)
      }
      case K.ElementAccessExpression: { const k = bare(node.argumentExpression); return loose(node.expression, [ts.isStringLiteralLike(k) || ts.isNumericLiteral(k) ? k.text : '*', ...at], depth) }
      case K.NewExpression: return /^(Map|Set|WeakMap)$/.test(node.expression.getText()) ? any(node.arguments || [], [], depth) : `new ${node.expression.getText()}`
      case K.CallExpression: return called(node, at, depth)
      case K.Identifier: return identifier(node, at, depth)
      case K.MetaProperty: return null
      default: return `${K[node.kind]} ${short(node)}`
    }
  }

  // `HEX.test(x) ? x : other`, with a pattern that is one hex color from its start to its end
  function hexTested(condition, value) {
    const plain = (n) => n.getText().replace(/\?\.(?=\[)/g, '').replace(/\?\./g, '.')
    const text = plain(value)
    const go = (n) => {
      n = bare(n)
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.AmpersandAmpersandToken) return go(n.left) || go(n.right)
      if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== 'test') return false
      const given = n.arguments[0] ? plain(n.arguments[0]) : ''
      if (given !== text && given !== `String(${text})` && given !== `${text} || ''` && given !== `String(${text} || '')`) return false
      let pattern = bare(n.expression.expression)
      if (ts.isIdentifier(pattern)) {
        const mod = modOf(pattern)
        const imported = mod.imports.get(pattern.text)
        const hit = imported ? exported(locate(mod, imported.from), imported.name)?.node : declared(pattern)?.node
        pattern = hit && bare(ts.isVariableDeclaration(hit) ? hit.initializer : hit)
      }
      return !!pattern && pattern.kind === K.RegularExpressionLiteral && /^\/\^#[^|]*\$\/i?$/.test(pattern.text.replace(/\([^()]*\)/g, ''))
    }
    return go(condition)
  }

  function identifier(node, at, depth) {
    if (['undefined', 'NaN', 'Infinity'].includes(node.text)) return null
    const path_ = [node.text, ...at].join('.')
    const d = declared(ts.isShorthandPropertyAssignment(node.parent) ? Object.assign(Object.create(node), { parent: node.parent.parent }) : node)
    if (d) return fromDeclared(d, at, node, depth)
    const mod = modOf(node)
    const imported = mod?.imports.get(node.text)
    if (imported) {
      const target = locate(mod, imported.from)
      if (!target && (/^@mui\/material\/colors/.test(imported.from) || (/^slateboxjs/.test(imported.from) && /^[A-Z_]+$/.test(imported.name)))) return null // the engine's and MUI's own constants
      if (!target) return `import ${path_} from ${imported.from}`
      if (imported.name === '*') { const hit = exported(target, at[0]); return hit ? loose(hit.node, at.slice(1), depth) : `import ${path_}` }
      const hit = exported(target, imported.name)
      return hit ? loose(hit.node, at, depth) : /\.json$/.test(imported.from) ? null : `import ${path_}`
    }
    return path_
  }

  function called(node, at, depth) {
    const callee = bare(node.expression)
    const name = ts.isIdentifier(callee) ? callee.text : callee.name?.text
    if (CHECKS.has(name) || NUMERIC.has(name)) return null
    if (name === 'useTheme' || name === 'keyframes') return any(node.arguments, [], depth)
    if (name === 'useMediaQuery' || name === 'useId' || name === 'useReducedMotion') return null
    if (COLOR_MATH.has(name)) return any(node.arguments, [], depth)
    if (name === 'useMemo' || name === 'useCallback') return loose(node.arguments[0], at, depth)
    if (name === 'useRef') return loose(node.arguments[0], at[0] === 'current' ? at.slice(1) : at, depth) || refWrites(node, at.slice(1), depth)
    if (name === 'useState') {
      if (at[0] === '1') return null
      const start = loose(node.arguments[0], at.slice(1), depth)
      if (start) return start
      const holder = node.parent && ts.isVariableDeclaration(node.parent) && ts.isArrayBindingPattern(node.parent.name) ? nameOf(node.parent.name.elements[1]?.name) : null
      for (const call of (holder && calls.get(holder)) || []) if (call.getSourceFile() === node.getSourceFile() && call.arguments[0]) {
        const why = loose(call.arguments[0], at.slice(1), depth)
        if (why) return `${why} < ${holder}()`
      }
      return null
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const object = callee.expression
      if (/^theme\.(transitions|breakpoints|typography|spacing|shape)\b/.test(object.getText())) return null
      if (name === 'applyStyles') return loose(node.arguments[1], at, depth)
      if (['map', 'flatMap'].includes(name)) return loose(node.arguments[0], at[0] === undefined ? [] : at.slice(1), depth)
      if (['filter', 'slice', 'sort', 'reverse', 'toSorted', 'concat', 'flat'].includes(name)) return loose(object, at, depth) || (name === 'concat' ? any(node.arguments, at, depth) : null)
      if (['find', 'at', 'pop', 'shift', 'get'].includes(name)) return loose(object, ['*', ...at], depth)
      if (['trim', 'toLowerCase', 'toUpperCase', 'join', 'split', 'replace', 'replaceAll', 'toString', 'padStart', 'repeat', 'charAt', 'substring'].includes(name)) return loose(object, [], depth) || (/^replace/.test(name) ? any(node.arguments.slice(1), [], depth) : null)
      if (['includes', 'startsWith', 'endsWith', 'test', 'has', 'some', 'every', 'indexOf', 'toLocaleString', 'getBoundingClientRect', 'charCodeAt'].includes(name)) return null
      if (object.getText() === 'Object' && ['freeze', 'assign', 'values', 'fromEntries', 'entries', 'keys'].includes(name)) return any(node.arguments, name === 'freeze' || name === 'assign' ? at : at.slice(1), depth)
      if (object.getText() === 'React') return called(ts.factory.createCallExpression ? Object.assign(Object.create(node), { expression: callee.name }) : node, at, depth)
      return `call ${short(callee)}()${at.length ? `.${at.join('.')}` : ''}`
    }
    if (['String', 'Array', 'Boolean', 'structuredClone'].includes(name)) return name === 'Boolean' ? null : any(node.arguments, at, depth)
    if (!name) return isFn(callee) ? any(answersOf(callee), at, depth) : `call ${short(node)}`
    const d = declared(callee)
    let hit = d?.kind === 'fn' ? d.node : d?.kind === 'var' ? bare(d.node.initializer) : null
    if (!d) { const mod = modOf(callee); const imported = mod?.imports.get(name); const target = imported && locate(mod, imported.from); hit = target ? exported(target, imported.name)?.node : null }
    if (hit && ts.isVariableDeclaration(hit)) hit = bare(hit.initializer)
    if (hit && ts.isCallExpression(hit) && /^(useCallback|memo|React\.useCallback)$/.test(hit.expression.getText())) hit = bare(hit.arguments[0])
    if (isFn(hit)) return any(answersOf(hit), at, depth)
    return `call ${name}()${at.length ? `.${at.join('.')}` : ''}`
  }
  function refWrites(node, at, depth) {
    const holder = node.parent && ts.isVariableDeclaration(node.parent) ? nameOf(node.parent.name) : null
    if (!holder) return null
    let why = null
    const go = (n) => {
      if (why) return
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken && n.left.getText() === `${holder}.current`) why = loose(n.right, at, depth)
      ts.forEachChild(n, go)
    }
    go(node.getSourceFile())
    return why
  }

  const sinks = []
  const note = (node, kind, name, value, why) => {
    const file = node.getSourceFile()
    sinks.push({ file: path.relative(process.cwd(), file.fileName), line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind, name, value: short(value), why, checked: why === null })
  }
  /** Every value inside a style object, each with its own name. */
  function styles(raw, kind, name) {
    const node = bare(raw)
    if (!node) return
    if (ts.isObjectLiteralExpression(node)) {
      for (const p of node.properties) {
        if (ts.isSpreadAssignment(p)) styles(p.expression, kind, name)
        else if (ts.isShorthandPropertyAssignment(p)) leaf(p.name, kind, p.name.text)
        else if (ts.isPropertyAssignment(p)) {
          const key = ts.isComputedPropertyName(p.name) ? null : nameOf(p.name)
          if (key === null) { const why = loose(p.name.expression); if (why) note(p, kind, '[key]', p.name.expression, why) }
          styles(p.initializer, kind, key ?? '[key]')
        }
      }
    } else if (ts.isConditionalExpression(node)) { styles(node.whenTrue, kind, name); styles(node.whenFalse, kind, name) }
    else if (ts.isBinaryExpression(node) && [K.AmpersandAmpersandToken].includes(node.operatorToken.kind)) styles(node.right, kind, name)
    else if (ts.isArrayLiteralExpression(node)) node.elements.forEach((el) => styles(ts.isSpreadElement(el) ? el.expression : el, kind, name))
    else if (isFn(node)) answersOf(node).forEach((n) => styles(n, kind, name))
    else if (ts.isCallExpression(node) && /\.applyStyles$/.test(node.expression.getText())) styles(node.arguments[1], kind, name)
    else leaf(node, kind, name)
  }
  function leaf(node, kind, name) {
    // written through the page's own style object, a declaration cannot be broken out of, and these load nothing
    if (kind === 'style' && LOADS_NOTHING.test(name)) return
    const why = ts.isIdentifier(node) && ts.isShorthandPropertyAssignment(node.parent) ? identifier(node, [], 0) : loose(node)
    if (why) note(node, kind, name, node, why)
  }

  /** The style objects among the props handed to a component's parts: { paper: { sx: … } }. */
  function slots(raw) {
    const node = bare(raw)
    if (node && ts.isObjectLiteralExpression(node)) for (const p of node.properties) {
      if (!ts.isPropertyAssignment(p)) continue
      const key = nameOf(p.name)
      if (key === 'sx' || key === 'style') styles(p.initializer, key === 'sx' ? 'css' : 'style', key)
      else slots(p.initializer)
    } else if (node && ts.isConditionalExpression(node)) { slots(node.whenTrue); slots(node.whenFalse) }
  }

  const scan = (node) => {
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText()
      const value = node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression : null
      const tag = node.parent.parent.tagName.getText()
      if (value && /^(slotProps|componentsProps|PaperProps|MenuListProps)$/.test(name)) { slots(value); ts.forEachChild(node, scan); return }
      if (value && (STYLE_ATTRS.has(name) || (tag === 'GlobalStyles' && name === 'styles'))) styles(value, /^(style|containerStyle|contentStyle)$/.test(name) ? 'style' : 'css', name)
      else if (value && SYSTEM.has(name) && SYSTEM_ON.has(tag)) leaf(value, 'css', name)
      // (a link asks for nothing until it is followed, and React refuses one that is a script)
      else if (value && ADDRESS.has(name) && !/^[A-Z]/.test(tag) && (name !== 'href' || tag === 'link')) leaf(value, 'address', name)
      else if (value && /^(fill|stroke|filter|mask|clipPath|stopColor|markerEnd|markerStart|cursor)$/.test(name) && /^[a-z]/.test(tag)) leaf(value, 'paint', name)
      else if (value && name === 'dangerouslySetInnerHTML') note(node, 'markup', name, value, 'markup')
    } else if ((ts.isJsxElement(node)) && node.openingElement.tagName.getText() === 'style') {
      node.children.forEach((c) => ts.isJsxExpression(c) && c.expression && leaf(c.expression, 'css', '<style>'))
    } else if (ts.isCallExpression(node)) {
      const text = node.expression.getText()
      const method = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : text
      if (ts.isCallExpression(node.expression) && /^styled$/.test(node.expression.expression.getText()) ) node.arguments.forEach((a) => styles(a, 'css', 'styled'))
      else if (method === 'setProperty' && node.arguments[1]) leaf(node.arguments[1], 'style', node.arguments[0].getText())
      else if (/^(setAttribute|attr)$/.test(method) && node.arguments[1] && /^['"](style|fill|stroke|filter|href|src|xlink:href|class)['"]$/.test(node.arguments[0].getText())) leaf(node.arguments[1], 'attribute', node.arguments[0].text)
      else if (/^(insertRule|insertAdjacentHTML|write)$/.test(method) && node.arguments.length && /\b(sheet|document|node|el|element|container|root)/i.test(text)) note(node, 'markup', method, node, 'markup')
      else if (text === 'Object.assign' && /\.style$/.test(node.arguments[0]?.getText() || '')) node.arguments.slice(1).forEach((a) => styles(a, 'style', 'Object.assign'))
      else if (/^(css|keyframes|injectGlobal)$/.test(text)) node.arguments.forEach((a) => styles(a, 'css', text))
    } else if (ts.isTaggedTemplateExpression(node) && /^(css|keyframes|styled)/.test(node.tag.getText())) (node.template.templateSpans || []).forEach((s) => leaf(s.expression, 'css', 'template'))
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === K.EqualsToken && ts.isPropertyAccessExpression(node.left)) {
      const left = node.left
      if (/\.style$/.test(left.expression.getText()) || left.name.text === 'cssText') leaf(node.right, left.name.text === 'cssText' ? 'css' : 'style', left.name.text)
      else if (left.name.text === 'innerHTML' || left.name.text === 'outerHTML') { if (loose(node.right)) note(node, 'markup', left.name.text, node.right, 'markup') }
      else if (/^(href|src|srcset|srcdoc|poster)$/.test(left.name.text)) leaf(node.right, 'address', left.name.text)
      else if (left.name.text === 'textContent' && /style|sheet/i.test(left.expression.getText())) leaf(node.right, 'css', 'textContent')
    }
    ts.forEachChild(node, scan)
  }
  for (const file of files) scan(mods.get(file).source)
  return sinks
}
