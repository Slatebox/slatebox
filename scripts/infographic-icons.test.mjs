// Infographic icons (A3, owner AppB): about 60 pinned public-domain Noun Project line icons,
// written by scripts/infographic-icons.mjs (house rule: never hand-drawn), each with its credit and
// license, keyed by the `icon` value section data uses (schema.mjs: at most 40 characters).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ICONS, ICON_ALIASES, iconKey } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { PINNED } from './infographic-icons.mjs'

test('there are about 60 icons, exactly the pinned ones, in the pinned order', () => {
  const keys = Object.keys(ICONS)
  assert.ok(keys.length >= 60, `${keys.length} icons`)
  assert.deepEqual(keys, Object.keys(PINNED))
  for (const key of keys) {
    assert.match(key, /^[a-z][a-z0-9-]{0,39}$/)
    assert.equal(ICONS[key].iconId, PINNED[key], key)
  }
  assert.equal(new Set(Object.values(PINNED)).size, keys.length, 'no icon is pinned twice')
})

test('each icon is one checked outline with its Noun Project credit and a public-domain license', () => {
  for (const [key, icon] of Object.entries(ICONS)) {
    assert.ok(Object.isFrozen(icon), key)
    assert.match(icon.d, /^M[\d. MLHVCSQTAZmlhvcsqtaz-]+$/, `${key}: a path`)
    assert.ok(icon.d.length < 8000, `${key}: ${icon.d.length} characters`)
    assert.ok(['nonzero', 'evenodd'].includes(icon.fillRule), key)
    assert.ok(icon.aspect > 0.3 && icon.aspect < 4, `${key}: aspect ${icon.aspect}`)
    assert.equal(icon.license, 'public-domain', key)
    assert.match(icon.credit.text, /from Noun Project$/, key)
    assert.match(icon.credit.url, /^https:\/\/thenounproject\.com\//, key)
  }
})

test('the icons file is the script output (not edited by hand)', () => {
  const text = readFileSync(new URL('../web/app/imports/api/common/infographics/kit/icons.mjs', import.meta.url), 'utf8')
  assert.match(text, /Written by scripts\/infographic-icons\.mjs \(do not edit by hand\)/)
  assert.match(text, /public domain \(CC0\), from Noun Project/)
})

test('every alias names a real icon, and iconKey reads keys and aliases', () => {
  for (const [word, key] of Object.entries(ICON_ALIASES)) {
    assert.ok(Object.hasOwn(ICONS, key), `${word} → ${key}`)
    assert.ok(!Object.hasOwn(ICONS, word), `${word} is an alias, not also a key`)
  }
  assert.equal(iconKey('calendar'), 'calendar')
  assert.equal(iconKey(' Money '), 'dollar')
  assert.equal(iconKey('constructor'), null)
  assert.equal(iconKey('nothing-like-it'), null)
})

test('the icons cover what the bake-off infographics drew', () => {
  for (const key of ['house', 'calendar', 'clock', 'wallet', 'document', 'search', 'swap', 'pen', 'check', 'refresh', 'users', 'gift', 'code', 'server', 'presentation', 'key']) {
    assert.ok(Object.hasOwn(ICONS, key), key)
  }
})
