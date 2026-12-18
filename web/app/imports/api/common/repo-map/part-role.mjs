// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a part of a repository is for, as one of the product's roles (architecture/roles.mjs): its shape, color and icon.
// Read from what its author called it, from its own words, from its manifest, or from what its files are and import;
// each role says which of these showed it (by), so the page can say so too. Where nothing shows one, the part is a plain
// library, drawn quietly: never a guess. Pure.
import { languageOf } from './select.mjs'

/** What a map calls each role (the product's own labels name a running system's parts; these name a repository's). */
export const ROLE_WORDS = Object.freeze({
  library: 'Library', layout: 'Engine', plugin: 'Plugins', interaction: 'Commands', proxy: 'Network', server: 'Server', service: 'Service', renderer: 'Rendering', storage: 'Storage', worker: 'Background work',
  scheduler: 'Scheduler', model: 'Data model', relay: 'Messaging', ui: 'Interface', 'web-app': 'Web app', mobile: 'Mobile app', auth: 'Security', export: 'Output', search: 'Search', observability: 'Monitoring',
  api: 'API', admin: 'Admin', agent: 'Agent', billing: 'Payments', docs: 'Docs', external: 'Outside service', package: 'Outside package', folder: 'Folder',
  database: 'Database', cache: 'Cache', queue: 'Queue', stream: 'Stream', store: 'Data store', objectstore: 'File storage',
})

// Only words that mean one thing wherever they are written. A word with two trades ("stats", "stream", "record", "task",
// "resolver", "actions", "assets", "signals") says nothing alone: that part is told by its own words or its imports.
const WORDS = [
  ['auth', /^(?:auth|authn|authz|authentication|authorization|oauth\d?|sso|saml|identity|login|signin|security|permissions?|acl|rbac|crypto|keycloak|iam)$/],
  ['billing', /^(?:billing|payments?|checkout|invoices?|subscriptions?|pricing)$/],
  ['agent', /^(?:agents?|ai|copilot|assistant|chatbot|langchain)$/],
  ['scheduler', /^(?:scheduler|scheduling|cron|crontab)$/],
  ['worker', /^(?:workers?|jobs?|queues?|sidekiq|celery|background|controllers?-?manager|processors?)$/],
  ['search', /^(?:search|indexer|lucene)$/],
  ['observability', /^(?:log|logs|logger|logging|metrics?|telemetry|monitoring|tracing|observability|instrumentation|otel)$/],
  ['relay', /^(?:ws|websockets?|realtime|relay|pubsub|event-?bus|messaging|notifications?|notifier|mail|mailers?|mailbox|emails?|collab|collaboration)$/],
  ['proxy', /^(?:proxy|gateway|ingress|router|routing|middlewares?|load-?balancer|net|network|networking|http|transport|https?|tcp|tls|dns)$/],
  ['api', /^(?:apis?|rest|graphql|rpc|grpc|routes?|routers|endpoints?|handlers?|urls|proto|protos|protocols?|openapi|serializers?|webhooks?|trpc)$/],
  ['plugin', /^(?:plugins?|extensions?|integrations?|connectors?|adapters?|providers?|drivers?|addons?|app-store|datasources?|nodes?-?base|apps?-?store)$/],
  ['export', /^(?:exports?|exporters?|codegen|generators?|printer)$/],
  ['renderer', /^(?:render|renderer|renderers|rendering|graphics|webgl|webgpu|react-dom)$/],
  ['layout', /^(?:layout|compiler|parser|lexer|ast|syntax|bundler|transpiler|optimizer|solver|reconciler|interpreter|vm)$/],
  ['storage', /^(?:storage|storages|filesystem|fs|blobs?|uploads?|attachments?|volumes?|bucket|persistence|backup|cache|caching|caches)$/],
  ['model', /^(?:db|database|databases|sql|models?|entities|entity|schemas?|migrations?|repositor(?:y|ies)|orm|dao|prisma|drizzle|ecto|activerecord)$/],
  ['admin', /^(?:admin|administration|dashboard-admin|backoffice)$/],
  ['ui', /^(?:ui|components?|widgets?|pages?|screens?|layouts?|frontend|front|web|www|webapp|interface|editor|workbench|gui|tui|desktop|app-ui|design-system|views?|icons|panel|panels|dialogs?|themes?|styles?|css)$/],
  ['interaction', /^(?:cli|cmd|command|commands|console|bin|repl)$/],
  ['server', /^(?:server|servers|daemon|apiserver|api-server|kubelet)$/],
  ['service', /^(?:services?)$/],
  ['docs', /^(?:docs?|documentation|guides?)$/],
]
// a name that says more than its role's word does
const CALLED = [[/^https?$/, 'HTTP'], [/^drivers?$/, 'Drivers'], [/^middlewares?$/, 'Middleware'], [/^extensions?$/, 'Extensions'], [/^(?:router|routing)$/, 'Routing'], [/^cach(?:e|es|ing)$/, 'Cache'], [/^layouts?$/, 'Layout'], [/^(?:parser|lexer)$/, 'Parser'], [/^(?:compiler|transpiler)$/, 'Compiler'], [/^(?:codegen|generators?)$/, 'Generator'], [/^(?:themes?|styles?|css)$/, 'Styles']]
/** What a part is called by its name alone when its role's word would say it less well ("Drivers" for drivers), or null. */
export const calledBy = (name) => CALLED.find(([re]) => re.test(tokensOf(name).slice(-1)[0] || ''))?.[1] || null
// one word made of two ("activestorage", "actionmailer"): the last one says it
const GLUED = [['model', /^[a-z]{4,}models?$/], ['storage', /^[a-z]{4,}(?:storage|cache)$/], ['relay', /^[a-z]{4,}(?:mailer|mailbox|pubsub)$/], ['ui', /^[a-z]{4,}views?$/], ['worker', /^[a-z]{4,}(?:jobs?|queues?|workers?)$/], ['scheduler', /^[a-z]{3,}scheduler$/], ['server', /^[a-z]{3,}server$/], ['proxy', /^[a-z]{3,}(?:router|proxy)$/], ['layout', /^[a-z]{4,}(?:parser|compiler)$/]]
// the only roles an earlier word of a name may say: the thing the rest is about ("auth-helpers"), never its kind
const ABOUT = new Set(['auth', 'billing', 'agent', 'search', 'scheduler'])
const tokensOf = (name) => String(name).replace(/^@[^/]+\//, '').replace(/\.[a-z]+$/i, '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** The role a name says, or null: the whole name first ("apiserver"), then its last word ("kube-proxy"), then its first. */
export function roleOfName(name, { language = null } = {}) {
  const tokens = tokensOf(name)
  if (!tokens.length) return null
  if (/[a-z]{2}ctl$/.test(tokens[tokens.length - 1])) return 'interaction'
  // "paymentservice" is payment, a service: what it is about comes first
  const fused = tokens[tokens.length - 1].match(/^([a-z]{2,})(service|svc|microservice)$/)
  if (fused || (tokens.length > 1 && /^(?:service|svc|microservice)$/.test(tokens[tokens.length - 1]))) {
    const about = fused ? [...tokens.slice(0, -1), fused[1]] : tokens.slice(0, -1)
    return roleOfName(about.join('-')) || 'service'
  }
  // the same word in two trades: a web framework's controller answers requests, a cluster's reconciles; a React hook is
  // part of an interface
  if (/^controllers?$/.test(tokens[tokens.length - 1])) return /^(?:Go|C|C\+\+|Rust)$/.test(language || '') ? 'worker' : 'api'
  if (tokens.join('-') === 'hooks') return /Script|Vue|Svelte/.test(language || '') ? 'ui' : 'plugin'
  // "models" are tables where a framework says so; elsewhere they are as often a neural network's (roleOfCode tells)
  if (/^models?$/.test(tokens[tokens.length - 1]) && !/^(?:Ruby|PHP|Java|Kotlin|C#|Elixir)$/.test(language || '')) return null
  // a component is a piece of a screen only where screens are written
  if (/^components?$/.test(tokens[tokens.length - 1]) && !/Script|Vue|Svelte|Astro|Elixir|Ruby|Dart|PHP/.test(language || 'JavaScript')) return null
  const of = (t) => WORDS.find(([, re]) => re.test(t))?.[0] || GLUED.find(([, re]) => re.test(t))?.[0] || null
  const whole = of(tokens.join('-')) || of(tokens.join('')) || of(tokens[tokens.length - 1])
  if (whole) return whole
  // an earlier word only says what kind of thing the last one is about ("client-go" is no screen)
  for (const t of tokens.slice(0, -1)) {
    const role = of(t)
    if (ABOUT.has(role)) return role
  }
  return null
}

// What a part says it is, in its own first words. The most telling phrase first; a word with two meanings is left out.
const SAYS = [
  ['agent', /\b(?:AI|LLM)s?\b(?! gateway)|language models?\b/],
  ['auth', /\bauthenticat|\bauthoriz|\bsign[- ]?in\b|\bOAuth|\baccess control\b|\bcryptograph|\bencrypt|^security\b/i],
  ['scheduler', /\bschedul(?:er|es|ing)\b|\bcron\b/i],
  ['worker', /\b(?:background|asynchronous|delayed) (?:jobs?|work|tasks?)|\bjob (?:framework|queue|runner)|\bqueues? (?:framework|system)|\btask queue|\bpluggable queues|\bworker process/i],
  ['relay', /\bemails?\b|\bWebSockets?\b|\bnotifications?\b|\bpub\/?sub\b|\bevent bus\b|\breal-?time (?:collab|updates|messag)|\bpush messag/i],
  ['model', /\bORM\b|\bobject[- ]relational|\bdatabases?\b|\bSQL\b|\bdata (?:model|layer|access|types)|\bmodels? and migrations|\bschemas? (?:for|definitions?|and)\b/],
  ['storage', /\bfile ?systems?\b|\bfile (?:handling|storage|uploads?)|\bcach(?:e|ing)\b|\bblock layer\b|\bobject storage|\bstorage (?:framework|layer|engine)/i],
  ['interaction', /\bcommand[- ]line\b|\bCLI\b|\bterminal\b/],
  ['observability', /\blogging\b|\bmetrics\b|\btracing\b|\btelemetry\b|\bmonitoring\b|\bprofil(?:er|ing)\b/i],
  ['layout', /\bcompiler\b|\bparser\b|\btranspiler\b|\binterpreter\b|\bbundler\b/i],
  ['proxy', /\bHTTP (?:abstraction|client|layer|request)|\bnetworking\b|\bproxy\b|\bmiddleware\b|\brouting\b/i],
  ['server', /\b(?:web|API|HTTP|app(?:lication)?) server\b|\bbackend\b|\bback-end\b/i],
  ['api', /\bREST(?:ful)? API\b|\bGraphQL\b|\bgRPC\b|\bAPI (?:types|definitions|endpoints|routes)\b/],
  ['ui', /\buser interface|\bUI (?:components?|library|kit|primitives)|\bweb ?site\b|\bweb ?page|\bfront[- ]?end\b|\btemplates?\b.*\brender|\brendering framework\b|\bReact (?:components?|app)/i],
  ['plugin', /\bplug-?ins?\b|\bplugged into\b|\bextensions? (?:for|that)\b|\bdevice drivers?\b/i],
]
/** The role a part's own first words say, or null. Only what it is counts, not what it is for ("logic for the API server"). */
export function roleOfWords(text) {
  const said = String(text || '').slice(0, 140)
  const at = said.slice(12).search(/\s(?:for|of|from|that|which|where|when|used|to|by|on|in|so|on top)\s|[;:(]/)
  const what = at < 0 ? said : said.slice(0, at + 12)
  const all = SAYS.filter(([, re]) => re.test(what))
  // a list of several things ("Logging, metrics, database access") is none of them
  return all.length === 1 || (all.length && !/,\s/.test(what)) ? all[0][0] : null
}

// What its files are and import: [role, the share of files that must, what matches, how it is said]
const PKG = (words) => new RegExp(`^(?:${words})(?:$|[/.:])`)
const IMPORTS = [
  ['model', 0.2, PKG('pg|postgres|mysql2?|mongoose|mongodb|sequelize|typeorm|knex|kysely|prisma|@prisma/client|drizzle-orm|sqlalchemy|django\\.db|sqlmodel|peewee|gorm\\.io/gorm|xorm\\.io/xorm|github\\.com/jmoiron/sqlx|entgo\\.io|diesel|sqlx|sea_orm|jakarta\\.persistence|javax\\.persistence|org\\.springframework\\.data|org\\.hibernate|Microsoft\\.EntityFrameworkCore|Ecto\\.(?:Schema|Query|Repo)|Illuminate.Database.Eloquent'), 'a database library'],
  ['worker', 0.2, PKG('celery|bullmq|bull|rq|dramatiq|agenda|github\\.com/hibiken/asynq|github\\.com/riverqueue|Oban|Sidekiq'), 'a job queue'],
  ['api', 0.25, PKG('express|fastify|koa|hono|@nestjs/common|flask|fastapi|starlette|aiohttp|rest_framework|github\\.com/gin-gonic/gin|github\\.com/labstack/echo|github\\.com/go-chi/chi|github\\.com/gofiber/fiber|github\\.com/gorilla/mux|axum|actix_web|rocket|org\\.springframework\\.(?:web|stereotype\\.Controller)|jakarta\\.ws|Microsoft\\.AspNetCore\\.(?:Mvc|Http|Builder)|Phoenix\\.Controller|sinatra'), 'a web framework'],
  ['interaction', 0.25, PKG('commander|yargs|cac|clap|structopt|github\\.com/spf13/cobra|github\\.com/urfave/cli|click|typer|optparse'), 'a command-line library'],
  ['agent', 0.3, PKG('openai|@openai|anthropic|@anthropic-ai|langchain\\w*|@langchain|ai|@ai-sdk'), 'a language model\'s client'],
]
const SCREENS = /\.(?:jsx|tsx|vue|svelte|astro)$/i
/** The role a part's files show. pkgs: Map<file, [{ name, line }]>. → { role, file, line, words } or null */
export function roleOfCode(files, pkgs, { language = null } = {}) {
  const n = files.length
  if (!n) return null
  if (n >= 4 && /^(?:C|C\+\+|Objective-C)$/.test(language || '')) {
    const heads = files.filter((f) => /\.(?:h|hh|hpp)$/i.test(f))
    if (heads.length >= n * 0.9) return { role: 'api', label: 'Shared headers', file: heads[0], line: 1, words: `${heads.length.toLocaleString('en-US')} of its ${n.toLocaleString('en-US')} files are headers` }
  }
  for (const [role, share, re, what] of IMPORTS) {
    const hits = []
    for (const f of files) {
      const use = pkgs.get(f)?.find((p) => re.test(p.name))
      if (use) hits.push({ file: f, line: use.line })
    }
    if (hits.length && hits.length >= n * share && (n < 4 ? hits.length >= n * 0.6 && !(n === 1 && role === 'interaction') : hits.length >= 2)) return { role, ...hits[0], words: n === 1 ? `it imports ${what}` : `${hits.length.toLocaleString('en-US')} of its ${n.toLocaleString('en-US')} files import ${what}` }
  }
  const screens = files.filter((f) => SCREENS.test(f))
  if (screens.length >= n * 0.5) return { role: 'ui', file: screens[0], line: 1, words: n === 1 ? 'it draws part of a screen' : `${screens.length.toLocaleString('en-US')} of its ${n.toLocaleString('en-US')} files draw parts of a screen` }
  return null
}
export const languageIn = (files) => {
  const n = new Map()
  for (const f of files) n.set(languageOf(f), (n.get(languageOf(f)) || 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || null
}
