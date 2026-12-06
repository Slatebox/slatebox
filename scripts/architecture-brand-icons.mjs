#!/usr/bin/env node
// The brand icons the architecture views draw for a few products by name (MongoDB, Docker, GitHub
// Actions, Keycloak, Caddy: owner 2026-12-05, "use icons for MongoDB, Docker, GitHub Actions, Keycloak
// and Caddy, licensed sources only"), written to web/app/imports/api/common/architecture/brand-icons.mjs.
// Source: Simple Icons (https://simpleicons.org, CC0 1.0), the npm package simple-icons, pinned below.
// Each icon is its one path, scaled from Simple Icons' 24-unit box to the 100-unit box the role icons use
// (role-icons.mjs), with its credit, its source and, where Simple Icons lists one, the brand's own terms.
//
//   npm pack simple-icons@16.39.0 && tar -xzf simple-icons-16.39.0.tgz
//   node scripts/architecture-brand-icons.mjs <the unpacked package folder>
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SIMPLE_ICONS_VERSION = '16.39.0'
export const BRANDS = Object.freeze(['mongodb', 'docker', 'githubactions', 'keycloak', 'caddy'])
// Only icons Simple Icons gives under CC0: an icon its data marks with a license of its own (Keycloak's:
// "custom", the Linux Foundation's trademark terms, from a repository with no license) is not written,
// and that product keeps its role's public domain icon (review 2026-12-05).
export const cc0 = (info) => !info?.license

/** A path's numbers scaled by k (an arc's radii and end point; never its rotation or flags). */
export function scalePath(d, k) {
  const out = []
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/g
  const tokens = []
  let m
  while ((m = re.exec(d))) tokens.push(m[1] ? { cmd: m[1] } : { num: m[2] })
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
  const round = (n) => String(Math.round(n * 10) / 10)
  let cmd = null
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    if (t.cmd) {
      cmd = t.cmd
      out.push(cmd)
      i += 1
      continue
    }
    const n = ARGS[cmd.toLowerCase()]
    if (cmd.toLowerCase() !== 'a') {
      for (let j = 0; j < n && i < tokens.length && !tokens[i].cmd; j += 1, i += 1) out.push(round(Number(tokens[i].num) * k))
      continue
    }
    // an arc: rx ry rotation large-arc sweep x y; the two flags may be written together ("01")
    const nums = []
    while (nums.length < 7 && i < tokens.length && !tokens[i].cmd) {
      if (nums.length === 3 || nums.length === 4) {
        const raw = tokens[i].num
        if (/^[01]{2,}/.test(raw) && nums.length === 3) {
          nums.push(raw[0], raw[1])
          const rest = raw.slice(2)
          if (rest) tokens[i] = { num: rest }
          else i += 1
          continue
        }
        if (/^[01]./.test(raw) && raw[1] !== '.') {
          nums.push(raw[0])
          tokens[i] = { num: raw.slice(1) }
          continue
        }
      }
      nums.push(tokens[i].num)
      i += 1
    }
    const [rx, ry, rot, large, sweep, x, y] = nums
    out.push(round(Number(rx) * k), round(Number(ry) * k), rot, large, sweep, round(Number(x) * k), round(Number(y) * k))
  }
  return out.join(' ').replace(/ ?([MmLlHhVvCcSsQqTtAaZz]) ?/g, '$1').replace(/ -/g, '-')
}

function main(dir) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'simple-icons.json'), 'utf8'))
  const list = Array.isArray(data) ? data : data.icons
  const rows = []
  for (const slug of BRANDS) {
    const svg = fs.readFileSync(path.join(dir, 'icons', `${slug}.svg`), 'utf8')
    const d = svg.match(/<path d="([^"]+)"/)[1]
    const info = list.find((x) => (x.slug || x.title.toLowerCase().replace(/[^a-z0-9]/g, '')) === slug)
    if (!cc0(info)) {
      console.log(`skipped ${slug}: Simple Icons lists its own license (${info.license.type}${info.license.url ? `, ${info.license.url}` : ''}), not CC0`)
      continue
    }
    const terms = info.guidelines || null
    rows.push(`  ${slug}: Object.freeze(${JSON.stringify({ name: info.title, d: scalePath(d, 100 / 24), fillRule: 'nonzero', aspect: 1, hex: `#${info.hex}`, credit: { text: `${info.title} icon from Simple Icons (CC0 1.0)`, url: `https://simpleicons.org/?q=${slug}` }, source: info.source, ...(terms && { terms }), license: 'CC0-1.0' })}),`)
  }
  const out = `// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// The icons are from Simple Icons ${SIMPLE_ICONS_VERSION} (https://simpleicons.org), CC0 1.0; each keeps its credit,
// and each product's name and logo remain its owner's trademark (used here only to name the product).
//
// Written by scripts/architecture-brand-icons.mjs (do not edit by hand): the products the architecture
// views draw by their own icon (element-look.mjs brandOf), each one path in a 100-unit box.

export const BRAND_ICONS = Object.freeze({
${rows.join('\n')}
})
`
  fs.writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/app/imports/api/common/architecture/brand-icons.mjs'), out)
  console.log(`wrote ${rows.length} brand icons`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2])
