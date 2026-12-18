#!/usr/bin/env node
// The product marks a diagram opened from a link draws on a box that names the product ("Stripe", "Supabase"):
// web/app/imports/api/common/draw-link/marks.mjs, written from the marks the app already carries
// (web/app/public/integration-logos, sources and licenses in its ATTRIBUTION.md) and the architecture views'
// brand icons. One path each, unchanged, in the mark's own color. Only square, one-path marks: a wordmark or a mark in
// several colors is left out, and its box keeps its role's icon.
//   node scripts/draw-link-marks.mjs          writes the module
//   node scripts/draw-link-marks.mjs --check  exits 1 when it is stale
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LOGOS } from '../web/app/imports/api/common/vendor-logos.mjs'
import { BRAND_ICONS } from '../web/app/imports/api/common/architecture/brand-icons.mjs'

const OUT = fileURLToPath(new URL('../web/app/imports/api/common/draw-link/marks.mjs', import.meta.url))
const logo = (slug) => readFileSync(new URL(`../web/app/public/integration-logos/${slug}.svg`, import.meta.url), 'utf8')

// slug → the role its box is drawn as when the diagram gives it none (architecture/roles.mjs)
const CARRIED = {
  stripe: 'external', paypal: 'external', supabase: 'database', neon: 'database', vercel: 'frontend', netlify: 'frontend',
  cloudflare: 'cdn', github: 'external', gitlab: 'external', sentry: 'observability', datadog: 'observability', posthog: 'observability',
  pagerduty: 'observability', notion: 'external', linear: 'external', hubspot: 'external', airtable: 'external', figma: 'external',
  huggingface: 'external', n8n: 'worker',
}
const BRANDS = { mongodb: ['database', '47A248'], docker: ['container', '2496ED'], githubactions: ['worker', '2088FF'] }

export function marksSource() {
  const rows = []
  for (const [slug, role] of Object.entries(CARRIED)) {
    const svg = logo(slug)
    const paths = [...svg.matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)]
    if (paths.length !== 1 || !svg.includes('viewBox="0 0 24 24"') || LOGOS[slug]?.wordmark) throw new Error(`${slug} is not a one-path square mark`)
    rows.push([slug, { name: LOGOS[slug].title, color: `#${LOGOS[slug].hex.toLowerCase()}`, role, d: paths[0][1], aspect: 1 }])
  }
  for (const [slug, [role, hex]] of Object.entries(BRANDS)) {
    const icon = BRAND_ICONS[slug]
    rows.push([slug, { name: icon.name, color: `#${hex.toLowerCase()}`, role, d: icon.d, aspect: icon.aspect ?? 1 }])
  }
  return `// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// The marks are not ours: sources and licenses in public/integration-logos/ATTRIBUTION.md. Each is its owner's
// trademark, drawn only on a box that names that product.
//
// Written by scripts/draw-link-marks.mjs (do not edit by hand).

export const MARKS = Object.freeze({
${rows.map(([slug, mark]) => `  ${slug}: Object.freeze(${JSON.stringify(mark)}),`).join('\n')}
})
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = marksSource()
  if (!process.argv.includes('--check')) writeFileSync(OUT, text)
  else if (readFileSync(OUT, 'utf8') !== text) {
    console.error('draw-link/marks.mjs is stale: run node scripts/draw-link-marks.mjs')
    process.exit(1)
  }
}
