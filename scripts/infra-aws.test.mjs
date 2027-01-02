// The AWS infrastructure provider (enterprise/server/infra/providers/aws.mjs): SigV4 against AWS's
// published test vectors, read-only by design, inventory from recorded answers (no live calls),
// pagination and caps, the connect card and the role template.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { signRequest, signingKey } from '../enterprise/server/infra/sigv4.mjs'
import { parseXml } from '../enterprise/server/infra/xml.mjs'
import aws, {
  assertReadOnly, AwsError, card, connect, connectionFrom, describeRun, errorCodeOf, inventory, LIMITS, newConnection, POLICY_ACTIONS,
  principalFrom, quickCreateLink, READ_ACTIONS, ReadOnlyRefused, regionsOf, SERVICES,
} from '../enterprise/server/infra/providers/aws.mjs'
import { open, seal } from '../web/app/server/metering/vault.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIXTURES = join(root, 'scripts/fixtures/infra/aws')
const SOURCE = readFileSync(join(root, 'enterprise/server/infra/providers/aws.mjs'), 'utf8')
const TEMPLATE = readFileSync(join(root, 'enterprise/server/infra/providers/aws-role.cfn.yaml'), 'utf8')

// ---- SigV4: AWS's published test suite (aws-sig-v4-test-suite) and the IAM example ----------
const SUITE = { region: 'us-east-1', service: 'service', host: 'example.amazonaws.com', amzDate: '20150830T123600Z', credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY' } }

test('SigV4 matches AWS test vectors: get-vanilla (canonical request, string to sign, signature)', () => {
  const s = signRequest({ ...SUITE, method: 'GET', path: '/' })
  assert.equal(s.canonicalRequest, 'GET\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(s.stringToSign, 'AWS4-HMAC-SHA256\n20150830T123600Z\n20150830/us-east-1/service/aws4_request\nbb579772317eb040ac9ed261061d46c1f17a8133879d6129b6e1c25292927e63')
  assert.equal(s.headers.authorization, 'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31')
})

test('SigV4 matches AWS test vectors: query order, empty query key, utf8 path, post, form body', () => {
  const cases = [
    ['get-vanilla-query-order-key-case', { method: 'GET', path: '/', query: [['Param2', 'value2'], ['Param1', 'value1']] }, 'b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500'],
    ['get-vanilla-empty-query-key', { method: 'GET', path: '/', query: { Param1: 'value1' } }, 'a67d582fa61cc504c4bae71f336f98b97f1ea3c7a6bfe1b6e45aec72011b9aeb'],
    ['get-utf8', { method: 'GET', path: '/ሴ' }, '8318018e0b0f223aa2bbf98705b62bb787dc9c0e678f255a891fd03141be5d85'],
    ['post-vanilla', { method: 'POST', path: '/' }, '5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b'],
    ['post-vanilla-query', { method: 'POST', path: '/', query: { Param1: 'value1' } }, '28038455d6de14eafc1f9222cf5aa6f1a96197d7deb8263271d420d138af7f11'],
    ['post-x-www-form-urlencoded', { method: 'POST', path: '/', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'Param1=value1' }, 'ff11897932ad3f4e8b18135d722051e5ac45fc38421b1da7b9d196a0fe09473a'],
  ]
  for (const [label, request, signature] of cases) assert.equal(signRequest({ ...SUITE, ...request }).signature, signature, label)
})

test('SigV4 matches the IAM documentation example: derived key and ListUsers signature', () => {
  assert.equal(signingKey('wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', '20150830', 'us-east-1', 'iam').toString('hex'), 'c4afb1cc5771d871763a393e44b703571b55cc28424d1a5e86da6ed3c154a4b9')
  const s = signRequest({ ...SUITE, host: 'iam.amazonaws.com', service: 'iam', method: 'GET', path: '/', query: { Action: 'ListUsers', Version: '2010-05-08' }, headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' } })
  assert.equal(s.signature, '5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7')
  assert.equal(s.url, 'https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08')
})

test('SigV4 adds and signs a session token and S3 payload hash, and refuses missing keys or a bad date', () => {
  const s = signRequest({ ...SUITE, credentials: { ...SUITE.credentials, sessionToken: 'TOKEN' }, service: 's3', path: '/' })
  assert.equal(s.headers['x-amz-security-token'], 'TOKEN')
  assert.match(s.headers.authorization, /SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token,/)
  assert.throws(() => signRequest({ ...SUITE, credentials: {} }), /No AWS credentials/)
  assert.throws(() => signRequest({ ...SUITE, amzDate: '2015-08-30' }), /amzDate/)
})

// ---- the XML reader ---------------------------------------------------------------------------
test('the XML reader: lists, entities, CDATA, empty elements; refuses DTDs and broken documents', () => {
  const x = parseXml('<?xml version="1.0"?><a xmlns="x"><b>1</b><b>2</b><c/><d>&amp;&#65;<![CDATA[<raw>]]></d><e><f>g</f></e><toString>t</toString></a>')
  assert.deepEqual(x.a.b, ['1', '2'])
  assert.equal(x.a.c, '')
  assert.equal(x.a.d, '&A<raw>')
  assert.deepEqual(x.a.e, { f: 'g' })
  assert.equal(x.a.toString, 't')
  assert.throws(() => parseXml('<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>'), /DTD/)
  assert.throws(() => parseXml('<a><b></a>'), /Malformed/)
  assert.throws(() => parseXml('<a>'), /Malformed/)
  const polluted = parseXml('<a><__proto__><x>1</x></__proto__><y>2</y></a>').a
  assert.equal(Object.getPrototypeOf(polluted), Object.prototype)
  assert.deepEqual(polluted, { y: '2' })
  assert.equal({}.x, undefined)
})

// ---- a recorded AWS ---------------------------------------------------------------------------
const PRINCIPAL = { accessKeyId: 'AKIDSLATEBOXEXAMPLE', secretAccessKey: 'principal-secret-EXAMPLE-never-leaks' }
const CONNECTION = { accountId: '123456789012', roleName: 'SlateboxReadOnly-0a1b2c3d', externalId: 'sbx-' + 'ab'.repeat(16) }
const NOW = () => Date.parse('2026-12-03T12:00:00Z')

const restAction = (service, path) => {
  const p = decodeURIComponent(path).split('/').filter(Boolean)
  if (service === 's3') return ['ListBuckets']
  if (service === 'route53' && p[1] === 'hostedzone') return ['ListHostedZones']
  if (service === 'cloudfront' && p[1] === 'distribution') return ['ListDistributions']
  if (service === 'lambda' && p[1] === 'functions' && p.length === 2) return ['ListFunctions']
  if (service === 'eks' && p[0] === 'clusters') {
    if (p.length === 1) return ['ListClusters']
    if (p.length === 2) return ['DescribeCluster', p[1]]
    if (p.length === 3 && p[2] === 'node-groups') return ['ListNodegroups', p[1]]
    if (p.length === 4) return ['DescribeNodegroup', `${p[1]}.${p[3]}`]
  }
  return ['Unknown']
}

/** A fetch that answers from scripts/fixtures/infra/aws and records every request. */
function recordedAws({ failRegion = 'eu-west-1', answer = null } = {}) {
  const requests = []
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    const parts = u.hostname.split('.')
    const service = parts[0]
    const region = parts.length === 4 ? parts[1] : 'us-east-1'
    const method = init.method || 'GET'
    let action
    let key
    if (method === 'POST') {
      action = String(init.headers['x-amz-target'] || '').split('.').pop()
      const body = JSON.parse(init.body || '{}')
      key = body.NextToken || body.nextToken
    } else if (u.searchParams.get('Action')) {
      action = u.searchParams.get('Action')
      key = u.searchParams.get('NextToken') || u.searchParams.get('Marker')
    } else {
      ;[action, key] = restAction(service, u.pathname)
      key = key || u.searchParams.get('continuation-token') || u.searchParams.get('marker') || u.searchParams.get('Marker') || u.searchParams.get('nextToken')
    }
    requests.push({ url: String(url), method, service, region, action, headers: init.headers, body: init.body })
    const custom = answer?.({ service, region, action, key, method })
    if (custom) return custom
    if (region === failRegion && service !== 'sts') {
      const body = service === 'ec2' ? '<Response><Errors><Error><Code>UnauthorizedOperation</Code><Message>You are not authorized, arn:aws:iam::123456789012:role/x</Message></Error></Errors></Response>'
        : method === 'POST' ? '{"__type":"com.amazonaws.ecs#AccessDeniedException","message":"no"}'
        : '<ErrorResponse><Error><Code>AccessDenied</Code><Message>no</Message></Error></ErrorResponse>'
      return reply(403, body)
    }
    for (const ext of ['xml', 'json']) {
      const file = join(FIXTURES, `${service}.${action}${key ? '.' + key : ''}.${ext}`)
      if (existsSync(file)) return reply(200, readFileSync(file, 'utf8'))
    }
    return reply(404, '<ErrorResponse><Error><Code>NoFixture</Code></Error></ErrorResponse>')
  }
  return { fetch, requests }
}
const reply = (status, text) => ({ ok: status >= 200 && status < 300, status, text: async () => text })
const ctxOf = (aws, extra = {}) => ({ fetch: aws.fetch, principal: () => PRINCIPAL, connection: CONNECTION, now: NOW, ...extra })

test('inventory reads the account from recorded answers: kinds, containment, edges, pages', async () => {
  const recorded = recordedAws()
  const run = await inventory(ctxOf(recorded), { regions: ['us-east-1', 'eu-west-1', 'us-east-1', 'not a region'] })
  const byName = (n) => run.resources.find((r) => r.name === n)
  assert.deepEqual(run.regions, ['us-east-1', 'eu-west-1'])
  assert.equal(run.capped, null)
  for (const r of run.resources) {
    assert.equal(r.provider, 'aws')
    assert.ok(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'].includes(r.kind), r.kind)
    assert.ok(r.id && r.name, 'every resource has an id and a name')
    assert.ok('parentId' in r && 'region' in r && 'attrs' in r)
  }
  const kinds = Object.fromEntries(Object.entries(Object.groupBy(run.resources, (r) => r.kind)).map(([k, v]) => [k, v.length]))
  assert.deepEqual(kinds, { bucket: 2, dns: 1, cdn: 1, network: 1, subnet: 2, firewall: 1, compute: 2, loadBalancer: 1, database: 1, cache: 1, cluster: 2, nodePool: 1, function: 1, service: 1, queue: 2 })
  // Pages followed: the second S3 page (an & in its token) and the second EC2 page.
  assert.ok(byName('acme-backups') && byName('web-2'))
  assert.equal(byName('acme-backups').region, 'eu-west-1')
  // Containment by parentId.
  const vpc = byName('prod')
  assert.equal(vpc.id, 'arn:aws:ec2:us-east-1:123456789012:vpc/vpc-0a60eb65b4EXAMPLE')
  assert.equal(byName('public-a').parentId, vpc.id)
  assert.equal(byName('web-1').parentId, byName('public-a').id)
  assert.equal(byName('orders-db').parentId, vpc.id)
  assert.equal(byName('general').parentId, run.resources.find((r) => r.kind === 'cluster' && r.attrs.platform === 'eks').id)
  assert.equal(byName('mailer').parentId, 'arn:aws:ecs:us-east-1:123456789012:cluster/workers')
  assert.equal(byName('example.com').attrs.records, 42)
  assert.equal(byName('sessions').kind, 'cache')
  assert.equal(byName('orders.fifo').attrs.fifo, true)
  // Edges: only between resources that exist, no duplicates.
  const has = (from, to, kind) => run.edges.some((e) => e.from === byName(from).id && e.to === byName(to).id && e.kind === kind)
  assert.ok(has('www.example.com', 'acme-web-assets', 'routesTo'), 'CDN to its S3 origin')
  assert.ok(has('www.example.com', 'web-alb', 'routesTo'), 'CDN to its load balancer origin')
  assert.ok(has('web-1', 'web', 'protectedBy'))
  assert.ok(has('web-alb', 'public-a', 'in'))
  assert.ok(has('mailer', 'web', 'protectedBy'))
  const ids = new Set(run.resources.map((r) => r.id))
  for (const e of run.edges) assert.ok(ids.has(e.from) && ids.has(e.to))
  assert.equal(new Set(run.edges.map((e) => `${e.from}|${e.to}|${e.kind}`)).size, run.edges.length)
  // eu-west-1 refused every regional service: noted by code, the run went on.
  assert.deepEqual(run.errors.map((e) => `${e.service}:${e.region}:${e.code}`).sort(), [
    'ec2:eu-west-1:UnauthorizedOperation', 'ecs:eu-west-1:AccessDeniedException', 'eks:eu-west-1:AccessDenied', 'elasticache:eu-west-1:AccessDenied',
    'elasticloadbalancing:eu-west-1:AccessDenied', 'lambda:eu-west-1:AccessDenied', 'rds:eu-west-1:AccessDenied', 'sqs:eu-west-1:AccessDeniedException',
  ])
  assert.match(describeRun(run), /^Read 20 AWS resources\. Could not read: .*ec2 in eu-west-1 \(UnauthorizedOperation\)/)
})

test('inventory never returns secrets: no Lambda environment, user data, keys, tokens or other tags', async () => {
  const recorded = recordedAws()
  const run = await inventory(ctxOf(recorded), { regions: ['us-east-1'] })
  const text = JSON.stringify(run)
  for (const secret of ['hunter2-do-not-leak', 'DATABASE_PASSWORD', 'dXNlci1kYXRhEXAMPLE', PRINCIPAL.secretAccessKey, 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYzEXAMPLEKEY', 'FwoGZXIvYXdzEXAMPLESESSIONTOKEN', 'ASIAIOSFODNN7EXAMPLE', 'platform-team', 'LS0tLS1CRUdJTiBDRVJUSUZJQ0FURS0tLS0tEXAMPLE', CONNECTION.externalId])
    assert.ok(!text.includes(secret), `result holds ${secret}`)
})

test('the principal signs only AssumeRole (with the ExternalId); everything else uses the role’s short-lived keys', async () => {
  const recorded = recordedAws()
  await inventory(ctxOf(recorded), { regions: ['us-east-1'] })
  const [first, ...rest] = recorded.requests
  assert.equal(first.action, 'AssumeRole')
  const u = new URL(first.url)
  assert.equal(u.hostname, 'sts.us-east-1.amazonaws.com')
  assert.equal(u.searchParams.get('RoleArn'), 'arn:aws:iam::123456789012:role/SlateboxReadOnly-0a1b2c3d')
  assert.equal(u.searchParams.get('ExternalId'), CONNECTION.externalId)
  assert.equal(u.searchParams.get('DurationSeconds'), '900')
  assert.match(first.headers.authorization, /Credential=AKIDSLATEBOXEXAMPLE\/20261203\/us-east-1\/sts\/aws4_request/)
  assert.equal(first.headers['x-amz-security-token'], undefined)
  for (const r of rest) {
    assert.match(r.headers.authorization, /Credential=ASIAIOSFODNN7EXAMPLE\//)
    assert.equal(r.headers['x-amz-security-token'], 'FwoGZXIvYXdzEXAMPLESESSIONTOKEN')
    assert.ok(!r.url.includes(PRINCIPAL.secretAccessKey) && !JSON.stringify(r.headers).includes(PRINCIPAL.secretAccessKey))
  }
})

test('a refused AssumeRole stops the run with AWS’s code only, never its words or a key', async () => {
  const recorded = recordedAws({ answer: ({ service }) => (service === 'sts' ? reply(403, '<ErrorResponse><Error><Code>AccessDenied</Code><Message>User arn:aws:iam::999:user/x is not authorized</Message></Error></ErrorResponse>') : null) })
  await assert.rejects(inventory(ctxOf(recorded), { regions: ['us-east-1'] }), (error) => {
    assert.ok(error instanceof AwsError)
    assert.equal(error.code, 'AccessDenied')
    assert.ok(!error.message.includes('arn:aws') && !error.message.includes(PRINCIPAL.secretAccessKey))
    return true
  })
  assert.equal(recorded.requests.length, 1)
})

// ---- read only by design ---------------------------------------------------------------------
const MUTATING = /^(Create|Delete|Update|Put|Modify|Terminate|Run|Start|Stop|Reboot|Attach|Detach|Associate|Disassociate|Authorize|Revoke|Send|Purge|Tag|Untag|Set|Register|Deregister|Invoke|Publish|Change|Copy|Import|Restore|Replace|Reset|Enable|Disable|Allocate|Release|Execute|Cancel|Add|Remove|Apply|Upload|Change)/

test('read only: every allowed action is a List, Describe or Get (plus sts:AssumeRole), and the guard refuses the rest before any request', () => {
  for (const [service, actions] of Object.entries(READ_ACTIONS))
    for (const action of actions) {
      if (service === 'sts') assert.equal(action, 'AssumeRole')
      else assert.match(action, /^(List|Describe|Get)[A-Z]/, `${service}:${action}`)
      assert.doesNotMatch(action, MUTATING)
    }
  const refused = [['ec2', 'TerminateInstances', 'GET'], ['ec2', 'RunInstances', 'GET'], ['ec2', 'DescribeInstances', 'POST'], ['s3', 'DeleteBucket', 'GET'], ['s3', 'PutObject', 'GET'],
    ['s3', 'GetObject', 'GET'], ['sqs', 'SendMessage', 'POST'], ['sqs', 'ReceiveMessage', 'POST'], ['sqs', 'ListQueues', 'GET'], ['ecs', 'UpdateService', 'POST'], ['lambda', 'InvokeFunction', 'GET'],
    ['lambda', 'GetFunction', 'GET'], ['iam', 'ListUsers', 'GET'], ['rds', 'DeleteDBInstance', 'GET'], ['sts', 'GetSessionToken', 'GET'], ['constructor', 'call', 'GET'], ['ec2', 'constructor', 'GET'], ['__proto__', 'x', 'GET']]
  for (const [service, action, method] of refused) assert.throws(() => assertReadOnly(service, action, method), ReadOnlyRefused, `${method} ${service}:${action}`)
  assert.doesNotThrow(() => assertReadOnly('ec2', 'DescribeInstances', 'GET'))
  assert.doesNotThrow(() => assertReadOnly('ecs', 'ListClusters', 'POST'))
})

test('read only: no create, update or delete call is reachable (source scan) and a whole run sends only allowed reads', async () => {
  // No mutating action name appears anywhere in the provider as a quoted word.
  const quoted = [...SOURCE.matchAll(/['"`]([A-Z][A-Za-z]+)['"`.]/g)].map((m) => m[1])
  const mutating = quoted.filter((word) => MUTATING.test(word))
  assert.deepEqual(mutating, [], 'the provider names no mutating AWS action')
  assert.doesNotMatch(SOURCE, /\b(PUT|DELETE|PATCH)\b['"]/, 'no PUT, DELETE or PATCH method')
  const recorded = recordedAws({ failRegion: null })
  await inventory(ctxOf(recorded), { regions: ['us-east-1', 'eu-west-1'] })
  assert.ok(recorded.requests.length > 20)
  const seen = new Set()
  for (const r of recorded.requests) {
    assert.ok(READ_ACTIONS[r.service]?.includes(r.action), `${r.service}:${r.action}`)
    assert.equal(r.method, r.service === 'ecs' || r.service === 'sqs' ? 'POST' : 'GET', `${r.service}:${r.action}`)
    seen.add(`${r.service}:${r.action}`)
  }
  // Every allowed read was used: the allow list holds nothing it does not need.
  assert.deepEqual([...seen].sort(), Object.entries(READ_ACTIONS).flatMap(([s, list]) => list.map((a) => `${s}:${a}`)).sort())
})

test('the role template allows exactly POLICY_ACTIONS, all list or describe, trusting only Slatebox with an ExternalId', () => {
  const actions = [...TEMPLATE.matchAll(/^\s+- ([a-z0-9]+:[A-Za-z]+)\s*$/gm)].map((m) => m[1])
  assert.deepEqual(actions.sort(), [...POLICY_ACTIONS].sort())
  for (const a of actions) assert.match(a, /^[a-z0-9]+:(List|Describe|Get)[A-Z]/)
  assert.deepEqual([...connect.scopes], [...POLICY_ACTIONS])
  // The policy is the code's reads (IAM's names: S3's ListBuckets is s3:ListAllMyBuckets).
  const iamName = (s, a) => (s === 's3' && a === 'ListBuckets' ? 's3:ListAllMyBuckets' : `${s}:${a}`)
  assert.deepEqual(Object.entries(READ_ACTIONS).filter(([s]) => s !== 'sts').flatMap(([s, list]) => list.map((a) => iamName(s, a))).sort(), [...POLICY_ACTIONS].sort())
  assert.match(TEMPLATE, /sts:ExternalId: !Ref ExternalId/)
  assert.match(TEMPLATE, /AWS: !Ref SlateboxPrincipal/)
  assert.doesNotMatch(TEMPLATE, /ReadOnlyAccess|Action: '\*'|- '\*'|:\*/)
  assert.match(TEMPLATE, /^# Copyright \(c\) 2026 Slatebox LLC\. Licensed under the Slatebox Enterprise License/)
})

// ---- pagination and caps ---------------------------------------------------------------------
test('caps: a run stops at maxResources and says what it did not read', async () => {
  const recorded = recordedAws()
  const run = await inventory(ctxOf(recorded, { maxResources: 5 }), { regions: ['us-east-1', 'eu-west-1'] })
  assert.equal(run.resources.length, 5)
  assert.equal(run.capped.reason, 'resources')
  assert.equal(run.capped.limit, 5)
  assert.equal(run.capped.stoppedAt, 'ec2 in us-east-1')
  assert.ok(run.capped.notRead.includes('rds in us-east-1') && run.capped.notRead.includes('sqs in eu-west-1'))
  assert.match(describeRun(run), /Stopped at 5 resources during ec2 in us-east-1; not read: elasticloadbalancing in us-east-1/)
  assert.ok(!recorded.requests.some((r) => r.service === 'rds'), 'nothing is read after the cap')
  assert.equal(LIMITS.maxResources, 2000)
  const big = await inventory(ctxOf(recordedAws(), { maxResources: 1e9 }), { regions: ['us-east-1'] })
  assert.equal(big.capped, null, 'a caller cannot lift the cap above LIMITS.maxResources')
})

test('pagination: a list that never ends stops at the page cap; a repeated token stops at once', async () => {
  let page = 0
  const endless = recordedAws({ answer: ({ service }) => (service === 'sqs' ? reply(200, JSON.stringify({ QueueUrls: [`https://sqs.us-east-1.amazonaws.com/123456789012/q${++page}`], NextToken: `t${page}` })) : null) })
  const run = await inventory(ctxOf(endless, { services: ['sqs'] }), { regions: ['us-east-1'] })
  assert.equal(run.resources.length, LIMITS.maxPagesPerList)
  assert.equal(endless.requests.filter((r) => r.service === 'sqs').length, LIMITS.maxPagesPerList)
  assert.deepEqual(run.capped, { limit: LIMITS.maxPagesPerList, reason: 'pages', stoppedAt: 'sqs in us-east-1', notRead: [] }, 'a list cut at the page cap is named, never silent')
  assert.match(describeRun(run), /Read only the first 50 pages of: sqs in us-east-1\./)
  const stuck = recordedAws({ answer: ({ service }) => (service === 'sqs' ? reply(200, JSON.stringify({ QueueUrls: [`https://sqs.us-east-1.amazonaws.com/123456789012/q${++page}`], NextToken: 'same' })) : null) })
  await inventory(ctxOf(stuck, { services: ['sqs'] }), { regions: ['us-east-1'] })
  assert.equal(stuck.requests.filter((r) => r.service === 'sqs').length, 2)
})

test('regions: valid commercial regions only, de-duplicated, us-east-1 by default, at most maxRegions', () => {
  assert.deepEqual(regionsOf(['EU-West-1 ', 'eu-west-1', 'us-gov-west-1', '../x', 'ap-southeast-2']), ['eu-west-1', 'ap-southeast-2'])
  assert.deepEqual(regionsOf(), ['us-east-1'])
  assert.equal(regionsOf(Array.from({ length: 40 }, (_, i) => `us-east-${i + 1}`)).length, LIMITS.maxRegions)
})

test('AWS error codes are read from XML and JSON answers, never their messages', () => {
  assert.equal(errorCodeOf('<Response><Errors><Error><Code>UnauthorizedOperation</Code><Message>m</Message></Error></Errors></Response>'), 'UnauthorizedOperation')
  assert.equal(errorCodeOf('{"__type":"com.amazonaws.sqs#AccessDenied","message":"m"}'), 'AccessDenied')
  assert.equal(errorCodeOf('{"code":"ThrottlingException:extra"}'), 'ThrottlingException')
  assert.equal(errorCodeOf('nonsense'), 'Error')
})

// ---- connect ---------------------------------------------------------------------------------
const query = (hash) => new URLSearchParams(hash.split('?')[1])
test('connect: a new connection, its quick-create link and the finished connection', () => {
  const seq = [Buffer.alloc(16, 0xab), Buffer.from([1, 2, 3, 4])]
  const fresh = newConnection({ randomBytes: () => seq.shift() })
  assert.deepEqual(fresh, { externalId: 'sbx-' + 'ab'.repeat(16), roleName: 'SlateboxReadOnly-01020304' })
  assert.match(newConnection().externalId, /^sbx-[a-f0-9]{32}$/)
  const templateUrl = 'https://slatebox-public.s3.us-east-1.amazonaws.com/aws-role.cfn.yaml'
  const principalArn = 'arn:aws:iam::111122223333:user/slatebox-infra-reader'
  const link = quickCreateLink({ templateUrl, principalArn, ...fresh })
  const [base, hash] = link.split('#')
  assert.equal(base, 'https://us-east-1.console.aws.amazon.com/cloudformation/home?region=us-east-1')
  // the route AWS documents for a quick-create link (CloudFormation User Guide, read 2026-12-21)
  assert.equal(hash.split('?')[0], '/stacks/create/review')
  // AWS ignores a NoEcho parameter in the link, so the person would be asked for a value only Slatebox knows
  assert.doesNotMatch(TEMPLATE, /^\s+NoEcho:/m)
  for (const name of [...query(hash).keys()].filter((k) => k.startsWith('param_'))) assert.match(TEMPLATE, new RegExp(`^  ${name.slice(6)}:$`, 'm'), name)
  const params = query(hash)
  assert.equal(params.get('templateURL'), templateUrl)
  assert.equal(params.get('param_SlateboxPrincipal'), principalArn)
  assert.equal(params.get('param_ExternalId'), fresh.externalId)
  assert.equal(params.get('param_RoleName'), fresh.roleName)
  assert.equal(params.get('stackName'), fresh.roleName)
  assert.throws(() => quickCreateLink({ templateUrl: 'http://slatebox-public.s3.amazonaws.com/t.yaml', principalArn, ...fresh }), /https S3/)
  assert.throws(() => quickCreateLink({ templateUrl: 'https://evil.example/s3.amazonaws.com', principalArn, ...fresh }), /https S3/)
  assert.throws(() => quickCreateLink({ templateUrl: '', principalArn, ...fresh }), /templateUrl/)
  assert.throws(() => quickCreateLink({ templateUrl, principalArn: '', ...fresh }), /principal/)
  assert.throws(() => quickCreateLink({ templateUrl, principalArn, ...fresh, externalId: 'mine' }), /Not a Slatebox AWS connection/)
  assert.deepEqual(connectionFrom({ accountId: ' 1234-5678-9012 ', ...fresh }), { accountId: '123456789012', ...fresh, roleArn: 'arn:aws:iam::123456789012:role/SlateboxReadOnly-01020304' })
  assert.throws(() => connectionFrom({ accountId: '12345678901', ...fresh }), /12 digits/)
  assert.throws(() => connectionFrom({ accountId: '123456789012', ...fresh, roleName: 'Admin' }), /Not a Slatebox/)
})

test('the connect card: name, what it reads, what it never does, how to connect, in plain words', () => {
  assert.equal(aws.id, 'aws')
  assert.equal(aws.card, card)
  assert.equal(typeof aws.inventory, 'function')
  assert.equal(connect.kind, 'role')
  assert.equal(card.name, 'AWS')
  assert.ok(card.reads.length >= 3 && card.reads.every((line) => typeof line === 'string' && line.length < 90))
  assert.match(card.never, /cannot create, change, start, stop or delete/)
  assert.equal(card.connect.button, 'Connect AWS')
  assert.equal(card.connect.steps.length, 3)
  assert.match(card.connect.remove, /delete the Slatebox stack/)
  for (const l of card.accessLinks) assert.match(l.href, /^https:\/\//)
  const words = JSON.stringify(card) + connect.help
  assert.doesNotMatch(words, /\bAI\b|organis|authoris|colour|behaviour/, 'agent not AI; US spelling')
  assert.deepEqual(SERVICES, ['s3', 'route53', 'cloudfront', 'ec2', 'elasticloadbalancing', 'rds', 'elasticache', 'eks', 'lambda', 'ecs', 'sqs'])
})

test('Slatebox’s principal: sealed in settings, else secret env, else not offered', () => {
  const master = { key: randomBytes(32), keyId: 'testkey1' }
  const sealed = seal({ master, owner: { ownerType: 'infra', ownerId: 'aws-principal', provider: 'AKIDSEALED' }, plaintext: 'sealed-secret' })
  const fromSettings = principalFrom({ settings: { infra: { aws: { principalArn: 'arn:aws:iam::111122223333:user/slatebox-infra-reader', accessKeyId: 'AKIDSEALED', secret: sealed } } }, master, open })
  assert.deepEqual(fromSettings.credentials(), { accessKeyId: 'AKIDSEALED', secretAccessKey: 'sealed-secret' })
  assert.equal(fromSettings.principalArn, 'arn:aws:iam::111122223333:user/slatebox-infra-reader')
  assert.ok(!JSON.stringify(fromSettings).includes('sealed-secret'), 'the secret is not a visible field')
  assert.throws(() => principalFrom({ settings: { infra: { aws: { principalArn: 'arn:aws:iam::111122223333:user/slatebox-infra-reader', accessKeyId: 'OTHER', secret: sealed } } }, master, open }), /auth|Unsupported/i, 'a sealed secret opens only for its own key id')
  const fromEnv = principalFrom({ env: { SLATEBOX_AWS_ACCESS_KEY_ID: 'AKIDENV', SLATEBOX_AWS_SECRET_ACCESS_KEY: 'env-secret', SLATEBOX_AWS_PRINCIPAL_ARN: 'arn:aws:iam::111122223333:user/x' } })
  assert.deepEqual(fromEnv.credentials(), { accessKeyId: 'AKIDENV', secretAccessKey: 'env-secret' })
  assert.equal(principalFrom({ env: {} }), null)
  assert.equal(principalFrom({ env: { SLATEBOX_AWS_ACCESS_KEY_ID: 'AKIDENV', SLATEBOX_AWS_SECRET_ACCESS_KEY: 'env-secret' } }), null, 'no principal ARN: not offered')
})
