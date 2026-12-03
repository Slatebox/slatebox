// Living architecture with vendor icons (owner sign-off 2026-12-01): when a part's vendor is known
// and Slatebox carries that vendor's set, the service map draws the vendor's own icon (an Azure
// Terraform resource, an AWS or Google Cloud one, a Kubernetes workload), as a photo note of the
// served file, unchanged; the slate legend credits each set with its trademark notice. A note
// already drawn keeps its icon.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { serviceMap } from '../enterprise/recipes/github-architecture/render.mjs'
import { iconCredits, roleLook } from '../enterprise/recipes/_github-code/look.mjs'
import { photoOf, reconcileSlate } from '../enterprise/server/recipes/reconcile.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = appRequire('slateboxjs/operations')

const services = [
  { key: 'files', name: 'azurerm_storage_account.files', label: 'files (storage_account)', kind: 'store', source: 'tf', provider: 'azurerm' },
  { key: 'api', name: 'api', label: 'api', kind: 'service', source: 'k8s', workload: 'Deployment', image: 'acme/api:1' },
  { key: 'db', name: 'db', label: 'db', kind: 'store', source: 'k8s', workload: 'StatefulSet', image: 'postgres:16' },
  { key: 'bucket', name: 'aws_s3_bucket.assets', label: 'assets (s3_bucket)', kind: 'store', source: 'tf', provider: 'aws' },
  { key: 'eks', name: 'aws_eks_cluster.main', label: 'main (eks_cluster)', kind: 'service', source: 'tf', provider: 'aws' },
]
const model = { repo: 'acme/shop', sha: 'abc1234def', services, serviceEdges: [{ from: 'api', to: 'files' }, { from: 'api', to: 'db' }], warnings: [], modules: [] }

function run(desired, current = { nodes: [] }, owned = new Map()) {
  return reconcileSlate({ desired, current, owned, touched: new Set(), waiting: new Set(), ghosts: [], gone: [], prefix: 'la', instanceId: 'i1', slateId: 's1', source: 'acme/shop', now: new Date(0), restyle: Infinity, allowRelayout: true })
}
const opsOf = (result) => result.plans.flatMap((p) => p.operations || [])

test('service map: vendor icons where the vendor is known and carried, the neutral icons elsewhere', () => {
  const map = serviceMap([model])
  const by = Object.fromEntries(map.graph.nodes.map((n) => [n.key, n]))
  assert.equal(by.files.role, 'objectstore')
  assert.equal(by.files.icon.vendor, 'pack:azure-icons/storage-accounts')
  assert.deepEqual(by.files.icon.photo, { url: '/sbimages/icons/azure-icons/storage-accounts.svg', width: 100, height: 100, alt: 'Storage Accounts' })
  assert.equal(by.api.icon.vendor, 'pack:kubernetes-icons/deployment')
  assert.equal(by.db.role, 'database')
  assert.ok(by.db.icon.d && !by.db.icon.vendor, 'a database run as a StatefulSet keeps the cylinder role icon')
  assert.equal(by.bucket.icon.vendor, 'pack:aws-icons/simple-storage-service', 'S3: the AWS icon')
  assert.deepEqual(by.bucket.icon.photo, { url: '/sbimages/icons/aws-icons/simple-storage-service.png', width: 100, height: 100, alt: 'Simple Storage Service' })
  assert.equal(by.eks.role, 'container')
  assert.equal(by.eks.icon.vendor, 'pack:aws-icons/elastic-kubernetes-service', 'EKS: a Kubernetes cluster')
  assert.equal(by.files.colors.textYAlign, 'middle', 'the words centred, under the icon (reconcile moves them down by its band)')
  // Without the scanned part, the look is the role's own.
  assert.ok(roleLook('objectstore').icon.d)
})

test('legend: the slate credits each vendor set it shows, with its trademark notice', () => {
  const map = serviceMap([model])
  const credit = map.notes.find((n) => n.key === 'icons')
  assert.match(credit.text, /Icons from Noun Project \(public domain\)/)
  assert.match(credit.text, /AWS Architecture Icon, © Amazon Web Services, Inc\. or its affiliates, from AWS Icons for PlantUML, CC BY-ND 2\.0/)
  assert.match(credit.text, /trademarks of Amazon\.com, Inc\. or its affiliates/)
  assert.match(credit.text, /Microsoft Azure architecture icon, © Microsoft Corporation/)
  assert.match(credit.text, /trademarks of the Microsoft group of companies/)
  assert.match(credit.text, /Kubernetes Icons Set, © The Kubernetes Authors, CC BY 4\.0/)
  assert.match(credit.text, /registered trademark of The Linux Foundation/)
  const k8sOnly = iconCredits([{ role: 'service', icon: { vendor: 'pack:kubernetes-icons/pod' } }])
  assert.equal(k8sOnly.link.url, 'https://github.com/kubernetes/community/tree/master/icons')
  assert.equal(iconCredits([{ role: 'service' }]), null)
})

test('reconcile: a vendor icon is added as a photo note of the served file, grouped with its note, and the plan applies', () => {
  const map = serviceMap([model])
  const result = run({ graph: map.graph, notes: map.notes })
  const ops = opsOf(result)
  const photos = ops.filter((o) => o.kind === 'add_nodes' && o.photo)
  assert.deepEqual(photos.map((o) => o.photo.url).sort(), [
    '/sbimages/icons/aws-icons/elastic-kubernetes-service.png',
    '/sbimages/icons/aws-icons/simple-storage-service.png',
    '/sbimages/icons/azure-icons/storage-accounts.svg',
    '/sbimages/icons/kubernetes-icons/deployment.svg',
  ])
  for (const o of photos) {
    assert.equal(o.style.borderWidth, 0)
    assert.ok(o.style.groupId, 'grouped with its note')
    assert.equal(o.style.backgroundColor, undefined, 'no fill of ours')
  }
  // The icon notes as the engine stores them (links are turned into the note's link by the runner).
  const slate = applyPlanToJSON({ options: { id: 's1' }, nodes: [] }, { message: 'map', operations: photos }, { requireMatches: false }).slate
  const pictures = slate.nodes.filter((n) => n.options.photo)
  assert.equal(pictures.length, 4)
  assert.ok(pictures.every((n) => n.options.image.startsWith('/sbimages/icons/')))
  // Only the files the app serves are a vendor icon's picture.
  assert.equal(photoOf({ photo: { url: 'https://elsewhere.example/x.svg', width: 1, height: 1 } }), null)
  assert.equal(photoOf({ photo: { url: '/sbimages/icons/azure-icons/../x.svg', width: 1, height: 1 } }), null)
})
