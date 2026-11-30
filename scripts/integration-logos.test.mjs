// Integration logos (owner, 2026-11-29: "upgrade all logos and integrations with the latest";
// 2026-11-30: "all logos for all vendors please"): every vendor Slatebox names shows its current mark
// or, with a recorded reason, a neutral monogram tile; each mark is one unaltered Simple Icons path on
// a 24×24 view box in the brand's own color, or the vendor's own brand-kit file holding nothing but a
// drawing, with its source in ATTRIBUTION.md; a Community card or a pasted address never borrows a
// vendor's mark or initials.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/integration-logos.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { INVITE_CARDS, RETIRED } from '../enterprise/common/gallery.mjs'
import { CARD_LOGOS, LOGOS, LOGO_PATH, NEUTRAL, logoFor, monogramFor } from '../enterprise/common/integration-logos.mjs'
import { MONOGRAMS, VENDOR_LOGOS, initialsOf, vendorMark } from '../web/app/imports/api/common/vendor-logos.mjs'
import { evidenceConnectors } from '../enterprise/server/evidence/connectors/index.mjs'
import { KNOWN_PROVIDERS } from '../enterprise/server/oauth.mjs'
import { NATIVE_APPS } from '../enterprise/server/native-apps.mjs'
import { INTEGRATION_WORDS } from '../enterprise/client/recipes/recipesModel.mjs'
import { IMPORT_TOOLS } from '../web/app/imports/api/common/diagram-formats.mjs'

const DIR = new URL('../web/app/public/integration-logos/', import.meta.url)
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const SIMPLE = Object.entries(LOGOS).filter(([, logo]) => !logo.kit)
const KIT = Object.entries(LOGOS).filter(([, logo]) => logo.kit)
// What a brand-kit file may not hold: only a drawing (scripts/build-integration-logos.mjs refuses the rest).
const UNSAFE = /<script|<foreignObject|<image|<iframe|<use|<a[\s>]|\son[a-z]+\s*=|(?:xlink:)?href\s*=|url\((?!#)|@import|javascript:/i
// The import formats that are not a vendor (a file format, no one's mark).
const FORMATS = new Set(['OPML', 'Markdown outlines'])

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
  for (const id of ['microsoft365', 'microsoftlearn', 'adobefirefly', 'slack']) assert.equal(logoFor(id), null, id)
  // retired listings are offered nowhere, so they carry no logo
  for (const { id } of RETIRED) assert.ok(!Object.hasOwn(CARD_LOGOS, id), id)
})

test('each logo file is one unaltered mark on a 24×24 view box, in its brand color, named for screen readers', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.svg')).sort()
  assert.deepEqual(files, Object.keys(LOGOS).map((slug) => `${slug}.svg`).sort(), 'one file per logo, nothing else')
  for (const [slug, logo] of SIMPLE) {
    const svg = readFileSync(new URL(`${slug}.svg`, DIR), 'utf8')
    assert.match(svg, /^<svg role="img" viewBox="0 0 24 24" xmlns="http:\/\/www\.w3\.org\/2000\/svg">/, slug)
    assert.equal(svg.match(/<title>([^<]+)<\/title>/)?.[1], logo.title, slug)
    assert.equal((svg.match(/<path /g) || []).length, 1, `${slug}: one path`)
    assert.match(svg, new RegExp(`<path fill="#${logo.hex}" d="[MmZz0-9.,\\-\\sA-Za-z]+"/></svg>\\n$`), slug)
    assert.doesNotMatch(svg, /<script|on[a-z]+=|href=|style=/i, `${slug}: nothing but the mark`)
    assert.match(logo.hex, /^[0-9A-F]{6}$/, slug)
  }
})

test('each brand-kit logo is the vendor\'s own drawing and nothing else, sized by its view box, named for screen readers', () => {
  assert.ok(KIT.length >= 6, 'the brand-kit marks are there')
  for (const [slug, logo] of KIT) {
    const svg = readFileSync(new URL(`${slug}.svg`, DIR), 'utf8')
    assert.match(svg, /^<svg role="img" viewBox="[-0-9. ]+" fill="none" xmlns="http:\/\/www\.w3\.org\/2000\/svg"><title>/, slug)
    assert.equal(svg.match(/<title>([^<]+)<\/title>/)?.[1], logo.title, slug)
    assert.doesNotMatch(svg, UNSAFE, `${slug}: nothing but a drawing`)
    assert.doesNotMatch(svg.slice(0, svg.indexOf('>')), /\s(width|height)=/, `${slug}: the tile sizes it`)
    assert.equal((svg.match(/<svg\b/g) || []).length, 1, slug)
    assert.ok((svg.match(/<path\b|<rect\b|<circle\b|<polygon\b/g) || []).length >= 1, `${slug}: it draws`)
    assert.match(svg, /<\/svg>\n$/, slug)
    for (const key of ['kit', 'file', 'guidelines']) assert.ok(logo[key], `${slug}: ${key}`)
    assert.match(logo.kit, /^https:\/\/[^/]+\/.*(brand|press)/, `${slug}: from a brand or press kit page`)
    for (const style of svg.match(/style="[^"]*"/g) || []) assert.match(style, /^style="[a-z\-:#0-9.;() ,]+"$/i, `${slug}: a style holds only colors`)
  }
})

test('ATTRIBUTION.md names every mark\'s source and the license, and says the marks are their owners\' trademarks', () => {
  const text = readFileSync(new URL('ATTRIBUTION.md', DIR), 'utf8')
  assert.match(text, /CC0 1\.0/)
  assert.match(text, /trademark of its owner/)
  assert.match(text, /nominative use/)
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  for (const [slug, logo] of SIMPLE) assert.match(text, new RegExp(`\\| ${esc(logo.title)} \\| \`${slug}\\.svg\` \\| #${logo.hex} \\| https://`), slug)
  for (const [slug, logo] of KIT) assert.match(text, new RegExp(`\\| ${esc(logo.title)} \\| \`${slug}\\.svg\` \\| ${esc(logo.kit)} \\(${esc(logo.file)}\\) \\| ${esc(logo.guidelines)} \\|`), slug)
  assert.match(text, /brand kit/)
  for (const [id, m] of Object.entries(MONOGRAMS)) assert.match(text, new RegExp(`\\| ${esc(m.title)} \\| \`${esc(id)}\` \\| ${esc(m.reason)} \\|`), id)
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

test('every vendor Slatebox names has its logo or a recorded monogram: gallery, compliance tools, recipes, Import a diagram, sign-in apps', () => {
  const named = []
  for (const card of INVITE_CARDS) named.push([`card ${card.id}`, logoFor(card) || monogramFor(card)])
  for (const tool of evidenceConnectors()) named.push([`compliance tool ${tool.id}`, vendorMark(tool.id)])
  for (const id of Object.keys(INTEGRATION_WORDS).filter((k) => k !== 'null')) named.push([`recipe integration ${id}`, vendorMark(id)])
  for (const tool of IMPORT_TOOLS.filter((t) => !FORMATS.has(t))) named.push([`import tool ${tool}`, vendorMark(tool)])
  for (const id of [...Object.keys(KNOWN_PROVIDERS), ...Object.keys(NATIVE_APPS)]) named.push([`sign-in app ${id}`, vendorMark(id)])
  for (const [where, mark] of named) assert.ok(mark, `${where}: add its logo (LOGOS) or a monogram with the reason (MONOGRAMS)`)
  assert.ok(named.length > 100)
})

test('monograms: a reason each, never for a vendor whose logo is used, initials that read', () => {
  for (const [id, m] of Object.entries(MONOGRAMS)) {
    assert.ok(m.title && m.reason.length > 10 && /[.)]$/.test(m.reason), id)
    assert.ok(!Object.hasOwn(LOGOS, id) || LOGOS[id].wordmark, `${id}: logo or monogram, not both`)
    assert.ok(!Object.hasOwn(VENDOR_LOGOS, id), id)
    assert.match(vendorMark(id).initials, /^[A-Z0-9]{1,2}$/, id)
  }
  for (const id of Object.keys(NEUTRAL)) assert.ok(Object.hasOwn(MONOGRAMS, id), `${id}: its monogram is recorded`)
  assert.equal(initialsOf('Strike Graph'), 'SG')
  assert.equal(initialsOf('monday.com'), 'M')
  assert.equal(initialsOf('Microsoft 365'), 'M')
  assert.equal(vendorMark('compai').initials, 'CA')
  assert.equal(vendorMark('onetrust').initials, 'OT')
  for (const slug of Object.values(VENDOR_LOGOS)) assert.ok(LOGOS[slug], slug)
  // a Community card or a pasted address gets neither a mark nor initials
  assert.equal(monogramFor({ id: 'slack', origin: 'community' }), null)
  assert.equal(monogramFor({ kind: 'mcp', integrationId: 'i3' }), null)
  assert.deepEqual(monogramFor({ kind: 'slack', integrationId: 'i4' }), { id: 'slack', title: 'Slack', initials: 'S' })
  for (const id of [null, undefined, '', 'constructor', '__proto__', 'toString', 'unknown']) assert.equal(vendorMark(id), null, String(id))
  // marks restricted to licensees stay monograms everywhere
  for (const id of ['slack', 'microsoft', 'microsoft365', 'visio', 'adobefirefly']) assert.equal(vendorMark(id).kind, 'monogram', id)
})

test('the Integrations tab and every place that names a vendor draws its tile', () => {
  const tile = /<VendorLogo vendor=|<VendorName vendor=/
  assert.match(read('../enterprise/client/ComplianceTools.jsx'), /<VendorLogo vendor=\{tool\.id\} [^>]*decorative \/>/, 'each compliance tool row')
  assert.match(read('../enterprise/client/VantaIntegration.jsx'), /<VendorLogo vendor="vanta" /)
  assert.match(read('../enterprise/client/SendToCompliance.jsx'), /<VendorName vendor=\{d\.id\}/)
  assert.match(read('../enterprise/client/recipes/ConnectedRecipes.jsx'), /<VendorName vendor=\{g\.integration\}>\{INTEGRATION_WORDS\[g\.integration\]\}/, 'each vendor heading in Recipes your connections power')
  for (const file of ['recipes/install/steps/PickRecipe.jsx', 'recipes/ProjectRecipes.jsx']) assert.match(read(`../enterprise/client/${file}`), /<VendorName vendor=\{g\.integration\}>/, file)
  assert.match(read('../enterprise/client/recipes/install/steps/Connect.jsx'), /<VendorName vendor=\{row\.vendor\}>/)
  assert.match(read('../enterprise/client/MiroImport.jsx'), /<VendorName vendor="miro"/)
  assert.match(read('../web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx'), /<VendorName vendor=\{app\.provider\}/)
  assert.match(read('../web/app/imports/ui/pages/admin/ai/GithubAppCard.jsx'), /<VendorName vendor="github"/)
  assert.match(read('../web/app/imports/ui/components/slate/ImportDiagramDialog.jsx'), /<VendorLogo vendor=\{tool\} /)
  assert.match(read('../web/app/imports/ui/components/library/gallery/LibraryCard.jsx'), /<VendorLogo key=\{v\} vendor=\{v\} /)
  for (const file of ['../enterprise/client/ComplianceTools.jsx', '../enterprise/client/recipes/ConnectedRecipes.jsx']) assert.match(read(file), tile, file)
  const component = read('../web/app/imports/ui/components/VendorLogo.jsx')
  assert.match(component, /alt=\{decorative \? '' : `\$\{found\.title\} logo`\}/, 'a logo is named, unless its name is written beside it')
  assert.match(component, /role=\{decorative \? undefined : 'img'\} aria-label=\{decorative \? undefined : title\}/, 'a monogram is named for screen readers')
  assert.doesNotMatch(component, /https?:\/\//, 'never fetched from a vendor')
  // the gallery and the Integrations page draw a listed vendor's monogram, the hexagon only for the rest
  assert.match(read('../enterprise/client/IntegrationLogo.jsx'), /if \(monogram\) return <MonogramTile /)
})
