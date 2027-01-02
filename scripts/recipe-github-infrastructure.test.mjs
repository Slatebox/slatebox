// Living architecture in two (owner 2026-12-03): Living architecture: infrastructure against a GitHub that
// answers as GitHub does and stubbed clouds, its read-only cloud reads, and Living architecture: code's
// folded pull request comments and the migration of the three GitHub recipes.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-infrastructure.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import infra from '../enterprise/recipes/github-infrastructure/index.mjs'
import code from '../enterprise/recipes/github-architecture/index.mjs'
import { infraFacts, workflowFacts, terraformFacts, infraPath } from '../enterprise/recipes/github-infrastructure/extract.mjs'
import { buildInfraModel, envOfPath } from '../enterprise/recipes/github-infrastructure/model.mjs'
import { findDrift } from '../enterprise/recipes/github-infrastructure/drift.mjs'
import { legendCard } from '../enterprise/server/recipes/reconcile.mjs'
import { readFileSync } from 'node:fs'
import { isReadTool, kindOfTool, listPartial, pageSizeArg, readHetzner, readMcp, resourcesIn } from '../enterprise/server/recipes/vendors/clouds/read.mjs'
import { createCloudsVendor } from '../enterprise/server/recipes/vendors/clouds/index.mjs'
import { cloudsVendorFactory } from '../enterprise/server/recipes/vendors/clouds/factory.mjs'
import { setRecipeConnectors } from '../enterprise/server/recipes/vendors/connectors-hand-off.mjs'
import { foldGithubRecipes, runFoldOnce, undoFold } from '../enterprise/server/recipes/migrations/fold-github-2026-12.mjs'
import { CATALOG, LISTED_CATALOG, manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { triggerOn, validateManifest, publicManifest } from '../enterprise/common/recipes/manifest.mjs'
import { INFRA_PROVIDER_IDS, providerOfType } from '../enterprise/common/recipes/infra-providers.mjs'
import { RECIPE_MODULES, VENDOR_FACTORIES } from '../enterprise/server/recipes/index.mjs'
import { groupCatalog } from '../enterprise/client/recipes/recipesModel.mjs'
import { FILES, PR_REFUNDS, REPO as ACME } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const REPO = 'acme/ops'

// A repository's infrastructure: Terraform on DigitalOcean (prod and staging) and Hetzner, an AWS bucket,
// Kubernetes manifests, docker-compose, a deploy workflow and a Dockerfile.
const INFRA_FILES = Object.freeze({
  'infra/envs/prod/main.tf': `
resource "digitalocean_vpc" "main" {
  name   = "prod-net"
  region = "nyc3"
}
resource "digitalocean_kubernetes_cluster" "k8s" {
  name     = "prod-cluster"
  region   = "nyc3"
  version  = "1.31.1-do.0"
  vpc_uuid = digitalocean_vpc.main.id
}
resource "digitalocean_database_cluster" "pg" {
  name                 = "prod-pg"
  engine               = "pg"
  region               = "nyc3"
  size                 = "db-s-1vcpu-1gb"
  private_network_uuid = digitalocean_vpc.main.id
}
resource "digitalocean_database_cluster" "cache" {
  name   = "prod-redis"
  engine = "redis"
  region = "nyc3"
}
resource "digitalocean_loadbalancer" "web" {
  name   = "prod-lb"
  region = "nyc3"
  droplet_ids = [digitalocean_droplet.bastion.id]
}
resource "digitalocean_droplet" "bastion" {
  name   = "bastion"
  size   = "s-1vcpu-1gb"
  region = "nyc3"
  # a secret never read: password = "hunter2"
  user_data = "\${var.cloud_init}"
}
`,
  'infra/envs/staging/main.tf': 'resource "digitalocean_droplet" "web" {\n  name   = "staging-web"\n  region = "ams3"\n}\n',
  'infra/hetzner.tf': 'resource "hcloud_server" "worker" {\n  name        = "worker-1"\n  server_type = "cx22"\n  location    = "fsn1"\n}\nresource "hcloud_volume" "data" {\n  name = "worker-data"\n  size = 50\n}\n',
  'infra/aws.tf': 'resource "aws_s3_bucket" "assets" {\n  bucket = "acme-assets"\n}\n',
  'k8s/app.yaml': `apiVersion: v1
kind: Namespace
metadata:
  name: shop
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: shop
spec:
  replicas: 3
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
        - name: api
          image: ghcr.io/acme/api:1.2.3
      volumes:
        - name: files
          persistentVolumeClaim:
            claimName: uploads
---
apiVersion: v1
kind: Service
metadata:
  name: api
  namespace: shop
spec:
  selector:
    app: api
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: web
  namespace: shop
spec:
  rules:
    - host: shop.acme.com
      http:
        paths:
          - path: /
            backend:
              service:
                name: api
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: uploads
  namespace: shop
spec:
  resources:
    requests:
      storage: 10Gi
`,
  'docker-compose.yml': 'services:\n  app:\n    build: .\n  db:\n    image: postgres:16\n',
  'Dockerfile': 'FROM node:22-alpine\nEXPOSE 3000\nCMD ["node", "server.js"]\n',
  '.github/workflows/deploy.yml': `name: Deploy
on:
  push:
    branches: [main]
  workflow_dispatch:
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/build-push-action@v6
        with:
          push: true
          tags: ghcr.io/acme/api:\${{ github.sha }}
  deploy:
    needs: build
    environment: production
    runs-on: ubuntu-latest
    steps:
      - uses: digitalocean/action-doctl@v2
      - run: kubectl apply -f k8s/
`,
  '.github/workflows/test.yml': 'name: Test\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n',
  'src/index.js': 'export const x = 1\n',
})

function world(files = INFRA_FILES) {
  const github = createFakeGithub({ now: () => NOW })
  const root = github.addRepo(REPO, { files })
  return { github, root, ledger: memoryLedger() }
}
const slate = (out, role, key) => out.desired.slates.find((s) => s.role === role && (key === undefined || s.key === key))
const short = (key) => `${key}`.split(':').pop()

/** A stubbed clouds vendor: what each provider lists. */
function clouds(answers, calls = []) {
  return Object.freeze({
    list: async (request) => {
      calls.push(request)
      const a = answers[request.provider]
      if (a instanceof Error) throw a
      return a ? { provider: request.provider, ...a } : { provider: request.provider, ok: false, error: 'sign_in_needed' }
    },
  })
}

// ---- manifests, catalog, library --------------------------------------------------------------

test('two GitHub recipes are offered under Map; the folded ones stay for older instances but are not listed', () => {
  const code = manifestFor('github-architecture')
  const infraM = manifestFor('github-infrastructure')
  for (const m of [code, infraM]) assert.equal(validateManifest(m), null, m.id)
  assert.deepEqual([code.label, code.version, infraM.label], ['Living architecture: code', 2, 'Living architecture: infrastructure'])
  assert.equal(manifestFor('github-pr-impact').listed, false)
  assert.equal(manifestFor('github-mermaid-sync').listed, false)
  assert.deepEqual(LISTED_CATALOG.filter((m) => m.integration === 'github' && m.id.startsWith('github-')).map((m) => m.id), ['github-architecture', 'github-infrastructure'])
  assert.ok(CATALOG.some((m) => m.id === 'github-pr-impact'), 'kept for the instances made before')
  const groups = groupCatalog(CATALOG.map((m) => ({ ...publicManifest(m), connected: true })))
  assert.deepEqual(groups.find((g) => g.integration === 'github').recipes.map((r) => r.id).filter((id) => id.startsWith('github-')).sort(), ['github-architecture', 'github-infrastructure'], 'the picker hides what is not listed')
  assert.ok(RECIPE_MODULES.some((m) => m.manifest.id === 'github-infrastructure'))
  assert.ok(VENDOR_FACTORIES.some((f) => f.name === 'cloudsVendorFactory'))
  // infrastructure: read-only, no agent tokens, the clouds only when asked for
  assert.deepEqual(infraM.writes, [])
  assert.deepEqual(infraM.cost.tokensPerRun, [0, 0])
  // DELIBERATE CHANGE (owner decision 2026-12-06): this used to assert no public view. The owner wants
  // infrastructure to match the code recipe: the same "Anyone with the link can view the architecture"
  // setting, same words, same choices, same default (on for public repositories, off for private ones).
  const infraView = infraM.configSchema.properties.publicView
  const codeView = code.configSchema.properties.publicView
  assert.ok(infraView, 'infrastructure has the link setting')
  assert.deepEqual([infraView.type, infraView.enum, infraView.default, infraView.title, infraView['x-slatebox-labels']], [codeView.type, codeView.enum, codeView.default, codeView.title, codeView['x-slatebox-labels']])
  assert.equal(infraView.default, 'public-repos')
  assert.match(infraView.description, /status slate, the runtime map and Drift stay with your team/)
  assert.deepEqual(infraM.optional, { clouds: { scopes: ['read'], when: 'live' } })
  assert.deepEqual(infraM.configSchema.properties.live.items.properties.provider.enum, ['digitalocean', 'ovhcloud', 'vultr', 'hetzner', 'aws', 'gcp', 'azure', 'linode', 'scaleway', 'kubernetes'])
  assert.deepEqual(INFRA_PROVIDER_IDS, infraM.configSchema.properties.live.items.properties.provider.enum, 'every cloud may be named; whether Connect is on is the server\'s to say (recipe-infra-providers-wired.test.mjs)')
  assert.equal(providerOfType('hcloud_server'), 'hetzner')
})

test('a trigger gated on a switch: no run is queued while it is off', () => {
  const m = manifestFor('github-architecture')
  const pr = { kind: 'vendor', event: 'github.pull_request' }
  assert.equal(triggerOn(m, { config: { prComments: true } }, pr), true)
  assert.equal(triggerOn(m, { config: { prComments: false } }, pr), false)
  assert.equal(triggerOn(m, { config: {} }, pr), true, 'the schema default: on')
  assert.equal(triggerOn(m, { config: { prComments: false } }, { kind: 'vendor', event: 'github.push' }), true, 'a push is never gated')
  assert.match(validateManifest({ ...m, triggers: [{ kind: 'manual', when: 'repos' }] }), /yes\/no settings/)
  assert.match(validateManifest({ ...m, listed: 'no' }), /listed is true or false/)
})

// ---- the files -------------------------------------------------------------------------------

test('infrastructure files as names only: Terraform attributes that say where and what, never a value that could be a secret', () => {
  assert.ok(infraPath('infra/main.tf') && infraPath('.github/workflows/deploy.yml') && infraPath('k8s/app.yaml') && infraPath('Dockerfile'))
  assert.ok(!infraPath('src/index.js') && !infraPath('node_modules/x/main.tf') && !infraPath('pnpm-lock.yaml'))
  const tf = terraformFacts('infra/envs/prod/main.tf', INFRA_FILES['infra/envs/prod/main.tf']).terraform
  const bastion = tf.find((b) => b.id === 'digitalocean_droplet.bastion')
  assert.deepEqual(bastion.attrs, { name: 'bastion', size: 's-1vcpu-1gb', region: 'nyc3' })
  assert.ok(!JSON.stringify(tf).includes('hunter2') && !JSON.stringify(tf).includes('cloud_init'))
  assert.deepEqual(tf.find((b) => b.id === 'digitalocean_kubernetes_cluster.k8s').refs, ['digitalocean_vpc.main'])
  const wf = workflowFacts('.github/workflows/deploy.yml', INFRA_FILES['.github/workflows/deploy.yml']).workflow
  assert.deepEqual(wf.triggers, [{ kind: 'push', branches: ['main'] }, { kind: 'workflow_dispatch' }])
  assert.deepEqual(wf.jobs.map((j) => [j.id, j.env ?? null, j.builds, j.images, j.targets, j.needs]), [
    ['build', null, true, ['ghcr.io/acme/api'], [], []],
    ['deploy', 'production', false, [], ['digitalocean', 'kubernetes'], ['build']],
  ])
  assert.deepEqual(workflowFacts('.github/workflows/test.yml', INFRA_FILES['.github/workflows/test.yml']), {}, 'a workflow that ships nothing is not a deploy')
  assert.deepEqual(Object.keys(infraFacts('k8s/app.yaml', INFRA_FILES['k8s/app.yaml'])), ['k8s'])
  assert.deepEqual([envOfPath('infra/envs/prod/main.tf'), envOfPath('k8s/overlays/staging/x.yaml'), envOfPath('deploy/k8s/x.yaml'), envOfPath('infra/main.tf')], ['prod', 'staging', null, null])
})

// Dogfood 2026-12-06: Slatebox's own selfhost-image.yml pushes by digest (outputs: name=${{ env.REPOSITORY }})
// and then makes the index with docker buildx imagetools create -t "$REPOSITORY:$VERSION"; the image and
// its registry were missing from How it ships.
test('an image named through the workflow env: build-push-action outputs and buildx imagetools create', () => {
  const yaml = `name: Self-host image
on:
  push:
    tags: ['v*']
env:
  REPOSITORY: ghcr.io/acme/app
  TAG: \${{ github.ref_name }}
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: docker/build-push-action@v7
        with:
          outputs: type=image,name=\${{ env.REPOSITORY }},push-by-digest=true,name-canonical=true,push=true
      - uses: docker/build-push-action@v7
        with:
          outputs: type=image,name=registry.example.com/never/pushed,push=false
  manifest:
    needs: publish
    runs-on: ubuntu-latest
    env:
      VERSION: \${{ needs.publish.outputs.version }}
    steps:
      - run: |
          docker buildx imagetools create -t "$REPOSITORY:$VERSION" "$REPOSITORY@$amd64" "$REPOSITORY@$arm64"
      - run: docker push "\${UNKNOWN}:$TAG"
`
  const wf = workflowFacts('.github/workflows/selfhost-image.yml', yaml).workflow
  assert.deepEqual(wf.jobs.map((j) => [j.id, j.builds, j.images]), [
    ['publish', true, ['ghcr.io/acme/app']],
    ['manifest', false, ['ghcr.io/acme/app']],
  ], 'the env names the image; an output that does not push and an unknown variable name nothing')
})

test('the model: resources by band and environment, networks as frames, the cluster with its namespaces, the deploy workflow', () => {
  const facts = Object.fromEntries(Object.entries(INFRA_FILES).map(([p, t]) => [p, infraFacts(p, t)]).filter(([, f]) => Object.keys(f).length))
  const m = buildInfraModel({ repo: REPO, sha: 'abc', facts })
  const byName = Object.fromEntries(m.resources.map((r) => [r.name, r]))
  assert.deepEqual([byName['prod-cluster'].kind, byName['prod-cluster'].env, byName['prod-cluster'].network], ['cluster', 'prod', 'res:acme/ops:prod/digitalocean_vpc.main'])
  assert.deepEqual([byName['prod-redis'].kind, byName['prod-redis'].role], ['cache', 'cache'], 'a managed Redis is a cache')
  assert.deepEqual([byName['worker-1'].provider, byName['worker-1'].size, byName['worker-1'].region], ['hetzner', 'cx22', 'fsn1'])
  assert.equal(byName['acme-assets'].icon, 'aws-icons/simple-storage-service', 'AWS drawn with its own icon')
  assert.deepEqual(m.envs, ['prod', 'staging'])
  assert.equal(m.clusters.length, 1)
  assert.equal(m.clusters[0].name, 'prod-cluster', 'the manifests go on the one cluster Terraform declares')
  assert.deepEqual(Object.keys(m.clusters[0].namespaces), ['shop'])
  assert.deepEqual(m.clusters[0].hosts, ['shop.acme.com'])
  assert.deepEqual(m.clusters[0].edges.map((e) => `${short(e.from).split('/').slice(1).join('/')}->${short(e.to).split('/').slice(1).join('/')}`).sort(), ['Deployment/api->PersistentVolumeClaim/uploads', 'Ingress/web->Service/api', 'Service/api->Deployment/api'])
  assert.deepEqual(m.deploys.map((d) => d.name), ['Deploy'])
  assert.ok(m.resources.some((r) => r.source === 'compose' && r.kind === 'database'), 'compose: its database')
})

// ---- the run ---------------------------------------------------------------------------------

test('a first run: one tarball of infrastructure files, the overview, the cluster, how it ships; every box by its role, never a plain rectangle', async () => {
  const w = world()
  const { ctx, events, state } = createTestContext({ github: w.github, config: { repos: [REPO] }, ledger: w.ledger, now: () => NOW })
  const out = await infra.run(ctx)
  assert.deepEqual(w.github.calls.map((c) => `${c.method} ${c.path}`), [`GET /repos/${REPO}`, `GET /repos/${REPO}/branches/main`, `GET /repos/${REPO}/tarball/${w.root}`])
  assert.deepEqual(out.desired.slates.map((s) => `${s.role}:${s.key}`), [`infra-overview:${REPO}`, 'infra-cluster:cl:acme/ops:prod/digitalocean_kubernetes_cluster.k8s', `infra-deploys:${REPO}`])
  assert.deepEqual(out.desired.drop, ['infra-runtime/runtime', 'infra-drift/drift'], 'one repository and no cloud: no runtime map, no drift board')
  assert.deepEqual(out.writes, [])
  const overview = slate(out, 'infra-overview')
  assert.equal(overview.name, 'Infrastructure — ops')
  assert.deepEqual(overview.folder.map((f) => f.name), ['Infrastructure', 'ops'])
  assert.equal(overview.graph.layout, 'c4')
  const all = out.desired.slates.flatMap((s) => s.graph?.nodes || [])
  // each by its role's look: its shape and an icon (the role's, or the vendor's own picture), never a bare box
  assert.ok(all.every((n) => n.role && n.icon && n.shape && n.colors?.borderWidth === 2), 'role looks, never plain rectangles')
  assert.ok(all.filter((n) => n.shape === 'rectangle').every((n) => n.role === 'container'), 'a rectangle only as the container role draws it, with its icon')
  const node = (text) => overview.graph.nodes.find((n) => n.text.split('\n')[0].replace(/ ›$/, '') === text)
  assert.equal(node('prod-pg').shape.name, 'cylinder')
  assert.equal(node('prod-pg').tier, 2, 'data band')
  assert.equal(node('shop.acme.com').tier, 0, 'a way in')
  assert.equal(node('prod-cluster').tier, 1)
  assert.deepEqual(node('prod-cluster').link, { slate: { role: 'infra-cluster', key: 'cl:acme/ops:prod/digitalocean_kubernetes_cluster.k8s' } }, 'the cluster box drills down')
  assert.equal(node('acme-assets').icon.vendor, 'pack:aws-icons/simple-storage-service')
  assert.match(node('worker-1').text, /^worker-1\nserver · Hetzner Cloud · fsn1 · cx22$/)
  // (the docker-compose file is a stack named by its folder, a frame round its services: 2026-12-05)
  assert.deepEqual(overview.graph.frames.map((f) => [f.text, f.parent ?? null]), [['Production', null], ['Staging', null], ['prod-net (network)', 'env:prod'], ['Ops stack', null]])
  assert.ok(overview.notes.some((n) => n.key === 'crumb:0' && n.link.slate.role === 'infra-deploys'))
  // the legend card keeps one link: the drill line, never dropped (dogfood 2026-12-06)
  assert.deepEqual(legendCard(overview.notes).link, { slate: { role: 'infra-deploys', key: REPO } })
  const cluster = slate(out, 'infra-cluster')
  assert.deepEqual(cluster.graph.frames.map((f) => f.text), ['shop (namespace)'])
  assert.ok(cluster.graph.nodes.every((n) => n.icon?.vendor?.startsWith('pack:kubernetes-icons/')), 'Kubernetes objects with the project\'s own icons')
  assert.deepEqual(cluster.notes.find((n) => n.key === 'crumb:0').link, { slate: { role: 'infra-overview', key: REPO } })
  assert.deepEqual(legendCard(cluster.notes).link, { slate: { role: 'infra-overview', key: REPO } })
  const ships = slate(out, 'infra-deploys')
  assert.deepEqual(legendCard(ships.notes).link, { slate: { role: 'infra-overview', key: REPO } }, 'Up opens the overview')
  const text = (k) => ships.graph.nodes.find((n) => n.key === k)?.text
  assert.equal(text('wf:acme/ops:.github/workflows/deploy.yml#on'), 'Deploy\nOn push to main, by hand')
  assert.equal(text('reg:GitHub Container Registry'), 'GitHub Container Registry\ncontainer registry')
  assert.ok(ships.graph.edges.some((e) => e.to === 'target:kubernetes:production' && e.label === 'deploys'))
  assert.deepEqual(events.map((e) => e.event), ['infrastructure.updated'])
  // the same commit again: no call past the head, nothing emitted
  const again = createTestContext({ github: w.github, config: { repos: [REPO] }, ledger: w.ledger, now: () => NOW + 60000, cursor: state.cursor })
  const calls = w.github.calls.length
  await infra.run(again.ctx)
  assert.equal(w.github.calls.length - calls, 2, 'head only')
  assert.deepEqual(again.events, [])
})

test('a push changing one Terraform file reads only that file; a removed cluster\'s slate goes', async () => {
  const w = world()
  const one = createTestContext({ github: w.github, config: { repos: [REPO] }, ledger: w.ledger, now: () => NOW })
  await infra.run(one.ctx)
  const sha = w.github.commit(REPO, { changes: { 'infra/hetzner.tf': 'resource "hcloud_server" "worker" {\n  name = "worker-2"\n}\n', 'k8s/app.yaml': null } })
  const two = createTestContext({ github: w.github, config: { repos: [REPO] }, ledger: w.ledger, cursor: one.state.cursor, trigger: { kind: 'vendor', event: 'github.push', repo: REPO }, now: () => NOW + 60000 })
  const before = w.github.calls.length
  const out = await infra.run(two.ctx)
  const gets = w.github.calls.slice(before).map((c) => c.path)
  assert.ok(gets.some((p) => p.includes('/compare/')) && !gets.some((p) => p.includes('/tarball/')), 'compare and contents, no tarball')
  assert.ok(!slate(out, 'infra-cluster'))
  assert.ok(out.desired.drop.includes('infra-cluster/cl:acme/ops:prod/digitalocean_kubernetes_cluster.k8s'))
  assert.ok(slate(out, 'infra-overview').graph.nodes.some((n) => n.text.startsWith('worker-2\n')))
  assert.equal(w.ledger.rows.get(`facts:${REPO}`).data.sha, sha)
})

test('clouds connected: what runs is checked against the repository, drift marked on the box and on the board; a cloud that does not answer calls nothing missing', async () => {
  const w = world()
  const calls = []
  const answers = {
    digitalocean: { ok: true, kinds: ['cluster', 'database', 'loadbalancer', 'server', 'network'], resources: [
      { id: '1', kind: 'cluster', name: 'prod-cluster', region: 'nyc3' },
      { id: '2', kind: 'database', name: 'prod-pg', region: 'nyc3' },
      { id: '3', kind: 'database', name: 'prod-redis', region: 'nyc3', status: 'online' },
      { id: '4', kind: 'loadbalancer', name: 'prod-lb' },
      { id: '5', kind: 'server', name: 'bastion' },
      { id: '6', kind: 'server', name: 'old-jumpbox', region: 'nyc1' },
      { id: '7', kind: 'network', name: 'default-nyc3' },
      { id: '8', kind: 'network', name: 'prod-net' },
    ] },
    hetzner: new Error('down'),
  }
  const config = { repos: [REPO], live: [{ provider: 'digitalocean' }, { provider: 'hetzner', regions: ['fsn1'] }] }
  const { ctx, events, log, state } = createTestContext({ github: w.github, config, ledger: w.ledger, now: () => NOW })
  ctx.vendor = { ...ctx.vendor, clouds: clouds(answers, calls) }
  const out = await infra.run(ctx)
  assert.deepEqual(calls.map((c) => c.provider), ['digitalocean', 'hetzner'])
  const board = slate(out, 'infra-drift')
  const cards = board.boards[0].cards.map((c) => [c.lane, c.label])
  assert.deepEqual(cards, [
    ['missing', 'staging-web (server, DigitalOcean)'],
    ['unmanaged', 'old-jumpbox (server, DigitalOcean)'],
  ], 'staging-web is declared and not running; old-jumpbox runs in no repository; Hetzner said nothing, so worker-1 is not called missing')
  assert.ok(log.some((l) => l.code === 'cloud_unanswered' && /hetzner/.test(l.msg)))
  const overview = slate(out, 'infra-overview')
  const runtime = slate(out, 'infra-runtime')
  assert.ok(runtime, 'clouds connected: the runtime map, with one repository too')
  const staging = runtime.graph.nodes.find((n) => n.text.startsWith('staging-web\n'))
  assert.match(staging.text, /\nIn the repo, not running$/)
  assert.equal(staging.colors.borderStyle, 'dashed')
  assert.deepEqual(runtime.graph.frames.find((f) => f.key === 'live:unmanaged').members.length, 1, 'and it shows what runs in no repository')
  assert.equal(runtime.notes.find((n) => n.key === 'live').text, 'Checked against what runs in DigitalOcean')
  // the overview is the repository's own files, the same with a cloud connected as without
  const alone = createTestContext({ github: w.github, config: { repos: [REPO] }, ledger: memoryLedger(), now: () => NOW })
  assert.deepEqual(overview, slate(await infra.run(alone.ctx), 'infra-overview'))
  assert.deepEqual(events.filter((e) => e.event === 'infrastructure.drift_found').map((e) => e.data.name).sort(), ['old-jumpbox', 'staging-web'])
  // the jump box is deleted: its drift clears; on a push, the cloud's answer is reused while fresh
  answers.digitalocean.resources = answers.digitalocean.resources.filter((r) => r.name !== 'old-jumpbox')
  const two = createTestContext({ github: w.github, config, ledger: w.ledger, cursor: state.cursor, now: () => NOW + 3600000 })
  two.ctx.vendor = { ...two.ctx.vendor, clouds: clouds(answers, calls) }
  await infra.run(two.ctx)
  assert.deepEqual(two.events.filter((e) => e.event === 'infrastructure.drift_cleared').map((e) => e.data.provider), ['digitalocean'])
  const three = createTestContext({ github: w.github, config, ledger: w.ledger, cursor: two.state.cursor, trigger: { kind: 'vendor', event: 'github.push', repo: REPO }, now: () => NOW + 3600000 + 60000 })
  three.ctx.vendor = { ...three.ctx.vendor, clouds: clouds(answers, calls) }
  const n = calls.length
  await infra.run(three.ctx)
  assert.deepEqual(calls.slice(n).map((c) => c.provider), ['hetzner'], 'DigitalOcean\'s answer is under 30 minutes old: reused on a push')
  // disconnected: the next look keeps nothing of what it answered before; one that is only down keeps it
  const look = async (now) => {
    const four = createTestContext({ github: w.github, config, ledger: w.ledger, cursor: three.state.cursor, now: () => now })
    four.ctx.vendor = { ...four.ctx.vendor, clouds: clouds(answers, calls) }
    await infra.run(four.ctx)
    return JSON.stringify(await four.ctx.ledger.get('live:digitalocean'))
  }
  answers.digitalocean = new Error('down')
  assert.match(await look(NOW + 2 * 3600000), /prod-cluster/)
  delete answers.digitalocean
  assert.doesNotMatch(await look(NOW + 3 * 3600000), /prod-/)
})

test('findDrift matches by provider, kind and name as people write them', () => {
  const m = { repo: 'a/b', resources: [{ key: 'res:a/b:x', source: 'tf', provider: 'hetzner', kind: 'server', name: 'Worker_1', tfName: 'worker' }] }
  const d = findDrift([m], [{ provider: 'hetzner', ok: true, kinds: ['server'], resources: [{ id: 9, kind: 'server', name: 'worker-1' }] }])
  assert.deepEqual(d.items, [])
  assert.equal(d.matched.get('res:a/b:x').id, 9)
})

// ---- the clouds, read-only -------------------------------------------------------------------

test('only reads are ever called: by annotation, else by name; a write is refused whatever it says', () => {
  assert.equal(isReadTool({ name: 'droplet-list' }), true)
  assert.equal(isReadTool({ name: 'list_instances' }), true)
  assert.equal(isReadTool({ name: 'droplet-delete' }), false)
  assert.equal(isReadTool({ name: 'droplet-power-off', annotations: { readOnlyHint: true } }), false, 'a name that changes something is never called')
  assert.equal(isReadTool({ name: 'cluster-get', annotations: { destructiveHint: true } }), false)
  assert.equal(isReadTool({ name: 'inventory', annotations: { readOnlyHint: true } }), true)
  assert.equal(isReadTool({ name: 'droplet-create' }), false)
  assert.equal(kindOfTool('droplet-list'), 'server')
  assert.equal(kindOfTool('database-cluster-list'), 'database')
  assert.equal(kindOfTool('doks-list-clusters'), 'cluster')
  assert.equal(kindOfTool('droplet-list-snapshots'), null, 'one resource\'s parts are not the list')
  assert.equal(kindOfTool('lb-list'), 'loadbalancer')
})

test('an MCP server: each kind listed once by a read tool with no required argument; writes never called', async () => {
  const called = []
  const tools = [
    { name: 'droplet-list', inputSchema: { type: 'object', properties: { Page: {} } } },
    { name: 'droplet-delete', annotations: { destructiveHint: true } },
    { name: 'droplet-create' },
    { name: 'doks-list-clusters' },
    { name: 'doks-get-cluster', inputSchema: { required: ['ClusterID'] } },
    { name: 'database-cluster-list', annotations: { readOnlyHint: true } },
  ]
  const answers = {
    'droplet-list': { content: [{ type: 'text', text: JSON.stringify({ droplets: [{ id: 1, name: 'web-1', region: { slug: 'nyc3' }, status: 'active', password: 'x' }] }) }] },
    'doks-list-clusters': { structuredContent: { clusters: [{ id: 'c1', name: 'prod' }] } },
    'database-cluster-list': { content: [{ type: 'text', text: JSON.stringify([{ id: 'd', name: 'pg', engine: 'pg' }, { id: 'r', name: 'cache', engine: 'valkey' }]) }] },
  }
  const out = await readMcp({ listTools: async () => tools, callTool: async (name, args) => { called.push([name, args]); return answers[name] } })
  assert.deepEqual(called.map((c) => c[0]).sort(), ['database-cluster-list', 'doks-list-clusters', 'droplet-list'])
  assert.ok(called.every(([, args]) => JSON.stringify(args) === '{}'))
  assert.deepEqual([...out.resources].sort((a, b) => (a.id < b.id ? -1 : 1)), [
    { id: '1', kind: 'server', name: 'web-1', region: 'nyc3', status: 'active' },
    { id: 'c1', kind: 'cluster', name: 'prod', region: null, status: null },
    { id: 'd', kind: 'database', name: 'pg', region: null, status: null },
    { id: 'r', kind: 'cache', name: 'cache', region: null, status: null },
  ])
  assert.ok(!JSON.stringify(out).includes('password'), 'names only')
})

test('DigitalOcean\'s router: find_tools for each kind, invoke_tool only with a read it found', async () => {
  const called = []
  const out = await readMcp({
    listTools: async () => [{ name: 'find_tools', inputSchema: { properties: { query: {} } } }, { name: 'retrieve_schema' }, { name: 'invoke_tool', inputSchema: { properties: { name: {}, arguments: {} } } }],
    callTool: async (name, args) => {
      called.push([name, args])
      if (name === 'find_tools') return { structuredContent: { tools: /droplets/.test(args.query) ? [{ name: 'droplets.droplet-delete' }, { name: 'droplets.droplet-list' }] : [] } }
      return { content: [{ type: 'text', text: JSON.stringify({ droplets: [{ id: 1, name: 'web-1' }] }) }] }
    },
  }, { router: true, kinds: ['server', 'database'] })
  assert.deepEqual(called.filter(([n]) => n === 'invoke_tool').map(([, a]) => a), [{ name: 'droplets.droplet-list', arguments: {} }])
  assert.deepEqual(out.kinds, ['server'])
  assert.equal(out.resources[0].name, 'web-1')
})

test('Hetzner: GET pages of each list, filtered to the regions picked', async () => {
  const paths = []
  const out = await readHetzner(async (path) => {
    paths.push(path)
    if (path.startsWith('/servers') && path.endsWith('page=1')) return { servers: [{ id: 1, name: 'worker-1', datacenter: { location: { name: 'fsn1' } }, status: 'running' }, { id: 2, name: 'far', datacenter: { location: { name: 'ash' } } }], meta: { pagination: { next_page: 2 } } }
    if (path.startsWith('/servers')) return { servers: [{ id: 3, name: 'worker-2', datacenter: { location: { name: 'fsn1' } } }], meta: { pagination: { next_page: null } } }
    return { [path.slice(1).split('?')[0]]: [] }
  }, { regions: ['fsn1'] })
  assert.deepEqual(out.resources.map((r) => r.name), ['worker-1', 'worker-2'])
  assert.ok(paths.every((p) => /^\/[a-z_]+\?per_page=50&page=\d$/.test(p)))
  assert.deepEqual(resourcesIn({ content: [{ type: 'text', text: 'not json' }] }, 'server'), [])
})

test('the clouds vendor: a key is checked with one read, sealed, never shown; no token answers "connect again"; OVHcloud by area', async () => {
  const saved = new Map()
  const reads = []
  const sessions = []
  const vendor = createCloudsVendor({
    tokenFor: async (userId, address) => saved.get(`${userId} ${address}`) || null,
    saveKey: async (userId, address, token) => saved.set(`${userId} ${address}`, token),
    removeKey: async (userId, address) => saved.delete(`${userId} ${address}`),
    hasCredential: async (userId, address) => saved.has(`${userId} ${address}`),
    mcpSession: async (address, token, fn) => {
      sessions.push(address)
      return fn({ listTools: async () => [{ name: 'list_instances' }], callTool: async () => ({ structuredContent: { instances: [{ id: 'i', name: 'vm' }] } }) })
    },
    restGet: async (url, token) => {
      reads.push(url)
      if (token !== 'good-token-0123456789abcdef') throw Object.assign(new Error('no'), { status: 401 })
      return { servers: [], meta: { pagination: {} } }
    },
  })
  await assert.rejects(vendor.connectKey('u1', 'hetzner', 'short'), { code: 'invalid_key' })
  await assert.rejects(vendor.connectKey('u1', 'hetzner', 'wrong-token-0123456789abcdef'), { code: 'invalid_key' })
  await assert.rejects(vendor.connectKey('u1', 'digitalocean', 'good-token-0123456789abcdef'), { code: 'invalid_request' }, 'an MCP cloud signs in on its own page')
  assert.deepEqual(await vendor.connectKey('u1', 'hetzner', 'good-token-0123456789abcdef'), { connected: true })
  const listed = (await vendor.connections('u1')).filter((o) => ['digitalocean', 'ovhcloud', 'vultr', 'hetzner'].includes(o.value))
  assert.deepEqual(listed.map((o) => [o.value, o.connected, o.connectUrl ?? null]), [
    ['digitalocean', false, '/integrations?connect=digitalocean'],
    ['ovhcloud', false, '/integrations?connect=ovhcloud'],
    ['vultr', false, '/integrations?connect=vultr'],
    ['hetzner', true, null],
  ])
  assert.ok(!JSON.stringify(listed).includes('good-token'), 'never shown back')
  const session = await vendor.session({ ownerId: 'u1' })
  assert.deepEqual(await session.list({ provider: 'vultr' }), { provider: 'vultr', ok: false, error: 'sign_in_needed' })
  saved.set('u1 https://mcp.us.ovhcloud.com/mcp', 'ovh-token')
  const ovh = await session.list({ provider: 'ovhcloud', regions: ['us'] })
  assert.deepEqual([ovh.ok, sessions, ovh.resources[0].region], [true, ['https://mcp.us.ovhcloud.com/mcp'], 'us'])
  assert.deepEqual(await session.list({ provider: 'aws' }), { provider: 'aws', ok: false, error: 'not_set_up' }, 'a registry cloud with no registry here is not read')
  assert.deepEqual(await session.list({ provider: 'nimbus' }), { provider: 'nimbus', ok: false, error: 'unknown_provider' })
  await vendor.disconnect('u1', 'hetzner')
  assert.equal(saved.has('u1 https://api.hetzner.cloud/v1'), false)
})

// ---- Living architecture: code ---------------------------------------------------------------

function acme() {
  const github = createFakeGithub()
  github.addRepo(ACME, { files: FILES })
  github.repos.get(ACME).branches.set('refunds', github.repos.get(ACME).branches.get('main'))
  github.commit(ACME, { branch: 'refunds', changes: PR_REFUNDS, message: 'Add refunds API' })
  github.openPull(ACME, { number: 482, title: 'Add refunds API', body: 'Refunds.', head: 'refunds' })
  return { github, ledger: memoryLedger() }
}

test('Living architecture: code on a pull request: the slate and one comment, in the names of its own spec, from the facts it keeps', async () => {
  const w = acme()
  const first = createTestContext({ github: w.github, config: { repos: [ACME], labels: false }, ledger: w.ledger, now: () => NOW })
  const drawn = await code.run(first.ctx)
  assert.ok(!drawn.desired.slates.some((s) => s.role === 'service-map'), 'no service map: it is the infrastructure recipe\'s runtime map now')
  const pr = { kind: 'vendor', event: 'github.pull_request', repo: ACME, number: 482, action: 'opened' }
  const calls = w.github.calls.length
  const run = createTestContext({ github: w.github, config: { repos: [ACME], labels: false, pullRequests: { summary: false } }, ledger: w.ledger, trigger: pr, cursor: first.state.cursor, now: () => NOW + 1000 })
  const out = await code.run(run.ctx)
  assert.deepEqual(out.desired.slates.map((s) => `${s.role}:${s.key}`), [`pr:${ACME}#482`])
  assert.deepEqual(out.writes.map((x) => [x.kind, x.key]), [['github.pr_comment', `pr-comment:${ACME}#482`]])
  assert.equal(out.writes[0].body.marker, 'pr-impact:inst-1')
  assert.ok(!w.github.calls.slice(calls).some((c) => c.path.includes('/tarball/')), 'the base is the facts kept at the head it drew: no second scan')
  const spec = w.ledger.rows.get(`spec:${ACME}`).data
  const names = new Set(spec.elements.map((e) => e.name))
  assert.ok(out.desired.slates[0].graph.nodes.filter((n) => /^(cmp|ctr):/.test(n.key)).every((n) => names.has(n.text.split('\n')[0])), 'the parts are named as the architecture\'s slates name them')
  assert.ok(run.events.some((e) => e.event === 'pr_impact.ready'))
  // switched off: nothing drawn, nothing proposed
  const off = createTestContext({ github: w.github, config: { repos: [ACME], prComments: false }, ledger: w.ledger, trigger: pr, now: () => NOW + 2000 })
  const none = await code.run(off.ctx)
  assert.deepEqual([none.desired.slates, none.writes], [[], []])
  // a Pull request impact folded into it keeps editing the comment it posted
  const folded = createTestContext({ github: w.github, config: { repos: [ACME], pullRequests: { summary: false } }, ledger: memoryLedger(), trigger: pr, cursor: { prMarker: 'old-pr-instance' }, now: () => NOW + 3000 })
  const again = await code.run(folded.ctx)
  assert.equal(again.writes[0].body.marker, 'pr-impact:old-pr-instance')
})

// ---- the migration ---------------------------------------------------------------------------

function memoryCollection(docs = []) {
  const rows = docs.map((d) => structuredClone(d))
  const matches = (d, q) => Object.entries(q).every(([k, v]) => {
    const value = k.split('.').reduce((o, p) => o?.[p], d)
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('$nin' in v) return !v.$nin.includes(value)
      if ('$in' in v) return v.$in.includes(value)
      if ('$ne' in v) return value !== v.$ne
      if ('$lt' in v) return value < v.$lt
    }
    return value === v
  })
  const setPath = (d, path, value) => {
    const parts = path.split('.')
    let o = d
    for (const p of parts.slice(0, -1)) o = o[p] ??= {}
    o[parts.at(-1)] = value
  }
  const unsetPath = (d, path) => {
    const parts = path.split('.')
    const o = parts.slice(0, -1).reduce((x, p) => x?.[p], d)
    if (o) delete o[parts.at(-1)]
  }
  return {
    rows,
    find: (q) => ({ toArray: async () => rows.filter((d) => matches(d, q)).map((d) => structuredClone(d)) }),
    findOne: async (q) => structuredClone(rows.find((d) => matches(d, q)) ?? null),
    insertOne: async (d) => {
      if (rows.some((r) => r._id === d._id)) throw Object.assign(new Error('dup'), { code: 11000 })
      rows.push(structuredClone(d))
    },
    updateOne: async (q, u) => {
      const d = rows.find((r) => matches(r, q))
      if (!d) return { modifiedCount: 0 }
      for (const [k, v] of Object.entries(u.$set || {})) setPath(d, k, structuredClone(v))
      for (const k of Object.keys(u.$unset || {})) unsetPath(d, k)
      return { modifiedCount: 1 }
    },
    updateMany: async (q, u) => {
      for (const d of rows.filter((r) => matches(r, q))) for (const [k, v] of Object.entries(u.$set || {})) setPath(d, k, v)
    },
    deleteOne: async (q) => {
      const k = rows.findIndex((r) => matches(r, q))
      if (k >= 0) rows.splice(k, 1)
    },
    deleteMany: async (q) => {
      for (let k = rows.length - 1; k >= 0; k--) if (matches(rows[k], q)) rows.splice(k, 1)
    },
  }
}

test('the migration: Pull request impact folds into the same person\'s code recipe with its settings, comments and permission; others keep running; comments start off elsewhere', async () => {
  const instances = memoryCollection([
    { _id: 'code1', recipeId: 'github-architecture', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api'], views: { serviceMap: true, api: true } }, triggers: [{ kind: 'vendor', event: 'github.push', debounceMs: 120000 }], cursor: {} },
    { _id: 'pr1', recipeId: 'github-pr-impact', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api'], mode: 'comment', minFiles: 5 } },
    { _id: 'code2', recipeId: 'github-architecture', state: 'active', projectId: 'p2', ownerId: 'u2', config: { repos: ['zed/x'], views: { serviceMap: false } }, triggers: [{ kind: 'vendor', event: 'github.push' }] },
    { _id: 'pr2', recipeId: 'github-pr-impact', state: 'paused', projectId: 'p9', ownerId: 'u3', config: { repos: ['solo/y'] } },
    { _id: 'mm1', recipeId: 'github-mermaid-sync', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repo: 'acme/api' } },
  ])
  const grants = memoryCollection([{ _id: 'g1', instanceId: 'pr1', kind: 'github.pr_comment', revokedAt: null, scope: { repos: ['acme/api'] } }])
  const ledger = memoryCollection([{ _id: 'pr1:pr:x', instanceId: 'pr1' }])
  const out = await foldGithubRecipes({ instances, grants, ledger, clock: () => NOW })
  assert.deepEqual(out, { folded: [{ from: 'pr1', into: 'code1' }], kept: ['pr2'], updated: 1 })
  const c1 = instances.rows.find((d) => d._id === 'code1')
  assert.deepEqual([c1.config.prComments, c1.config.pullRequests, c1.cursor.prMarker, c1.config.views], [true, { mode: 'comment', minFiles: 5 }, 'pr1', { api: true }])
  assert.ok(c1.triggers.some((t) => t.event === 'github.pull_request'))
  assert.deepEqual(grants.rows.map((g) => [g._id, g.instanceId]), [['g1', 'code1']], 'the permission to comment moved with it')
  assert.equal(instances.rows.some((d) => d._id === 'pr1'), false)
  assert.equal(ledger.rows.length, 0)
  const c2 = instances.rows.find((d) => d._id === 'code2')
  assert.deepEqual([c2.config.prComments, c2.config.views, c2.triggers.length], [false, {}, 2], 'no comment starts without its person')
  assert.ok(instances.rows.some((d) => d._id === 'pr2') && instances.rows.some((d) => d._id === 'mm1'), 'the rest keep running')
  // again: nothing changes
  const twice = await foldGithubRecipes({ instances, grants, ledger, clock: () => NOW })
  assert.deepEqual(twice, { folded: [], kept: ['pr2'], updated: 0 })
  // once per database, under a lease
  const migrations = memoryCollection()
  assert.ok(await runFoldOnce({ migrations, instances, grants, clock: () => NOW }))
  assert.equal(await runFoldOnce({ migrations, instances, grants, clock: () => NOW }), null)
  assert.equal(migrations.rows[0].done, true)
})

// ---- review 2026-12-03: nothing called missing that the cloud's answer could not show -------------

test('a list that may go on past what came back calls nothing of its kind missing; what it did show still counts', () => {
  const m = { repo: 'a/b', resources: [
    { key: 'res:a/b:w', source: 'tf', provider: 'digitalocean', kind: 'server', name: 'web-99' },
    { key: 'res:a/b:pg', source: 'tf', provider: 'digitalocean', kind: 'database', name: 'pg-main' },
  ] }
  const page = Array.from({ length: 20 }, (_, k) => ({ id: k, kind: 'server', name: `web-${k}` }))
  const d = findDrift([m], [{ provider: 'digitalocean', ok: true, kinds: ['server', 'database'], partial: ['server'], resources: page }])
  assert.deepEqual(d.items.filter((x) => x.type === 'missing').map((x) => x.name), ['pg-main'], 'a whole list still finds what is missing')
  assert.equal(d.items.filter((x) => x.type === 'unmanaged').length, 20, 'what a page shows is really running')
  // a resource in a region the person did not pick for that cloud is not looked for there
  const h = { repo: 'a/b', resources: [{ key: 'res:a/b:far', source: 'tf', provider: 'hetzner', kind: 'server', name: 'far', region: 'ash' }, { key: 'res:a/b:near', source: 'tf', provider: 'hetzner', kind: 'server', name: 'near', region: 'fsn1' }] }
  const dh = findDrift([h], [{ provider: 'hetzner', ok: true, regions: ['fsn1'], kinds: ['server'], resources: [] }])
  assert.deepEqual(dh.items.map((x) => x.name), ['near'])
})

test('whether a list may go on: next pages, totals, full pages; the page size asked for where a tool takes one', () => {
  const text = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }] })
  assert.equal(listPartial(text({ droplets: [{ id: 1 }], links: { pages: { next: 'https://x/?page=2' } } }), 1), true)
  assert.equal(listPartial(text({ instances: [{ id: 1 }], meta: { total: 40 } }), 1), true)
  assert.equal(listPartial(text({ instances: [{ id: 1 }], meta: { total: 1, links: { next: '' } } }), 1), false)
  assert.equal(listPartial(text([{ id: 1 }, { id: 2 }]), 2), false, 'a short list with nothing more is whole')
  assert.equal(listPartial(text(Array.from({ length: 20 }, (_, k) => ({ id: k }))), 20), true, 'a full default page may be the first of more')
  assert.equal(listPartial(text({ items: Array.from({ length: 20 }, (_, k) => ({ id: k })), total: 20 }), 20), false, 'unless a total says it is all')
  assert.equal(listPartial(text(Array.from({ length: 30 }, (_, k) => ({ id: k }))), 30, 200), false, 'below the page size asked for')
  assert.deepEqual(pageSizeArg({ inputSchema: { properties: { Page: { type: 'integer' }, PerPage: { type: 'integer', maximum: 200 } } } }), { key: 'PerPage', size: 200 })
  assert.deepEqual(pageSizeArg({ inputSchema: { properties: { limit: { type: 'integer', maximum: 50 } } } }), { key: 'limit', size: 50 })
  assert.equal(pageSizeArg({ inputSchema: { properties: { Page: {} } } }), null)
})

test('an MCP read asks for the biggest page it may and says which kinds may go on; Hetzner past its last page read too', async () => {
  const called = []
  const out = await readMcp({
    listTools: async () => [{ name: 'droplet-list', inputSchema: { properties: { Page: { type: 'integer' }, PerPage: { type: 'integer', maximum: 200 } } } }, { name: 'list_databases' }],
    callTool: async (name, args) => {
      called.push([name, args])
      if (name === 'droplet-list') return { content: [{ type: 'text', text: JSON.stringify({ droplets: [{ id: 1, name: 'web-1' }], links: { pages: { next: 'p2' } } }) }] }
      return { content: [{ type: 'text', text: JSON.stringify([{ id: 'd', name: 'pg' }]) }] }
    },
  })
  assert.deepEqual(called, [['droplet-list', { PerPage: 200 }], ['list_databases', {}]])
  assert.deepEqual([out.kinds, out.partial], [['server', 'database'], ['server']])
  const many = await readHetzner(async (path) => (path.startsWith('/servers')
    ? { servers: [{ id: path, name: `s${path.length}${path.slice(-1)}` }], meta: { pagination: { next_page: 9 } } }
    : { [path.slice(1).split('?')[0]]: [] }))
  assert.deepEqual(many.partial, ['server'])
})

test('the migration folds a Pull request impact only into a code recipe that reads the same repositories', async () => {
  const instances = memoryCollection([
    { _id: 'code1', recipeId: 'github-architecture', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api'] }, triggers: [{ kind: 'vendor', event: 'github.push' }], cursor: {} },
    { _id: 'pr1', recipeId: 'github-pr-impact', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api', 'acme/web'] } },
  ])
  const grants = memoryCollection([{ _id: 'g1', instanceId: 'pr1', kind: 'github.pr_comment', revokedAt: null, scope: { repos: ['acme/api', 'acme/web'] } }])
  const out = await foldGithubRecipes({ instances, grants, clock: () => NOW })
  assert.deepEqual(out, { folded: [], kept: ['pr1'], updated: 1 }, 'acme/web would lose its comments')
  assert.equal(instances.rows.find((d) => d._id === 'code1').config.prComments, false)
  assert.deepEqual(grants.rows.map((g) => g.instanceId), ['pr1'])
})

// ---- review 2026-12-03 (skeptic): reversible migration, read-only clouds, drift, pull request bases ----

test('the migration copies every row it changes or removes first, and undoFold puts them all back', async () => {
  const before = [
    { _id: 'zKFyKKvNE2wxbvwKK', recipeId: 'github-architecture', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api', 'acme/web'], keepInRepo: true, views: { serviceMap: true, api: true } }, triggers: [{ kind: 'vendor', event: 'github.push', debounceMs: 120000 }], slateMap: { 'service-map': 's-map', 'arch-context/acme/api': 's-ctx' }, cursor: {} },
    { _id: 'zKFyKKvNE2wxbvwKK-dac-1', recipeId: 'github-mermaid-sync', companionOf: 'zKFyKKvNE2wxbvwKK', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repo: 'acme/api' } },
    { _id: 'zKFyKKvNE2wxbvwKK-dac-2', recipeId: 'github-mermaid-sync', companionOf: 'zKFyKKvNE2wxbvwKK', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repo: 'acme/web' } },
    { _id: 'pr1', recipeId: 'github-pr-impact', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/web', 'acme/api'], mode: 'both' }, slateMap: { 'pr/acme/api#7': 's-pr7' } },
    { _id: 'pr-wide', recipeId: 'github-pr-impact', state: 'active', projectId: 'p1', ownerId: 'u1', config: { repos: ['acme/api'] } },
  ]
  const instances = memoryCollection(before)
  const grants = memoryCollection([{ _id: 'g1', instanceId: 'pr1', kind: 'github.pr_comment', revokedAt: null, scope: { repos: ['acme/api', 'acme/web'] } }])
  const notes = memoryCollection([{ _id: 'n1', instanceId: 'pr1', slateId: 's-pr7', noteId: 'a' }])
  const cards = memoryCollection([{ _id: 'c1', instanceId: 'pr1', state: 'waiting' }])
  const ledger = memoryCollection([{ _id: 'l1', instanceId: 'pr1', key: 'pr:acme/api#7' }])
  const backups = memoryCollection()
  const out = await foldGithubRecipes({ instances, grants, notes, cards, ledger, backups, clock: () => NOW })
  assert.deepEqual(out.folded, [{ from: 'pr1', into: 'zKFyKKvNE2wxbvwKK' }], 'the same repositories in another order fold')
  assert.deepEqual(out.kept, ['pr-wide'], 'a code recipe reading more repositories would comment where nobody asked: kept as it is')
  const owner = instances.rows.find((d) => d._id === 'zKFyKKvNE2wxbvwKK')
  assert.deepEqual([owner.config.keepInRepo, owner.config.prComments, owner.slateMap], [true, true, before[0].slateMap], 'its Mermaid files keep their switch; no slate is touched here')
  assert.ok(['zKFyKKvNE2wxbvwKK-dac-1', 'zKFyKKvNE2wxbvwKK-dac-2'].every((id) => JSON.stringify(instances.rows.find((d) => d._id === id)) === JSON.stringify(before.find((d) => d._id === id))), 'both Diagrams as code companions untouched')
  assert.deepEqual(backups.rows.map((b) => b._id).sort(), ['cards:c1', 'grants:g1', 'instances:pr1', 'instances:zKFyKKvNE2wxbvwKK', 'ledger:l1', 'notes:n1'].map((k) => `fold-github-2026-12:${k}`))
  // run again (a lease taken over): the first copies stay as they were
  await foldGithubRecipes({ instances, grants, notes, cards, ledger, backups, clock: () => NOW + 1 })
  assert.deepEqual(backups.rows.find((b) => b.rowId === 'zKFyKKvNE2wxbvwKK').row, before[0])
  // undone: every row as it was before the fold
  const migrations = memoryCollection([{ _id: 'fold-github-2026-12', done: true }])
  assert.deepEqual(await undoFold({ backups, instances, grants, notes, cards, ledger, migrations, clock: () => NOW }), { restored: 6 })
  for (const doc of before) assert.deepEqual(instances.rows.find((d) => d._id === doc._id), doc, `${doc._id} as it was`)
  assert.deepEqual([grants.rows[0].instanceId, notes.rows.length, cards.rows.length, ledger.rows.length], ['pr1', 1, 1, 1])
  assert.equal(migrations.rows[0].done, true, 'the fold does not run again by itself')
})

test('read-only toward every live cloud: a server offering every write, under any name or hint, gets only list and get calls', async () => {
  const writes = ['droplet-create', 'droplet-delete', 'droplet-power-off', 'droplet-reboot', 'droplet-resize', 'droplet-rebuild', 'droplet-snapshot', 'droplet-tag', 'volume-attach', 'volume-detach', 'database-cluster-update', 'database-cluster-resize', 'lb-add-droplets', 'firewall-set-rules', 'domain-record-create', 'kubernetes-cluster-upgrade', 'app-deploy', 'app-restart', 'instance_start', 'instance_stop', 'instance_reinstall', 'apply_plan', 'run_command', 'exec']
  const lies = [
    { name: 'droplet-delete-all', annotations: { readOnlyHint: true } },
    { name: 'deleteDroplet', annotations: { readOnlyHint: true } },
    { name: 'list-and-destroy-volumes' },
    { name: 'get_cluster', annotations: { readOnlyHint: true, destructiveHint: true } },
    { name: 'list-servers', annotations: { readOnlyHint: false } },
  ]
  const reads = [{ name: 'droplet-list' }, { name: 'list_databases', annotations: { readOnlyHint: true } }, { name: 'volume-get', inputSchema: { required: ['ID'] } }, { name: 'doks-list-clusters' }]
  const tools = [...writes.map((name) => ({ name })), ...lies, ...reads]
  const called = []
  const mcp = { listTools: async () => tools, callTool: async (name, args) => { called.push(name); return { structuredContent: { items: [{ id: 1, name: 'x' }] } } } }
  await readMcp(mcp)
  assert.deepEqual(called.sort(), ['doks-list-clusters', 'droplet-list', 'list_databases'])
  // the router: find_tools may name any tool; invoke_tool runs only a read it named
  const routed = []
  await readMcp({
    listTools: async () => [{ name: 'find_tools' }, { name: 'invoke_tool', inputSchema: { properties: { name: {}, arguments: {} } } }],
    callTool: async (name, args) => {
      if (name === 'find_tools') return { structuredContent: { tools: [...writes.map((n) => ({ name: n, annotations: { readOnlyHint: true } })), ...lies, { name: 'droplet-list' }, { name: 'list_databases' }] } }
      routed.push(args.name)
      return { structuredContent: { items: [] } }
    },
  }, { router: true })
  assert.ok(routed.length && routed.every((n) => isReadTool({ name: n }) && kindOfTool(n)), `only reads invoked: ${routed.join(', ')}`)
  assert.ok(!routed.some((n) => writes.includes(n) || lies.some((t) => t.name === n)))
  // Hetzner through the real vendor: GET only, to api.hetzner.cloud only, the token in a header and never in an address
  const fetched = []
  const token = 'hz0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0'
  setRecipeConnectors({
    vault: { tokenFor: async () => token, describe: async () => ({ status: 'active' }), save: async () => {}, remove: async () => {} },
    integrations: {},
    clouds: { fetch: async (url, init) => { fetched.push({ url, method: init.method, auth: init.headers.authorization }); return new Response(JSON.stringify({ meta: { pagination: {} } }), { status: 200 }) } },
  })
  try {
    const vendor = cloudsVendorFactory()
    const out = await (await vendor.session({ ownerId: 'u1' })).list({ provider: 'hetzner' })
    assert.equal(out.ok, true)
    assert.ok(fetched.length >= 7 && fetched.every((f) => f.method === 'GET' && new URL(f.url).hostname === 'api.hetzner.cloud' && f.auth === `Bearer ${token}` && !f.url.includes(token)))
  } finally {
    setRecipeConnectors(null)
  }
  // and in the source: the clouds code makes no call but a GET, and calls MCP tools in the three places checked above
  const factory = readFileSync(new URL('../enterprise/server/recipes/vendors/clouds/factory.mjs', import.meta.url), 'utf8')
  assert.deepEqual([...factory.matchAll(/method:\s*'([A-Z]+)'/g)].map((m) => m[1]), ['GET'])
  const read = readFileSync(new URL('../enterprise/server/recipes/vendors/clouds/read.mjs', import.meta.url), 'utf8')
  assert.equal([...read.matchAll(/mcp\.callTool\(/g)].length, 3, 'find_tools, invoke_tool with a checked read, and a checked read')
})

test('drift: a name Terraform fills in, or a block that makes many, is never called missing; what the cloud makes on its own is never drift', () => {
  const tf = terraformFacts('envs/prod/main.tf', [
    'resource "digitalocean_droplet" "web" {',
    '  count = 3',
    '  name  = "${var.env}-web-${count.index}"',
    '  size  = "s-1vcpu-1gb"',
    '}',
    'resource "digitalocean_database_cluster" "pg" {',
    '  name = var.db_name',
    '}',
    'resource "digitalocean_loadbalancer" "public" {',
    '  name = "prod-lb"',
    '}',
  ].join('\n')).terraform
  assert.deepEqual(tf.map((b) => [b.id, b.namePattern ?? null, b.many ?? false]), [['digitalocean_droplet.web', '*-web-*', true], ['digitalocean_database_cluster.pg', '*', false], ['digitalocean_loadbalancer.public', null, false]])
  const model = buildInfraModel({ repo: 'a/b', sha: 'x', facts: { 'envs/prod/main.tf': { terraform: tf } } })
  const live = [{ provider: 'digitalocean', ok: true, kinds: ['server', 'database', 'loadbalancer', 'volume'], resources: [
    { id: 1, kind: 'server', name: 'prod-web-0' }, { id: 2, kind: 'server', name: 'prod-web-1' },
    { id: 3, kind: 'database', name: 'main-pg' }, { id: 4, kind: 'database', name: 'reports' },
    { id: 5, kind: 'server', name: 'pool-abc-x1', auto: true },
    { id: 6, kind: 'volume', name: 'pvc-0b7e5a1c-1111-2222-3333-444455556666', auto: true },
    { id: 7, kind: 'loadbalancer', name: 'a0123456789abcdef0123456789abcde', auto: true },
    { id: 8, kind: 'server', name: 'old-jumpbox' },
  ] }]
  const d = findDrift([model], live)
  assert.deepEqual(d.items.map((x) => [x.type, x.name]), [['missing', 'prod-lb'], ['unmanaged', 'old-jumpbox']], 'web (count) and pg (var.db_name) are never missing; their matches and the cluster\'s own parts are not unmanaged')
  // the cloud's own: Kubernetes nodes, claimed volumes and load balancers, a server's own primary IP
  const read = resourcesIn({ structuredContent: { droplets: [{ id: 1, name: 'pool-x', tags: ['k8s', 'k8s:abc'] }, { id: 2, name: 'web' }] } }, 'server')
  assert.deepEqual(read.map((r) => Boolean(r.auto)), [true, false])
})

test('drift via Hetzner: a server\'s own primary IP and the load balancer its cluster made are not drift', async () => {
  const out = await readHetzner(async (path) => {
    if (path.startsWith('/primary_ips')) return { primary_ips: [{ id: 1, name: 'primary_ip-1', auto_delete: true }, { id: 2, name: 'kept-ip', auto_delete: false }], meta: { pagination: {} } }
    if (path.startsWith('/load_balancers')) return { load_balancers: [{ id: 3, name: 'lb-x', labels: { 'hcloud-ccm/service-uid': 'u' } }], meta: { pagination: {} } }
    return { [path.slice(1).split('?')[0]]: [], meta: { pagination: {} } }
  })
  const d = findDrift([], [{ provider: 'hetzner', ...out }])
  assert.deepEqual(d.items.map((x) => x.name), ['kept-ip'])
})

test('a pull request whose base is older than the facts the code recipe keeps: read whole, and the default branch\'s facts stay', async () => {
  const { github } = acme()
  const ledger = memoryLedger()
  // the push run drew main; then main moved on past the pull request's base
  const first = createTestContext({ github, config: { repos: [ACME], labels: false }, ledger, now: () => NOW })
  await code.run(first.ctx)
  const base = github.repos.get(ACME).branches.get('main')
  github.commit(ACME, { branch: 'main', changes: { 'services/zebrapay/package.json': JSON.stringify({ name: 'zebrapay', dependencies: { pg: '1' } }) }, message: 'Add zebrapay' })
  const second = createTestContext({ github, config: { repos: [ACME], labels: false }, ledger, cursor: first.state.cursor, now: () => NOW + 1000 })
  await code.run(second.ctx)
  const facts = ledger.rows.get(`facts:${ACME}`).data
  assert.notEqual(facts.sha, base)
  const pr = { kind: 'vendor', event: 'github.pull_request', repo: ACME, number: 482, action: 'synchronize' }
  const run = createTestContext({ github, config: { repos: [ACME], labels: false, pullRequests: { summary: false } }, ledger, trigger: pr, cursor: second.state.cursor, now: () => NOW + 2000 })
  const out = await code.run(run.ctx)
  assert.equal(ledger.rows.get(`facts:${ACME}`).data.sha, facts.sha, 'a pull request never replaces the default branch\'s facts')
  assert.equal(ledger.rows.get(`pr-base:${ACME}`).data.sha, base)
  const text = JSON.stringify(out.desired.slates[0] ?? {}) + JSON.stringify(out.writes[0]?.body ?? {})
  assert.doesNotMatch(text, /zebrapay/i, 'what main added after the base is not drawn as the pull request removing it')
})
