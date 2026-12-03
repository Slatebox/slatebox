// Connect steps link to the vendor (owner 2026-12-02: "let's give the user URLs to click in the
// instructions", then "for the connect button: not just compliance ones, but all we have that make
// sense"). Every Connect that asks a person to fetch a key, token or address from a vendor carries
// links as data beside that vendor's definition (web/app/imports/api/common/vendor-links.mjs), and
// one component renders them (VendorLinks.jsx): https only, a new tab, rel="noopener noreferrer",
// readable words instead of addresses. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KEY_CONNECTORS, evidenceConnectors } from '../enterprise/server/evidence/connectors/index.mjs'
import { publicShape } from '../enterprise/server/evidence/service.mjs'
import { GALLERY, OWN_ADDRESS_CARDS } from '../enterprise/common/gallery.mjs'
import { MODEL_KEY_LINKS, NEW_TAB, NO_VENDOR_KEY_IDS, isSafeVendorHref, modelKeyLinks, safeVendorLinks } from '../web/app/imports/api/common/vendor-links.mjs'
import { PRESET_IDS } from '../web/app/server/ai-control/provider-presets.mjs'
import { BUILTIN_PROVIDER_IDS } from '../web/app/server/ai-control/providers.mjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'

const { default: VendorLinks } = await import('../web/app/imports/ui/components/VendorLinks.jsx')

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Vendor names that carry the letters AI; anything else is our copy, which says "agent".
const VENDOR_AI = /\b(Comp AI|Stability AI|Together AI|Fireworks AI|Google AI Studio|OpenAI|xAI)\b/g

/** A link list is usable: present, https on a real host, words a person reads (not an address), no "AI" of ours. */
function checkLinks(where, links, { min = 1 } = {}) {
  assert.ok(Array.isArray(links), `${where}: links is a list`)
  assert.ok(links.length >= min, `${where}: at least ${min} link`)
  assert.deepEqual(safeVendorLinks(links), links.map((l) => ({ label: l.label, href: l.href })), `${where}: every link survives the render filter`)
  for (const l of links) {
    assert.equal(new URL(l.href).protocol, 'https:', `${where}: ${l.href} is https`)
    assert.ok(l.label.length >= 6 && l.label.length <= 60, `${where}: "${l.label}" is a short phrase`)
    assert.doesNotMatch(l.label, /https?:|www\.|\.com\b/i, `${where}: "${l.label}" says what the page is, not its address`)
    assert.doesNotMatch(l.label.replace(VENDOR_AI, ''), /\bAI\b/, `${where}: "${l.label}" says agent, not AI`)
    assert.doesNotMatch(l.href, /utm_|[?&](ref|source)=/i, `${where}: ${l.href} carries no tracking`)
  }
  assert.equal(new Set(links.map((l) => l.href)).size, links.length, `${where}: no address twice`)
}

// ---------- the shared rules ----------

test('safeVendorLinks: only https addresses with words survive; at most four', () => {
  const ok = { label: 'Make a key', href: 'https://example.com/keys' }
  assert.deepEqual(safeVendorLinks([ok]), [ok])
  for (const bad of ['http://example.com/keys', 'javascript:alert(1)', 'data:text/html,hi', '//example.com', 'https://user:pw@example.com/', 'https://localhost/x', '', null]) {
    assert.deepEqual(safeVendorLinks([{ label: 'Make a key', href: bad }]), [], String(bad))
    assert.equal(isSafeVendorHref(bad), false, String(bad))
  }
  assert.deepEqual(safeVendorLinks([{ label: 'https://example.com', href: ok.href }]), [], 'an address is not a label')
  assert.deepEqual(safeVendorLinks([{ label: '   ', href: ok.href }]), [])
  assert.deepEqual(safeVendorLinks('nope'), [])
  assert.equal(safeVendorLinks(Array.from({ length: 6 }, (_, i) => ({ label: `Link number ${i}`, href: `https://example.com/${i}` }))).length, 4)
  assert.deepEqual(NEW_TAB, { target: '_blank', rel: 'noopener noreferrer' })
})

test('VendorLinks renders each link in a new tab with noopener noreferrer, readable, and drops unsafe ones', () => {
  const html = renderToStaticMarkup(React.createElement(VendorLinks, {
    vendor: 'sprinto',
    lead: 'Make it here:',
    links: [
      { label: 'Open Sprinto', href: 'https://app.sprinto.com' },
      { label: 'Sneaky', href: 'javascript:alert(1)' },
      { label: 'Sprinto: Developer API', href: 'https://docs.sprinto.com/settings/developer-api' },
    ],
  }))
  const anchors = html.match(/<a [^>]*>/g) || []
  assert.equal(anchors.length, 2, 'the javascript: link is not rendered')
  for (const a of anchors) {
    assert.match(a, /target="_blank"/)
    assert.match(a, /rel="noopener noreferrer"/)
    assert.match(a, /href="https:\/\//)
  }
  assert.doesNotMatch(html, /javascript:|Sneaky/)
  assert.match(html, /Make it here:/)
  assert.match(html, />Open Sprinto</)
  assert.match(html, /opens in a new tab/, 'screen readers hear that it opens a new tab')
  assert.match(html, /data-vendor-links="sprinto"/)
  assert.equal(renderToStaticMarkup(React.createElement(VendorLinks, { links: [] })), '', 'nothing to show, nothing rendered')
  assert.equal(renderToStaticMarkup(React.createElement(VendorLinks, { links: [{ label: 'Bad', href: 'http://x.com' }] })), '')
})

// ---------- compliance tools ----------

// AuditBoard publishes no API page and each customer has its own address: no link to give.
const NO_COMPLIANCE_LINKS = new Set(['auditboard'])

test('compliance tools: every tool that asks for a key links to where it is made, or its docs', () => {
  const all = [...KEY_CONNECTORS, evidenceConnectors({ vanta: () => ({}) })[0]]
  assert.ok(all.length >= 12)
  for (const c of all) {
    if (NO_COMPLIANCE_LINKS.has(c.id)) {
      assert.deepEqual(c.links, [], `${c.id}: no link, on purpose`)
      continue
    }
    checkLinks(c.id, c.links)
    // What a browser gets carries them (evidence.destinations).
    assert.deepEqual(publicShape(c).links, c.links.map((l) => ({ label: l.label, href: l.href })), `${c.id}: the page gets the links`)
  }
  assert.deepEqual(publicShape(KEY_CONNECTORS.find((c) => c.id === 'auditboard')).links, [])
  assert.match(KEY_CONNECTORS.find((c) => c.id === 'auditboard').fields.find((f) => f.id === 'clientId').help, /ask your AuditBoard admin/)
})

test('compliance tools: no deep link where the vendor prints none (app home or docs), right hosts', () => {
  const hosts = (id) => KEY_CONNECTORS.find((c) => c.id === id).links.map((l) => new URL(l.href).hostname)
  assert.ok(hosts('sprinto').includes('app.sprinto.com'))
  assert.ok(hosts('drata').includes('app.drata.com'))
  assert.ok(!hosts('drata').some((h) => /^app\.(eu|apac)\./.test(h)), 'Drata\'s EU and APAC app addresses are not published')
  assert.ok(hosts('oneleet').includes('app.oneleet.com'))
  assert.ok(hosts('trustcloud').includes('app.trustcloud.ai'))
  for (const id of ['onetrust', 'probo']) {
    assert.ok(!hosts(id).some((h) => /^app|^us\.|^eu\./.test(h)), `${id}: the host is the customer's own, so docs only`)
  }
})

test('compliance tools: the copy fixes (TrustCloud path, Probo token and address)', () => {
  const field = (id, f) => KEY_CONNECTORS.find((c) => c.id === id).fields.find((x) => x.id === f)
  assert.match(field('trustcloud', 'apiKey').help, /Integrations › API Access/)
  assert.doesNotMatch(field('trustcloud', 'apiKey').help, /Settings › API Access/)
  assert.match(field('probo', 'address').placeholder, /^https:\/\/us\.probo\.com$/)
  assert.match(field('probo', 'address').help, /eu\.probo\.com/)
  assert.doesNotMatch(field('probo', 'apiKey').help, /profile › API tokens/)
  assert.match(field('sprinto', 'apiKey').help, /Settings › Developer API/)
})

test('compliance tools: the form renders the links (data, not JSX)', () => {
  const page = source('enterprise/client/ComplianceTools.jsx')
  assert.match(page, /<VendorLinks links=\{tool\.links\}/)
  assert.doesNotMatch(page, /href="https:/, 'no vendor address written into the page')
})

// ---------- outside agents (the gallery) ----------

test('gallery: every card that takes a pasted key links to where the key is made', () => {
  const withKey = [...GALLERY, ...OWN_ADDRESS_CARDS].filter((c) => c.keyHint)
  assert.ok(withKey.length >= 7)
  for (const card of withKey) checkLinks(`${card.id} keyLinks`, card.keyLinks)
  const pages = Object.fromEntries(withKey.map((c) => [c.id, c.keyLinks[0].href]))
  assert.equal(pages.github, 'https://github.com/settings/personal-access-tokens/new')
  assert.equal(pages.airtable, 'https://airtable.com/create/tokens')
  assert.equal(pages.stripe, 'https://dashboard.stripe.com/apikeys')
  assert.equal(pages.postman, 'https://go.postman.co/settings/me/api-keys')
})

test('gallery: sign-in cards say where to see or end the access; n8n links its docs', () => {
  for (const card of GALLERY.filter((c) => c.needsApp === 'google')) {
    checkLinks(`${card.id} accessLinks`, card.accessLinks)
    assert.equal(card.accessLinks[0].href, 'https://myaccount.google.com/connections')
  }
  for (const card of GALLERY.filter((c) => c.accessLinks)) checkLinks(`${card.id} accessLinks`, card.accessLinks)
  const n8n = OWN_ADDRESS_CARDS.find((c) => c.id === 'n8n')
  checkLinks('n8n ownAddress', n8n.ownAddress.links)
  assert.ok(n8n.ownAddress.links.every((l) => new URL(l.href).hostname === 'docs.n8n.io'), 'each instance has its own host: docs only')
})

test('gallery: the walkthrough renders key, access and own-address links from the card', () => {
  const page = source('enterprise/client/InviteWalkthrough.jsx')
  assert.match(page, /<VendorLinks links=\{card\.keyLinks\}/)
  assert.match(page, /<VendorLinks links=\{card\.accessLinks\}/)
  assert.match(page, /<VendorLinks links=\{ownCard\.ownAddress\.links\}/)
  assert.match(source('enterprise/server/service.mjs'), /links: safeVendorLinks\(ownAddress\.links\)/, 'the server\'s gallery list carries the own-address links')
})

// ---------- model and service keys ----------

test('model keys: every provider and service that asks for a vendor key has links', () => {
  const block = source('web/app/imports/ui/components/profile/AISettings.jsx').match(/const TYPES = \[([\s\S]*?)\n\]/)[1]
  const types = [...block.matchAll(/\{ value: '([a-z-]+)'/g)].map((m) => m[1])
  assert.ok(types.length >= 10, 'Profile › Models types read')
  const ids = new Set([...PRESET_IDS, ...BUILTIN_PROVIDER_IDS, ...types, 'deepinfra', 'daily'])
  for (const id of ids) {
    if (NO_VENDOR_KEY_IDS.includes(id)) {
      assert.deepEqual(modelKeyLinks(id), [], `${id}: the person's own server, no vendor`)
      continue
    }
    checkLinks(`model ${id}`, MODEL_KEY_LINKS[id], { min: 2 })
  }
  for (const id of Object.keys(MODEL_KEY_LINKS)) assert.ok(ids.has(id), `${id} is a real provider or service id`)
  assert.equal(MODEL_KEY_LINKS.openai[0].href, 'https://platform.openai.com/api-keys')
  assert.equal(MODEL_KEY_LINKS.anthropic[0].href, 'https://platform.claude.com/settings/keys')
  assert.ok(!MODEL_KEY_LINKS.anthropic.some((l) => /console\.anthropic\.com/.test(l.href)), 'console.anthropic.com is superseded')
})

test('model keys: Profile › Models, own keys and Admin › Agent control render the links', () => {
  assert.match(source('web/app/imports/ui/components/profile/AISettings.jsx'), /<VendorLinks links=\{modelKeyLinks\(form\.type\)\}/)
  assert.match(source('web/app/imports/ui/components/billing/OwnKeys.jsx'), /<VendorLinks links=\{modelKeyLinks\(provider\)\}/)
  const admin = source('web/app/imports/ui/pages/admin/ai/Providers.jsx')
  assert.match(admin, /<VendorLinks links=\{modelKeyLinks\(form\.preset\)\}/)
  assert.match(admin, /<VendorLinks links=\{modelKeyLinks\(provider\.preset \|\| provider\.id\)\}/)
})

test('vendor consoles open with noopener noreferrer', () => {
  const page = source('web/app/imports/ui/pages/admin/SignInProviders.jsx')
  for (const a of page.match(/target="_blank"[^>]*>/g) || []) assert.match(a, /rel="noopener noreferrer"/)
})
