// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What each part of an architecture is (its role) and how a diagram draws it: one table, read by
// Living architecture and Pull request impact (enterprise/recipes/_github-code/look.mjs), the
// Mermaid sync recipe's cylinders, and the slatebox.com recipe demo (a stamped copy made by
// scripts/architecture-role-looks.mjs). A role has a shape (one of the engine's own, or an outline
// kept here and stored on the note), colors, a size, and an icon from Noun Project (role-icons.mjs:
// public-domain icons, kept as outlines, so drawing one needs no key, no account and no network).
//
// roleOf(service) reads only what a scan already keeps: the service's kind, image, name, label,
// source (Terraform resource types are in its name), the Kubernetes workload kind, and the
// framework markers of the package it is built from (markersOf). Guesses that match nothing fall
// back to the plain service look.
import { ROLE_ICONS } from './role-icons.mjs'

/**
 * Outlines the engine has no named shape for, in a 100-unit box, each one closed path (parts drawn
 * with the same winding, so the rim of a cylinder shows as a line). Sent as add_nodes shape
 * { name, d, fillRule } and stored on the note.
 */
export const OUTLINES = Object.freeze({
  // A database: a cylinder with its top rim.
  cylinder: 'M0 14A50 14 0 0 1 100 14V86A50 14 0 0 1 0 86ZM0 14A50 14 0 0 1 100 14A50 14 0 0 1 0 14Z',
  // A cache: a short, wide cylinder.
  disk: 'M0 12A50 12 0 0 1 100 12V48A50 12 0 0 1 0 48ZM0 12A50 12 0 0 1 100 12A50 12 0 0 1 0 12Z',
  // Object storage: a bucket, wider at the top, with its rim.
  bucket: 'M0 10A50 10 0 0 1 100 10L86 90A36 10 0 0 1 14 90ZM0 10A50 10 0 0 1 100 10A50 10 0 0 1 0 10Z',
  // A stream: a pipe on its side, its open end on the right.
  pipe: 'M10 0H90A10 20 0 0 1 90 40H10A10 20 0 0 1 10 0ZM90 0A10 20 0 0 1 90 40A10 20 0 0 1 90 0Z',
  // A CDN or an outside service: a cloud.
  cloud: 'M18 84H82A18 18 0 0 0 88 49A24 24 0 0 0 58 22A26 26 0 0 0 16 42A21 21 0 0 0 18 84Z',
  // A way in: a wide arrow.
  gateway: 'M0 16H74V0L100 50L74 100V84H0Z',
  // The engine's ellipse, octagon, pentagon and hexagon as outlines: an outline keeps its words
  // inside its own text box, so words at the bottom stay clear of a sloping edge.
  oval: 'M50 0A50 30 0 1 1 50 60A50 30 0 1 1 50 0Z',
  octagon: 'M29.3 0H70.7L100 29.3V70.7L70.7 100H29.3L0 70.7V29.3Z',
  pentagon: 'M50 0L97.6 34.5L79.4 90.5H20.6L2.4 34.5Z',
  hexagon: 'M25 0H75L100 43.3L75 86.6H25L0 43.3Z',
  // The architecture views' own (owner 2026-12-01: every box says what it is): a browser window with
  // its title bar, a server rack in three units, a library's page with its corner turned, a card with
  // its stripe, an admin's shield, a relay's wide arrow both ways.
  window: 'M0 0H100V80H0ZM0 0H100V16H0Z',
  rack: 'M0 0H100V90H0ZM0 0H100V30H0ZM0 60H100V90H0Z',
  folded: 'M0 0H78L100 22V100H0ZM78 0V22H100Z',
  card: 'M0 0H100V64H0ZM0 12H100V24H0Z',
  shield: 'M50 0L100 14V50A60 60 0 0 1 50 100A60 60 0 0 1 0 50V14Z',
  // (its shaft half the height: room for the relay's icon above its words, 2026-12-01 polish)
  relay: 'M0 50L18 6V26H82V6L100 50L82 94V74H18V94Z',
})

/**
 * Where the engine writes words on each outline, in 0..1 of the note (slateboxjs/shapes
 * shapeTextBox, stored on the note as textBox when the outline is set): the words wrap to this
 * box's width and sit at its bottom. Kept here so the layout needs no engine; the roles test checks
 * each one against the engine's own.
 */
export const OUTLINE_TEXT_BOXES = Object.freeze({
  cylinder: { x: 0.04, y: 0.104, w: 0.92, h: 0.792 },
  disk: { x: 0.063, y: 0.104, w: 0.875, h: 0.792 },
  bucket: { x: 0.125, y: 0.042, w: 0.75, h: 0.75 },
  pipe: { x: 0.063, y: 0.042, w: 0.875, h: 0.875 },
  cloud: { x: 0.208, y: 0.333, w: 0.667, h: 0.646 },
  gateway: { x: 0, y: 0.167, w: 0.813, h: 0.667 },
  oval: { x: 0.146, y: 0.167, w: 0.708, h: 0.667 },
  octagon: { x: 0.146, y: 0.167, w: 0.708, h: 0.667 },
  pentagon: { x: 0.167, y: 0.271, w: 0.667, h: 0.646 },
  hexagon: { x: 0.167, y: 0.188, w: 0.667, h: 0.625 },
  window: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 },
  rack: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 },
  folded: { x: 0.04, y: 0.229, w: 0.92, h: 0.771 },
  card: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 },
  shield: { x: 0.104, y: 0.125, w: 0.792, h: 0.625 },
  relay: { x: 0.104, y: 0.229, w: 0.792, h: 0.542 },
})

const look = (backgroundColor, borderColor, foregroundColor = '#0f172a') => Object.freeze({ backgroundColor, borderColor, foregroundColor })

/**
 * Every role's look. shape: an engine shape name, or { outline } (a key of OUTLINES). size: the
 * note's width and height when it is new (width grows with its words). icon: a key of ROLE_ICONS.
 * iconAt: where the icon's middle sits, in 0..1 of the note; the note's words go to its bottom.
 * dashed: a dashed border. tier: the layer of the service map (ways in first, stores last).
 */
export const ROLE_LOOKS = Object.freeze({
  actor: { label: 'Users', shape: { outline: 'oval' }, colors: look('#f1f5f9', '#475569'), size: { width: 150, height: 110 }, icon: 'users', iconAt: { x: 0.5, y: 0.34 }, tier: 0 },
  frontend: { label: 'Web app', shape: 'roundedrectangle', colors: look('#e0f2fe', '#0284c7'), size: { width: 170, height: 110 }, icon: 'browser', iconAt: { x: 0.5, y: 0.33 }, tier: 0 },
  mobile: { label: 'Mobile app', shape: 'roundedrectangle', colors: look('#cffafe', '#0891b2'), size: { width: 140, height: 130 }, icon: 'smartphone', iconAt: { x: 0.5, y: 0.33 }, tier: 0 },
  cdn: { label: 'CDN', shape: { outline: 'cloud' }, colors: look('#ede9fe', '#7c3aed'), size: { width: 180, height: 120 }, icon: 'globe', iconAt: { x: 0.5, y: 0.45 }, tier: 0 },
  gateway: { label: 'Gateway', shape: { outline: 'gateway' }, colors: look('#ede9fe', '#7c3aed'), size: { width: 190, height: 110 }, icon: 'gateway', iconAt: { x: 0.42, y: 0.36 }, tier: 0 },
  auth: { label: 'Sign-in', shape: { outline: 'octagon' }, colors: look('#fce7f3', '#db2777'), size: { width: 160, height: 120 }, icon: 'padlock', iconAt: { x: 0.5, y: 0.33 }, tier: 1 },
  service: { label: 'Service', shape: 'roundedrectangle', colors: look('#dbeafe', '#2563eb'), size: { width: 170, height: 110 }, icon: 'server', iconAt: { x: 0.5, y: 0.33 }, tier: 1 },
  worker: { label: 'Worker', shape: 'roundedrectangle', colors: look('#e0e7ff', '#4f46e5'), size: { width: 170, height: 110 }, icon: 'gear', iconAt: { x: 0.5, y: 0.33 }, tier: 1 },
  // Runs once and exits: a database's init, a migration, a backup, a bucket made at startup.
  job: { label: 'Setup job', shape: 'roundedrectangle', colors: look('#f5f3ff', '#8b5cf6'), size: { width: 170, height: 110 }, icon: 'gear', iconAt: { x: 0.5, y: 0.33 }, dashed: true, tier: 1 },
  scheduler: { label: 'Scheduler', shape: { outline: 'oval' }, colors: look('#f3e8ff', '#9333ea'), size: { width: 180, height: 120 }, icon: 'clock', iconAt: { x: 0.5, y: 0.33 }, tier: 1 },
  function: { label: 'Function', shape: { outline: 'pentagon' }, colors: look('#e0f2fe', '#0369a1'), size: { width: 170, height: 130 }, icon: 'bolt', iconAt: { x: 0.5, y: 0.4 }, tier: 1 },
  container: { label: 'Server', shape: 'rectangle', colors: look('#f1f5f9', '#334155'), size: { width: 170, height: 110 }, icon: 'container', iconAt: { x: 0.5, y: 0.33 }, tier: 1 },
  queue: { label: 'Queue', shape: 'parallelogram', colors: look('#fef3c7', '#d97706'), size: { width: 200, height: 110 }, icon: 'inbox', iconAt: { x: 0.5, y: 0.33 }, tier: 2 },
  stream: { label: 'Stream', shape: { outline: 'pipe' }, colors: look('#ffedd5', '#c2410c'), size: { width: 220, height: 100 }, icon: 'broadcast', iconAt: { x: 0.45, y: 0.32 }, tier: 2 },
  database: { label: 'Database', shape: { outline: 'cylinder' }, colors: look('#dcfce7', '#16a34a'), size: { width: 170, height: 130 }, icon: 'database', iconAt: { x: 0.5, y: 0.44 }, tier: 3 },
  cache: { label: 'Cache', shape: { outline: 'disk' }, colors: look('#ccfbf1', '#0d9488'), size: { width: 190, height: 110 }, icon: 'speed', iconAt: { x: 0.5, y: 0.45 }, tier: 3 },
  search: { label: 'Search index', shape: { outline: 'cylinder' }, colors: look('#fef9c3', '#ca8a04'), size: { width: 170, height: 130 }, icon: 'search', iconAt: { x: 0.5, y: 0.44 }, tier: 3 },
  objectstore: { label: 'Object storage', shape: { outline: 'bucket' }, colors: look('#f5ede3', '#8b5e34'), size: { width: 180, height: 130 }, icon: 'bucket', iconAt: { x: 0.5, y: 0.42 }, tier: 3 },
  external: { label: 'Outside service', shape: { outline: 'hexagon' }, colors: look('#f1f5f9', '#64748b'), size: { width: 180, height: 120 }, icon: 'cloud', iconAt: { x: 0.5, y: 0.33 }, tier: 4 },
  observability: { label: 'Monitoring', shape: 'roundedrectangle', colors: look('#f8fafc', '#64748b'), size: { width: 170, height: 110 }, icon: 'pulse', iconAt: { x: 0.5, y: 0.33 }, dashed: true, tier: 4 },
  // Code, not running things: the module graphs and the API surface.
  module: { label: 'Module', shape: 'rectangle', colors: look('#f8fafc', '#334155'), size: { width: 170, height: 100 }, icon: 'code', iconAt: { x: 0.5, y: 0.3 } },
  folder: { label: 'Folder', shape: 'rectangle', colors: look('#f8fafc', '#334155'), size: { width: 170, height: 100 }, icon: 'folder', iconAt: { x: 0.5, y: 0.3 } },
  package: { label: 'Outside package', shape: { outline: 'hexagon' }, colors: look('#f1f5f9', '#64748b'), size: { width: 180, height: 110 }, icon: 'package', iconAt: { x: 0.5, y: 0.33 } },
  // The architecture views (System context, Containers, Components: architecture/spec.mjs). No tier:
  // the service map's own roles above stay as they are. Each is a shape of its own or an outline,
  // never a plain rectangle, with its icon.
  system: { label: 'System', shape: 'roundedrectangle', colors: look('#1e3a8a', '#1e3a8a', '#ffffff'), size: { width: 260, height: 140 }, icon: 'globe', iconAt: { x: 0.5, y: 0.3 } },
  'web-app': { label: 'Web app', shape: { outline: 'window' }, colors: look('#e0f2fe', '#0284c7'), size: { width: 190, height: 130 }, icon: 'browser', iconAt: { x: 0.5, y: 0.4 } },
  server: { label: 'App server', shape: { outline: 'rack' }, colors: look('#dbeafe', '#1d4ed8'), size: { width: 190, height: 130 }, icon: 'server', iconAt: { x: 0.5, y: 0.33 } },
  relay: { label: 'Relay', shape: { outline: 'relay' }, colors: look('#ffedd5', '#ea580c'), size: { width: 200, height: 120 }, icon: 'broadcast', iconAt: { x: 0.5, y: 0.36 } },
  store: { label: 'Data store', shape: { outline: 'cylinder' }, colors: look('#dcfce7', '#15803d'), size: { width: 180, height: 140 }, icon: 'database', iconAt: { x: 0.5, y: 0.44 } },
  proxy: { label: 'Proxy', shape: { outline: 'gateway' }, colors: look('#f3e8ff', '#7e22ce'), size: { width: 200, height: 110 }, icon: 'gateway', iconAt: { x: 0.42, y: 0.36 } },
  library: { label: 'Library', shape: { outline: 'folded' }, colors: look('#fefce8', '#a16207'), size: { width: 180, height: 120 }, icon: 'package', iconAt: { x: 0.45, y: 0.36 } },
  // Capability roles: what a component of the code is for.
  billing: { label: 'Billing', shape: { outline: 'card' }, colors: look('#fef9c3', '#b45309'), size: { width: 190, height: 130 }, icon: 'speed', iconAt: { x: 0.5, y: 0.42 } },
  agent: { label: 'Agent', shape: { outline: 'pentagon' }, colors: look('#ede9fe', '#6d28d9'), size: { width: 180, height: 130 }, icon: 'bolt', iconAt: { x: 0.5, y: 0.4 } },
  integration: { label: 'Integrations', shape: { outline: 'hexagon' }, colors: look('#ccfbf1', '#0f766e'), size: { width: 190, height: 120 }, icon: 'cloud', iconAt: { x: 0.5, y: 0.33 } },
  api: { label: 'API', shape: 'parallelogram', colors: look('#e0e7ff', '#4338ca'), size: { width: 200, height: 110 }, icon: 'code', iconAt: { x: 0.5, y: 0.33 } },
  storage: { label: 'Storage', shape: { outline: 'bucket' }, colors: look('#f5ede3', '#92400e'), size: { width: 180, height: 130 }, icon: 'bucket', iconAt: { x: 0.5, y: 0.42 } },
  ui: { label: 'Interface', shape: { outline: 'window' }, colors: look('#f0f9ff', '#0369a1'), size: { width: 190, height: 130 }, icon: 'browser', iconAt: { x: 0.5, y: 0.4 } },
  admin: { label: 'Admin', shape: { outline: 'shield' }, colors: look('#fce7f3', '#be185d'), size: { width: 170, height: 140 }, icon: 'gear', iconAt: { x: 0.5, y: 0.33 } },
  // A library's parts (2026-12-02: a library repository's Containers were all one look): what each
  // part of the code does for the code that uses it (element-look.mjs libraryRole).
  renderer: { label: 'Renderer', shape: { outline: 'window' }, colors: look('#f5f3ff', '#7c3aed'), size: { width: 190, height: 130 }, icon: 'brush', iconAt: { x: 0.5, y: 0.4 } },
  model: { label: 'Data model', shape: { outline: 'card' }, colors: look('#ecfdf5', '#047857'), size: { width: 190, height: 130 }, icon: 'hierarchy', iconAt: { x: 0.5, y: 0.42 } },
  layout: { label: 'Layout engine', shape: { outline: 'hexagon' }, colors: look('#ecfccb', '#4d7c0f'), size: { width: 190, height: 120 }, icon: 'grid', iconAt: { x: 0.5, y: 0.33 } },
  plugin: { label: 'Plugin API', shape: { outline: 'pentagon' }, colors: look('#cffafe', '#0e7490'), size: { width: 180, height: 130 }, icon: 'puzzle', iconAt: { x: 0.5, y: 0.4 } },
  export: { label: 'Export', shape: { outline: 'gateway' }, colors: look('#ffedd5', '#c2410c'), size: { width: 200, height: 110 }, icon: 'export', iconAt: { x: 0.42, y: 0.36 } },
  interaction: { label: 'Interaction', shape: 'roundedrectangle', colors: look('#e0f2fe', '#0369a1'), size: { width: 180, height: 110 }, icon: 'pointer', iconAt: { x: 0.5, y: 0.33 } },
  shapes: { label: 'Shapes', shape: { outline: 'octagon' }, colors: look('#fef3c7', '#b45309'), size: { width: 170, height: 120 }, icon: 'polygon', iconAt: { x: 0.5, y: 0.33 } },
  // A repository with no program (2026-12-05 dogfood): a docs site's sections of pages (rules.mjs contentParts).
  docs: { label: 'Docs', shape: { outline: 'folded' }, colors: look('#f0fdf4', '#166534'), size: { width: 180, height: 120 }, icon: 'folder', iconAt: { x: 0.45, y: 0.36 } },
})
/** The roles of the architecture views (System context, Containers, Components), a library's parts' included. */
export const C4_ROLES = Object.freeze(['actor', 'system', 'web-app', 'server', 'relay', 'store', 'proxy', 'job', 'library', 'external', 'auth', 'billing', 'agent', 'integration', 'api', 'storage', 'ui', 'admin', 'renderer', 'model', 'layout', 'plugin', 'export', 'interaction', 'shapes', 'docs'])
export const ROLES = Object.freeze(Object.keys(ROLE_LOOKS))
/** The roles of running things (the service map's notes). */
export const SERVICE_ROLES = Object.freeze(ROLES.filter((r) => ROLE_LOOKS[r].tier !== undefined))

/** A role's shape as an operation takes it: an engine shape name, or { name, d, fillRule }. */
export function roleShape(role) {
  const shape = (ROLE_LOOKS[role] || ROLE_LOOKS.service).shape
  if (typeof shape === 'string') return shape
  return { name: shape.outline, d: OUTLINES[shape.outline], fillRule: 'nonzero' }
}

/** A role's icon: { key, name, d, fillRule, aspect, credit, iconId }, or null. */
export function roleIcon(role) {
  const key = (ROLE_LOOKS[role] || ROLE_LOOKS.service).icon
  const icon = key ? ROLE_ICONS[key] : null
  return icon ? { key, ...icon } : null
}

export const ICON_SIZE = 40

/**
 * Where a role's icon sits on its note: its longer side ICON_SIZE (less on a small note), its
 * middle at the role's iconAt. note: { x, y, width, height }; aspect: the icon's width / height.
 */
export function iconBox(role, note, aspect = 1) {
  const at = (ROLE_LOOKS[role] || ROLE_LOOKS.service).iconAt || { x: 0.5, y: 0.33 }
  const side = Math.max(16, Math.min(ICON_SIZE, note.height * 0.4, note.width * 0.3))
  const width = Math.round(aspect >= 1 ? side : side * aspect)
  const height = Math.round(aspect >= 1 ? side / aspect : side)
  return { x: Math.round(note.x + note.width * at.x - width / 2), y: Math.round(note.y + note.height * at.y - height / 2), width: Math.max(20, width), height: Math.max(20, height) }
}

// ─── Roles from what a scan knows ──────────────────────────────────────────────────────────────

// Terraform resource types (the service's name is <type>.<name>).
const TF_ROLES = [
  [/^aws_lambda_function$|^google_cloudfunctions2?_function$|^azurerm_(linux_|windows_)?function_app$/, 'function'],
  [/^aws_(elasticache_\w+)$|^google_redis_instance$|^azurerm_redis_cache$/, 'cache'],
  [/^aws_(opensearch_domain|elasticsearch_domain)$/, 'search'],
  [/^aws_s3_bucket$|^google_storage_bucket$|^azurerm_storage_account$/, 'objectstore'],
  [/^aws_(db_instance|rds_cluster|dynamodb_table|docdb_cluster|neptune_cluster|redshift_cluster)$|^google_(sql_database_instance|bigtable_instance|spanner_instance|firestore_database)$|^azurerm_(\w*sql\w*server|cosmosdb_account)$/, 'database'],
  [/^aws_(sns_topic|kinesis_stream|msk_cluster|cloudwatch_event_bus)$|^google_pubsub_(topic|subscription)$|^azurerm_eventhub\w*$/, 'stream'],
  [/^aws_(sqs_queue|mq_broker)$|^azurerm_servicebus_\w+$/, 'queue'],
  [/^aws_cloudfront_distribution$|^azurerm_(frontdoor\w*|cdn_\w+)$|^google_compute_backend_bucket$/, 'cdn'],
  [/^aws_(lb|alb|elb|api_gateway_rest_api|apigatewayv2_api)$|^google_compute_(url_map|global_forwarding_rule)$|^azurerm_(application_gateway|api_management)$/, 'gateway'],
  [/^aws_cognito_\w+$|^google_identity_platform_\w+$/, 'auth'],
  [/^aws_(cloudwatch_event_rule|scheduler_schedule)$|^google_cloud_scheduler_job$/, 'scheduler'],
  [/^aws_instance$|^google_compute_instance$|^azurerm_(linux_|windows_)?virtual_machine$|^aws_(eks_cluster|ecs_cluster)$|^google_container_cluster$|^azurerm_kubernetes_cluster$/, 'container'],
  [/^aws_amplify_app$|^azurerm_static_site$/, 'frontend'],
]

// Words in an image or a name. Infrastructure first: a service named "db" or built from a postgres
// image is a database whatever else it says.
const INFRA_WORDS = [
  ['stream', /\b(kafka|redpanda|pulsar|kinesis|sns|pubsub|eventhubs?|eventbridge|msk)\b/],
  ['queue', /\b(rabbitmq|rabbit|sqs|activemq|artemis|nats|beanstalkd|nsq|amqp|mosquitto|emqx|zeromq)\b/],
  ['cache', /\b(redis|valkey|memcached?|keydb|dragonfly(db)?|varnish|hazelcast)\b/],
  ['search', /\b(elasticsearch|elastic|opensearch|solr|meilisearch|meili|typesense|algolia|zinc(search)?|manticore)\b/],
  ['objectstore', /\b(minio|s3|gcs|seaweedfs|ceph|garage|azurite|blobstore|bucket)\b/],
  ['database', /\b(postgres(ql)?|postgis|pg|mysql|mariadb|percona|mongo(db)?|cassandra|scylla(db)?|clickhouse|dynamodb|cockroach(db)?|couchdb|couchbase|neo4j|influxdb|timescale(db)?|sqlite|mssql|sqlserver|oracle|rds|cloudsql|cosmos(db)?|supabase|surrealdb|questdb|db|database|datastore)\b/],
  ['auth', /\b(keycloak|auth0|okta|cognito|dex|hydra|kratos|authelia|authentik|zitadel|oauth2 proxy|oauth|auth|sso|identity|iam|login)\b/],
  ['observability', /\b(prometheus|grafana|loki|tempo|jaeger|zipkin|otel|opentelemetry|collector|datadog|sentry|alertmanager|kibana|fluentd|fluent bit|fluentbit|promtail|signoz|uptime kuma|metrics|monitoring|logging|tracing)\b/],
  ['cdn', /\b(cloudfront|cdn|fastly|cloudflare|akamai)\b/],
  ['gateway', /\b(nginx|traefik|envoy|kong|haproxy|caddy|ingress|gateway|lb|load balancer|loadbalancer|istio|apisix|tyk|proxy)\b/],
]
// Tools that sit beside a store or broker and carry its name or image (mongo-express beside mongo,
// postgres-exporter, kafka-ui, mongo-init): read only once a store or broker word has matched, so
// they are drawn as what they are, not as a second database. Monitoring first, then one-off jobs,
// then the admin pages.
const HELPER_WORDS = [
  ['observability', /\b(\w*exporter|filebeat|metricbeat|heartbeat|auditbeat|packetbeat|journalbeat|beats|logstash|vector|telegraf|cadvisor)\b/],
  ['job', /\b(init|initdb|migrate|migrations?|migrator|seed|seeder|seeding|setup|backup|backups|restore|bootstrap|provision|provisioner|createbuckets?|create buckets?|mc|warmer|warmup|dump|wait for it)\b/],
  ['frontend', /\b(express|commander|ui|admin|adminer|pgadmin\d*|phpmyadmin|insight|redisinsight|kafdrop|akhq|dbgate|cloudbeaver|mongoku|console)\b/],
]
// Background work first, then words that say "a service" (an admin API is a service, not a page).
const APP_WORDS = [
  ['scheduler', /\b(cron|cronjob|scheduler|schedule|beat|timer)\b/],
  ['worker', /\b(worker|workers|consumer|processor|jobs?|sidekiq|celery|bull|resque|daemon|runner)\b/],
  ['service', /\b(api|apis|backend|bff|server|svc|service|grpc|rest|graphql)\b/],
  ['mobile', /\b(ios|android|mobile|expo|flutter|react native)\b/],
  ['frontend', /\b(web|webapp|ui|frontend|front|spa|site|www|client|dashboard|portal|console|admin|storybook|next|nuxt|vite|landing|pgadmin\d*|phpmyadmin|adminer|kafdrop|redisinsight)\b/],
]
// Frameworks in a package's dependencies (markersOf): what the code it builds is.
// In the order they are read: the first that matches says what the package is. A framework that
// is a front end whatever else the package uses comes before a server framework; a server framework
// comes before libraries a server also uses (react-dom for emails, vite in development) and before
// a queue it only adds jobs to.
const MARKER_ROLES = [
  ['mobile', /^(react-native|expo|@capacitor\/core|@ionic\/\w+|nativescript)$/],
  ['frontend', /^(next|nuxt|@angular\/core|@sveltejs\/kit|gatsby|@remix-run\/\w+|astro|ember-source)$/],
  ['service', /^(express|fastify|koa|@hapi\/hapi|@nestjs\/core|hono|@trpc\/server|apollo-server|@apollo\/server|restify|django|flask|fastapi|starlette|sanic|aiohttp|tornado)$/],
  ['frontend', /^(vite|react-dom|vue|svelte|solid-js|preact)$/],
  ['scheduler', /^(node-cron|cron|agenda|node-schedule|croner|apscheduler|celery-beat|rq-scheduler)$/],
  ['worker', /^(bull|bullmq|bee-queue|kue|celery|rq|dramatiq|sidekiq|@temporalio\/worker|graphile-worker|pg-boss)$/],
]
/** The dependency names markersOf keeps (frameworks that say what a package is). */
export const MARKER_NAMES = Object.freeze(MARKER_ROLES.map(([, re]) => re))
// Development tools count only for a front end (a front end's build tool is a devDependency).
const DEV_MARKERS = /^(next|nuxt|vite|@angular\/core|@sveltejs\/kit|gatsby|astro|@remix-run\/\w+)$/
/** What a package's markers say it is: the first rule (in MARKER_ROLES order) any of them matches. */
export function markerRole(markers) {
  const list = (markers || []).map(String)
  return MARKER_ROLES.find(([, re]) => list.some((m) => re.test(m)))?.[0] ?? null
}

const words = (...parts) => ` ${parts.filter(Boolean).join(' ')} `.toLowerCase().replace(/[/:._@-]+/g, ' ')
const first = (rules, text) => rules.find(([, re]) => re.test(text))?.[0] ?? null

/**
 * A service's role. service: { kind, name, label, image, source, provider, workload }; markers: the
 * framework dependencies of the package it is built from (markersOf).
 */
export function roleOf(service, { markers = [] } = {}) {
  const s = service || {}
  if (s.role && ROLE_LOOKS[s.role]) return s.role
  const kind = s.kind || 'service'
  if (s.source === 'tf') {
    const type = `${s.name ?? ''}`.split('.')[0]
    if (type === 'module') return 'service'
    const byType = TF_ROLES.find(([re]) => re.test(type))?.[1] ?? null
    if (byType) return byType
  }
  if (kind === 'function') return 'function'
  const image = words(s.image)
  // a Terraform part's name is <type>.<name>: its type was read above, its words are the name's own
  const ownName = s.source === 'tf' && `${s.name ?? ''}`.includes('.') ? `${s.name}`.slice(`${s.name}`.indexOf('.') + 1) : s.name
  const name = words(ownName, s.label !== s.name ? s.label : '')
  if (kind === 'ingress') return /\b(cdn|cloudfront|fastly|cloudflare)\b/.test(image + name) ? 'cdn' : 'gateway'
  // The image says what it runs; a web server image built for a front end is the front end.
  // A container that runs once and exits (compose restart: "no", or waited on to finish).
  if (s.oneOff) return 'job'
  const fromImage = first(INFRA_WORDS, image)
  const fromName = first(INFRA_WORDS, name)
  // A tool beside a store or broker carries its name: it is drawn as the tool.
  if (fromImage || fromName) {
    const helper = first(HELPER_WORDS, name) || first(HELPER_WORDS, image)
    if (helper === 'job' && s.workload === 'CronJob') return 'scheduler'
    if (helper && !(helper === 'frontend' && fromImage === 'gateway')) return helper
  }
  if (fromImage === 'gateway' && first(APP_WORDS, name) === 'frontend') return 'frontend'
  if (fromImage) return fromImage
  if (s.workload === 'CronJob') return 'scheduler'
  if (fromName && (kind !== 'store' || ['database', 'cache', 'search', 'objectstore'].includes(fromName)) && (kind !== 'queue' || ['queue', 'stream'].includes(fromName))) return fromName
  if (kind === 'store') return 'database'
  if (kind === 'queue') return 'queue'
  if (kind === 'external') return 'external'
  const app = first(APP_WORDS, name)
  if (app) return app
  return markerRole(markers) || 'service'
}

/**
 * Whether a part is a tool beside a store or broker (an admin page, an exporter, an init job): read
 * from its name and image the way roleOf reads them. The service map points its users only at front
 * ends that are not tools.
 */
export function isTool(service) {
  const s = service || {}
  const image = words(s.image)
  const name = words(s.name, s.label !== s.name ? s.label : '')
  if (s.oneOff) return true
  return Boolean((first(INFRA_WORDS, image) || first(INFRA_WORDS, name)) && (first(HELPER_WORDS, name) || first(HELPER_WORDS, image)))
}

/** The framework dependencies a package.json (parsed) names, sorted: the markers roleOf reads. */
export function markersOf(pkg) {
  if (!pkg || typeof pkg !== 'object') return []
  const names = new Set()
  const deps = (field) => Object.keys(pkg[field] && typeof pkg[field] === 'object' ? pkg[field] : {})
  // what it runs with; a peer dependency is the host's, not this package's
  for (const dep of deps('dependencies')) if (MARKER_NAMES.some((re) => re.test(dep))) names.add(dep)
  // a front end's build tool is a development dependency; it says "front end" only when the
  // package itself runs no server (a server with vite for its tests stays a server)
  if (markerRole([...names]) !== 'service')
    for (const dep of deps('devDependencies')) if (DEV_MARKERS.test(dep)) names.add(dep)
  return [...names].sort()
}

/** The markers of a pyproject.toml or requirements text: Python frameworks that say what a package is. */
export function pythonMarkersOf(text) {
  const names = new Set()
  for (const m of `${text ?? ''}`.matchAll(/(?:^|["'\s])(celery|rq|dramatiq|apscheduler|rq-scheduler)(?=[\s"'<>=~!\[;,]|$)/gim)) names.add(m[1].toLowerCase())
  return [...names].sort()
}
