#!/usr/bin/env node
// The architecture role table (web/app/imports/api/common/architecture/roles.mjs) as saved note
// options, for pages that draw a slate without the app: the slatebox.com recipe demos. Each role's
// note and icon are written the way the engine stores them after add_nodes (slateboxjs/shapes
// prepareShape and storeCustomShape), so the demo draws what a recipe run draws.
//
//   node scripts/architecture-role-looks.mjs <out.js>
//
// The file is stamped with this repository's commit, so a page says which table it copied.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { ROLE_LOOKS, roleIcon, roleShape } from '../web/app/imports/api/common/architecture/roles.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The engine as the app has it (a web/app dependency).
const { prepareShape } = createRequire(path.join(root, 'web/app/package.json'))('slateboxjs/shapes')

/** Note options for a shape (a name or an outline), as the engine stores them. */
export function shapeOptions(shape) {
  if (typeof shape === 'string') return { shape, vectorPath: shape, shapeHint: shape }
  const prepared = prepareShape(shape)
  if (!prepared.ok) throw new Error(`${shape.name}: ${prepared.message}`)
  const s = prepared.shape
  return { shape: 'custom', shapeHint: 'custom', vectorPath: s.d, fillRule: s.fillRule, textBox: s.textBox, shapeRef: { name: s.name } }
}

export function roleLooks() {
  const out = {}
  for (const [role, look] of Object.entries(ROLE_LOOKS)) {
    const icon = roleIcon(role)
    out[role] = {
      label: look.label,
      size: look.size,
      colors: look.colors,
      dashed: Boolean(look.dashed),
      shape: shapeOptions(roleShape(role)),
      iconAt: look.iconAt,
      icon: icon ? { key: icon.key, shape: shapeOptions({ name: icon.name, d: icon.d, fillRule: icon.fillRule }), aspect: icon.aspect, credit: icon.credit } : null,
    }
  }
  return out
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]
  if (!out) {
    console.error('Usage: node scripts/architecture-role-looks.mjs <out.js>')
    process.exit(2)
  }
  let sha = 'unknown'
  try {
    sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  } catch {}
  fs.writeFileSync(out, `// Written by app.slatebox.com scripts/architecture-role-looks.mjs from roles.mjs @ ${sha}. Do not edit by hand:
// run it again when the app's role table changes. Icons: public domain (CC0), from Noun Project.
export const ROLE_LOOKS_REVISION = ${JSON.stringify(sha)};
export const ROLE_LOOKS = ${JSON.stringify(roleLooks(), null, 1)};
`)
  console.log(`Wrote ${out}`)
}
