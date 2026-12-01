// No two tracked files may be confused for one another by an import or a case-insensitive disk.
//
// Train 31 (2026-11-30): web/app/imports/ui/components/voting/VotingBar.jsx sat beside votingBar.mjs. The
// harness tests imported both by full path and passed; the real Meteor bundle resolved './voting/VotingBar'
// to the wrong file and every page of the app was blank. This test reads the paths git tracks (the whole
// repo, not one folder), so the next such pair fails here instead of in the candidate gate.
//
// It refuses:
// 1. two paths that differ only in case (one of them is lost on a case-insensitive checkout);
// 2. two files in one folder whose names without the extension differ only in case (VotingBar.jsx and
//    votingBar.mjs): an import without the extension names one of them, and which one depends on the disk;
// 3. two code files in one folder with the same name and different code extensions (Note.js and Note.jsx):
//    an import without the extension is ambiguous, and Meteor and Node pick differently.
// Same-named files of other kinds are fine and common (email fixtures login-link.html + login-link.txt,
// logo.png + logo.svg, an n8n node's .node.ts + its .node.json codex): nothing imports them extensionless.
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const CODE = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx'])

export function pathClashes (paths) {
  const byLower = new Map()
  const byStemLower = new Map()
  for (const path of paths) {
    const lower = path.toLowerCase()
    ;(byLower.get(lower) ?? byLower.set(lower, []).get(lower)).push(path)
    const slash = path.lastIndexOf('/')
    const dot = path.lastIndexOf('.')
    const hasExt = dot > slash + 1
    const stem = hasExt ? path.slice(0, dot) : path
    const ext = hasExt ? path.slice(dot).toLowerCase() : ''
    const key = stem.toLowerCase()
    ;(byStemLower.get(key) ?? byStemLower.set(key, []).get(key)).push({ path, stem, ext })
  }
  const clashes = []
  for (const group of byLower.values()) if (group.length > 1) clashes.push({ rule: 'case', paths: group })
  for (const group of byStemLower.values()) {
    if (group.length < 2) continue
    const stems = new Set(group.map(f => f.stem))
    if (stems.size > 1) { clashes.push({ rule: 'stem-case', paths: group.map(f => f.path) }); continue }
    const code = group.filter(f => CODE.has(f.ext))
    if (code.length > 1) clashes.push({ rule: 'code-extension', paths: code.map(f => f.path) })
  }
  return clashes
}

test('the rules catch the train 31 pair and its cousins, and leave same-named assets alone', () => {
  const rules = paths => pathClashes(paths).map(c => c.rule)
  assert.deepEqual(rules(['ui/voting/VotingBar.jsx', 'ui/voting/votingBar.mjs']), ['stem-case'])
  assert.deepEqual(rules(['docs/Voting.md', 'docs/voting.md']), ['case', 'stem-case'])
  assert.deepEqual(rules(['ui/Note.js', 'ui/Note.jsx']), ['code-extension'])
  assert.deepEqual(rules(['ui/voting/VotingBar.jsx', 'ui/voting/voting-bar-model.mjs']), [])
  assert.deepEqual(rules(['fixtures/login-link.html', 'fixtures/login-link.txt', 'img/logo.png', 'img/logo.svg']), [])
  assert.deepEqual(rules(['nodes/Slatebox.node.json', 'nodes/Slatebox.node.ts', 'web/Dockerfile', 'web/Dockerfile.fonts']), [])
  assert.deepEqual(rules(['a/index.js', 'b/index.js', 'a/index.d.ts']), [])
})

test('no two tracked paths differ only by case, or by case and extension, or are two code files one import could name', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const paths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter(Boolean)
  assert.ok(paths.length > 1000, 'git ls-files listed the repo')
  assert.deepEqual(pathClashes(paths), [], 'rename one file of each pair so an extensionless import names one file on every disk')
})
