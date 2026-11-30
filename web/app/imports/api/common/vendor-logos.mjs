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
  // 2026-11-30: the diagram tools Import a diagram reads, and the marks slatebox.com shows
  diagramsdotnet: Object.freeze({ title: 'diagrams.net', hex: 'F08705' }),
  excalidraw: Object.freeze({ title: 'Excalidraw', hex: '6965DB' }),
  mermaid: Object.freeze({ title: 'Mermaid', hex: 'FF3670' }),
  figma: Object.freeze({ title: 'Figma', hex: 'F24E1E' }),
  jira: Object.freeze({ title: 'Jira', hex: '0052CC' }),
  confluence: Object.freeze({ title: 'Confluence', hex: '172B4D' }),
  // wordmark: the mark is the full name, unreadable in a square tile; the app shows the monogram,
  // slatebox.com shows the wordmark at its own width
  typeform: Object.freeze({ title: 'Typeform', hex: '262627', wordmark: true }),
  claude: Object.freeze({ title: 'Claude', hex: 'D97757' }),
  cursor: Object.freeze({ title: 'Cursor', hex: '000000' }),
  // From each vendor's own published brand kit (2026-11-30)
  attio: Object.freeze({ title: 'Attio', kit: 'https://attio.com/brand', file: 'attio-logo-pack.zip › svg/attio-logomark-dark.svg', guidelines: 'https://attio.com/brand' }),
  canva: Object.freeze({ title: 'Canva', kit: 'https://www.canva.dev/docs/apps/rest-apis/brand-guidelines/', file: 'Canva-logos.zip › svg/Canva Icon logo.svg', guidelines: 'https://www.canva.dev/docs/apps/rest-apis/brand-guidelines/' }),
  exa: Object.freeze({ title: 'Exa', kit: 'https://exa.ai/brand', file: 'Exa Brand Assets.zip › Logo/SVGs/Logomark/Exa Logomark Blue.svg', guidelines: 'https://exa.ai/brand' }),
  firecrawl: Object.freeze({ title: 'Firecrawl', kit: 'https://www.firecrawl.dev/press-brand', file: 'brand-assets.zip › firecrawl-logo.svg', guidelines: 'https://www.firecrawl.dev/press-brand' }),
  parallel: Object.freeze({ title: 'Parallel', kit: 'https://parallel.ai/brand', file: 'parallel-brand-kit.zip › 1. Logos/1.2. Symbol/SVG/1.2.1 Parallel Symbol 270.svg', guidelines: 'https://parallel.ai/brand' }),
  probo: Object.freeze({ title: 'Probo', kit: 'https://www.probo.com/brand', file: 'probo-logo-only.svg', guidelines: 'https://www.probo.com/brand' }),
})

// Vendors Slatebox names that get the monogram tile, and why there is no mark (checked 2026-11-30).
// The tile is Slatebox's own neutral design with the vendor's initials: it imitates no vendor's mark.
const NO_KIT = 'No public brand or press kit to take the mark from (checked 2026-11-30).'
const LICENSED = (who) => `${who} allows its logo only under a written trademark license, which Slatebox does not have.`
export const MONOGRAMS = Object.freeze({
  // Compliance tools (Integrations › Compliance tools, Send to a compliance tool)
  drata: Object.freeze({ title: 'Drata', reason: 'Not in Simple Icons; drata.com refuses automated visits, so its press kit could not be checked. The press kit is the source to add next.' }),
  sprinto: Object.freeze({ title: 'Sprinto', reason: 'Not in Simple Icons; sprinto.com refuses automated visits, so its press kit could not be checked. The press kit is the source to add next.' }),
  strikegraph: Object.freeze({ title: 'Strike Graph', reason: 'Not in Simple Icons; the logo download on strikegraph.com/press answers 404 (checked 2026-11-30).' }),
  oneleet: Object.freeze({ title: 'Oneleet', reason: `Not in Simple Icons. ${NO_KIT}` }),
  trustcloud: Object.freeze({ title: 'TrustCloud', reason: `Not in Simple Icons. ${NO_KIT}` }),
  compai: Object.freeze({ title: 'Comp AI', reason: `Not in Simple Icons. ${NO_KIT}` }),
  vanta: Object.freeze({ title: 'Vanta', reason: 'Vanta\'s brand book says its wordmark is its only logo, which cannot be read at tile size.' }),
  hyperproof: Object.freeze({ title: 'Hyperproof', reason: `Not in Simple Icons. ${NO_KIT}` }),
  onetrust: Object.freeze({ title: 'OneTrust', initials: 'OT', reason: `Not in Simple Icons. ${NO_KIT}` }),
  auditboard: Object.freeze({ title: 'AuditBoard', initials: 'AB', reason: `Not in Simple Icons. ${NO_KIT}` }),
  thoropass: Object.freeze({ title: 'Thoropass', reason: 'Not in Simple Icons; Thoropass sends its media kit only on request.' }),
  // Gallery cards and sign-in apps
  slack: Object.freeze({ title: 'Slack', reason: 'Slack\'s brand terms say not to use its logo without a written license, which Slatebox does not have.' }),
  microsoft: Object.freeze({ title: 'Microsoft', reason: LICENSED('Microsoft') }),
  microsoft365: Object.freeze({ title: 'Microsoft 365', reason: LICENSED('Microsoft') }),
  microsoftlearn: Object.freeze({ title: 'Microsoft Learn', reason: LICENSED('Microsoft') }),
  visio: Object.freeze({ title: 'Visio', reason: LICENSED('Microsoft') }),
  adobefirefly: Object.freeze({ title: 'Adobe Firefly', reason: 'Adobe allows its marks only with its written permission.' }),
  salesforce: Object.freeze({ title: 'Salesforce', reason: 'Not in Simple Icons; Salesforce\'s logo files sit behind a download portal that needs a browser and its own terms (brand.salesforce.com). The cloud symbol is the source to add next.' }),
  coda: Object.freeze({ title: 'Superhuman Docs', reason: 'Coda is Superhuman Docs now, and Superhuman publishes no mark yet.' }),
  deepwiki: Object.freeze({ title: 'DeepWiki', reason: 'No official mark or brand kit published.' }),
  context7: Object.freeze({ title: 'Context7', reason: 'No brand kit published (only an icon in its code repository).' }),
  jina: Object.freeze({ title: 'Jina', reason: 'Not in Simple Icons and no brand kit published.' }),
  granola: Object.freeze({ title: 'Granola', reason: 'No brand kit published.' }),
  monday: Object.freeze({ title: 'monday.com', reason: 'monday.com asks for its full wordmark, which does not fit a square tile.' }),
  lovable: Object.freeze({ title: 'Lovable', reason: 'No brand kit published.' }),
  whimsical: Object.freeze({ title: 'Whimsical', reason: 'No brand kit published.' }),
  pitch: Object.freeze({ title: 'Pitch', reason: 'No brand kit published.' }),
  pipedrive: Object.freeze({ title: 'Pipedrive', reason: 'Not in Simple Icons; Pipedrive\'s press page is gone (404, checked 2026-11-30).' }),
  apollo: Object.freeze({ title: 'Apollo.io', reason: 'No brand kit published.' }),
  bolt: Object.freeze({ title: 'Bolt', reason: 'Not in Simple Icons and no brand kit published.' }),
  typeform: Object.freeze({ title: 'Typeform', reason: 'Its mark is the full wordmark, which cannot be read in a square tile (slatebox.com shows it at its own width).' }),
  chatgpt: Object.freeze({ title: 'ChatGPT', initials: 'C', reason: 'Not in Simple Icons; OpenAI\'s brand rules were not checked for app use yet.' }),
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
  return slug && !LOGOS[slug].wordmark ? { slug, src: `${LOGO_PATH}${slug}.svg`, ...LOGOS[slug] } : null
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
