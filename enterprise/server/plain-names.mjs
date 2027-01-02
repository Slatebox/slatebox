// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Whether a tool's own name, read as a whole, is plainly a lookup ("search_issues", "droplet-list") or
// plainly an ordinary change ("create_issue"). Every word of it has to be on a list here: a word that is not
// (another language's, a brand's, one that only might be a thing) makes the name not plain, and money.mjs
// then holds the call for its owner. So a list that is too short asks once too often, and never once too few.

const set = (words) => new Set(words.trim().split(/\s+/))

// Letters as they read: full-width ones as plain ones. Anything else that is not a letter or a digit parts words.
export const wordsOf = (name) => String(name || '').normalize('NFKC').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[\s_./:-]+/).filter(Boolean)

const READ_VERBS = set('get list search find read fetch lookup look view show describe retrieve browse count inspect check summarize preview compare analyze explain calculate estimate filter display query download extract parse scrape validate scan diff grep')
// A name that is one of these alone says enough.
const READS_ALONE = set('search find lookup browse fetch list help whoami ping status version info')

// Things, as they stand in tool names. None of them is something a tool does.
export const THINGS = set(`
  doks vke lb db dbs dbaas kube ip ips bare metal baremetal kubeconfig sql uid cookie cookies silences plugin plugins directories abstract function functions lambda lambdas operation operations actions edge accessibility account accounts achievement achievements activities activity address addresses advisories advisory agenda agendas agent agents aggregate aggregates alert alerts
  album albums analytics annotation annotations announcement announcements answer answers api apis app application applications apps area areas article articles artifact artifacts asset
  assets assignee assignees association associations attachment attachments attendee attendees attribute attributes audience audiences audit author authors
  availability avatar backlinks backlog backup backups badge badges balance balances banner banners base bases benchmark benchmarks block blocks blog blogs board boards
  body bookmark bookmarks bottlenecks branch branches brand brands breadcrumbs brief briefs broadcasts browser bucket buckets budget budgets bug bugs business businesses
  calendar calendars calls campaign campaigns candidate candidates capabilities capability capacity card cards cart carts case cases catalog catalogs categories category cell cells certificate
  certificates channel channels chapter chapters chart charts chat chats checklist checklists checks children citation citations city class classes client clients clip clips cluster clusters code codes
  cohort cohorts collaborator collaborators collection collections color colors column columns comment comments commits community companies company component components
  concept concepts config configs configuration configurations conflicts connection connections connector connectors consumption contact contacts container
  containers content contents context contract contracts contributor contributors conversation conversations coordinates cost costs count counts countries country coupon coupons course courses coverage
  credentials crm currencies currency customer customers cycle cycles dashboard dashboards data database databases dataset datasets datasource datasources date dates day days deal deals
  definition definitions department departments dependencies dependency deployment deployments description descriptions design designs detail details device
  devices diagram diagrams dictionary diffs digest dimension dimensions directions directories directory discount discounts discussion discussions disks dispute disputes distance district dns doc docs document
  documentation documents domain domains drafts drive drives droplet droplets duration earnings edges elevation email emails embedding embeddings employee
  employees endpoint endpoints engagement entities entity entries entry environment environments epic epics error errors estimates evaluation evaluations event events example examples
  exception exceptions execution executions experiment experiments expiry extension extensions facts faq faqs favorites feature features feed feedback feeds field fields figure figures file files
  filters finding findings firewall firewalls flags flight flights flow flows folder folders font fonts forecast forecasts form format formats forms forum forums frame frames frequencies funnel funnels gallery gist gists
  goal goals grade grades graph graphs group groups guide guides guidelines guild guilds headers headlines health heatmap heatmaps hierarchy highlights histogram history holiday holidays hosts hotel hotels hours icon icons
  id identifier identifiers identity ids image images impact impacts incident incidents index indexes indices industries industry info information infrastructure initiative initiatives
  inbox insight insights instance instances instruction instructions integration integrations inventory invitations items item issues iteration iterations job jobs journal journals kernels key keys keyword keywords knowledge
  kpi kpis labels language languages latency layer layers layout layouts lead leads leaderboard ledger lesson lessons level levels libraries library license licenses limits line lines links lint lints lists
  listing listings loadbalancer loadbalancers location locations log logs mailbox mailboxes manifest manifests map maps mappings market markets matches material materials media meeting meetings
  member members membership memberships memories memory mentions menu menus merchant message messages metadata metric metrics migration migrations milestone milestones model models monitor monitors month mortgage movie movies
  name names namespace namespaces neighbors network networks news node nodepools nodes note notebook notebooks notes notification notifications number numbers object objects observation observations oncall oncalls
  opportunities opportunity option options org organization organizations orgs outcome outcomes outline outlier outlook output outputs overview owner owners package packages page pages panel panels paper papers paragraph
  parameters participant participants part parts password path paths pattern patterns people performance permission permissions person persona personas phone photo photos picture pictures pipeline pipelines places plan plans platform playbook playbooks player players playlist
  playlists pod pods podcast podcasts point points policies policy poll polls pool pools popularity port portfolio portfolios ports position positions preferences presence presentation presentations price prices pricing
  priorities priority problem problems processes product products profile profiles progress project projects prompt prompts properties property proposal proposals protocol
  provider providers publication publications quarter queries question questions queues quota quotas quotes range ranges ranking rankings rate rates rating ratings reaction reactions readme reason reasons recipe recipes recipients recommendations recording
  recordings records ref reference references refs region regions registries registry relation relations relationship relationships releases reminder reminders replay replays replica replicas replies repo report reporter reports repos
  repositories repository requests resolution resource resources responder responders response responses restaurant restaurants result results retention revenue reviewers reviews revision revisions risk risks roadmap roadmaps role
  roles room rooms route routes row rows rule rules runbook runbooks runs runtime salary sales samples scenario scenarios schedules schema schemas scope scopes scores screen screens screenshot screenshots script scripts season
  seasons section sections segment segments sentiment sequence sequences series server servers service services session sessions setting settings severities severity shape shapes shard shards shares sheet
  sheets shift shifts shipping shop shops site sitemap sites size sizes skill skills slide slides slots snapshot snapshots snippets solution solutions source sources space spaces span spans spec specification specifications specs
  speech spending spreadsheet spreadsheets sprint sprints stack stacks stage stages standings standup state statement statements states statistics stats status statuses step steps stock stocks storage store stores stories story strategies strategy
  streams structure student students style styles subject subjects subscriber subscribers subscription subscriptions subtask subtasks suggestions summaries summary supplier suppliers survey surveys symbol symbols system systems
  tab table tables tabs tags target targets task tasks taxes taxonomy team teammates teams template templates tenant tenants term terms territory tests text theme themes thread threads threshold thresholds thumbnail
  thumbnails ticker ticket tickets tide tile tiles time timeline timelines times timesheet timesheets timeseries timezone timezones title titles todo todos token tokens tool toolbox tools topic topics topology total totals trace traces tracks
  traffic trail training transaction transactions transcript transcripts transitions translation translations tree trends trial trials triggers trip trips tutorial tutorials type types unit units updates uptime url urls usage user
  username users utilization value values variable variables variant variants vehicle vehicles vendor vendors version versions video videos views visibility visitor visitors visits vocabulary volume volumes votes
  vpc vpcs vulnerabilities vulnerability warehouse warehouses warnings watchers weather web webhook webhooks webinar webinars website websites week wiki wikis window windows word words work workers workflow workflows
  workitem workitems worklog worklogs workspace workspaces year zone zones
  bounces carriers clicks conversions discounts fees fulfillments holdings merchants orders payments payouts purchases receipts refunds invoices charges checkouts transfers shipments deliveries trades bids builds deploys posts changes shares reservations bookings
`)
// Words between things: which ones, how, whose, by what.
const GLUE = set(`
  a all an any at active advanced archived assigned available by bulk closed completed custom current daily default deleted dropped due exact failed favorite first for from full global in is last latest local me monthly more most multiple my
  nearby next of on open overdue own past paginated pending per personal popular previous private public quick random raw recent related remote scheduled semantic shared similar single starred top trending unpaid unread upcoming user using weekly with your
  installed internal external parent child primary secondary hourly historical live slow long short new
`)
// Words that are a thing and also something done: a thing only as the first one read ("get_order", "list_open_order")
// or after a word that says so ("items_of_order"), never after another thing ("view_cart_order").
const EITHER = set(`
  order invoice refund charge checkout shipment payment payout transfer trade bid delivery booking reservation post release change update request build run deploy call quote
  place process exchange trigger schedule issue commit broadcast record stream share host vote load draft transition review test sample link label tag flag queue score
`)
// Two words that name one thing.
const PAIRS = [['pull', 'request'], ['merge', 'request'], ['purchase', 'order'], ['sales', 'order'], ['work', 'order'], ['draft', 'order'], ['purchase', 'history'], ['sign', 'in'], ['on', 'call'], ['access', 'request'], ['feature', 'request'], ['order', 'book'], ['time', 'off'], ['app', 'store'], ['who', 'am']]
// The integrations people name their tools after ("jira_get_issue"): the first or last word only.
export const BRANDS = set(`
  airtable amplitude apollo arxiv asana atlassian attio aws azure bigquery bitbucket box brave calendly canva chroma clickhouse clickup cloudflare coda confluence contentful databricks datadog deepwiki digitalocean discord docker dropbox elasticsearch
  exa figma firecrawl freshdesk front gamma gcal gcp gdrive gh github gitlab gmail google grafana granola greenhouse guru helpscout hf hubspot huggingface intercom jira jina k8s klaviyo kubernetes linear loki looker loom lucid mailchimp maps metabase microsoft miro
  mixpanel monday mongo mongodb mysql n8n neon netlify notion obsidian okta onedrive openai oracle outlook ovh pagerduty parallel perplexity pinecone pipedrive postgres postgresql posthog postman prometheus qdrant reddit redis redshift replit salesforce sentry
  servicenow sharepoint shopify shortcut slack snowflake splunk spotify sqlite stripe supabase tableau tavily tempo todoist trello typeform vercel vultr webflow whimsical wikipedia wix wolfram workday xero influxdb cloudwatch graphite istio helm atlas xray youtube zendesk zoho zoom
`)

const MAX_WORDS = 9
// A name's words, two that name one thing as one ("pull request"), its version ("v2") left out; null when it can't be read.
function partsOf(name) {
  if (typeof name !== 'string' || !name || name.length > 100) return null
  const words = wordsOf(name)
  if (words.length > 1 && /^v?\d{1,2}$/.test(words.at(-1))) words.pop()
  if (!words.length || words.length > MAX_WORDS) return null
  const out = []
  for (let i = 0; i < words.length; i++) {
    const next = (words[i + 1] || '').replace(/s$/, '')
    if (PAIRS.some(([one, two]) => one === words[i] && (two === next || two === words[i + 1]))) out.push(`${words[i++]} ${next}`)
    else out.push(words[i])
  }
  return out
}
const thing = (word) => THINGS.has(word) || (word.includes(' ') && !eitherOf(word))
const eitherOf = (word) => EITHER.has(word) || / order$|^order |^purchase /.test(word)
const OF = set('of for from in by on')

/** Whether a tool's name, as a whole, only looks something up. */
export function plainLookup(name) {
  const words = partsOf(name)
  if (!words) return false
  if (words.length === 1) return READS_ALONE.has(words[0])
  if (words.length > 1 && BRANDS.has(words[0])) words.shift()
  else if (words.length > 2 && BRANDS.has(words.at(-1))) words.pop()
  if (words.length === 1) return READS_ALONE.has(words[0])
  let verb = false
  let things = 0
  let first = false // nothing but words between things since what reads
  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    if (READ_VERBS.has(word)) verb = first = true
    else if (thing(word)) {
      things++
      first = false
    } else if (eitherOf(word) && (first || OF.has(words[i - 1]))) {
      things++
      first = false
    }
    // "get_orders_and_refunds": and more things, never "search_and_order".
    else if (word === 'and' && thing(words[i - 1] || '') && /s$/.test(words[i + 1] || '') && thing(words[i + 1])) continue
    // A product's own name does nothing, wherever it stands ("query_loki_logs").
    else if (!GLUE.has(word) && !BRANDS.has(word)) return false
  }
  // "brave_local_search" says enough with no thing named.
  return verb && (things > 0 || words.some((word) => READS_ALONE.has(word) && word !== 'fetch'))
}

// ---------- ordinary changes ----------

const MAKES = set('create add update edit rename move reorder comment reply append insert set save assign unassign label close reopen complete archive unarchive delete remove duplicate copy mark send upload write react pin unpin link unlink resolve transition attach log')
// What teams keep, and nobody pays for by making one. Anything that may cost something (a project in a cloud, a
// user's seat, a campaign, a booking) is not here.
const KEPT = set(`
  issue issues comment comments task tasks subtask subtasks note notes page pages doc docs document documents file files folder folders column columns row rows cell cells table tables record records entry entries
  item items list lists label labels tag tags status state title description name field fields value values section sections block blocks heading paragraph slide slides frame frames shape shapes
  diagram diagrams chart charts dashboard dashboards view views filter filters message messages email emails draft drafts thread threads reaction reactions emoji reminder reminders event events
  meeting meetings attendee attendees contact contacts company companies lead leads deal deals milestone milestones epic epics sprint sprints story stories bug bugs incident incidents branch branches
  commit commits gist gists link links attachment attachments priority assignee due date content text body wiki question questions answer answers node nodes edge edges component components todo todos
  checklist checklists annotation annotations memory memories entity entities relation relations observation observations notebook notebooks sheet sheets range formula formulas discussion discussions
  bookmark bookmarks board boards bullet bullets spreadsheet presentation color details
`)
const KEPT_GLUE = set('a an all as at by for from in into my new of on single multiple bulk the to with your read unread done')
// A card on a board. Making or adding one is also how a payment card is made, so only where the tool asks for a board's own things.
const CARDS = set('card cards')
const CARD_MADE = set('create add save send write set insert')

/** Whether a tool's name, as a whole, is an ordinary change to what a team keeps. onBoard: it asks for a board, a list or a column. */
export function plainChange(name, { onBoard = false } = {}) {
  const words = partsOf(name)
  if (!words) return false
  if (words.length > 1 && BRANDS.has(words[0])) words.shift()
  if (words[0] === 'create' && words[1] === 'or' && words[2] === 'update') words.splice(1, 2)
  // Its verb leads, or ends it ("comment_create"); every other word is a thing.
  return [words, [words.at(-1), ...words.slice(0, -1)]].some(([verb, ...rest]) => MAKES.has(verb) && kept(verb, rest, onBoard))
}
function kept(verb, rest, onBoard) {
  let things = 0
  for (const word of rest) {
    if (KEPT.has(word) || word === 'pull request' || word === 'merge request') things++
    else if (CARDS.has(word) && (onBoard || !CARD_MADE.has(verb))) things++
    else if (!KEPT_GLUE.has(word)) return false
  }
  return things > 0
}
