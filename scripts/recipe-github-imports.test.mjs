// What the GitHub recipes may import (design B.7): a recipe never reaches the registry, Mongo or
// the network itself. Files under enterprise/recipes/github-* and the shared enterprise/recipes/_github-code
// import only enterprise/common/**, the Mermaid core (web/app/imports/api/common/mermaid/**), the
// architecture core (web/app/imports/api/common/architecture/**, MIT since 2026-11-30: the
// extractors the GitHub Action shares), slateboxjs/operations and slateboxjs/workshops,
// enterprise/recipes/_github-code/** and their own folder. The architecture core is held to the
// same rule: it imports only itself and the Mermaid core.
// The vendor session a recipe sees has read calls only (no write, merge or delete).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : path.endsWith('.mjs') ? [path] : []
})

test('GitHub recipe files import only what a recipe may', () => {
  const recipes = join(root, 'enterprise/recipes')
  const architecture = join(root, 'web/app/imports/api/common/architecture')
  const files = [...readdirSync(recipes).filter((d) => d.startsWith('github-') || d === '_github-code').flatMap((d) => walk(join(recipes, d))), ...walk(architecture)]
    // fixtures are sample repositories as text (their import lines are data, never run)
    .filter((file) => !file.includes('/fixtures/'))
  assert.ok(files.length >= 30)
  const mermaid = join(root, 'web/app/imports/api/common/mermaid')
  // the diagram file writers (draw.io, Excalidraw: MIT, pure), for Diagrams as code's drawing files
  const diagramExport = join(root, 'web/app/imports/api/common/diagram-export')
  // the vendor icon packs (Azure, Kubernetes; MIT code, pure data): Living architecture's vendor icons
  const vendorIcons = join(root, 'web/app/imports/api/common/vendor-icons')
  const allowed = [join(root, 'enterprise/common'), mermaid, architecture, diagramExport, vendorIcons, join(root, 'web/app/imports/api/common/markdown'), join(root, 'web/app/imports/api/common/recipe-spec.mjs'), join(recipes, '_github-code')]
  for (const file of files) {
    const core = file.startsWith(`${architecture}/`)
    const own = core ? architecture : join(recipes, relative(recipes, file).split('/')[0])
    for (const m of readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm)) {
      const spec = m[1] || m[2]
      if (spec === 'slateboxjs/operations' || spec === 'slateboxjs/workshops') continue
      // The Mermaid core is imported by the app's root path (/imports/...), as the Meteor build
      // resolves it once enterprise/ is staged at web/app/enterprise; everything else is relative.
      // (2026-12-06: and the Markdown writers and the recipe spec's secret check, both MIT and pure, for Sync to GitHub)
      const rooted = /^\/imports\/api\/common\/(?:mermaid|architecture|diagram-export|vendor-icons|markdown)\/(?:[\w-]+\/)?[\w-]+\.mjs$/.test(spec) || spec === '/imports/api/common/recipe-spec.mjs'
      assert.ok(spec.startsWith('.') || rooted, `${relative(root, file)} imports ${spec}`)
      const target = rooted ? join(root, 'web/app', spec) : resolve(dirname(file), spec)
      // MIT code never imports enterprise code: the core reaches only itself and the Mermaid core.
      assert.ok((core ? [own, mermaid] : [own, ...allowed]).some((dir) => target === dir || target.startsWith(`${dir}/`)), `${relative(root, file)} imports ${spec}`)
    }
    const text = readFileSync(file, 'utf8')
    assert.ok(!/\bfetch\(|\bprocess\.env\b|\bMeteor\.|\brequire\(['"]/.test(text), `${relative(root, file)} reaches outside the recipe context`)
  }
})
