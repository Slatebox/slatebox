// The app's page title and description are what a browser tab, a search result and a link preview
// show for app.slatebox.com (and every self-hosted Slatebox). They carry the product's positioning,
// the same as slatebox.com's homepage title, and the ship's smoke check (roscoe-k8s
// scripts/slatebox-smoke.sh) expects exactly this title on app and test.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const TITLE = 'Slatebox | The free, open-source team canvas with agents'
const html = await readFile(new URL('../web/app/client/main.html', import.meta.url), 'utf8')
const startup = await readFile(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')

test('the app title is the positioning line', () => {
  assert.deepEqual([...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]), [TITLE])
})

test('the description says free, open-source team canvas with agents, in plain words', () => {
  const description = /name="description"\s+content="([^"]+)"/.exec(html)?.[1] ?? ''
  assert.match(description, /^Slatebox is a free, open-source team canvas\./)
  assert.match(description, /\bagent\b/)
  assert.doesNotMatch(description, /\bAI\b/, 'say agent, not AI')
  assert.ok(description.length <= 160, 'a search result shows about 160 characters')
  assert.ok(startup.includes(`'${description}'`), 'a shared link without its own text previews the same description')
  assert.ok(startup.includes(`'${TITLE}'`), 'and the same title')
})

test('no page carries the retired tagline', async () => {
  for (const source of [html, startup, await readFile(new URL('../web/app/imports/ui/components/presentations/BasePresent.jsx', import.meta.url), 'utf8')]) {
    assert.doesNotMatch(source, /visualize everything|unlock (it|your data)|data has a story/i)
  }
})
