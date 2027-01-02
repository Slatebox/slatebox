// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// AWS, read only: what runs in a customer's AWS account, for the infrastructure recipe.
//
// Connect (kind 'role'): one click opens AWS's CloudFormation quick-create page with
// enterprise/server/infra/providers/aws-role.cfn.yaml filled in. It makes a role in the customer's
// account that trusts only Slatebox's AWS principal, only with this connection's ExternalId, and
// allows only the list/describe calls in POLICY_ACTIONS (no ReadOnlyAccess: that reads S3 objects,
// queue messages and Lambda code). The customer then types their 12-digit account number and
// Slatebox checks the role by assuming it. Deleting the stack ends access at once.
//
// Slatebox's principal (an IAM user whose only right is sts:AssumeRole on SlateboxReadOnly-* roles)
// is owner setup: docs/infra-aws.md. Its keys come in as ctx.principal() (sealed with the vault in
// settings, or the server's secret env), are used only to sign the AssumeRole call, and are never
// logged, stored elsewhere or returned. The role's short-lived keys (15 minutes) live only in this
// run's memory.
//
// READ ONLY BY DESIGN: every request goes through one call() that refuses any action not in
// READ_ACTIONS before anything is sent (scripts/infra-aws.test.mjs proves no create, update or
// delete call is reachable). Query and REST calls are GET; ECS and SQS speak JSON over POST, so
// those two are allowed POST for their listed List/Describe targets only.
//
// Inventory: S3, Route 53 and CloudFront once; the rest per chosen region. Every list is paged; a
// run stops at LIMITS.maxResources resources (or LIMITS.maxCalls calls) and says where it stopped.
// A service the role cannot read (AccessDenied, not enabled in a region) is noted by its code and
// skipped; the rest of the run goes on. Attributes are a fixed short list per kind: never Lambda
// environment variables, user data, tags beyond Name, or anything inside a bucket or queue.
import { randomBytes as cryptoRandomBytes } from 'node:crypto'
import { amzDateOf, signRequest } from '../sigv4.mjs'
import { at, many, parseXmlInTurns } from '../xml.mjs'

export const id = 'aws'
export const name = 'AWS'

export const LIMITS = Object.freeze({
  maxResources: 2000,
  maxCalls: 1500,
  maxPagesPerList: 50,
  maxRegions: 30,
  timeoutMs: 20_000,
  maxBodyBytes: 8 * 1024 * 1024,
  sessionSeconds: 900,
})

// The only calls this module can make: service -> actions. Everything else is refused before a
// request exists. sts:AssumeRole reads nothing and changes nothing: it is how Slatebox gets the
// role's 15-minute read keys.
export const READ_ACTIONS = Object.freeze({
  sts: Object.freeze(['AssumeRole']),
  ec2: Object.freeze(['DescribeVpcs', 'DescribeSubnets', 'DescribeSecurityGroups', 'DescribeInstances']),
  elasticloadbalancing: Object.freeze(['DescribeLoadBalancers']),
  rds: Object.freeze(['DescribeDBInstances']),
  elasticache: Object.freeze(['DescribeCacheClusters']),
  s3: Object.freeze(['ListBuckets']),
  route53: Object.freeze(['ListHostedZones']),
  cloudfront: Object.freeze(['ListDistributions']),
  eks: Object.freeze(['ListClusters', 'DescribeCluster', 'ListNodegroups', 'DescribeNodegroup']),
  lambda: Object.freeze(['ListFunctions']),
  ecs: Object.freeze(['ListClusters', 'DescribeClusters', 'ListServices', 'DescribeServices']),
  sqs: Object.freeze(['ListQueues']),
})

// The role's policy, IAM's names (S3's ListBuckets is s3:ListAllMyBuckets; ELBv2 is
// elasticloadbalancing). Kept equal to the template's by the tests.
export const POLICY_ACTIONS = Object.freeze([
  'ec2:DescribeVpcs', 'ec2:DescribeSubnets', 'ec2:DescribeSecurityGroups', 'ec2:DescribeInstances',
  'elasticloadbalancing:DescribeLoadBalancers',
  'rds:DescribeDBInstances',
  'elasticache:DescribeCacheClusters',
  's3:ListAllMyBuckets',
  'route53:ListHostedZones',
  'cloudfront:ListDistributions',
  'eks:ListClusters', 'eks:DescribeCluster', 'eks:ListNodegroups', 'eks:DescribeNodegroup',
  'lambda:ListFunctions',
  'ecs:ListClusters', 'ecs:DescribeClusters', 'ecs:ListServices', 'ecs:DescribeServices',
  'sqs:ListQueues',
])

const JSON_SERVICES = Object.freeze({
  ecs: { target: 'AmazonEC2ContainerServiceV20141113', contentType: 'application/x-amz-json-1.1' },
  sqs: { target: 'AmazonSQS', contentType: 'application/x-amz-json-1.0' },
})

export class ReadOnlyRefused extends Error {
  constructor(what) {
    super(`Slatebox reads AWS only; ${what} is not a read call it makes.`)
    this.name = 'ReadOnlyRefused'
    this.code = 'read_only'
  }
}

export class AwsError extends Error {
  constructor(code, status) {
    super(`AWS answered ${code || 'an error'}${status ? ` (${status})` : ''}.`)
    this.name = 'AwsError'
    this.code = String(code || 'error').slice(0, 80)
    this.status = status
  }
}

/** Throws unless service:action is one of READ_ACTIONS and the method fits its protocol. */
export function assertReadOnly(service, action, method) {
  const allowed = Object.hasOwn(READ_ACTIONS, service) && READ_ACTIONS[service].includes(action)
  if (!allowed) throw new ReadOnlyRefused(`${service}:${action}`)
  const expected = Object.hasOwn(JSON_SERVICES, service) ? 'POST' : 'GET'
  if (method !== expected) throw new ReadOnlyRefused(`${method} ${service}:${action}`)
}

// ---- connect ---------------------------------------------------------------------------------

export const TEMPLATE_FILE = 'enterprise/server/infra/providers/aws-role.cfn.yaml'
export const ROLE_PREFIX = 'SlateboxReadOnly-'
const ACCOUNT_RE = /^\d{12}$/
const ROLE_NAME_RE = /^SlateboxReadOnly-[a-f0-9]{8,16}$/
const EXTERNAL_ID_RE = /^sbx-[a-f0-9]{32}$/
const PRINCIPAL_RE = /^arn:aws:iam::\d{12}:(user|role)\/[\w+=,.@/-]{1,512}$/
const REGION_RE = /^[a-z]{2}-[a-z]+-\d{1,2}$/

export const connect = Object.freeze({
  kind: 'role',
  scopes: POLICY_ACTIONS,
  help: 'Click Connect AWS: AWS opens a ready-made stack that adds a read-only role for Slatebox. Click Create stack, then type your 12-digit account number here. Delete the stack any time to cut access.',
})

const link = (label, href) => Object.freeze({ label, href })

// The connect card (gallery style): what it reads, what it never does, how to connect.
export const card = Object.freeze({
  id,
  name,
  kind: 'infrastructure',
  summary: 'See what runs in your AWS account, drawn as a living architecture slate.',
  reads: Object.freeze([
    'Networks: VPCs, subnets and security groups',
    'Servers (EC2), load balancers, RDS databases and ElastiCache',
    'Kubernetes (EKS) clusters and node groups, ECS services and Lambda functions',
    'SQS queues, S3 bucket names, Route 53 zones and CloudFront',
  ]),
  never: 'Slatebox only lists and describes. It cannot create, change, start, stop or delete anything, and it never reads what is inside your buckets, queues, databases or functions.',
  connect: Object.freeze({
    kind: 'role',
    button: 'Connect AWS',
    steps: Object.freeze([
      'Click Connect AWS. AWS opens a ready-made stack in your console.',
      'Tick the box that lets it create the read-only role, then click Create stack.',
      'Back here, type your 12-digit AWS account number. Slatebox checks the role and shows what it can see.',
    ]),
    regions: 'Pick the regions to read. S3, Route 53 and CloudFront are read once for the whole account.',
    remove: 'To cut access, delete the Slatebox stack in CloudFormation.',
  }),
  accessLinks: Object.freeze([
    link('AWS: giving a third party access with an external ID', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_common-scenarios_third-party.html'),
    link('AWS CloudFormation: your stacks', 'https://console.aws.amazon.com/cloudformation/home#/stacks'),
  ]),
})

/** A new connection's ExternalId and role name (random; the ExternalId is never chosen by the customer). */
export function newConnection({ randomBytes = cryptoRandomBytes } = {}) {
  return { externalId: 'sbx-' + randomBytes(16).toString('hex'), roleName: ROLE_PREFIX + randomBytes(4).toString('hex') }
}

/**
 * The CloudFormation quick-create address for a connection. templateUrl: where the owner hosts
 * aws-role.cfn.yaml (an https S3 address: AWS only takes templates from S3).
 */
export function quickCreateLink({ templateUrl, principalArn, externalId, roleName, region = 'us-east-1' }) {
  let template
  try {
    template = new URL(templateUrl)
  } catch {
    throw new Error('The role template address is not set (settings.infra.aws.templateUrl).')
  }
  if (template.protocol !== 'https:' || !/(^|\.)s3([.-][a-z0-9-]+(\.[a-z0-9-]+)*)?\.amazonaws\.com$/.test(template.hostname)) throw new Error('The role template must be an https S3 address.')
  if (!PRINCIPAL_RE.test(principalArn || '')) throw new Error('Slatebox’s AWS principal is not set (settings.infra.aws.principalArn).')
  if (!EXTERNAL_ID_RE.test(externalId || '') || !ROLE_NAME_RE.test(roleName || '')) throw new Error('Not a Slatebox AWS connection.')
  if (!REGION_RE.test(region)) throw new Error('Not an AWS region.')
  const params = new URLSearchParams({
    templateURL: template.href,
    stackName: roleName,
    param_SlateboxPrincipal: principalArn,
    param_ExternalId: externalId,
    param_RoleName: roleName,
  })
  return `https://${region}.console.aws.amazon.com/cloudformation/home?region=${region}#/stacks/create/review?${params}`
}

/** The connection a customer finished: their account number, checked, with the stored ExternalId and role name. */
export function connectionFrom({ accountId, roleName, externalId }) {
  const account = String(accountId ?? '').replace(/[\s-]/g, '')
  if (!ACCOUNT_RE.test(account)) throw new Error('An AWS account number is 12 digits.')
  if (!EXTERNAL_ID_RE.test(externalId || '') || !ROLE_NAME_RE.test(roleName || '')) throw new Error('Not a Slatebox AWS connection.')
  return { accountId: account, roleName, externalId, roleArn: `arn:aws:iam::${account}:role/${roleName}` }
}

/** The regions to read: valid AWS commercial regions, de-duplicated, at most LIMITS.maxRegions. */
export function regionsOf(regions) {
  const list = [...new Set(many(regions).map((r) => String(r).trim().toLowerCase()))].filter((r) => REGION_RE.test(r))
  return (list.length ? list : ['us-east-1']).slice(0, LIMITS.maxRegions)
}

// ---- calls -----------------------------------------------------------------------------------

function createCaller({ fetch, credentials, now, counter }) {
  const send = async ({ service, region, host, action, method, path = '/', query = [], headers = {}, body = '' }) => {
    assertReadOnly(service, action, method)
    if (counter.calls >= LIMITS.maxCalls) throw Object.assign(new Error('call cap'), { code: 'call_cap' })
    counter.calls++
    const signed = signRequest({ method, host, path, query, headers, body, region, service, credentials: credentials(), amzDate: amzDateOf(now()) })
    let response
    try {
      response = await fetch(signed.url, { method, headers: signed.headers, body: method === 'GET' ? undefined : body, redirect: 'error', signal: AbortSignal.timeout(LIMITS.timeoutMs) })
    } catch (error) {
      throw new AwsError(error?.name === 'TimeoutError' ? 'Timeout' : 'NetworkError')
    }
    const text = await response.text()
    if (text.length > LIMITS.maxBodyBytes) throw new AwsError('AnswerTooLarge', response.status)
    if (!response.ok) throw new AwsError(errorCodeOf(text), response.status)
    return text
  }
  return {
    /** AWS Query protocol (EC2, ELBv2, RDS, ElastiCache, STS): GET with Action and Version. */
    async query(service, region, action, version, params = {}) {
      const host = service === 'sts' ? `sts.${region}.amazonaws.com` : `${service}.${region}.amazonaws.com`
      return parseXmlInTurns(await send({ service, region, host, action, method: 'GET', query: { Action: action, Version: version, ...params } }))
    },
    /** REST (EKS, Lambda JSON; S3, Route 53, CloudFront XML): GET a path. */
    async rest(service, region, action, path, params = {}, { global = false, xml = false } = {}) {
      const host = global ? `${service}.amazonaws.com` : `${service}.${region}.amazonaws.com`
      const text = await send({ service, region: global ? 'us-east-1' : region, host, action, method: 'GET', path, query: params })
      return xml ? parseXmlInTurns(text) : JSON.parse(text || '{}')
    },
    /** AWS JSON protocol (ECS, SQS): POST with X-Amz-Target. */
    async json(service, region, action, body = {}) {
      const spec = JSON_SERVICES[service]
      if (!spec) throw new ReadOnlyRefused(`${service}:${action}`)
      const text = await send({ service, region, host: `${service}.${region}.amazonaws.com`, action, method: 'POST', headers: { 'content-type': spec.contentType, 'x-amz-target': `${spec.target}.${action}` }, body: JSON.stringify(body) })
      return JSON.parse(text || '{}')
    },
  }
}

/** The error code in an AWS error answer (XML or JSON), never its message. */
export function errorCodeOf(text) {
  try {
    const json = JSON.parse(text)
    const raw = json.__type || json.code || json.Code || json.errorCode
    if (raw) return String(raw).split('#').pop().split(':')[0]
  } catch {}
  const match = /<Code>\s*([\w.]+)\s*<\/Code>/.exec(String(text))
  return match ? match[1] : 'Error'
}

/**
 * Pages through a list: page(token) -> { items, next }. Stops on no token, a repeated token or the
 * page cap; onCut() is told when the page cap left pages unread (the run then says so in capped).
 */
async function* pagesOf(page, onCut = () => {}) {
  let token
  const seen = new Set()
  for (let n = 0; n < LIMITS.maxPagesPerList; n++) {
    const { items, next } = await page(token)
    for (const item of items) yield item
    if (!next || seen.has(next)) return
    seen.add(next)
    token = next
  }
  onCut()
}

async function assumeRole(caller, connection) {
  const answer = await caller.query('sts', 'us-east-1', 'AssumeRole', '2011-06-15', {
    RoleArn: connection.roleArn,
    RoleSessionName: 'slatebox-inventory',
    ExternalId: connection.externalId,
    DurationSeconds: String(LIMITS.sessionSeconds),
  })
  const creds = at(answer, 'AssumeRoleResponse.AssumeRoleResult.Credentials')
  if (!creds?.AccessKeyId || !creds?.SecretAccessKey || !creds?.SessionToken) throw new AwsError('NoCredentials')
  return { accessKeyId: creds.AccessKeyId, secretAccessKey: creds.SecretAccessKey, sessionToken: creds.SessionToken }
}

// ---- inventory -------------------------------------------------------------------------------

const nameTag = (tagSet) => many(at(tagSet, 'item')).find((t) => t?.key === 'Name')?.value
const num = (v) => (v === undefined || v === '' ? undefined : Number(v))
const bool = (v) => (v === undefined || v === '' ? undefined : v === true || v === 'true')
const clean = (attrs) => Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)))
const nameFromArn = (arn) => String(arn || '').split(/[/:]/).pop()

function collector(max) {
  const resources = new Map()
  const edges = []
  const state = { capped: null }
  return {
    state,
    full: () => resources.size >= max,
    add(resource) {
      if (!resource?.id || resources.has(resource.id)) return true
      if (resources.size >= max) return false
      resources.set(resource.id, { ...resource, provider: id, attrs: clean(resource.attrs || {}) })
      return true
    },
    edge(from, to, kind) {
      if (from && to && from !== to) edges.push({ from, to, kind })
    },
    result() {
      const kept = edges.filter((e) => resources.has(e.from) && resources.has(e.to))
      const unique = [...new Map(kept.map((e) => [`${e.from}|${e.to}|${e.kind}`, e])).values()]
      return { resources: [...resources.values()].map((r) => (r.parentId && !resources.has(r.parentId) ? { ...r, parentId: null } : r)), edges: unique }
    },
  }
}

const READERS = [
  // ---- account-wide ----
  {
    service: 's3', global: true,
    async read({ pages, call, add, account }) {
      for await (const b of pages(async (token) => {
        const x = await call.rest('s3', 'us-east-1', 'ListBuckets', '/', { 'max-buckets': '1000', 'continuation-token': token }, { global: true, xml: true })
        return { items: many(at(x, 'ListAllMyBucketsResult.Buckets.Bucket')), next: at(x, 'ListAllMyBucketsResult.ContinuationToken') }
      })) {
        if (!add({ id: `arn:aws:s3:::${b.Name}`, kind: 'bucket', name: b.Name, region: b.BucketRegion || null, parentId: null, attrs: { createdAt: b.CreationDate, account } })) return
      }
    },
  },
  {
    service: 'route53', global: true,
    async read({ pages, call, add }) {
      for await (const z of pages(async (token) => {
        const x = await call.rest('route53', 'us-east-1', 'ListHostedZones', '/2013-04-01/hostedzone', { maxitems: '100', marker: token }, { global: true, xml: true })
        const r = at(x, 'ListHostedZonesResponse')
        return { items: many(at(r, 'HostedZones.HostedZone')), next: bool(r?.IsTruncated) ? r.NextMarker : null }
      })) {
        const zoneId = String(z.Id || '').replace(/^\/hostedzone\//, '')
        if (!add({ id: `arn:aws:route53:::hostedzone/${zoneId}`, kind: 'dns', name: String(z.Name || zoneId).replace(/\.$/, ''), region: null, parentId: null, attrs: { private: bool(at(z, 'Config.PrivateZone')), records: num(z.ResourceRecordSetCount) } })) return
      }
    },
  },
  {
    service: 'cloudfront', global: true,
    async read({ pages, call, add, edge, later }) {
      for await (const d of pages(async (token) => {
        const x = await call.rest('cloudfront', 'us-east-1', 'ListDistributions', '/2020-05-31/distribution', { MaxItems: '100', Marker: token }, { global: true, xml: true })
        const list = at(x, 'DistributionList')
        return { items: many(at(list, 'Items.DistributionSummary')), next: bool(list?.IsTruncated) ? list.NextMarker : null }
      })) {
        const aliases = many(at(d, 'Aliases.Items.CNAME'))
        const origins = many(at(d, 'Origins.Items.Origin')).map((o) => String(o.DomainName || '').toLowerCase())
        if (!add({ id: d.ARN, kind: 'cdn', name: aliases[0] || d.DomainName || d.Id, region: null, parentId: null, attrs: { domain: d.DomainName, aliases, status: d.Status, enabled: bool(d.Enabled) } })) return
        later(({ byDomain }) => {
          for (const origin of origins) {
            const target = byDomain(origin)
            if (target) edge(d.ARN, target, 'routesTo')
          }
        })
      }
    },
  },
  // ---- per region ----
  {
    service: 'ec2',
    async read({ pages, call, add, edge, region, account }) {
      const ec2 = (action, list, item) => pages(async (token) => {
        const x = await call.query('ec2', region, action, '2016-11-15', { MaxResults: '200', NextToken: token })
        const r = x[`${action}Response`]
        return { items: many(at(r, `${list}.item`)).map((v) => (item ? item(v) : v)), next: r?.nextToken }
      })
      const arn = (type, rid) => `arn:aws:ec2:${region}:${account}:${type}/${rid}`
      for await (const v of ec2('DescribeVpcs', 'vpcSet')) {
        if (!add({ id: arn('vpc', v.vpcId), kind: 'network', name: nameTag(v.tagSet) || v.vpcId, region, parentId: null, attrs: { cidr: v.cidrBlock, isDefault: bool(v.isDefault), state: v.state } })) return
      }
      for await (const s of ec2('DescribeSubnets', 'subnetSet')) {
        if (!add({ id: arn('subnet', s.subnetId), kind: 'subnet', name: nameTag(s.tagSet) || s.subnetId, region, parentId: arn('vpc', s.vpcId), attrs: { cidr: s.cidrBlock, zone: s.availabilityZone, public: bool(s.mapPublicIpOnLaunch) } })) return
      }
      for await (const g of ec2('DescribeSecurityGroups', 'securityGroupInfo')) {
        const open = many(at(g, 'ipPermissions.item')).map((p) => ({ protocol: p.ipProtocol, from: num(p.fromPort), to: num(p.toPort), world: many(at(p, 'ipRanges.item')).some((r) => r?.cidrIp === '0.0.0.0/0') }))
        if (!add({ id: arn('security-group', g.groupId), kind: 'firewall', name: g.groupName || g.groupId, region, parentId: g.vpcId ? arn('vpc', g.vpcId) : null, attrs: { inbound: open.slice(0, 20) } })) return
      }
      for await (const reservation of ec2('DescribeInstances', 'reservationSet')) {
        for (const i of many(at(reservation, 'instancesSet.item'))) {
          const rid = arn('instance', i.instanceId)
          if (!add({ id: rid, kind: 'compute', name: nameTag(i.tagSet) || i.instanceId, region, parentId: i.subnetId ? arn('subnet', i.subnetId) : null, attrs: { type: i.instanceType, state: at(i, 'instanceState.name'), zone: at(i, 'placement.availabilityZone'), privateIp: i.privateIpAddress, publicIp: i.ipAddress, platform: i.platformDetails } })) return
          for (const sg of many(at(i, 'groupSet.item'))) edge(rid, arn('security-group', sg.groupId), 'protectedBy')
        }
      }
    },
  },
  {
    service: 'elasticloadbalancing',
    async read({ pages, call, add, edge, region, account, domain }) {
      for await (const lb of pages(async (token) => {
        const x = await call.query('elasticloadbalancing', region, 'DescribeLoadBalancers', '2015-12-01', { PageSize: '400', Marker: token })
        const r = at(x, 'DescribeLoadBalancersResponse.DescribeLoadBalancersResult')
        return { items: many(at(r, 'LoadBalancers.member')), next: r?.NextMarker }
      })) {
        const vpc = lb.VpcId ? `arn:aws:ec2:${region}:${account}:vpc/${lb.VpcId}` : null
        if (!add({ id: lb.LoadBalancerArn, kind: 'loadBalancer', name: lb.LoadBalancerName, region, parentId: vpc, attrs: { type: lb.Type, scheme: lb.Scheme, dns: lb.DNSName, state: at(lb, 'State.Code') } })) return
        domain(lb.DNSName, lb.LoadBalancerArn)
        for (const z of many(at(lb, 'AvailabilityZones.member'))) if (z.SubnetId) edge(lb.LoadBalancerArn, `arn:aws:ec2:${region}:${account}:subnet/${z.SubnetId}`, 'in')
        for (const sg of many(at(lb, 'SecurityGroups.member'))) edge(lb.LoadBalancerArn, `arn:aws:ec2:${region}:${account}:security-group/${sg}`, 'protectedBy')
      }
    },
  },
  {
    service: 'rds',
    async read({ pages, call, add, edge, region, account }) {
      for await (const db of pages(async (token) => {
        const x = await call.query('rds', region, 'DescribeDBInstances', '2014-10-31', { MaxRecords: '100', Marker: token })
        const r = at(x, 'DescribeDBInstancesResponse.DescribeDBInstancesResult')
        return { items: many(at(r, 'DBInstances.DBInstance')), next: r?.Marker }
      })) {
        const vpcId = at(db, 'DBSubnetGroup.VpcId')
        if (!add({ id: db.DBInstanceArn, kind: 'database', name: db.DBInstanceIdentifier, region, parentId: vpcId ? `arn:aws:ec2:${region}:${account}:vpc/${vpcId}` : null, attrs: { engine: db.Engine, version: db.EngineVersion, class: db.DBInstanceClass, multiAz: bool(db.MultiAZ), status: db.DBInstanceStatus, cluster: db.DBClusterIdentifier, public: bool(db.PubliclyAccessible) } })) return
        for (const sg of many(at(db, 'VpcSecurityGroups.VpcSecurityGroupMembership'))) edge(db.DBInstanceArn, `arn:aws:ec2:${region}:${account}:security-group/${sg.VpcSecurityGroupId}`, 'protectedBy')
      }
    },
  },
  {
    service: 'elasticache',
    async read({ pages, call, add, edge, region, account }) {
      for await (const c of pages(async (token) => {
        const x = await call.query('elasticache', region, 'DescribeCacheClusters', '2015-02-02', { MaxRecords: '100', Marker: token })
        const r = at(x, 'DescribeCacheClustersResponse.DescribeCacheClustersResult')
        return { items: many(at(r, 'CacheClusters.CacheCluster')), next: r?.Marker }
      })) {
        const rid = c.ARN || `arn:aws:elasticache:${region}:${account}:cluster:${c.CacheClusterId}`
        if (!add({ id: rid, kind: 'cache', name: c.ReplicationGroupId || c.CacheClusterId, region, parentId: null, attrs: { engine: c.Engine, version: c.EngineVersion, nodeType: c.CacheNodeType, nodes: num(c.NumCacheNodes), status: c.CacheClusterStatus } })) return
        for (const sg of many(at(c, 'SecurityGroups.member'))) edge(rid, `arn:aws:ec2:${region}:${account}:security-group/${sg.SecurityGroupId}`, 'protectedBy')
      }
    },
  },
  {
    service: 'eks',
    async read({ pages, call, add, edge, region, account }) {
      const names = []
      for await (const n of pages(async (token) => {
        const r = await call.rest('eks', region, 'ListClusters', '/clusters', { maxResults: '100', nextToken: token })
        return { items: many(r.clusters), next: r.nextToken }
      })) names.push(n)
      for (const clusterName of names) {
        const { cluster: c = {} } = await call.rest('eks', region, 'DescribeCluster', `/clusters/${clusterName}`)
        const cid = c.arn || `arn:aws:eks:${region}:${account}:cluster/${clusterName}`
        const vpc = at(c, 'resourcesVpcConfig.vpcId')
        if (!add({ id: cid, kind: 'cluster', name: clusterName, region, parentId: vpc ? `arn:aws:ec2:${region}:${account}:vpc/${vpc}` : null, attrs: { platform: 'eks', version: c.version, status: c.status } })) return
        for (const sg of many(at(c, 'resourcesVpcConfig.securityGroupIds'))) edge(cid, `arn:aws:ec2:${region}:${account}:security-group/${sg}`, 'protectedBy')
        for await (const ng of pages(async (token) => {
          const r = await call.rest('eks', region, 'ListNodegroups', `/clusters/${clusterName}/node-groups`, { maxResults: '100', nextToken: token })
          return { items: many(r.nodegroups), next: r.nextToken }
        })) {
          const { nodegroup: g = {} } = await call.rest('eks', region, 'DescribeNodegroup', `/clusters/${clusterName}/node-groups/${ng}`)
          if (!add({ id: g.nodegroupArn || `${cid}/nodegroup/${ng}`, kind: 'nodePool', name: ng, region, parentId: cid, attrs: { instanceTypes: many(g.instanceTypes), min: g.scalingConfig?.minSize, max: g.scalingConfig?.maxSize, desired: g.scalingConfig?.desiredSize, status: g.status } })) return
        }
      }
    },
  },
  {
    service: 'lambda',
    async read({ pages, call, add, edge, region, account }) {
      for await (const f of pages(async (token) => {
        const r = await call.rest('lambda', region, 'ListFunctions', '/2015-03-31/functions/', { MaxItems: '50', Marker: token })
        return { items: many(r.Functions), next: r.NextMarker }
      })) {
        // Never Environment (it holds secrets), Code or Layers' contents: the fixed list below only.
        const vpc = at(f, 'VpcConfig.VpcId')
        if (!add({ id: f.FunctionArn, kind: 'function', name: f.FunctionName, region, parentId: vpc ? `arn:aws:ec2:${region}:${account}:vpc/${vpc}` : null, attrs: { runtime: f.Runtime, memoryMb: f.MemorySize, timeoutS: f.Timeout, architectures: many(f.Architectures), packageType: f.PackageType } })) return
        for (const sg of many(at(f, 'VpcConfig.SecurityGroupIds'))) edge(f.FunctionArn, `arn:aws:ec2:${region}:${account}:security-group/${sg}`, 'protectedBy')
      }
    },
  },
  {
    service: 'ecs',
    async read({ pages, call, add, edge, region, account }) {
      const arns = []
      for await (const a of pages(async (token) => {
        const r = await call.json('ecs', region, 'ListClusters', { maxResults: 100, nextToken: token })
        return { items: many(r.clusterArns), next: r.nextToken }
      })) arns.push(a)
      for (let i = 0; i < arns.length; i += 100) {
        const r = await call.json('ecs', region, 'DescribeClusters', { clusters: arns.slice(i, i + 100) })
        for (const c of many(r.clusters)) if (!add({ id: c.clusterArn, kind: 'cluster', name: c.clusterName, region, parentId: null, attrs: { platform: 'ecs', status: c.status, services: c.activeServicesCount, runningTasks: c.runningTasksCount } })) return
      }
      for (const cluster of arns) {
        const serviceArns = []
        for await (const s of pages(async (token) => {
          const r = await call.json('ecs', region, 'ListServices', { cluster, maxResults: 100, nextToken: token })
          return { items: many(r.serviceArns), next: r.nextToken }
        })) serviceArns.push(s)
        for (let i = 0; i < serviceArns.length; i += 10) {
          const r = await call.json('ecs', region, 'DescribeServices', { cluster, services: serviceArns.slice(i, i + 10) })
          for (const s of many(r.services)) {
            if (!add({ id: s.serviceArn, kind: 'service', name: s.serviceName, region, parentId: cluster, attrs: { launchType: s.launchType, desired: s.desiredCount, running: s.runningCount, status: s.status } })) return
            const net = at(s, 'networkConfiguration.awsvpcConfiguration') || {}
            for (const sub of many(net.subnets)) edge(s.serviceArn, `arn:aws:ec2:${region}:${account}:subnet/${sub}`, 'in')
            for (const sg of many(net.securityGroups)) edge(s.serviceArn, `arn:aws:ec2:${region}:${account}:security-group/${sg}`, 'protectedBy')
          }
        }
      }
    },
  },
  {
    service: 'sqs',
    async read({ pages, call, add, region }) {
      for await (const url of pages(async (token) => {
        const r = await call.json('sqs', region, 'ListQueues', { MaxResults: 1000, NextToken: token })
        return { items: many(r.QueueUrls), next: r.NextToken }
      })) {
        const [, acct, queue] = /\/(\d{12})\/([\w-]+(?:\.fifo)?)$/.exec(String(url)) || []
        if (!queue) continue
        if (!add({ id: `arn:aws:sqs:${region}:${acct}:${queue}`, kind: 'queue', name: queue, region, parentId: null, attrs: { fifo: queue.endsWith('.fifo') } })) return
      }
    },
  },
]

export const SERVICES = Object.freeze(READERS.map((r) => r.service))

/**
 * ctx: { fetch, principal: () => ({ accessKeyId, secretAccessKey, sessionToken? }) (or a promise),
 *        connection: { accountId, roleName, externalId }, now?, maxResources?, services? }
 * -> { resources, edges, regions, capped: null | { limit, reason, stoppedAt, notRead: [...] }, errors: [{ service, region, code }], calls }
 */
export async function inventory(ctx, { regions } = {}) {
  const { fetch, principal, now = Date.now } = ctx
  const connection = connectionFrom(ctx.connection || {})
  const chosen = regionsOf(regions)
  const max = Math.max(1, Math.min(ctx.maxResources ?? LIMITS.maxResources, LIMITS.maxResources))
  const only = ctx.services ? new Set(ctx.services) : null
  const counter = { calls: 0 }
  const base = await principal()
  const stsCaller = createCaller({ fetch, credentials: () => base, now, counter })
  const roleKeys = await assumeRole(stsCaller, connection)
  const call = createCaller({ fetch, credentials: () => roleKeys, now, counter })
  const out = collector(max)
  const errors = []
  const laters = []
  const domains = new Map()
  const plan = [
    ...READERS.filter((r) => r.global).map((r) => ({ reader: r, region: null })),
    ...chosen.flatMap((region) => READERS.filter((r) => !r.global).map((reader) => ({ reader, region }))),
  ].filter(({ reader }) => !only || only.has(reader.service))
  let capped = null
  const pageCuts = []
  for (let i = 0; i < plan.length; i++) {
    const { reader, region } = plan[i]
    const where = `${reader.service}${region ? ` in ${region}` : ''}`
    let stopped = false
    const add = (r) => {
      const ok = out.add(r)
      if (!ok) stopped = true
      return ok
    }
    try {
      await reader.read({
        pages: (page) => pagesOf(page, () => { if (!pageCuts.includes(where)) pageCuts.push(where) }),
        call, add, region, account: connection.accountId,
        edge: out.edge, later: (fn) => laters.push(fn),
        domain: (dns, rid) => dns && domains.set(String(dns).toLowerCase().replace(/\.$/, ''), rid),
      })
    } catch (error) {
      if (error instanceof ReadOnlyRefused) throw error
      if (error?.code === 'call_cap') stopped = true
      else errors.push({ service: reader.service, region, code: error instanceof AwsError ? error.code : 'Unreadable' })
    }
    if (stopped || out.full()) {
      const rest = plan.slice(i + 1).map((p) => `${p.reader.service}${p.region ? ` in ${p.region}` : ''}`)
      if (stopped || rest.length) {
        capped = { limit: counter.calls >= LIMITS.maxCalls ? LIMITS.maxCalls : max, reason: counter.calls >= LIMITS.maxCalls ? 'calls' : 'resources', stoppedAt: where, notRead: rest }
        break
      }
    }
  }
  const byDomain = (host) => {
    const h = String(host).toLowerCase()
    if (domains.has(h)) return domains.get(h)
    const bucket = /^([a-z0-9.-]+)\.s3(?:[.-][a-z0-9-]+(?:\.[a-z0-9-]+)*)?\.amazonaws\.com$/.exec(h)
    return bucket ? `arn:aws:s3:::${bucket[1]}` : null
  }
  for (const fn of laters) fn({ byDomain })
  // a list longer than the page cap: the run read part of it, and says which
  if (!capped && pageCuts.length) capped = { limit: LIMITS.maxPagesPerList, reason: 'pages', stoppedAt: pageCuts.join(', '), notRead: [] }
  return { ...out.result(), regions: chosen, capped, errors, calls: counter.calls }
}

/** In words: what a run read and where it stopped (for the slate's footnote). */
export function describeRun({ resources, capped, errors }) {
  const parts = [`Read ${resources.length} AWS resource${resources.length === 1 ? '' : 's'}.`]
  if (capped?.reason === 'pages') parts.push(`Read only the first ${capped.limit} pages of: ${capped.stoppedAt}.`)
  else if (capped) parts.push(`Stopped at ${capped.limit} ${capped.reason === 'calls' ? 'calls' : 'resources'} during ${capped.stoppedAt}${capped.notRead.length ? `; not read: ${capped.notRead.join(', ')}` : ''}.`)
  if (errors.length) parts.push(`Could not read: ${errors.map((e) => `${e.service}${e.region ? ` in ${e.region}` : ''} (${e.code})`).join(', ')}.`)
  return parts.join(' ')
}

/**
 * Slatebox's principal, from settings.infra.aws ({ principalArn, accessKeyId, secret: sealed })
 * opened with the vault, else the server's secret env (SLATEBOX_AWS_ACCESS_KEY_ID,
 * SLATEBOX_AWS_SECRET_ACCESS_KEY), with its ARN (settings.infra.aws.principalArn or
 * SLATEBOX_AWS_PRINCIPAL_ARN). Null when the ARN or the key is missing (AWS is then not offered).
 */
export function principalFrom({ settings = {}, env = {}, master = null, open = null } = {}) {
  const aws = settings?.infra?.aws || {}
  const principalArn = aws.principalArn || env.SLATEBOX_AWS_PRINCIPAL_ARN || null
  if (!principalArn || !PRINCIPAL_RE.test(principalArn)) return null
  if (aws.accessKeyId && aws.secret && master && open) {
    const secretAccessKey = open({ master, owner: { ownerType: 'infra', ownerId: 'aws-principal', provider: aws.accessKeyId }, cipher: aws.secret })
    return { principalArn, credentials: () => ({ accessKeyId: aws.accessKeyId, secretAccessKey }) }
  }
  if (env.SLATEBOX_AWS_ACCESS_KEY_ID && env.SLATEBOX_AWS_SECRET_ACCESS_KEY) {
    const keys = { accessKeyId: env.SLATEBOX_AWS_ACCESS_KEY_ID, secretAccessKey: env.SLATEBOX_AWS_SECRET_ACCESS_KEY }
    return { principalArn, credentials: () => ({ ...keys }) }
  }
  return null
}

export default { id, name, connect, card, inventory, LIMITS }
