#!/usr/bin/env node
// Writes web/app/imports/api/common/infographics/kit/icons.mjs: the infographic icons (section data
// `icon` values), each a pinned public-domain (CC0) Noun Project line icon turned into one checked
// outline by the app's own converter (server/shapes/icon-search.mjs iconToShape). Run once when an
// icon changes; making an infographic never calls Noun Project. Only public-domain icons are
// accepted, so the outlines may live in this MIT repository, the self-host image and the demo.
// House rule: icons are never hand-drawn.
//
//   NOUN_SETTINGS=web/app/settings.prod.json node scripts/infographic-icons.mjs
//
// NOUN_SETTINGS names a Meteor settings file with nounProject.key and nounProject.secret (never
// printed or written anywhere). The picks are line icons of similar weight, chosen by eye in a
// tinted badge (2026-12-02); keep new ones in that style.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(root, 'web/app/imports/api/common/infographics/kit/icons.mjs')
// The app's own OAuth 1.0a client (a web/app dependency, as server/shapes/meteor.js signs with it).
const OAuth = createRequire(path.join(root, 'web/app/package.json'))('oauth')

// Icon key (what section data names) → Noun Project icon id.
export const PINNED = Object.freeze({
  users: '5681299', person: '7383750', handshake: '4240457', briefcase: '1812124', building: '754589', house: '42518',
  calendar: '5723277', clock: '7146152', presentation: '5742477', chat: '8139169', mail: '5772242', phone: '2626007',
  smartphone: '3542733', laptop: '7819395', wifi: '42501', 'bar-chart': '1823542', 'pie-chart': '5723293', 'trend-up': '4364824',
  dollar: '1801548', coins: '8488447', wallet: '2766389', 'piggy-bank': '5303682', cart: '7655529', tag: '1851811',
  target: '4586700', trophy: '1798111', star: '6188709', rocket: '4128674', lightbulb: '4376427', gear: '5916148',
  search: '5742447', document: '8187163', clipboard: '3542745', check: '3542731', close: '89080', warning: '514086',
  question: '4731852', refresh: '4100786', swap: '7603518', pen: '5773946', key: '6188724', lock: '5742457',
  shield: '4737377', code: '3381757', server: '4385943', cloud: '7819381', database: '8100703', gavel: '3186771',
  scale: '4226', flag: '754610', globe: '22724', 'map-pin': '478764', graduation: '216805', book: '5916185',
  flask: '36102', heart: '5336313', health: '4210798', pill: '2911734', leaf: '4256449', tree: '4256447',
  sun: '4671668', water: '89090', bolt: '89063', recycle: '2059946', car: '2279325', bus: '193081',
  plane: '8371915', bicycle: '10840', truck: '2279322', food: '7178351', coffee: '754600',
  gift: '6754074', grid: '1823550', sparkle: '7362735', megaphone: '4796010',
})

async function main() {
  const { iconToShape } = await import('../web/app/server/shapes/icon-search.mjs')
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
  const body = Object.entries(icons).map(([name, icon]) => `  ${/^[a-z]+$/.test(name) ? name : `'${name}'`}: Object.freeze(${JSON.stringify(icon)}),`).join('\n')
  fs.writeFileSync(OUT, `// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// The icons are public domain (CC0), from Noun Project; each keeps its credit all the same.
//
// Written by scripts/infographic-icons.mjs (do not edit by hand): the infographic icons, keyed by
// the \`icon\` value section data uses, each a pinned Noun Project line icon as one checked outline
// in a 100-unit box (aspect = width / height).

export const ICONS = Object.freeze({
${body}
})
`)
  console.log(`Wrote ${path.relative(root, OUT)}`)
}

// Run only as a script: the test imports PINNED.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
