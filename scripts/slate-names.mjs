// The names the server's code writes at the top of a stored slate (nodes, options, roomTime ...), read from the syntax
// tree: what an update or an insert of the slates collection sets, and the `set` of a save (slate-save-core.mjs). A name
// built from a variable is not seen. For scripts/team-export-fields.test.mjs.
import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'

const WRITES = new Set(['updateOne', 'updateMany', 'updateAsync', 'findOneAndUpdate', 'replaceOne', 'insertOne', 'insertAsync'])
const OPERATORS = new Set(['$set', '$setOnInsert', '$inc', '$min', '$max', '$push', '$addToSet'])
const nameOf = ({ name }) => (name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null)

/** @param {URL} root a folder of the server's code. @returns {Set<string>} */
export function slateNamesWritten(root) {
  const found = new Set()
  const add = (name) => found.add(name.split('.')[0])

  function read(file) {
    const text = readFileSync(file, 'utf8')
    if (!/slates|saveCore/i.test(text)) return
    const source = ts.createSourceFile(file.pathname, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
    const constants = new Map()
    // the object literals an expression may be: through brackets, && and ?:, and a constant of the same file
    const objects = (node, depth = 0) => {
      if (!node || depth > 6) return []
      if (ts.isParenthesizedExpression(node)) return objects(node.expression, depth)
      if (ts.isObjectLiteralExpression(node)) return [node]
      if (ts.isBinaryExpression(node)) return [...objects(node.left, depth + 1), ...objects(node.right, depth + 1)]
      if (ts.isConditionalExpression(node)) return [...objects(node.whenTrue, depth + 1), ...objects(node.whenFalse, depth + 1)]
      if (ts.isIdentifier(node)) return objects(constantAt(node), depth + 1)
      return []
    }
    // what a name stands for where it is used: the declaration in the nearest block around it
    const constantAt = (node) => {
      const known = constants.get(node.text)
      for (let around = node.parent; known && around; around = around.parent) if (known.has(around)) return known.get(around)
      return null
    }
    const each = (node, take, depth = 0) => {
      for (const object of depth > 6 ? [] : objects(node)) for (const part of object.properties) {
        if (ts.isSpreadAssignment(part)) each(part.expression, take, depth + 1)
        else if (nameOf(part)) take(nameOf(part), part.initializer)
      }
    }
    const learn = (node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        let block = node.parent
        while (!ts.isBlock(block) && !ts.isSourceFile(block)) block = block.parent
        if (!constants.has(node.name.text)) constants.set(node.name.text, new Map())
        constants.get(node.name.text).set(block, node.initializer)
      }
      ts.forEachChild(node, learn)
    }
    const look = (node, saving) => {
      let within = saving
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const on = node.expression.expression.getText(source)
        const method = node.expression.name.text
        if (/slates$/i.test(on) && WRITES.has(method)) {
          if (method.startsWith('insert')) each(node.arguments[0], add)
          else each(node.arguments[1], (operator, value) => { if (OPERATORS.has(operator)) each(value, add) })
        }
        within ||= /saveCore$/.test(on) && method === 'save'
      }
      if (within && ts.isPropertyAssignment(node) && nameOf(node) === 'set') each(node.initializer, add)
      ts.forEachChild(node, (child) => look(child, within))
    }
    learn(source)
    look(source, false)
  }

  const walk = (dir) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory()) { if (item.name !== 'node_modules') walk(new URL(`${item.name}/`, dir)) }
      else if (/\.m?js$/.test(item.name)) read(new URL(item.name, dir))
    }
  }
  walk(root)
  return found
}
