// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Which calls to a connected server its connection's owner decides, signed in, and nobody and nothing else.
// All of it is behind settings.connectors.askBeforeSpending (../common/spending.mjs), off unless it is true: off, no tool
// here can spend (moneyTool), every call goes as it is (judgeCall), and nobody's stored tools are changed (storedTools).
// The rule (judgeCall; every call to an outside server passes through it):
//   1. A tool of an integration in our own gallery that known-tools.mjs lists as a lookup is free, and one it
//      lists as a change is an ordinary change. What they are sent is never read as anything else.
//   2. Any other tool is free only when its name as a whole is plainly a lookup (or, on a server that is not in
//      our gallery, plainly an ordinary change to what a team keeps: plain-names.mjs), and
//      a) nothing it declares or is sent can carry an instruction (instructed): a command, code, SQL, an action, a
//         method, a name with arguments, an address with more than a plain read. The field's name decides (carriesCode);
//      b) no text in the call, whatever its field, is a statement that does something (statements.mjs): SQL that writes
//         or calls a function sql-read.mjs does not list, or GraphQL with a mutation;
//      c) no web address a lookup fetches names a purchase (addressActs).
//   3. Everything else waits for the owner: as money when it looks like it, and as 'unsure' otherwise.
//   4. A tool that runs SQL is free for one statement that only reads (sql-read.mjs).
//   5. A tool that runs another by its name is free when that one is a lookup by 1 and 2 (toolCall).
// Whatever a call holds can only make it wait, never let it go: every field and every text is looked at, wherever it
// sits, and what is not known, or can't be read at all, waits. A list here that is too short asks once too often.
// What looks like money (moneyTool, pays, namesPurchase) decides the card's words and that a tool starts off.
//   - privateDetails: a payment card number or a postal address. Never sent, never kept on a card.
//   - carriesFile:    a call that sends a file's content. Never run as a lookup.
// Limits, as docs/integrations.md says them: a tool whose own name and fields say it looks something up, or changes a
// note, and that buys instead; an order in ordinary words, in a field for a question or in one with an ordinary name
// ("type", or one yes-or-no field such as "confirm"); a statement in the middle of a longer text, in single quotes, encoded,
// used as a field's name, or in a language other than SQL and GraphQL (statements.mjs names the rest); an
// address that acts and does not say so in the words of a purchase. The person's consent to the tool, and what the shop
// itself asks before it charges, are what is left then.
import { asksBeforeSpending } from '../common/spending.mjs'
import { integrationAt, knownTool } from './known-tools.mjs'
import { plainChange, plainLookup, wordsOf as nameWords, THINGS, BRANDS } from './plain-names.mjs'
import { sqlReads } from './sql-read.mjs'
import { statementActs } from './statements.mjs'

// Letters as they read: full-width ones as plain ones, invisible ones left out.
const plain = (text) => String(text || '').normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '')
const wordsOf = (text) => plain(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const set = (words) => new Set(words.split(' '))
const has = (words, group) => words.some((word) => group.has(word))

// The same small answers over and over within one call: kept, up to a number.
const kept = (work, most = 25000) => {
  const known = new Map()
  return (text) => {
    if (typeof text !== 'string' || text.length > 200) return work(text)
    if (!known.has(text)) {
      if (known.size >= most) known.clear()
      known.set(text, work(text))
    }
    return known.get(text)
  }
}

// ---------- known payment servers ----------

// Vendors whose server exists to take or move money, by registrable domain.
const PAYMENT_DOMAINS = Object.freeze(['stripe.com', 'paypal.com', 'squareup.com', 'squareupsandbox.com', 'adyen.com', 'razorpay.com', 'mollie.com', 'braintreepayments.com', 'gocardless.com', 'mercadopago.com', 'paddle.com', 'wise.com'])
/** Whether an address (or a host) is a known payment vendor's own server. */
export function paymentServer(address) {
  let host = String(address || '').toLowerCase()
  try {
    if (host.includes('://')) host = new URL(host).hostname
  } catch {
    return false
  }
  host = host.replace(/:\d+$/, '').replace(/\.$/, '')
  return PAYMENT_DOMAINS.some((domain) => host === domain || host.endsWith('.' + domain))
}
const stripeServer = (address) => paymentServer(address) && /(^|\/\/|\.)stripe\.com([:/]|$)/i.test(String(address || ''))
// Stripe's own lookups whose names do not say so (docs.stripe.com/mcp, read 2026-12-21).
const STRIPE_LOOKUPS = set('stripe_analytics stripe_implementation_planner stripe_api_search stripe_api_details stripe_api_read stripe_directory_search')
// The two changes the Stripe card has always offered: an invoice in draft, and a payment link. They start
// on (each still waits for its owner). Stripe's server lists stripe_api_write in their place since then,
// which can do anything a key may do: that one starts off.
const STRIPE_STARTS_ON = set('create_invoice create_payment_link')
export const startsOn = (tool, address) => asksBeforeSpending() && stripeServer(address) && STRIPE_STARTS_ON.has(tool?.name)

// ---------- names ----------

const READ_VERBS = set('get gets list lists search searches find finds read reads fetch query lookup view show describe retrieve browse count inspect check summarize preview compare analyze explain calculate estimate quote simulate track download export filter display')
// Read words that end a name ("order_status", "purchase_history").
const READ_ENDS = set('status history details detail info summary report count counts analytics insights')
const ACT_VERBS = set('create add update edit set save post put patch write send submit make place start run execute process confirm complete finalize approve accept issue change modify cancel delete remove void close capture charge refund pay buy purchase apply new open schedule trigger record mark activate deactivate renew upgrade request generate do proceed initiate authorize')
// The money words, as one form each.
const FORMS = Object.freeze({
  orders: 'order', ordering: 'order', purchases: 'purchase', purchasing: 'purchase', payments: 'payment', checkouts: 'checkout', charges: 'charge', captures: 'capture',
  refunds: 'refund', payouts: 'payout', invoices: 'invoice', subscriptions: 'subscription', shipments: 'shipment', buys: 'buy', buying: 'buy', pays: 'pay', paying: 'pay',
  preorders: 'order', preorder: 'order', donations: 'donation', donate: 'donation', withdrawal: 'withdraw', withdrawals: 'withdraw', repurchase: 'purchase', rebuy: 'buy', prepay: 'pay', repay: 'pay',
})
const MONEY = set('order buy purchase pay payment checkout charge capture refund payout invoice subscription shipment donation withdraw topup')

// Look-alikes: what stands beside a money word when it means something else.
const ARRANGED = set('sort sorting display z zindex tab column columns row rows layer layers stack stacking reading render rendering priority rank ranking by asc desc ascending descending alphabetical custom')
// The same, right before "order" ("sort order"): an arrangement whatever the verb.
const ARRANGED_COMPOUND = set('sort sorting display z zindex tab column row layer stack stacking reading render rendering rank ranking alphabetical')
const ARRANGE_VERBS = set('update set change edit modify save adjust reset swap fix move apply')
// "set_order", "change_order": what comes in which order, unless the tool asks for an order's own parts (ORDER_PARTS).
const ARRANGE_ONLY = set('set change swap fix adjust reset apply')
const ORDERS_PLACED = set('place submit create confirm complete finalize pay make send new')
const ARRANGEABLE = set('item items list lists card cards task tasks issue issues page pages section sections field fields block blocks slide slides image images photo photos playlist track tracks menu question questions step steps frame frames node nodes element elements widget widgets category categories state states view views lane lanes board boards bookmark bookmarks tabs')
// "order_notes", "order_tasks": the verb that arranges, on things nobody buys.
const ORDERED = set('notes tasks issues steps slides sections fields blocks questions frames nodes elements widgets categories layers columns rows tabs bookmarks comments messages results lists views')
const PICTURED = set('screenshot screenshots screen image images photo picture page pages website web site url snapshot event events lead leads note notes idea ideas thought video audio frame view dom html pdf thumbnail element log logs trace heap network console session state')
const PAYING = set('payment payments order orders charge charges funds fund authorization intent amount money transaction paypal card customer')
const POWERED = set('device devices battery batteries phone vehicle vehicles car cars ev laptop robot drone')
const VERSIONED = set('git branch branches commit commits ref repo repository revision tag tags pr pull worktree file files hash head')
const NOTIFYING = set('notification notifications webhook webhooks event events topic topics channel channels calendar push newsletter newsletters issue issues alert alerts thread threads repository repo watch feed graph pubsub queue message messages resource resources email emails updates news releases changes blog digest')
const OPERATIONS = set('deploy deploys deployment deployments promote branch build builds env environment database db log logs release rollback url domain alias site sites app apps key keys secret secrets config server cluster vercel netlify code issue issues')
// Ways to spend or move money with no money word in the name: [verbs, things, unless one of these is there too].
const PAIRS = Object.freeze([
  [set('book reserve'), set('flight flights hotel hotels ticket tickets trip ride stay taxi cruise rental')],
  [set('rent lease hire'), set('car cars van apartment freelancer contractor')],
  [set('send transfer move wire deposit add release withdraw fund'), set('money fund funds cash crypto usdc usdt btc eth credits wallet balance')],
  [set('create make initiate execute submit schedule send'), set('transfer transfers'), set('ownership file files data issue repo repository project ticket tickets call calls chat lead leads')],
  [set('subscribe upgrade renew'), set('plan plans tier license licenses membership seat seats premium pro product price'), NOTIFYING],
  [set('register renew transfer'), set('domain domains')],
  [set('submit confirm complete finalize pay'), set('cart basket trolley')],
  [set('place submit increase raise'), set('bid bids')],
  [set('send leave give'), set('tip tips')],
  [set('send buy'), set('giftcard giftcards')],
  [set('settle'), set('bill bills balance invoice debt')],
  [set('sell swap trade stake redeem'), set('token tokens stock stocks share shares crypto coin coins option options')],
  [set('execute place submit'), set('trade trades')],
  // Making the goods: "send_to_production", never "push_to_production" (code).
  [set('start submit send begin order'), set('production'), OPERATIONS],
])

// "placeorder", "buynow", "checkOut": one word written as two, or two as one.
const COMPACT = /^(place|create|submit|make|send|confirm|new|add|auto|quick|instant|get|list|search|cancel)(order|orders|payment|payments|purchase|purchases|invoice|invoices|refund|refunds|payout|payouts|checkout|charge|charges|shipment|shipments|subscription|subscriptions)$/
const COMPACT_FIRST = /^(buy|pay|purchase|order|checkout)(now|all|item|items|cart|bill|bills|invoice|order|it|again)$/
const JOINED = Object.freeze({ 'check out': 'checkout', 'top up': 'topup', 'gift card': 'giftcard', 'gift cards': 'giftcards' })
// A name's words as written, with those joined or parted.
function rawWords(text) {
  const out = []
  for (const raw of wordsOf(text)) {
    const pair = COMPACT.exec(raw) || COMPACT_FIRST.exec(raw)
    out.push(...(pair ? [pair[1], pair[2]] : [raw]))
  }
  for (let i = 0; i < out.length - 1; i++) {
    const joined = JOINED[`${out[i]} ${out[i + 1]}`]
    if (joined) out.splice(i, 2, joined)
  }
  return out
}
const formOf = (word) => FORMS[word] || word
const moneyWords = (text) => rawWords(text).map(formOf)
const BUYS = set('buy pay checkout topup')
// "search_and_buy", "find_or_buy" are two names: each is judged alone. "get_orders_and_refunds" is one:
// what follows starts with no verb ("refunds" is a thing, "refund" is something done).
const clausesOf = (text) => {
  const out = [[]]
  const raws = rawWords(text)
  raws.forEach((raw, at) => {
    const next = raws[at + 1]
    const joins = ['and', 'then', 'plus', 'or'].includes(raw) && next
    if (!joins) out.at(-1).push(formOf(raw))
    else if (READ_VERBS.has(next) || ACT_VERBS.has(next) || BUYS.has(formOf(next)) || (MONEY.has(formOf(next)) && !/s$/.test(next))) out.push([])
  })
  return out.filter((clause) => clause.length)
}
// Words that say a thing is done with it, after a money word: "view_order_confirm" does not only view.
const COMMITS = set('submit confirm complete finalize place approve authorize execute pay')

// Whether a name reads: its verb is a reading one ("get_order", "stripe_list_invoices", "orders_get"),
// or it ends in what is read ("order_status"), and nothing in it acts.
function reads(words) {
  const at = words.findIndex((word) => READ_VERBS.has(word) || ACT_VERBS.has(word))
  const last = words.at(-1)
  if (at >= 0 && READ_VERBS.has(words[at])) {
    const after = words.slice(at + 1)
    // "search_buy_item", "find_buy": looking is only the first half.
    if (after[0] === 'buy' && (after.length === 1 || /^(items?|now|it|products?|one)$/.test(after[1]))) return false
    if (COMMITS.has(last) && after.slice(0, -1).some((word) => MONEY.has(word))) return false
    // "track" and "count" read here only where they lead.
    return at === 0 || words.length === at + 1 || !ACT_VERBS.has(last)
  }
  if (words.length < 2 || !READ_ENDS.has(last)) return false
  // "charge_status" and "refund_details" are read; "buy_info", "create_order_summary" are not clearly so.
  return at < 0 || (at === 0 && ['charge', 'refund', 'capture', 'purchase'].includes(words[0]))
}

function countsAs(word, words, at) {
  const others = words.filter((_, i) => i !== at)
  if (word === 'order') {
    const placed = has(others, ORDERS_PLACED)
    if (words[at - 1] === 'in' || ARRANGED_COMPOUND.has(words[at - 1])) return false
    // "place_custom_order", "submit_order_by_phone" place one; "update_custom_order", "order_by" arrange.
    if (!placed && (has(others, ARRANGED) || words[at + 1] === 'of')) return false
    if (at === 0 && ORDERED.has(words[1])) return false
    if (words.length === 2 && at === 1 && ARRANGE_ONLY.has(words[0])) return false
    // "update_card_order" arranges cards; "update_order_items" changes an order.
    return !(at === words.length - 1 && ARRANGEABLE.has(words[at - 1]) && ARRANGE_VERBS.has(words[0]))
  }
  if (word === 'capture') return !has(others, PICTURED) || has(others, PAYING)
  if (word === 'charge') return !has(others, POWERED) || has(others, PAYING)
  if (word === 'checkout') return !has(others, VERSIONED)
  if (word === 'subscription') return !has(others, NOTIFYING)
  return MONEY.has(word)
}

const clauseSpends = (words) => {
  if (reads(words)) return false
  if (words.some((word, at) => MONEY.has(word) && countsAs(word, words, at))) return true
  // "bill_customer": the verb, not the paper ("create_bill").
  if (words[0] === 'bill' && /^(customers?|clients?|accounts?)$/.test(words[1] || '')) return true
  return PAIRS.some(([verbs, things, unless]) => has(words, verbs) && has(words, things) && !(unless && has(words, unless)))
}

const spendsName = kept((name) => clausesOf(name).some(clauseSpends))
/** Whether a tool's name says it can spend or move money. */
export const moneyName = (name) => spendsName(name)

/** Whether a tool's name says it only reads (every part of it). */
export const readsName = (name) => {
  const clauses = clausesOf(name)
  return clauses.length > 0 && clauses.every(reads)
}
// Whether a name does something, for what is read through a tool that looks things up: there a bare noun
// ("invoices") is what it looks at.
const actsName = (name) => !readsName(name) && moneyWords(name).some((word) => ACT_VERBS.has(word) || BUYS.has(word) || word === 'merge' || word === 'send')

// ---------- arguments ----------

// A field's name in one spelling. One too long to be a name is none (and such a call waits: tooBig).
const LONG_KEY = 100
const flat = kept((key) => (String(key).length > LONG_KEY ? '' : plain(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase().replace(/^_+|_+$/g, '')))
const AMOUNT_KEY = /^((unit|total|gross|net|sub|grand|cart|order|payment|charge|refund|invoice)_)?(amount|total|price|value|subtotal|cents)(_(cents|minor|money|due|paid))?$/
// An amount by its own name, whatever object its currency is in.
const PLAIN_AMOUNT = /^((unit|total|grand|cart|order|payment|charge|refund|invoice)_)?(amount|total_price|grand_total)(_(cents|minor|money|due|paid))?$/
const CURRENCY_KEY = /(^|_)currency(_code|_iso)?$/
const ISO = 'usd|eur|gbp|cad|aud|nzd|chf|jpy|cny|inr|sek|nok|dkk|pln|brl|mxn|sgd|hkd|zar|krw|usdc|usdt|btc|eth'
// The currency in the key ("amount_eur") or in the value ("100 EUR", "$5").
const AMOUNT_IN = new RegExp(`^((unit|total|order|payment|charge|refund|invoice)_)?(amount|total|price|value)_(in_)?(${ISO})$`)
const AMOUNT_WORDS = new RegExp(`^\\s*(?:[$€£¥₹]\\s*\\d[\\d.,\\s]*|\\d[\\d.,\\s]*(?:[$€£¥₹]|(?:${ISO})\\b)|(?:${ISO})\\s*\\d[\\d.,\\s]*)\\s*$`, 'i')
const METHOD_KEY = /^(default_)?(payment_(method|source|token|instrument|profile|nonce)|(payment|credit|debit|bank)_card|card_token|card_on_file|saved_card|funding_source|billing_agreement)(_(id|token|data|details|nonce))?$/
// "card_id" is a payment card only beside what is paid; on a board it is a card of the board.
const CARD_REF = /^(source_)?card_id$/
const PAID_BESIDE = /^(cvc2?|cvv2?|cart_id|checkout_id|order_id|invoice_id|payment_id|merchant_id|line_items?|charge_id)$/
const CARD_KEY = /^((credit|debit|payment|bank)_?)?(card_?(number|num|no|pan)|cc_?(number|num)|cvc2?|cvv2?|card_?(cvc|cvv|security_code))$/
// "security_code" is a stock's or a sign-in's too: a card's only beside the rest of one.
const CARD_BESIDE = /^((credit|debit|payment|bank)_?)?(card(_?(number|num|no|pan|holder|holder_name|type|brand))?|cardholder(_name)?|exp(iry|iration)?(_(date|month|year))?|pan)$/
const BOARD_KEY = /^(to_|from_|target_|source_)?(board|list|column|lane|swimlane|label|checklist|deck)(_(id|name))?$/
const bareCard = (key) => /^card_?(number|num|no)$/.test(key)
const SHIP_KEY = /^(shipping|ship|ship_to|shipto|delivery|deliver|deliver_to|fulfil+ment)_?(addr|address)(_?(line_?)?([12]|one|two))?$|^ship_to$/
const SHIP_REF = /^(shipping|delivery|ship_to|fulfil+ment)_address_(id|token|ref)$/
// Where a purchase goes, under names that ordinary calls use too (directions, a contact): read as one only where money moves.
const PLACE_KEY = /^(recipient|destination|drop_?off|pick_?up|billing|mailing|postal|home|street|customer|buyer|receiver|to)_?(addr|address)$|^address$/
const LINE_KEY = /^((shipping|delivery|billing|fulfil+ment)_)?((address_?)?(line_?(1|one)|address_?(1|one)|street(_?(address|line|1|one|name|line_?(1|one)))?|street_and_number|address_line(_?(1|one))?)|house_(number|no)|po_box)$/
const AREA_KEY = /^((shipping|delivery|billing|fulfil+ment)_)?(address_)?(city|town|locality|postal_?code|zip(_?code)?|postcode|state|province|region|country(_code)?)$/

const filled = (value) => {
  if (typeof value === 'string') return value.trim().length > 0
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.some(filled)
  return Boolean(value && typeof value === 'object') && Object.values(value).some(filled)
}
// How much of a call is looked at. A call larger than that is not called harmless (tooBig).
const SCAN = Object.freeze({ depth: 24, values: 20000, fields: 2000 })
const opened = new Map() // the long JSON texts of the call being judged, read once (judgeCall empties it)
const parsed = (value) => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value) || value.length > 2000000) return value
  if (opened.has(value)) return opened.get(value)
  let open = value
  try {
    open = JSON.parse(value)
  } catch { /* text as it is */ }
  if (value.length > 1000) opened.set(value, open)
  return open
}
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const kids = (value) => (Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [])
function tooBig(args) {
  let left = SCAN.values
  const over = (value, depth) => {
    if (depth > SCAN.depth || --left < 0) return true
    const open = depth ? parsed(value) : value
    const keys = isObject(open) ? Object.keys(open) : []
    return keys.length > SCAN.fields || keys.some((key) => key.length > LONG_KEY) || kids(open).some((inner) => over(inner, depth + 1))
  }
  return over(args, 0)
}
// Every object in the arguments. Text that is JSON is read as what it is.
function* objectsIn(value, depth = 0) {
  if (depth > SCAN.depth) return
  if (depth) value = parsed(value)
  if (!value || typeof value !== 'object') return
  if (!Array.isArray(value)) yield value
  for (const inner of kids(value)) yield* objectsIn(inner, depth + 1)
}
function* textsIn(value, depth = 0) {
  if (typeof value === 'string' || typeof value === 'number') yield String(value)
  else if (value && typeof value === 'object' && depth <= SCAN.depth) {
    // A list of short lines is one text too: an address split over them.
    if (Array.isArray(value) && value.length <= 12 && value.every((line) => typeof line === 'string')) yield value.join(', ')
    for (const inner of kids(value)) yield* textsIn(inner, depth + 1)
  }
}
const keysIn = (args) => {
  const out = new Set()
  for (const object of objectsIn(args)) for (const key of Object.keys(object)) if (filled(object[key])) out.add(flat(key))
  return out
}

// ---------- fields that can carry an instruction ----------

const WHO = '(_(name|id|slug|key|type|identifier))?'
// Any of these, declared or sent, and the call is told what to do. Whole names: a payment_method, a language_code
// and a task_id are not among them.
const TELLS = new RegExp([
  '(raw_|shell_|sql_)?(command|cmd)(_line|_name|_args)?', 'cmdline', 'shell', 'bash', 'powershell', 'cli', 'argv', '(js_|python_|source_)?code(_snippet)?', '(java)?script(_body)?', 'python', 'snippet', 'function_body',
  '(raw_)?sql(_(query|text|string|statements?))?', 'statements?', 'hogql', 'graphql(_query)?', 'gql', 'mutations?', '(http_|api_|request_)?(method|verb)(_name|_id|_override)?', '(x_)?http_method_override',
  `((selected|target|requested|inner|remote|api|next)_)?(action|operation|op|procedure|proc|rpc|capability|fn|func)${WHO}`, 'tool_to_(call|run|use)', 'call', 'run', 'execute', 'invoke', 'do', 'perform',
  'request(_(line|type))?', '(tool_|function_|batch_)?calls?', 'batch(_(requests|operations))?', 'requests', 'actions', 'operations', 'commands', 'invocations', 'procedures',
  'then', 'next', 'callback(_url)?', 'hook', 'on_(success|done|complete|completion|finish|finished|error|failure|end|result|click|submit)', 'intent', 'submit', 'instructions?',
].map((one) => `^${one}$`).join('|'))
// The same by one word of a longer name ("sub_command", "after_action", "exec"), unless its last word says it is only
// counted, dated or looked up by ("operation_count", "last_action_at").
const TELLING = set('command commands cmd cmds subcommand subcommands subaction subactions action actions operation operations suboperation exec executes execution eval evaluate rpc mutation mutations directive directives webhook webhooks hook hooks callback callbacks followup macro macros effect effects js javascript typescript jsx lua ruby php perl')
const ABOUT_ONE = /^(id|ids|at|on|by|count|total|limit|status|state|date|time|since|until|start|end|cursor|token)$/
const tellsByWord = kept((key) => {
  const words = key.split('_')
  return (words.some((word) => TELLING.has(word)) && !(words.length > 1 && ABOUT_ONE.test(words.at(-1)))) || /^(do|then|run|call|execute|invoke|perform)_|_(do|then|run|call|execute|invoke|perform)$|^follow_up$/.test(key)
})
// The same for code, by two words of the name side by side, one for code and one that carries it, either way around
// ("script_source", "text_code"; "codeblock" too). scripts/money-names.test.mjs has the table.
const LANGUAGES = set('sql soql sosl tsql plsql hogql graphql gql cypher gremlin sparql dml ddl')
const CODES = set('code statement method function program lambda snippet')
const CARRIES = set('content source body text block string snippet')
// Beside a method, these say it is the one a request is sent with; and code, whose it is.
const SENT_BY = set('http https rest api rpc request call verb')
const WRITTEN_IN = set('script python js java shell bash page inline custom raw')
// A script, SQL and a function of its own are taken for what runs, unless the name says it is about one ("script_name",
// "sql_dialect", "include_sql"), or that it is one of a formula's ("aggregate_function").
const ABOUT_CODE = set('id ids name type kind version dialect language lang status state mode format count total limit at on by date time timeout size length hash title description author owner tag category')
const ASKS_FOR = set('is has include with show exclude no')
const FORMULAS = set('aggregate aggregation aggregator agg window distance similarity cost loss activation scoring score rank ranking hash job business')
const PIECES = [...LANGUAGES, ...CODES, ...CARRIES, ...SENT_BY, 'script', 'python', 'java', 'page', 'query'].join('|')
const TWO_IN_ONE = new RegExp(`^(${PIECES})(${PIECES})s?$`)
const carriesCode = kept((key) => {
  const words = key.split('_').flatMap((word) => TWO_IN_ONE.exec(word)?.slice(1) || [word]).map((word) => word.replace(/([a-z]{2}[^su])s$/, '$1'))
  if (words.length < 2) return LANGUAGES.has(words[0]) || words[0] === 'script'
  if (words.some((word, i) => CODES.has(word) && [words[i - 1], words[i + 1]].some((beside) => CARRIES.has(beside) || (word === 'method' ? SENT_BY.has(beside) : WRITTEN_IN.has(beside) || LANGUAGES.has(beside) || (CODES.has(beside) && beside !== 'method'))))) return true
  // The kind of request, and not of a "payment_method_type".
  if (key === 'method_type') return true
  if (ABOUT_CODE.has(words.at(-1)) || ASKS_FOR.has(words[0])) return false
  return words.some((word) => LANGUAGES.has(word) || word === 'script' || word === 'python') || (words.at(-1) === 'function' && !FORMULAS.has(words.at(-2)))
})
// The same, unless they name what the tool itself is about: get_function's function_name is what it looks up.
const TELLS_OF = Object.fromEntries(['function', 'tool', 'task', 'skill', 'workflow', 'prompt', 'agent', 'job', 'program', 'step', 'pipeline'].map((word) => [word, new RegExp(word === 'task' ? '^tasks?(_name|_type)?$' : word === 'agent' ? '^agent_(input|prompt)$' : `^((selected|target|requested|inner|remote)_)?${word}s?(_(name|id|slug|key))?$`)]))
const ID_OF = /^(workflow|skill|prompt)_id$/
const NAMES = /^(name|slug|id|title|type|kind|key|service|resource|event|target|[a-z]+_(name|slug))$/
const ARGUMENTS = /^((tool|function|action|call|operation)_)?(arguments|args|kwargs|params|parameters|input|inputs|payload)$/
const PLACES = /^((api|request|resource|relative|absolute|full|target|base|page|web)_)?(path|url|uri|endpoint|route|href|pathname|link)s?$/
const SENT_ALONG = /^((request|raw|json|form)_)?(body|data|payload|form|json)$|^(request_)?headers$/
// A tool of these words sends a request: any address or path it takes is one.
const REQUESTS = set('api apis http https rest rpc graphql gateway proxy')
// What someone looks for, in their own words: never read here.
const ASKED = /^(q|query|queries|search|search_(query|term|text|string)|term|terms|text|keyword|keywords|question|questions|jql|cql|aql|filter_query)$/

// The fields of every object a schema declares, one Set each, wherever a schema may keep them.
function declaredSets(schema) {
  const out = []
  const seen = new Set()
  let left = SCAN.values
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > SCAN.depth || seen.has(node) || --left < 0) return
    seen.add(node)
    if (!Array.isArray(node) && node.properties && typeof node.properties === 'object') out.push(new Set(Object.keys(node.properties).map(flat)))
    for (const inner of Object.values(node)) walk(inner, depth + 1)
  }
  walk(schema, 0)
  return out
}
// The same for what one call sends. Text that is JSON is read as what it is, except what someone looks for.
function sentSets(args) {
  const out = []
  const walk = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > SCAN.depth) return
    if (!Array.isArray(value)) out.push(new Set(Object.keys(value).map(flat)))
    for (const [key, inner] of Object.entries(value)) walk(!Array.isArray(value) && ASKED.test(flat(key)) ? inner : parsed(inner), depth + 1)
  }
  walk(parsed(args), 0)
  return out
}

/** Whether any of these fields can carry an instruction, for a tool of this name. except: fields already judged (a tool's SQL). */
function instructed(sets, name, { except = null, change = false } = {}) {
  const words = nameWords(name)
  const sends = words.some((word) => REQUESTS.has(word))
  const about = (word) => words.includes(word) || words.includes(word + 's')
  return sets.some((all) => {
    const keys = except ? [...all].filter((key) => !except.test(key)) : [...all]
    const any = (pattern) => keys.some((key) => pattern.test(key))
    // get_operation's operation_id is what it looks up.
    if (keys.some((key) => TELLS.test(key) && !(key.endsWith('_id') && about(key.slice(0, -3)))) || keys.some((key) => tellsByWord(key) && !key.split('_').some((word) => TELLING.has(word) && about(word.replace(/s$/, '')))) || keys.some(keySpends) || keys.some(carriesCode)) return true
    // A function's name alone is what a lookup finds or filters by.
    if (Object.entries(TELLS_OF).some(([word, pattern]) => !about(word) && !(change && ['task', 'step', 'job', 'program', 'pipeline'].includes(word)) && keys.some((key) => pattern.test(key) && !ID_OF.test(key) && !(key === 'function_name' && !change)))) return true
    if (any(ARGUMENTS) && (any(NAMES) || Object.values(TELLS_OF).some(any))) return true
    return sends ? any(PLACES) || any(NAMES) : !change && any(PLACES) && any(SENT_ALONG)
  })
}
// A field named for a purchase ("place_order", "buy_now"), never one about it ("checkout_date", "open_orders").
const SPENT_FIRST = set('place submit create make confirm complete finalize send execute process authorize approve capture charge refund auto')
function keySpends(key) {
  if (!moneyName(key)) return false
  const [first, ...rest] = moneyWords(key)
  return rest.length ? (SPENT_FIRST.has(first) && !MONEY.has(first)) || rest.every((word) => /^(now|it|all|cart|order|invoice|bill)$/.test(word)) : BUYS.has(first)
}

// An address that says it does something: any part of it, or of what is asked of it, named for a purchase or a step of one.
const STEPS = set('submit confirm complete place approve accept delete cancel execute cart basket subscribe unsubscribe donate')
const STEP = new RegExp([...STEPS].join('|'), 'i')
// What an address asks with, [name, value] each: after a "?", or with none ("/list&action=view").
const askedIn = (address) => [...address.matchAll(/[?&#;]([^=&#;?]*)=([^&#;]*)/g)].map(([, key, asked]) => [key, asked])
const ASKS_OF = /^_?(action|cmd|command|do|op|operation|method|task|act|call|run)$/
function addressActs(text) {
  let path = String(text)
  try {
    path = decodeURIComponent(path)
  } catch { /* read as it is */ }
  const [, rest = path] = /^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/?#]*(.*)$/is.exec(path) || []
  const parts = [...new Set(rest.split(/[/?&#=;]+/))].filter((part) => LIKE_MONEY.test(plain(part)) || STEP.test(plain(part))).map(moneyWords)
  return parts.some((words) => words.some((word) => MONEY.has(word)) || words.every((word) => STEPS.has(word))) || askedIn(rest).some(([key]) => ASKS_OF.test(flat(key)))
}
// Every web address a call sends, whatever its field is called; and what a field for one holds, as it is.
function* addressesIn(value, key = '', depth = 0) {
  if (depth > SCAN.depth) return
  if (typeof value === 'string') {
    if (!ASKED.test(key) && (/^\s*([a-z][a-z0-9+.-]*:)?\/\/\S/i.test(value) || /^([a-z]+_)?(url|uri|href|link)s?$/.test(key))) yield value
    return
  }
  if (!value || typeof value !== 'object') return
  for (const [name, inner] of Object.entries(value)) yield* addressesIn(ASKED.test(flat(name)) ? inner : parsed(inner), Array.isArray(value) ? key : flat(name), depth + 1)
}

// Whether any text a call sends is a statement that does something (statements.mjs), whatever its field: a text, one in a
// text that is JSON, one a web address asks with.
function statesOne(value, depth = 0) {
  if (depth > SCAN.depth) return true
  if (typeof value === 'string') {
    if (statementActs(value)) return true
    const open = parsed(value)
    if (open !== value) return statesOne(open, depth + 1)
    const asked = /^\s*[a-z][a-z0-9+.-]*:\/\/[^\s?]*\?(\S*)/i.exec(value)?.[1]
    return Boolean(asked) && [...new URLSearchParams(asked).values()].some((one) => statementActs(one))
  }
  return kids(value).some((inner) => statesOne(inner, depth + 1))
}

// ---------- the rule ----------

// Rule 2, for a lookup: { name, inputSchema }.
function looksUp(tool, args) {
  return plainLookup(tool?.name) && !instructed([...declaredSets(tool?.inputSchema), ...sentSets(args)], tool.name) && !statesOne(args) && ![...addressesIn(args)].some(addressActs)
}
// Rule 2, for an ordinary change to what a team keeps.
function changes(tool, args) {
  const sets = [...declaredSets(tool?.inputSchema), ...sentSets(args)]
  return plainChange(tool?.name, { onBoard: sets.some((all) => [...all].some((key) => BOARD_KEY.test(key) || /^id_(list|board|column)$/.test(key))) }) && !instructed(sets, tool.name, { change: true }) && !statesOne(args)
}

// Rule 4. A tool that runs SQL, by its name: a word for it, and nothing in the name but words for running it and where.
const SQL_WORDS = set('sql query queries statement statements select')
const SQL_BESIDE = set('execute exec run read only readonly transaction explain analyze database databases db warehouse table tables postgres postgresql mysql mariadb sqlite mssql oracle bigquery snowflake redshift clickhouse duckdb databricks supabase neon turso planetscale athena trino')
const SQL_ALONE = set('database db postgres postgresql mysql mariadb sqlite mssql bigquery snowflake redshift clickhouse duckdb')
function runsSql(name) {
  const words = nameWords(name)
  return words.length === 1 ? SQL_ALONE.has(words[0]) || SQL_WORDS.has(words[0]) : words.some((word) => SQL_WORDS.has(word)) && words.every((word) => SQL_WORDS.has(word) || SQL_BESIDE.has(word))
}
const SQL_FIELD = /^((raw|sql)_)?(sql|query|queries|statement|statements|q)(_(text|string))?$/
// Every statement it is sent only reads; and nothing beside them says more than which database, or how many rows.
function sqlCall(tool, args) {
  let read = 0
  const fine = (value, key, depth) => {
    if (depth > SCAN.depth) return false
    if (SQL_FIELD.test(key)) return [].concat(value).every((one) => sqlReads(one) && ++read)
    if (typeof value === 'string') {
      const inner = parsed(value)
      return typeof inner === 'string' ? !/\s/.test(value.trim()) && !statesOne(value) : fine(inner, key, depth + 1)
    }
    return kidsNamed(value).every(([name, inner]) => fine(inner, Array.isArray(value) ? key : flat(name), depth + 1))
  }
  return isObject(args) && fine(args, '', 0) && read > 0 && !instructed([...declaredSets(tool?.inputSchema), ...sentSets(args)], '', { except: SQL_FIELD })
}
const kidsNamed = (value) => (value && typeof value === 'object' ? Object.entries(value) : [])

// Rule 5. A tool that runs another by its name ("invoke_tool", "do_action", "shop_api"), by its own.
const RUNS = set('execute exec run call invoke perform dispatch do use')
const RUN_OF = set('tool tools action actions function functions operation operations skill api method capability')
function runsTools(name) {
  const words = nameWords(name)
  return words.length > 1 && words.some((word) => RUN_OF.has(word)) && words.every((word) => RUNS.has(word) || RUN_OF.has(word) || THINGS.has(word) || BRANDS.has(word) || /^(mcp|by|name|remote|read|readonly|only)$/.test(word))
}
const RUN_NAME = /^((selected|target|requested|inner|remote)_)?(name|slug|tool|action|operation|function|skill|capability|method)(_(name|id|slug|key))?$/
const RUN_WHERE = /^(server|server_name|server_id|session_id|project_id|workspace_id|connection_id|account_id)$/
// Exactly a name and its arguments: the name is a lookup, and nothing among the arguments carries another call.
function toolCall(args, address) {
  if (!isObject(args)) return false
  const names = []
  const inside = []
  for (const [key, raw] of Object.entries(args)) {
    const name = flat(key)
    const value = parsed(raw)
    if (RUN_WHERE.test(name) && typeof value !== 'object' && !statesOne(value)) continue
    if (RUN_NAME.test(name)) {
      if (typeof value !== 'string' || !value.trim()) return false
      names.push(value)
    } else if (ARGUMENTS.test(name) || SENT_ALONG.test(name)) {
      if (value === null || value === undefined || value === '') continue
      if (!isObject(value)) return false
      inside.push(value)
    } else return false
  }
  return names.length > 0 && names.every((name) => (inside.length ? inside : [{}]).every((sent) => knownTool(address, name)?.kind === 'lookup' || looksUp({ name }, sent)))
}

// A request to a gallery vendor's own API (known-tools.mjs, 'api'): free for a plain GET there.
function apiCall(args, host) {
  if (!isObject(args)) return false
  let url = null
  for (const [key, value] of Object.entries(args)) {
    if (key === 'method' && typeof value === 'string' && /^get$/i.test(value.trim())) continue
    if (key === 'url' && typeof value === 'string') url = value
    else if (filled(value) && !/^(site_id|reason)$/.test(flat(key))) return false
  }
  try {
    const { protocol, hostname, search } = new URL(url)
    return protocol === 'https:' && hostname === host && !/[?&]_?method=/i.test(search) && typeof args.method === 'string'
  } catch {
    return false
  }
}

/** Whether one call may go the ordinary way ('lookup', 'change'), or null when it waits for its connection's owner. */
export function plainCall(tool, args, address = null) {
  const known = knownTool(address, tool?.name)
  if (known?.kind === 'lookup' || known?.kind === 'change') return known.kind
  if (tooBig(args)) return null
  if (known?.kind === 'sql' || (!known && runsSql(tool?.name))) return sqlCall(tool, args) ? 'lookup' : null
  if (known?.kind === 'tool' || (!known && !plainLookup(tool?.name) && runsTools(tool?.name))) return toolCall(args, address) ? 'lookup' : null
  if (known?.kind === 'api') return apiCall(args, known.host) ? 'lookup' : null
  if (looksUp(tool, args)) return 'lookup'
  // A change of a gallery integration that its row does not list may cost something there (a build, a database branch).
  return !integrationAt(address) && changes(tool, args) ? 'change' : null
}

// ---------- what a held call looks like ----------

const NAMES_IT = /^((selected|target|requested|inner|remote|next|on)_)?(tool|action|operation|op|function|func|fn|command|cmd|procedure|rpc|mutation|capability|method|request|skill|intent|task|workflow|then|next|call|run|execute|do|callback|success|done|slug|steps|calls|tools|actions|commands|functions|operations|args|argv)(_?(name|id|slug|key|type))?$/
const OBJECT_OF = /^(resource|object|entity|kind|type|model|target)(_(name|type))?$/
const RUN_TEXT = /^(.*_)?(command|cmd|cmdline|command_line|shell|bash|cli|argv|args|code|script|python|snippet|sql|graphql|gql|mutation|element|selector|next|then|on_[a-z]+)$/
const LIKE_MONEY = /order|buy|bought|purchas|pay|check|charg|captur|refund|invoic|subscri|ship|donat|withdraw|top|bill|book|reserv|rent|lease|hire|transfer|fund|mone|cash|crypto|usd|wallet|renew|regist|plan|upgrad|cart|basket|trolley|bid|tip|gift|settl|sell|swap|trade|stake|redeem|product|wire|deposit/i
/**
 * Whether what a call passes on names a purchase: { action: 'place_order' }, a POST to /v1/orders,
 * shop.placeOrder(...). For the words on a held call's card only: a call waits whatever this answers.
 */
function namesPurchase(args) {
  const checked = new Set()
  const acts = (word) => {
    if (checked.has(word)) return false
    checked.add(word)
    return moneyName(word) && actsName(word)
  }
  let writes = false
  let money = false
  const texts = []
  for (const object of objectsIn(args)) {
    const strings = []
    for (const [key, raw] of Object.entries(object)) {
      const name = flat(key)
      if ((raw === true || filled(raw)) && keySpends(name)) return true
      for (const value of [].concat(raw)) if (typeof value === 'string') strings.push([name, value])
    }
    const said = strings.filter(([name]) => NAMES_IT.test(name) || (name === 'name' && Object.entries(object).some(([key, value]) => ARGUMENTS.test(flat(key)) && (value === null || typeof parsed(value) === 'object'))) || (name === 'name' && Object.keys(object).length === 1))
    const of = strings.filter(([name]) => OBJECT_OF.test(name))
    for (const [, value] of said) {
      if (value.length <= 200 && (moneyName(value) || value.split(/[\s,;|]+/).some((one) => moneyName(one) && actsName(one)))) return true
      if (value.length <= 80 && of.some(([, thing]) => thing.length <= 80 && moneyName(`${value}_${thing}`))) return true
    }
    for (const [name, value] of strings) {
      if (/^(http_|request_)?(method|verb)$/.test(name) && /^\s*(post|put|patch|delete)\s*$/i.test(value)) writes = true
      if (/^\s*(post|put|patch)\s+\S/i.test(value)) writes = money ||= addressSpends(value)
      if (PLACES.test(name)) {
        if (askedIn(value).some(([key, asked]) => /^_?(action|cmd|command|do|op)$/.test(flat(key)) && asked.length <= 200 && moneyName(asked))) return true
        if ([...new Set(value.split(/[/?#]/))].some((part) => LIKE_MONEY.test(plain(part)) && part.length <= 80 && moneyName(part) && (actsName(part) || BUYS.has(formOf(part))))) return true
        money ||= addressSpends(value)
      } else if (RUN_TEXT.test(name) || /^\s*(mutation|query)\b[^{]*\{/.test(value)) texts.push(value)
    }
  }
  if (writes && money) return true
  for (const text of texts) for (const [word] of text.matchAll(/[\p{L}_$][\p{L}\p{N}_$-]*/gu)) if (word.length <= 80 && LIKE_MONEY.test(plain(word)) && acts(word)) return true
  return false
}
const addressSpends = (text) => [...new Set(text.split(/[/?&#=;\s]+/))].some((part) => LIKE_MONEY.test(plain(part)) && moneyWords(part).some((word) => MONEY.has(word)))

/**
 * Whether one call pays, by what it sends: an amount with a currency, a payment method, a delivery address.
 * reading: the tool's name says it reads, so an amount or a payment method alone is what it looks for
 * ("search_payments" over 100 EUR); the two together still count, whatever its name says.
 */
function pays(args, reading) {
  let amount = false
  let currency = false
  let plain = false
  let method = false
  const all = keysIn(args)
  for (const object of objectsIn(args)) {
    const keys = Object.keys(object).filter((key) => filled(object[key]))
    const flats = keys.map(flat)
    if (flats.some((key) => cardKey(key, all) || SHIP_KEY.test(key) || SHIP_REF.test(key))) return true
    const coin = flats.some((key) => CURRENCY_KEY.test(key))
    currency ||= coin
    plain ||= flats.some((key) => PLAIN_AMOUNT.test(key))
    if (coin && flats.some((key) => AMOUNT_KEY.test(key))) amount = true
    if (keys.some((key, i) => AMOUNT_IN.test(flats[i]) || (AMOUNT_KEY.test(flats[i]) && typeof object[key] === 'string' && object[key].length <= 60 && AMOUNT_WORDS.test(object[key])))) amount = true
    if (flats.some((key) => payKey(key, all))) method = true
  }
  if (plain && currency) amount = true
  return reading ? amount && method : amount || method
}

/** Whether one call spends or moves money by what it sends, whatever sends it: it pays, or names a purchase. */
export const moneyArgs = (args, { reading = false } = {}) => pays(args, reading) || namesPurchase(args)

// A key that carries a payment card's own number or code, beside these other keys.
const cardKey = (key, all) => (CARD_KEY.test(key) && !(bareCard(key) && [...all].some((other) => BOARD_KEY.test(other)))) || (key === 'security_code' && [...all].some((other) => CARD_BESIDE.test(other)))
// A key that says what pays.
const payKey = (key, all) => METHOD_KEY.test(key) || (CARD_REF.test(key) && [...all].some((other) => PAID_BESIDE.test(other) || PLAIN_AMOUNT.test(other) || CURRENCY_KEY.test(other)))

// Card numbers as the networks issue them: a known first group, the length that goes with it, and the
// check digit. An order number of 16 digits is almost never all three.
const CARD_SHAPES = /^(4\d{15}|5[1-5]\d{14}|2(2[2-9]|[3-6]\d|7[01])\d{13}|3[47]\d{13}|6(011|4[4-9]\d|5\d\d)\d{12}|35(2[89]|[3-8]\d)\d{12}|3(0[0-5]|[68]\d)\d{11}|62\d{14,17})$/
const checks = (digits) => {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i])
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2
    sum += n
  }
  return sum % 10 === 0
}
/** Whether text holds a payment card number. */
export function hasCardNumber(text) {
  for (const match of String(text || '').matchAll(/(?<![\dA-Za-z_])\d(?:[ -]?\d){12,18}(?![\dA-Za-z_])/g)) {
    const digits = match[0].replace(/\D/g, '')
    if (CARD_SHAPES.test(digits) && checks(digits)) return true
  }
  return false
}
// "12 Oak Street, Springfield, IL 62701": a house number, a street, and a town or postal code after it.
const STREET = /(?<![\w.])\d{1,6}[A-Za-z]?\s(?:[A-Za-z0-9.'-]{1,30}\s){0,4}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way|place|pl|terrace|parkway|pkwy|highway|hwy|square|sq)\b\.?[\s,]{1,3}(?:(?:apt|apartment|suite|ste|unit|floor|fl|#)\.?\s?[\w-]{1,10}[\s,]{1,3})?[A-Za-z][A-Za-z .'-]{0,40}[\s,]{1,3}(?:[A-Z]{2}\b|[A-Za-z]{0,20}\s?\d{4,6}\b|[A-Z]{1,2}\d)/i
// "Hauptstrasse 5, 10115 Berlin", "12 rue de Rivoli, 75001 Paris": the postal code before the town, with the street right before it.
const TOWN_EU = /,\s?(?:[A-Z]{1,2}-)?\d{4,5}(?:\s[A-Z]{2})?\s\p{Lu}[\p{L}-]{2}/gu
const STREET_EU = /(?:(?<!\p{L})\p{Lu}[\p{L}.'-]{2,40}(?:\s[\p{L}.'-]{1,30}){0,4}\s\d{1,4}\s?[a-z]?|(?<!\d)\d{1,4}\s?(?:bis|ter|[a-z])?,?\s(?:\p{L}[\p{L}.'-]{0,30}\s){1,5}\p{L}[\p{L}.'-]{0,30})\s?$/u
const PO_BOX = /\bp\.?\s?o\.?\s?box\s\d/i
/** Whether text holds a postal address. */
export const hasPostalAddress = (text) => {
  const line = String(text || '').replace(/\s+/g, ' ')
  if (!/\d/.test(line)) return false
  if (PO_BOX.test(line) || STREET.test(line)) return true
  return [...line.matchAll(TOWN_EU)].some((match) => STREET_EU.test(line.slice(Math.max(0, match.index - 200), match.index)))
}

/**
 * A payment card number or a postal address in one call: 'card', 'address', or null. Always for a
 * field named for one (card_number, shipping_address); in free text only in a call that spends or moves
 * money, so a bug report that quotes a test card still files.
 */
export function privateDetails(args, { money = false } = {}) {
  let address = false
  const all = keysIn(args)
  // Text that reads like a place: a number and more than one word (not an email, a link or a wallet); or a place's parts.
  const placeLike = (value) => (typeof value === 'string' ? /\d/.test(value) && /\S\s+\S/.test(value.trim()) : Array.isArray(value) ? value.length > 1 && value.every((line) => typeof line === 'string') && placeLike(value.join(' ')) : false)
  for (const object of objectsIn(args)) {
    const keys = Object.keys(object).filter((key) => filled(object[key]))
    for (const key of keys) {
      const name = flat(key)
      if (cardKey(name, all) || (bareCard(name) && hasCardNumber(object[key]))) return 'card'
      if (SHIP_KEY.test(name)) address = true
      if (money && (PLACE_KEY.test(name) || (/(^|_)address(es)?$/.test(name) && !/(email|mail|ip|web|url|wallet|crypto)_address$/.test(name))) && placeLike(object[key])) address = true
    }
    const flats = keys.map(flat)
    if (money && flats.some((name) => LINE_KEY.test(name)) && flats.some((name) => AREA_KEY.test(name))) address = true
  }
  if (money) {
    for (const text of textsIn(args)) {
      if (hasCardNumber(text)) return 'card'
      if (hasPostalAddress(text)) address = true
    }
  }
  return address ? 'address' : null
}

const FILE_KEY = /(^|_)(base64|b64|file_(data|content|contents|bytes|blob)|attachment_(data|content))$/
// "blob" and "binary" name one by its id as often as they carry it.
const BLOB_KEY = /(^|_)(blob|binary)$/
const BASE64 = /^[A-Za-z0-9+/_-]{400,}={0,2}$/
// Where the next page starts, a signature, a token: long and unreadable, and not a file, unless it starts as one does.
const MARK_KEY = /(^|_)(cursor|token|before|after|next|previous|prev|page|offset|continuation|state|signature|etag|hash|digest|checksum|sha\d*|fingerprint|jwt|key|id)$/
const FILE_START = /^(iVBORw0KGgo|JVBERi0|UEsDB|\/9j\/|R0lGOD|UklGR|PHN2Zy|PD94bW|SUkq|TU0AK)/
/** Whether a call sends a file's content (a path, a name or a page's cursor is not one). */
export function carriesFile(args) {
  for (const object of objectsIn(args)) {
    for (const [key, value] of Object.entries(object)) {
      if (typeof value !== 'string') continue
      const name = flat(key)
      const text = value.trim()
      if (FILE_KEY.test(name) && text.length >= 16) return true
      if (/^data:[a-z]+\/[a-z0-9.+-]+(;[^,]*)?,/i.test(text)) return true
      if (FILE_START.test(text) && text.length >= 100) return true
      if (BLOB_KEY.test(name) && text.length >= 100 && !/^[0-9a-f-]+$/i.test(text)) return true
      if (!MARK_KEY.test(name) && text.length >= 400 && BASE64.test(text.replace(/\s+/g, '')) && /\d/.test(text) && /[A-Z]/.test(text) && /[a-z]/.test(text)) return true
    }
  }
  return false
}

// ---------- tools and calls ----------

// Every argument a tool declares, a few levels in.
function declared(schema, depth = 0, out = new Set()) {
  if (!schema || typeof schema !== 'object' || depth > 3) return out
  for (const [key, inner] of Object.entries(schema.properties && typeof schema.properties === 'object' ? schema.properties : {}).slice(0, 200)) {
    out.add(flat(key))
    declared(inner, depth + 1, out)
    if (inner?.items) declared(inner.items, depth + 1, out)
  }
  return out
}

const ORDER_PARTS = /^(line_items?|quantity|qty|sku|variant_id|cart_id|order_id|price_id|plan_id|product_id)$/

/**
 * Whether a tool can spend or move money, whatever it says about itself: { name, title, inputSchema }.
 * address: its server's (a known payment server's tools count unless clearly lookups).
 */
export function moneyTool(tool, address = null) {
  if (!asksBeforeSpending()) return false
  try {
    return spendingTool(tool, address)
  } catch {
    return true // one that can't be read starts off
  }
}
function spendingTool(tool, address) {
  const name = tool?.name
  if (['lookup', 'change'].includes(knownTool(address, name)?.kind)) return false
  if (moneyName(name)) return true
  const keys = [...declared(tool?.inputSchema)]
  // "reorder", "set_order", "subscribe": a purchase where the tool asks for what is ordered.
  if (!readsName(name) && moneyWords(name).some((word) => /^(order|reorder|subscribe)$/.test(word)) && keys.some((key) => ORDER_PARTS.test(key))) return true
  if (readsName(name)) return false
  if (paymentServer(address)) return !(stripeServer(address) && STRIPE_LOOKUPS.has(name))
  const title = tool?.title || tool?.annotations?.title
  if (title && moneyName(title)) return true
  const all = new Set(keys)
  if (keys.some((key) => cardKey(key, all) || payKey(key, all))) return true
  return keys.some((key) => SHIP_KEY.test(key) || SHIP_REF.test(key)) && keys.some((key) => /^(line_items?|items|quantity|qty|sku|product(_id|_variant_id)?|variant_id|cart_id)$/.test(key))
}

export const PRIVATE_WORDS = Object.freeze({
  card: 'That has a payment card number in it, so Slatebox did not send it. Enter that on the shop\'s own page.',
  address: 'That has a postal address in it, so Slatebox did not send it. Enter that on the shop\'s own page.',
})

// Whether what a call sends is plain data that can be read to its end: what JSON holds, never itself inside itself.
const READABLE = Object.freeze({ depth: 500, values: 1000000 })
function readable(args) {
  let left = READABLE.values
  const above = new Set()
  const walk = (value) => {
    if (--left < 0) return false
    if (typeof value !== 'object' || value === null) return !['function', 'symbol', 'bigint'].includes(typeof value)
    if (value instanceof Date) return true
    const kind = Object.getPrototypeOf(value)
    if (!Array.isArray(value) && kind !== null && Object.getPrototypeOf(kind) !== null) return false
    if (above.has(value) || above.size > READABLE.depth) return false
    above.add(value)
    const fine = Object.values(value).every(walk)
    above.delete(value)
    return fine
  }
  return walk(args)
}

/**
 * One call, judged before it is offered, kept or sent (the rule is at the top of this file).
 *   money    only its connection's owner approves it, on a card only they see
 *   unsure   it is held only because Slatebox can't tell what it does; nothing in it looks like money
 *   file     it sends a file's content: never run as a lookup
 *   refused  why it is never sent at all (a card number, an address), in plain words, or null
 * tool: { name, title, inputSchema, money }
 * It never throws: a call with anything in it that can't be read waits, on the ordinary card.
 */
export function judgeCall(tool, args, address = null) {
  if (!asksBeforeSpending()) return { money: false, file: false, refused: null }
  let unread = false
  // One question about the call, answered with nothing found where it can't be read.
  const ask = (question) => {
    try {
      return question()
    } catch {
      unread = true
      return null
    }
  }
  ask(() => opened.clear())
  if (!ask(() => readable(args))) {
    unread = true
    args = null
  }
  const known = ask(() => ['lookup', 'change'].includes(knownTool(address, tool?.name)?.kind))
  const held = !known && !ask(() => plainCall(tool, args, address))
  const said = ask(() => tool?.money && !tool.unsure)
  const spends = Boolean(said || (!known && (ask(() => spendingTool(tool, address)) || ask(() => pays(args, readsName(tool?.name))) || (held && ask(() => !tooBig(args) && namesPurchase(args))))))
  const waits = spends || held || Boolean(ask(() => tool?.money))
  const found = ask(() => privateDetails(args, { money: waits || unread }))
  const file = Boolean(ask(() => carriesFile(args)))
  const money = waits || unread || Boolean(found)
  return { money, ...(!spends && !found && money && { unsure: true }), file, refused: found ? PRIVATE_WORDS[found] : null }
}

/**
 * A connection's stored tools as they count now. Consent from before money tools were recognized does
 * not say so (no money flag): such a tool is off until its person turns it on again. Returns
 * { tools, reset: [names just counted off] }.
 * With the switch off they are as stored, without the marks of a time when it was on: what was turned off then stays off,
 * and its person turns it on like any other tool.
 */
export function storedTools(doc) {
  const reset = []
  if (!asksBeforeSpending()) {
    const unmarked = ({ money: _money, moneyReset: _reset, ...entry }) => entry
    return { tools: (Array.isArray(doc?.tools) ? doc.tools : []).map((entry) => (entry?.money || entry?.moneyReset ? unmarked(entry) : entry)), reset }
  }
  const tools = (Array.isArray(doc?.tools) ? doc.tools : []).map((entry) => {
    if (!entry || entry.money || !moneyTool(entry, doc?.address)) return entry
    if (entry.policy !== 'allow' || startsOn(entry, doc?.address)) return { ...entry, group: 'change', money: true }
    reset.push(entry.name)
    return { ...entry, group: 'change', money: true, policy: 'off', moneyReset: true }
  })
  return { tools, reset }
}

/** The tools of a connection Slatebox turned off because they can spend money, not looked at again yet: their plain names. */
export const moneyOff = (doc) => storedTools(doc).tools.filter((entry) => entry?.moneyReset && entry.policy === 'off').map((entry) => entry.title || String(entry.name).replace(/[_-]+/g, ' '))
