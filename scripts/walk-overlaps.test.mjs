// Two things drawn over each other on the TEST walk of 2026-12-21: the "Jira, Confluence and Loom" tile's name and
// Connect button ran into the next tile at 1440px, and Keep changes sat on the message box's "Message Slatebox" label.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('an integration tile keeps a long name inside itself: its column may shrink, and the name takes a second line', () => {
  const tile = read('enterprise/client/IntegrationsOverview.jsx').split('export function IntegrationTile')[1].split('export function TileGrid')[0]
  assert.match(tile, /display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)'/)
  const name = tile.split('data-integration-tile-open')[1].split('</ButtonBase>')[0]
  assert.match(name, /minWidth: 0/)
  assert.match(name, /WebkitLineClamp: 2/)
  assert.doesNotMatch(name, /nowrap/)
})

test('Keep and Discard leave room for the message box\'s label, which rises 9px above its outline', () => {
  const panel = read('web/app/imports/ui/components/ConversationPanel.jsx')
  const held = /\{held \? <Box ref=\{actions\} sx=\{\{([^}]*)\}\}/.exec(panel)?.[1]
  const mb = Number(/mb:([\d.]+)/.exec(held)?.[1])
  assert.ok(mb * 8 >= 16, `${mb * 8}px`)
})

test('billing and team settings say the agent, and claim nothing about the payment processor', () => {
  const visible = (path) => read(path).replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  for (const path of ['web/app/imports/ui/components/billing/Credits.jsx', 'web/app/imports/ui/components/billing/ProPanel.jsx']) assert.doesNotMatch(visible(path), /\bAI\b/, path)
  assert.doesNotMatch(visible('web/app/imports/ui/pages/TeamSettings.jsx'), /Amounts come from Stripe/)
})
