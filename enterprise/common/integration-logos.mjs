// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Each integration's own logo (owner, 2026-11-29: "upgrade all logos and integrations with the
// latest"; 2026-11-30: "all logos for all vendors please"), beside its name in the gallery and on the
// Integrations page. The marks are the vendors' current ones: Simple Icons paths (CC0, copied
// unaltered, in the brand's own color) or the vendor's own file from its brand kit
// (scripts/build-integration-logos.mjs writes web/app/public/integration-logos/<slug>.svg and its
// ATTRIBUTION.md). A mark is used only to name its vendor's integration (nominative use).
//
// No logo where the vendor's mark is not in Simple Icons and the vendor publishes no kit that allows
// it, or the vendor allows its marks only under a license (NEUTRAL says which and why): those cards
// show a neutral monogram tile with the vendor's initials (monogramFor). Every Community card and
// pasted address keeps Slatebox's neutral hexagon (a logo or initials there could stand for a
// vendor that never made that server).

// The marks themselves are the app's one shared set (MIT core, so Import a diagram and the admin
// pages use them too, and slatebox.com and the docs copy the same files).
import { LOGOS, LOGO_PATH, MONOGRAMS, logoSrc, vendorMark, vendorMonogram } from '/imports/api/common/vendor-logos.mjs'

export { LOGOS, LOGO_PATH }

// Gallery card id (and native integration: google, linear-recipes, github-app) → its logo's slug.
export const CARD_LOGOS = Object.freeze({
  huggingface: 'huggingface', github: 'github', linear: 'linear', wolfram: 'wolfram', notion: 'notion', sentry: 'sentry',
  miroboard: 'miro', replit: 'replit', asana: 'asana', clickup: 'clickup', airtable: 'airtable',
  hubspot: 'hubspot', stripe: 'stripe', posthog: 'posthog', gitlab: 'gitlab', vercel: 'vercel', netlify: 'netlify', supabase: 'supabase',
  neon: 'neon', cloudflare: 'cloudflare', cloudflaredocs: 'cloudflare', datadog: 'datadog', pagerduty: 'pagerduty', postman: 'postman',
  v0: 'v0', lucid: 'lucid', webflow: 'webflow', framer: 'framer', dropbox: 'dropbox', dropboxdash: 'dropbox', calendly: 'calendly',
  todoist: 'todoist', make: 'make', n8n: 'n8n', paypal: 'paypal',
  // from the vendors' own brand kits (2026-11-30)
  canva: 'canva', firecrawl: 'firecrawl', exa: 'exa', parallel: 'parallel', attio: 'attio', lovable: 'lovable', pitch: 'pitch',
  // native integrations (not gallery cards)
  google: 'googledrive', googledrive: 'googledrive', 'linear-recipes': 'linear', 'github-app': 'github',
})

// The listed integrations with no logo: each shows its vendor's monogram tile, for the reason
// web/app/imports/api/common/vendor-logos.mjs MONOGRAMS records (one place for the reasons).
const NEUTRAL_IDS = [
  'slack', 'microsoft365', 'microsoftlearn', 'adobefirefly', 'salesforce', 'coda', 'deepwiki', 'context7', 'jina', 'granola', 'monday',
  'whimsical', 'pipedrive', 'apollo', 'typeform',
  // 2026-12-02: Gamma (back in the gallery once Gamma approved Slatebox's sign-in)
  'gamma',
  // 2026-12-03: the clouds Living architecture: infrastructure reads
  'digitalocean', 'ovhcloud', 'vultr',
  // reviewed 2026-11-30: Google allows only the Drive logo to show an integration; Atlassian allows its
  // logos in partners' marketing, not in a product; Zoom, Box, Zapier and Wix are wordmarks in Simple Icons
  'gmail', 'googlecalendar', 'googledocs', 'googlesheets', 'googlechat', 'atlassian', 'trello', 'zoom', 'box', 'zapier', 'wix',
]
export const NEUTRAL = Object.freeze(Object.fromEntries(NEUTRAL_IDS.map((id) => [id, MONOGRAMS[id].reason])))

/** A listed card with no logo: its vendor's monogram tile ({ id, title, initials }), never for a Community card or a pasted address. */
export function monogramFor(card) {
  if (!card || card.origin === 'community' || logoFor(card)) return null
  const id = typeof card === 'string' ? card : card.galleryId || card.id || card.kind
  return Object.prototype.hasOwnProperty.call(NEUTRAL, id) ? vendorMonogram(id) : null
}

/** The logo for a gallery card or integration ({ slug, src, title, hex, tile }), or null (then monogramFor, else the neutral hexagon). */
export function logoFor(card) {
  if (!card || card.origin === 'community') return null
  const id = typeof card === 'string' ? card : card.galleryId || card.id || card.kind
  const slug = Object.prototype.hasOwnProperty.call(CARD_LOGOS, id) ? CARD_LOGOS[id] : null
  const logo = slug && LOGOS[slug]
  return logo && !logo.wordmark ? { slug, src: logoSrc(slug), ...logo } : null
}

/**
 * What to draw for a gallery card or an integration row: { kind: 'logo', ... } or { kind: 'monogram', ... },
 * or null (the caller's neutral hexagon). A gallery card by its id; an integration Slatebox connects itself
 * (Integrations page rows: slack, google, miro, vanta, thoropass, microsoft …) by its kind, through the one
 * shared registry. A Community card, or a pasted address (kind 'mcp'), never borrows a vendor's mark or initials.
 */
export function markFor(card) {
  if (!card || card.origin === 'community') return null
  const logo = logoFor(card)
  if (logo) return { kind: 'logo', ...logo }
  const monogram = monogramFor(card)
  if (monogram) return { kind: 'monogram', ...monogram }
  if (typeof card === 'string') return vendorMark(card)
  if (card.galleryId) return null
  return vendorMark(card.kind) || (card.integrationId ? null : vendorMark(card.id))
}
