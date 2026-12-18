// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Well-known public repositories whose maps Slatebox Cloud makes ahead of time, one at a time and only while nobody
// waits (core.mjs, prepare), so most of the maps people ask for need nothing from GitHub. Only names: no repository is
// drawn in any other way for being here. settings.repoMap.prepare: false for none, true where you host Slatebox
// yourself, or a list of your own.
export const WELL_KNOWN = Object.freeze([
  'slatebox/slatebox', 'GoogleCloudPlatform/microservices-demo', 'excalidraw/excalidraw', 'redis/redis', 'django/django', 'dotnet/eShop', 'grafana/grafana',
  'facebook/react', 'vercel/next.js', 'vuejs/core', 'sveltejs/svelte', 'vitejs/vite', 'expressjs/express', 'fastify/fastify', 'nestjs/nest', 'microsoft/vscode', 'n8n-io/n8n', 'supabase/supabase',
  'fastapi/fastapi', 'pallets/flask', 'langchain-ai/langchain', 'huggingface/transformers', 'karpathy/nanoGPT', 'home-assistant/core', 'astral-sh/uv', 'astral-sh/ruff',
  'kubernetes/kubernetes', 'hashicorp/terraform', 'ollama/ollama', 'pocketbase/pocketbase', 'prometheus/prometheus', 'gin-gonic/gin', 'caddyserver/caddy', 'torvalds/linux',
  'tokio-rs/tokio', 'rust-lang/cargo', 'rails/rails', 'mastodon/mastodon', 'laravel/framework', 'spring-projects/spring-petclinic', 'apache/kafka', 'plausible/analytics',
])
/** The list in force. cloud: Slatebox Cloud, where it is on unless turned off. */
export function preparedOf(settings, { cloud = false } = {}) {
  const own = settings?.repoMap?.prepare
  if (Array.isArray(own)) return own.filter((r) => typeof r === 'string').slice(0, 500)
  return own === true || (own === undefined && cloud) ? WELL_KNOWN : []
}
