// A setting the documentation names is a setting the image takes. The image refuses to start with a SLATEBOX_ name it does not
// know (configure.mjs), so a name that only the documentation and the app know stops the server of whoever follows the guide:
// 2.80.0 did that with the two names of a presentation's sound. Every SLATEBOX_ name in docs/ and in the self-host guide is
// therefore known to the image (lib/settings.mjs), or stands in ELSEWHERE below with where it belongs. No image is needed.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { DATABASE_SETTINGS, PASSED_ON, PROVIDER_KEY, SETTINGS } from '../rootfs/opt/slatebox/lib/settings.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = path => readFileSync(join(root, path), 'utf8')
const pages = [...readdirSync(join(root, 'docs'), { recursive: true }).map(String).filter(path => path.endsWith('.md')).map(path => `docs/${path}`), 'self-host/README.md']
const NAME = /\bSLATEBOX_[A-Z0-9_]*[A-Z0-9]\b/g
const known = name => SETTINGS.includes(name) || DATABASE_SETTINGS.includes(name) || PROVIDER_KEY.test(name)

// name → where it is set, when that is not the self-hosted container. A new name in the documentation belongs in
// lib/settings.mjs, unless one of these is really true of it.
const CALLER = 'on the computer or the workflow that calls a server'
const CLOUD = 'on Slatebox Cloud, by the people who run it'
const TESTS = 'on a machine that tests, builds or releases Slatebox'
const SOURCE = 'for an app started from source; the page says how the container is told'
const COMPOSE = 'in compose.yaml; the image sets the address of its own relay'
const FETCH = 'on the computer that fetches the files for cutting out a photo (scripts/cutout-files.mjs), never in the container'
const ELSEWHERE = {
  SLATEBOX_API_TOKEN: CALLER, SLATEBOX_TOKEN: CALLER, SLATEBOX_CLOUD_TOKEN: CALLER,
  SLATEBOX_HOOK_SECRET: CALLER, SLATEBOX_HOOK_URL: CALLER,
  SLATEBOX_BUSY_LAG_MS: CLOUD, SLATEBOX_DYNAMIC_IMPORT_CACHE: CLOUD, SLATEBOX_CREDENTIAL_SIGNING_KEY: CLOUD,
  SLATEBOX_ENGINE_DIR: TESTS, SLATEBOX_EZDXF: TESTS, SLATEBOX_IMAGE: TESTS, SLATEBOX_SETTINGS_DIRS: TESTS,
  SLATEBOX_RELEASE_KEY: TESTS, SLATEBOX_RELEASE_KEY_ID: TESTS,
  SLATEBOX_3D: SOURCE, SLATEBOX_DESIGN: SOURCE, SLATEBOX_DESIGN_STARTERS: SOURCE, SLATEBOX_FONTS_URL: SOURCE, SLATEBOX_INFOGRAPHICS: SOURCE,
  SLATEBOX_RELAY_CONTROL_URL: COMPOSE,
  SLATEBOX_CUTOUT_MODELS: FETCH,
}
const named = new Map()
for (const page of pages) for (const [name] of read(page).matchAll(NAME)) named.set(name, new Set([...(named.get(name) ?? []), page]))

test('every setting the documentation names is one the image takes, or is said to belong elsewhere', () => {
  assert.ok(pages.length > 40 && named.size > 40, `read ${pages.length} pages, ${named.size} names`)
  const missing = [...named].filter(([name]) => !known(name) && !Object.hasOwn(ELSEWHERE, name)).map(([name, where]) => `${name} (${[...where].join(', ')})`)
  assert.deepEqual(missing, [], 'the image would refuse to start with these: add them to lib/settings.mjs')
})

test('what is said to belong elsewhere is still named, and still no setting of the image', () => {
  for (const name of Object.keys(ELSEWHERE)) {
    assert.ok(named.has(name), `${name} is in no page any more: take it out of ELSEWHERE`)
    assert.ok(!known(name), `the image takes ${name}: take it out of ELSEWHERE`)
  }
  for (const [name, why] of Object.entries(ELSEWHERE)) if (why === SOURCE) for (const page of named.get(name)) {
    for (const paragraph of read(page).split(/\n\s*\n/).filter(text => new RegExp(`\\b${name}\\b`).test(text))) {
      assert.match(paragraph.replace(/\s+/g, ' '), /from source/, `${page} says that ${name} is not for the container`)
    }
  }
})

test('a setting passed on to the app is a setting of the image, is read by the app and stands in the guide', () => {
  const guide = read('self-host/README.md')
  const app = ['web/app/imports/api/common/talk-sound-flag.mjs', 'web/app/server/sound/gate.mjs', 'web/app/server/start/text-talk.mjs', 'web/app/server/agent-reach/sov-meteor.js',
    'web/app/server/library/package-meteor.js', 'enterprise/server/canva/canva.mjs', 'enterprise/server/infra/providers/aws.mjs', 'enterprise/server/recipes/vendors/clouds/registry-clouds.mjs',
    'web/app/imports/api/common/design/parts.mjs', 'web/app/imports/api/common/shared-links/flag.mjs'].map(read).join('\n')
  for (const name of Object.keys(PASSED_ON)) {
    assert.ok(SETTINGS.includes(name), `${name} is in SETTINGS`)
    assert.match(app, new RegExp(`\\b${name}\\b`), `${name} is read by the app`)
    assert.ok(guide.split('\n').some(line => line.startsWith('| `') && line.split(' | ')[0].includes(`\`${name}\``)), `${name} has a row in the guide's settings`)
  }
})
