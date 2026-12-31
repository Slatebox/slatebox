// The pages the browser tests open (export-page, lift-harness, timed-page) leave no folder behind.
// Run: node --test scripts/work-folder.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { closeAll, workFolder } from './lib/work-folder.mjs'

const server = () => ({ closed: 0, closeAllConnections() {}, close() { this.closed += 1 } })

test('close() takes the folder it made and no other, also when the browser died', async () => {
  const [one, other] = [workFolder('work-folder-'), workFolder('work-folder-')]
  writeFileSync(join(one.work, 'entry.js'), 'x')
  const here = server()
  await closeAll({ browser: { close: async () => {} }, server: here, remove: one.remove })
  assert.deepEqual([existsSync(one.work), existsSync(other.work), here.closed], [false, true, 1])
  await assert.rejects(closeAll({ browser: { close: async () => { throw new Error('Target closed') } }, server: here, remove: other.remove }), /Target closed/)
  assert.deepEqual([existsSync(other.work), here.closed], [false, 2])
  other.remove() // (twice is no error)
})

test('a process that ends without close(), as after a red test or a page that never opened, leaves none', () => {
  const code = `const { workFolder } = await import(${JSON.stringify(new URL('./lib/work-folder.mjs', import.meta.url).href)}); console.log(workFolder('work-folder-').work); throw new Error('red')`
  const { stdout, status } = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' })
  assert.equal(status, 1)
  assert.match(stdout, /work-folder-/)
  assert.equal(existsSync(stdout.trim()), false)
})

for (const name of ['export-page', 'lift-harness', 'timed-page']) test(`${name} keeps to it`, () => {
  const source = readFileSync(new URL(`./lib/${name}.mjs`, import.meta.url), 'utf8')
  assert.match(source, /= workFolder\('/)
  assert.match(source, /closeAll\(\{ browser, server, remove \}\)/)
  assert.doesNotMatch(source, /mkdtemp/)
})
