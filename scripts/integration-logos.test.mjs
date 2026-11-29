// Integration logos (owner, 2026-11-29: "upgrade all logos and integrations with the latest"): every
// listed integration shows its vendor's current mark or, with a reason, Slatebox's neutral hexagon;
// each mark is one unaltered Simple Icons path on a 24×24 view box in the brand's own color, with
// its source in ATTRIBUTION.md; a Community card or a pasted address never borrows a vendor's mark.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/integration-logos.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { INVITE_CARDS, RETIRED } from '../enterprise/common/gallery.mjs'
import { CARD_LOGOS, LOGOS, LOGO_PATH, NEUTRAL, logoFor } from '../enterprise/common/integration-logos.mjs'

const DIR = new URL('../web/app/public/integration-logos/', import.meta.url)
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('every listed integration has its logo or a stated reason for the neutral hexagon, never both', () => {
  for (const card of INVITE_CARDS) {
    const logo = Object.hasOwn(CARD_LOGOS, card.id)
    const neutral = Object.hasOwn(NEUTRAL, card.id)
    assert.ok(logo !== neutral, `${card.id}: a logo or a reason, exactly one`)
    if (neutral) assert.ok(NEUTRAL[card.id].length > 10 && /[.]$/.test(NEUTRAL[card.id]), card.id)
  }
  const listed = new Set(INVITE_CARDS.map((c) => c.id))
  for (const id of Object.keys(NEUTRAL)) assert.ok(listed.has(id), `${id} is a listed card`)
  for (const [id, slug] of Object.entries(CARD_LOGOS)) assert.ok(LOGOS[slug], `${id}: ${slug} is a logo`)
  // the native integrations have theirs too
  assert.equal(logoFor('google').slug, 'googledrive')
  assert.equal(logoFor('linear-recipes').slug, 'linear')
  assert.equal(logoFor('github-app').slug, 'github')
  // marks restricted to licensees stay neutral
  for (const id of ['microsoft365', 'microsoftdirectory', 'microsoftlearn', 'adobefirefly', 'slack']) assert.equal(logoFor(id), null, id)
  // retired listings are offered nowhere, so they carry no logo
  for (const { id } of RETIRED) assert.ok(!Object.hasOwn(CARD_LOGOS, id), id)
})

test('each logo file is one unaltered mark on a 24×24 view box, in its brand color, named for screen readers', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.svg')).sort()
  assert.deepEqual(files, Object.keys(LOGOS).map((slug) => `${slug}.svg`).sort(), 'one file per logo, nothing else')
  for (const [slug, logo] of Object.entries(LOGOS)) {
    const svg = readFileSync(new URL(`${slug}.svg`, DIR), 'utf8')
    assert.match(svg, /^<svg role="img" viewBox="0 0 24 24" xmlns="http:\/\/www\.w3\.org\/2000\/svg">/, slug)
    assert.equal(svg.match(/<title>([^<]+)<\/title>/)?.[1], logo.title, slug)
    assert.equal((svg.match(/<path /g) || []).length, 1, `${slug}: one path`)
    assert.match(svg, new RegExp(`<path fill="#${logo.hex}" d="[MmZz0-9.,\\-\\sA-Za-z]+"/></svg>\\n$`), slug)
    assert.doesNotMatch(svg, /<script|on[a-z]+=|href=|style=/i, `${slug}: nothing but the mark`)
    assert.match(logo.hex, /^[0-9A-F]{6}$/, slug)
  }
})

test('ATTRIBUTION.md names every mark\'s source and the license, and says the marks are their owners\' trademarks', () => {
  const text = readFileSync(new URL('ATTRIBUTION.md', DIR), 'utf8')
  assert.match(text, /CC0 1\.0/)
  assert.match(text, /trademark of its owner/)
  assert.match(text, /nominative use/)
  for (const [slug, logo] of Object.entries(LOGOS)) assert.match(text, new RegExp(`\\| ${logo.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\| \`${slug}\\.svg\` \\| #${logo.hex} \\| https://`), slug)
})

test('logoFor: by card, integration or id; a Community card or an unknown id gets the neutral mark', () => {
  assert.deepEqual(logoFor({ id: 'github' }), { slug: 'github', src: `${LOGO_PATH}github.svg`, ...LOGOS.github })
  assert.equal(logoFor({ galleryId: 'miroboard', integrationId: 'i1' }).slug, 'miro')
  assert.equal(logoFor({ kind: 'google', integrationId: 'i2' }).slug, 'googledrive')
  assert.equal(logoFor({ id: 'github', origin: 'community' }), null, 'a Community card never borrows a vendor mark')
  assert.equal(logoFor({ kind: 'mcp', integrationId: 'i3' }), null, 'a pasted address has no logo')
  for (const id of [null, undefined, '', 'constructor', '__proto__', 'toString', 'unknown']) assert.equal(logoFor(id), null, String(id))
  assert.equal(logoFor('huggingface').tile, 'dark', 'a light brand color gets a dark tile')
})

test('the gallery, its connected list, the Integrations page and the Google and Linear sections draw the logo, the hexagon only as the fallback', () => {
  const invite = read('../enterprise/client/InviteWalkthrough.jsx')
  assert.equal((invite.match(/<IntegrationLogo card=\{item\} decorative fallback=/g) || []).length, 2, 'set-up and not-set-up cards')
  assert.match(invite, /<IntegrationLogo card=\{integration\} decorative /)
  assert.match(read('../enterprise/client/IntegrationsPage.jsx'), /<IntegrationLogo card=\{integration\} [^>]*fallback=\{<Hexagon /)
  assert.match(read('../enterprise/client/GoogleIntegration.jsx'), /<IntegrationLogo card="googledrive" decorative /)
  assert.match(read('../enterprise/client/LinearIntegration.jsx'), /<IntegrationLogo card="linear-recipes" decorative /)
  const component = read('../enterprise/client/IntegrationLogo.jsx')
  assert.match(component, /alt=\{decorative \? '' : `\$\{logo\.title\} logo`\}/, 'named, unless its name is written beside it')
  assert.match(component, /if \(!logo\) return fallback/)
})
