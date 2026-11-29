// Writes the integration logos (web/app/public/integration-logos/<slug>.svg) from a Simple Icons
// package the operator unpacked outside the repo (`npm pack simple-icons`, then tar xzf: nothing
// installed, no package script run). Each mark's path is copied as published, unaltered; the file
// only gains the brand's own color (Simple Icons' `hex`), so it is drawn the way the brand asks.
// The ids and slugs are enterprise/common/integration-logos.mjs's; ATTRIBUTION.md says where each
// came from. Run: node scripts/build-integration-logos.mjs <path to the unpacked package>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOGOS } from '../enterprise/common/integration-logos.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = process.argv[2]
if (!pkg) {
  console.error('Usage: node scripts/build-integration-logos.mjs <unpacked simple-icons package>')
  process.exit(2)
}
const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'))
const data = JSON.parse(readFileSync(join(pkg, 'data', 'simple-icons.json'), 'utf8'))
const icons = Array.isArray(data) ? data : data.icons
const out = join(root, 'web', 'app', 'public', 'integration-logos')
mkdirSync(out, { recursive: true })

const rows = []
for (const [slug, logo] of Object.entries(LOGOS)) {
  const icon = icons.find((i) => (i.slug || '') === slug) || icons.find((i) => i.title === logo.title)
  if (!icon) throw new Error(`${slug}: not in simple-icons ${version}`)
  if (icon.hex.toUpperCase() !== logo.hex) throw new Error(`${slug}: brand color is #${icon.hex}, the map says #${logo.hex}`)
  if (icon.license && icon.license.type !== 'CC0-1.0') throw new Error(`${slug}: licensed ${icon.license.type}, not CC0`)
  const svg = readFileSync(join(pkg, 'icons', `${slug}.svg`), 'utf8').trim()
  const path = svg.match(/<path d="([^"]+)"\/>/)
  if (!path || (svg.match(/<path /g) || []).length !== 1) throw new Error(`${slug}: expected one path`)
  writeFileSync(join(out, `${slug}.svg`), `<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>${icon.title}</title><path fill="#${logo.hex}" d="${path[1]}"/></svg>\n`)
  rows.push(`| ${icon.title} | \`${slug}.svg\` | #${logo.hex} | ${icon.source} | ${icon.guidelines || ''} |`)
}
writeFileSync(join(out, 'ATTRIBUTION.md'), `# Integration logos

The marks in this folder are each vendor's own logo, used only to name that vendor's integration in
Slatebox (nominative use). Each is a trademark of its owner; showing it implies no endorsement.

The SVG paths are from [Simple Icons](https://simpleicons.org) ${version} (CC0 1.0, see its
DISCLAIMER: the package's license does not cover the trademarks), copied unaltered; each file only
adds the brand's own color. They are rebuilt with \`node scripts/build-integration-logos.mjs\`.
Follow each brand's guidelines (linked below) when using them anywhere else.

Integrations whose vendor's mark is not in Simple Icons, or whose vendor does not allow it to be used
without a license (Microsoft, Adobe, Slack and others), keep Slatebox's neutral hexagon
(enterprise/common/integration-logos.mjs says why for each).

| Brand | File | Color | Source | Guidelines |
| --- | --- | --- | --- | --- |
${rows.join('\n')}
`)
console.log(`${rows.length} logos from simple-icons ${version}`)
