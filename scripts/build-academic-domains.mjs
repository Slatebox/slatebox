#!/usr/bin/env node
// Builds the two data files the educator check reads (web/app/server/education/domains.mjs):
//
//   web/app/server/education/data/academic-domains.json
//     JetBrains swot (MIT, https://github.com/JetBrains/swot) at the pinned commit below: every
//     domain swot lists (lib/domains/<tld>/.../<name>.txt), its academic suffixes (tlds.txt), and its
//     stoplist and abused list (never academic here). The commit is recorded in the file.
//   web/app/server/education/data/k12-districts.json
//     The website hosts of US public school districts, from the NCES Common Core of Data local
//     education agency directory (public domain, US government work). A host shared by more than one
//     district is dropped, and so is any host on a hosted site builder (sites.google.com, Edlio,
//     Finalsite, Schoolwires and the like), a government host, or a public mail provider: an address
//     there says nothing about a school.
//
// Run: node scripts/build-academic-domains.mjs
//      node scripts/build-academic-domains.mjs --swot <unpacked swot dir> --ccd <the CCD LEA csv>
// Without the two options it downloads both (the pinned swot commit, and the CCD file named below).
// Writes nothing else. THIRD_PARTY.md names both sources.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { HOSTED_SITE_BUILDERS, PUBLIC_MAIL_PROVIDERS, endsWithAny } from '../web/app/server/education/domains.mjs'

export const SWOT_REPO = 'https://github.com/JetBrains/swot'
export const SWOT_COMMIT = 'f61c599718b12ab746fb56b5cbce955273d4171a'
export const CCD_FILE = 'ccd_lea_029_2324_w_1a_073124'
export const CCD_URL = `https://nces.ed.gov/ccd/Data/zip/${CCD_FILE}.zip`

const out = new URL('../web/app/server/education/data/', import.meta.url)
const arg = (name) => {
  const at = process.argv.indexOf(name)
  return at > 0 ? process.argv[at + 1] : null
}

const lines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/).map((line) => line.trim().toLowerCase()).filter((line) => line && !line.startsWith('#')) : [])

function fetchSwot() {
  const dir = mkdtempSync(join(tmpdir(), 'swot-'))
  execFileSync('sh', ['-c', `curl -sSL --max-time 300 "https://codeload.github.com/JetBrains/swot/tar.gz/${SWOT_COMMIT}" | tar xz -C "${dir}"`])
  return join(dir, `swot-${SWOT_COMMIT}`)
}

function fetchCcd() {
  const dir = mkdtempSync(join(tmpdir(), 'ccd-'))
  execFileSync('sh', ['-c', `curl -sSL --max-time 300 -o "${dir}/lea.zip" "${CCD_URL}" && unzip -q -o "${dir}/lea.zip" "${CCD_FILE}.csv" -d "${dir}"`])
  return join(dir, `${CCD_FILE}.csv`)
}

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/
const hostOk = (host) => host.split('.').length >= 2 && host.split('.').every((label) => LABEL.test(label))

/** swot's domains: lib/domains/uk/ac/ox.txt is ox.ac.uk. */
export function swotDomains(root) {
  const base = join(root, 'lib', 'domains')
  const found = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (name.endsWith('.txt') && dir !== base) {
        const parts = relative(base, path).slice(0, -4).split(sep).map((part) => part.toLowerCase())
        const host = parts.reverse().join('.')
        if (hostOk(host)) found.push(host)
      }
    }
  }
  walk(base)
  return found
}

/** One CSV line into fields (quoted fields may hold commas and doubled quotes). */
export function csvFields(line) {
  const fields = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i += 1 } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { fields.push(field); field = '' } else field += c
  }
  fields.push(field)
  return fields
}

/** A district website as its host: lowercase, no scheme, path, port or leading www. Null when it is no host. */
export function websiteHost(website) {
  const text = String(website || '').trim().toLowerCase()
  if (!text) return null
  let host
  try {
    host = new URL(/^[a-z]+:\/\//.test(text) ? text : `http://${text}`).hostname
  } catch {
    return null
  }
  host = host.replace(/^www\d?\./, '').replace(/\.$/, '')
  return hostOk(host) ? host : null
}

/** The district hosts kept: one district each, not a site builder, a government host or a mail provider. */
export function districtHosts(csvText) {
  const rows = csvText.split(/\r?\n/)
  const header = csvFields(rows[0])
  const website = header.indexOf('WEBSITE')
  const leaid = header.indexOf('LEAID')
  const status = header.indexOf('SY_STATUS')
  if (website < 0 || leaid < 0) throw new Error('The CCD file has no WEBSITE or LEAID column.')
  const owners = new Map()
  for (const row of rows.slice(1)) {
    if (!row) continue
    const fields = csvFields(row)
    // 2 (closed) and 6 (inactive) districts are left out
    if (status >= 0 && ['2', '6'].includes(fields[status])) continue
    const host = websiteHost(fields[website])
    if (!host) continue
    if (!owners.has(host)) owners.set(host, new Set())
    owners.get(host).add(fields[leaid])
  }
  return [...owners]
    .filter(([host, ids]) => ids.size === 1
      && !endsWithAny(host, HOSTED_SITE_BUILDERS)
      && !endsWithAny(host, PUBLIC_MAIL_PROVIDERS)
      && !/\.(gov|mil)$/.test(host)
      && !/\.(gov|state)\.[a-z]{2}\.us$/.test(host))
    .map(([host]) => host)
    .sort()
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const swotRoot = arg('--swot') || fetchSwot()
  const ccdCsv = arg('--ccd') || fetchCcd()
  const domainsDir = join(swotRoot, 'lib', 'domains')
  const stoplist = [...new Set([...lines(join(domainsDir, 'stoplist.txt')), ...lines(join(domainsDir, 'abused.txt'))])].sort()
  const stop = new Set(stoplist)
  const suffixes = lines(join(domainsDir, 'tlds.txt')).sort()
  const domains = [...new Set(swotDomains(swotRoot))].filter((host) => !stop.has(host) && !endsWithAny(host, PUBLIC_MAIL_PROVIDERS)).sort()
  writeFileSync(new URL('academic-domains.json', out), `${JSON.stringify({
    source: { name: 'JetBrains swot', repo: SWOT_REPO, commit: SWOT_COMMIT, license: 'MIT' },
    suffixes,
    stoplist,
    domains,
  })}\n`)
  const hosts = districtHosts(readFileSync(ccdCsv, 'utf8'))
  writeFileSync(new URL('k12-districts.json', out), `${JSON.stringify({
    source: { name: 'NCES Common Core of Data, local education agency directory', file: CCD_FILE, url: CCD_URL, license: 'Public domain (US government work)' },
    hosts,
  })}\n`)
  console.log(`academic-domains.json: ${domains.length} domains, ${suffixes.length} suffixes, ${stoplist.length} stopped; k12-districts.json: ${hosts.length} hosts`)
}
