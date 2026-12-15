// The Compose kit's MongoDB keeps a file open for every collection and index: about 900 for the
// app's database. Many Docker hosts start a container with a soft open-files limit of 1024 (it comes
// from the host's container runtime, not from Docker itself), so mongod ran out within a minute, logged "Too many open files", aborted and was
// restarted, over and over. The mongo service sets MongoDB's recommended limits (production notes:
// 64000 open files and 64000 processes), as the one-container image does for its own mongod.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')

// The lines of one top-level service in compose.yaml, comments dropped.
function service(yaml, name) {
  const lines = yaml.split('\n')
  const start = lines.indexOf(`  ${name}:`)
  assert.ok(start >= 0, `compose.yaml has a ${name} service`)
  const body = []
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,2}\S/.test(line)) break
    if (line.trim() && !line.trim().startsWith('#')) body.push(line)
  }
  return body
}

// key: {soft, hard} under the service's ulimits, read by indentation.
function ulimits(body) {
  const at = body.indexOf('    ulimits:')
  assert.ok(at >= 0, 'the mongo service sets ulimits')
  const limits = {}
  let current
  for (const line of body.slice(at + 1)) {
    if (!line.startsWith('      ')) break
    const key = /^ {6}(\w+):\s*$/.exec(line)
    const value = /^ {8}(soft|hard):\s*(\d+)\s*$/.exec(line)
    if (key) limits[current = key[1]] = {}
    else if (value && current) limits[current][value[1]] = Number(value[2])
    else assert.fail(`unexpected ulimits line: ${line}`)
  }
  return limits
}

test('the Compose kit runs mongod with 64000 open files and processes (MongoDB production notes)', () => {
  const limits = ulimits(service(read('self-host/compose.yaml'), 'mongo'))
  assert.deepEqual(limits.nofile, { soft: 64000, hard: 64000 })
  assert.deepEqual(limits.nproc, { soft: 64000, hard: 64000 })
})

test('the one-container image raises mongod to the same 64000 open files', () => {
  assert.match(read('self-host/rootfs/opt/slatebox/bin/slatebox-init'), /local hard soft want=64000\n/)
})

test('the Compose kit guide says why the limit is raised', () => {
  assert.match(read('self-host/COMPOSE-KIT.md'), /64,000 open files/)
})

// 1024 is what many hosts hand a container, not a Docker default (COMPOSE-KIT.md was corrected
// 2026-12; compose.yaml's comment kept the old claim). Neither file may call it Docker's default.
test('the Compose kit does not call 1024 open files Docker\'s default', () => {
  for (const path of ['self-host/compose.yaml', 'self-host/COMPOSE-KIT.md']) {
    assert.doesNotMatch(read(path), /Docker'?s default/i, `${path} calls the 1024 limit Docker's default`)
  }
})
