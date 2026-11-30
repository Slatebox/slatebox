// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Each integration's own logo (owner, 2026-11-29: "upgrade all logos and integrations with the
// latest"), beside its name in the gallery and on the Integrations page. The marks are the vendors'
// current ones from Simple Icons (CC0 paths, copied unaltered, in the brand's own color:
// scripts/build-integration-logos.mjs writes web/app/public/integration-logos/<slug>.svg and its
// ATTRIBUTION.md). A mark is used only to name its vendor's integration (nominative use).
//
// No logo, and Slatebox's neutral hexagon instead, where the vendor's mark is not in Simple Icons
// and the vendor publishes no kit that allows it in an app directory, or the vendor allows its marks
// only under a license (NEUTRAL says which and why); and for every Community card and pasted
// address (a logo there could stand for a vendor that never made that server).

export const LOGO_PATH = '/integration-logos/'

// slug → the brand's name (the logo's alt text) and color. tile 'dark': the brand color is too light
// to read on a white tile (Hugging Face yellow, n8n pink), so its tile is dark in either theme.
export const LOGOS = Object.freeze({
  huggingface: Object.freeze({ title: 'Hugging Face', hex: 'FFD21E', tile: 'dark' }),
  github: Object.freeze({ title: 'GitHub', hex: '181717' }),
  linear: Object.freeze({ title: 'Linear', hex: '5E6AD2' }),
  wolfram: Object.freeze({ title: 'Wolfram', hex: 'DD1100' }),
  notion: Object.freeze({ title: 'Notion', hex: '000000' }),
  atlassian: Object.freeze({ title: 'Atlassian', hex: '0052CC' }),
  sentry: Object.freeze({ title: 'Sentry', hex: '362D59' }),
  gmail: Object.freeze({ title: 'Gmail', hex: 'EA4335' }),
  googlecalendar: Object.freeze({ title: 'Google Calendar', hex: '4285F4' }),
  googledocs: Object.freeze({ title: 'Google Docs', hex: '4285F4' }),
  googlesheets: Object.freeze({ title: 'Google Sheets', hex: '34A853' }),
  googlechat: Object.freeze({ title: 'Google Chat', hex: '34A853' }),
  googledrive: Object.freeze({ title: 'Google Drive', hex: '4285F4' }),
  miro: Object.freeze({ title: 'Miro', hex: '050038' }),
  replit: Object.freeze({ title: 'Replit', hex: 'F26207' }),
  asana: Object.freeze({ title: 'Asana', hex: 'F06A6A' }),
  clickup: Object.freeze({ title: 'ClickUp', hex: '7B68EE' }),
  trello: Object.freeze({ title: 'Trello', hex: '0052CC' }),
  airtable: Object.freeze({ title: 'Airtable', hex: '18BFFF' }),
  zapier: Object.freeze({ title: 'Zapier', hex: 'FF4F00' }),
  hubspot: Object.freeze({ title: 'HubSpot', hex: 'FF7A59' }),
  stripe: Object.freeze({ title: 'Stripe', hex: '635BFF' }),
  posthog: Object.freeze({ title: 'PostHog', hex: '000000' }),
  gitlab: Object.freeze({ title: 'GitLab', hex: 'FC6D26' }),
  vercel: Object.freeze({ title: 'Vercel', hex: '000000' }),
  netlify: Object.freeze({ title: 'Netlify', hex: '000000' }),
  supabase: Object.freeze({ title: 'Supabase', hex: '3FCF8E' }),
  neon: Object.freeze({ title: 'Neon', hex: '34D59A' }),
  cloudflare: Object.freeze({ title: 'Cloudflare', hex: 'F38020' }),
  datadog: Object.freeze({ title: 'Datadog', hex: '632CA6' }),
  pagerduty: Object.freeze({ title: 'PagerDuty', hex: '06AC38' }),
  postman: Object.freeze({ title: 'Postman', hex: 'FF6C37' }),
  v0: Object.freeze({ title: 'v0', hex: '000000' }),
  lucid: Object.freeze({ title: 'Lucid', hex: '282C33' }),
  webflow: Object.freeze({ title: 'Webflow', hex: '146EF5' }),
  framer: Object.freeze({ title: 'Framer', hex: '0055FF' }),
  dropbox: Object.freeze({ title: 'Dropbox', hex: '0061FF' }),
  wix: Object.freeze({ title: 'Wix', hex: '0C6EFC' }),
  calendly: Object.freeze({ title: 'Calendly', hex: '006BFF' }),
  todoist: Object.freeze({ title: 'Todoist', hex: 'E44332' }),
  zoom: Object.freeze({ title: 'Zoom', hex: '0B5CFF' }),
  box: Object.freeze({ title: 'Box', hex: '0061D5' }),
  make: Object.freeze({ title: 'Make', hex: '6D00CC' }),
  n8n: Object.freeze({ title: 'n8n', hex: 'FF91AC', tile: 'dark' }),
  paypal: Object.freeze({ title: 'PayPal', hex: '002991' }),
})

// Gallery card id (and native integration: google, linear-recipes, github-app) → its logo's slug.
export const CARD_LOGOS = Object.freeze({
  huggingface: 'huggingface', github: 'github', linear: 'linear', wolfram: 'wolfram', notion: 'notion', atlassian: 'atlassian', sentry: 'sentry',
  gmail: 'gmail', googlecalendar: 'googlecalendar', googledocs: 'googledocs', googlesheets: 'googlesheets', googlechat: 'googlechat',
  miroboard: 'miro', replit: 'replit', asana: 'asana', clickup: 'clickup', trello: 'trello', airtable: 'airtable', zapier: 'zapier',
  hubspot: 'hubspot', stripe: 'stripe', posthog: 'posthog', gitlab: 'gitlab', vercel: 'vercel', netlify: 'netlify', supabase: 'supabase',
  neon: 'neon', cloudflare: 'cloudflare', cloudflaredocs: 'cloudflare', datadog: 'datadog', pagerduty: 'pagerduty', postman: 'postman',
  v0: 'v0', lucid: 'lucid', webflow: 'webflow', framer: 'framer', dropbox: 'dropbox', dropboxdash: 'dropbox', wix: 'wix', calendly: 'calendly',
  todoist: 'todoist', zoom: 'zoom', box: 'box', make: 'make', n8n: 'n8n', paypal: 'paypal',
  // native integrations (not gallery cards)
  google: 'googledrive', googledrive: 'googledrive', 'linear-recipes': 'linear', 'github-app': 'github',
})

// The listed integrations that keep the neutral hexagon, and why (checked 2026-11-29).
export const NEUTRAL = Object.freeze({
  // Checked 2026-11-29 (owner asked for Slack's official mark): slack.com/terms-of-service/slack-brand lists
  // "Don't use the Slack logo (with or without your company logo)" and says most uses need a written license.
  slack: 'Slack\'s brand terms say not to use its logo without a written license, which Slatebox does not have.',
  microsoft365: 'Microsoft allows its product icons only under a trademark license.',
  microsoftlearn: 'Microsoft allows its product icons only under a trademark license.',
  adobefirefly: 'Adobe allows its marks only with its written permission.',
  canva: 'Not in Simple Icons; Canva\'s developer brand kit is the source to add next.',
  salesforce: 'Not in Simple Icons; Salesforce\'s media collection is the source to add next.',
  coda: 'Coda is Superhuman Docs now, and Superhuman publishes no mark yet.',
  deepwiki: 'No official mark or brand kit published.',
  context7: 'No brand kit published (only an icon in its code repository).',
  firecrawl: 'Not in Simple Icons; firecrawl.dev/brand is the source to add next.',
  exa: 'Not in Simple Icons; exa.ai/brand is the source to add next.',
  jina: 'Not in Simple Icons and no brand kit published.',
  parallel: 'Not in Simple Icons; parallel.ai/brand is the source to add next.',
  granola: 'No brand kit published.',
  monday: 'monday.com asks for its full wordmark, which does not fit a square tile.',
  lovable: 'No brand kit published.',
  whimsical: 'No brand kit published.',
  pitch: 'No brand kit published.',
  attio: 'Not in Simple Icons; attio.com/brand is the source to add next.',
  pipedrive: 'Not in Simple Icons; Pipedrive\'s press kit is the source to add next.',
  apollo: 'No brand kit published.',
  typeform: 'Its mark in Simple Icons is the full wordmark, which cannot be read at tile size.',
})

/** The logo for a gallery card or integration ({ slug, src, title, hex, tile }), or null for the neutral hexagon. */
export function logoFor(card) {
  if (!card || card.origin === 'community') return null
  const id = typeof card === 'string' ? card : card.galleryId || card.id || card.kind
  const slug = Object.prototype.hasOwnProperty.call(CARD_LOGOS, id) ? CARD_LOGOS[id] : null
  const logo = slug && LOGOS[slug]
  return logo ? { slug, src: `${LOGO_PATH}${slug}.svg`, ...logo } : null
}
