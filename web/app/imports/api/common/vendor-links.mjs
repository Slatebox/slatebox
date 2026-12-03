// Links in Connect instructions: where at a vendor a person makes the key, token or address Slatebox
// asks for, and that vendor's own page about it. Each vendor's links are data beside its definition
// (a compliance connector's `links`, a gallery card's `keyLinks` / `accessLinks`, MODEL_KEY_LINKS
// below for model and service keys), rendered by one component (ui/components/VendorLinks.jsx) that
// opens each in a new tab with rel="noopener noreferrer".
//
// Every address here was read on the vendor's own site (2026-12-02). A deep link is used only where
// the vendor prints one; where the page sits on the customer's own host or region (OneTrust, Probo,
// n8n) or the vendor publishes no stable address, the vendor's app home or its docs page is linked
// instead and the step text says where to click.

/** One link: { label, href }. label says what the page is ("Make a key in Sprinto"), never the address. */
export const vendorLink = (label, href) => Object.freeze({ label, href })

const MAX_LABEL = 60

/** An https address with a host (no credentials, no other scheme), or false. */
export function isSafeVendorHref(href) {
  if (typeof href !== 'string' || href.length > 500) return false
  try {
    const url = new URL(href)
    return url.protocol === 'https:' && Boolean(url.hostname) && url.hostname.includes('.') && !url.username && !url.password
  } catch {
    return false
  }
}

/** The links safe to render: { label, href } with readable words and an https address, at most 4. */
export function safeVendorLinks(links) {
  if (!Array.isArray(links)) return []
  return links
    .filter((l) => l && typeof l.label === 'string' && l.label.trim() && l.label.length <= MAX_LABEL && !/^https?:/i.test(l.label) && isSafeVendorHref(l.href))
    .slice(0, 4)
    .map((l) => ({ label: l.label.trim(), href: l.href }))
}

/** How every vendor link opens: a new tab that cannot reach back into Slatebox or learn the page it came from. */
export const NEW_TAB = Object.freeze({ target: '_blank', rel: 'noopener noreferrer' })

// Model providers and services that ask for a key, by preset or provider id
// (server/ai-control/provider-presets.mjs PROVIDER_PRESETS, providers.mjs BUILTIN_PROVIDERS, the
// Profile › Models types and the own-keys families). No vendor, no links: other,
// openai-compatible and whisper-local are the person's own servers.
const OPENAI = Object.freeze([
  vendorLink('Make a key at OpenAI', 'https://platform.openai.com/api-keys'),
  vendorLink('OpenAI quickstart', 'https://developers.openai.com/api/docs/quickstart'),
])
const GEMINI = Object.freeze([
  vendorLink('Make a key in Google AI Studio', 'https://aistudio.google.com/apikey'),
  vendorLink('About Gemini API keys', 'https://aistudio.google.com/docs/api-key'),
])
const DEEPGRAM = Object.freeze([
  vendorLink('Deepgram console (Settings › API Keys)', 'https://console.deepgram.com'),
  vendorLink('About Deepgram keys', 'https://developers.deepgram.com/docs/create-additional-api-keys'),
])
export const MODEL_KEY_LINKS = Object.freeze({
  meta: Object.freeze([
    vendorLink('Meta developer dashboard (API keys)', 'https://dev.meta.ai/'),
    vendorLink('About Meta API keys', 'https://dev.meta.ai/docs/authentication'),
  ]),
  openai: OPENAI,
  'openai-realtime': OPENAI,
  'openai-transcribe': OPENAI,
  anthropic: Object.freeze([
    vendorLink('Make a key at Anthropic', 'https://platform.claude.com/settings/keys'),
    vendorLink('About Anthropic keys', 'https://platform.claude.com/docs/en/get-api-key'),
  ]),
  deepinfra: Object.freeze([
    vendorLink('Make a key at DeepInfra', 'https://deepinfra.com/dash/keys'),
    vendorLink('DeepInfra quickstart', 'https://docs.deepinfra.com/quickstart'),
  ]),
  gemini: GEMINI,
  'gemini-live': GEMINI,
  mistral: Object.freeze([
    vendorLink('Make a key at Mistral', 'https://console.mistral.ai/api-keys'),
    vendorLink('About Mistral keys', 'https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key'),
  ]),
  groq: Object.freeze([
    vendorLink('Make a key at Groq', 'https://console.groq.com/keys'),
    vendorLink('Groq quickstart', 'https://console.groq.com/docs/quickstart'),
  ]),
  together: Object.freeze([
    vendorLink('Make a key at Together AI', 'https://api.together.ai/settings/projects/~current/api-keys'),
    vendorLink('Together AI quickstart', 'https://docs.together.ai/docs/quickstart'),
  ]),
  fireworks: Object.freeze([
    vendorLink('Make a key at Fireworks AI', 'https://app.fireworks.ai/settings/users/api-keys'),
    vendorLink('Fireworks AI quickstart', 'https://docs.fireworks.ai/getting-started/quickstart'),
  ]),
  openrouter: Object.freeze([
    vendorLink('Make a key at OpenRouter', 'https://openrouter.ai/keys'),
    vendorLink('About OpenRouter keys', 'https://openrouter.ai/docs/api_reference/authentication'),
  ]),
  xai: Object.freeze([
    vendorLink('Make a key at xAI', 'https://console.x.ai/team/default/api-keys'),
    vendorLink('xAI quickstart', 'https://docs.grok.com/developers/quickstart'),
  ]),
  'deepgram-live': DEEPGRAM,
  deepgram: DEEPGRAM,
  stability: Object.freeze([
    vendorLink('Make a key at Stability AI', 'https://platform.stability.ai/dashboard/api-keys'),
    vendorLink('Stability AI getting started', 'https://docs.stability.ai/getting-started'),
  ]),
  // Google's Custom Search JSON API is closed to new customers (existing ones until 2027-01-01).
  'google-cse': Object.freeze([
    vendorLink('Make a search engine (the cx id)', 'https://programmablesearchengine.google.com/controlpanel/create'),
    vendorLink('About the Custom Search API', 'https://developers.google.com/custom-search/v1/introduction'),
  ]),
  nounproject: Object.freeze([
    vendorLink('Make a key at Noun Project', 'https://thenounproject.com/developers/apps/'),
    vendorLink('Noun Project API getting started', 'https://api.thenounproject.com/getting_started.html'),
  ]),
  // Calls (own keys): the key is under Developers in Daily's dashboard (admins only).
  daily: Object.freeze([
    vendorLink('Daily dashboard (Developers)', 'https://dashboard.daily.co/'),
    vendorLink('About Daily API keys', 'https://docs.daily.co/docs/rest-api/authentication'),
  ]),
})

/** The ids that ask for a key but have no vendor to link: the person's own server. */
export const NO_VENDOR_KEY_IDS = Object.freeze(['other', 'openai-compatible', 'whisper-local'])

/** The key links for a model provider or service id, or []. */
export const modelKeyLinks = (id) => MODEL_KEY_LINKS[id] || []
