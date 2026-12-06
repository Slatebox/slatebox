// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What each infrastructure resource is: its kind (the drift check compares kinds across a repository and
// a cloud), the band it is drawn in on the overview (ways in, compute, data), and its role
// (architecture/roles.mjs: the shape, colors and icon it is drawn with), with the vendor's own icon where
// Slatebox carries that vendor's set (AWS, Azure, Google Cloud, Kubernetes: vendor-icons). Never a plain
// rectangle.
import { serviceForType } from '/imports/api/common/vendor-icons/services.mjs'
import { providerOfType } from '../../common/recipes/infra-providers.mjs'

// bands, top to bottom
export const BANDS = Object.freeze({ in: 0, compute: 1, data: 2, other: 3 })
export const BAND_OF = Object.freeze({ stack: 'compute', service: 'compute', domain: 'in', cdn: 'in', loadbalancer: 'in', ip: 'in', ingress: 'in', server: 'compute', cluster: 'compute', app: 'compute', function: 'compute', workload: 'compute', database: 'data', cache: 'data', queue: 'data', bucket: 'data', volume: 'data', registry: 'data', firewall: 'other', network: 'other' })
export const ROLE_OF = Object.freeze({ stack: 'server', service: 'service', domain: 'gateway', cdn: 'cdn', loadbalancer: 'gateway', ip: 'gateway', ingress: 'gateway', server: 'server', cluster: 'container', app: 'service', function: 'function', workload: 'service', database: 'database', cache: 'cache', queue: 'queue', bucket: 'objectstore', volume: 'storage', registry: 'storage', firewall: 'proxy', network: 'proxy' })
export const KIND_WORDS = Object.freeze({ stack: 'stack', service: 'service', domain: 'domain', cdn: 'CDN', loadbalancer: 'load balancer', ip: 'public IP', ingress: 'ingress', server: 'server', cluster: 'Kubernetes cluster', app: 'app', function: 'function', workload: 'workload', database: 'database', cache: 'cache', queue: 'queue', bucket: 'bucket', volume: 'volume', registry: 'container registry', firewall: 'firewall', network: 'network' })

// Terraform types of the clouds Slatebox has no icon set for: their kind
const TYPES = [
  // DigitalOcean
  [/^digitalocean_droplet$/, 'server'], [/^digitalocean_kubernetes_cluster$/, 'cluster'], [/^digitalocean_database_cluster$/, 'database'],
  [/^digitalocean_loadbalancer$/, 'loadbalancer'], [/^digitalocean_spaces_bucket$/, 'bucket'], [/^digitalocean_volume$/, 'volume'],
  [/^digitalocean_vpc$/, 'network'], [/^digitalocean_firewall$/, 'firewall'], [/^digitalocean_domain$/, 'domain'], [/^digitalocean_app$/, 'app'],
  [/^digitalocean_container_registry$/, 'registry'], [/^digitalocean_cdn$/, 'cdn'], [/^digitalocean_(reserved|floating)_ip$/, 'ip'],
  // Hetzner Cloud
  [/^hcloud_server$/, 'server'], [/^hcloud_load_balancer$/, 'loadbalancer'], [/^hcloud_volume$/, 'volume'], [/^hcloud_network$/, 'network'],
  [/^hcloud_firewall$/, 'firewall'], [/^hcloud_(floating|primary)_ip$/, 'ip'],
  // Vultr
  [/^vultr_instance$|^vultr_bare_metal_server$/, 'server'], [/^vultr_kubernetes$/, 'cluster'], [/^vultr_database$/, 'database'],
  [/^vultr_load_balancer$/, 'loadbalancer'], [/^vultr_block_storage$/, 'volume'], [/^vultr_object_storage$/, 'bucket'], [/^vultr_vpc2?$/, 'network'],
  [/^vultr_firewall_group$/, 'firewall'], [/^vultr_dns_domain$/, 'domain'], [/^vultr_container_registry$/, 'registry'], [/^vultr_reserved_ip$/, 'ip'],
  // OVHcloud
  [/^ovh_cloud_project_kube$/, 'cluster'], [/^ovh_cloud_project_database$/, 'database'], [/^ovh_cloud_project_instance$/, 'server'],
  [/^ovh_cloud_project_network_private$/, 'network'], [/^ovh_cloud_project_containerregistry$/, 'registry'], [/^ovh_cloud_project_(region_)?storage$/, 'bucket'],
  [/^ovh_cloud_project_(region_)?loadbalancer$|^ovh_iploadbalancing$/, 'loadbalancer'], [/^ovh_domain_zone$/, 'domain'],
  // Akamai (Linode)
  [/^linode_instance$/, 'server'], [/^linode_lke_cluster$/, 'cluster'], [/^linode_nodebalancer$/, 'loadbalancer'], [/^linode_volume$/, 'volume'],
  [/^linode_vpc$/, 'network'], [/^linode_firewall$/, 'firewall'], [/^linode_domain$/, 'domain'], [/^linode_database_(mysql|postgresql)(_v2)?$/, 'database'],
  [/^linode_object_storage_bucket$/, 'bucket'], [/^linode_reserved_ip$/, 'ip'],
  // Scaleway
  [/^scaleway_(instance|baremetal)_server$/, 'server'], [/^scaleway_k8s_cluster$/, 'cluster'], [/^scaleway_lb$/, 'loadbalancer'],
  [/^scaleway_(instance|block)_volume$/, 'volume'], [/^scaleway_vpc(_private_network)?$/, 'network'], [/^scaleway_instance_security_group$/, 'firewall'],
  [/^scaleway_domain_zone$/, 'domain'], [/^scaleway_rdb_instance$/, 'database'], [/^scaleway_redis_cluster$/, 'cache'], [/^scaleway_object_bucket$/, 'bucket'],
  [/^scaleway_container$/, 'app'], [/^scaleway_function$/, 'function'], [/^scaleway_registry_namespace$/, 'registry'], [/^scaleway_(instance|lb)_ip$/, 'ip'],
  // the big three, where the icon table says nothing
  [/^aws_vpc$|^azurerm_virtual_network$|^google_compute_network$/, 'network'], [/^aws_security_group$|^azurerm_network_security_group$|^google_compute_firewall$/, 'firewall'],
  [/^aws_route53_zone$|^azurerm_dns_zone$|^google_dns_managed_zone$/, 'domain'], [/^aws_ecr_repository$|^azurerm_container_registry$|^google_artifact_registry_repository$/, 'registry'],
  [/^aws_ebs_volume$|^azurerm_managed_disk$|^google_compute_disk$/, 'volume'], [/^aws_eip$|^azurerm_public_ip$|^google_compute_address$/, 'ip'],
]
// the role of a carried vendor's service (vendor-icons/services.mjs) as a kind
const KIND_OF_ROLE = Object.freeze({ objectstore: 'bucket', database: 'database', cache: 'cache', function: 'function', gateway: 'loadbalancer', cdn: 'cdn', queue: 'queue', stream: 'queue', service: 'app', frontend: 'app', search: 'database', scheduler: 'function', auth: 'app', observability: 'app' })

/**
 * A Terraform resource type's kind, role and icon. → { kind, role, provider, icon } or null for a type
 * no diagram is about (DNS records, IAM policies, node pools).
 */
export function tfResource(type) {
  const carried = serviceForType(type)
  if (carried) {
    const kind = carried.role === 'container' ? (/kubernetes|eks|aks|gke|container_cluster/.test(type) ? 'cluster' : 'server') : KIND_OF_ROLE[carried.role] || 'app'
    return { kind, role: carried.role, provider: carried.provider, icon: carried.icon }
  }
  const kind = TYPES.find(([re]) => re.test(type))?.[1]
  if (!kind) return null
  return { kind, role: ROLE_OF[kind], provider: providerOfType(type) || type.split('_')[0], icon: null }
}

// Kubernetes objects, each with the project's own icon (kubernetes-icons)
const K8S = Object.freeze({
  Deployment: 'deployment', StatefulSet: 'statefulset', DaemonSet: 'daemonset', Job: 'job', CronJob: 'cronjob',
  Service: 'service', Ingress: 'ingress', PersistentVolumeClaim: 'persistentvolumeclaim', Namespace: 'namespace',
})
export const k8sIcon = (kind) => (K8S[kind] ? `kubernetes-icons/${K8S[kind]}` : null)

/** A plain word for a resource's kind, as a note's second line. */
export const kindWords = (kind) => KIND_WORDS[kind] || kind
