// The one shared set of vendor logos (owner, 2026-11-30: "please use logos wherever possible on the
// integrations tab too … all logos for all vendors please"). Every vendor Slatebox names (a gallery
// card, a compliance tool, a recipe's integration, a diagram tool it imports, an admin's sign-in app)
// shows either its own mark, self-hosted in web/app/public/integration-logos/, or, where there is no
// mark Slatebox may use, a neutral monogram tile with the vendor's initials. A mark is only ever used
// to name its vendor's integration (nominative use): unaltered, never recolored, never implying
// endorsement. web/app/public/integration-logos/ATTRIBUTION.md records each mark's source and license
// (scripts/build-integration-logos.mjs writes it); MONOGRAMS records why each monogram has no mark.
// slatebox.com and the docs use the same files (scripts/build-integration-logos.mjs --site).

export const LOGO_PATH = '/integration-logos/'

// slug → the brand's name (the logo's alt text) and color. tile 'dark': the brand color is too light
// to read on a white tile (Hugging Face yellow, n8n pink), so its tile is dark in either theme.
// Marks with no `kit` are one unaltered Simple Icons path (CC0) in the brand's own color. Marks with a
// `kit` are the vendor's own file from its published brand kit (`kit`: the page it was downloaded from,
// `guidelines`: the rules it is used under), drawn exactly as the vendor ships it; the build only
// removes the file's fixed width and height and adds its name for screen readers.
export const LOGOS = Object.freeze({
  huggingface: Object.freeze({ title: 'Hugging Face', hex: 'FFD21E', tile: 'dark' }),
  github: Object.freeze({ title: 'GitHub', hex: '181717', guidelines: 'https://github.com/logos' }),
  linear: Object.freeze({ title: 'Linear', hex: '5E6AD2', guidelines: 'https://linear.app/brand' }),
  wolfram: Object.freeze({ title: 'Wolfram', hex: 'DD1100' }),
  notion: Object.freeze({ title: 'Notion', hex: '000000' }),
  sentry: Object.freeze({ title: 'Sentry', hex: '362D59' }),
  // Google allows the Drive logo to show an app's integration with Drive, no pre-approval (its Drive API
  // branding guidelines); Gmail, Calendar, Docs, Sheets and Chat have no such allowance (MONOGRAMS).
  googledrive: Object.freeze({ title: 'Google Drive', hex: '4285F4', guidelines: 'https://developers.google.com/workspace/drive/api/guides/branding' }),
  miro: Object.freeze({ title: 'Miro', hex: '050038' }),
  replit: Object.freeze({ title: 'Replit', hex: 'F26207' }),
  asana: Object.freeze({ title: 'Asana', hex: 'F06A6A' }),
  clickup: Object.freeze({ title: 'ClickUp', hex: '7B68EE' }),
  airtable: Object.freeze({ title: 'Airtable', hex: '18BFFF' }),
  zapier: Object.freeze({ title: 'Zapier', hex: 'FF4F00', wordmark: true }),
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
  wix: Object.freeze({ title: 'Wix', hex: '0C6EFC', wordmark: true }),
  calendly: Object.freeze({ title: 'Calendly', hex: '006BFF' }),
  todoist: Object.freeze({ title: 'Todoist', hex: 'E44332' }),
  zoom: Object.freeze({ title: 'Zoom', hex: '0B5CFF', wordmark: true }),
  box: Object.freeze({ title: 'Box', hex: '0061D5', wordmark: true }),
  make: Object.freeze({ title: 'Make', hex: '6D00CC' }),
  n8n: Object.freeze({ title: 'n8n', hex: 'FF91AC', tile: 'dark' }),
  paypal: Object.freeze({ title: 'PayPal', hex: '002991' }),
  // 2026-11-30: the diagram tools Import a diagram reads, and the marks slatebox.com shows. draw.io is
  // diagrams.net's name again (the file keeps Simple Icons' slug).
  diagramsdotnet: Object.freeze({ title: 'draw.io', hex: 'F08705' }),
  excalidraw: Object.freeze({ title: 'Excalidraw', hex: '6965DB' }),
  mermaid: Object.freeze({ title: 'Mermaid', hex: 'FF3670' }),
  figma: Object.freeze({ title: 'Figma', hex: 'F24E1E' }),
  // wordmark: the mark is the full name, unreadable in a square tile; the app shows the monogram,
  // slatebox.com shows the wordmark at its own width
  typeform: Object.freeze({ title: 'Typeform', hex: '262627', wordmark: true }),
  cursor: Object.freeze({ title: 'Cursor', hex: '000000', guidelines: 'https://cursor.com/brand' }),
  // From each vendor's own published brand kit (2026-11-30)
  attio: Object.freeze({ title: 'Attio', kit: 'https://attio.com/brand', file: 'attio-logo-pack.zip › svg/attio-logomark-dark.svg', guidelines: 'https://attio.com/brand' }),
  canva: Object.freeze({ title: 'Canva', kit: 'https://www.canva.dev/docs/apps/rest-apis/brand-guidelines/', file: 'Canva-logos.zip › svg/Canva Icon logo.svg', guidelines: 'https://www.canva.dev/docs/apps/rest-apis/brand-guidelines/' }),
  exa: Object.freeze({ title: 'Exa', kit: 'https://exa.ai/brand', file: 'Exa Brand Assets.zip › Logo/SVGs/Logomark/Exa Logomark Blue.svg', guidelines: 'https://exa.ai/brand' }),
  firecrawl: Object.freeze({ title: 'Firecrawl', kit: 'https://www.firecrawl.dev/press-brand', file: 'brand-assets.zip › firecrawl-logo.svg', guidelines: 'https://www.firecrawl.dev/press-brand' }),
  parallel: Object.freeze({ title: 'Parallel', kit: 'https://parallel.ai/brand', file: 'parallel-brand-kit.zip › 1. Logos/1.2. Symbol/SVG/1.2.1 Parallel Symbol 270.svg', guidelines: 'https://parallel.ai/brand' }),
  probo: Object.freeze({ title: 'Probo', kit: 'https://www.probo.com/brand', file: 'probo-logo-only.svg', guidelines: 'https://www.probo.com/brand' }),
  // Rechecked 2026-11-30 (review): Lovable's Brand Hub and Pitch's Brand studio publish their marks.
  // Lovable's logomark is a PNG only (format 'png', scaled to 160px, nothing else changed). Pitch's
  // symbol file is off-white, approved on Majorelle (tileHex: the tile is that color in both themes).
  lovable: Object.freeze({ title: 'Lovable', kit: 'https://lovablebrand.lovable.app/brand/logo', file: 'Logomark — Color (logomark-color-2x.png, scaled to 160px)', guidelines: 'https://lovablebrand.lovable.app/brand/logo', format: 'png' }),
  pitch: Object.freeze({ title: 'Pitch', kit: 'https://pitch.com/brand', file: 'Symbol › Download SVG (pitch-symbol-off-white.svg)', guidelines: 'https://pitch.com/brand', tileHex: '5318EB' }),
})

// Vendors Slatebox names that get the monogram tile, and why there is no mark (checked 2026-11-30, every
// "no kit" rechecked the same day after review). The tile is Slatebox's own neutral design with the
// vendor's initials: it imitates no vendor's mark. `ask`: where the owner can ask for the mark, so the
// tile can become the logo (ATTRIBUTION.md lists them).
const NO_KIT = (pages) => `No brand or press kit found: ${pages} (checked 2026-11-30).`
const GOOGLE = 'Google allows its product logos in another app only with its permission (google.com/permissions/guidelines.html); its published allowance to show an integration covers the Drive logo only.'
const ATLASSIAN = 'Atlassian\'s brand guidelines allow its logos in Marketplace partners\' marketing, not in another product\'s interface, and Slatebox is not a Marketplace partner.'
const MICROSOFT = 'Microsoft allows its logos and product icons only under a written trademark license (microsoft.com/en-us/legal/intellectualproperty/trademarks), which Slatebox does not have.'
const WORDMARK = (who) => `${who}'s mark in Simple Icons is its full wordmark, which cannot be read in a square tile; slatebox.com shows the wordmark at its own width. A square symbol from ${who}'s brand kit (behind a login) would replace the tile.`
export const MONOGRAMS = Object.freeze({
  // Compliance tools (Integrations › Compliance tools, Send to a compliance tool)
  drata: Object.freeze({ title: 'Drata', reason: 'Not in Simple Icons; drata.com refuses automated visits, so whether Drata publishes a press kit could not be checked.', ask: 'https://drata.com/press' }),
  sprinto: Object.freeze({ title: 'Sprinto', reason: 'Not in Simple Icons; sprinto.com refuses automated visits, so whether Sprinto publishes a press kit could not be checked.', ask: 'https://sprinto.com/press/' }),
  strikegraph: Object.freeze({ title: 'Strike Graph', reason: 'Not in Simple Icons; the logo download on strikegraph.com/press answers 404 (checked 2026-11-30).', ask: 'https://www.strikegraph.com/press' }),
  oneleet: Object.freeze({ title: 'Oneleet', reason: `Not in Simple Icons. ${NO_KIT('oneleet.com/brand and /press')}` }),
  trustcloud: Object.freeze({ title: 'TrustCloud', reason: `Not in Simple Icons. ${NO_KIT('trustcloud.ai/brand and /press')}` }),
  compai: Object.freeze({ title: 'Comp AI', reason: `Not in Simple Icons. ${NO_KIT('trycomp.ai/brand and /press')}` }),
  vanta: Object.freeze({ title: 'Vanta', reason: 'Vanta\'s brand book says its wordmark is its only logo, which cannot be read at tile size.' }),
  hyperproof: Object.freeze({ title: 'Hyperproof', reason: 'Not in Simple Icons; hyperproof.io refuses automated visits, so whether Hyperproof publishes a press kit could not be checked.' }),
  onetrust: Object.freeze({ title: 'OneTrust', initials: 'OT', reason: `Not in Simple Icons. ${NO_KIT('onetrust.com/brand and /newsroom')}` }),
  auditboard: Object.freeze({ title: 'AuditBoard', initials: 'AB', reason: `Not in Simple Icons. ${NO_KIT('auditboard.com/brand and /press')}` }),
  thoropass: Object.freeze({ title: 'Thoropass', reason: 'Not in Simple Icons; Thoropass sends its media kit only on request.', ask: 'https://thoropass.com/press' }),
  // Gallery cards, native integrations and sign-in apps
  // Slatebox Classes (2026-12-03): each vendor's partner logo comes with its partner program, not yet joined
  clever: Object.freeze({ title: 'Clever', reason: 'Not checked yet: Clever gives partners its logo with the partner agreement, which Slatebox has applied for.', ask: 'https://www.clever.com/partners' }),
  classlink: Object.freeze({ title: 'ClassLink', reason: 'Not checked yet: ClassLink gives partners its logo through the Partner Portal, which Slatebox has applied to.', ask: 'https://www.classlink.com/company/prospective-partners' }),
  slack: Object.freeze({ title: 'Slack', reason: 'Slack\'s brand terms (slack.com/terms-of-service/slack-brand) say "Don\'t use the Slack logo (with or without your company logo)"; a Slack Marketplace app may say in words that it is integrated with Slack. Other uses need Slack\'s approval.', ask: 'https://slack.com/terms-of-service/slack-brand' }),
  microsoft: Object.freeze({ title: 'Microsoft', reason: MICROSOFT, ask: 'https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks' }),
  azure: Object.freeze({ title: 'Microsoft Azure', reason: MICROSOFT, ask: 'https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks' }),
  microsoft365: Object.freeze({ title: 'Microsoft 365', reason: MICROSOFT, ask: 'https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks' }),
  microsoftlearn: Object.freeze({ title: 'Microsoft Learn', reason: MICROSOFT }),
  visio: Object.freeze({ title: 'Visio', reason: MICROSOFT }),
  powerpoint: Object.freeze({ title: 'PowerPoint', reason: MICROSOFT }),
  adobefirefly: Object.freeze({ title: 'Adobe Firefly', reason: 'Adobe allows its marks only with its written permission (adobe.com/legal/permissions/trademarks.html).', ask: 'https://www.adobe.com/legal/permissions/trademarks.html' }),
  salesforce: Object.freeze({ title: 'Salesforce', reason: 'Not in Simple Icons; Salesforce\'s logo files sit behind a download portal with its own terms (brand.salesforce.com).', ask: 'https://brand.salesforce.com/' }),
  gmail: Object.freeze({ title: 'Gmail', reason: GOOGLE, ask: 'https://about.google/brand-resource-center/' }),
  googlecalendar: Object.freeze({ title: 'Google Calendar', reason: GOOGLE }),
  googledocs: Object.freeze({ title: 'Google Docs', reason: GOOGLE }),
  googlesheets: Object.freeze({ title: 'Google Sheets', reason: GOOGLE }),
  googlechat: Object.freeze({ title: 'Google Chat', reason: GOOGLE }),
  atlassian: Object.freeze({ title: 'Atlassian', reason: ATLASSIAN, ask: 'https://www.atlassian.com/legal/trademark' }),
  jira: Object.freeze({ title: 'Jira', reason: ATLASSIAN }),
  confluence: Object.freeze({ title: 'Confluence', reason: ATLASSIAN }),
  trello: Object.freeze({ title: 'Trello', reason: ATLASSIAN }),
  zoom: Object.freeze({ title: 'Zoom', reason: WORDMARK('Zoom'), ask: 'https://brand.zoom.com/' }),
  box: Object.freeze({ title: 'Box', reason: WORDMARK('Box') }),
  zapier: Object.freeze({ title: 'Zapier', reason: WORDMARK('Zapier'), ask: 'https://brand.zapier.com/' }),
  wix: Object.freeze({ title: 'Wix', reason: WORDMARK('Wix') }),
  typeform: Object.freeze({ title: 'Typeform', reason: 'Its mark is the full wordmark, which cannot be read in a square tile (slatebox.com shows it at its own width).' }),
  coda: Object.freeze({ title: 'Superhuman Docs', reason: 'Coda is Superhuman Docs now, and Superhuman publishes no mark for it yet.' }),
  deepwiki: Object.freeze({ title: 'DeepWiki', reason: 'No official mark or brand kit published.' }),
  context7: Object.freeze({ title: 'Context7', reason: 'No brand kit published (only an icon in its code repository).' }),
  jina: Object.freeze({ title: 'Jina', reason: `Not in Simple Icons. ${NO_KIT('jina.ai/brand and /press answer 404')}` }),
  granola: Object.freeze({ title: 'Granola', reason: NO_KIT('granola.ai/brand, /press and /brand-assets answer 404') }),
  monday: Object.freeze({ title: 'monday.com', reason: 'monday.com asks for its full wordmark, which does not fit a square tile.' }),
  whimsical: Object.freeze({ title: 'Whimsical', reason: 'whimsical.com/brand redirects in a loop and whimsical.com/brand-assets needs a Whimsical login (checked 2026-11-30).' }),
  pipedrive: Object.freeze({ title: 'Pipedrive', reason: `Not in Simple Icons. ${NO_KIT('pipedrive.com/en/brand, /media-kit and /about/press answer 404')}` }),
  apollo: Object.freeze({ title: 'Apollo.io', reason: NO_KIT('apollo.io/brand, /press, /media-kit and /brand-guidelines answer 404') }),
  gamma: Object.freeze({ title: 'Gamma', reason: 'Not in Simple Icons; gamma.app/brand refuses automated visits, so whether Gamma publishes a brand kit could not be checked (2026-12-02).', ask: 'https://gamma.app/brand' }),
  // Clouds Living architecture: infrastructure reads (2026-12-03): marks not fetched into the app yet
  digitalocean: Object.freeze({ title: 'DigitalOcean', initials: 'DO', reason: 'Its logo is in DigitalOcean\'s brand kit (digitalocean.com/press); not added to the app\'s logo set yet (2026-12-03).', ask: 'https://www.digitalocean.com/press' }),
  ovhcloud: Object.freeze({ title: 'OVHcloud', initials: 'OV', reason: 'OVHcloud\'s brand guidelines ask for its full wordmark, which does not fit a square tile (2026-12-03).' }),
  vultr: Object.freeze({ title: 'Vultr', reason: 'Its logo is in Vultr\'s brand kit (vultr.com/company/brand-assets); not added to the app\'s logo set yet (2026-12-03).', ask: 'https://www.vultr.com/company/brand-assets/' }),
  bolt: Object.freeze({ title: 'Bolt', reason: 'Not in Simple Icons; bolt.new/~/brand is a Bolt project page, not a brand kit, and Bolt publishes no logo files (checked 2026-11-30).' }),
  // Agents (slatebox.com's app builders): their makers allow their logos only with permission
  claude: Object.freeze({ title: 'Claude', reason: 'Anthropic\'s trademark guidelines (anthropic.com/legal/trademark-guidelines) allow its marks only as it permits, in materials it approves first.', ask: 'https://www.anthropic.com/legal/trademark-guidelines' }),
  chatgpt: Object.freeze({ title: 'ChatGPT', initials: 'C', reason: 'OpenAI\'s brand guidelines (openai.com/brand) say not to use its logos without its permission; requests go to partnercomms@openai.com.', ask: 'https://openai.com/brand/' }),
  // Diagram tools Import a diagram reads
  tldraw: Object.freeze({ title: 'tldraw', reason: 'tldraw\'s trademark guidelines allow its name to say a product works with tldraw, not its logo.' }),
  graphviz: Object.freeze({ title: 'Graphviz', reason: 'Not in Simple Icons and no brand kit published.' }),
  plantuml: Object.freeze({ title: 'PlantUML', initials: 'PU', reason: 'Not in Simple Icons and no brand kit published.' }),
  xmind: Object.freeze({ title: 'XMind', reason: 'Not in Simple Icons and no brand kit published.' }),
  freemind: Object.freeze({ title: 'FreeMind', reason: 'Not in Simple Icons and no brand kit published.' }),
})

// Every vendor id Slatebox names outside the gallery (where a gallery card's own id is used:
// enterprise/common/integration-logos.mjs), and the logo slug for it. Ids with no entry here and
// none in LOGOS fall to MONOGRAMS.
export const VENDOR_LOGOS = Object.freeze({
  google: 'googledrive', 'google-drive': 'googledrive', 'linear-recipes': 'linear', 'github-app': 'github', miroboard: 'miro',
  // Import a diagram (web/app/imports/api/common/diagram-formats.mjs IMPORT_TOOLS, by name)
  'draw.io': 'diagramsdotnet', lucidchart: 'lucid',
})

/** The served file for a logo slug (an SVG, or the PNG a vendor ships only as a PNG). */
export const logoSrc = (slug) => `${LOGO_PATH}${slug}.${LOGOS[slug]?.format || 'svg'}`

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k)
// "Strike Graph" → "SG", "Drata" → "D", "monday.com" → "M", "Microsoft 365" → "M"
export const initialsOf = (title) => {
  const words = String(title || '').split(/\s+/).filter(Boolean)
  const letters = words.length > 1 && /^[A-Za-z]/.test(words[1]) ? words[0][0] + words[1][0] : (words[0] || '?')[0]
  return letters.toUpperCase()
}

const keyOf = (id) => (typeof id === 'string' ? id.trim().toLowerCase() : '')

/** The logo for a vendor id or name ({ slug, src, title, ... }), or null (a wordmark-only mark has no tile). */
export function vendorLogo(id) {
  const key = keyOf(id)
  const slug = own(VENDOR_LOGOS, key) ? VENDOR_LOGOS[key] : own(LOGOS, key) ? key : null
  return slug && !LOGOS[slug].wordmark ? { slug, src: logoSrc(slug), ...LOGOS[slug] } : null
}

/** The monogram for a vendor id with no mark ({ id, title, initials }), or null. */
export function vendorMonogram(id) {
  const key = keyOf(id)
  if (!own(MONOGRAMS, key)) return null
  const m = MONOGRAMS[key]
  return { id: key, title: m.title, initials: m.initials || initialsOf(m.title) }
}

/** What to draw for a vendor: { kind: 'logo', ...logo } or { kind: 'monogram', ...monogram }, or null (not a vendor Slatebox knows). */
export function vendorMark(id) {
  const logo = vendorLogo(id)
  if (logo) return { kind: 'logo', ...logo }
  const monogram = vendorMonogram(id)
  return monogram ? { kind: 'monogram', ...monogram } : null
}
