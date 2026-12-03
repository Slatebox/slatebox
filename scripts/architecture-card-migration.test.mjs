// The legend card is one note (owner 2026-12-02 on the System context slate: "it shows a lot of the node
// anchors ... why isn't this just one node?"), and words are centred, an icon and its words centred as one
// group ("text spacing should be centered by default unless good reason to bottom justify"). An
// architecture slate drawn before converges on its next run: the card's row notes go, its box takes their
// words (one link), the boxes' words move to the middle; the run after changes nothing.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-card-migration.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { wordsOffset } from '../web/app/imports/api/common/architecture/geometry.mjs'
import { specViews, VIEW_ROLES } from '../enterprise/recipes/github-architecture/views.mjs'
import { specFolders } from '../enterprise/recipes/github-architecture/folders.mjs'
import { legendCard, noteId, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

function views() {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const spec = rulesSpec(model, { context: snap.context })
  return specViews(spec, { ref: 'main', folders: specFolders(spec), collections: model.evidence.meteor.collections })
}
const asRun = (items) => items.map((n) => ({ ...n, link: n.link?.url || (n.link?.slate ? `https://app.test/canvas/${n.link.slate.role}` : undefined) }))
const desiredOf = (v) => ({ ...v, graph: { ...v.graph, nodes: asRun(v.graph.nodes) }, notes: asRun(v.notes) })
const linkOf = (o) => (typeof o.link === 'string' ? o.link : o.link?.data ?? o.link?.url ?? null)

// Runs until a run has nothing to do: the slate, what the recipe owns, and the last run's plans.
function converge(desired, slate, owned) {
  let out
  for (let k = 0; k < 20; k++) {
    out = reconcileSlate({ desired, current: slate, owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-02T12:00:00Z') })
    for (const r of out.ownedUpdates) owned.set(r.noteId, r)
    for (const id of out.ownedRemovals) owned.delete(id)
    if (!out.plans.length) break
    slate = out.plans.reduce((s, plan) => applyPlanToJSON(s, plan, { requireMatches: false }).slate, slate)
  }
  return { slate, owned, out }
}

// The slate as a run before 2026-12-02 left it: the card a box with a note per row on it (one group, the
// commit and the icons' credit each with a badge), the boxes' words at their bottom, under their icons.
function drawnBefore(v, slate, owned) {
  const card = slate.nodes.find((n) => n.options.id === noteId('ga', 'card:box'))
  const group = card.options.id
  const rows = v.notes.filter((n) => !(n.key === 'icons' && !slate.nodes.some((s) => /icon/.test(owned.get(s.options.id)?.key || ''))))
  let y = card.options.yPos + 16
  const nodes = slate.nodes.map((n) => {
    const o = { ...n.options }
    if (o.id === card.options.id) {
      Object.assign(o, { text: '', groupId: group })
      delete o.textLines
      delete o.textOffset
      delete o.link
      o.textXAlign = 'middle'
      o.textYAlign = 'middle'
    } else if (o.textOffset) {
      // a box with an icon: its words at its bottom
      delete o.textOffset
      o.textYAlign = 'bottom'
    }
    return { ...n, options: o }
  })
  for (const r of rows) {
    const id = noteId('ga', `card:${r.key}`)
    nodes.push({ options: { id, text: r.text, shape: 'rectangle', vectorPath: 'rectangle', xPos: card.options.xPos + 11, yPos: y, width: 433, height: 40, groupId: group, textXAlign: 'left', textYAlign: r.link ? 'bottom' : 'middle', backgroundColor: '#ffffff', borderWidth: 0, ...(r.link && { link: { show: true, type: 'url', data: linkOf(r) } }) }, relationships: { associations: [] } })
    owned.set(id, { _id: `i1:s1:${id}`, instanceId: 'i1', slateId: 's1', noteId: id, key: `card:${r.key}`, kind: 'note', owner: 'recipe', personProps: [], hash: 'before', gone: false, pending: false, updated: new Date('2026-12-01T12:00:00Z'), at: { x: card.options.xPos + 11, y } })
    y += 44
  }
  // their looks were hashed before: every note of the recipe's is looked at again
  for (const [id, row] of owned) owned.set(id, { ...row, hash: 'before' })
  return { ...slate, nodes }
}

test('one card note: the title first and largest, each legend line a paragraph in its own style, one link', () => {
  const notes = [
    { key: 'title', text: 'Containers: Acme' },
    { key: 'crumb:0', text: 'System context: Acme ›', link: { slate: { role: 'arch-context', key: 'acme' } } },
    { key: 'crumb:1', text: 'Up: Containers: Acme ›', link: { slate: { role: 'arch-containers', key: 'acme' } } },
    { key: 'synced', text: 'As of acme/app @ abc1234', link: { url: 'https://github.com/acme/app/commit/abc1234' } },
    { key: 'about:0', text: 'What runs where.' },
    { key: 'icons', text: 'Icons from Noun Project (public domain): Cloud by K.', link: { url: 'https://thenounproject.com' } },
  ]
  const card = legendCard(notes)
  const lines = card.text.split('\n')
  assert.deepEqual(lines, ['Containers: Acme', 'As of acme/app @ abc1234', 'What runs where.', 'Icons from Noun Project (public domain): Cloud by K.', 'Up: Containers: Acme ›'])
  assert.equal(card.style.textLines.length, lines.length)
  assert.equal(card.style.textLines[0].weight, 'bold')
  assert.ok(card.style.textLines[0].fontSize > Math.max(...card.style.textLines.slice(1).map((t) => t.fontSize)))
  assert.ok(card.style.textLines.every((t) => t.fontSize >= 11 && /^#[0-9a-f]{6}$/.test(t.color)))
  // Up is the card's link (its last line opens it); with no Up, the commit
  assert.deepEqual(card.link, { slate: { role: 'arch-containers', key: 'acme' } })
  const top = legendCard(notes.filter((n) => !n.key.startsWith('crumb:')))
  assert.deepEqual(top.link, { url: 'https://github.com/acme/app/commit/abc1234' })
  assert.ok(!/›/.test(top.text))
  // tall enough for its lines: more words, a taller card
  assert.ok(legendCard([...notes, { key: 'about:1', text: 'More words. '.repeat(40) }]).height > card.height + 60)
})

test('an architecture slate drawn before converges once: the card one note, the words centred; the run after changes nothing', () => {
  const all = views()
  for (const role of [VIEW_ROLES.context, VIEW_ROLES.containers]) {
    const v = all.find((x) => x.role === role)
    const desired = desiredOf(v)
    const fresh = converge(desired, { nodes: [] }, new Map())
    const owned = new Map(fresh.owned)
    const before = drawnBefore(v, fresh.slate, owned)
    const rowsBefore = before.nodes.filter((n) => String(owned.get(n.options.id)?.key || '').startsWith('card:') && owned.get(n.options.id).key !== 'card:box').length
    assert.ok(rowsBefore >= 3, `${v.name}: the old card's rows (${rowsBefore})`)

    const after = converge(desired, before, owned)
    const byId = new Map(after.slate.nodes.map((n) => [n.options.id, n.options]))
    // the rows are gone, and the recipe no longer keeps them
    for (const n of v.notes) {
      assert.ok(!byId.has(noteId('ga', `card:${n.key}`)), `${v.name}: the row ${n.key} removed`)
      assert.ok(!after.owned.has(noteId('ga', `card:${n.key}`)), `${v.name}: the row ${n.key} forgotten`)
    }
    // the box is the card: its words, its styles, one link, in no group
    const card = byId.get(noteId('ga', 'card:box'))
    const want = fresh.slate.nodes.find((n) => n.options.id === card.id).options
    assert.equal(card.text, want.text)
    assert.ok(card.text.startsWith(v.notes.find((n) => n.key === 'title').text))
    assert.deepEqual(card.textLines, want.textLines)
    assert.deepEqual(card.textOffset, want.textOffset)
    assert.equal(card.textXAlign, 'left')
    assert.equal(card.textYAlign, 'top')
    assert.ok(!card.groupId, `${v.name}: the card in no group`)
    assert.ok(linkOf(card), `${v.name}: the card's one link`)
    // every box with an icon: its words centred, below the icon
    let centred = 0
    for (const g of v.graph.nodes) {
      const box = byId.get(noteId('ga', `node:${g.key}`))
      const icon = byId.get(noteId('ga', `icon:${g.key}`))
      if (!icon) continue
      assert.equal(box.textYAlign, 'middle', `${v.name}: ${g.key} centred`)
      assert.equal(box.textOffset?.y, wordsOffset(icon.height), `${v.name}: ${g.key} below its icon`)
      centred += 1
    }
    assert.ok(centred >= 3, `${v.name}: ${centred} boxes with icons`)
    // and it holds: one more run changes nothing (no look sent again)
    const again = reconcileSlate({ desired, current: after.slate, owned: after.owned, prefix: 'ga', instanceId: 'i1', slateId: 's1', now: new Date('2026-12-02T13:00:00Z') })
    assert.equal(again.plans.length, 0, `${v.name}: ${JSON.stringify(again.plans.flatMap((p) => p.operations)).slice(0, 400)}`)
  }
})

test('a card a person moved keeps its place; its words still change', () => {
  const v = views().find((x) => x.role === VIEW_ROLES.context)
  const desired = desiredOf(v)
  const fresh = converge(desired, { nodes: [] }, new Map())
  const owned = new Map(fresh.owned)
  const before = drawnBefore(v, fresh.slate, owned)
  const id = noteId('ga', 'card:box')
  const moved = { ...before, nodes: before.nodes.map((n) => (n.options.id === id ? { ...n, options: { ...n.options, xPos: n.options.xPos - 300, yPos: n.options.yPos + 200 } } : n)) }
  const at = moved.nodes.find((n) => n.options.id === id).options
  const after = converge(desired, moved, owned)
  const card = after.slate.nodes.find((n) => n.options.id === id).options
  assert.equal(card.xPos, at.xPos)
  assert.equal(card.yPos, at.yPos)
  assert.ok(card.text.length > 20)
})
