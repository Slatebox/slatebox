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

// Restated (chat that flows, 2026-12-26): Keep and Discard stand in the talk and the box has no label over it.
test('Keep and Discard are not in the message box, and no label rises over the box\'s edge', () => {
  const panel = read('web/app/imports/ui/components/ConversationPanel.jsx')
  assert.doesNotMatch(panel, /<TextField|<InputLabel/)
  assert.match(read('web/app/imports/ui/components/PreviewCard.jsx'), /data-keep-row=""/)
})

test('billing and team settings say the agent, and claim nothing about the payment processor', () => {
  const visible = (path) => read(path).replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  for (const path of ['web/app/imports/ui/components/billing/Credits.jsx', 'web/app/imports/ui/components/billing/ProPanel.jsx']) assert.doesNotMatch(visible(path), /\bAI\b/, path)
  assert.doesNotMatch(visible('web/app/imports/ui/pages/TeamSettings.jsx'), /Amounts come from Stripe/)
})
