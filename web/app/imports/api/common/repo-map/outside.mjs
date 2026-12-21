// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a repository's code uses beyond itself, drawn only when a line of its code or its settings shows it: the data
// stores it has a client for, and the outside services it calls. The frameworks it is written with are words on its
// boxes (frameworksOf), not boxes. Every row is a product, never a repository. Pure.
import { vendorFor } from '../architecture/vendor-catalog.mjs'
import { LINE_CHARS, familyOf } from './read-code.mjs'

// role: roles.mjs; pkg: an import or a dependency that is this product's client (whole name, or the start of one before
// "/", "." or "::"); sig: words in code or settings that name it as the one in use
const STORES = [
  { id: 'postgres', name: 'PostgreSQL', role: 'database', pkg: ['pg', 'postgres', 'psycopg', 'psycopg2', 'asyncpg', 'github.com/lib/pq', 'github.com/jackc/pgx', 'tokio_postgres', 'tokio-postgres', 'postgrex', 'Postgrex', 'Npgsql', 'Npgsql.EntityFrameworkCore.PostgreSQL', 'org.postgresql', 'gorm.io/driver/postgres', '@neondatabase/serverless'], sig: /Ecto\.Adapters\.Postgres|django\.db\.backends\.postgresql|\bUseNpgsql\(|jdbc:postgresql:|^[ \t]*adapter:\s*["']?postgresql|provider\s*=\s*"postgresql"|dialect:\s*["']postgresql["']/ },
  { id: 'mysql', name: 'MySQL', role: 'database', pkg: ['mysql', 'mysql2', 'pymysql', 'MySQLdb', 'github.com/go-sql-driver/mysql', 'gorm.io/driver/mysql', 'MySql.Data', 'MySqlConnector', 'mysql_async', 'com.mysql'], sig: /Ecto\.Adapters\.MyXQL|django\.db\.backends\.mysql|\bUseMySql\(|jdbc:mysql:|^[ \t]*adapter:\s*["']?(?:mysql2|trilogy)|provider\s*=\s*"mysql"/ },
  { id: 'sqlite', name: 'SQLite', role: 'database', pkg: ['sqlite3', 'better-sqlite3', 'aiosqlite', 'github.com/mattn/go-sqlite3', 'modernc.org/sqlite', 'rusqlite', 'gorm.io/driver/sqlite', 'Microsoft.Data.Sqlite'], sig: /Ecto\.Adapters\.SQLite3|\bUseSqlite\(|jdbc:sqlite:|provider\s*=\s*"sqlite"/ },
  { id: 'sqlserver', name: 'SQL Server', role: 'database', pkg: ['mssql', 'tedious', 'pyodbc', 'github.com/microsoft/go-mssqldb', 'github.com/denisenkom/go-mssqldb', 'Microsoft.Data.SqlClient', 'System.Data.SqlClient'], sig: /\bUseSqlServer\(|jdbc:sqlserver:/ },
  { id: 'mongodb', name: 'MongoDB', role: 'database', pkg: ['mongodb', 'mongoose', 'meteor/mongo', 'pymongo', 'motor', 'mongoengine', 'go.mongodb.org/mongo-driver', 'MongoDB.Driver', 'com.mongodb', 'Mongo', 'mongoid'], sig: null },
  { id: 'redis', name: 'Redis', role: 'cache', pkg: ['redis', 'ioredis', '@upstash/redis', 'aioredis', 'github.com/redis/go-redis', 'github.com/go-redis/redis', 'github.com/gomodule/redigo', 'StackExchange.Redis', 'redis.clients', 'Redix', 'Redis', 'hiredis'], sig: null },
  { id: 'memcached', name: 'Memcached', role: 'cache', pkg: ['memcached', 'pymemcache', 'pylibmc', 'github.com/bradfitz/gomemcache', 'dalli', 'Dalli'], sig: null },
  { id: 'clickhouse', name: 'ClickHouse', role: 'database', pkg: ['@clickhouse/client', 'clickhouse_driver', 'clickhouse_connect', 'github.com/ClickHouse/clickhouse-go', 'ClickhouseEcto', 'clickhouse'], sig: /Ecto\.Adapters\.ClickHouse/ },
  { id: 'elasticsearch', name: 'Elasticsearch', role: 'search', pkg: ['@elastic/elasticsearch', 'elasticsearch', 'elasticsearch_dsl', 'github.com/elastic/go-elasticsearch', 'co.elastic.clients', 'org.elasticsearch', 'Elasticsearch', 'Chewy', 'chewy'], sig: null },
  { id: 'opensearch', name: 'OpenSearch', role: 'search', pkg: ['@opensearch-project/opensearch', 'opensearchpy', 'org.opensearch'], sig: null },
  { id: 'meilisearch', name: 'Meilisearch', role: 'search', pkg: ['meilisearch', 'MeiliSearch'], sig: null },
  { id: 'qdrant', name: 'Qdrant', role: 'search', pkg: ['qdrant_client', '@qdrant/js-client-rest', 'github.com/qdrant/go-client'], sig: null },
  { id: 'kafka', name: 'Kafka', role: 'stream', pkg: ['kafkajs', 'node-rdkafka', 'confluent_kafka', 'kafka', 'aiokafka', 'github.com/segmentio/kafka-go', 'github.com/IBM/sarama', 'github.com/Shopify/sarama', 'github.com/twmb/franz-go', 'org.apache.kafka', 'Confluent.Kafka', 'rdkafka', 'org.springframework.kafka'], sig: null },
  { id: 'rabbitmq', name: 'RabbitMQ', role: 'queue', pkg: ['amqplib', 'amqp', 'pika', 'github.com/rabbitmq/amqp091-go', 'github.com/streadway/amqp', 'RabbitMQ.Client', 'com.rabbitmq', 'lapin', 'bunny', 'Bunny'], sig: null },
  { id: 'nats', name: 'NATS', role: 'stream', pkg: ['nats', 'github.com/nats-io/nats.go', 'async_nats'], sig: null },
  { id: 'etcd', name: 'etcd', role: 'database', pkg: ['go.etcd.io/etcd/client', 'github.com/coreos/etcd/clientv3', 'etcd3'], sig: null },
  { id: 'cassandra', name: 'Cassandra', role: 'database', pkg: ['cassandra-driver', 'cassandra', 'github.com/gocql/gocql', 'com.datastax'], sig: null },
  { id: 'indexeddb', name: 'Browser storage', role: 'storage', pkg: ['idb', 'idb-keyval', 'dexie', 'localforage'], sig: null },
]

const SERVICES = [
  { id: 'stripe', pkg: ['stripe', 'github.com/stripe/stripe-go', 'com.stripe', 'Stripe'] },
  { id: 'openai', pkg: ['openai', 'github.com/openai/openai-go', 'github.com/sashabaranov/go-openai', 'async_openai', 'OpenAI'] },
  { id: 'anthropic', pkg: ['anthropic', 'github.com/anthropics/anthropic-sdk-go'] },
  { id: 'google-ai', pkg: ['google.genai', 'google.generativeai', 'google.golang.org/genai'] },
  { id: 'huggingface', pkg: ['huggingface_hub', 'transformers'] },
  { id: 'twilio', pkg: ['twilio', 'Twilio', 'com.twilio'] },
  { id: 'slack', pkg: ['slack_sdk', 'slack_bolt', 'github.com/slack-go/slack', 'com.slack.api', 'Slack'] },
  { id: 'github', pkg: ['github.com/google/go-github', 'Octokit', 'octocrab'] },
  { id: 'gitlab', pkg: ['gitlab', 'gitlab.com/gitlab-org/api/client-go', 'github.com/xanzy/go-gitlab'] },
  { id: 'sendgrid', pkg: ['sendgrid', 'github.com/sendgrid/sendgrid-go', 'SendGrid'] },
  { id: 'sentry', pkg: ['sentry_sdk', 'github.com/getsentry/sentry-go', 'sentry', 'Sentry', 'io.sentry'] },
  { id: 'datadog', pkg: ['datadog', 'ddtrace', 'github.com/DataDog/datadog-go', 'gopkg.in/DataDog/dd-trace-go.v1'] },
  { id: 'posthog', pkg: ['posthog', 'github.com/posthog/posthog-go'] },
  { id: 'cloudflare', pkg: ['github.com/cloudflare/cloudflare-go'] },
  { id: 'aws', pkg: ['boto3', 'botocore', 'aiobotocore', 'github.com/aws/aws-sdk-go', 'github.com/aws/aws-sdk-go-v2', 'com.amazonaws', 'software.amazon.awssdk', 'aws_sdk_s3', 'aws_config', 'Amazon', 'Aws', 'ExAws'] },
  { id: 'azure', pkg: ['azure', 'github.com/Azure/azure-sdk-for-go', 'com.azure', 'Azure', '@azure'] },
  { id: 'gcp', pkg: ['google.cloud', 'cloud.google.com/go', 'com.google.cloud', 'Google.Cloud'] },
]
const VENDOR_WORDS = new Map([['stripe', 'Stripe'], ['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['google-ai', 'Google Gemini'], ['huggingface', 'Hugging Face'], ['twilio', 'Twilio'], ['slack', 'Slack'], ['github', 'GitHub'], ['gitlab', 'GitLab'], ['sendgrid', 'SendGrid'], ['sentry', 'Sentry'], ['datadog', 'Datadog'], ['posthog', 'PostHog'], ['cloudflare', 'Cloudflare'], ['aws', 'AWS'], ['azure', 'Microsoft Azure'], ['gcp', 'Google Cloud']])
const MONITORS = new Set(['sentry', 'datadog'])

const fits = (name, pkg) => name === pkg || (name.startsWith(pkg) && /^(?:\/|\.|::|\\|\/v\d)/.test(name.slice(pkg.length)))
const storeOf = (name) => STORES.find((s) => s.pkg.some((p) => fits(name, p))) || null
function serviceOf(name, family) {
  const own = SERVICES.find((s) => s.pkg.some((p) => fits(name, p)))
  if (own) return { id: own.id, name: VENDOR_WORDS.get(own.id) }
  const vendor = family === 'js' ? vendorFor({ pkg: name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0] }) : null
  return vendor ? { id: vendor.id, name: vendor.name } : null
}

/**
 * The stores and services the code uses. outside: graph.mjs's Map<package, [{ file, line }]>; texts: Map<path, text>.
 * → [{ id, name, role, kind: 'store'|'service', at: [{ file, line, name }] }], the most used first.
 * self: the repository's own names (Redis's own repository does not "use Redis").
 */
export function findOutside({ outside, texts, code, settings = [], self = [] }) {
  const found = new Map()
  const add = (p, kind, role, file, line, name) => {
    const own = p.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (self.some((s) => s === own)) return
    const at = found.get(p.id) || found.set(p.id, { id: p.id, name: p.name, role, kind, at: [] }).get(p.id)
    at.at.push({ file, line, name })
  }
  for (const [name, places] of outside) {
    // a store's value types alone (BSON documents, a driver's error names) are a format, not a connection to it
    if (/(?:^|[/.])(?:bson|primitive)(?:$|[/.])/.test(name)) continue
    const store = storeOf(name)
    const service = store ? null : serviceOf(name, familyOf(places[0].file))
    if (store) for (const p of places) add(store, 'store', store.role, p.file, p.line, name)
    else if (service) for (const p of places) add(service, 'service', MONITORS.has(service.id) ? 'observability' : 'external', p.file, p.line, name)
  }
  // a framework's own words for its store (an adapter in a setting), where no client is imported by name
  const signed = STORES.filter((s) => s.sig)
  const any = new RegExp(signed.map((s) => s.sig.source).join('|'), 'm')
  for (const file of [...settings, ...code]) {
    const text = texts.get(file)
    if (!text || text.length > 400000 || !any.test(text.length > 60000 ? text.slice(0, 60000) : text)) continue
    const lines = text.split('\n', 3000)
    const here = []
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > LINE_CHARS || /^\s*(?:#|\/\/|\*)/.test(lines[i])) continue
      for (const s of signed) if (s.sig.test(lines[i])) here.push([s, i + 1, lines[i].match(s.sig)[0].trim()])
    }
    // (code that names three or more kinds of database is a list of them: a framework's, or a tool's that looks for them)
    if (!settings.includes(file) && new Set(here.map(([s]) => s.id)).size > 2) continue
    for (const [s, line, name] of here) add(s, 'store', s.role, file, line, name)
  }
  return [...found.values()].map((f) => ({ ...f, files: new Set(f.at.map((a) => a.file)).size })).sort((a, b) => b.files - a.files || (a.id < b.id ? -1 : 1))
}

// What code is written with, as a box's second line says it: the first that fits.
const FRAMEWORKS = [
  [/^next$/, 'Next.js', 'web-app'], [/^nuxt$/, 'Nuxt', 'web-app'], [/^@remix-run\/react$/, 'Remix', 'web-app'], [/^@sveltejs\/kit$/, 'SvelteKit', 'web-app'], [/^astro$/, 'Astro', 'web-app'], [/^gatsby$/, 'Gatsby', 'web-app'],
  [/^@angular\/core$/, 'Angular', 'web-app'], [/^electron$/, 'Electron', 'web-app'], [/^expo$/, 'Expo', 'mobile'], [/^react-native$/, 'React Native', 'mobile'], [/^flutter$/, 'Flutter', 'mobile'], [/^@tauri-apps\/api$/, 'Tauri', 'web-app'],
  [/^@nestjs\/core$/, 'NestJS', 'server'], [/^express$/, 'Express', 'server'], [/^fastify$/, 'Fastify', 'server'], [/^koa$/, 'Koa', 'server'], [/^hono$/, 'Hono', 'server'],
  [/^fastapi$/, 'FastAPI', 'server'], [/^django$/, 'Django', 'server'], [/^flask$/, 'Flask', 'server'], [/^rails$/, 'Ruby on Rails', 'server'], [/^sinatra$/, 'Sinatra', 'server'], [/^phoenix$/, 'Phoenix', 'server'], [/^laravel\/framework$/, 'Laravel', 'server'], [/^symfony\/framework-bundle$/, 'Symfony', 'server'],
  [/^spring-boot-starter-(?:web|webflux|webmvc)$|^org\.springframework\.boot:spring-boot-starter-(?:web|webflux|webmvc)/, 'Spring Boot', 'server'], [/^github\.com\/gin-gonic\/gin$/, 'Gin', 'server'], [/^github\.com\/labstack\/echo/, 'Echo', 'server'], [/^github\.com\/gofiber\/fiber/, 'Fiber', 'server'], [/^axum$/, 'Axum', 'server'], [/^actix-web$/, 'Actix Web', 'server'],
  [/^react-dom$/, 'React', 'web-app'], [/^vue$/, 'Vue', 'web-app'], [/^svelte$/, 'Svelte', 'web-app'], [/^solid-js$/, 'Solid', 'web-app'], [/^preact$/, 'Preact', 'web-app'],
]
/** The framework a manifest's dependencies name: { name, role, line } or null. */
export function frameworkOf(manifest) {
  for (const [re, name, role] of FRAMEWORKS) {
    const dep = manifest?.deps.find((d) => re.test(d.name))
    if (dep) return { name, role, line: dep.line }
  }
  return null
}
