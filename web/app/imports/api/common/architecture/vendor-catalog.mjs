// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Outside systems a repository talks to, known by the names a scan already keeps: an SDK package it
// depends on or imports (stripe, openai, @daily-co/daily-js), the stem of an environment key it reads
// (STRIPE_SECRET_KEY: stripe; only the key's name is ever kept, never its value), or a host it calls
// (api.stripe.com). Each vendor has a category (the System context slate groups model providers and
// work tools) and how it is drawn: its logo where Slatebox carries one (vendor-logos.mjs LOGOS), its
// cloud icon pack (vendor-icons: "<pack>/<key>"), else a role icon (roles.mjs). Plain data.

/**
 * id: the vendor's slug (the vendor-logos.mjs slug where it has one). category: payments | model |
 * video | messaging | email | source | work | monitoring | analytics | cloud | data | auth | search |
 * automation. pkgs: package names (exact, or a prefix ending in "/"). env: key stems (the key starts
 * with one, then "_" or the end). hosts: host suffixes. logo: a vendor-logos slug. pack: a vendor-icons
 * id. role: the roles.mjs role it is drawn as.
 */
export const VENDORS = Object.freeze([
  { id: 'stripe', name: 'Stripe', category: 'payments', pkgs: ['stripe', '@stripe/'], env: ['STRIPE'], hosts: ['stripe.com'], logo: 'stripe' },
  { id: 'paypal', name: 'PayPal', category: 'payments', pkgs: ['@paypal/'], env: ['PAYPAL'], hosts: ['paypal.com'], logo: 'paypal' },
  { id: 'openai', name: 'OpenAI', category: 'model', pkgs: ['openai', '@ai-sdk/openai'], env: ['OPENAI'], hosts: ['api.openai.com'] },
  { id: 'anthropic', name: 'Anthropic', category: 'model', pkgs: ['@anthropic-ai/', '@ai-sdk/anthropic'], env: ['ANTHROPIC'], hosts: ['api.anthropic.com'] },
  { id: 'meta', name: 'Meta models', category: 'model', pkgs: ['llama-api-client'], env: ['LLAMA', 'META_AI', 'META_LLAMA'], hosts: ['api.llama.com'] },
  { id: 'google-ai', name: 'Google Gemini', category: 'model', pkgs: ['@google/genai', '@google/generative-ai', '@ai-sdk/google'], env: ['GEMINI', 'GOOGLE_AI', 'GOOGLE_GENERATIVE_AI'], hosts: ['generativelanguage.googleapis.com'] },
  { id: 'mistral', name: 'Mistral', category: 'model', pkgs: ['@mistralai/'], env: ['MISTRAL'], hosts: ['api.mistral.ai'] },
  { id: 'cohere', name: 'Cohere', category: 'model', pkgs: ['cohere-ai', 'cohere-js'], env: ['COHERE'], hosts: ['api.cohere.com', 'api.cohere.ai'] },
  { id: 'groq', name: 'Groq', category: 'model', pkgs: ['groq-sdk'], env: ['GROQ'], hosts: ['api.groq.com'] },
  { id: 'openrouter', name: 'OpenRouter', category: 'model', pkgs: ['@openrouter/'], env: ['OPENROUTER'], hosts: ['openrouter.ai'] },
  { id: 'huggingface', name: 'Hugging Face', category: 'model', pkgs: ['@huggingface/'], env: ['HUGGINGFACE', 'HF'], hosts: ['huggingface.co'], logo: 'huggingface' },
  { id: 'elevenlabs', name: 'ElevenLabs', category: 'model', pkgs: ['elevenlabs', '@elevenlabs/'], env: ['ELEVENLABS'], hosts: ['api.elevenlabs.io'] },
  { id: 'daily', name: 'Daily.co', category: 'video', pkgs: ['@daily-co/'], env: ['DAILY'], hosts: ['daily.co'] },
  { id: 'zoom', name: 'Zoom', category: 'video', pkgs: ['@zoom/', '@zoomus/'], env: ['ZOOM'], hosts: ['zoom.us'], logo: 'zoom' },
  { id: 'twilio', name: 'Twilio', category: 'messaging', pkgs: ['twilio'], env: ['TWILIO'], hosts: ['twilio.com'] },
  { id: 'slack', name: 'Slack', category: 'work', pkgs: ['@slack/'], env: ['SLACK'], hosts: ['slack.com'] },
  { id: 'github', name: 'GitHub', category: 'source', pkgs: ['@octokit/', 'octokit'], env: ['GITHUB'], hosts: ['api.github.com', 'github.com'], logo: 'github' },
  { id: 'gitlab', name: 'GitLab', category: 'source', pkgs: ['@gitbeaker/'], env: ['GITLAB'], hosts: ['gitlab.com'], logo: 'gitlab' },
  { id: 'linear', name: 'Linear', category: 'work', pkgs: ['@linear/'], env: ['LINEAR'], hosts: ['api.linear.app', 'linear.app'], logo: 'linear' },
  { id: 'notion', name: 'Notion', category: 'work', pkgs: ['@notionhq/'], env: ['NOTION'], hosts: ['api.notion.com'], logo: 'notion' },
  { id: 'miro', name: 'Miro', category: 'work', pkgs: ['@mirohq/'], env: ['MIRO'], hosts: ['api.miro.com'], logo: 'miro' },
  { id: 'asana', name: 'Asana', category: 'work', pkgs: ['asana'], env: ['ASANA'], hosts: ['app.asana.com'], logo: 'asana' },
  { id: 'airtable', name: 'Airtable', category: 'work', pkgs: ['airtable'], env: ['AIRTABLE'], hosts: ['api.airtable.com'], logo: 'airtable' },
  { id: 'hubspot', name: 'HubSpot', category: 'work', pkgs: ['@hubspot/'], env: ['HUBSPOT'], hosts: ['api.hubapi.com'], logo: 'hubspot' },
  { id: 'google', name: 'Google Workspace', category: 'work', pkgs: ['googleapis', 'google-auth-library', '@googleapis/'], env: ['GOOGLE'], hosts: ['googleapis.com', 'accounts.google.com'], logo: 'googledrive' },
  { id: 'microsoft', name: 'Microsoft 365', category: 'work', pkgs: ['@microsoft/microsoft-graph-client', '@azure/msal-node'], env: ['MICROSOFT', 'MS_GRAPH'], hosts: ['graph.microsoft.com', 'login.microsoftonline.com'] },
  { id: 'vanta', name: 'Vanta', category: 'work', pkgs: [], env: ['VANTA'], hosts: ['api.vanta.com'] },
  { id: 'figma', name: 'Figma', category: 'work', pkgs: [], env: ['FIGMA'], hosts: ['api.figma.com'], logo: 'figma' },
  { id: 'nounproject', name: 'Noun Project', category: 'work', pkgs: [], env: ['NOUN_PROJECT', 'NOUNPROJECT'], hosts: ['api.thenounproject.com'] },
  { id: 'sendgrid', name: 'SendGrid', category: 'email', pkgs: ['@sendgrid/'], env: ['SENDGRID'], hosts: ['api.sendgrid.com'] },
  { id: 'mailgun', name: 'Mailgun', category: 'email', pkgs: ['mailgun.js', 'mailgun-js'], env: ['MAILGUN'], hosts: ['api.mailgun.net'] },
  { id: 'postmark', name: 'Postmark', category: 'email', pkgs: ['postmark'], env: ['POSTMARK'], hosts: ['api.postmarkapp.com'] },
  { id: 'resend', name: 'Resend', category: 'email', pkgs: ['resend'], env: ['RESEND'], hosts: ['api.resend.com'] },
  { id: 'sentry', name: 'Sentry', category: 'monitoring', pkgs: ['@sentry/'], env: ['SENTRY'], hosts: ['sentry.io'], logo: 'sentry' },
  { id: 'datadog', name: 'Datadog', category: 'monitoring', pkgs: ['dd-trace', '@datadog/'], env: ['DATADOG', 'DD'], hosts: ['datadoghq.com'], logo: 'datadog' },
  { id: 'pagerduty', name: 'PagerDuty', category: 'monitoring', pkgs: ['@pagerduty/'], env: ['PAGERDUTY'], hosts: ['api.pagerduty.com'], logo: 'pagerduty' },
  { id: 'posthog', name: 'PostHog', category: 'analytics', pkgs: ['posthog-js', 'posthog-node'], env: ['POSTHOG'], hosts: ['posthog.com'], logo: 'posthog' },
  { id: 'cloudflare', name: 'Cloudflare', category: 'cloud', pkgs: ['cloudflare', '@cloudflare/'], env: ['CLOUDFLARE', 'CF'], hosts: ['api.cloudflare.com'], logo: 'cloudflare' },
  { id: 'aws', name: 'AWS', category: 'cloud', pkgs: ['aws-sdk', '@aws-sdk/'], env: ['AWS'], hosts: ['amazonaws.com'], pack: 'aws-icons/simple-storage-service' },
  { id: 'azure', name: 'Microsoft Azure', category: 'cloud', pkgs: ['@azure/storage-blob', '@azure/identity'], env: ['AZURE'], hosts: ['azure.com', 'windows.net'], pack: 'azure-icons/storage-accounts' },
  { id: 'gcp', name: 'Google Cloud', category: 'cloud', pkgs: ['@google-cloud/'], env: ['GCP', 'GCLOUD', 'GOOGLE_CLOUD'], hosts: ['storage.googleapis.com'], pack: 'gcp-icons/cloud-storage' },
  { id: 'supabase', name: 'Supabase', category: 'data', pkgs: ['@supabase/'], env: ['SUPABASE'], hosts: ['supabase.co'], logo: 'supabase' },
  { id: 'neon', name: 'Neon', category: 'data', pkgs: ['@neondatabase/'], env: ['NEON'], hosts: ['neon.tech'], logo: 'neon' },
  { id: 'algolia', name: 'Algolia', category: 'search', pkgs: ['algoliasearch'], env: ['ALGOLIA'], hosts: ['algolia.net'] },
  { id: 'auth0', name: 'Auth0', category: 'auth', pkgs: ['auth0', '@auth0/'], env: ['AUTH0'], hosts: ['auth0.com'] },
  { id: 'zapier', name: 'Zapier', category: 'automation', pkgs: ['zapier-platform-core'], env: ['ZAPIER'], hosts: ['hooks.zapier.com'], logo: 'zapier' },
  { id: 'n8n', name: 'n8n', category: 'automation', pkgs: ['n8n-workflow', 'n8n-core'], env: ['N8N'], hosts: ['n8n.io'], logo: 'n8n' },
])

/** How each category is named where several vendors are drawn as one box (System context). */
export const VENDOR_CATEGORIES = Object.freeze({
  payments: { name: 'Payments', role: 'external', icon: 'cloud' },
  model: { name: 'Model providers', role: 'external', icon: 'cloud' },
  video: { name: 'Video calls', role: 'external', icon: 'cloud' },
  messaging: { name: 'Messaging', role: 'external', icon: 'cloud' },
  work: { name: 'Work tools', role: 'external', icon: 'cloud' },
  source: { name: 'Code hosting', role: 'external', icon: 'cloud' },
  email: { name: 'Email delivery', role: 'external', icon: 'cloud' },
  monitoring: { name: 'Monitoring', role: 'observability', icon: 'pulse' },
  analytics: { name: 'Product analytics', role: 'observability', icon: 'pulse' },
  cloud: { name: 'Cloud services', role: 'external', icon: 'cloud' },
  data: { name: 'Hosted databases', role: 'database', icon: 'database' },
  auth: { name: 'Sign-in provider', role: 'auth', icon: 'padlock' },
  search: { name: 'Search service', role: 'search', icon: 'search' },
  automation: { name: 'Automation tools', role: 'external', icon: 'cloud' },
})

const BY_ID = new Map(VENDORS.map((v) => [v.id, v]))
export const vendorById = (id) => BY_ID.get(id) ?? null

const pkgMatches = (pattern, pkg) => (pattern.endsWith('/') ? pkg.startsWith(pattern) : pkg === pattern || pkg.startsWith(`${pattern}/`))
// The longest stem wins: GOOGLE_CLOUD_PROJECT is Google Cloud, GOOGLE_CLIENT_ID Google Workspace.
const envMatches = (stem, key) => key === stem || key.startsWith(`${stem}_`)

/**
 * The vendor a name points at, or null: one of { pkg } (an import or dependency), { env } (an
 * environment key's name), { host } (a host name).
 */
export function vendorFor({ pkg, env, host } = {}) {
  let best = null
  let score = 0
  for (const v of VENDORS) {
    if (pkg) for (const p of v.pkgs) if (pkgMatches(p, pkg) && p.length > score) [best, score] = [v, p.length]
    if (env) for (const s of v.env) if (envMatches(s, `${env}`.toUpperCase()) && s.length > score) [best, score] = [v, s.length]
    if (host) for (const h of v.hosts) if ((host === h || `${host}`.endsWith(`.${h}`)) && h.length > score) [best, score] = [v, h.length]
  }
  return best
}

/** How a vendor is drawn: { logo } (a vendor-logos slug), { pack } (a vendor-icons id), or { icon } (a role icon key). */
export function vendorDrawing(v) {
  if (!v) return { icon: 'cloud' }
  if (v.logo) return { logo: v.logo }
  if (v.pack) return { pack: v.pack }
  return { icon: VENDOR_CATEGORIES[v.category]?.icon || 'cloud' }
}
