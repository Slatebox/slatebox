// How the architecture views draw each part (owner 2026-12-01, Living architecture redesign S4): every
// role a box can take has a shape of its own (never a plain rectangle) and an icon, and a part whose
// technology is a cloud service Slatebox carries icons for (AWS, Azure, Google Cloud, Kubernetes) is
// drawn with the vendor's own picture (the standing rule: role shapes plus Noun Project or vendor icons).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-look.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { C4_ROLES, ROLE_LOOKS, roleIcon, roleShape } from '../web/app/imports/api/common/architecture/roles.mjs'
import { elementRole } from '../web/app/imports/api/common/architecture/element-look.mjs'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { elementLook, elementVendorIcon, iconCredits } from '../enterprise/recipes/_github-code/look.mjs'

const el = (kind, name, extra = {}) => ({ key: `${kind}:${name}`, kind, name, purpose: '', tech: '', role: 'service', parent: null, owns: [], files: 0, tags: [], ...extra })
const shapeName = (shape) => (typeof shape === 'string' ? shape : `custom:${shape.name}`)

test('every role of the architecture views has its own shape (never a plain rectangle) and an icon', () => {
  for (const role of C4_ROLES) {
    assert.ok(ROLE_LOOKS[role], role)
    assert.notEqual(roleShape(role), 'rectangle', `${role} is not a plain rectangle`)
    assert.ok(roleIcon(role)?.d, `${role} has an icon`)
  }
  // the parts of one view are told apart: no two of the views' roles share shape and colors
  const seen = new Map()
  for (const role of C4_ROLES) {
    const key = JSON.stringify([shapeName(roleShape(role)), ROLE_LOOKS[role].colors])
    assert.ok(!seen.has(key), `${role} looks like ${seen.get(key)}`)
    seen.set(key, role)
  }
})

test('each kind of element is drawn as its role, with a shape and an icon', () => {
  const cases = [
    [el('person', 'Users', { role: 'actor' }), 'actor'],
    [el('system', 'Slatebox'), 'system'],
    [el('container', 'Proxy', { role: 'gateway', tech: 'caddy' }), 'proxy'],
    [el('container', 'Browser app', { role: 'frontend' }), 'web-app'],
    [el('container', 'App server', { role: 'service' }), 'server'],
    [el('container', 'Collab relay', { role: 'service' }), 'relay'],
    [el('container', 'MCP server', { role: 'service', tags: ['shipped', 'mcp'] }), 'api'],
    [el('container', 'Command-line tools', { role: 'package' }), 'library'],
    [el('container', 'Database setup', { role: 'job' }), 'job'],
    [el('store', 'MongoDB', { role: 'database' }), 'store'],
    [el('external', 'Work tools', { role: 'external' }), 'external'],
    [el('component', 'Billing and metering'), 'billing'],
    [el('component', 'Agent control'), 'agent'],
    [el('component', 'Accounts and identity'), 'auth'],
    [el('component', 'Integrations hub'), 'integration'],
    [el('component', 'Public API and MCP'), 'api'],
    [el('component', 'Files and media'), 'storage'],
    [el('component', 'Admin audit'), 'admin'],
    [el('component', 'Pages', { role: 'frontend' }), 'ui'],
  ]
  for (const [element, role] of cases) {
    assert.equal(elementRole(element), role, element.name)
    const look = elementLook(element)
    assert.equal(look.role, role, element.name)
    assert.notEqual(look.shape, 'rectangle', element.name)
    assert.ok(look.icon, `${element.name} has an icon`)
  }
})

test('a cloud service is drawn with its vendor\'s own picture: AWS, Azure, Google Cloud, Kubernetes', () => {
  const cases = [
    [el('external', 'Amazon S3'), 'aws-icons/simple-storage-service', 'objectstore'],
    [el('container', 'Image resizer', { tech: 'AWS Lambda' }), 'aws-icons/lambda', null],
    [el('store', 'Orders', { tech: 'Amazon DynamoDB' }), 'aws-icons/dynamo-db', 'store'],
    [el('external', 'AWS', { role: 'external', vendors: ['aws'] }), null, 'external'],
    [el('container', 'Web', { service: { source: 'k8s', name: 'web', workload: 'Deployment', role: 'service' } }), null, null],
  ]
  for (const [element, icon, role] of cases) {
    const id = elementVendorIcon(element)
    if (icon) assert.equal(id, icon, element.name)
    else assert.ok(id, `${element.name}: a vendor icon`)
    const look = elementLook(element)
    assert.ok(look.icon?.photo?.url?.startsWith('/sbimages/icons/'), `${element.name}: the vendor's picture (${JSON.stringify(look.icon)})`)
    assert.ok(look.icon.vendor, element.name)
    if (role) assert.equal(look.role, role, element.name)
  }
  // Azure and Google Cloud by name
  assert.match(elementVendorIcon(el('store', 'Profiles', { tech: 'Azure Cosmos DB' })) || '', /^azure-icons\//)
  assert.match(elementVendorIcon(el('container', 'Cluster', { tech: 'GKE' })) || '', /^gcp-icons\//)
  // the slate credits the vendor set it shows
  const credit = iconCredits([elementLook(el('external', 'Amazon S3'))])
  assert.match(credit.text, /AWS/)
  // a part that names no cloud service keeps its role's Noun Project icon
  assert.equal(elementVendorIcon(el('component', 'Billing')), null)
  assert.ok(elementLook(el('component', 'Billing')).icon.d)
})

test('this repository (frozen facts): every box of every view has a role shape and an icon', () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const spec = rulesSpec(buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context }), { context: snap.context })
  const keys = new Set([...spec.views.context, ...spec.views.containers, ...Object.values(spec.views.components).flat()])
  for (const e of spec.elements.filter((x) => keys.has(x.key))) {
    const look = elementLook(e)
    assert.notEqual(look.shape, 'rectangle', `${e.name} is not a plain rectangle`)
    assert.ok(look.icon, `${e.name} has an icon`)
  }
  const role = (name) => elementRole(spec.elements.find((e) => e.name === name && e.kind !== 'component'))
  assert.deepEqual(['Proxy', 'Browser app', 'App server', 'Collab relay', 'MongoDB', 'Slatebox', 'Users'].map(role), ['proxy', 'web-app', 'server', 'relay', 'store', 'system', 'actor'])
})
