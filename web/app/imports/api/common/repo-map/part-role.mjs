// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a part of a repository is for, read from what its author called it and what its manifest needs, as one of the
// product's roles (architecture/roles.mjs): its shape, color and icon. A name that says nothing is a library (a folded
// page with a package), never a guess. Pure.

const WORDS = [
  ['auth', /^(?:auth|authn|authz|authentication|authorization|oauth\d?|sso|saml|identity|identities|login|signin|security|permissions?|acl|rbac|crypto|keycloak|iam|accounts?)$/],
  ['billing', /^(?:billing|payments?|payment|checkout|invoices?|subscriptions?|pricing)$/],
  ['agent', /^(?:agents?|ai|llms?|copilot|assistant|chatbot|prompts?)$/],
  ['scheduler', /^(?:scheduler|scheduling|cron|crontab|timers?|beat)$/],
  ['worker', /^(?:workers?|jobs?|tasks?|queues?|sidekiq|celery|consumers?|background|controllers?-?manager|controller|processors?|pipelines?|runner|executor|runtime|daemon|reconcilers?)$/],
  ['search', /^(?:search|indexer|indexing|index|query|queries|finder|lucene)$/],
  ['observability', /^(?:log|logs|logger|logging|metrics?|telemetry|monitoring|monitor|tracing|traces?|observability|instrumentation|analytics|stats|profiler|audit|otel|diagnostics)$/],
  ['relay', /^(?:ws|websockets?|realtime|relay|pubsub|events?|event-?bus|messaging|messages?|streams?|streaming|broadcast|notifications?|notifier|signals?|mail|mailers?|mailer|email|emails|channels?|sockets?|collab|collaboration)$/],
  ['proxy', /^(?:proxy|gateway|ingress|router|routing|middlewares?|load-?balancer|edge|net|network|networking|http|transport|https?|tcp|tls|dns)$/],
  ['api', /^(?:apis?|rest|graphql|rpc|grpc|routes?|endpoints?|controllers?|handlers?|resolvers?|urls|proto|protos|protocols?|openapi|serializers?|webhooks?|requests?|responses?|trpc)$/],
  ['plugin', /^(?:plugins?|extensions?|ext|integrations?|connectors?|adapters?|providers?|drivers?|modules?|addons?|contrib|packs|app-store|datasources?|nodes?-?base|apps?-?store|hooks)$/],
  ['export', /^(?:exports?|exporters?|output|writers?|publish|publisher|emit|emitters?|codegen|generators?|printer|serializer|serialization)$/],
  ['renderer', /^(?:render|renderer|renderers|rendering|graphics|canvas|scene|paint|drawing|draw|viewer|webgl|webgpu|gpu|react-dom|themes?|styles?|css)$/],
  ['layout', /^(?:layout|compiler|compile|parser|parsing|parse|lexer|ast|syntax|bundler|transform|transforms|transpiler|optimizer|analysis|analyzer|solver|engine|reconciler|interpreter|vm)$/],
  ['storage', /^(?:storage|storages|files?|filesystem|fs|blobs?|uploads?|attachments?|media|assets?|volume|volumes|bucket|persistence|persist|backup|cache|caching|caches)$/],
  ['model', /^(?:db|database|databases|sql|models?|model|entities|entity|domain|schemas?|migrations?|repositor(?:y|ies)|orm|data|dao|store|stores|state|types|records?|tables?|prisma|drizzle|ecto|activerecord)$/],
  ['admin', /^(?:admin|administration|dashboard-admin|console|backoffice|management)$/],
  ['ui', /^(?:ui|components?|widgets?|pages?|screens?|layouts?|templates?|frontend|front|client|web|www|webapp|interface|editor|workbench|gui|tui|desktop|app-ui|design-system|views?|icons|panel|panels|blocks|dialogs?)$/],
  ['interaction', /^(?:cli|cmd|command|commands|console|bin|shell|repl|terminal|actions?|input|keyboard|gestures?|events-input)$/],
  ['server', /^(?:server|servers|backend|service|services|daemon|apiserver|api-server|kubelet)$/],
  ['docs', /^(?:docs?|documentation)$/],
]
const WEAK = new Set(['ui', 'server', 'proxy', 'admin', 'model', 'api', 'layout', 'storage', 'worker'])
const tokensOf = (name) => String(name).replace(/^@[^/]+\//, '').replace(/\.[a-z]+$/i, '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** The role a name says, or null: the whole name first ("apiserver"), then its last word ("kube-proxy"), then its first. */
export function roleOfName(name) {
  const tokens = tokensOf(name)
  if (!tokens.length) return null
  if (/[a-z]{2}ctl$/.test(tokens[tokens.length - 1])) return 'interaction'
  // "paymentservice" is payment, a service: what it is about comes first
  const fused = tokens[tokens.length - 1].match(/^([a-z]{2,})(service|svc|microservice)$/)
  if (fused || (tokens.length > 1 && /^(?:service|svc|microservice)$/.test(tokens[tokens.length - 1]))) {
    const about = fused ? [...tokens.slice(0, -1), fused[1]] : tokens.slice(0, -1)
    return roleOfName(about.join('-')) || 'service'
  }
  const of = (t) => WORDS.find(([, re]) => re.test(t))?.[0] || null
  const whole = of(tokens.join('-')) || of(tokens.join('')) || of(tokens[tokens.length - 1])
  if (whole) return whole
  // an earlier word only says what kind of thing the last one is about ("client-go" is no screen)
  for (const t of tokens.slice(0, -1)) {
    const role = of(t)
    if (role && !WEAK.has(role)) return role
  }
  return null
}
