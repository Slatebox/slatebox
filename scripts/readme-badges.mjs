#!/usr/bin/env node
// Refresh the README badge images in .github/badges/.
//
// The README shows these badges from the repository (relative paths), not from
// img.shields.io or api.scorecard.dev: GitHub fetches third-party README images through
// its camo proxy, which gives up after ~4 s, so slow or redirecting badge origins showed
// as broken images on github.com (2026-12-07). A repository file needs no proxy.
//
// The dynamic ones (stars, release, npm versions, commit activity, scorecard) are snapshots:
// run this to refresh them and commit what changed, through the normal ship.
//
//   node scripts/readme-badges.mjs                  fetch every badge, write the ones that changed
//   node scripts/readme-badges.mjs --release v2.3.4  the same, with the release badge showing that tag
//   node scripts/readme-badges.mjs --check          exit 1 if any badge file is missing
//
// An app release (scripts/release.mjs, the ship's --release step) runs it with --release <new tag> and puts what
// changed into the chore(release) commit. The release badge is then drawn for the new tag: the GitHub Release
// that the dynamic badge reads is only made after the tag is pushed, so it would still show the previous one
// (v2.17.4's commit carried "release: v2.17.3").

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = path.join(ROOT, '.github', 'badges')

export const BADGES = [
  // the star count is a snapshot too, refreshed with every app release (the README's "Star" call links the live page)
  { file: 'stars.svg', url: 'https://img.shields.io/github/stars/Slatebox/slatebox?label=stars&logo=github&color=2f5d50' },
  { file: 'license.svg', url: 'https://img.shields.io/badge/license-MIT-2f5d50' },
  { file: 'release.svg', url: 'https://img.shields.io/github/v/release/Slatebox/slatebox?label=release&color=2f5d50' },
  { file: 'npm-slatebox.svg', url: 'https://img.shields.io/npm/v/slatebox?label=npm%20slatebox&color=b5562a' },
  { file: 'npm-slatebox-mcp.svg', url: 'https://img.shields.io/npm/v/slatebox-mcp?label=npm%20slatebox-mcp&color=b5562a' },
  { file: 'docker.svg', url: 'https://img.shields.io/badge/docker-ghcr.io%2Fslatebox%2Fslatebox-2496ed?logo=docker&logoColor=white' },
  { file: 'mcp-registry.svg', url: 'https://img.shields.io/badge/MCP%20Registry-com.slatebox%2Fslatebox-2f5d50' },
  { file: 'commit-activity.svg', url: 'https://img.shields.io/github/commit-activity/m/Slatebox/slatebox?color=2f5d50' },
  { file: 'scorecard.svg', url: 'https://api.scorecard.dev/projects/github.com/Slatebox/slatebox/badge' },
]

// A tag shields can draw as a static badge (dashes and underscores doubled, the rest URL-encoded).
const RELEASE_TAG = /^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

/** The badges to fetch; with a release tag, the release badge is a static one showing that tag. */
export function badgesFor({ release } = {}) {
  if (release === undefined) return BADGES
  if (!RELEASE_TAG.test(release)) throw new Error(`--release needs an app tag like v2.3.4 (got "${release}")`)
  const text = encodeURIComponent(release.replace(/-/g, '--').replace(/_/g, '__'))
  return BADGES.map((b) => (b.file === 'release.svg' ? { ...b, url: `https://img.shields.io/badge/release-${text}-2f5d50` } : b))
}

async function fetchSvg(url) {
  let lastError
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) })
      const text = await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(text)) throw new Error('not an SVG')
      // shields answers an error badge ("invalid", "inaccessible", "repo not found") with 200
      if (/>(invalid|inaccessible|not found|rate limited|no releases)[^<]*</i.test(text)) throw new Error('error badge')
      if (/<script|\son\w+\s*=|javascript:/i.test(text)) throw new Error('active content in SVG')
      return text.endsWith('\n') ? text : text + '\n'
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
    }
  }
  throw new Error(`${url}: ${lastError.message}`)
}

async function main() {
  if (process.argv.includes('--check')) {
    const missing = BADGES.filter((b) => !existsSync(path.join(DIR, b.file)))
    for (const b of missing) console.error(`missing .github/badges/${b.file}`)
    process.exit(missing.length ? 1 : 0)
  }
  const at = process.argv.indexOf('--release')
  const badges = badgesFor({ release: at > 0 ? (process.argv[at + 1] ?? '') : undefined })
  mkdirSync(DIR, { recursive: true })
  let failed = 0
  for (const badge of badges) {
    const target = path.join(DIR, badge.file)
    try {
      const svg = await fetchSvg(badge.url)
      const before = existsSync(target) ? readFileSync(target, 'utf8') : null
      if (before === svg) { console.log(`same     ${badge.file}`); continue }
      writeFileSync(target, svg)
      console.log(`${before === null ? 'added  ' : 'updated'}  ${badge.file}`)
    } catch (error) {
      failed++
      console.error(`FAILED   ${badge.file}: ${error.message} (kept the old file)`)
    }
  }
  process.exit(failed ? 1 : 0)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
