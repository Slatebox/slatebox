// The illustration kit (A3, owner AppB): 13 hero scenes and 30 spot items, each artwork markup the
// engine's sanitizer takes as written (engine contract §4.2: ARTWORK_ELEMENTS only, no style or
// class, no event attributes, references only #id and url(#id), no text, within ARTWORK_LIMITS),
// painted through kit tokens a theme fills. The visual bar (the bake-off recipe) was render-checked
// by eye in all four themes; this file holds the rules a render cannot show.
//
// Once the engine's sanitizeArtwork is on engine main, run with SLATEBOX_ENGINE_DIR=<engine build>
// to put every piece through it as well (the app may not import new engine names before then:
// scripts/engine-imports.test.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { SCENES, SPOTS, KIT_TOKEN_NAMES, findScenes, findSpots, kitArtwork, kitPiece, paintTokens, tokensIn } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import { THEMES, artTokensFor } from '../web/app/imports/api/common/infographics/themes.mjs'

// Mirrors of the engine's lists (src/operations/infographic.ts), kept here until the app may
// import them; the engine-backed test below is the real check.
const ARTWORK_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'title', 'desc',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern',
  'filter', 'feGaussianBlur', 'feDropShadow', 'feOffset', 'feFlood', 'feComposite',
  'feMerge', 'feMergeNode', 'feBlend', 'feColorMatrix', 'feTurbulence',
])
const LIMITS = { maxChars: 120000, maxElements: 1500, maxTokens: 16, tokenName: /^[a-z][a-z0-9-]{0,23}$/ }
// Every attribute the kit writes: geometry, presentation, gradient and filter attributes.
const ATTRIBUTES = new Set([
  'xmlns', 'viewBox', 'id', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd', 'x1', 'y1', 'x2', 'y2',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'opacity', 'transform', 'filter', 'offset', 'stop-color', 'stop-opacity', 'stdDeviation',
  'data-sb-token-fill', 'data-sb-token-stroke', 'data-sb-token-stop',
])

const pieces = () => [...Object.values(SCENES), ...Object.values(SPOTS)]
const tags = (svg) => [...svg.matchAll(/<(\/?)([A-Za-z][\w-]*)([^>]*?)(\/?)>/g)].map((m) => ({ close: !!m[1], name: m[2], attrs: m[3], self: !!m[4] }))
const attrsOf = (text) => [...text.matchAll(/\s([^\s=]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])

test('the kit has 13 scenes and 30 spot items, each with an id, a name, tags and an aspect', () => {
  assert.equal(Object.keys(SCENES).length, 13)
  assert.equal(Object.keys(SPOTS).length, 30)
  const ids = pieces().map((p) => p.id)
  assert.equal(new Set(ids).size, ids.length, 'ids are unique across scenes and spots')
  for (const piece of pieces()) {
    assert.match(piece.id, /^[a-z][a-z0-9-]{1,40}$/)
    assert.ok(piece.name && piece.tags.length >= 5, piece.id)
    for (const tag of piece.tags) assert.equal(tag, tag.toLowerCase(), `${piece.id}: ${tag}`)
    assert.ok(Object.isFrozen(piece) && Object.isFrozen(piece.tags))
  }
  for (const scene of Object.values(SCENES)) assert.equal(scene.aspect, 2)
  for (const s of Object.values(SPOTS)) assert.equal(s.aspect, 1)
})

test('every piece is well-formed, with one svg root and a viewBox', () => {
  for (const piece of pieces()) {
    const stack = []
    let roots = 0
    for (const t of tags(piece.svg)) {
      if (t.close) assert.equal(stack.pop(), t.name, `${piece.id}: </${t.name}> closes what it opened`)
      else {
        if (!stack.length) roots += 1
        if (!t.self) stack.push(t.name)
      }
    }
    assert.equal(stack.length, 0, `${piece.id}: every element is closed`)
    assert.equal(roots, 1, `${piece.id}: one root`)
    assert.match(piece.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+">/)
    assert.doesNotMatch(piece.svg, /&(?!amp;|lt;|gt;|quot;)/, `${piece.id}: no bare ampersands`)
    const loose = piece.svg.replace(/<title>[^<]*<\/title>/, '').replace(/<[^>]*>/g, '')
    assert.equal(loose.trim(), '', `${piece.id}: no text between elements`)
  }
})

test('every piece keeps to the sanitizer rules: elements, attributes, references, no text', () => {
  for (const piece of pieces()) {
    const all = tags(piece.svg).filter((t) => !t.close)
    const ids = new Set()
    for (const t of all) {
      assert.ok(ARTWORK_ELEMENTS.has(t.name), `${piece.id}: <${t.name}> is an artwork element`)
      for (const [name, value] of attrsOf(t.attrs)) {
        assert.ok(ATTRIBUTES.has(name), `${piece.id}: <${t.name} ${name}> is an allowed attribute`)
        assert.doesNotMatch(name, /^on/i, `${piece.id}: no event attributes`)
        if (name === 'id') { assert.ok(!ids.has(value), `${piece.id}: id ${value} is unique`); ids.add(value) }
        for (const [, ref] of value.matchAll(/url\(([^)]*)\)/g)) assert.match(ref, /^#[A-Za-z][\w-]*$/, `${piece.id}: url(${ref}) is a local reference`)
      }
    }
    for (const [, ref] of piece.svg.matchAll(/url\(#([\w-]+)\)/g)) assert.ok(ids.has(ref), `${piece.id}: url(#${ref}) resolves`)
    assert.doesNotMatch(piece.svg, /<(text|tspan|script|style|foreignObject|image|use|a|iframe|animate\w*|set)\b/i, piece.id)
    assert.doesNotMatch(piece.svg, /\s(style|class|href|xlink:href)=/, piece.id)
    assert.doesNotMatch(piece.svg, /https?:\/\/(?!www\.w3\.org\/2000\/svg")/, `${piece.id}: no outside address`)
    assert.ok(piece.svg.length <= LIMITS.maxChars, `${piece.id}: ${piece.svg.length} characters`)
    assert.ok(all.length <= LIMITS.maxElements, `${piece.id}: ${all.length} elements`)
  }
})

test('the bake-off bar: scenes are layered (sky, glow, hills, about 40 shapes) and spots have a contact shadow and depth', () => {
  for (const scene of Object.values(SCENES)) {
    const drawn = tags(scene.svg).filter((t) => !t.close && /^(path|rect|circle|ellipse|line|polygon|polyline)$/.test(t.name)).length
    assert.ok(drawn >= 30, `${scene.id}: ${drawn} shapes`)
    assert.match(scene.svg, /fill="url\(#sky\)"/, `${scene.id}: 3-stop sky`)
    assert.equal((scene.svg.match(/data-sb-token-stop="sky-[123]"/g) || []).length, 3, scene.id)
    assert.match(scene.svg, /fill="url\(#far\)"/, `${scene.id}: far hills`)
    assert.match(scene.svg, /fill="url\(#near\)"/, `${scene.id}: near hills`)
    assert.match(scene.svg, /filter="url\(#soft\)"/, `${scene.id}: contact shadows`)
  }
  for (const s of Object.values(SPOTS)) {
    assert.match(s.svg, /filter="url\(#soft\)"/, `${s.id}: contact shadow`)
    assert.ok(/<(linear|radial)Gradient/.test(s.svg) || (s.svg.match(/data-sb-token-fill/g) || []).length >= 5, `${s.id}: shaded or layered`)
  }
})

test('token slots name kit tokens, at most 16 a piece, and each slot carries its default color', () => {
  for (const piece of pieces()) {
    const least = piece.aspect === 1 ? 2 : 10
    assert.ok(piece.tokens.length >= least && piece.tokens.length <= LIMITS.maxTokens, `${piece.id}: ${piece.tokens.length} tokens`)
    assert.deepEqual([...piece.tokens], tokensIn(piece.svg))
    for (const name of piece.tokens) {
      assert.match(name, LIMITS.tokenName)
      assert.ok(KIT_TOKEN_NAMES.includes(name), `${piece.id}: ${name}`)
    }
    for (const t of tags(piece.svg).filter((x) => !x.close)) {
      const a = Object.fromEntries(attrsOf(t.attrs))
      if (a['data-sb-token-fill']) assert.match(a.fill || '', /^#[0-9A-Fa-f]{6}$/, `${piece.id} <${t.name}> fill slot`)
      if (a['data-sb-token-stroke']) assert.match(a.stroke || '', /^#[0-9A-Fa-f]{6}$/, `${piece.id} <${t.name}> stroke slot`)
      if (a['data-sb-token-stop']) { assert.equal(t.name, 'stop'); assert.match(a['stop-color'] || '', /^#[0-9A-Fa-f]{6}$/) }
    }
  }
})

test('a theme repaints every slot, and only the slots', () => {
  for (const theme of Object.values(THEMES)) {
    const tokens = artTokensFor(theme)
    for (const piece of pieces()) {
      const painted = paintTokens(piece.svg, tokens)
      for (const t of tags(painted).filter((x) => !x.close)) {
        const a = Object.fromEntries(attrsOf(t.attrs))
        if (a['data-sb-token-fill']) assert.equal(a.fill, tokens[a['data-sb-token-fill']])
        if (a['data-sb-token-stroke']) assert.equal(a.stroke, tokens[a['data-sb-token-stroke']])
        if (a['data-sb-token-stop']) assert.equal(a['stop-color'], tokens[a['data-sb-token-stop']])
      }
      assert.equal(painted.replace(/#[0-9A-Fa-f]{6}/g, ''), piece.svg.replace(/#[0-9A-Fa-f]{6}/g, ''), `${piece.id}: only colors change`)
    }
  }
  assert.equal(paintTokens(SPOTS.heart.svg, { 'accent-1': 'red' }), SPOTS.heart.svg, 'a color that is not #rrggbb is ignored')
})

test('kitArtwork is the engine artwork value: scenes slice, spots meet, only the tokens the piece uses', () => {
  const tokens = artTokensFor(THEMES['bold-navy'])
  const scene = kitArtwork('remote-desk', tokens)
  assert.equal(scene.fit, 'slice')
  assert.equal(scene.align, 'xMidYMid')
  assert.equal(scene.svg, SCENES['remote-desk'].svg)
  assert.deepEqual(Object.keys(scene.tokens).sort(), [...SCENES['remote-desk'].tokens])
  assert.equal(kitArtwork('heart', tokens).fit, 'meet')
  assert.equal(kitArtwork('heart', tokens, { fit: 'slice', align: 'xMidYMax' }).align, 'xMidYMax')
  assert.equal(kitArtwork('nope'), null)
  assert.equal(kitPiece('constructor'), null)
})

test('findScenes and findSpots match a hero concept to the right art, best first', () => {
  assert.equal(findScenes('State of remote work in 2026')[0], 'remote-desk')
  assert.equal(findScenes('How a bill becomes law')[0], 'civic-building')
  assert.equal(findScenes('Clean energy and climate')[0], 'clean-energy')
  assert.equal(findScenes('Household savings and budget')[0], 'money-growth')
  assert.equal(findScenes('Our product roadmap timeline')[0], 'road-ahead')
  // weather is never the data-cloud servers (PROD walk 2026-12-07: a server rack over 'the water cycle')
  assert.equal(findScenes('The water cycle')[0], 'water-weather')
  assert.equal(findScenes('Water evaporates from the ocean, forms clouds and falls as rain')[0], 'water-weather')
  assert.equal(findScenes('Clouds over the mountains')[0], 'water-weather')
  assert.equal(findScenes('How the cloud stores your data')[0], 'data-cloud')
  // a name's small words match nothing ("the", "and": 'Data in the cloud', 'Books and learning')
  assert.deepEqual(findScenes('the and in to'), [])
  assert.equal(findSpots('award')[0], 'trophy')
  assert.deepEqual(findScenes(''), [])
  assert.deepEqual(findScenes('zzzz qqqq'), [])
  assert.equal(findScenes('team meeting', 1).length, 1)
})

test('the engine sanitizer takes every piece as written (with SLATEBOX_ENGINE_DIR)', async (t) => {
  const dir = process.env.SLATEBOX_ENGINE_DIR
  if (!dir) return t.skip('set SLATEBOX_ENGINE_DIR to an engine build with sanitizeArtwork')
  let ops
  for (const candidate of ['dist/operations.mjs', 'dist/operations/index.mjs', 'dist/operations.js']) {
    try { ops = await import(pathToFileURL(path.join(dir, candidate)).href); break } catch {}
  }
  if (!ops?.sanitizeArtwork) return t.skip('that engine build has no sanitizeArtwork yet')
  for (const piece of pieces()) {
    const result = ops.sanitizeArtwork(piece.svg)
    assert.equal(result.ok, true, `${piece.id}: ${result.message || ''}`)
    assert.deepEqual(result.viewBox.slice(2), piece.aspect === 1 ? [200, 200] : [960, 480])
  }
})
