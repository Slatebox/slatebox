// What /map draws from a repository: only what its files show, each with the file and line, laid out so it can be read,
// and the same map as a slate.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { planMap } from '../web/app/imports/api/common/repo-map/map.mjs'
import { layoutOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { mapShape } from '../web/app/imports/api/common/repo-map/shapes.mjs'
import { mapSvg, themeCss } from '../web/app/imports/api/common/repo-map/svg.mjs'
import { slateContent, slateOperations } from '../web/app/imports/api/common/repo-map/slate.mjs'
import { partsOf } from '../web/app/imports/api/common/repo-map/parts.mjs'
import { choose } from '../web/app/imports/api/common/repo-map/select.mjs'

const mapOf = (files, at = {}) => {
  const all = new Map(Object.entries(files))
  const plan = planMap({ repo: 'acme/shop', sha: 'a'.repeat(40), branch: 'main', paths: [...all.keys()], ...at })
  return plan.finish(new Map([...all].filter(([p]) => plan.read.includes(p))))
}
const JS = {
  'README.md': '# Shop\n\nA small shop with a web page and an API.\n',
  'package.json': JSON.stringify({ name: 'shop', workspaces: ['packages/*'] }),
  'packages/web/package.json': JSON.stringify({ name: '@shop/web', dependencies: { react: '1', '@shop/core': '*' } }),
  'packages/web/src/app.jsx': "import React from 'react'\nimport { price } from '@shop/core'\nexport default () => price()\n",
  'packages/api/package.json': JSON.stringify({ name: '@shop/api', dependencies: { express: '4', pg: '8' } }),
  'packages/api/src/server.js': "import express from 'express'\nimport pg from 'pg'\nimport { price } from '@shop/core'\nconst app = express()\napp.get('/x', () => price(new pg.Pool()))\n",
  'packages/core/package.json': JSON.stringify({ name: '@shop/core' }),
  'packages/core/src/index.js': 'export const price = () => 1\n',
  'packages/core/test/index.test.js': "import '../src/index.js'\nimport mysql from 'mysql2'\n",
}
const GO = {
  'go.mod': 'module example.com/app\n\ngo 1.22\n\nrequire github.com/redis/go-redis/v9 v9.0.0\n',
  'cmd/server/main.go': 'package main\n\nimport (\n\t"example.com/app/internal/queue"\n\t"example.com/app/internal/store"\n)\n\nfunc main() { queue.Run(store.New()) }\n',
  'internal/queue/queue.go': '// Package queue runs the jobs that the server takes in.\npackage queue\n\nimport "example.com/app/internal/store"\n\nfunc Run(s *store.Store) {}\n',
  'internal/store/store.go': '// Package store keeps jobs.\npackage store\n\nimport "github.com/redis/go-redis/v9"\n\ntype Store struct{ c *redis.Client }\nfunc New() *Store { return nil }\n',
}
const PY = {
  'pyproject.toml': '[project]\nname = "shop"\ndependencies = ["fastapi", "psycopg"]\n',
  'shop/__init__.py': '',
  'shop/api/__init__.py': '"""The HTTP API."""\nfrom fastapi import FastAPI\nfrom shop.db import connect\n',
  'shop/db/__init__.py': 'import psycopg\n\ndef connect():\n    return psycopg.connect()\n',
  'shop/jobs/__init__.py': 'from shop.db import connect\nfrom . import helper\n',
  'shop/jobs/helper.py': 'x = 1\n',
}

test('everything on a map is in the repository, at the file and line it names', () => {
  for (const files of [JS, GO, PY]) {
    const map = mapOf(files)
    assert.ok(map.boxes.length >= 3, Object.keys(files)[0])
    for (const thing of [...map.boxes, ...map.lines]) {
      assert.ok(thing.at.length, `${thing.name || `${thing.from}>${thing.to}`} shows where it was seen`)
      for (const { file, line } of thing.at) {
        assert.ok(file in files, file)
        assert.ok(line >= 1 && line <= files[file].split('\n').length, `${file}:${line}`)
      }
    }
    const ids = new Set(map.boxes.map((b) => b.id))
    assert.ok(map.lines.every((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to))
    for (const b of map.boxes) if (b.about) assert.ok(files[b.about.file].split('\n')[b.about.line - 1].includes(b.about.text.slice(1, 13)), b.about.text)
  }
})

test('imports, stores and tests: what is drawn, and what is not', () => {
  const map = mapOf(JS)
  const named = (n) => map.boxes.find((b) => b.name.includes(n))
  const line = (a, b) => map.lines.find((l) => l.from === named(a)?.id && l.to === named(b)?.id)
  assert.ok(line('web', 'core') && line('api', 'core'), 'a package used by its name')
  assert.ok(line('api', 'PostgreSQL'))
  assert.equal(line('web', 'PostgreSQL'), undefined)
  assert.equal(named('MySQL'), undefined, 'a database only a test names is not the shop\'s')
  assert.deepEqual(line('api', 'PostgreSQL').at[0], { file: 'packages/api/src/server.js', line: 2 })
  const go = mapOf(GO)
  assert.ok(go.boxes.some((b) => b.name === 'Redis'))
  assert.equal(go.boxes.find((b) => b.name.includes('queue'))?.about?.text.includes('the jobs'), true)
})

test('a line of code that only looks like an import draws nothing', () => {
  const map = mapOf({ ...JS, 'packages/core/src/index.js': "// import pg from 'pg'\nconst s = \"import x from '@shop/api'\"\nexport const price = () => s\n" })
  const core = map.boxes.find((b) => b.name.includes('core')).id
  assert.deepEqual(map.lines.filter((l) => l.from === core), [])
})

test('junk never stops a map: broken manifests, odd files, endless lines', () => {
  const junk = { ...JS, 'packages/web/package.json': '{"name": ', 'docker-compose.yml': 'services:\n  - [', 'go.mod': '\u0001', 'pom.xml': '<project><<<', 'Cargo.toml': '[[[', 'a/b.js': `${'('.repeat(50000)}`, 'a/c.js': `import ${'a'.repeat(100000)}`, 'a/d.py': `${'from . '.repeat(20000)}`, 'a/E.java': `package ${'a.'.repeat(30000)}; class E {}`, 'a/f.cs': '/*'.repeat(40000), 'constructor/__proto__.js': "import x from '__proto__'\n", 'toString/package.json': '{"name":"toString","dependencies":{"__proto__":"1","constructor":"1"}}', 'toString/x.js': "import 'constructor'\n" }
  const t = performance.now()
  const map = mapOf(junk)
  assert.ok(map.boxes.length >= 3)
  assert.ok(performance.now() - t < 4000, `${Math.round(performance.now() - t)} ms`)
  for (const shape of ['wide', 'tall']) assert.ok(mapSvg(map, layoutOf(map, shape)).length)
})

test('the same files make the same map, whatever order they come in', () => {
  const turned = Object.fromEntries(Object.entries(JS).reverse())
  assert.deepEqual(mapOf(turned), mapOf(JS))
})

test('how many files are read has a ceiling, and the choice leaves tests and copies out', () => {
  const paths = Array.from({ length: 60000 }, (_, i) => `src/m${i % 300}/f${i}.ts`).concat('node_modules/a/index.js', 'vendor/x/y.go', 'README.md', 'package.json')
  const { read } = choose(paths)
  assert.ok(read.length <= 6000, String(read.length))
  assert.ok(read.includes('README.md') && read.includes('package.json') && !read.some((p) => /node_modules|vendor\//.test(p)))
})

test('a narrow icon is drawn no smaller than the engine allows', () => {
  for (const op of slateOperations(mapOf(JS)).operations) if (op.kind === 'add_nodes') assert.ok(op.width >= 20 && op.height >= 20, op.ids[0])
})

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
test('a layout: nothing lies over anything else, lines go round what they do not touch', () => {
  for (const files of [JS, GO, PY]) {
    const map = mapOf(files)
    for (const shape of ['wide', 'tall']) {
      const l = layoutOf(map, shape)
      assert.equal(l.boxes.length + l.strips.length, map.boxes.length)
      const all = [...l.boxes, ...l.strips]
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]), `${shape} ${all[i].id} ${all[j].id}`)
      for (const line of l.lines) {
        for (let i = 1; i < line.points.length; i++) {
          const [a, b] = [line.points[i - 1], line.points[i]]
          assert.ok(Math.abs(a[0] - b[0]) < 0.6 || Math.abs(a[1] - b[1]) < 0.6, 'straight across or down')
          const seg = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]) || 0.1, height: Math.abs(a[1] - b[1]) || 0.1 }
          for (const box of l.boxes) if (box.id !== line.from && box.id !== line.to) assert.ok(!overlap(seg, box), `${shape}: ${line.from}>${line.to} over ${box.id}`)
        }
      }
    }
  }
})

test('the drawing: role shapes, colors by theme, its parts in turn, plain text for anything in a name', () => {
  const map = mapOf(JS)
  const svg = mapSvg(map, layoutOf(map, 'wide'), { theme: 'auto', draw: true, pickable: true })
  for (const name of new Set([...svg.matchAll(/var\((--rm-[\w-]+)\)/g)].map((m) => m[1]))) for (const theme of ['light', 'dark']) assert.ok(themeCss(theme).includes(`${name}:#`), `${theme} ${name}`)
  assert.match(svg, /--i:\d/)
  assert.doesNotMatch(mapSvg(map, layoutOf(map, 'wide')), /--i:|var\(/)
  const store = map.boxes.find((b) => b.name === 'PostgreSQL')
  assert.notEqual(mapShape(store.role), 'rectangle')
})

test('a copy is the map as notes and lines the engine takes, in the same places, linked to the code', () => {
  for (const files of [JS, GO, PY]) {
    const map = mapOf(files)
    const layout = layoutOf(map, 'wide')
    const slate = slateContent(map, { apply: applyPlanToJSON, origin: 'https://box.test' })
    const { operations } = slateOperations(map)
    assert.equal(operations.filter((o) => o.kind === 'connect_nodes').length, layout.lines.length)
    const notes = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
    for (const p of layout.boxes) {
      const note = [...notes.values()].find((o) => o.xPos === p.x && o.yPos === p.y && o.text === p.title.lines.join('\n'))
      assert.ok(note, p.title.lines.join(' '))
      const about = notes.get(`${note.id}-about`)
      assert.equal(about.text, p.under.lines.join('\n'))
      assert.equal(about.groupId, note.groupId, 'what it is moves with it')
      assert.ok(note.width === p.width && note.height === p.height)
      assert.match(note.link.data, /^https:\/\/github\.com\/acme\/shop\/(blob|tree)\/a{40}\//)
      assert.ok(note.shapeRef || note.shape !== 'rectangle', 'never a plain rectangle')
    }
    const foot = notes.get('map-source')
    assert.match(foot.text, /Not made or endorsed by its owners/)
    assert.equal(foot.link.data, 'https://box.test/map/acme/shop')
  }
  assert.doesNotMatch(JSON.stringify(slateContent(mapOf({ ...JS, 'README.md': '# a\u202eb' }), { apply: applyPlanToJSON })), /\u202e/)
})

const many = (dir, n, ext = 'js') => Array.from({ length: n }, (_, i) => `${dir}/f${i}.${ext}`)

test('many folders side by side at the top are all shown before one of them is opened', () => {
  const files = [...many('drivers/net', 300, 'c'), ...many('drivers/gpu', 300, 'c'), ...['kernel', 'mm', 'fs', 'net', 'block', 'sound', 'crypto', 'security', 'arch', 'lib', 'init', 'ipc', 'virt'].flatMap((d) => many(d, 8, 'c'))]
  const { parts, frames } = partsOf(files)
  for (const dir of ['kernel', 'mm', 'lib', 'drivers']) assert.ok(parts.some((p) => p.kind === 'folder' && p.dir === dir), dir)
  assert.equal(frames.length, 0)
})

test('a folder that holds nearly all of an opened one is opened through, never left as one box', () => {
  const files = [...many('app/src/server', 60), ...many('app/src/client', 50), ...many('app/src/shared', 40), ...many('app/types', 6), ...many('cli', 20), ...many('core', 20), ...many('web', 20)]
  const dirs = partsOf(files).parts.filter((p) => p.kind === 'folder').map((p) => p.dir)
  for (const dir of ['app/src/server', 'app/src/client', 'app/src/shared']) assert.ok(dirs.includes(dir), dirs.join())
  assert.ok(!dirs.includes('app/src'))
})

test('a package with few files beside many samples is drawn from its own code', () => {
  const { code, left } = choose([...many('fastapi', 54, 'py'), ...many('docs_src', 480, 'py')])
  assert.equal(code.length, 54)
  assert.equal(left.examples, 480)
})

test('a monorepo whose root says nothing is described by the package of its name', () => {
  const texts = new Map([['package.json', '{"name":"root","private":true}'], ['packages/thing/package.json', '{"name":"thing"}'], ['packages/thing/README.md', '# Thing\n\nThing makes the pages of a site quickly and simply.\n']])
  for (const f of [...many('packages/thing', 5), ...many('packages/other', 5)]) texts.set(f, 'export const a = 1\n')
  const map = planMap({ repo: 'someone/thing.js', sha: 'a'.repeat(40), branch: 'main', paths: [...texts.keys()] }).finish(texts)
  assert.equal(map.about?.file, 'packages/thing/README.md')
  assert.equal(map.about.line, 3)
})
