// A diagram note's words are never covered (owner 2026-12-01: the drill-down's labels were clipped
// under their icons and the engine's "↗" link badge). geometry.mjs says where the words, the icon and
// the badge go; reconcile sizes new notes and places icons by it. Here: 200 random labels on every
// role, linked and not, through the direct functions and through reconcile and the engine's applier.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-geometry.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { prepareShape } from 'slateboxjs/shapes'
import { badgeBox, iconSpot, intersects, noteRoom, textArea, textBox, wordsBox, wordsOffset } from '../web/app/imports/api/common/architecture/geometry.mjs'
import { C4_ROLES, OUTLINE_TEXT_BOXES, OUTLINES, ROLES, roleIcon } from '../web/app/imports/api/common/architecture/roles.mjs'
import { noteId, noteWidth, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'
import { roleLook } from '../enterprise/recipes/_github-code/look.mjs'

// a fixed seed: the same 200 labels every run
function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const WORDS = ['methods', 'ai-control', 'enterprise-license', 'metering', 'Accounts', 'and', 'identity', 'Billing', 'Recipes', 'runner', 'Slate', 'storage', 'versions', 'Agent', 'control', 'plane', 'Public', 'API', 'MCP', 'endpoint', 'Live', 'calls', 'x', 'a-very-long-folder-name-with-dashes', 'Integrations', 'hub', 'self-host', 'licensing']
function labels(count, seed = 7) {
  const r = random(seed)
  const pick = () => WORDS[Math.floor(r() * WORDS.length)]
  return Array.from({ length: count }, (_, k) => {
    const first = Array.from({ length: 1 + Math.floor(r() * 12) }, pick).join(' ')
    // the module slate's "label\nfolder", the drill's "folder\nN files", or one line
    const shape = k % 3
    return shape === 0 ? `${first}\n${pick()}` : shape === 1 ? `${pick()}/${pick()}\n${1 + Math.floor(r() * 120)} files` : first
  })
}
const inside = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

test('200 labels on every role: a new note\'s words never meet its icon or its link badge', () => {
  const texts = labels(200)
  let icons = 0
  for (const [k, text] of texts.entries()) {
    const role = ROLES[k % ROLES.length]
    const look = roleLook(role)
    const icon = roleIcon(role)
    for (const linked of [false, true]) {
      const size = noteRoom({ text, minSize: look.minSize, width: noteWidth(text), icon: Boolean(icon), linked, shape: look.shape })
      const note = { x: 100, y: 200, ...size }
      // where the engine draws the words: an outline's inside its text box (2026-12-01 proof on test:
      // icons covered Keycloak SSO, Proxy and Outside agents, whose words end above the note's bottom);
      // centred, below the icon when it has one, the two centred as a group (owner 2026-12-02)
      const spot = icon && iconSpot(role, note, text, icon.aspect, undefined, { linked, shape: look.shape })
      const words = wordsBox(note, text, undefined, look.shape, spot)
      assert.ok(words.y >= note.y && words.y + words.height <= note.y + note.height, `${role} "${text}": the note is tall enough for its words`)
      if (icon) {
        assert.ok(spot, `${role} "${text}"${linked ? ' (linked)' : ''}: a new note has room for its icon`)
        icons += 1
        assert.ok(inside(spot, note), `${role}: icon on its note`)
        assert.ok(!intersects(spot, words), `${role} "${text}": icon ${JSON.stringify(spot)} over the words ${JSON.stringify(words)}`)
      }
      if (icon && spot) {
        // the icon and its words centred as one group in the shape's text area
        const { place } = textArea(note, look.shape)
        const groupMid = (spot.y + words.y + words.height) / 2
        assert.ok(Math.abs(groupMid - (place.y + place.height / 2)) <= 2, `${role} "${text}": icon and words centred together (${groupMid} vs ${place.y + place.height / 2})`)
      }
      if (linked) {
        const badge = badgeBox(note, look.shape)
        assert.ok(!intersects(badge, words), `${role} "${text}": the link badge ${JSON.stringify(badge)} over the words ${JSON.stringify(words)}`)
        if (spot) assert.ok(!intersects(badge, spot), `${role} "${text}": the link badge over the icon`)
      }
    }
  }
  assert.ok(icons >= 300, `${icons} icons checked`)
  // every role, the architecture views' own included (roles.mjs C4_ROLES), had labels on it
  const tried = new Set(texts.map((_, k) => ROLES[k % ROLES.length]))
  for (const role of [...ROLES, ...C4_ROLES]) assert.ok(tried.has(role), `${role} checked`)
})

test('through reconcile and the engine: 200 linked and plain notes with icons, words clear of icon and badge', () => {
  const texts = labels(200, 11)
  const roles = ['folder', 'module', 'service', 'database', 'actor', 'gateway', 'external', 'job']
  const nodes = texts.map((text, k) => ({
    key: `n${k}`,
    text,
    ...roleLook(roles[k % roles.length]),
    ...(k % 2 === 0 && { link: `https://github.com/acme/app/tree/main/f${k}` }),
  }))
  const desired = { role: 'drill', key: 'm', name: 'Geometry', graph: { nodes, edges: [], layout: 'grid' }, notes: [{ key: 'back', text: 'Part of server in acme/app', link: 'https://example.com/up', anchor: 'top-left' }] }
  let slate = { nodes: [] }
  let owned = new Map()
  // plans are at most 50 operations: run until nothing is left to add
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
  const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
  let checked = 0
  for (const n of nodes) {
    const note = byId.get(noteId('ga', `node:${n.key}`))
    assert.ok(note, `${n.key} drawn`)
    // the words centred, moved down below the icon by the note's own textOffset
    assert.equal(note.textYAlign, 'middle')
    const words = textBox(box(note), n.text, Number(note.fontSize) || undefined, 'middle', n.shape, 'center', note.textOffset?.y || 0)
    assert.ok(words.y >= note.yPos - 0.5, `"${n.text}": the note is tall enough for its words`)
    const icon = byId.get(noteId('ga', `icon:${n.key}`))
    assert.ok(icon, `"${n.text}": a new note gets its icon`)
    assert.equal(note.textOffset?.y, wordsOffset(icon.height), `"${n.text}": the words make room for the icon above them`)
    assert.ok(inside(box(icon), box(note)), `"${n.text}": icon on its note`)
    assert.ok(!intersects(box(icon), words), `"${n.text}": icon over its words`)
    if (n.link) {
      const badge = badgeBox(box(note), n.shape)
      assert.ok(!intersects(badge, words), `"${n.text}": link badge over its words`)
      assert.ok(!intersects(badge, box(icon)), `"${n.text}": link badge over its icon`)
    }
    checked += 1
  }
  assert.equal(checked, 200)
  // a linked legend note's words are centred, clear of its badge in the corner
  const back = byId.get(noteId('ga', 'note:back'))
  assert.equal(back.textYAlign, 'middle')
  assert.ok(!intersects(badgeBox(box(back)), textBox(box(back), back.text, Number(back.fontSize) || 20, 'middle')), 'the back link\'s words clear of its badge')
})

test('every outline\'s text box is the one the engine measures and keeps its words in', () => {
  assert.deepEqual(Object.keys(OUTLINE_TEXT_BOXES).sort(), Object.keys(OUTLINES).sort(), 'one text box per outline')
  for (const [name, d] of Object.entries(OUTLINES)) {
    const prepared = prepareShape({ name, d, fillRule: 'nonzero' })
    assert.ok(prepared.ok, name)
    assert.deepEqual(OUTLINE_TEXT_BOXES[name], prepared.shape.textBox, `${name}: stamp OUTLINE_TEXT_BOXES from slateboxjs/shapes again`)
  }
})

test('the image icons too: a vendor picture (a photo note) and a role icon on every architecture shape, words clear of both, in its shape\'s text box', () => {
  // (2026-12-01 polish: the Noun Project and vendor pictures, placed as grouped notes, covered the words
  // of Keycloak SSO, Proxy, Outside agents, Collab relay and the Outside services hexagon)
  const texts = labels(60, 23)
  const vendors = ['pack:azure-icons/storage-accounts', 'pack:kubernetes-icons/deployment', 'pack:aws-icons/simple-storage-service', null]
  const nodes = []
  for (const [k, role] of C4_ROLES.entries()) {
    for (let j = 0; j < 4; j++) {
      const text = texts[(k * 4 + j) % texts.length]
      const vendor = vendors[j]
      nodes.push({ key: `${role}-${j}`, text, tier: k % 4, ...roleLook(role, vendor ? { vendorIconId: vendor } : {}), ...(j % 2 === 0 && { link: `https://github.com/acme/app/tree/main/${role}${j}` }) })
    }
  }
  assert.ok(nodes.some((n) => n.icon?.photo) && nodes.some((n) => n.icon?.d), 'pictures and outlines both tried')
  const desired = { role: 'arch-containers', key: 'acme/app', name: 'Geometry c4', graph: { nodes, edges: [], frames: [], layout: 'c4' }, notes: [] }
  let slate = { nodes: [] }
  const owned = new Map()
  for (let k = 0; k < 20; k++) {
    const out = reconcileSlate({ desired, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-01T12:00:00Z') })
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
  }
  const byId = new Map(slate.nodes.map((n) => [n.options.id, n.options]))
  const box = (o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })
  let photos = 0
  for (const n of nodes) {
    const note = byId.get(noteId('ga', `node:${n.key}`))
    const icon = byId.get(noteId('ga', `icon:${n.key}`))
    assert.ok(note && icon, `${n.key}: drawn with its icon`)
    if (icon.image) photos += 1
    const shape = n.shape
    const words = textBox(box(note), n.text, Number(note.fontSize) || undefined, 'middle', shape, 'center', note.textOffset?.y || 0)
    const { place } = textArea(box(note), shape)
    assert.ok(words.y >= place.y - 0.5, `${n.key} "${n.text}": the words fit the shape's text box`)
    assert.ok(inside(box(icon), place), `${n.key}: the icon ${JSON.stringify(box(icon))} inside the shape's text box ${JSON.stringify(place)}`)
    assert.ok(!intersects(box(icon), words), `${n.key} "${n.text}": the icon over the words`)
    if (n.link) assert.ok(!intersects(badgeBox(box(note), shape), box(icon)) && !intersects(badgeBox(box(note), shape), words), `${n.key}: the link badge clear`)
  }
  assert.ok(photos >= C4_ROLES.length * 2, `${photos} vendor pictures checked`)
})
