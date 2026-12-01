// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Cloud services and what they are: each common AWS, Azure, Google Cloud and Kubernetes service,
// its architecture role (architecture/roles.mjs: S3 is object storage, Lambda a function, EKS, AKS
// and GKE a Kubernetes cluster drawn as the container role), and the vendor icon it is drawn with
// where Slatebox carries that vendor's set (info.mjs). AWS and Google Cloud rows have no icon: those
// sets are not carried (their terms do not allow redistribution), so their parts keep the
// vendor-neutral look. Plain data; no icon list is loaded here.

const az = (key) => `azure-icons/${key}`
const k8s = (key) => `kubernetes-icons/${key}`

/**
 * provider: aws | azure | gcp | kubernetes. tf: the Terraform resource types (one pattern). words:
 * names people use for it. role: a roles.mjs role. icon: "<pack>/<key>" or null.
 */
export const VENDOR_SERVICES = Object.freeze([
  // AWS (no icons carried)
  { provider: 'aws', name: 'Amazon S3', words: ['s3', 'simple storage service'], tf: /^aws_s3_bucket$/, role: 'objectstore', icon: null },
  { provider: 'aws', name: 'AWS Lambda', words: ['lambda'], tf: /^aws_lambda_function$/, role: 'function', icon: null },
  { provider: 'aws', name: 'Amazon EKS', words: ['eks', 'elastic kubernetes service'], tf: /^aws_eks_cluster$/, role: 'container', icon: k8s('control-plane') },
  { provider: 'aws', name: 'Amazon ECS', words: ['ecs', 'fargate'], tf: /^aws_ecs_(cluster|service)$/, role: 'container', icon: null },
  { provider: 'aws', name: 'Amazon EC2', words: ['ec2'], tf: /^aws_instance$/, role: 'container', icon: null },
  { provider: 'aws', name: 'Amazon RDS', words: ['rds', 'aurora'], tf: /^aws_(db_instance|rds_cluster)$/, role: 'database', icon: null },
  { provider: 'aws', name: 'Amazon DynamoDB', words: ['dynamodb'], tf: /^aws_dynamodb_table$/, role: 'database', icon: null },
  { provider: 'aws', name: 'Amazon ElastiCache', words: ['elasticache'], tf: /^aws_elasticache_\w+$/, role: 'cache', icon: null },
  { provider: 'aws', name: 'Amazon SQS', words: ['sqs'], tf: /^aws_sqs_queue$/, role: 'queue', icon: null },
  { provider: 'aws', name: 'Amazon SNS', words: ['sns'], tf: /^aws_sns_topic$/, role: 'stream', icon: null },
  { provider: 'aws', name: 'Amazon Kinesis', words: ['kinesis'], tf: /^aws_kinesis_stream$/, role: 'stream', icon: null },
  { provider: 'aws', name: 'Amazon CloudFront', words: ['cloudfront'], tf: /^aws_cloudfront_distribution$/, role: 'cdn', icon: null },
  { provider: 'aws', name: 'Amazon API Gateway', words: ['api gateway'], tf: /^aws_(api_gateway_rest_api|apigatewayv2_api)$/, role: 'gateway', icon: null },
  { provider: 'aws', name: 'Elastic Load Balancing', words: ['elb', 'alb', 'nlb', 'load balancer'], tf: /^aws_(lb|alb|elb)$/, role: 'gateway', icon: null },
  { provider: 'aws', name: 'Amazon Cognito', words: ['cognito'], tf: /^aws_cognito_\w+$/, role: 'auth', icon: null },
  { provider: 'aws', name: 'Amazon CloudWatch', words: ['cloudwatch'], tf: /^aws_cloudwatch_(log_group|metric_alarm|dashboard)$/, role: 'observability', icon: null },
  { provider: 'aws', name: 'Amazon OpenSearch Service', words: ['opensearch'], tf: /^aws_(opensearch|elasticsearch)_domain$/, role: 'search', icon: null },
  // Azure
  { provider: 'azure', name: 'Storage accounts', words: ['blob storage', 'storage account'], tf: /^azurerm_storage_account$/, role: 'objectstore', icon: az('storage-accounts') },
  { provider: 'azure', name: 'Function Apps', words: ['azure functions', 'function app'], tf: /^azurerm_(linux_|windows_)?function_app$/, role: 'function', icon: az('function-apps') },
  { provider: 'azure', name: 'Azure Kubernetes Service (AKS)', words: ['aks', 'kubernetes service'], tf: /^azurerm_kubernetes_cluster$/, role: 'container', icon: az('kubernetes-services') },
  { provider: 'azure', name: 'Virtual machines', words: ['vm', 'virtual machine'], tf: /^azurerm_(linux_|windows_)?virtual_machine$/, role: 'container', icon: az('virtual-machine') },
  { provider: 'azure', name: 'Container Apps', words: ['container apps'], tf: /^azurerm_container_app$/, role: 'service', icon: az('container-apps-environments') },
  { provider: 'azure', name: 'Container Instances', words: ['aci', 'container instances'], tf: /^azurerm_container_group$/, role: 'container', icon: az('container-instances') },
  { provider: 'azure', name: 'App Service', words: ['app service', 'web app'], tf: /^azurerm_(linux_|windows_)?web_app$|^azurerm_app_service$/, role: 'service', icon: az('app-services') },
  { provider: 'azure', name: 'Static Web Apps', words: ['static web apps'], tf: /^azurerm_static_(site|web_app)$/, role: 'frontend', icon: az('static-apps') },
  { provider: 'azure', name: 'Azure SQL Database', words: ['azure sql', 'sql database'], tf: /^azurerm_(mssql_database|sql_database)$/, role: 'database', icon: az('sql-database') },
  { provider: 'azure', name: 'SQL Server', words: ['sql server'], tf: /^azurerm_(mssql_server|sql_server)$/, role: 'database', icon: az('sql-server') },
  { provider: 'azure', name: 'Azure Database for PostgreSQL', words: ['azure postgres', 'postgresql'], tf: /^azurerm_postgresql_(flexible_)?server$/, role: 'database', icon: az('azure-database-postgresql-server') },
  { provider: 'azure', name: 'Azure Database for MySQL', words: ['azure mysql'], tf: /^azurerm_mysql_(flexible_)?server$/, role: 'database', icon: az('azure-database-mysql-server') },
  { provider: 'azure', name: 'Azure Cosmos DB', words: ['cosmos db', 'cosmosdb'], tf: /^azurerm_cosmosdb_account$/, role: 'database', icon: az('azure-cosmos-db') },
  { provider: 'azure', name: 'Azure Cache for Redis', words: ['azure cache for redis', 'redis cache'], tf: /^azurerm_redis_cache$/, role: 'cache', icon: az('cache-redis') },
  { provider: 'azure', name: 'Service Bus', words: ['service bus'], tf: /^azurerm_servicebus_\w+$/, role: 'queue', icon: az('azure-service-bus') },
  { provider: 'azure', name: 'Event Hubs', words: ['event hubs', 'eventhub'], tf: /^azurerm_eventhub\w*$/, role: 'stream', icon: az('event-hubs') },
  { provider: 'azure', name: 'Event Grid', words: ['event grid'], tf: /^azurerm_eventgrid_topic$/, role: 'stream', icon: az('event-grid-topics') },
  { provider: 'azure', name: 'Front Door and CDN', words: ['front door', 'azure cdn'], tf: /^azurerm_(frontdoor\w*|cdn_\w+)$/, role: 'cdn', icon: az('front-door-and-cdn-profiles') },
  { provider: 'azure', name: 'Application Gateway', words: ['application gateway'], tf: /^azurerm_application_gateway$/, role: 'gateway', icon: az('application-gateways') },
  { provider: 'azure', name: 'API Management', words: ['api management', 'apim'], tf: /^azurerm_api_management$/, role: 'gateway', icon: az('api-management-services') },
  { provider: 'azure', name: 'Load Balancer', words: ['azure load balancer'], tf: /^azurerm_lb$/, role: 'gateway', icon: az('load-balancers') },
  { provider: 'azure', name: 'Azure AI Search', words: ['azure ai search', 'cognitive search'], tf: /^azurerm_search_service$/, role: 'search', icon: az('cognitive-search') },
  { provider: 'azure', name: 'Azure Monitor', words: ['azure monitor', 'log analytics', 'application insights'], tf: /^azurerm_(log_analytics_workspace|application_insights|monitor_\w+)$/, role: 'observability', icon: az('monitor') },
  { provider: 'azure', name: 'Microsoft Entra ID', words: ['entra id', 'azure ad', 'managed identity'], tf: /^azurerm_user_assigned_identity$/, role: 'auth', icon: az('entra-managed-identities') },
  // Google Cloud (no icons carried)
  { provider: 'gcp', name: 'Cloud Storage', words: ['gcs', 'cloud storage'], tf: /^google_storage_bucket$/, role: 'objectstore', icon: null },
  { provider: 'gcp', name: 'Cloud Functions', words: ['cloud functions'], tf: /^google_cloudfunctions2?_function$/, role: 'function', icon: null },
  { provider: 'gcp', name: 'Google Kubernetes Engine (GKE)', words: ['gke', 'kubernetes engine'], tf: /^google_container_cluster$/, role: 'container', icon: k8s('control-plane') },
  { provider: 'gcp', name: 'Compute Engine', words: ['compute engine', 'gce'], tf: /^google_compute_instance$/, role: 'container', icon: null },
  { provider: 'gcp', name: 'Cloud Run', words: ['cloud run'], tf: /^google_cloud_run_(v2_)?service$/, role: 'service', icon: null },
  { provider: 'gcp', name: 'Cloud SQL', words: ['cloud sql'], tf: /^google_sql_database_instance$/, role: 'database', icon: null },
  { provider: 'gcp', name: 'Spanner', words: ['spanner'], tf: /^google_spanner_instance$/, role: 'database', icon: null },
  { provider: 'gcp', name: 'Memorystore', words: ['memorystore'], tf: /^google_redis_instance$/, role: 'cache', icon: null },
  { provider: 'gcp', name: 'Pub/Sub', words: ['pub/sub', 'pubsub'], tf: /^google_pubsub_(topic|subscription)$/, role: 'stream', icon: null },
  { provider: 'gcp', name: 'Cloud Scheduler', words: ['cloud scheduler'], tf: /^google_cloud_scheduler_job$/, role: 'scheduler', icon: null },
].map((s) => Object.freeze({ ...s, words: Object.freeze(s.words) })))

// A Kubernetes workload kind (the scan's service.workload) and the project's icon for it.
const K8S_WORKLOADS = Object.freeze({
  Deployment: k8s('deployment'),
  StatefulSet: k8s('statefulset'),
  DaemonSet: k8s('daemonset'),
  Job: k8s('job'),
  CronJob: k8s('cronjob'),
  Pod: k8s('pod'),
  ReplicaSet: k8s('replicaset'),
})
// Roles a workload's own icon stands for: running code. A database or a broker run as a workload
// keeps its role's icon (a cylinder says more than "StatefulSet").
const WORKLOAD_ICON_ROLES = new Set(['service', 'worker', 'job', 'scheduler', 'frontend', 'container', 'mobile'])

const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim()

/** The service row for a Terraform resource type ("aws_s3_bucket"), or null. */
export function serviceForType(type) {
  return VENDOR_SERVICES.find((s) => s.tf.test(`${type ?? ''}`)) ?? null
}

/** The service row a name says ("S3", "Azure Functions", "GKE"), or null. Whole words only. */
export function serviceNamed(name) {
  const words = ` ${fold(name)} `
  if (!words.trim()) return null
  return VENDOR_SERVICES.find((s) => [s.name, ...s.words].some((w) => words.includes(` ${fold(w)} `))) ?? null
}

/** A service name's role ("S3" → objectstore, "Lambda" → function), or null. */
export const roleOfService = (name) => serviceNamed(name)?.role ?? null

/**
 * The vendor icon ("<pack>/<key>") a scanned part is drawn with, or null: a Terraform resource of a
 * carried vendor (by its type), or a Kubernetes workload of running code (by its kind). service:
 * the scan's { source, name, provider, workload }; role: the part's role.
 */
export function vendorIconFor(service, role) {
  const s = service || {}
  if (s.source === 'tf') return serviceForType(`${s.name ?? ''}`.split('.')[0])?.icon ?? null
  if (s.source === 'k8s' && s.workload && WORKLOAD_ICON_ROLES.has(role)) return K8S_WORKLOADS[s.workload] ?? null
  return null
}
