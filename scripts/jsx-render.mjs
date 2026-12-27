// Test support (MIT): lets a plain Node test import a prop-driven .jsx component and render it to HTML,
// with no bundler. Imported for its side effect (node:module registerHooks): a .jsx file is turned
// into a module here, its JSX into React.createElement calls (with @babel/core from the app's
// node_modules and a small plugin below), and its imports into require() from the file's own folder,
// so @mui/* load their CommonJS builds and React is the app's one copy; an .mjs file stays an import.
// Only for components that import packages and .mjs files (no Meteor, no router): see
// scripts/selfhost-reasons.test.mjs.
import { createRequire, registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const appPackage = fileURLToPath(new URL('../web/app/package.json', import.meta.url))
const appDir = fileURLToPath(new URL('../web/app', import.meta.url))
const appRequire = createRequire(appPackage)
const ROOT_PATH = /^\/(imports|server|client)\// // how the app names its own files
const babel = appRequire('@babel/core')

// React's rule for text between tags: lines trimmed where they meet a line break, joined by a space.
function jsxText(value) {
  const lines = value.split(/\r\n|\n|\r/)
  let out = ''
  lines.forEach((raw, i) => {
    let line = raw.replace(/\t/g, ' ')
    if (i !== 0) line = line.replace(/^ +/, '')
    if (i !== lines.length - 1) line = line.replace(/ +$/, '')
    if (line) out += (out ? ' ' : '') + line
  })
  return out
}

function jsxToCreateElement({ types: t }) {
  const create = (type, props, kids) => t.callExpression(t.memberExpression(t.identifier('React'), t.identifier('createElement')), [type, props, ...kids])
  const tag = (name) => {
    if (t.isJSXIdentifier(name)) return /^[a-z]/.test(name.name) ? t.stringLiteral(name.name) : t.identifier(name.name)
    if (t.isJSXMemberExpression(name)) return t.memberExpression(tag(name.object), t.identifier(name.property.name))
    throw Error('JSX namespaced names are not supported here')
  }
  const props = (attributes) => (attributes.length ? t.objectExpression(attributes.map((a) => {
    if (t.isJSXSpreadAttribute(a)) return t.spreadElement(a.argument)
    const value = a.value == null ? t.booleanLiteral(true) : t.isJSXExpressionContainer(a.value) ? a.value.expression : t.stringLiteral(a.value.value)
    return t.objectProperty(t.stringLiteral(a.name.name), value)
  })) : t.nullLiteral())
  const children = (list) => list.map((child) => {
    if (t.isJSXText(child)) { const text = jsxText(child.value); return text ? t.stringLiteral(text) : null }
    if (t.isJSXExpressionContainer(child)) return t.isJSXEmptyExpression(child.expression) ? null : child.expression
    if (t.isJSXSpreadChild(child)) return t.spreadElement(child.expression)
    return child
  }).filter(Boolean)
  // Imports become require() from the file's folder; a default import takes the CommonJS build's default.
  const req = (source) => t.callExpression(t.identifier('__require'), [t.stringLiteral(source)])
  return {
    visitor: {
      ImportDeclaration(path) {
        const { source, specifiers } = path.node
        // A .mjs file stays an import: it is a real module, the same copy the test imports. (Playwright 1.66 loads what
        // is asked for with require() as CommonJS, which such a file is not.)
        if (source.value.endsWith('.mjs')) {
          if (ROOT_PATH.test(source.value)) source.value = pathToFileURL(appDir + source.value).href
          return
        }
        const ns = path.scope.generateUidIdentifier('module')
        const lines = [t.variableDeclaration('const', [t.variableDeclarator(ns, req(source.value))])]
        for (const s of specifiers) {
          const value = t.isImportDefaultSpecifier(s)
            ? t.logicalExpression('??', t.memberExpression(ns, t.identifier('default')), ns)
            : t.isImportNamespaceSpecifier(s) ? ns : t.memberExpression(ns, t.identifier(s.imported.name))
          lines.push(t.variableDeclaration('const', [t.variableDeclarator(s.local, value)]))
        }
        path.replaceWithMultiple(lines)
      },
      JSXElement: { exit(path) { const open = path.node.openingElement; path.replaceWith(create(tag(open.name), props(open.attributes), children(path.node.children))) } },
      JSXFragment: { exit(path) { path.replaceWith(create(t.memberExpression(t.identifier('React'), t.identifier('Fragment')), t.nullLiteral(), children(path.node.children))) } },
    },
  }
}

registerHooks({
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.jsx')) return next(url, context)
    const code = babel.transformSync(readFileSync(fileURLToPath(url), 'utf8'), {
      babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] }, plugins: [jsxToCreateElement],
    }).code
    // A file that imports by the app's root paths ('/imports/...') or reaches the app's packages from
    // outside web/app (enterprise/, which the app stages at web/app/enterprise) finds them as the app does.
    const source = `import { createRequire as __createRequire } from 'node:module'
const __local = __createRequire(import.meta.url)
const __app = __createRequire(${JSON.stringify(appPackage)})
const __require = (s) => {
  if (/^\\/(imports|server|client)\\//.test(s)) return __app(${JSON.stringify(appDir)} + s)
  // outside web/app, a package is the app's one copy (one React), as in the staged app
  if (${!fileURLToPath(url).startsWith(appDir + '/')} && !s.startsWith('.') && !s.startsWith('/') && !s.startsWith('node:')) return __app(s)
  try { return __local(s) } catch (e) {
    if (e?.code !== 'MODULE_NOT_FOUND') throw e
    // the app's bundler finds a .jsx file named without its extension ('../IntegrationLogo')
    if (s.startsWith('.')) { if (/\\.[a-z]+$/.test(s)) throw e; return __local(s + '.jsx') }
    return __app(s)
  }
}
${code}`
    return { format: 'module', source, shortCircuit: true }
  },
})

/** React and react-dom/server, the app's one copy (the same the rendered component requires). */
export const React = appRequire('react')
export const { renderToStaticMarkup } = appRequire('react-dom/server')
