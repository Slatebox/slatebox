// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The clouds Living architecture: infrastructure can list what is actually running in (owner
// 2026-12-03): read-only by design, it only lists and describes. Browser-safe data, read by the
// recipe's manifest (the live setting's choices), its settings picker (Connect on each), the clouds
// vendor (enterprise/server/recipes/vendors/clouds) and the drift check.
//   via 'mcp'  the provider's own hosted MCP server, signed in with OAuth in one click (the outside agent
//              gallery's card, enterprise/common/gallery.mjs): only its list and get tools are ever called
//   via 'key'  the provider's own API with a read-only token the person pastes once into Connect; it is
//              sealed in the credentials vault and never shown back (Hetzner has no MCP server)
//              (also Linode: one personal access token; Scaleway: a read-only IAM application's access
//              key, secret key and Project ID)
//   via 'role'  AWS: a read-only role the person adds with AWS's own one-click stack, then their account number
//   via 'oauth' Google Cloud and Azure: the person's own sign-in with a read-only scope
//   via 'agent' Kubernetes: a small read-only reporter in the cluster that sends snapshots out
// The last six are read through the provider registry (registry: true, enterprise/server/infra/registry.mjs).
// One with setup: '<step>' needs a step by whoever runs this Slatebox (OWNER_SETUP, docs/infra-providers.md)
// before Connect is offered; until then it is listed, switched off, saying what it waits for.
// places: what a person picks to draw once signed in (Google Cloud projects, Azure subscriptions), as the
// recipe's live setting names it; none picked, none read.
// kinds: what a registry provider's run lists; a declared resource of another kind is never called missing.
// Addresses verified on each provider's own site, 2026-12-03.

export const INFRA_PROVIDERS = Object.freeze([
  {
    id: 'digitalocean', name: 'DigitalOcean', via: 'mcp', galleryId: 'digitalocean',
    // the MCP router: one sign-in for every DigitalOcean service (find_tools, retrieve_schema, invoke_tool)
    address: 'https://mcp.digitalocean.com/mcp', router: true, tf: /^digitalocean_/,
    regions: ['nyc1', 'nyc3', 'sfo2', 'sfo3', 'ams3', 'sgp1', 'lon1', 'fra1', 'tor1', 'blr1', 'syd1', 'atl1'],
  },
  {
    id: 'ovhcloud', name: 'OVHcloud', via: 'mcp', galleryId: 'ovhcloud',
    // one address per OVHcloud area (its MCP server page): the region picks it, Europe by default
    address: 'https://mcp.eu.ovhcloud.com/mcp',
    addresses: { eu: 'https://mcp.eu.ovhcloud.com/mcp', us: 'https://mcp.us.ovhcloud.com/mcp', ca: 'https://mcp.ca.ovhcloud.com/mcp' },
    tf: /^ovh_/, regions: ['eu', 'us', 'ca'],
  },
  { id: 'vultr', name: 'Vultr', via: 'mcp', galleryId: 'vultr', address: 'https://mcp.vultr.com/mcp', tf: /^vultr_/, regions: [] },
  {
    id: 'hetzner', name: 'Hetzner Cloud', via: 'key', address: 'https://api.hetzner.cloud/v1', tf: /^hcloud_/, regions: ['fsn1', 'nbg1', 'hel1', 'ash', 'hil', 'sin'],
    fields: [{ key: 'token', label: 'Read-only API token', secret: true }],
    keyHint: 'Paste a Hetzner Cloud API token with Read permission. It is kept sealed and never shown again.',
    keyLinks: [{ label: 'Make a read-only token (Hetzner Console › Security › API tokens)', href: 'https://docs.hetzner.com/cloud/api/getting-started/generating-api-token/' }],
  },
  // read through the provider registry (enterprise/server/infra)
  {
    id: 'aws', name: 'AWS', via: 'role', registry: true, setup: 'aws', tf: /^aws_/, address: 'infra:aws',
    // a run reads only the regions named (us-east-1 when none is), so where a declared resource runs must be known
    regionScoped: true, defaultRegions: ['us-east-1'],
    regions: ['us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-central-1', 'eu-north-1', 'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'sa-east-1'],
    kinds: ['server', 'network', 'firewall', 'loadbalancer', 'database', 'cache', 'bucket', 'domain', 'cdn', 'cluster', 'function', 'queue', 'app'],
    fields: [{ key: 'accountId', label: '12-digit account number' }],
  },
  {
    id: 'gcp', name: 'Google Cloud', via: 'oauth', registry: true, setup: 'gcp', places: { key: 'projects', one: 'project', many: 'projects' }, tf: /^google_/, address: 'google://cloud', regions: [],
    kinds: ['server', 'network', 'firewall', 'loadbalancer', 'database', 'cache', 'bucket', 'domain', 'cluster', 'function', 'queue', 'app'],
  },
  {
    id: 'azure', name: 'Azure', via: 'oauth', registry: true, setup: 'azure', places: { key: 'subscriptions', one: 'subscription', many: 'subscriptions' }, tf: /^azurerm_/, address: 'infra:azure', regions: [],
    kinds: ['server', 'network', 'firewall', 'loadbalancer', 'database', 'cache', 'bucket', 'domain', 'cdn', 'cluster', 'function', 'queue', 'app'],
  },
  {
    id: 'linode', name: 'Akamai (Linode)', via: 'key', registry: true, tf: /^linode_/, address: 'infra:linode', regions: [],
    kinds: ['server', 'cluster', 'loadbalancer', 'network', 'firewall', 'domain', 'database', 'bucket'],
    fields: [{ key: 'token', label: 'Read-only access token', secret: true }],
    keyHint: 'Make a personal access token with Read Only on Linodes, Kubernetes, NodeBalancers, VPCs, Domains, Firewalls, Databases and Object Storage, and No Access on the rest. It is kept sealed and never shown again.',
    keyLinks: [{ label: 'Make a read-only token (Cloud Manager › API Tokens)', href: 'https://cloud.linode.com/profile/tokens' }],
  },
  {
    id: 'scaleway', name: 'Scaleway', via: 'key', registry: true, tf: /^scaleway_/, address: 'infra:scaleway',
    regions: ['fr-par', 'nl-ams', 'pl-waw'],
    kinds: ['server', 'firewall', 'cluster', 'loadbalancer', 'network', 'database', 'cache', 'bucket', 'domain', 'app', 'function'],
    fields: [{ key: 'accessKey', label: 'Access key' }, { key: 'secretKey', label: 'Secret key', secret: true }, { key: 'projectId', label: 'Project ID' }],
    keyHint: 'Make an IAM application with read-only permission sets, give it an API key, and paste its access key, secret key and Project ID. They are kept sealed and never shown again.',
    keyLinks: [{ label: 'Scaleway: make an API key', href: 'https://www.scaleway.com/en/docs/iam/how-to/create-api-keys/' }],
  },
  {
    // a cluster's own reporter: only its workloads are compared, with the repositories' manifests and charts
    id: 'kubernetes', name: 'Kubernetes', via: 'agent', registry: true, setup: 'kubernetes', tf: /^kubernetes_/, regions: [],
    kinds: ['workload'],
  },
].map((p) => Object.freeze(p)))

/** Every provider the live setting may name (whether Connect is on here is the server's to say: OWNER_SETUP). */
export const INFRA_PROVIDER_IDS = Object.freeze(INFRA_PROVIDERS.map((p) => p.id))
/** The providers read through the provider registry (enterprise/server/infra/registry.mjs). */
export const REGISTRY_PROVIDER_IDS = Object.freeze(INFRA_PROVIDERS.filter((p) => p.registry).map((p) => p.id))
/** Where a person's pasted cloud keys and connections are sealed (the connectors sweep keeps them: credential-accounts.mjs). */
export const INFRA_KEY_ADDRESSES = Object.freeze(INFRA_PROVIDERS.filter((p) => ['key', 'role'].includes(p.via)).map((p) => p.address))

// The step whoever runs this Slatebox takes once before Connect is offered (docs/infra-providers.md), in plain words.
export const OWNER_SETUP = Object.freeze({
  aws: 'Not on yet: Slatebox needs its own AWS reader set up first.',
  gcp: 'Not on yet: Google has to approve Slatebox for read-only Google Cloud access first.',
  azure: 'Not on yet: Slatebox\'s own Microsoft app for Azure is not set up here.',
  kubernetes: 'Not on yet: the cluster reporter has to be published first.',
})
export const infraProvider = (id) => INFRA_PROVIDERS.find((p) => p.id === id) || null
/** The provider a Terraform resource type belongs to ("hcloud_server" → hetzner), or null. */
export const providerOfType = (type) => INFRA_PROVIDERS.find((p) => p.tf?.test(`${type ?? ''}`))?.id ?? null
/** The address a provider is reached at for these regions (OVHcloud: its area's). */
export function providerAddress(provider, region = null) {
  const p = typeof provider === 'string' ? infraProvider(provider) : provider
  if (!p) return null
  return (region && p.addresses?.[region]) || p.address || null
}

// What a running resource is, across providers (the drift check compares these)
export const RESOURCE_KINDS = Object.freeze(['server', 'cluster', 'database', 'cache', 'loadbalancer', 'volume', 'bucket', 'network', 'firewall', 'domain', 'app', 'function', 'registry', 'cdn', 'ip', 'queue', 'workload'])

/** What a disconnect says. drawn: slates show what this cloud ran (service.mjs cloudsDisconnect). manageUrl: where to end it at the vendor too. */
export const disconnectedWords = (label, { drawn = false, manageUrl = null } = {}) => [
  'Disconnected.',
  drawn && 'Slates already drawn keep what they show until the recipe runs again.',
  manageUrl && `To remove Slatebox from your ${label} account too, open ${manageUrl}`,
].filter(Boolean).join(' ')
