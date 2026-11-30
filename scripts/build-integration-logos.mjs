// Writes the vendor logos (web/app/public/integration-logos/<slug>.svg) and their ATTRIBUTION.md.
//
// Simple Icons marks come from a package the operator unpacked outside the repo (`npm pack
// simple-icons`, then tar xzf: nothing installed, no package script run). Each mark's path is copied
// as published, unaltered; the file only gains the brand's own color (Simple Icons' `hex`).
//
// Brand-kit marks (LOGOS entries with `kit`) come from a folder of the vendors' own files, one
// <slug>.svg each (<slug>.png where the vendor ships its mark only as a PNG: LOGOS `format: 'png'`,
// copied byte for byte after the operator scales it to at most 512px; a PNG holds pixels only), downloaded by the operator from the kit page LOGOS names. The drawing is kept as
// the vendor ships it: the build only drops the XML prolog, comments and the root's fixed width and
// height (so the tile can size it), and names it for screen readers. A file holding anything but a
// drawing (a script, an event handler, an outside link, an embedded image or page) is refused.
//
// The slugs are web/app/imports/api/common/vendor-logos.mjs's; ATTRIBUTION.md says where each came
// from, and lists every vendor shown as a monogram and why.
// Run: node scripts/build-integration-logos.mjs <unpacked simple-icons package> <brand-kit folder>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOGOS, MONOGRAMS } from '../web/app/imports/api/common/vendor-logos.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const [pkg, kits] = process.argv.slice(2)
if (!pkg || !kits) {
  console.error('Usage: node scripts/build-integration-logos.mjs <unpacked simple-icons package> <brand-kit folder>')
  process.exit(2)
}

// What a brand-kit file may not hold (the same rule scripts/integration-logos.test.mjs checks).
const UNSAFE = /<script|<foreignObject|<image|<iframe|<use|<a[\s>]|\son[a-z]+\s*=|(?:xlink:)?href\s*=|url\((?!#)|@import|javascript:/i

const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'))
const data = JSON.parse(readFileSync(join(pkg, 'data', 'simple-icons.json'), 'utf8'))
const icons = Array.isArray(data) ? data : data.icons
const out = join(root, 'web', 'app', 'public', 'integration-logos')
mkdirSync(out, { recursive: true })

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const simple = []
const kit = []
for (const [slug, logo] of Object.entries(LOGOS)) {
  if (logo.kit && logo.format === 'png') {
    const png = readFileSync(join(kits, `${slug}.png`))
    if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`${slug}: not a PNG`)
    const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)]
    if (w > 512 || h > 512) throw new Error(`${slug}: ${w}×${h}, scale it to at most 512px first`)
    copyFileSync(join(kits, `${slug}.png`), join(out, `${slug}.png`))
    kit.push(`| ${logo.title} | \`${slug}.png\` | ${logo.kit} (${logo.file}) | ${logo.guidelines} |`)
    continue
  }
  if (logo.kit) {
    let svg = readFileSync(join(kits, `${slug}.svg`), 'utf8')
    if (UNSAFE.test(svg)) throw new Error(`${slug}: the kit file holds more than a drawing`)
    svg = svg.replace(/<\?xml[^>]*\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').trim()
    const open = svg.match(/^<svg\b[^>]*>/)
    if (!open) throw new Error(`${slug}: not an SVG`)
    const viewBox = open[0].match(/\sviewBox="([^"]+)"/)?.[1]
    if (!viewBox) throw new Error(`${slug}: no viewBox`)
    const body = svg.slice(open[0].length).replace(/<\/svg>\s*$/, '').trim()
    if (/<svg\b/i.test(body)) throw new Error(`${slug}: nested svg`)
    writeFileSync(join(out, `${slug}.svg`), `<svg role="img" viewBox="${viewBox}" fill="none" xmlns="http://www.w3.org/2000/svg"><title>${escape(logo.title)}</title>${body}</svg>\n`)
    kit.push(`| ${logo.title} | \`${slug}.svg\` | ${logo.kit} (${logo.file}) | ${logo.guidelines} |`)
    continue
  }
  const icon = icons.find((i) => (i.slug || '') === slug) || icons.find((i) => i.title === logo.title)
  if (!icon) throw new Error(`${slug}: not in simple-icons ${version}`)
  if (icon.hex.toUpperCase() !== logo.hex) throw new Error(`${slug}: brand color is #${icon.hex}, the map says #${logo.hex}`)
  if (icon.license && icon.license.type !== 'CC0-1.0') throw new Error(`${slug}: licensed ${icon.license.type}, not CC0`)
  const svg = readFileSync(join(pkg, 'icons', `${slug}.svg`), 'utf8').trim()
  const path = svg.match(/<path d="([^"]+)"\/>/)
  if (!path || (svg.match(/<path /g) || []).length !== 1) throw new Error(`${slug}: expected one path`)
  writeFileSync(join(out, `${slug}.svg`), `<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>${escape(logo.title)}</title><path fill="#${logo.hex}" d="${path[1]}"/></svg>\n`)
  simple.push(`| ${logo.title} | \`${slug}.svg\` | #${logo.hex} | ${icon.source} | ${logo.guidelines || icon.guidelines || 'none published; nominative use only'} |`)
}
const monograms = Object.entries(MONOGRAMS).map(([id, m]) => `| ${m.title} | \`${id}\` | ${m.reason} | ${m.ask || ''} |`)
writeFileSync(join(out, 'ATTRIBUTION.md'), `# Integration logos

The marks in this folder are each vendor's own logo, used only to name that vendor's integration in
Slatebox (nominative use). Each is a trademark of its owner; showing it implies no endorsement.
Slatebox, slatebox.com and the Slatebox docs use this one set (slatebox.com copies these files).

## Simple Icons marks

The SVG paths are from [Simple Icons](https://simpleicons.org) ${version} (CC0 1.0, see its
DISCLAIMER: the package's license does not cover the trademarks), copied unaltered; each file only
adds the brand's own color. They are rebuilt with \`node scripts/build-integration-logos.mjs\`.
Follow each brand's guidelines (linked below) when using them anywhere else.

| Brand | File | Color | Source | Guidelines |
| --- | --- | --- | --- | --- |
${simple.join('\n')}

## Brand-kit marks

Each file is the vendor's own logo file from its published brand kit, drawn as the vendor ships it
(not redrawn, recolored or cropped): only the XML prolog, comments and the fixed width and height are
removed, and its name is added for screen readers. Each is used under the vendor's guidelines
(linked below): as the vendor's own mark, beside its name, with no claim of partnership.

| Brand | File | Source (downloaded 2026-11-30) | Guidelines |
| --- | --- | --- | --- |
${kit.join('\n')}

## Monograms (no mark used)

These vendors are shown with a neutral Slatebox tile holding their initials, because there is no
mark Slatebox may use (web/app/imports/api/common/vendor-logos.mjs MONOGRAMS):

Where the last column has an address, the vendor's owner can ask there for the mark (or its press
kit); once granted, the file goes in the brand-kit folder and the vendor moves to LOGOS.

| Vendor | Id | Why there is no mark | Where to ask |
| --- | --- | --- | --- |
${monograms.join('\n')}
`)
console.log(`${simple.length} logos from simple-icons ${version}, ${kit.length} from brand kits, ${monograms.length} monograms`)
