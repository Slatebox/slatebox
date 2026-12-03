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
// Later phases (AWS with IAM/SigV4, Google Cloud's OAuth without dynamic client registration, Azure,
// Linode, Scaleway, a Kubernetes in-cluster helper) are listed with later: true: designed for, not offered.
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
    keyHint: 'Paste a Hetzner Cloud API token with Read permission. It is kept sealed and never shown again.',
    keyLinks: [{ label: 'Make a read-only token (Hetzner Console › Security › API tokens)', href: 'https://docs.hetzner.com/cloud/api/getting-started/generating-api-token/' }],
  },
  // later phases: designed for, not offered yet
  { id: 'aws', name: 'AWS', via: 'later', later: true, tf: /^aws_/ },
  { id: 'gcp', name: 'Google Cloud', via: 'later', later: true, tf: /^google_/ },
  { id: 'azure', name: 'Azure', via: 'later', later: true, tf: /^azurerm_/ },
  { id: 'linode', name: 'Akamai (Linode)', via: 'later', later: true, tf: /^linode_/ },
  { id: 'scaleway', name: 'Scaleway', via: 'later', later: true, tf: /^scaleway_/ },
  { id: 'kubernetes', name: 'Kubernetes', via: 'later', later: true, tf: /^kubernetes_/ },
].map((p) => Object.freeze(p)))

/** The providers a person can connect now (the live setting's choices). */
export const INFRA_PROVIDER_IDS = Object.freeze(INFRA_PROVIDERS.filter((p) => !p.later).map((p) => p.id))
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
export const RESOURCE_KINDS = Object.freeze(['server', 'cluster', 'database', 'cache', 'loadbalancer', 'volume', 'bucket', 'network', 'firewall', 'domain', 'app', 'function', 'registry', 'cdn', 'ip', 'queue'])
