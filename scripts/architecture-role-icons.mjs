#!/usr/bin/env node
// Writes web/app/imports/api/common/architecture/role-icons.mjs: the architecture roles' icons, each
// a pinned public-domain (CC0) Noun Project icon turned into one checked outline by the app's own
// converter (server/shapes/icon-search.mjs iconToShape). Run once when an icon changes; runs of the
// recipes never call Noun Project. Only public-domain icons are accepted, so the outlines may live in
// this MIT repository, the self-host image and the slatebox.com demo.
//
//   NOUN_SETTINGS=web/app/settings.prod.json node scripts/architecture-role-icons.mjs
//
// NOUN_SETTINGS names a Meteor settings file with nounProject.key and nounProject.secret (never
// printed or written anywhere).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { iconToShape } from '../web/app/server/shapes/icon-search.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'web/app/imports/api/common/architecture/role-icons.mjs')
// The app's own OAuth 1.0a client (a web/app dependency, as server/shapes/meteor.js signs with it).
const OAuth = createRequire(path.join(root, 'web/app/package.json'))('oauth')

// One icon per role look (roles.mjs ROLE_LOOKS[role].icon), chosen by eye from public-domain results.
export const PINNED = Object.freeze({
  users: '61732', browser: '6188722', smartphone: '4735166', globe: '466227', gateway: '888721', padlock: '2976631',
  server: '8391920', gear: '9427', clock: '8131588', bolt: '470571', container: '2804259', inbox: '6861920',
  broadcast: '4376405', database: '6001', speed: '8337835', search: '43719', bucket: '2009206', cloud: '6406473',
  pulse: '1893818', code: '4743032', folder: '8139231', package: '6883494',
  // a library's parts (2026-12-02): renderer, data model, layout, plugin API, export, interaction, shapes
  brush: '7199929', hierarchy: '54983', grid: '7231', puzzle: '6447172', export: '4100831', pointer: '16926', polygon: '17101',
})

async function main() {
  const file = process.env.NOUN_SETTINGS
  if (!file) throw new Error('Set NOUN_SETTINGS to a settings file with nounProject.key and secret.')
  const { key, secret, apiOrigin } = JSON.parse(fs.readFileSync(file, 'utf8')).nounProject || {}
  if (!key || !secret) throw new Error('That settings file has no nounProject key and secret.')
  const origin = apiOrigin || 'https://api.thenounproject.com'
  const oauth = new OAuth.OAuth(origin, origin, key, secret, '1.0', null, 'HMAC-SHA1')
  const get = (url) => new Promise((resolve, reject) => oauth.get(url, null, null, (error, data) => (error ? reject(new Error(`Noun Project answered ${error.statusCode}`)) : resolve(JSON.parse(data)))))
  const icons = {}
  for (const [name, id] of Object.entries(PINNED)) {
    const { icon } = await get(`${origin}/v2/icon/${id}`)
    if (icon?.license_description !== 'public-domain') throw new Error(`Icon ${id} (${name}) is not public domain.`)
    if (!/^https:\/\/static\.thenounproject\.com\//.test(icon.icon_url || '')) throw new Error(`Icon ${id} has no SVG address.`)
    const response = await fetch(icon.icon_url, { redirect: 'error' })
    if (!response.ok) throw new Error(`Icon ${id}: ${response.status}`)
    const shape = iconToShape(icon, await response.text())
    if (!shape) throw new Error(`Icon ${id} (${name}) is not one outline.`)
    icons[name] = { iconId: shape.iconId, name: shape.name, d: shape.d, fillRule: shape.fillRule, aspect: shape.aspect, credit: shape.credit, license: 'public-domain' }
    console.log(`${name}: ${shape.credit.text} (${shape.d.length} characters)`)
  }
  const body = Object.entries(icons).map(([name, icon]) => `  ${name}: Object.freeze(${JSON.stringify(icon)}),`).join('\n')
  fs.writeFileSync(OUT, `// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// The icons are public domain (CC0), from Noun Project; each keeps its credit all the same.
//
// Written by scripts/architecture-role-icons.mjs (do not edit by hand): the architecture roles'
// icons (roles.mjs), each a pinned Noun Project icon as one checked outline in a 100-unit box.

export const ROLE_ICONS = Object.freeze({
${body}
})
`)
  console.log(`Wrote ${path.relative(root, OUT)}`)
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
