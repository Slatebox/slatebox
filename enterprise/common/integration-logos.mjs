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
import { LOGOS, LOGO_PATH, vendorMonogram } from '/imports/api/common/vendor-logos.mjs'

export { LOGOS, LOGO_PATH }

// Gallery card id (and native integration: google, linear-recipes, github-app) → its logo's slug.
export const CARD_LOGOS = Object.freeze({
  huggingface: 'huggingface', github: 'github', linear: 'linear', wolfram: 'wolfram', notion: 'notion', atlassian: 'atlassian', sentry: 'sentry',
  gmail: 'gmail', googlecalendar: 'googlecalendar', googledocs: 'googledocs', googlesheets: 'googlesheets', googlechat: 'googlechat',
  miroboard: 'miro', replit: 'replit', asana: 'asana', clickup: 'clickup', trello: 'trello', airtable: 'airtable', zapier: 'zapier',
  hubspot: 'hubspot', stripe: 'stripe', posthog: 'posthog', gitlab: 'gitlab', vercel: 'vercel', netlify: 'netlify', supabase: 'supabase',
  neon: 'neon', cloudflare: 'cloudflare', cloudflaredocs: 'cloudflare', datadog: 'datadog', pagerduty: 'pagerduty', postman: 'postman',
  v0: 'v0', lucid: 'lucid', webflow: 'webflow', framer: 'framer', dropbox: 'dropbox', dropboxdash: 'dropbox', wix: 'wix', calendly: 'calendly',
  todoist: 'todoist', zoom: 'zoom', box: 'box', make: 'make', n8n: 'n8n', paypal: 'paypal',
  // from the vendors' own brand kits (2026-11-30)
  canva: 'canva', firecrawl: 'firecrawl', exa: 'exa', parallel: 'parallel', attio: 'attio',
  // native integrations (not gallery cards)
  google: 'googledrive', googledrive: 'googledrive', 'linear-recipes': 'linear', 'github-app': 'github',
})

// The listed integrations with no logo, and why (checked 2026-11-29, again 2026-11-30): each shows its
// vendor's monogram tile (web/app/imports/api/common/vendor-logos.mjs MONOGRAMS).
export const NEUTRAL = Object.freeze({
  // Checked 2026-11-29 (owner asked for Slack's official mark): slack.com/terms-of-service/slack-brand lists
  // "Don't use the Slack logo (with or without your company logo)" and says most uses need a written license.
  slack: 'Slack\'s brand terms say not to use its logo without a written license, which Slatebox does not have.',
  microsoft365: 'Microsoft allows its product icons only under a trademark license.',
  microsoftlearn: 'Microsoft allows its product icons only under a trademark license.',
  adobefirefly: 'Adobe allows its marks only with its written permission.',
  salesforce: 'Not in Simple Icons; Salesforce\'s logo files sit behind a download portal with its own terms.',
  coda: 'Coda is Superhuman Docs now, and Superhuman publishes no mark yet.',
  deepwiki: 'No official mark or brand kit published.',
  context7: 'No brand kit published (only an icon in its code repository).',
  jina: 'Not in Simple Icons and no brand kit published.',
  granola: 'No brand kit published.',
  monday: 'monday.com asks for its full wordmark, which does not fit a square tile.',
  lovable: 'No brand kit published.',
  whimsical: 'No brand kit published.',
  pitch: 'No brand kit published.',
  pipedrive: 'Not in Simple Icons; Pipedrive\'s press kit is the source to add next.',
  apollo: 'No brand kit published.',
  typeform: 'Its mark in Simple Icons is the full wordmark, which cannot be read at tile size.',
})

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
  return logo ? { slug, src: `${LOGO_PATH}${slug}.svg`, ...logo } : null
}
